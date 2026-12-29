import type { Dump } from "../backup";
import { isReadyDeck } from "../id";
import { myWords } from "../mywords";
import { isWritten, joinCell, type Conflict } from "./merge";
import {
  baseId, BIRTH, BIRTH_EDITED, cleanField, fieldsOfRow, goodId, isReady, lacks, LOCAL_META, markOf, NO_READY, pastFor, RECORD_FORMAT, recordKey, ruleOf,
  RECORD_TABLES, same, seenOf, SETTINGS, specOf, ticker,
  type Cell, type Clock, type RecordSet, type RecordTable, type Stamp, type SyncRecord,
} from "./record";
import { idList, idOfRow, look, metaOf, ROW_TABLES, valueOf, type DeviceRows, type Row, type RowTable } from "./view";

/** Data that stays on the device and does not travel. Names only, never the content. */
export interface Skipped { table: string; id: string; field: string }

export interface Captured {
  records: Map<string, SyncRecord>;
  /** Keys of records that are new or changed. */
  changed: string[];
  skipped: Skipped[];
  /** Set when things are gone in a way that looks like lost data and not like deletes. */
  confirm: Missing | null;
  /** The answer is about "delete everything", so its marks go as well when things are restored. */
  wiped: boolean;
  /** Texts that this device replaced while its lost data was restored. */
  overwritten: Conflict[];
}

/** How many of the things this device had are gone, for each table. */
export type Missing = Partial<Record<RecordTable, { gone: number; of: number }>>;

/** What the learner said about things that are gone. `restore`: bring them back. `delete`: delete them everywhere. */
export type MissingAnswer = "restore" | "delete";

/** `bad`: fields that cannot travel. `whole`: false when nothing of the row can. */
interface Item { table: RecordTable; id: string; values: Row; bad: Set<string>; whole: boolean }

/** Read the rows of a device as things that can travel. Ready-made things count only when the learner used them. */
function itemsOf(rows: DeviceRows, base: RecordSet) {
  const skipped: Skipped[] = [];
  const items: Item[] = [];
  const add = (table: RecordTable, id: string, row: Row, ignore: string[] = []) => {
    const values: Row = {};
    const bad = new Set<string>();
    for (const [f, raw] of Object.entries(fieldsOfRow(table, row))) {
      if (raw === undefined || raw === null || ignore.includes(f)) continue;
      const v = cleanField(table, id, f, raw);
      if (v === undefined) bad.add(f);
      else values[f] = v;
      if (v === undefined || !same(v, raw)) skipped.push({ table, id, field: f });
    }
    const missing = goodId(id) ? lacks(table, values) : "id";
    if (missing && !bad.has(missing)) skipped.push({ table, id, field: missing });
    items.push({ table, id: specOf(table).frozen ? idOfRow(table as "reviews", { ...values, id }) : id, values, bad, whole: !missing });
  };

  for (const id of idList(metaOf(rows, "hidden"))) add("hidden", id, {});
  for (const id of idList(metaOf(rows, "knownWords"))) add("known", id, {});
  for (const w of myWords(metaOf(rows, "myWords"))) add("words", w.id, { word: { headword: w.headword, fa: w.fa, example: w.example } });
  for (const m of rows.meta ?? []) {
    const key = m.key as string;
    if (Object.hasOwn(SETTINGS, key)) add("settings", key, { value: m.value });
    else if (!["hidden", "knownWords", "myWords", ...LOCAL_META].includes(key)) skipped.push({ table: "meta", id: key, field: "value" });
  }

  const reviewed = new Set((rows.reviews ?? []).map((r) => r.cardId));
  const answered = new Set((rows.attempts ?? []).map((a) => a.situationId));
  const ready = new Set((rows.situations ?? []).filter((s) => s.sourceType === "sample").map((s) => s.id));
  const known = (table: RecordTable, id: unknown) => base.has(`${table}/${id}`);
  const usedCard = (c: Row) =>
    c.source !== "sample" || c.edited === true || reviewed.has(c.id) || ((c.fsrs as Row | undefined)?.reps as number) > 0 || known("cards", c.id);
  const decks = new Set((rows.cards ?? []).filter(usedCard).map((c) => c.deckId));
  for (const t of ROW_TABLES)
    for (const row of rows[t] ?? []) {
      const id = row.id as string;
      if (t === "cards" && !usedCard(row)) continue;
      if (t === "situations" && ready.has(id) && !answered.has(id)) continue;
      if (t === "exercises" && ready.has(row.situationId) && !answered.has(row.situationId)) continue;
      if (t === "decks" && isReadyDeck(id) && !decks.has(id)) continue;
      // `due` is a copy of the schedule, and the schedule comes from the reviews.
      add(t, id, row, t === "cards" ? ["id", "due", ...(reviewed.has(id) ? ["fsrs"] : [])] : ["id"]);
    }
  return { items, skipped };
}

