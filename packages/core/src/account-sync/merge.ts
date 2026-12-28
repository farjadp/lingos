import { BIRTH, canonical, isReady, ruleOf, same, stampTime, type Cell, type RecordSet, type RecordTable, type Rule, type SyncRecord } from "./record";

/**
 * Every join below picks the greater of two values in a fixed order. That is why the order of
 * merging does not matter, and merging twice changes nothing.
 */

/** An empty value loses a tie. */
const rank = (v: unknown) => (v === null ? "" : canonical(v));
const later = (a: Cell, b: Cell) => (a.at !== b.at ? (a.at > b.at ? a : b) : rank(a.v) >= rank(b.v) ? a : b);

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
  return { ...a, cells };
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
  field: string;
  kept: unknown;
  dropped: unknown;
  /** `changed`: another change to the same field won. `deleted`: the thing was deleted on another device. */
  reason: "changed" | "deleted";
}

/** What a merge of `local` and `remote` throws away, compared with what both sides knew before. */
export function findConflicts(base: RecordSet, local: RecordSet, remote: RecordSet): Conflict[] {
  const out: Conflict[] = [];
  for (const [k, r] of remote) {
    const l = local.get(k);
    if (!l) continue;
    const b = base.get(k);
    const fresh = (c: Cell | undefined, f: string) => !!c && c.at !== b?.cells[f]?.at && ruleOf(r.table, f) === "last";
    const add = (f: string, kept: unknown, dropped: unknown, reason: Conflict["reason"]) =>
      void out.push({ table: r.table, id: r.id, field: f, kept, dropped, reason });
    if (sameLife(l, r)) {
      for (const f in r.cells) {
        const [x, y] = [l.cells[f], r.cells[f]];
        if (!fresh(x, f) || !fresh(y, f) || same(x.v, y.v)) continue;
        // Two copies of a ready-made text differ when one device has older content. That is not the learner's.
        if (isReady(r) && (x.at === BIRTH || y.at === BIRTH)) continue;
        const kept = later(x, y);
        add(f, kept.v, (kept === x ? y : x).v, "changed");
      }
      continue;
    }
    const [won, lost] = laterLife(l, r) ? [l, r] : [r, l];
    for (const f in lost.cells) {
      const c = lost.cells[f];
      if (!fresh(c, f) || stampTime(c.at) === 0 || c.v === null) continue;
      const kept = won.life.on ? (won.cells[f]?.v ?? null) : null;
      if (!same(kept, c.v)) add(f, kept, c.v, won.life.on ? "changed" : "deleted");
    }
  }
  return out;
}
