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
 *
 *   data key   32 random bytes, on full devices only. Locks packages, files and the words keys
 *   words key  32 random bytes for each extension. Locks the words it adds, and opens nothing else
 *   recovery code  makes a key that locks a copy of the data key, and a proof for the server
 *   connection code  makes a key that locks the data key or a words key for ten minutes, and the id of that entry
 */
export type DataKey = Bytes & { readonly __key: "data" };
export type WordsKey = Bytes & { readonly __key: "words" };
export type Role = "full" | "words";
type Purpose = "package" | "file" | "recovery" | "invite-full" | "invite-words" | "words-key" | "word";

const VERSION = 1, IV = 12, TAG = 16, KEY = 32;
export const BOX_EXTRA = 1 + IV + TAG;
const MiB = 1024 * 1024;
/** A package is filled up to here. */
export const PACKAGE_TARGET = MiB;
/** One record that is larger still travels, alone, up to here. */
export const MAX_PACKAGE = 4 * MiB;
export const MAX_FILE = 7 * MiB;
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

function about(purpose: Purpose, vaultId: string, id: string): Bytes {
  if (!isVaultId(vaultId) || !isId(id)) throw new BoxError("invalid");
  return utf8(`lingos/1/${purpose}/${vaultId}/${id}`);
}
const isKey = (key: unknown): key is Bytes => key instanceof Uint8Array && key.length === KEY;

async function lock(crypto: BoxCrypto, key: Bytes, purpose: Purpose, vaultId: string, id: string, plain: Bytes, max: number): Promise<Bytes> {
  const where = about(purpose, vaultId, id);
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

async function open(crypto: BoxCrypto, key: Bytes, purpose: Purpose, vaultId: string, id: string, box: Bytes, max: number): Promise<Bytes> {
  const where = about(purpose, vaultId, id);
  if (!isKey(key)) throw new BoxError("invalid");
  if (!(box instanceof Uint8Array) || box.length < BOX_EXTRA) throw new BoxError("damaged");
  if (box.length > max + BOX_EXTRA) throw new BoxError("too_large");
  if (box[0] !== VERSION) throw new BoxError(box[0] > VERSION ? "update_app" : "damaged");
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

const packed = (records: readonly unknown[]) => utf8(JSON.stringify({ v: 1, records }));

export const lockPackage = async (crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, records: readonly unknown[]) =>
  lock(crypto, key, "package", vaultId, id, packed(records), MAX_PACKAGE);

export async function openPackage(crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, box: Bytes): Promise<unknown[]> {
  const { records } = content(await open(crypto, key, "package", vaultId, id, box, MAX_PACKAGE));
  if (!Array.isArray(records)) throw new BoxError("damaged");
  return records;
}

/** Shares records out over packages, in order. `tooLarge` can never be sent, and must not stop the others. */
export function splitRecords<T>(records: Iterable<T>, target = PACKAGE_TARGET): { packages: T[][]; tooLarge: T[] } {
  const packages: T[][] = [], tooLarge: T[] = [];
  const empty = packed([]).length;
  let now: T[] = [], size = empty;
  for (const r of records) {
    const bytes = utf8(JSON.stringify(r) ?? "null").length + 1;
    if (empty + bytes > MAX_PACKAGE) {
      tooLarge.push(r);
      continue;
    }
    if (now.length && size + bytes > target) {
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

// Pictures and sounds, whole, under the id they already have.

export const lockFile = (crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, file: Bytes) => lock(crypto, key, "file", vaultId, id, file, MAX_FILE);
export const openFile = (crypto: BoxCrypto, key: DataKey, vaultId: string, id: string, box: Bytes) => open(crypto, key, "file", vaultId, id, box, MAX_FILE);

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

export interface Invite { inviteHash: string; role: Role; body: string; wordsKey?: string }

/**
 * One new device. A full device gets the data key. An extension gets a new key that only locks words, and the data key
 * locks a copy of it for the other devices, tied to `inviteHash`.
 */
export async function newInvite<R extends Role>(crypto: BoxCrypto, dataKey: DataKey, vaultId: string, role: R): Promise<{ code: Code<(typeof kindOf)[R]>; invite: Invite }> {
  const code = newCode(crypto, kindOf[role]) as Code<(typeof kindOf)[R]>;
  const inviteHash = await storedHash(crypto, "invite", await inviteId(crypto, code));
  const key = role === "words" ? (randomBytes(crypto, KEY) as Bytes) : dataKey;
  const body = await lockKey(crypto, await connectKey(crypto, code), `invite-${role}`, vaultId, "key", key);
  return { code, invite: { inviteHash, role, body, ...(role === "words" && { wordsKey: await lockKey(crypto, dataKey, "words-key", vaultId, inviteHash, key) }) } };
}

/** The code decides the role, not the server's answer. */
export async function openInvite<K extends "connect_full" | "connect_words">(crypto: BoxCrypto, code: Code<K>, vaultId: string, body: string): Promise<K extends "connect_words" ? WordsKey : DataKey> {
  return (await openKey(crypto, await connectKey(crypto, code), `invite-${roleOf(code)}`, vaultId, "key", body)) as never;
}
export const openWordsKey = async (crypto: BoxCrypto, key: DataKey, vaultId: string, inviteHash: string, body: string) =>
  (await openKey(crypto, key, "words-key", vaultId, inviteHash, body)) as WordsKey;

// Words from the extension. Whoever steals its key can write these, so they are checked like input from a stranger.

const line = (max: number) => z.string().max(max).refine((s) => !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s));
/** Plain text from a web page, without the marks of card text. */
export const NewWord = z.strictObject({ headword: line(200).refine((s) => s.trim() !== ""), fa: line(500), example: line(1000).optional(), addedAt: z.iso.datetime() });
export type NewWord = z.infer<typeof NewWord>;

export async function lockWord(crypto: BoxCrypto, key: WordsKey, vaultId: string, id: string, word: NewWord): Promise<string> {
  const ok = NewWord.safeParse(word);
  if (!ok.success) throw new BoxError("invalid");
  return toBase64url(await lock(crypto, key, "word", vaultId, id, utf8(JSON.stringify({ v: 1, word: ok.data })), MAX_WORD));
}
export async function openWord(crypto: BoxCrypto, key: WordsKey, vaultId: string, id: string, body: string): Promise<NewWord> {
  const ok = NewWord.safeParse(content(await open(crypto, key, "word", vaultId, id, fromBase64url(body, MAX_WORD + BOX_EXTRA), MAX_WORD)).word);
  if (!ok.success) throw new BoxError("damaged");
  return ok.data;
}
