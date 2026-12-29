import { z } from "zod";
import { BOX_EXTRA, HIDDEN, isId, isVaultId, MAX_BODY, MAX_PARTS, MAX_WORD, type Role } from "./box";

/**
 * The contract between a device and the learner's own server. Used by both.
 *
 * No cookies. The token is in `Authorization: Bearer …`. Full devices also send the vault they belong to.
 * Packages and parts of files travel as bytes, so the server passes them on without reading them. Everything else is JSON.
 */
export const API = "/api/sync/v1";
export const API_VERSION = 1;
export const VAULT_HEADER = "x-lingos-vault";
export const INVITE_MINUTES = 10;
/** A list of packages holds at most this many. */
export const LIST_LIMIT = 200;
/**
 * Connected at the same time. A recovery code always works: with a full list, the device leaves whose last day here is
 * the longest ago, and of those the newest. So somebody who filled the list loses one of their own first. A list that
 * was full is a reason to suggest `/restart` afterwards.
 */
export const MAX_DEVICES = 50;
/** Words in the inbox, all extensions together. More are refused until a device has read some. */
export const MAX_WAITING_WORDS = 500;
/** Of these, one extension may have this many, so that a stolen one leaves room for the others. */
export const MAX_WORDS_EACH = 100;
/** Open connection codes of one device. */
export const MAX_INVITES = 20;
export const WORDS_LIMIT = 100;
/** The server forgets a file when no part has arrived for this long and some are missing. The device then starts again. */
export const UNFINISHED_DAYS = 7;

export const ERRORS = {
  invalid: 400, not_connected: 401, not_allowed: 403, missing: 404, expired: 410, already_used: 410, already_set_up: 409, too_many: 409, vault_changed: 409,
  too_large: 413, daily_limit: 429, server_full: 507, server_busy: 503, update_app: 426,
} as const;
export type ErrorCode = keyof typeof ERRORS;

/** `open` needs no token, `any` takes one of either role. */
export type Access = "open" | "any" | Role;
/** Every route there is. The server is built from this list, and the test of who may do what is made from it. */
export const ROUTES = [
  { method: "GET", path: "/status", access: "open" },
  { method: "POST", path: "/claim", access: "open" },
  { method: "POST", path: "/recover", access: "open" },
  { method: "POST", path: "/connect", access: "open" },
  { method: "POST", path: "/empty", access: "open" },
  { method: "GET", path: "/me", access: "full" },
  { method: "DELETE", path: "/me", access: "any" },
  /** `newInvite`. Compare with `/me` first and warn, as written there. */
  { method: "POST", path: "/invites", access: "full" },
  /**
   * Also deletes the connection codes that device has made. It could have used one, or changed the recovery code, just
   * before: look at `devices`, and when `newCodeNeeded` says so, ask for a new recovery code.
   *
   * For a stolen device, in this order:
   *
   * 1. Remove it, and every other device this person does not know.
   * 2. Make a new recovery code. `from` is the `recoveryVersion` of the last answer in 1. When it is refused, somebody
   *    was faster: begin again at 1.
   * 3. Look at the list of devices once more. Is there one this person does not know, begin again at 1.
   * 4. Get everything that `lostByRestart` names.
   * 5. `/restart`. It is still needed, because the stolen device has the key.
   *
   * After 2 the thief can neither restart nor recover, so there is time for 4.
   */
  { method: "DELETE", path: "/devices/:id", access: "full" },
  { method: "PUT", path: "/recovery", access: "full" },
  /**
   * Sends a `newVault`, saved on the device first. The old token stops, the answer has a new one. The old recovery code
   * is refused. When the answer gets lost, in this order:
   *
   * 1. `/recover` with the new code. If it works, the restart had worked. Then remove the row of the device this one was
   *    before, which nobody can use any more.
   * 2. Only when that says `not_allowed`: it had not worked, or not yet. Keep the saved `newVault`, and go on with the old
   *    token. `/restart` again, with the same `newVault`, only when the person asks for it and after a new look at
   *    `lostByRestart`: other devices may have sent newer work.
   * 3. When the old token gets `not_connected` later, begin again at 1. The request may have arrived late, or twice.
   *
   * With any other answer, wait and begin again at 1. Never delete the saved key before one of the two has worked: the
   * server may already belong to it.
   *
   * A restart deletes everything on the server, so first look at `lostByRestart`. Right after a recovery the server may
   * hold the only full copy.
   *
   * A thief who is still connected can do the same, so for a stolen device follow the order at `DELETE /devices/:id`,
   * where this is the last step. When the thief was faster, no token and no recovery
   * code works any more. The way back is `/empty` with the setup code and then `/claim`, from a device that still has the
   * data. So `not_connected` never deletes cards, answers or pictures on a device.
   */
  { method: "POST", path: "/restart", access: "full" },
  { method: "DELETE", path: "/data", access: "full" },
  /** ?after=<seq>. Look at `startOver` with each answer. */
  { method: "GET", path: "/packages", access: "full" },
  /** Bytes. `:id` is the number from the list. 404 when tidying was faster: ask for the list again. */
  { method: "GET", path: "/packages/:id", access: "full" },
  /** Bytes. `:id` is the package's own id, saved with its records before the first try. ?replaces=1,2 when tidying. */
  { method: "PUT", path: "/packages/:id", access: "full" },
  /** Which parts are there. 404 when none is. */
  { method: "GET", path: "/files/:id", access: "full" },
  { method: "DELETE", path: "/files/:id", access: "full" },
  /** Bytes. 404 until every part is there, so nobody gets half a file. */
  { method: "GET", path: "/files/:id/:part", access: "full" },
  /** Bytes. ?of=<how many parts>. A part that is there already is kept, so sending it again changes nothing. */
  { method: "PUT", path: "/files/:id/:part", access: "full" },
  /** ?after=<seq>, so that a word that has to wait does not hold up the next ones. */
  { method: "GET", path: "/words", access: "full" },
  /** After the package with its card is stored, or when `dropsWord` says so. */
  { method: "DELETE", path: "/words/:id", access: "full" },
  /** The only thing an extension can do, besides disconnecting itself. */
  { method: "POST", path: "/words", access: "words" },
] as const satisfies readonly { method: string; path: string; access: Access }[];
export type Route = (typeof ROUTES)[number];

