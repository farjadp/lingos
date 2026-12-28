import "server-only";
import {
  bumpQuestionVersions, CONTENT_KINDS, CONTENT_SCHEMAS, contentTitle, emptyBundle, isContentKind, uid,
  type ContentBundle, type ContentKind, type SituationContent,
} from "@lingos/core";
import { json, type Database, type Query } from "./db";

export type Status = "draft" | "published";
export interface ContentRow {
  id: string;
  kind: ContentKind;
  title: string;
  status: Status;
  data: Record<string, unknown>;
  version: number;
  updated_at: Date;
}
export interface FieldError {
  path: string;
  message: string;
}
export type SaveResult =
  | { ok: true; id: string; version: number }
  | { ok: false; reason: "invalid"; errors: FieldError[] }
  | { ok: false; reason: "conflict" | "missing" };

const COLS = "id, kind, title, status, data, version, updated_at";

export async function audit(
  q: Query,
  e: { action: string; kind?: string; id?: string; title: string; before?: unknown },
) {
  await q(
    `insert into audit (action, kind, item_id, title, before)
     values ($1, $2, $3, $4, $5::text::jsonb)`,
    [e.action, e.kind ?? null, e.id ?? null, e.title, e.before === undefined ? null : json(e.before)],
  );
}

export function validate(kind: ContentKind, data: unknown) {
  const p = CONTENT_SCHEMAS[kind].safeParse(data);
  if (p.success) return { data: p.data as Record<string, unknown>, errors: [] as FieldError[] };
  return {
    data: null,
    errors: p.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  };
}

export const PAGE = 50;
export interface ListOptions {
  search?: string;
  status?: Status;
  /** A topic, or "-" for items without one. */
  topic?: string;
  page?: number;
}
/** One page, newest first. A match in the title comes before a match inside the text. */
export async function listContent(db: Database, kind: ContentKind, o: ListOptions = {}) {
  const rows = await db.query<ContentRow & { total: number }>(
    `select ${COLS}, count(*) over ()::int as total from content where kind = $1
     and ($2::text = '' or position(lower($2::text) in lower(title || ' ' || data::text)) > 0)
     and ($3::text = '' or status = $3::text)
     and ($4::text = '' or coalesce(data->>'topic', '-') = $4::text)
     order by ($2::text <> '' and position(lower($2::text) in lower(title)) > 0) desc, seq desc
     limit $5::int offset $6::int`,
    [kind, (o.search ?? "").trim(), o.status ?? "", o.topic ?? "", PAGE, (Math.max(1, o.page ?? 1) - 1) * PAGE],
  );
  return { rows, total: rows[0]?.total ?? 0 };
}

export const listTopics = async (db: Database) =>
  (await db.query<{ t: string }>("select distinct data->>'topic' as t from content where kind = 'word' and data->>'topic' is not null order by 1")).map((r) => r.t);
export const listTitles = async (db: Database, kind: ContentKind) =>
  (await db.query<{ title: string }>("select title from content where kind = $1", [kind])).map((r) => r.title);

/** One change to many items, all or nothing. Each keeps its own history. Returns how many changed. */
export const bulkContent = (db: Database, kind: ContentKind, ids: string[], change: { status: Status } | { topic: string }) =>
  db.tx(async (q) => {
    const rows = await q<ContentRow>(`select ${COLS} from content where kind = $1 and id = any($2::text[]) for update`, [kind, ids]);
    let n = 0;
    for (const r of rows) {
      const status = "status" in change ? change.status : r.status;
      const data = "topic" in change ? { ...r.data, topic: change.topic.trim() || undefined } : r.data;
      if (status === r.status && data.topic === r.data.topic) continue;
      if (!validate(kind, data).data) continue;
      await q("update content set status = $2, data = $3::text::jsonb, version = version + 1, updated_at = now() where id = $1", [r.id, status, json(data)]);
      const action = status === r.status ? "update" : status === "published" ? "publish" : "unpublish";
      await audit(q, { action, kind, id: r.id, title: r.title, before: { status: r.status, data: r.data } });
      n++;
    }
    return n;
  });

export async function getContent(db: Database, id: string) {
  return (await db.query<ContentRow>(`select ${COLS} from content where id = $1`, [id]))[0] ?? null;
}

export async function countContent(db: Database) {
  const rows = await db.query<{ kind: ContentKind; status: Status; n: number }>(
    "select kind, status, count(*)::int as n from content group by kind, status",
  );
  const out = Object.fromEntries(
    CONTENT_KINDS.map((k) => [k, { draft: 0, published: 0 }]),
  ) as Record<ContentKind, Record<Status, number>>;
  for (const r of rows) out[r.kind][r.status] = r.n;
  return out;
}

