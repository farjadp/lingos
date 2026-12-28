import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { CONTENT_KINDS, contentTitle, DEFAULT_CONTENT } from "@lingos/core";
import { MIGRATIONS } from "./migrations";

export type Row = Record<string, unknown>;
export type Query = <T = Row>(text: string, params?: unknown[]) => Promise<T[]>;

export interface Database {
  engine: "postgres" | "local";
  query: Query;
  tx: <T>(fn: (q: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
}

/**
 * JSON values go in as text and are cast in SQL (`$1::text::jsonb`). The two
 * drivers disagree on how to encode a JSON parameter, so neither is asked to.
 */
export const json = (v: unknown) => JSON.stringify(v);

async function openPostgres(url: string): Promise<Database> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 5, onnotice: () => {} });
  const wrap =
    (s: { unsafe: typeof sql.unsafe }): Query =>
    async <T,>(text: string, params: unknown[] = []) =>
      [...(await s.unsafe(text, params as never[]))] as T[];
  return {
    engine: "postgres",
    query: wrap(sql),
    tx: (fn) => sql.begin((t) => fn(wrap(t as never))) as never,
    close: () => sql.end(),
  };
}

async function openLocal(dir?: string): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(dir);
  return {
    engine: "local",
    query: async <T,>(text: string, params: unknown[] = []) =>
      (await pg.query<T>(text, params)).rows,
    tx: (fn) =>
      pg.transaction((t) =>
        fn(async <T,>(text: string, params: unknown[] = []) => (await t.query<T>(text, params)).rows),
      ),
    close: () => pg.close(),
  };
}

async function migrate(db: Database) {
  await db.tx(async (q) => {
    // Two servers starting together must not run the same change twice.
    await q("select pg_advisory_xact_lock(7230911)");
    await q(`create table if not exists migrations (
      id integer primary key, name text not null, applied_at timestamptz not null default now())`);
    const done = new Set((await q<{ id: number }>("select id from migrations")).map((r) => r.id));
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      for (const s of m.sql) await q(s);
      await q("insert into migrations (id, name) values ($1, $2)", [m.id, m.name]);
    }
    // First content, once. Items deleted later do not come back.
    const seeded = await q("select 1 from settings where key = 'seeded'");
    if (seeded.length) return;
    for (const kind of CONTENT_KINDS)
      for (const { id, ...data } of DEFAULT_CONTENT[kind])
        await q(
          `insert into content (id, kind, title, status, data)
           values ($1, $2, $3, 'published', $4::text::jsonb) on conflict (id) do nothing`,
          [id, kind, contentTitle(kind, data), json(data)],
        );
    await q("insert into settings (key, value) values ('seeded', 'true'::jsonb)");
  });
}

export async function openDatabase(opts: { url?: string; dir?: string }): Promise<Database> {
  const db = opts.url ? await openPostgres(opts.url) : await openLocal(opts.dir);
  try {
    await migrate(db);
  } catch (e) {
    await db.close();
    throw e;
  }
  return db;
}

// Next.js loads this file more than once. The local database allows one owner.
const store = globalThis as typeof globalThis & { __lingosDb?: Promise<Database> };

export function getDb(): Promise<Database> {
  store.__lingosDb ??= openDatabase({
    url: process.env.DATABASE_URL || undefined,
    dir: process.env.LINGOS_DATA_DIR || path.join(process.cwd(), ".data", "db"),
  }).catch((e) => {
    store.__lingosDb = undefined;
    throw e;
  });
  return store.__lingosDb;
}