/**
 * Find what changed on the device since `base`, by comparing. The code that saves learner data does
 * not have to report anything.
 *
 * `base` must be exactly what was last applied to these rows, saved in the same transaction: a row
 * that is in `base` and not on the device is a delete. `noReady`: the device had the mark of "delete
 * everything" already then.
 */
export function captureChanges(base: RecordSet, rows: DeviceRows, clock: Clock, answer?: MissingAnswer, noReady = false): Captured {
  const next = ticker(base.values(), clock);
  const { items, skipped } = itemsOf(rows, base);
  const { unexplained, confirm, wiped, newlyHidden } = findMissing(base, items, rows, !noReady && metaOf(rows, NO_READY) === true);
  if (answer !== "restore") return { ...capture(base, items, () => next(), false, new Set()), skipped, confirm: answer ? null : confirm, wiped, overwritten: [] };
  // "Delete everything" also hides all ready-made things. That is taken back too.
  const kept = wiped ? items.filter((x) => x.table !== "hidden" || !newlyHidden.has(x.id)) : items;
  const captured = capture(base, kept, () => next(), false, unexplained);
  return { ...captured, skipped, confirm: null, wiped, overwritten: overwrittenBy(base, captured) };
}

/**
 * Texts that are different on this device now. After an older file replaced everything these can be
 * newer texts from another device, and nothing here can tell that from an edit. So the learner sees them.
 */
function overwrittenBy(base: RecordSet, { records, changed }: Pick<Captured, "records" | "changed">): Conflict[] {
  return changed.flatMap((k) => {
    const [was, now] = [base.get(k), records.get(k)!];
    if (!was?.life.on || !now.life.on) return [];
    return Object.entries(was.cells).flatMap(([f, c]): Conflict[] => {
      const kept = now.cells[f]?.v ?? null;
      if (ruleOf(was.table, f) !== "last" || !isWritten(was, f) || c.v === null || c.v === "" || same(c.v, kept) || (isReady(was) && c.at === BIRTH)) return [];
      return [{ table: was.table, id: was.id, field: f, kept, dropped: c.v, reason: "changed" }];
    });
  });
}

/** From this many on, and at least half of a table, deletes that leave no trace are asked about. */
const MANY_GONE = 5;

/** The learner's own work, one record for each thing. */
const WORK: RecordTable[] = RECORD_TABLES.filter((t) => t !== "settings" && t !== "hidden");
/** These leave a trace when they are deleted: the id of the thing, its card or its situation goes to `hidden`. */
const TRACED: RecordTable[] = ["decks", "cards", "situations", "reviews", "exercises", "attempts"];
const LISTED = { known: "knownWords", words: "myWords" } as const;

type Reason =
  /** A delete that left a trace: the id in `hidden` that explains it. */
  | { hiddenId: string }
  /** sure: the apps never do this. maybe: only the number tells. with: gone together with its chat, mistake or word. */
  | "sure" | "maybe" | "with";

/** Not one row of anything, not even ready-made ones: everything was deleted, or the database is new. */
const isBare = (rows: DeviceRows) => Object.entries(rows).every(([t, list]) => t === "meta" || !list?.length);

