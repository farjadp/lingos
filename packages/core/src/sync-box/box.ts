import { z } from "zod";
import { newCode, secretOf, type Code } from "./codes";
import { BoxError, derive, fromBase64url, randomBytes, toBase64url, utf8, type BoxCrypto, type Bytes } from "./crypto";

/**
 * What leaves a device for the learner's server, version 1.
 *
 *   byte 0        1, the version of this format
 *   bytes 1-12    random, new for every box
 *   the rest      AES-256-GCM, with its 16-byte tag at the end
 *
 * Each box is tied to its purpose, the vault and its own id. A box moved to another place does not open.
 * A part of a file is also tied to its number and to how many parts there are, and holds the fingerprint of the whole file.
 *
 *   data key   32 random bytes, on full devices only. Locks packages, files and the words keys
 *   words key  32 random bytes for each extension. Locks the words it adds, and opens nothing else
 *   recovery code  makes a key that locks a copy of the data key, and a proof for the server
 *   connection code  makes a key that locks the data key or a words key for ten minutes, and the id of that entry
 *
 * Where a device keeps the data key, its token and a `newVault` that is on its way: in the browser in an IndexedDB
 * database of their own, on the phone in secure storage. Never in localStorage, and never in the tables or the store that
 * `exportAll` writes into a backup: people send backup files to others. Wiping the app deletes that database too.
 * Every app needs a test that connects, makes a backup file, and searches it for the key, the token and the recovery code,
 * as base64url, base64, hex and a list of numbers. The same search has to find them in the place where they are kept.
 */
export type DataKey = Bytes & { readonly __key: "data" };
export type WordsKey = Bytes & { readonly __key: "words" };
export type Role = "full" | "words";
type Purpose = "package" | "file" | "recovery" | "invite-full" | "invite-words" | "words-key" | "word";

const VERSION = 1, IV = 12, TAG = 16, KEY = 32;
export const BOX_EXTRA = 1 + IV + TAG;
/** No body is larger than this. A free server may compute for 10 ms for each request, and larger bodies come close. */
export const MAX_BODY = 1024 * 1024;
export const MAX_PACKAGE = MAX_BODY - BOX_EXTRA;
const PRINT = 32;
/** Every part of a file holds this many bytes of it, only the last one may have fewer. */
export const FILE_PART = MAX_BODY - BOX_EXTRA - PRINT;
/** With its header. */
export const MAX_FILE = 7 * 1024 * 1024;
export const partCount = (fileBytes: number) => Math.max(1, Math.ceil(fileBytes / FILE_PART));
export const MAX_PARTS = partCount(MAX_FILE);
export const MAX_WORD = 16 * 1024;

const ID = /^[A-Za-z0-9_~-]{1,100}$/;
/** 16 random bytes. */
const VAULT = /^[A-Za-z0-9_-]{22}$/;
export const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
export const isVaultId = (v: unknown): v is string => typeof v === "string" && VAULT.test(v);

/** For packages, words and devices. Cannot be guessed and says nothing about the content. */
export const newId = (crypto: BoxCrypto) => toBase64url(randomBytes(crypto, 16));
export const newVaultId = newId;
export const newToken = (crypto: BoxCrypto) => toBase64url(randomBytes(crypto, KEY));
export const newDataKey = (crypto: BoxCrypto) => randomBytes(crypto, KEY) as DataKey;

/** `n` counts from 1. */
interface Part { n: number; of: number }

function about(purpose: Purpose, vaultId: string, id: string, part?: Part): Bytes {
  if (!isVaultId(vaultId) || !isId(id)) throw new BoxError("invalid");
  return utf8(`lingos/1/${purpose}/${vaultId}/${id}${part ? `/${part.n}/${part.of}` : ""}`);
}
const isKey = (key: unknown): key is Bytes => key instanceof Uint8Array && key.length === KEY;