/** `pathname` starts after the address. Undefined for everything that is not in the list. */
export function findRoute(method: string, pathname: string): { route: Route; id?: string; part?: number } | undefined {
  if (!pathname.startsWith(`${API}/`)) return undefined;
  const [name, id, part, ...more] = pathname.slice(API.length + 1).split("/");
  if (more.length || (id !== undefined && !isId(id)) || (part !== undefined && !readPart(part))) return undefined;
  const route = ROUTES.find((r) => r.method === method && r.path === `/${name}${id === undefined ? "" : "/:id"}${part === undefined ? "" : "/:part"}`);
  return route && { route, id, part: readPart(part) };
}
/** The number of a part, or how many there are. Undefined when there can be no such part. */
export const readPart = (text: string | null | undefined) => (/^[1-9]\d?$/.test(text ?? "") && Number(text) <= MAX_PARTS ? Number(text) : undefined);
export const mayUse = (role: Role | undefined, route: Route) => route.access === "open" || (role !== undefined && (route.access === "any" || route.access === role));

const base64url = (min: number, max: number) => z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+$/);
/** 32 bytes: a proof, a hash, a token, an invite id. */
const hash = base64url(43, 43);
const chars = (bytes: number) => Math.ceil((bytes * 4) / 3);
const lockedKey = base64url(chars(32 + BOX_EXTRA), chars(32 + BOX_EXTRA));
const vaultId = z.string().refine(isVaultId);
const id = z.string().refine(isId);
const whole = z.number().int().nonnegative();
/** Of the recovery code. The first is 1. */
const version = whole.min(1);
const time = z.iso.datetime();
/** Numbers of a list, each larger than the one before. The next page starts after the last, so a wrong order would skip some. */
const rising = <T>(numberOf: (item: T) => number) => (items: T[]) => items.every((x, i) => i === 0 || numberOf(x) > numberOf(items[i - 1]));
/** The server can read this name. Direction marks would let one device look like another in the list. */
const name = z.string().trim().min(1).max(60).refine((s) => !HIDDEN.test(s) && !/[\t\n]/.test(s));

export const Device = z.object({ name, kind: z.enum(["web", "ios", "android", "mac", "extension"]) });
export const DeviceRow = Device.extend({ id, role: z.enum(["full", "words"]), createdAt: time, lastSeen: time, current: z.boolean() });
const devices = z.array(DeviceRow).max(MAX_DEVICES);
const setupCode = z.string().min(30).max(100);
const recovery = { recoveryProof: hash, recoveryBody: lockedKey };

/** What a device sends. The server refuses anything else before it stores it. */
export const Requests = {
  claim: z.object({ setupCode, vaultId, ...recovery, device: Device }),
  recover: z.object({ recoveryProof: hash, device: Device }),
  connect: z.object({ inviteId: hash, device: Device }),
  empty: z.object({ setupCode }),
  invite: z.discriminatedUnion("role", [
    z.strictObject({ role: z.literal("full"), inviteHash: hash, body: lockedKey, recoveryVersion: version }),
    z.strictObject({ role: z.literal("words"), inviteHash: hash, body: lockedKey, wordsKey: lockedKey, recoveryVersion: version }),
  ]),
  /**
   * `from` is the number in the latest `/me`, not the one the device knows. Otherwise the owner could never make a new
   * code after a thief did. What the device knows changes only with the answer.
   */
  recovery: z.object({ from: version, ...recovery }),
  restart: z.object({ vaultId, ...recovery }),
  word: z.object({ id, body: base64url(1, chars(MAX_WORD + BOX_EXTRA)) }),
};

