import type { Dump } from "../backup";
import { myWords } from "../mywords";
import { joinCell } from "./merge";
import {
  baseId, BIRTH, BIRTH_EDITED, cleanField, isReady, isReadyDeck, RECORD_FORMAT, recordKey, ruleOf, same, SETTINGS, specOf, ticker,
  type Cell, type Clock, type RecordSet, type RecordTable, type Stamp, type SyncRecord,
} from "./record";
import { idList, idOfRow, look, metaOf, ROW_TABLES, type DeviceRows, type Row } from "./view";

/** Data that stays on the device and does not travel. Names only, never the content. */
export interface Skipped { table: string; id: string; field: string }

export interface Captured {
  records: Map<string, SyncRecord>;
  /** Keys of records that are new or changed. */
  changed: string[];
  skipped: Skipped[];
}

interface Item { table: RecordTable; id: string; values: Row; bad: Set<string> }

/** Read the rows of a device as things that can travel. Ready-made things count only when the learner used them. */
function itemsOf(rows: DeviceRows, base: RecordSet) {
  const skipped: Skipped[] = [];
  const items: Item[] = [];
  const add = (table: RecordTable, id: string, row: Row, ignore: string[] = []) => {
    const values: Row = {};
    const bad = new Set<string>();
    for (const [f, raw] of Object.entries(row)) {
      if (raw === undefined || raw === null || ignore.includes(f)) continue;
      const v = cleanField(table, id, f, raw);
      if (v === undefined) bad.add(f);
      else values[f] = v;
      if (v === undefined || !same(v, raw)) skipped.push({ table, id, field: f });
    }
    items.push({ table, id: specOf(table).frozen ? idOfRow(table as "reviews", { id }, values) : id, values, bad });
  };

  for (const id of idList(metaOf(rows, "hidden"))) add("hidden", id, {});
  for (const id of idList(metaOf(rows, "knownWords"))) add("known", id, {});
  for (const w of myWords(metaOf(rows, "myWords"))) add("words", w.id, { word: { headword: w.headword, fa: w.fa, example: w.example } });
  for (const m of rows.meta ?? []) {
    const key = m.key as string;
    if (Object.hasOwn(SETTINGS, key)) add("settings", key, { value: m.value });
    else if (!["hidden", "knownWords", "myWords", "lastExport"].includes(key)) skipped.push({ table: "meta", id: key, field: "value" });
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
 * that is in `base` and not on the device is a delete.
 */
export function captureChanges(base: RecordSet, rows: DeviceRows, clock: Clock): Captured {
  const next = ticker(base.values(), clock);
  const { items, skipped } = itemsOf(rows, base);
  return { ...capture(base, items, () => next(), false), skipped };
}

/**
 * The first time: the device has data and no records yet. Nobody knows when it changed, so
 * everything gets the oldest time, and a change made with the account always wins over it.
 */
export function captureFirst(rows: DeviceRows): Captured {
  const { items, skipped } = itemsOf(rows, new Map());
  return { ...capture(new Map(), items, (edited) => (edited ? BIRTH_EDITED : BIRTH), true), skipped };
}

/** Records of a backup file of any version, to join with a device. Read it with `parseBackup` first. */
export const recordsOfBackup = (d: Dump) => captureFirst(d.data).records;

function capture(base: RecordSet, items: Item[], stampFor: (edited?: boolean) => Stamp, first: boolean) {
  const records = new Map(base);
  const changed = new Set<string>();
  const save = (r: SyncRecord) => {
    records.set(recordKey(r), r);
    changed.add(recordKey(r));
  };
  const before = look(base);
  const here = new Set(items.map(recordKey));
  const hereBase = new Set(items.filter((x) => specOf(x.table).frozen).map((x) => `${x.table}/${baseId(x.id)}`));

  for (const { table, id, values, bad } of items) {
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
      if (!before.visible(old)) {
        const at = stampFor();
        save(create(at, at));
      }
      continue;
    }
    // Text of ready-made things follows the content download until the learner edits it.
    if (isReady(old) && values.edited !== true) continue;
    const shown = before.shown(old);
    const cells: Record<string, Cell> = {};
    let at = "";
    for (const f of Object.keys(specOf(table).fields)) {
      const v = values[f] ?? null;
      if (ruleOf(table, f) === "once" || bad.has(f) || same(v, shown[f] ?? null)) continue;
      at ||= stampFor();
      const cell = { v, at };
      const joined = old.cells[f] ? joinCell(ruleOf(table, f), old.cells[f], cell) : cell;
      if (joined === cell) cells[f] = cell;
    }
    if (Object.keys(cells).length) save({ ...old, cells: { ...old.cells, ...cells } });
  }

  const hiddenNow = new Set(items.filter((x) => x.table === "hidden").map((x) => x.id));
  for (const r of base.values()) {
    if (!r.life.on || isReady(r)) continue;
    const { table, id } = r;
    // A joined deck or mistake is deleted together with the one that stands for it.
    const stands = table === "decks" ? before.deckOf(id) : table === "errors" ? before.errorOf(id) : id;
    if (here.has(recordKey({ table, id: stands }))) continue;
    if (table === "settings") {
      if (r.cells.value?.v != null) save({ ...r, cells: { value: { v: null, at: stampFor() } } });
      continue;
    }
    // Hidden before this device joined counts as deleted, so showing ready-made things again does not bring it back.
    const hidden = (table === "cards" || table === "situations" || table === "decks") && (hiddenNow.has(id) || before.hidden.has(id));
    if (stands === id && !before.visible(r) && !hidden) continue;
    // Another text under the id of a first answer does not delete that answer.
    if (specOf(table).frozen && hereBase.has(`${table}/${baseId(id)}`)) continue;
    save({ ...r, life: { on: false, at: stampFor() }, cells: specOf(table).keeps ? r.cells : {} });
  }
  // Hidden ids go first. A device that gets only half of an upload must not add ready-made things again.
  const order = (k: string) => (k.startsWith("hidden/") ? 0 : 1);
  return { records, changed: [...changed].sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1)) };
}
