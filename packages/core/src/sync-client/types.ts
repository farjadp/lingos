import type { Conflict, DeviceRows, Missing, MissingAnswer, RowChanges, SyncRecord, SyncState } from "../account-sync";
import type { AnswerOf, BoxCrypto, BoxProblem, Bytes, ErrorCode, RequestOf, Storage } from "../sync-box";

export type DeviceInfo = RequestOf<"connect">["device"];
export type DeviceList = AnswerOf<"me">["devices"];

/**
 * What an app gives to the client. Each part is small, and none of it knows about locking or merging.
 */
export interface SyncPlatform {
  db: SyncDb;
  secrets: SecretStore;
  crypto: BoxCrypto;
  /** Throws when there is no answer. `fetchNetwork` is enough in a browser. */
  network: Network;
  now(): Date;
  /** Version of the app. After an update the client tries what it could not read before. */
  app: string;
  /** Name of the deck for words from the browser extension. Made when the first one arrives. */
  wordsDeck: string;
  /** Lets only one window work at a time. In a browser: `(work) => navigator.locks.request("lingos-sync", work)`. */
  alone?<T>(work: () => Promise<T>): Promise<T>;
  /** After each change of `status`. */
  onStatus?(status: SyncStatus): void;
}

export interface SyncDb {
  /**
   * One transaction over every learner table and the book. `work` never waits. Save all it returns, or nothing.
   *
   * `rows`: every table of a backup, only the ids for `media`. `{}` is enough when `withRows` is false.
   * `book`: one value in a table of its own, in the same database. Not in `TABLES`, so it never enters a backup.
   * In the answer, `book` undefined leaves it as it is, and null deletes it.
   */
  transaction<T>(withRows: boolean, work: (rows: DeviceRows, book: Book | undefined) => Saved<T>): Promise<T>;
  /** `Media.data` */
  file(id: string): Promise<string | undefined>;
  saveFile(id: string, data: string): Promise<void>;
  /** Apply the ready-made content again, as after an update of the app. Called after the answer `restore`. */
  applyContent(): Promise<void>;
}
export interface Saved<T> { out: T; book?: Book | null; changes?: RowChanges }

/**
 * One text with the key and the token. In the browser in an IndexedDB database of its own, on the phone in secure
 * storage that stays on this device. Never in localStorage or in the learner database, and never in a backup or a log.
 */
export interface SecretStore {
  read(): Promise<string | undefined>;
  write(text: string): Promise<void>;
  clear(): Promise<void>;
}

export interface Network {
  (request: { method: string; url: string; headers: Record<string, string>; body?: Bytes }): Promise<{ status: number; body: Bytes }>;
}

/** What sync remembers next to the learner's tables. It holds learner text, so "delete everything" deletes it too. */
export interface Book {
  v: 1;
  /** The vault and device this book belongs to. Other ones in the secret store: everything is compared again. */
  vault: string;
  device: string;
  state: SyncState | null;
  /** The last package that was read. */
  seen: number;
  /** Packages on their way. The same id always goes with the same records. */
  outbox: { id: string; records: SyncRecord[] }[];
  /** Packages that did not open here. */
  skipped: { seq: number; why: BoxProblem }[];
  /** For `startOver`. */
  startedOver?: string;
  due: boolean;
  /** `up`: on the server. `cannot`: too large, or not a picture or sound. It stays here. */
  files: Record<string, "up" | "cannot">;
  /** When to ask again for a file that was not there. */
  askAgain: Record<string, string>;
  /** Words from an extension and the card each became. They leave the server after the card has arrived there. */
  words: { id: string; card: string }[];
  /** What the learner wrote that lost. Kept until the learner has seen it. */
  conflicts: Conflict[];
  app: string;
  lastSynced?: string;
  /** This device was removed, or the server was emptied. */
  removed?: boolean;
}

export type SyncProblem =
  | ErrorCode | BoxProblem | "no_network"
  /** `connect`, `claim` or `recover` while connected. */
  | "already_connected"
  | "wrong_address"
  /** Somebody else made a new recovery code. Ask before going on. */
  | "new_code_needed";

/** Holds only fixed words, and the name of a device for `already_used`. */
export class SyncError extends Error {
  constructor(readonly code: SyncProblem, readonly by?: string) {
    super(`sync: ${code}`);
    this.name = "SyncError";
  }
}

/** Everything a screen needs, as data. The words for it belong to the app; `NOTICES` has some of them. */
export interface SyncStatus {
  /** `removed`: was connected, and the server does not know this device any more. All learning data is still here. */
  connection: "none" | "connected" | "removed";
  /**
   * The answer to this got lost. Do the same again: it goes on from there. After `restart`, `sync` only finds out whether
   * it had worked, and this goes away then. Until then the old connection works as before.
   */
  unfinished?: "claim" | "restart";
  syncing: boolean;
  lastSynced?: string;
  /** Why the last sync stopped. `no_network`, `server_busy` and `daily_limit` pass by themselves. */
  problem?: SyncProblem;
  /** Before this, `sync` does nothing. */
  retryAt?: string;
  /** Things are gone here. Nothing is sent or received until `answer`. */
  question?: Missing;
  storage: Storage;
  /** The recovery code on paper may not work any more, and it was not this person: warn at once. */
  newCodeNeeded: boolean;
  /** There is a recovery code that the person has not written down yet: `recoveryCode()`. */
  codeToWrite: boolean;
  /** Changes that the server does not have yet, as of the last sync. */
  waiting: number;
  conflicts: number;
  /** Pictures and sounds that cannot travel. */
  filesOnlyHere: number;
  /** Packages that this version could not read. */
  unreadable: number;
  /** One of the clocks is wrong by more than a day. */
  clockWarning: boolean;
}

export interface Answer { question: Missing; choice: MissingAnswer }

/** What is in the secret store. */
export interface Secrets {
  v: 1;
  server: string;
  me: DeviceInfo;
  /** All of these are there when the device is connected. */
  on?: { vaultId: string; key: string; token: string; device: string; known: number };
  /** Until the person says that it is written down. */
  code?: string;
  /** A claim or restart whose answer has not arrived. */
  next?: { via: "claim" | "restart"; vaultId: string; key: string; code: string; recoveryProof: string; recoveryBody: string };
}