/** `version` is the one the editor opened. If someone saved since then, nothing is written. */
export async function saveContent(
  db: Database,
  input: { id?: string; kind: ContentKind; data: unknown; status: Status; version?: number },
): Promise<SaveResult> {
  const v = validate(input.kind, input.data);
  if (!v.data) return { ok: false, reason: "invalid", errors: v.errors };
  let data = v.data;
  return db.tx(async (q): Promise<SaveResult> => {
    if (!input.id) {
      const id = `${input.kind}-${uid()}`;
      if (input.kind === "situation") data = bumpQuestionVersions(data as SituationContent);
      const title = contentTitle(input.kind, data);
      await q(
        `insert into content (id, kind, title, status, data) values ($1, $2, $3, $4, $5::text::jsonb)`,
        [id, input.kind, title, input.status, json(data)],
      );
      await audit(q, { action: "create", kind: input.kind, id, title });
      return { ok: true, id, version: 1 };
    }
    const [old] = await q<ContentRow>(
      `select ${COLS} from content where id = $1 and kind = $2 for update`,
      [input.id, input.kind],
    );
    if (!old) return { ok: false, reason: "missing" };
    if (input.version !== old.version) return { ok: false, reason: "conflict" };
    if (input.kind === "situation")
      data = bumpQuestionVersions(data as SituationContent, old.data as SituationContent);
    const title = contentTitle(input.kind, data);
    await q(
      `update content set title = $2, status = $3, data = $4::text::jsonb,
       version = version + 1, updated_at = now() where id = $1`,
      [input.id, title, input.status, json(data)],
    );
    const action =
      old.status === input.status ? "update" : input.status === "published" ? "publish" : "unpublish";
    await audit(q, {
      action, kind: input.kind, id: input.id, title, before: { status: old.status, data: old.data },
    });
    return { ok: true, id: input.id, version: old.version + 1 };
  });
}

export async function deleteContent(db: Database, id: string) {
  return db.tx(async (q) => {
    const [old] = await q<ContentRow>(`delete from content where id = $1 returning ${COLS}`, [id]);
    if (!old) return false;
    await audit(q, {
      action: "delete", kind: old.kind, id, title: old.title, before: { status: old.status, data: old.data },
    });
    return true;
  });
}

export interface AuditRow {
  id: number;
  at: Date;
  action: string;
  kind: ContentKind | null;
  item_id: string | null;
  title: string;
  can_restore: boolean;
}

export const listAudit = (db: Database, limit = 100) =>
  db.query<AuditRow>(
    `select id::int as id, at, action, kind, item_id, title,
     (before is not null and item_id is not null) as can_restore
     from audit order by id desc limit $1::int`,
    [limit],
  );

/** Changes made together, such as an import, are one row. Give `group` to see what is inside it. */
export const listHistory = (db: Database, o: { group?: number; page?: number } = {}) =>
  db.query<AuditRow & { n: number; total: number }>(
    o.group
      ? `select id::int as id, at, action, kind, item_id, title, before is not null as can_restore, 1 as n, count(*) over ()::int as total
         from audit where (at, action) = (select at, action from audit where id = $1::int) order by id limit $2::int offset $3::int`
      : `select max(id)::int as id, at, action, min(kind) as kind, min(item_id) as item_id, min(title) as title,
         count(*) = 1 and bool_or(before is not null) as can_restore, count(*)::int as n, count(*) over ()::int as total
         from audit where $1::int = 0 group by at, action order by max(id) desc limit $2::int offset $3::int`,
    [o.group ?? 0, PAGE, (Math.max(1, o.page ?? 1) - 1) * PAGE],
  );

/** Put back the copy from before a change. Works for edits and for deleted items. */
export async function restoreAudit(db: Database, auditId: number): Promise<SaveResult> {
  return db.tx(async (q): Promise<SaveResult> => {
    const [a] = await q<{
      kind: ContentKind; item_id: string | null; before: { status: Status; data: unknown } | null;
    }>("select kind, item_id, before from audit where id = $1::int", [auditId]);
    if (!a?.before || !a.item_id) return { ok: false, reason: "missing" };
    const v = validate(a.kind, a.before.data);
    if (!v.data) return { ok: false, reason: "invalid", errors: v.errors };
    const [now] = await q<ContentRow>(`select ${COLS} from content where id = $1 for update`, [a.item_id]);
    const data =
      a.kind === "situation" && now
        ? bumpQuestionVersions(v.data as SituationContent, now.data as SituationContent)
        : v.data;
    const title = contentTitle(a.kind, data);
    const [row] = await q<{ version: number }>(
      `insert into content (id, kind, title, status, data) values ($1, $2, $3, $4, $5::text::jsonb)
       on conflict (id) do update set title = excluded.title, status = excluded.status,
       data = excluded.data, version = content.version + 1, updated_at = now() returning version`,
      [a.item_id, a.kind, title, a.before.status, json(data)],
    );
    await audit(q, {
      action: "restore", kind: a.kind, id: a.item_id, title,
      before: now ? { status: now.status, data: now.data } : undefined,
    });
    return { ok: true, id: a.item_id, version: row.version };
  });
}