/** What the server answers. A device reads answers only through these. */
export const Answers = {
  status: z.object({ app: z.literal("lingos"), api: z.number().int().positive(), state: z.enum(["no_code", "new", "ready"]) }),
  /** A `recoveryVersion` here, and in `recover`, `connect`, `recovery` and `restart`, becomes the one the device knows. */
  claim: z.object({ token: hash, recoveryVersion: version }),
  /** The version of the code that was used, so it is the current one. */
  recover: z.object({ token: hash, vaultId, recoveryBody: lockedKey, recoveryVersion: version }),
  /** The version the inviting device knew. The server's own may be a thief's, and the new device would never notice. */
  connect: z.object({ token: hash, vaultId, role: z.enum(["full", "words"]), body: lockedKey, recoveryVersion: version }),
  /** Here and in `removed`, only compare `recoveryVersion` with `newCodeNeeded`. Never save it. */
  me: z.object({ deviceId: id, devices, usedBytes: whole, maxBytes: whole, packages: whole, recoveryVersion: version }),
  /** Only with the error `already_used`, for whoever has the code: it says which device was faster. */
  used: z.object({ error: z.literal("already_used"), by: name }),
  invite: z.object({ expiresAt: time }),
  removed: z.object({ devices, recoveryVersion: version }),
  recovery: z.object({ recoveryVersion: version }),
  restart: z.object({ token: hash, recoveryVersion: version }),
  /** `last` is the highest number ever given, also when that package is gone. */
  packages: z.object({ items: z.array(z.object({ seq: whole, id, bytes: whole })).max(LIST_LIMIT).refine(rising((p: { seq: number }) => p.seq)), more: z.boolean(), last: whole })
    .refine((p) => p.last >= (p.items.at(-1)?.seq ?? 0)),
  /** `stored` is false when the id was there before. Then the server kept what it had, and this body went nowhere. */
  sent: z.object({ seq: whole, stored: z.boolean() }),
  /** For `GET /files/:id` and after each part. The file is complete when `missing` is empty. */
  file: z.object({ of: whole.min(1).max(MAX_PARTS), missing: z.array(whole.min(1).max(MAX_PARTS)).refine(rising((n: number) => n)) }).refine((f) => f.missing.every((n) => n <= f.of)),
  /** `inviteHash` is what the locked words key is tied to. */
  words: z.object({
    keys: z.array(z.object({ deviceId: id, inviteHash: hash, body: lockedKey })).max(MAX_DEVICES + MAX_WAITING_WORDS),
    items: z.array(z.object({ seq: whole, id, deviceId: id, body: base64url(1, chars(MAX_WORD + BOX_EXTRA)) })).max(WORDS_LIMIT).refine(rising((w: { seq: number }) => w.seq)),
    more: z.boolean(),
  }),
};
export type RequestOf<K extends keyof typeof Requests> = z.infer<(typeof Requests)[K]>;
export type AnswerOf<K extends keyof typeof Answers> = z.infer<(typeof Answers)[K]>;

/** Largest body in bytes. JSON bodies other than words are small. */
export const maxBody = (r: Route) => (r.path === "/packages/:id" || r.path === "/files/:id/:part" ? MAX_BODY : r.path === "/words" ? 32 * 1024 : 4 * 1024);

/** The number after `?after=`, 0 without one. Undefined when the text is wrong. */
export const readAfter = (text: string | null) => (text === null ? 0 : /^\d{1,15}$/.test(text) ? Number(text) : undefined);
/** The packages a tidied one takes the place of, at most one full list. Undefined when the text is wrong. */
export function readReplaces(text: string | null): number[] | undefined {
  if (!text) return [];
  if (text.length > LIST_LIMIT * 16 || !/^[1-9]\d{0,14}(,[1-9]\d{0,14})*$/.test(text)) return undefined;
  const list = [...new Set(text.split(",").map(Number))];
  return list.length > LIST_LIMIT ? undefined : list;
}

/**
 * The server knows less than this device has already seen: it was emptied or an old state came back. The device then
 * reads from zero and sends all its records again. Otherwise it would skip everything up to the number it remembers.
 *
 * At most once a day, or a server that answers wrongly would make it send everything again and again. When it has to
 * wait, `due` is saved: other devices may bring `last` above `seen` again before the day is over, and then nothing else
 * would show that this server is missing something. Until then the device goes on as usual.
 *
 * Save the result in one step. With `now` also save that `seen` is 0, that every record has to be sent, and `before`.
 */
