import type { Dump } from "../backup";
import { isReadyDeck } from "../id";
import { myWord, myWords } from "../mywords";
import { newFsrsState } from "../scheduler";
import type { CardMedia, ReviewEvent, TableName } from "../types";
import { baseId, cleanField, fieldsOfRow, frozenId, isReady, recordKey, rowOfFields, same, SETTINGS, specOf, type RecordSet, type RecordTable, type SyncRecord } from "./record";
import { scheduleOf } from "./schedule";

export type Row = Record<string, unknown>;
/** All tables of a device, as in a backup file. For `media` the ids are enough. */
export type DeviceRows = Dump["data"];
export type RowTable = Exclude<TableName, "meta" | "media">;
export const ROW_TABLES: RowTable[] = ["decks", "cards", "reviews", "situations", "exercises", "attempts", "errors", "occurrences", "chats", "messages"];

export const metaOf = (rows: DeviceRows, key: string) => rows.meta?.find((m) => m.key === key)?.value;
export const idList = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x))] : []);
export const valueOf = (r: SyncRecord | undefined, f: string) => r?.cells[f]?.v ?? null;

/** What a set of records means: what is visible, and what belongs to what. */
export function look(records: RecordSet) {
  const tables = {} as Record<RecordTable, SyncRecord[]>;
  for (const r of records.values()) (tables[r.table] ??= []).push(r);
  const all = (t: RecordTable) => tables[t] ?? [];
  const get = (t: RecordTable, id: unknown) => records.get(`${t}/${id}`);
  const hidden = new Set(all("hidden").filter((r) => r.life.on).map((r) => r.id));

  // Two devices make the same deck or mistake with different ids. The smallest id stands for all.
  const joined = (t: "decks" | "errors", field: string) => {
    const first = new Map<unknown, string>();
    for (const r of all(t)) {
      const name = valueOf(r, field);
      if (typeof name !== "string" || !r.life.on || hidden.has(r.id) || (t === "decks" && isReady(r))) continue;
      if (!first.has(name) || r.id < first.get(name)!) first.set(name, r.id);
    }
    return (id: string) => {
      const r = get(t, id);
      return !r || (t === "decks" && isReady(r)) ? id : (first.get(valueOf(r, field)) ?? id);
    };
  };
  const deckOf = joined("decks", "name");
  const errorOf = joined("errors", "title");

  const cardVisible = (r: SyncRecord) =>
    !hidden.has(r.id) && (isReady(r) ? !hidden.has(valueOf(r, "deckId") as string) : r.life.on);
  const situationVisible = (r: SyncRecord) => !hidden.has(r.id) && r.life.on;
  // New work from another device keeps its deck or mistake, also when that was deleted here.
  const usedDecks = new Set(all("cards").filter((r) => !isReady(r) && cardVisible(r)).map((r) => deckOf(valueOf(r, "deckId") as string)));
  const usedErrors = new Set(all("occurrences").filter((r) => r.life.on).map((r) => errorOf(valueOf(r, "errorId") as string)));

  const visible = (r: SyncRecord): boolean => {
    const parent = (t: RecordTable, f: string) => get(t, valueOf(r, f));
    switch (r.table) {
      case "decks": return usedDecks.has(r.id) || (r.life.on && !hidden.has(r.id) && deckOf(r.id) === r.id);
      case "errors": return usedErrors.has(r.id) || (r.life.on && errorOf(r.id) === r.id);
      case "cards": return cardVisible(r);
      case "situations": return situationVisible(r);
      case "reviews": {
        const card = parent("cards", "cardId");
        return r.life.on && (card ? cardVisible(card) : !hidden.has(valueOf(r, "cardId") as string));
      }
      case "exercises": {
        const s = parent("situations", "situationId");
        return r.life.on && !!s && situationVisible(s);
      }
      case "messages": return r.life.on && !!parent("chats", "chatId")?.life.on;
      default: return r.life.on;
    }
  };
  /** Field values as the device has them, with links to the joined deck or mistake. */
  const values = (r: SyncRecord): Row => {
    const out: Row = {};
    for (const f in r.cells) out[f] = r.cells[f].v;
    if (r.table === "cards" && typeof out.deckId === "string") out.deckId = deckOf(out.deckId);
    if (r.table === "occurrences" && typeof out.errorId === "string") out.errorId = errorOf(out.errorId);
    return out;
  };
  /** The same as a row. */
  const shown = (r: SyncRecord): Row => rowOfFields(r.table, values(r));
  return { all, get, hidden, visible, values, shown, deckOf, errorOf };
}
export type Look = ReturnType<typeof look>;

