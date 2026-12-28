/**
 * The only place where sync touches encryption. Everything comes from the platform; nothing is written here.
 *
 * Web, Node and the server use `webCrypto()`. The phone has no Web Crypto and gives its own `BoxCrypto`
 * made from `expo-crypto`. It has to pass `checkVectors` in a real build before it is used:
 *
 *   random   getRandomValues. Not getRandomBytes: Expo's documents say it can fall back to Math.random in development.
 *   sha256   digest(SHA256, data)
 *   encrypt  aesEncryptAsync(plain, key, { nonce: { bytes: iv }, additionalData: about }), then ciphertext with its tag
 *   decrypt  aesDecryptAsync(AESSealedData.fromParts(iv, sealed, 16), key, { additionalData: about })
 */
export type Bytes = Uint8Array<ArrayBuffer>;

export interface BoxCrypto {
  /** Random bytes fit for keys. Must throw when the platform cannot give them. Never `uid()`. */
  random(count: number): Bytes;
  sha256(data: Bytes): Promise<Bytes>;
  /** AES-256-GCM. Returns the ciphertext with its 16-byte tag at the end. `about` is checked but not hidden. */
  encrypt(key: Bytes, iv: Bytes, plain: Bytes, about: Bytes): Promise<Bytes>;
  /** Must throw when the tag does not fit. */
  decrypt(key: Bytes, iv: Bytes, sealed: Bytes, about: Bytes): Promise<Bytes>;
}

/**
 * - `no_crypto`: the platform has no encryption, for example a page opened over plain http
 * - `invalid`: the caller passed a wrong key, id or value
 * - `wrong_code`: a code of another kind
 * - `cannot_open`: wrong key, or changed or swapped data. Which one cannot be known
 * - `damaged`: not a box, or opened but not what was expected
 * - `too_large`
 * - `update_app`: opened, and made by a newer version of the app. Stop syncing and ask for an update
 * - `newer_box`: says it is from a newer version, but it need not be true. The number was outside the lock, where anyone
 *   can write it, or it is a word, and whoever steals an extension can lock those. Skip this one and go on with the rest.
 *   Save its id: the next list starts after it, and it has to be tried again after an update of the app. Never tidy it.
 *   It is deleted only when it is a word and its extension was removed (`dropsWord`)
 */
export type BoxProblem = "no_crypto" | "invalid" | "wrong_code" | "cannot_open" | "damaged" | "too_large" | "update_app" | "newer_box";

/** Holds a fixed word and nothing else: no input, no key and no original error, so it is safe in a log. */
export class BoxError extends Error {
  constructor(readonly code: BoxProblem) {
    super(`sync-box: ${code}`);
    this.name = "BoxError";
  }
}

export function webCrypto(): BoxCrypto {
  const c = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  const subtle = c?.subtle;
  if (!subtle || !c?.getRandomValues) throw new BoxError("no_crypto");
  const aes = (key: Bytes, use: "encrypt" | "decrypt") => subtle.importKey("raw", key, "AES-GCM", false, [use]);
  return {
    random: (count) => c.getRandomValues!(new Uint8Array(count)),
    sha256: async (data) => new Uint8Array(await subtle.digest("SHA-256", data)),
    encrypt: async (key, iv, plain, about) =>
      new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: about, tagLength: 128 }, await aes(key, "encrypt"), plain)),
    decrypt: async (key, iv, sealed, about) =>
      new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv, additionalData: about, tagLength: 128 }, await aes(key, "decrypt"), sealed)),
  };
}

export const utf8 = (text: string) => new TextEncoder().encode(text) as Bytes;

/** Refuses an answer that cannot be random, such as zeros from a missing native module. */
export function randomBytes(crypto: BoxCrypto, count: number): Bytes {
  const b = crypto.random(count);
  if (!(b instanceof Uint8Array) || b.length !== count || (count > 8 && b.every((x) => x === b[0]))) throw new BoxError("no_crypto");
  return b;
}

/** For keys, ids and tokens. Packages and files travel as bytes. */
export const toBase64url = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Accepts exactly one spelling of each value. */
export function fromBase64url(text: string, maxBytes: number): Bytes {
  if (typeof text !== "string") throw new BoxError("damaged");
  if (text.length > Math.ceil((maxBytes * 4) / 3)) throw new BoxError("too_large");
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) throw new BoxError("damaged");
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  if (toBase64url(b) !== text) throw new BoxError("damaged");
  return b;
}

/**
 * SHA-256 of a label, a zero byte and a secret. Enough as a key derivation because every secret here has at least 125
 * random bits. Never use it on a password. The label keeps keys, proofs and names apart: one does not reveal another.
 */
export async function derive(crypto: BoxCrypto, label: string, secret: string | Bytes): Promise<Bytes> {
  const [a, b] = [utf8(`lingos/1/${label}\0`), typeof secret === "string" ? utf8(secret) : secret];
  const all = new Uint8Array(a.length + b.length);
  all.set(a);
  all.set(b, a.length);
  return crypto.sha256(all);
}
