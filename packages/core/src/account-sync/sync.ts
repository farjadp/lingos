import { captureChanges, captureFirst, type Missing, type MissingAnswer, type Skipped } from "./capture";
import { findLosses, mergeSets, toSet, withPast, type Conflict } from "./merge";
import { BIRTH, isReady, knew, markOf, MAX_TIME, pastFor, recordKey, same, seenOf, stampsOf, stampTime, ticker, type Clock, type RecordSet, type RecordTable, type SyncRecord } from "./record";
import { applyRecords, look, valueOf, type DeviceRows, type RowChanges } from "./view";

/** What a device keeps next to its tables. It is not part of a backup. */
export interface SyncState {
  records: SyncRecord[];
  /** Keys of records the account does not have yet. */
  pending: string[];
}

export interface SyncInput {
  /** null: this device joins now. */
  state: SyncState | null;
  /** Read in the same transaction that saves the result. */
  rows: DeviceRows;
  /** Decrypted records from the account, each checked with `parseRecord`. One record may come more than once. */
  remote?: Iterable<SyncRecord>;
  /** Records of a backup that joins this device: see `recordsOfBackup`. */
  add?: RecordSet;
  /** The learner's answer to `confirm`, for this step only. */
  missing?: MissingAnswer;
  clock: Clock;
}

export interface SyncResult {
  state: SyncState;
  changes: RowChanges;
  /**
   * Things are gone from this device as if its data was lost or replaced. Nothing was done: `state` is
   * unchanged, and `remote` and `add` were not used, so do not move the place in the account forward.
   * Ask the learner, then call again with the same input and `missing`.
   */
  confirm: Missing | null;
  /**
   * What the learner wrote that lost. Save it in the same transaction as `state`: it is told once, on
   * one device, and nothing else remembers it.
   */
  conflicts: Conflict[];
  skipped: Skipped[];
  /** A change or a review is dated more than a day after this device's clock. One of the clocks is wrong. */
  clockWarning: boolean;
}

const DAY = 86400000;

/**
 * One step on one device: find local changes, join them with what arrived, and say what to save.
 *
 * Run it inside one database transaction: read the rows, call this, save `changes` and `state`. Then
 * nothing the learner does in between can be lost or taken for a delete. Send the records named in
 * `state.pending`, and call `acknowledge` with those that were accepted.
 */
export function syncDevice({ state, rows, remote = [], add = new Map(), missing, clock }: SyncInput): SyncResult {
  const captured = state ? captureChanges(toSet(state.records), rows, clock, missing) : captureFirst(rows);
  const wrongClock = !(clock.now.getTime() < MAX_TIME);
  if (state && captured.confirm)
    return { state, changes: { put: {}, del: {}, missingMedia: [] }, confirm: captured.confirm, conflicts: [], skipped: captured.skipped, clockWarning: wrongClock };

  const arrived = [...remote];
  const incoming = toSet(arrived);
  const local = mergeSets(captured.records, add);
  const joined = mergeSets(local, incoming);

  const conflicts: Conflict[] = [];
  const merged = new Map(joined);
  for (const list of [add.values(), arrived]) for (const r of list) lose(r);
  for (const k of new Set([...add.keys(), ...incoming.keys()])) {
    const mine = captured.records.get(k);
    if (mine) lose(mine);
  }
  function lose(piece: SyncRecord) {
    const k = recordKey(piece);
    const found = findLosses(piece, merged.get(k)!);
    merged.set(k, found.record);
    conflicts.push(...found.conflicts);
  }
  if (arrived.length || add.size) conflicts.push(...loseHidden(captured.records, merged, clock));

  const pending = new Set([...(state?.pending ?? []), ...captured.changed]);
  for (const [k, r] of merged) {
    const sent = incoming.get(k);
    if (sent) {
      if (same(sent, r)) pending.delete(k);
      else pending.add(k);
    } else if (r !== captured.records.get(k) && !same(r, captured.records.get(k))) pending.add(k);
  }

  const limit = clock.now.getTime() + DAY;
  const late = (r: SyncRecord) => {
    for (const s of stampsOf(r)) if (stampTime(s) > limit) return true;
    return r.table === "reviews" && Date.parse(String(valueOf(r, "reviewedAt"))) > limit;
  };
  return {
    state: { records: [...merged.values()], pending: [...pending] },
    changes: applyRecords(merged, rows),
    confirm: null,
    conflicts,
    skipped: captured.skipped,
    clockWarning: wrongClock || [...merged.values()].some(late),
  };
}

/** What the learner wrote in things that others can delete or hide without touching the text itself. */
const WRITTEN: Partial<Record<RecordTable, string[]>> = {
  cards: ["text", "tags"], situations: ["text", "context", "goal"], exercises: ["question"], messages: ["text", "correction"], errors: ["reason"],
};

/**
 * Text that is still in the records but no longer shown: on a ready-made card that was hidden, in a
 * chat or situation that was deleted, or in a mistake that was joined with another of the same name.
 */
function loseHidden(before: RecordSet, merged: Map<string, SyncRecord>, clock: Clock): Conflict[] {
  const [was, now] = [look(before), look(merged)];
  const conflicts: Conflict[] = [];
  let next: (() => string) | undefined;
  for (const t of Object.keys(WRITTEN) as RecordTable[])
    for (const r of now.all(t)) {
      if (!r.life.on || now.visible(r)) continue;
      const child = t === "messages" || t === "exercises";
      const parent = t === "messages" ? now.get("chats", valueOf(r, "chatId")) : t === "exercises" ? now.get("situations", valueOf(r, "situationId")) : undefined;
      // A chat that has not arrived yet is not a deleted one.
      if (child ? !parent || isReady(r) : !before.has(recordKey(r)) || !was.visible(before.get(recordKey(r))!)) continue;
      const other = t === "errors" ? now.get(t, now.errorOf(r.id)) : undefined;
      let told = false;
      for (const field of WRITTEN[t]!) {
        const c = r.cells[field];
        const kept = other ? valueOf(other, field) : null;
        // Hidden before the account began counts as deleted. Only what the learner is known to have written is a loss.
        if (!c || c.v === null || c.v === "" || same(c.v, kept) || (other && knew(r.life, c)) || (c.at === BIRTH && t !== "errors" && parent?.life.on !== false)) continue;
        conflicts.push({ table: t, id: r.id, field, kept, dropped: c.v, reason: other ? "changed" : "deleted" });
        told = true;
        if (other) merged.set(recordKey(r), { ...r, life: withPast(r.life, [markOf(c)]) });
      }
      if (!child || !told) continue;
      // It cannot come back without its chat or situation. Deleting it tells the other devices that this is known.
      next ??= ticker(merged.values(), clock);
      const at = next();
      merged.set(recordKey(r), { ...r, life: { on: false, at, ...pastFor(at, seenOf(r)) }, cells: {} });
    }
  return conflicts;
}

/** Records to send now. */
export function pendingRecords(state: SyncState): SyncRecord[] {
  const all = toSet(state.records);
  return state.pending.flatMap((k) => all.get(k) ?? []);
}

/** The account accepted these. A record that changed again meanwhile stays pending. */
export function acknowledge(state: SyncState, sent: Iterable<SyncRecord>): SyncState {
  const all = toSet(state.records);
  const done = new Set([...sent].filter((r) => same(all.get(recordKey(r)), r)).map(recordKey));
  return { ...state, pending: state.pending.filter((k) => !done.has(k)) };
}