/** Record id of a row. */
export function idOfRow(table: RowTable, row: Row): string {
  const id = row.id as string;
  return specOf(table).frozen ? frozenId(table, id, Object.fromEntries((specOf(table).frozen ?? []).map((f) => [f, cleanField(table, id, f, row[f])]))) : id;
}

/** Save all of it in one transaction. Rows are complete; ids in `del` are keys, also for `meta`. */
export interface RowChanges {
  put: Partial<Record<TableName, Row[]>>;
  del: Partial<Record<TableName, string[]>>;
  /** Pictures and sounds on cards whose file is not on this device yet. */
  missingMedia: string[];
}

/** What must change on the device so that it shows the records. */
export function applyRecords(records: RecordSet, rows: DeviceRows): RowChanges {
  const v = look(records);
  const local = {} as Record<RowTable, Map<string, Row>>;
  const target = {} as Record<RowTable, Map<string, Row>>;
  for (const t of ROW_TABLES) {
    local[t] = new Map((rows[t] ?? []).map((r) => [r.id as string, r]));
    target[t] = new Map(local[t]);
  }
  /** Fields of a record over the row that is there. Fields that never travelled stay. */
  const over = (row: Row | undefined, r: SyncRecord, id = r.id): Row => {
    const out: Row = { ...row, id };
    // What cannot travel, such as a very long text, stays as it is here. The record has an older one.
    const here = row && fieldsOfRow(r.table, row);
    const stays = (f: string, x: unknown) => here?.[f] != null && !same(here[f], x) && cleanField(r.table, r.id, f, here[f]) === undefined;
    const values = Object.fromEntries(Object.entries(v.values(r)).filter(([f, x]) => !stays(f, x)));
    for (const [f, x] of Object.entries(rowOfFields(r.table, values))) if (x === null) delete out[f]; else out[f] = x;
    return out;
  };

  const events = new Map<string, ReviewEvent[]>();
  for (const r of v.all("reviews"))
    if (v.visible(r)) {
      const e = { ...v.shown(r), id: r.id } as unknown as ReviewEvent;
      events.set(e.cardId, [...(events.get(e.cardId) ?? []), e]);
    }
  const answered = new Set(v.all("attempts").filter((r) => r.life.on).map((r) => valueOf(r, "situationId")));

  for (const t of ["reviews", "attempts"] as const) {
    for (const [id, row] of local[t]) if (records.has(recordKey({ table: t, id: idOfRow(t, row) }))) target[t].delete(id);
    // The version that was there first keeps the plain id. Another one stands next to it.
    const written = (r: SyncRecord) => specOf(t).frozen!.reduce((m, f) => (r.cells[f] && r.cells[f].at < m ? r.cells[f].at : m), "9");
    const list = v.all(t).filter(v.visible).map((r) => ({ r, at: written(r) }))
      .sort((a, b) => (a.at !== b.at ? (a.at < b.at ? -1 : 1) : a.r.id < b.r.id ? -1 : 1));
    for (const { r } of list) {
      const id = target[t].has(baseId(r.id)) ? r.id : baseId(r.id);
      const old = [local[t].get(id), local[t].get(baseId(r.id)), local[t].get(r.id)].find((x) => x && idOfRow(t, x) === r.id);
      target[t].set(id, over(old, r, id));
    }
  }

  for (const t of ["situations", "cards", "exercises", "chats", "messages", "occurrences", "errors", "decks"] as const)
    for (const r of v.all(t)) {
      const old = local[t].get(r.id);
      if (!isReady(r)) {
        if (v.visible(r)) target[t].set(r.id, over(old, r));
        else target[t].delete(r.id);
        continue;
      }
      // Ready-made things come from the content download. They are added here only when the learner
      // used or changed them and the download no longer has them.
      if (t === "decks") continue;
      if (!v.visible(r)) target[t].delete(r.id);
      else if (t === "cards" && valueOf(r, "edited") === true) target[t].set(r.id, over(old, r));
      else if (old) continue;
      else if (t === "cards" ? events.has(r.id) : t === "situations" ? answered.has(r.id)
        : !local.situations.has(valueOf(r, "situationId") as string) && target.situations.has(valueOf(r, "situationId") as string))
        target[t].set(r.id, over(undefined, r));
    }

  // Ready-made things nobody used have no record. Only the list of hidden ids speaks for them.
  for (const [id, c] of target.cards) if (c.source === "sample" && (v.hidden.has(id) || v.hidden.has(c.deckId as string))) target.cards.delete(id);
  for (const [id, s] of target.situations) if (s.sourceType === "sample" && v.hidden.has(id)) target.situations.delete(id);
  for (const [id, e] of target.exercises) if (v.hidden.has(e.situationId as string)) target.exercises.delete(id);
  const used = new Set([...target.cards.values()].map((c) => c.deckId as string));
  for (const id of target.decks.keys()) if (isReadyDeck(id) && v.hidden.has(id) && !used.has(id)) target.decks.delete(id);
  for (const id of used) {
    const r = v.get("decks", id);
    if (r && !target.decks.has(id)) target.decks.set(id, over(undefined, r));
  }

  for (const [id, c] of target.cards) {
    const fsrs = scheduleOf(events.get(id) ?? []) ?? c.fsrs ?? newFsrsState(new Date(Date.parse(String(c.createdAt)) || 0));
    if (!same(fsrs, c.fsrs) || c.due !== (fsrs as { due: string }).due)
      target.cards.set(id, { ...c, fsrs, due: (fsrs as { due: string }).due });
  }

  const out: RowChanges = { put: {}, del: {}, missingMedia: [] };
  const ids = (list: Iterable<string>) => [...list].sort();
  for (const t of ROW_TABLES) {
    const put = ids(target[t].keys()).filter((id) => !same(local[t].get(id), target[t].get(id))).map((id) => target[t].get(id)!);
    const del = ids(local[t].keys()).filter((id) => !target[t].has(id));
    if (put.length) out.put[t] = put;
    if (del.length) out.del[t] = del;
  }

  const meta: Row[] = [];
  /** The order on the device stays. What is new goes to the end. */
  const keepOrder = (have: string[], want: Set<string>) => [...have.filter((x) => want.has(x)), ...ids([...want].filter((x) => !have.includes(x)))];
  for (const [key, table] of [["hidden", "hidden"], ["knownWords", "known"]] as const) {
    const have = idList(metaOf(rows, key));
    const value = keepOrder(have, new Set(v.all(table).filter((r) => r.life.on).map((r) => r.id)));
    if (!same(have, value)) meta.push({ key, value });
  }
  const mine = myWords(metaOf(rows, "myWords"));
  const words = new Map(v.all("words").filter((r) => r.life.on && valueOf(r, "word")).map((r) => {
    const w = valueOf(r, "word") as { headword: string; fa: string[]; example: string };
    return [r.id, { ...myWord({ headword: w.headword, fa: "", example: w.example }, r.id), fa: w.fa }];
  }));
  const value = keepOrder(mine.map((w) => w.id), new Set(words.keys())).map((id) => words.get(id)!);
  if (!same(mine, value)) meta.push({ key: "myWords", value });
  const gone: string[] = [];
  for (const r of v.all("settings")) {
    const x = valueOf(r, "value");
    const have = metaOf(rows, r.id);
    if (!Object.hasOwn(SETTINGS, r.id) || same(have, x)) continue;
    if (x === null) gone.push(r.id);
    else meta.push({ key: r.id, value: x });
  }
  if (meta.length) out.put.meta = meta;
  if (gone.length) out.del.meta = gone.sort();

  const files = new Set((rows.media ?? []).map((m) => m.id));
  const wanted = new Set([...target.cards.values()].flatMap((c) => ((c.media ?? []) as CardMedia[]).map((m) => m.id)));
  out.missingMedia = ids([...wanted].filter((id) => !files.has(id)));
  return out;
}