async function lock(crypto: BoxCrypto, key: Bytes, purpose: Purpose, vaultId: string, id: string, plain: Bytes, max: number, part?: Part): Promise<Bytes> {
  const where = about(purpose, vaultId, id, part);
  if (!isKey(key) || !(plain instanceof Uint8Array)) throw new BoxError("invalid");
  if (plain.length > max) throw new BoxError("too_large");
  const iv = randomBytes(crypto, IV);
  let sealed: Bytes;
  try {
    sealed = await crypto.encrypt(key, iv, plain, where);
  } catch {
    throw new BoxError("no_crypto");
  }
  if (sealed.length !== plain.length + TAG) throw new BoxError("no_crypto");
  const box = new Uint8Array(1 + IV + sealed.length);
  box[0] = VERSION;
  box.set(iv, 1);
  box.set(sealed, 1 + IV);
  return box;
}

async function open(crypto: BoxCrypto, key: Bytes, purpose: Purpose, vaultId: string, id: string, box: Bytes, max: number, part?: Part): Promise<Bytes> {
  const where = about(purpose, vaultId, id, part);
  if (!isKey(key)) throw new BoxError("invalid");
  if (!(box instanceof Uint8Array) || box.length < BOX_EXTRA) throw new BoxError("damaged");
  if (box.length > max + BOX_EXTRA) throw new BoxError("too_large");
  if (box[0] !== VERSION) throw new BoxError(box[0] > VERSION ? "newer_box" : "damaged");
  let plain: Bytes;
  try {
    plain = await crypto.decrypt(key, box.slice(1, 1 + IV), box.slice(1 + IV), where);
  } catch {
    throw new BoxError("cannot_open");
  }
  return plain;
}

/** Version and content of a JSON box. An error from JSON.parse would quote the text, so it stops here. */
function content(plain: Bytes): Record<string, unknown> {
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain));
  } catch {
    throw new BoxError("damaged");
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new BoxError("damaged");
  const { v: version } = v as { v?: unknown };
  if (typeof version !== "number" || version < 1) throw new BoxError("damaged");
  if (version > 1) throw new BoxError("update_app");
  return v as Record<string, unknown>;
}

// Packages of records. What a record is belongs to the merge engine: check each one with its `parseRecord`.
//
// One id means one fixed set of records. The device saves the id together with exactly these records before the first
// try, and sends the same again until the server has answered. Records that were added meanwhile go under a new id.
// Otherwise the server keeps the first version, and the device believes that the newer records have arrived.

const packed = (records: readonly unknown[]) => utf8(JSON.stringify({ v: 1, records }));

export const lockPackage = async (crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, records: readonly unknown[]) =>
  lock(crypto, key, "package", vaultId, id, packed(records), MAX_PACKAGE);

export async function openPackage(crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, box: Bytes): Promise<unknown[]> {
  const { records } = content(await open(crypto, key, "package", vaultId, id, box, MAX_PACKAGE));
  if (!Array.isArray(records)) throw new BoxError("damaged");
  return records;
}

/** Fills packages up to the limit, in order. `tooLarge` can never be sent, and must not stop the others. */
export function splitRecords<T>(records: Iterable<T>): { packages: T[][]; tooLarge: T[] } {
  const packages: T[][] = [], tooLarge: T[] = [];
  const empty = packed([]).length;
  let now: T[] = [], size = empty;
  for (const r of records) {
    const bytes = utf8(JSON.stringify(r) ?? "null").length + 1;
    if (empty + bytes > MAX_PACKAGE) {
      tooLarge.push(r);
      continue;
    }
    if (now.length && size + bytes > MAX_PACKAGE) {
      packages.push(now);
      now = [];
      size = empty;
    }
    now.push(r);
    size += bytes;
  }
  if (now.length) packages.push(now);
  return { packages, tooLarge };
}

// Pictures and sounds, under the id they already have. What travels is always this content, never the data URL:
//
//   byte 0        1, the version of this content
//   byte 1        length of the type
//   then          the type, such as image/jpeg, in small letters and without parameters
//   the rest      the picture or sound itself
//
// It is cut into parts. Inside its lock, each part starts with the SHA-256 of the whole content. The server never sees
// that fingerprint, because it would show which known file somebody has.
//
// The content of an id never changes, so an upload can go on later, or on another device, with the missing parts.
// Repair, when the parts on the server do not open together: a device that has the original deletes the file there and
// sends it again. A device without the original never deletes it.
// After finishing an upload that already had parts on the server, get the whole file and open it once. Those parts may
// come from another version of the file, and nobody else will notice while the original is still here.

