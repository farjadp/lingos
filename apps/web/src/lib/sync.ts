import { fetchNetwork, offlineContent, SyncClient, TABLES, webCrypto, type Book, SyncError, type DeviceRows, type Dump, type Missing, type MissingAnswer, type SecretStore, type SyncDb, type SyncStatus } from "@lingos/core";
import Dexie, { type EntityTable } from "dexie";
import { useSyncExternalStore } from "react";
import { applyContent } from "./content";
import { db } from "./db";
import { APP_VERSION, SYNC_HERE } from "@/lib/sync-here";

/**
 * Sync in the browser: storage, one client for this window, and when to sync. The rules are in
 * `packages/core/src/sync-client/README.md`. Errors here can hold learner text, so nothing logs them.
 */

/** The key and the token. A database of its own, so that no backup and nothing that walks through "lingos" meets them. */
const vault = new Dexie("lingos-sync", { chromeTransactionDurability: "strict" }) as Dexie & { secret: EntityTable<{ key: "one"; text: string }, "key"> };
vault.version(1).stores({ secret: "key" });
const secrets: SecretStore = {
  read: async () => (await vault.secret.get("one"))?.text,
  write: async (text) => void (await vault.secret.put({ key: "one", text })),
  clear: () => vault.secret.clear(),
};

const store: SyncDb = {
  /** Reading, thinking and saving in one transaction: a review saved at the same moment is before it or after it. */
  transaction: <T>(withRows: boolean, work: Parameters<SyncDb["transaction"]>[1]) =>
    db.transaction("rw", withRows ? [...TABLES.map((t) => db.table(t)), db.sync] : [db.sync], async () => {
      const rows: DeviceRows = {};
      if (withRows) for (const t of TABLES) rows[t] = t === "media" ? (await db.media.toCollection().primaryKeys()).map((id) => ({ id })) : await db.table(t).toArray();
      const { out, book, changes } = work(rows, (await db.sync.get("book"))?.value as Book | undefined);
      if (withRows) for (const t of TABLES) {
        const del = changes?.del[t], put = changes?.put[t];
        if (del?.length) await db.table(t).bulkDelete(del);
        if (put?.length) await db.table(t).bulkPut(put);
      }
      if (book === null) await db.sync.clear();
      else if (book) await db.sync.put({ key: "book", value: book });
      return out as T;
    }) as Promise<T>,
  file: async (id) => (await db.media.get(id))?.data,
  saveFile: async (id, data) => void (await db.media.put({ id, data })),
  applyContent: async () => {
    const { value, from } = offlineContent(await db.cache.get("content"));
    await applyContent(value, from);
  },
};

/** Locking needs https or this computer itself, and two windows must be able to take turns. */
export const canSync = () => SYNC_HERE && typeof window !== "undefined" && isSecureContext && !!globalThis.crypto?.subtle && !!navigator.locks;

let client: SyncClient | undefined;
/** Ask `canSync` first. */
export const syncClient = () => (client ??= new SyncClient({
  db: store, secrets, crypto: webCrypto(), network: fetchNetwork(), now: () => new Date(), app: APP_VERSION, wordsDeck: "از وب",
  alone: (work) => navigator.locks.request("lingos-sync", work) as ReturnType<typeof work>,
  onStatus: (status) => show({ ...shown, status }),
}));

// ---------------------------------------------------------------- what the screens show

/** `failed`: something broke that has no text of its own. */
interface Shown { status?: SyncStatus; failed: boolean }
let shown: Shown = { failed: false };
const screens = new Set<() => void>();
function show(next: Shown) {
  shown = next;
  screens.forEach((f) => f());
}
const NONE: Shown = { failed: false };
/** Empty until the first look, and always where sync cannot work. */
export const useSync = () => useSyncExternalStore((f) => { screens.add(f); return () => { screens.delete(f); }; }, () => shown, () => NONE);
const look = async () => {
  try {
    show({ ...shown, status: await syncClient().status() });
  } catch {
    show({ ...shown, failed: true });
  }
};

// ---------------------------------------------------------------- when to sync

const QUIET = 30_000, LONGEST_QUIET = 5 * 60_000, SHORTEST = 10_000, LONGEST_WAIT = 60 * 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;
let firstChange = 0, lastTry = 0, fails = 0;

function plan(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}
/** Without a connection it sends nothing. Never throws. */
export async function syncNow(work: () => Promise<SyncStatus> = () => syncClient().sync()): Promise<SyncStatus | undefined> {
  clearTimeout(timer);
  timer = undefined;
  firstChange = 0;
  lastTry = Date.now();
  let status: SyncStatus | undefined;
  try {
    status = await work();
    show({ status, failed: false });
  } catch {
    show({ ...shown, failed: true });
  }
  fails = !status || status.problem === "no_network" || status.problem === "server_busy" ? fails + 1 : 0;
  if (fails) plan(Math.min(QUIET * 2 ** fails, LONGEST_WAIT));
  return status;
}

/** Half a minute after the last change, but not later than a few minutes into a long exercise. */
function changed() {
  if (fails || shown.status?.connection !== "connected") return;
  firstChange ||= Date.now();
  plan(Math.max(0, Math.min(QUIET, firstChange + LONGEST_QUIET - Date.now())));
}

let started = false;
export function startSync() {
  if (started || !canSync()) return;
  started = true;
  // Also for changes from other windows. The names look like idb://lingos/cards/.
  Dexie.on("storagemutated", (parts) => {
    const tables = new Set(Object.keys(parts).filter((k) => k.startsWith("idb://lingos/")).map((k) => k.split("/")[3]));
    if (tables.has("sync")) void look();
    if (TABLES.some((t) => tables.has(t))) changed();
  });
  document.addEventListener("visibilitychange", () => {
    // After a failure the longer wait goes on.
    if (document.visibilityState === "visible" && !fails && Date.now() - lastTry > SHORTEST) void syncNow();
  });
  addEventListener("online", () => void syncNow());
  void look().then(() => syncNow());
}

// ---------------------------------------------------------------- for the functions that touch everything

/**
 * Before "delete everything". It waits for a sync that is running. The server may be out of reach: then this device stays
 * in the list of the others, but the key is gone here.
 */
export async function disconnectFirst() {
  if (!canSync()) return;
  await syncClient().disconnect().catch(() => secrets.clear());
}

/** Asked anew, because another window may have connected a moment ago. */
export const isConnected = async () => canSync() && (await syncClient().status()).connection === "connected";

/**
 * Joins a backup file with all devices. `choose` is asked when things are gone here; undefined stops. Only `joined` means
 * that the file is really in; with every other answer nothing of it is.
 */
export async function addFile(dump: Dump, choose: (gone: Missing) => Promise<MissingAnswer | undefined>): Promise<"joined" | "cancelled" | "no_network" | "failed"> {
  try {
    let question = await syncClient().addBackup(dump);
    while (question) {
      const choice = await choose(question);
      if (!choice) return "cancelled";
      question = await syncClient().addBackup(dump, { question, choice });
    }
  } catch (e) {
    return e instanceof SyncError && ["no_network", "server_busy", "daily_limit"].includes(e.code) ? "no_network" : "failed";
  }
  void syncNow();
  return "joined";
}