/**
 * Tell deletes from lost data. The apps write down each card, situation and deck they delete, delete
 * reviews and answers only with their card or situation, and never delete a setting. So a thing that
 * is gone without that was not deleted by the learner, or is a delete that left no trace.
 *
 * An id that was hidden before explains nothing: what was still there after that was kept.
 *
 * "Delete everything" leaves a trace for ready-made things and looks like many deletes. It is asked
 * about too, because the learner may have meant only this device.
 *
 * A few chats, words or mistakes lost by themselves look the same as a few deletes. Nothing here can
 * tell them apart.
 */
function findMissing(base: RecordSet, items: Item[], rows: DeviceRows, justMarked: boolean) {
  const v = look(base);
  const here = new Set(items.map(recordKey));
  for (const x of items) if (specOf(x.table).frozen) here.add(`${x.table}/${baseId(x.id)}`);
  const isHere = (r: SyncRecord) => here.has(recordKey(r)) || (!!specOf(r.table).frozen && here.has(`${r.table}/${baseId(r.id)}`));
  const newlyHidden = new Set(idList(metaOf(rows, "hidden")).filter((id) => !v.hidden.has(id)));
  const lists = new Map<string, Set<unknown>>();
  const uses = (t: RowTable, f: string, id: unknown) => {
    const key = `${t}.${f}`;
    if (!lists.has(key)) lists.set(key, new Set((rows[t] ?? []).map((r) => r[f])));
    return lists.get(key)!.has(id);
  };
  const row = (t: RowTable, id: unknown) => uses(t, "id", id);

  const trace = (...ids: unknown[]): Reason | undefined => {
    const hiddenId = ids.find((id) => newlyHidden.has(id as string));
    return hiddenId === undefined ? undefined : { hiddenId: hiddenId as string };
  };
  /** A card made from the learner's word is deleted with the word, and leaves no trace. */
  const withWord = (card: SyncRecord) => {
    const word = v.get("words", valueOf(card, "sourceId"));
    return !!word?.life.on && !here.has(recordKey(word)) && !row("cards", card.id);
  };
  const judge = (r: SyncRecord): Reason => {
    const f = v.values(r);
    switch (r.table) {
      case "cards": return uses("reviews", "cardId", r.id) ? "sure" : (trace(r.id, f.deckId) ?? (withWord(r) ? "with" : "maybe"));
      case "situations": return uses("attempts", "situationId", r.id) || uses("exercises", "situationId", r.id) ? "sure" : (trace(r.id) ?? "maybe");
      case "decks": return uses("cards", "deckId", r.id) ? "sure" : (trace(r.id) ?? "maybe");
      case "reviews": {
        const card = v.get("cards", f.cardId);
        return row("cards", f.cardId) ? "sure" : (trace(f.cardId, card && v.values(card).deckId) ?? (card && withWord(card) ? "with" : "maybe"));
      }
      case "exercises":
      case "attempts": return row("situations", f.situationId) ? "sure" : (trace(f.situationId) ?? "maybe");
      case "messages": return row("chats", f.chatId) ? "sure" : "with";
      case "occurrences": return row("errors", f.errorId) ? "maybe" : "with";
      case "chats": return uses("messages", "chatId", r.id) ? "sure" : "maybe";
      case "errors": return uses("occurrences", "errorId", r.id) ? "sure" : "maybe";
      case "known":
      case "words": return metaOf(rows, LISTED[r.table]) === undefined ? "sure" : "maybe";
      default: return "sure";
    }
  };

  const mine = (r: SyncRecord) => r.life.on && v.visible(r) && (!isReady(r) || (r.table === "cards" && valueOf(r, "edited") === true));
  const found = RECORD_TABLES.filter((t) => t !== "hidden").map((table) => {
    const all = v.all(table).filter((r) => mine(r) && (table !== "settings" || valueOf(r, "value") !== null));
    return { table, all, away: all.filter((r) => !isHere(r)).map((r) => ({ r, why: judge(r) })) };
  });

  const work = found.filter((x) => WORK.includes(x.table) && x.all.length);
  const everything = work.length > 0 && work.every((x) => x.away.length === x.all.length);
  // How many deletes this would take: one for each trace, and one for each thing without a trace.
  const deletes = new Set(work.flatMap((x) => x.away.flatMap(({ r, why }) => (typeof why === "object" ? why.hiddenId : why === "with" ? [] : recordKey(r))))).size;
  let wiped = (everything && (newlyHidden.size > 1 || deletes > 1 || isBare(rows))) || (justMarked && work.some((x) => x.away.length));
  let ask = wiped;
  for (const { table, all, away } of found) {
    if (!away.length) continue;
    const traces = new Set(away.flatMap((x) => (typeof x.why === "object" ? [x.why.hiddenId] : [])));
    const others = away.filter((x) => x.why === "sure" || x.why === "maybe").length;
    const empty = away.length === all.length;
    // A table emptied by one delete is normal: the only deck, or the only situation.
    if (empty && traces.size > 1) ask = wiped = true;
    // For things that leave no trace, one row is a normal delete.
    ask ||= away.some((x) => x.why === "sure") || (empty && others > 0 && (TRACED.includes(table) || others > 1)) || (others >= MANY_GONE && others * 2 >= all.length);
  }

  const unexplained = new Set<string>();
  const missing: Missing = {};
  for (const { table, all, away } of found) {
    const lost = wiped ? away : away.filter((x) => typeof x.why === "string");
    for (const { r } of lost) unexplained.add(recordKey(r));
    const gone = lost.filter((x) => wiped || x.why !== "with").length;
    if (gone) missing[table] = { gone, of: all.length };
  }
  if (ask) for (const r of v.all("hidden")) if (metaOf(rows, "hidden") === undefined && r.life.on) unexplained.add(recordKey(r));
  return { unexplained, confirm: ask ? missing : null, wiped, newlyHidden };
}

