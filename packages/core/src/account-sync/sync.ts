import { captureChanges, captureFirst, hiddenByJoin, type Missing, type MissingAnswer, type Skipped } from "./capture";
import { findLosses, mergeSets, toSet, withPast, type Conflict } from "./merge";
import { BIRTH, deviceOf, goodClock, isReady, knew, markOf, NO_READY, pastFor, recordKey, same, seenOf, stampsOf, stampTime, ticker, type Clock, type RecordSet, type RecordTable, type Stamp, type SyncRecord } from "./record";
import { applyRecords, look, metaOf, valueOf, type DeviceRows, type RowChanges } from "./view";

/** What a device keeps next to its tables. It is not part of a backup. */
export interface SyncState {
  records: SyncRecord[];
  /** Keys of records the account does not have yet. */
  pending: string[];
  /** The times this device gave to changes since it joined, from and to. Everything the account has is one range. */
  own?: [Stamp, Stamp][];
  /** The device had the mark of "delete everything" at the last step, so it is not news. */
  noReady?: boolean;
}

export interface SyncInput {
  /** null: this device joins now. Give it everything the account has in this first step. */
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
   * Things are gone from this device as if its data was lost, replaced or all deleted, or a device that
   * joins would hide them. Nothing was done: save nothing, and do not move the place in the account
   * forward. Ask the learner, then call again with the same input and `missing`.
   */
  confirm: Missing | null;
  /**
   * Another device uses the id of this one, for example because this phone was copied or restored from
   * a system backup. Nothing was done: save nothing. Call `renameDevice` with a new id, then sync again.
   */
  idInUse: boolean;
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
  const arrived = [...remote];
  const incoming = toSet(arrived);
  const captured = state ? captureChanges(toSet(state.records), rows, clock, missing, state.noReady) : captureFirst(rows, missing);
  const wrongClock = !goodClock(clock);
  const idInUse = arrived.some((r) => isForeign(r, clock.device, state?.own));
  const confirm = state ? captured.confirm : missing ? null : hiddenByJoin(incoming, rows);
  if (idInUse || confirm)
    return {
      state: state ?? { records: [], pending: [] }, changes: { put: {}, del: {}, missingMedia: [] }, confirm, idInUse,
      conflicts: [], skipped: captured.skipped, clockWarning: wrongClock,
    };

  const local = mergeSets(captured.records, add);
  const joined = mergeSets(local, incoming);

  const conflicts: Conflict[] = [...captured.overwritten];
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
  const changes = applyRecords(merged, rows);
  const unmark = missing === "restore" && captured.wiped && metaOf(rows, NO_READY) !== undefined;
  const noReady = !unmark && metaOf(rows, NO_READY) === true;
  if (unmark) changes.del.meta = [...(changes.del.meta ?? []), NO_READY].sort();
  const own = [...(state?.own ?? []), ...rangeOf(merged.values(), clock.device, state?.own)];
  return {
    state: { records: [...merged.values()], pending: [...pending], ...(own.length && { own }), ...(noReady && { noReady }) },
    changes,
    confirm: null,
    idInUse: false,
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

/** A change under this device's id that this device did not make. */
const isForeign = (r: SyncRecord, device: string, own?: [Stamp, Stamp][]) => rangeOf([r], device, own).length > 0;
/** From the first to the last time of this device that is not in `own` yet. */
function rangeOf(records: Iterable<SyncRecord>, device: string, own: [Stamp, Stamp][] = []): [Stamp, Stamp][] {
  let range: [Stamp, Stamp] | undefined;
  for (const r of records)
    for (const s of stampsOf(r))
      if (deviceOf(s) === device && !own.some(([a, b]) => s >= a && s <= b)) range = range ? [s < range[0] ? s : range[0], s > range[1] ? s : range[1]] : [s, s];
  return range ? [range] : [];
}

/**
 * The state of a phone that was copied or restored, for a new device id. Changes that wait to be sent
 * get the new id too: under the old one, the others would take them for later work of the first phone.
 *
 * A card that was deleted and brought back, and waits with another change, can win over a newer version
 * when the new id sorts after the old one. The version that lost is in `conflicts`.
 */
export function renameDevice(state: SyncState, from: string, to: string): SyncState {
  const wait = new Set(state.pending);
  const move = <T extends { at: Stamp }>(x: T): T => (deviceOf(x.at) === from ? { ...x, at: x.at.slice(0, -from.length) + to } : x);
  const records = state.records.map((r) => (!wait.has(recordKey(r)) ? r : {
    ...r, life: move(r.life), cells: Object.fromEntries(Object.entries(r.cells).map(([f, c]) => [f, move(c)])),
  }));
  const own = rangeOf(records, to);
  return { ...state, records, own: own.length ? own : undefined };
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
  const pending = state.pending.filter((k) => !done.has(k));
  const { own } = state;
  return { ...state, pending, ...(own && !pending.length && { own: [[own[0][0], own.at(-1)![1]]] as [Stamp, Stamp][] }) };
}
