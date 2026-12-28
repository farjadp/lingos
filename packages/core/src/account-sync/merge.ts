import { BIRTH, canonical, isReady, joinMarks, knew, NOT_WRITTEN, markOf, recordKey, ruleOf, same, type Cell, type Mark, type RecordSet, type RecordTable, type Rule, type SyncRecord } from "./record";

/**
 * Every join below picks the greater of two values in a fixed order. That is why the order of
 * merging does not matter, and merging twice changes nothing.
 */

/** An empty value loses a tie. */
const rank = (v: unknown) => (v === null ? "" : canonical(v));
/** One change that two devices know more or less about: both are right. */
export function withPast<T extends { past?: Mark[] }>(a: T, more: Mark[] | undefined): T {
  if (!more?.length) return a;
  const past = joinMarks(a.past, more);
  return same(past, a.past) ? a : { ...a, past };
}
const later = (a: Cell, b: Cell) =>
  a.at !== b.at ? (a.at > b.at ? a : b) : same(a.v, b.v) ? withPast(a, b.past) : rank(a.v) > rank(b.v) ? a : b;

export function joinCell(rule: Rule, a: Cell, b: Cell): Cell {
  if (rule === "once" && a.at !== b.at) return a.at < b.at ? a : b;
  if ((rule === "flag" || rule === "max") && !same(a.v, b.v)) return rank(a.v) > rank(b.v) ? a : b;
  return later(a, b);
}

/** A delete wins over changes that did not know about it. Only a later, deliberate return brings a thing back. */
const sameLife = (a: SyncRecord, b: SyncRecord) => a.life.at === b.life.at && a.life.on === b.life.on;
const laterLife = (a: SyncRecord, b: SyncRecord) => (a.life.at !== b.life.at ? a.life.at > b.life.at : !a.life.on);

export function mergeRecord(a: SyncRecord, b: SyncRecord): SyncRecord {
  if (!sameLife(a, b)) return laterLife(a, b) ? a : b;
  const cells: Record<string, Cell> = { ...a.cells };
  for (const f in b.cells) cells[f] = cells[f] ? joinCell(ruleOf(a.table, f), cells[f], b.cells[f]) : b.cells[f];
  return { ...a, life: withPast(a.life, b.life.past), cells };
}

/** One set from any list. Two copies of one record are joined, whichever comes first. */
export function toSet(list: Iterable<SyncRecord>): Map<string, SyncRecord> {
  const out = new Map<string, SyncRecord>();
  for (const r of list) {
    const old = out.get(recordKey(r));
    out.set(recordKey(r), old ? mergeRecord(old, r) : r);
  }
  return out;
}

export function mergeSets(a: RecordSet, b: RecordSet): Map<string, SyncRecord> {
  const out = new Map(a);
  for (const [k, r] of b) {
    const old = out.get(k);
    out.set(k, old ? mergeRecord(old, r) : r);
  }
  return out;
}

/** Something the learner wrote that lost. It holds learner text: show it or keep it on the device, never log it. */
export interface Conflict {
  table: RecordTable;
  id: string;
  /** For a card, `text` is all its sides together. */
  field: string;
  kept: unknown;
  dropped: unknown;
  /** `changed`: another change won. `deleted`: the thing was deleted or hidden on another device. */
  reason: "changed" | "deleted";
}

/** Something the learner can read. Links, dates and the day the words were met are not. */
export const isWritten = (r: SyncRecord, field: string) => !NOT_WRITTEN.includes(field) && !(r.table === "settings" && r.id === "wordsDay");

/**
 * What `piece` had and `merged` does not, when whoever changed or deleted it had not seen it.
 *
 * This does not ask what this device saved or sent before. The winning change itself says what its
 * writer had seen, so a change that waited offline for a week counts the same as a new one.
 *
 * The record that comes back says that these losses are known. Other devices then stay quiet.
 */
export function findLosses(piece: SyncRecord, merged: SyncRecord): { record: SyncRecord; conflicts: Conflict[] } {
  const conflicts: Conflict[] = [];
  if (!piece.life.on) return { record: merged, conflicts };
  const marks: Mark[] = [];
  const cells = { ...merged.cells };
  const alive = sameLife(piece, merged);
  for (const [f, c] of Object.entries(piece.cells)) {
    const won = merged.cells[f] as Cell | undefined;
    const kept = merged.life.on ? (won?.v ?? null) : null;
    if (ruleOf(piece.table, f) !== "last" || !isWritten(piece, f) || c.v === null || same(c.v, kept) || knew(won, c) || (!alive && knew(merged.life, c))) continue;
    // Two copies of a ready-made text differ when one device has older content. That is not the learner's.
    if (isReady(piece) && (c.at === BIRTH || (alive && won?.at === BIRTH))) continue;
    conflicts.push({ table: piece.table, id: piece.id, field: f, kept, dropped: c.v, reason: merged.life.on ? "changed" : "deleted" });
    if (alive && won) cells[f] = withPast(won, [markOf(c)]);
    else marks.push(markOf(c));
  }
  return { record: conflicts.length ? { ...merged, life: withPast(merged.life, marks), cells } : merged, conflicts };
}