/** Only published items, only the public shape. Drafts never leave the server. */
export async function publishedBundle(db: Database): Promise<ContentBundle> {
  const rows = await db.query<Pick<ContentRow, "id" | "kind" | "data">>(
    "select id, kind, data from content where status = 'published' order by seq",
  );
  const out = emptyBundle();
  for (const r of rows) {
    const v = validate(r.kind, r.data);
    if (v.data) (out[r.kind] as unknown[]).push({ id: r.id, ...v.data });
  }
  return out;
}

/* Export and import */

export const EXPORT_FORMAT = "lingos-content";
export interface ContentExport {
  format: string;
  version: 1;
  exportedAt: string;
  items: Pick<ContentRow, "id" | "kind" | "status" | "data">[];
}

export async function exportContent(db: Database): Promise<ContentExport> {
  const items = await db.query<ContentExport["items"][number]>(
    "select id, kind, status, data from content order by seq",
  );
  return { format: EXPORT_FORMAT, version: 1, exportedAt: new Date().toISOString(), items };
}

export interface ImportReport {
  added: number;
  changed: number;
  same: number;
  errors: { item: string; message: string }[];
}

/** Key order does not matter when two JSON values are compared. */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );

/** With `apply: false` it only reports. Any bad item stops the whole import. Nothing is deleted. */
export async function importContent(db: Database, text: string, apply: boolean): Promise<ImportReport> {
  const report: ImportReport = { added: 0, changed: 0, same: 0, errors: [] };
  let raw: { format?: unknown; version?: unknown; items?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    return { ...report, errors: [{ item: "فایل", message: "JSON معتبر نیست" }] };
  }
  if (raw?.format !== EXPORT_FORMAT || raw.version !== 1 || !Array.isArray(raw.items))
    return { ...report, errors: [{ item: "فایل", message: "این فایل محتوای LingOS نیست" }] };

  const clean: { id: string; kind: ContentKind; status: Status; data: Record<string, unknown> }[] = [];
  const ids = new Set<string>();
  raw.items.forEach((x: Record<string, unknown> | null, i) => {
    const item = `ردیف ${i + 1}`;
    const bad = (message: string) => report.errors.push({ item, message });
    if (!x || typeof x.id !== "string" || !/^[\w-]{1,80}$/.test(x.id)) return bad("شناسه درست نیست");
    if (ids.has(x.id)) return bad("شناسه تکراری است");
    ids.add(x.id);
    if (typeof x.kind !== "string" || !isContentKind(x.kind)) return bad("نوع محتوا شناخته نشد");
    const v = validate(x.kind, x.data);
    if (!v.data) return bad(v.errors.map((e) => `${e.path}: ${e.message}`).join("، "));
    clean.push({ id: x.id, kind: x.kind, status: x.status === "published" ? "published" : "draft", data: v.data });
  });

  await db.tx(async (q) => {
    const old = new Map(
      (await q<ContentRow>(`select ${COLS} from content for update`)).map((r) => [r.id, r]),
    );
    const work: typeof clean = [];
    for (const c of clean) {
      const o = old.get(c.id);
      if (o && o.kind !== c.kind)
        report.errors.push({ item: c.id, message: "این شناسه برای نوع دیگری استفاده شده است" });
      else if (!o) {
        report.added++;
        work.push(c);
      }
      else if (o.status === c.status && canonical(o.data) === canonical(c.data)) report.same++;
      else {
        report.changed++;
        work.push(c);
      }
    }
    if (!apply || report.errors.length) return;
    for (const c of work) {
      const o = old.get(c.id);
      const title = contentTitle(c.kind, c.data);
      await q(
        `insert into content (id, kind, title, status, data) values ($1, $2, $3, $4, $5::text::jsonb)
         on conflict (id) do update set title = excluded.title, status = excluded.status,
         data = excluded.data, version = content.version + 1, updated_at = now()`,
        [c.id, c.kind, title, c.status, json(c.data)],
      );
      await audit(q, {
        action: "import", kind: c.kind, id: c.id, title,
        before: o ? { status: o.status, data: o.data } : undefined,
      });
    }
  });
  return report;
}
