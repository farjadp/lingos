/**
 * From the first real installation on, never change an entry. Add one at the end.
 *
 * Tokens, proofs and invite ids are stored only as hashes, keys only locked. The names of devices are readable.
 */
export const MIGRATIONS = [
  `CREATE TABLE server (one INTEGER PRIMARY KEY CHECK (one = 1), vault_id TEXT NOT NULL, recovery_hash TEXT NOT NULL,
     recovery_body TEXT NOT NULL, recovery_version INTEGER NOT NULL, claimed_at TEXT NOT NULL);
   CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, role TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
     created_at TEXT NOT NULL, last_seen TEXT NOT NULL);
   CREATE TABLE invites (hash TEXT PRIMARY KEY, made_by TEXT NOT NULL, role TEXT NOT NULL, body TEXT NOT NULL, words_key TEXT, expires_at INTEGER NOT NULL, used_by TEXT,
     recovery_version INTEGER NOT NULL);
   CREATE TABLE packages (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, bytes INTEGER NOT NULL, body BLOB NOT NULL);
   CREATE TABLE files (id TEXT PRIMARY KEY, of INTEGER NOT NULL, touched_at INTEGER NOT NULL, done INTEGER NOT NULL);
   CREATE INDEX unfinished ON files (touched_at) WHERE done = 0;
   CREATE TABLE parts (file_id TEXT NOT NULL, n INTEGER NOT NULL, body BLOB NOT NULL, UNIQUE (file_id, n));
   CREATE TABLE words_keys (device_id TEXT PRIMARY KEY, invite_hash TEXT NOT NULL, body TEXT NOT NULL);
   CREATE TABLE words (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, device_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE INDEX words_of ON words (device_id);`,
];
/** What belongs to one vault. A restart clears these. */
export const DATA_TABLES = ["packages", "files", "parts", "invites", "words_keys", "words"];
