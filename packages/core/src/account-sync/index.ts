/**
 * Joins one learner's data from several devices. Pure functions: no network, no encryption, no
 * database. Merging happens on devices, from records they have already unlocked.
 *
 * Rules for the app that calls it:
 * - Rows and state are in one database, and one step reads and saves both in one transaction.
 * - A device gets a new random id each time it joins, and after a restore from a system backup. The id
 *   and the access token are in storage that never enters a backup. `idInUse` is the last safety net.
 * - The first step of a device that joins gets everything the account has.
 * - `confirm` or `idInUse`: save nothing. Ask the learner, or take a new id, and call again.
 * - While connected, a backup file is joined with `add`. A real replace first says that it changes all
 *   devices, and saves a file of the current state.
 * - `restore` brings back things that are gone. It does not bring back newer text that a file replaced:
 *   that text is in `conflicts`, and the words on the screen must say so. The learner's own edits since
 *   the last sync are listed there too, because nothing can tell them from the file.
 * - After `restore`, apply the ready-made content again: "delete everything" took the unused items too.
 * - Items that stay away because of `noReadyContent` do not go in `hidden`. That list is only for what the
 *   learner deleted, and it hides on all devices. `planSync` has `noNew` for the others.
 * - `delete` after a real replace does not report the newer text that the file replaced.
 */
export { acknowledge, pendingRecords, renameDevice, syncDevice, type SyncInput, type SyncResult, type SyncState } from "./sync";
export { captureChanges, captureFirst, recordsOfBackup, type Captured, type Missing, type MissingAnswer, type Skipped } from "./capture";
export { findLosses, mergeRecord, mergeSets, toSet, type Conflict } from "./merge";
export {
  parseRecord, RECORD_FORMAT, RECORD_TABLES, RecordError, recordKey,
  type Clock, type RecordSet, type RecordTable, type SyncRecord,
} from "./record";
export { applyRecords, type DeviceRows, type RowChanges } from "./view";
export { scheduleOf } from "./schedule";
