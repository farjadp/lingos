import { BoxError, randomBytes, type BoxCrypto } from "./crypto";

/**
 * Codes a person copies or types: five groups of six, such as `7K2QX9-…`.
 *
 * In each group five letters are random and the sixth checks them. So a code has 125 random bits, and a typing error can
 * be named by its group. The letters and the forgiving input come from Folio's recovery code
 * (`newRecoveryCode` and `readRecoveryCode` in its `seal.ts`); the check letters are new here.
 *
 * The check also knows the kind of code and the place of the group. A recovery code in the field for the setup code, or
 * two groups in the wrong order, is noticed before anything is sent.
 */
const KINDS = ["setup", "recovery", "connect_full", "connect_words"] as const;
export type CodeKind = (typeof KINDS)[number];

export interface Code<K extends CodeKind = CodeKind> {
  kind: K;
  /** What the person sees, with dashes. */
  text: string;
  /** The 25 random letters. Keys are made from this. */
  secret: string;
}

export type CodeProblem =
  | { why: "empty" | "length" }
  /** Counted from 1. */
  | { why: "letters" | "typo"; groups: number[] }
  | { why: "other_kind"; kind: CodeKind };
export type ReadCode<K extends CodeKind> = { ok: true; code: Code<K> } | ({ ok: false } & CodeProblem);

/** Crockford base32: no I, L, O or U. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const GROUPS = 5, RANDOM = 5, SIZE = RANDOM + 1;

/** Twice a value in the field of 32 elements (x^5 + x^2 + 1). */
const twice = (n: number) => ((n << 1) ^ (n & 16 ? 0b100101 : 0)) & 31;

/**
 * One wrong letter, or two swapped letters, always changes the result. Bigger damage to a group slips through once in 32
 * times. This is only for typing errors: it adds no security, and the real test is whether the code opens anything.
 */
function checkLetter(kind: CodeKind, group: number, letters: string): string {
  let sum = 0;
  for (const c of letters) sum = twice(sum ^ LETTERS.indexOf(c));
  return LETTERS[sum ^ (KINDS.indexOf(kind) * GROUPS + group + 1)];
}

const cut = (s: string, size: number) => Array.from({ length: GROUPS }, (_, i) => s.slice(i * size, (i + 1) * size));

/** Spaces, dashes, and the hidden marks that come along when text is copied. Written out, because not every phone knows \p{…}. */
const IGNORED = /[\s_\-\u00ad\u061c\u200b-\u200f\u2010-\u2015\u202a-\u202e\u2060-\u2069\u2212\ufe58\ufe63\uff0d\ufeff]/g;

export function newCode<K extends CodeKind>(crypto: BoxCrypto, kind: K): Code<K> {
  const secret = Array.from(randomBytes(crypto, GROUPS * RANDOM), (b) => LETTERS[b & 31]).join("");
  return { kind, secret, text: cut(secret, RANDOM).map((g, i) => g + checkLetter(kind, i, g)).join("-") };
}

/** Forgives case, spaces, dashes, Persian and Arabic digits, hidden direction marks, and O, I and L. */
export function readCode<K extends CodeKind>(kind: K, typed: unknown): ReadCode<K> {
  if (typeof typed !== "string" || typed.length > 500) return { ok: false, why: "length" };
  const s = typed
    .replace(IGNORED, "")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
  if (!s) return { ok: false, why: "empty" };
  if (s.length !== GROUPS * SIZE) return { ok: false, why: "length" };
  const groups = cut(s, SIZE);
  const strange = groups.flatMap((g, i) => ([...g].every((c) => LETTERS.includes(c)) ? [] : [i + 1]));
  if (strange.length) return { ok: false, why: "letters", groups: strange };
  const wrong = (k: CodeKind) => groups.flatMap((g, i) => (checkLetter(k, i, g.slice(0, RANDOM)) === g[RANDOM] ? [] : [i + 1]));
  const typos = wrong(kind);
  if (!typos.length) return { ok: true, code: { kind, secret: groups.map((g) => g.slice(0, RANDOM)).join(""), text: groups.join("-") } };
  const other = KINDS.find((k) => !wrong(k).length);
  return other ? { ok: false, why: "other_kind", kind: other } : { ok: false, why: "typo", groups: typos };
}

/** The random letters of a code of this kind, for making keys. */
export function secretOf(kind: CodeKind, code: Code): string {
  const read = readCode(kind, code?.text);
  if (!read.ok) throw new BoxError("wrong_code");
  return read.code.secret;
}

/**
 * The server's address, without path. Only https, because the page that opens it needs encryption from the browser.
 * Plain http is for a test server on the same computer. Undefined for anything else.
 */
export function readServer(text: unknown): string | undefined {
  if (typeof text !== "string" || text.length > 300) return undefined;
  const s = text.trim().toLowerCase().replace(/\/$/, "");
  const name = "[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?";
  if (!new RegExp(`^https://(${name}\\.)+${name}(:[1-9]\\d{0,4})?$`).test(s) && !/^http:\/\/(localhost|127\.0\.0\.1)(:[1-9]\d{0,4})?$/.test(s)) return undefined;
  return Number(/:(\d+)$/.exec(s)?.[1] ?? 443) <= 65_535 ? s : undefined;
}

export type ConnectKind = "connect_full" | "connect_words";
export type ReadLink<K extends ConnectKind> = { ok: true; server: string; code: Code<K> } | { ok: false; why: "not_a_link" | "address" } | ({ ok: false } & CodeProblem);

/** The text in the QR code, and the text to copy. Whoever sees it in the next ten minutes can connect first. */
export function connectLink(server: string, code: Code<ConnectKind>): string {
  const to = readServer(server);
  if (!to) throw new BoxError("invalid");
  secretOf(code.kind, code);
  return `lingos://connect?to=${encodeURIComponent(to)}&code=${code.text}`;
}

/** Reading a link starts nothing. The app shows `server` and asks first. */
export function readLink<K extends ConnectKind>(kind: K, text: unknown): ReadLink<K> {
  const m = typeof text === "string" && text.length < 1000 ? /^lingos:\/\/connect\/?\?to=([^&\s]+)&code=([^&\s]+)$/i.exec(text.trim()) : null;
  if (!m) return { ok: false, why: "not_a_link" };
  let to: string | undefined;
  try {
    to = readServer(decodeURIComponent(m[1]));
  } catch {
    // Not valid percent encoding.
  }
  if (!to) return { ok: false, why: "address" };
  const read = readCode(kind, m[2]);
  return read.ok ? { ok: true, server: to, code: read.code } : read;
}
