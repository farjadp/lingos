/**
 * Joins one learner's data from several devices. Pure functions: no network, no encryption, no
 * database. Merging happens on devices, from records they have already unlocked.
 */
export { acknowledge, pendingRecords, syncDevice, type SyncInput, type SyncResult, type SyncState } from "./sync";
export { captureChanges, captureFirst, recordsOfBackup, type Captured, type Skipped } from "./capture";
export { findConflicts, mergeRecord, mergeSets, type Conflict } from "./merge";
export {
  parseRecord, RECORD_FORMAT, RECORD_TABLES, RecordError, recordKey, toSet,
  type Clock, type RecordSet, type RecordTable, type SyncRecord,
} from "./record";
export { applyRecords, type DeviceRows, type RowChanges } from "./view";
export { scheduleOf } from "./schedule";
