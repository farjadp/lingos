import { captureChanges, captureFirst, type Skipped } from "./capture";
import { findConflicts, mergeSets, type Conflict } from "./merge";
import { recordKey, same, stampsOf, stampTime, toSet, type Clock, type RecordSet, type SyncRecord } from "./record";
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
  /** Decrypted records from the account, each checked with `parseRecord`. */
  remote?: Iterable<SyncRecord>;
  /** Records of a backup that joins this device: see `recordsOfBackup`. */
  add?: RecordSet;
  clock: Clock;
}

export interface SyncResult {
  state: SyncState;
  changes: RowChanges;
  /** What the learner wrote that lost. Show it or keep it; nothing else remembers it. */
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
export function syncDevice({ state, rows, remote = [], add = new Map(), clock }: SyncInput): SyncResult {
  const base = toSet(state?.records ?? []);
  const captured = state ? captureChanges(base, rows, clock) : captureFirst(rows);
  const local = mergeSets(captured.records, add);
  const incoming = toSet(remote);
  const merged = mergeSets(local, incoming);

  const pending = new Set([...(state?.pending ?? []), ...captured.changed]);
  for (const k of add.keys()) if (!same(local.get(k), captured.records.get(k))) pending.add(k);
  for (const [k, r] of incoming) if (same(merged.get(k), r)) pending.delete(k); else pending.add(k);

  const conflicts = [...findConflicts(base, captured.records, add), ...findConflicts(base, local, incoming)];
  // A new message in a chat, or a new exercise for a situation, that was deleted on another device.
  const v = look(merged);
  for (const t of ["messages", "exercises"] as const)
    for (const r of v.all(t)) {
      const gone = t === "messages" ? v.get("chats", valueOf(r, "chatId")) : v.get("situations", valueOf(r, "situationId"));
      if (!base.has(recordKey(r)) && r.life.on && gone && !v.visible(r)) {
        const field = t === "messages" ? "text" : "question";
        conflicts.push({ table: t, id: r.id, field, kept: null, dropped: valueOf(r, field), reason: "deleted" });
      }
    }

  const limit = clock.now.getTime() + DAY;
  const late = (r: SyncRecord) => {
    for (const s of stampsOf(r)) if (stampTime(s) > limit) return true;
    return r.table === "reviews" && Date.parse(String(valueOf(r, "reviewedAt"))) > limit;
  };
  return {
    state: { records: [...merged.values()], pending: [...pending] },
    changes: applyRecords(merged, rows),
    conflicts,
    skipped: captured.skipped,
    clockWarning: [...merged.values()].some(late),
  };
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