const TYPE = /^(image|audio)\/[a-z0-9][a-z0-9.-]{0,60}$/;

/** `data` is a `Media.data`. Two devices that write the same type differently still make the same content. */
export function fileContent(data: string): Bytes {
  const comma = typeof data === "string" ? data.slice(0, 200).indexOf(",") : -1;
  const head = /^data:([^;,]+)((?:;[^;,]*)*);base64$/i.exec(data?.slice(0, Math.max(comma, 0)) ?? "");
  const type = head?.[1].trim().toLowerCase() ?? "";
  // No image/svg+xml: it can hold scripts.
  if (!TYPE.test(type)) throw new BoxError("invalid");
  if (data.length > MAX_FILE * 1.4) throw new BoxError("too_large");
  let raw: string;
  try {
    raw = atob(data.slice(comma + 1));
  } catch {
    throw new BoxError("invalid");
  }
  const start = 2 + type.length;
  if (start + raw.length > MAX_FILE) throw new BoxError("too_large");
  const all = new Uint8Array(start + raw.length);
  all[0] = 1;
  all[1] = type.length;
  all.set(utf8(type), 2);
  for (let i = 0; i < raw.length; i++) all[start + i] = raw.charCodeAt(i);
  return all;
}

/** The opposite: a data URL for `Media.data`. */
export function mediaData(file: Bytes): string {
  if (file.length < 2 || file[0] < 1) throw new BoxError("damaged");
  if (file[0] > 1) throw new BoxError("update_app");
  const start = 2 + file[1], type = String.fromCharCode(...file.slice(2, start));
  if (file.length < start || !TYPE.test(type)) throw new BoxError("damaged");
  let raw = "";
  for (let i = start; i < file.length; i += 0x8000) raw += String.fromCharCode(...file.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(raw)}`;
}

export interface LockableFile { readonly content: Bytes; readonly print: Bytes; readonly of: number }
export async function prepareFile(crypto: BoxCrypto, data: string): Promise<LockableFile> {
  const content = fileContent(data);
  return { content, print: await crypto.sha256(content), of: partCount(content.length) };
}

/** Part `n` of a file, counted from 1. */
export async function lockFilePart(crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, { content, print, of }: LockableFile, n: number): Promise<Bytes> {
  if (!Number.isInteger(n) || n < 1 || n > of || print.length !== PRINT) throw new BoxError("invalid");
  const piece = content.subarray((n - 1) * FILE_PART, n * FILE_PART), plain = new Uint8Array(PRINT + piece.length);
  plain.set(print);
  plain.set(piece, PRINT);
  return lock(crypto, key, "file", vaultId, id, plain, PRINT + FILE_PART, { n, of });
}

/**
 * All parts in order, back to a `Media.data`. One that is missing, repeated, swapped, cut off, or from another file stops
 * everything, also when that other file was locked under the same id.
 */
export async function openFile(crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, parts: readonly Bytes[]): Promise<string> {
  const of = parts.length;
  if (!of) throw new BoxError("damaged");
  if (of > MAX_PARTS) throw new BoxError("too_large");
  const opened: Bytes[] = [];
  for (const [i, box] of parts.entries()) {
    const plain = await open(crypto, key, "file", vaultId, id, box, PRINT + FILE_PART, { n: i + 1, of });
    const size = plain.length - PRINT;
    if (size < 1 || (i < of - 1 && size !== FILE_PART) || !equal(plain, opened[0] ?? plain)) throw new BoxError("damaged");
    opened.push(plain);
  }
  const content = new Uint8Array(opened.reduce((n, p) => n + p.length - PRINT, 0));
  if (content.length > MAX_FILE) throw new BoxError("too_large");
  opened.forEach((p, i) => content.set(p.subarray(PRINT), i * FILE_PART));
  if (!equal(opened[0], await crypto.sha256(content))) throw new BoxError("damaged");
  return mediaData(content);
}
const equal = (a: Bytes, b: Bytes) => a.length >= PRINT && b.length >= PRINT && a.subarray(0, PRINT).every((x, i) => x === b[i]);

// Keys inside boxes. They travel in JSON, so as base64url.

const lockKey = async (crypto: BoxCrypto, by: Bytes, purpose: Purpose, vaultId: string, id: string, key: Bytes) => {
  if (!isKey(key)) throw new BoxError("invalid");
  return toBase64url(await lock(crypto, by, purpose, vaultId, id, key, KEY));
};
const openKey = async (crypto: BoxCrypto, by: Bytes, purpose: Purpose, vaultId: string, id: string, body: string) => {
  const key = await open(crypto, by, purpose, vaultId, id, fromBase64url(body, KEY + BOX_EXTRA), KEY);
  if (!isKey(key)) throw new BoxError("damaged");
  return key;
};

/** Sent to the server, which keeps only `storedHash` of it. It does not open the locked copy. */
export const recoveryProof = async (crypto: BoxCrypto, code: Code<"recovery">) => toBase64url(await derive(crypto, "recovery/proof", secretOf("recovery", code)));
const recoveryKey = (crypto: BoxCrypto, code: Code<"recovery">) => derive(crypto, "recovery/key", secretOf("recovery", code));

export const lockRecovery = async (crypto: BoxCrypto, code: Code<"recovery">, vaultId: string, key: DataKey) =>
  ({ recoveryProof: await recoveryProof(crypto, code), recoveryBody: await lockKey(crypto, await recoveryKey(crypto, code), "recovery", vaultId, "copy", key) });
export const openRecovery = async (crypto: BoxCrypto, code: Code<"recovery">, vaultId: string, recoveryBody: string) =>
  (await openKey(crypto, await recoveryKey(crypto, code), "recovery", vaultId, "copy", recoveryBody)) as DataKey;

/**
 * What a claim and a restart are made of. Everything in it is new, always together: a restart that keeps the recovery
 * code would leave the person who stole it a way back. Save all of it on the device before sending, next to the old key
 * and token. What to do when the answer gets lost is written at `/restart` in the list of routes.
 */
export async function newVault(crypto: BoxCrypto) {
  const vaultId = newVaultId(crypto), key = newDataKey(crypto), code = newCode(crypto, "recovery");
  return { key, code, send: { vaultId, ...(await lockRecovery(crypto, code, vaultId, key)) } };
}

const kindOf = { full: "connect_full", words: "connect_words" } as const;
const roleOf = (code: Code<"connect_full" | "connect_words">): Role => (code.kind === "connect_words" ? "words" : "full");
const connectKey = (crypto: BoxCrypto, code: Code<"connect_full" | "connect_words">) => derive(crypto, "connect/key", secretOf(code.kind, code));

/** Whoever knows it can collect the entry once, so the server gets it only from the new device. */
export const inviteId = async (crypto: BoxCrypto, code: Code<"connect_full" | "connect_words">) => toBase64url(await derive(crypto, "connect/id", secretOf(code.kind, code)));

/**
 * What the server stores in place of a token, a proof or an invite id. Useless for signing in.
 * Look rows up by this hash: then the time of a comparison says nothing about the secret.
 */
export const storedHash = async (crypto: BoxCrypto, what: "token" | "recovery" | "invite" | "setup", value: string) => toBase64url(await derive(crypto, `stored/${what}`, value));

export interface Invite { inviteHash: string; role: Role; body: string; wordsKey?: string; recoveryVersion: number }

/**
 * One new device. A full device gets the data key. An extension gets a new key that only locks words, and the data key
 * locks a copy of it for the other devices, tied to `inviteHash`.
 *
 * `recoveryVersion` is the one this device knows, never the one in `/me`. Ask for `/me` first, and when `newCodeNeeded`
 * says so, warn before making the invite. The new device begins with this number, so it notices a change by a thief too.
 */
export async function newInvite<R extends Role>(crypto: BoxCrypto, dataKey: DataKey, vaultId: string, role: R, recoveryVersion: number): Promise<{ code: Code<(typeof kindOf)[R]>; invite: Invite }> {
  const code = newCode(crypto, kindOf[role]) as Code<(typeof kindOf)[R]>;
  const inviteHash = await storedHash(crypto, "invite", await inviteId(crypto, code));
  const key = role === "words" ? (randomBytes(crypto, KEY) as Bytes) : dataKey;
  const body = await lockKey(crypto, await connectKey(crypto, code), `invite-${role}`, vaultId, "key", key);
  return { code, invite: { inviteHash, role, body, recoveryVersion, ...(role === "words" && { wordsKey: await lockKey(crypto, dataKey, "words-key", vaultId, inviteHash, key) }) } };
}

/** The code decides the role, not the server's answer. */
export async function openInvite<K extends "connect_full" | "connect_words">(crypto: BoxCrypto, code: Code<K>, vaultId: string, body: string): Promise<K extends "connect_words" ? WordsKey : DataKey> {
  return (await openKey(crypto, await connectKey(crypto, code), `invite-${roleOf(code)}`, vaultId, "key", body)) as never;
}
export const openWordsKey = async (crypto: BoxCrypto, key: DataKey, vaultId: string, inviteHash: string, body: string) =>
  (await openKey(crypto, key, "words-key", vaultId, inviteHash, body)) as WordsKey;

// Words from the extension. Whoever steals its key can write these, so they are checked like input from a stranger.

/** Direction marks can make a text look like another one. The half-space of Persian is not one of them. */
export const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
/** Takes up no place on the screen, or an empty one. Written out, because not every phone knows \p{…} in a pattern. */
const UNSEEN = /[\s\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]|\ud82f[\udca0-\udca3]|\ud834[\udd73-\udd7a]|[\udb40-\udb43][\udc00-\udfff]/g;
export const canBeSeen = (text: string) => text.replace(UNSEEN, "") !== "";
const line = (max: number) => z.string().max(max).refine((s) => !HIDDEN.test(s));
/** Plain text from a web page, without the marks of card text. The extension takes hidden characters out before it locks. */
export const NewWord = z.strictObject({ headword: line(200).refine(canBeSeen), fa: line(500), example: line(1000).optional(), addedAt: z.iso.datetime() });
export type NewWord = z.infer<typeof NewWord>;

export async function lockWord(crypto: BoxCrypto, key: WordsKey, vaultId: string, id: string, word: NewWord): Promise<string> {
  const ok = NewWord.safeParse(word);
  if (!ok.success) throw new BoxError("invalid");
  return toBase64url(await lock(crypto, key, "word", vaultId, id, utf8(JSON.stringify({ v: 1, word: ok.data })), MAX_WORD));
}
export async function openWord(crypto: BoxCrypto, key: WordsKey, vaultId: string, id: string, body: string): Promise<NewWord> {
  const plain = await open(crypto, key, "word", vaultId, id, fromBase64url(body, MAX_WORD + BOX_EXTRA), MAX_WORD);
  let read: Record<string, unknown>;
  try {
    read = content(plain);
  } catch (e) {
    // An extension must not be able to stop syncing on every device, so its "newer" counts for this word only.
    throw e instanceof BoxError && e.code === "update_app" ? new BoxError("newer_box") : e;
  }
  const ok = NewWord.safeParse(read.word);
  if (!ok.success) throw new BoxError("damaged");
  return ok.data;
}

/**
 * What to do with a word that did not open. `damaged` and `cannot_open` never get better, so it leaves the inbox and the
 * next ones have room. Everything else may work later, for example after an update of the app.
 *
 * `removed`: the extension is no longer in the list of devices. Then nothing that does not open may stay, or a stolen
 * extension could fill the inbox for good. Ask for the words first and for the list of devices after that. The other way
 * round, an extension that was connected in between would look removed. `no_crypto` says something about this device and not about the word.
 */
export const dropsWord = (e: unknown, removed: boolean) =>
  e instanceof BoxError && (e.code === "damaged" || e.code === "cannot_open" || (removed && (e.code === "newer_box" || e.code === "too_large")));