/**
 * A device that joins can have ready-made things hidden, for example because everything was deleted
 * on it before. That would take away the work that the account has on them, so it is asked about.
 */
export function hiddenByJoin(account: RecordSet, rows: DeviceRows): Missing | null {
  const v = look(account);
  const ids = new Set(idList(metaOf(rows, "hidden")).filter((id) => isReadyDeck(id) && !v.hidden.has(id)));
  // One hidden thing is a normal delete, unless nothing else is here either.
  if (ids.size < 2 && !isBare(rows) && metaOf(rows, NO_READY) !== true) return null;
  const missing: Missing = {};
  for (const t of ["cards", "reviews", "attempts"] as const) {
    const all = v.all(t).filter((r) => r.life.on && v.visible(r) && (t !== "cards" || !isReady(r) || valueOf(r, "edited") === true));
    const gone = all.filter((r) => {
      const card = t === "reviews" ? v.get("cards", valueOf(r, "cardId")) : r;
      const of = t === "attempts" ? [valueOf(r, "situationId")] : [card?.id, card && valueOf(card, "deckId")];
      return of.some((id) => ids.has(id as string));
    }).length;
    if (gone) missing[t] = { gone, of: all.length };
  }
  return Object.keys(missing).length ? missing : null;
}

/**
 * The first time: the device has data and no records yet. Nobody knows when it changed, so
 * everything gets the oldest time, and a change made with the account always wins over it.
 */
export function captureFirst(rows: DeviceRows, answer?: MissingAnswer): Captured {
  const { items, skipped } = itemsOf(rows, new Map());
  const kept = answer === "restore" ? items.filter((x) => x.table !== "hidden" || !isReadyDeck(x.id)) : items;
  return { ...capture(new Map(), kept, (edited) => (edited ? BIRTH_EDITED : BIRTH), true, new Set()), skipped, confirm: null, wiped: answer === "restore", overwritten: [] };
}

/** Records of a backup file of any version, to join with a device. Read it with `parseBackup` first. */
export const recordsOfBackup = (d: Dump) => captureFirst(d.data).records;