export function startOver(seen: number, last: number, saved: { before?: Date; due: boolean }, now: Date): { now: boolean; due: boolean } {
  const needed = saved.due || last < seen;
  const waited = !saved.before || Math.abs(now.getTime() - saved.before.getTime()) >= 86_400_000;
  return { now: needed && waited, due: needed && !waited };
}

/**
 * What a restart would delete and this device does not have. Ask the server right before, and restart without a question
 * only when `safe`. Otherwise show what is missing and let the person decide: first get it, or restart without it.
 */
export function lostByRestart(device: {
  seen: number;
  /** From `startOver`. */
  due: boolean;
  /** Packages that did not open or were not saved here, by number: `newer_box`, `cannot_open`, `damaged` and so on. */
  skipped: readonly number[];
  /** Every picture and sound that any card or record here names, and whether its content is on this device. */
  files: Iterable<readonly [id: string, here: boolean]>;
}, server: {
  /** `GET /packages?after=<seen>` */
  packages: z.infer<(typeof Answers)["packages"]>;
  /** `GET /words?after=0`. A restart deletes waiting words too. */
  words: z.infer<(typeof Answers)["words"]>;
}) {
  const { items, more, last } = server.packages;
  const files = [...device.files].filter(([, here]) => !here).map(([id]) => id);
  const packages = [...new Set([...device.skipped, ...items.map((p) => p.seq)])];
  /** Then the packages here do not say what the server has, or there are more than the ones named. */
  const readAgain = more || device.due || last < device.seen;
  /** With `more`, say "`waiting` or more": only the first page was counted. */
  const words = { waiting: server.words.items.length, more: server.words.more };
  return { safe: !readAgain && !packages.length && !files.length && !words.waiting && !words.more, readAgain, packages, files, words };
}
/**
 * Compare with every `/me` and after every removal, and warn at once: somebody else has made a new recovery code, so the
 * one on paper no longer works. It may have been a thief.
 *
 * `known` is the version of the code this person last made, used or confirmed on this device. It never comes from `/me`:
 * a thief who changes the code before the settings are opened would then go unnoticed. It changes only with the answers
 * named at `claim`, or when the person says that the new code is theirs.
 */
export const newCodeNeeded = (known: number, now: number) => now !== known;

/**
 * The error in an answer. Anything that is not ours, such as an error page from Cloudflare, means "try later".
 * It must never look like `not_connected`: a device that reads that deletes its key.
 */
export function errorOf(status: number, body: unknown): ErrorCode {
  const code = (body as { error?: unknown } | null)?.error;
  return typeof code === "string" && Object.hasOwn(ERRORS, code) && ERRORS[code as ErrorCode] === status ? (code as ErrorCode) : "server_busy";
}

/**
 * Storage. On Cloudflare's free plan one server holds at most 1 GB, so it stops by itself before that. The last part is
 * kept for packages: pictures and sounds stop first, then cards and answers. Tidying always works, because it frees space.
 */
export const DEFAULT_MAX_BYTES = 900_000_000;
export const KEPT_FOR_PACKAGES = 50_000_000;
export type Storage = "fine" | "almost_full" | "no_files" | "full";
export function storageOf(usedBytes: number, maxBytes: number): Storage {
  if (usedBytes + MAX_BODY > maxBytes) return "full";
  if (usedBytes + MAX_BODY > maxBytes - KEPT_FOR_PACKAGES) return "no_files";
  return usedBytes >= maxBytes * 0.8 ? "almost_full" : "fine";
}

/** What the learner reads. Practice, review and saving on the device never wait for any of these. */
export const NOTICES: Record<Exclude<Storage, "fine"> | "daily_limit" | "server_busy" | "file_too_large", string> = {
  almost_full: "سرورت دارد پر می‌شود. بیشتر جا را عکس‌ها و صداها گرفته‌اند. فعلاً همه‌چیز همگام می‌شود.",
  no_files: "سرورت برای عکس و صدای تازه جا ندارد. آن‌ها روی همین دستگاه می‌مانند. کارت‌ها و پاسخ‌ها هنوز همگام می‌شوند.",
  full: "سرورت پر است. کار تازه روی همین دستگاه می‌ماند. تمرین و مرور ادامه دارد.",
  daily_limit: "سهم رایگان امروز سرورت تمام شد. همگام‌سازی بعداً خودش ادامه پیدا می‌کند. تمرین و مرور ادامه دارد.",
  server_busy: "سرورت الان جواب نمی‌دهد. همگام‌سازی بعداً خودش ادامه پیدا می‌کند. تمرین و مرور ادامه دارد.",
  file_too_large: "این فایل برای همگام‌سازی بزرگ است و روی همین دستگاه می‌ماند. خود کارت همگام می‌شود.",
};
/** The free daily limits start again at midnight UTC. Before that, trying again only wastes requests. */
export const nextDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