function capture(base: RecordSet, items: Item[], stampFor: (edited?: boolean) => Stamp, first: boolean, keep: Set<string>) {
  const records = new Map(base);
  const changed = new Set<string>();
  const save = (r: SyncRecord) => {
    records.set(recordKey(r), r);
    changed.add(recordKey(r));
  };
  const before = look(base);
  const here = new Set(items.map(recordKey));
  const hereBase = new Set(items.filter((x) => specOf(x.table).frozen).map((x) => `${x.table}/${baseId(x.id)}`));

  for (const { table, id, values, bad, whole } of items) {
    if (!whole) continue;
    const old = base.get(recordKey({ table, id }));
    const create = (life: Stamp, at: Stamp): SyncRecord => ({
      format: RECORD_FORMAT, table, id, life: { on: true, at: life },
      cells: Object.fromEntries(Object.entries(values).map(([f, v]): [string, Cell] => [f, { v, at }])),
    });
    if (!old) {
      const r = create(BIRTH, BIRTH);
      const untouched = isReady(r) && values.edited !== true;
      const at = untouched ? BIRTH : stampFor(values.edited === true);
      save(untouched ? r : create(specOf(table).toggle && !first ? at : BIRTH, at));
      continue;
    }
    if (!old.life.on) {
      // Here again after a delete: marked again, restored from a file, or shown again. The learner did that.
      // A deleted deck or mistake that is still in use can be changed too. That also brings it back.
      const shown = before.values(old);
      if (!before.visible(old) || Object.keys(values).some((f) => !same(values[f], shown[f] ?? null))) {
        const at = stampFor();
        const r = create(at, at);
        save({ ...r, life: { ...r.life, ...pastFor(at, seenOf(old)) } });
      }
      continue;
    }
    // Text of ready-made things follows the content download until the learner edits it.
    if (isReady(old) && values.edited !== true) continue;
    const shown = before.values(old);
    const cells: Record<string, Cell> = {};
    let at = "";
    for (const f of Object.keys(specOf(table).fields)) {
      const v = values[f] ?? null;
      if (ruleOf(table, f) === "once" || bad.has(f) || same(v, shown[f] ?? null)) continue;
      at ||= stampFor();
      const was = old.cells[f];
      const cell: Cell = { v, at, ...(ruleOf(table, f) === "last" && was && pastFor(at, was.past, [markOf(was)])) };
      const joined = old.cells[f] ? joinCell(ruleOf(table, f), old.cells[f], cell) : cell;
      if (joined === cell) cells[f] = cell;
    }
    if (Object.keys(cells).length) save({ ...old, cells: { ...old.cells, ...cells } });
  }

  const end = (r: SyncRecord) => {
    const at = stampFor();
    save({ ...r, life: { on: false, at, ...pastFor(at, seenOf(r, before.visible(r))) }, cells: specOf(r.table).keeps ? r.cells : {} });
  };
  const hiddenNow = new Set(items.filter((x) => x.table === "hidden").map((x) => x.id));
  for (const r of base.values()) {
    if (!r.life.on || keep.has(recordKey(r))) continue;
    const { table, id } = r;
    if (isReady(r)) {
      // The learner's own text on a ready-made card goes with the card. Shown again, it is as published.
      const away = hiddenNow.has(id) || hiddenNow.has(valueOf(r, "deckId") as string);
      if (table === "cards" && valueOf(r, "edited") === true && away && before.visible(r) && !here.has(recordKey(r))) end(r);
      continue;
    }
    // A joined deck or mistake is deleted together with the one that stands for it.
    const stands = table === "decks" ? before.deckOf(id) : table === "errors" ? before.errorOf(id) : id;
    if (here.has(recordKey({ table, id: stands })) || keep.has(recordKey({ table, id: stands }))) continue;
    if (table === "settings") {
      const was = r.cells.value;
      if (!was || was.v === null) continue;
      const at = stampFor();
      save({ ...r, cells: { value: { v: null, at, ...pastFor(at, was.past, [markOf(was)]) } } });
      continue;
    }
    // Hidden before this device joined counts as deleted, so showing ready-made things again does not bring it back.
    const hidden = (table === "cards" || table === "situations" || table === "decks") && (hiddenNow.has(id) || before.hidden.has(id));
    if (stands === id && !before.visible(r) && !hidden) continue;
    // Another text under the id of a first answer does not delete that answer.
    if (specOf(table).frozen && hereBase.has(`${table}/${baseId(id)}`)) continue;
    end(r);
  }
  // Hidden ids go first. A device that gets only half of an upload must not add ready-made things again.
  const order = (k: string) => (k.startsWith("hidden/") ? 0 : 1);
  return { records, changed: [...changed].sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1)) };
}
