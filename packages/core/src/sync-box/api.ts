import { z } from "zod";
import { BOX_EXTRA, isId, isVaultId, MAX_FILE, MAX_PACKAGE, MAX_WORD, type Role } from "./box";

/**
 * The contract between a device and the learner's own server. Used by both.
 *
 * No cookies. The token is in `Authorization: Bearer …`. Full devices also send the vault they belong to.
 * Packages and files travel as bytes, so the server passes them on without reading them. Everything else is JSON.
 */
export const API = "/api/sync/v1";
export const API_VERSION = 1;
export const VAULT_HEADER = "x-lingos-vault";
export const INVITE_MINUTES = 10;
/** A list of packages holds at most this many. */
export const LIST_LIMIT = 200;

export const ERRORS = {
  invalid: 400, not_connected: 401, not_allowed: 403, missing: 404, expired: 410, already_set_up: 409, vault_changed: 409,
  too_large: 413, server_full: 507, server_busy: 503, update_app: 426,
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
  { method: "POST", path: "/invites", access: "full" },
  { method: "DELETE", path: "/devices/:id", access: "full" },
  { method: "PUT", path: "/recovery", access: "full" },
  { method: "POST", path: "/restart", access: "full" },
  { method: "DELETE", path: "/data", access: "full" },
  /** ?after=<seq> */
  { method: "GET", path: "/packages", access: "full" },
  /** Bytes. `:id` is the number from the list. 404 when tidying was faster: ask for the list again. */
  { method: "GET", path: "/packages/:id", access: "full" },
  /** Bytes. `:id` is the package's own id. ?replaces=1,2 when tidying. */
  { method: "PUT", path: "/packages/:id", access: "full" },
  { method: "GET", path: "/files/:id", access: "full" },
  { method: "PUT", path: "/files/:id", access: "full" },
  { method: "DELETE", path: "/files/:id", access: "full" },
  { method: "GET", path: "/words", access: "full" },
  { method: "DELETE", path: "/words/:id", access: "full" },
  /** The only thing an extension can do, besides disconnecting itself. */
  { method: "POST", path: "/words", access: "words" },
] as const satisfies readonly { method: string; path: string; access: Access }[];
export type Route = (typeof ROUTES)[number];

/** `pathname` starts after the address. Undefined for everything that is not in the list. */
export function findRoute(method: string, pathname: string): { route: Route; id?: string } | undefined {
  if (!pathname.startsWith(`${API}/`)) return undefined;
  const [name, id, ...more] = pathname.slice(API.length + 1).split("/");
  if (more.length || (id !== undefined && !isId(id))) return undefined;
  const route = ROUTES.find((r) => r.method === method && r.path === (id === undefined ? `/${name}` : `/${name}/:id`));
  return route && { route, id };
}
export const mayUse = (role: Role | undefined, route: Route) => route.access === "open" || (role !== undefined && (route.access === "any" || route.access === role));

const base64url = (min: number, max: number) => z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+$/);
/** 32 bytes: a proof, a hash, a token, an invite id. */
const hash = base64url(43, 43);
const chars = (bytes: number) => Math.ceil((bytes * 4) / 3);
const lockedKey = base64url(chars(32 + BOX_EXTRA), chars(32 + BOX_EXTRA));
const vaultId = z.string().refine(isVaultId);
const id = z.string().refine(isId);
const whole = z.number().int().nonnegative();
/** The server can read this name. Direction marks would let one device look like another in the list. */
const name = z.string().trim().min(1).max(60).refine((s) => !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(s));

export const Device = z.object({ name, kind: z.enum(["web", "ios", "android", "mac", "extension"]) });
export const DeviceRow = Device.extend({ id, role: z.enum(["full", "words"]), createdAt: z.string(), lastSeen: z.string(), current: z.boolean() });
const setupCode = z.string().min(30).max(100);
const recovery = { recoveryProof: hash, recoveryBody: lockedKey };

/** What a device sends. The server refuses anything else before it stores it. */
export const Requests = {
  claim: z.object({ setupCode, vaultId, ...recovery, device: Device }),
  recover: z.object({ recoveryProof: hash, device: Device }),
  connect: z.object({ inviteId: hash, device: Device }),
  empty: z.object({ setupCode }),
  invite: z.discriminatedUnion("role", [
    z.strictObject({ role: z.literal("full"), inviteHash: hash, body: lockedKey }),
    z.strictObject({ role: z.literal("words"), inviteHash: hash, body: lockedKey, wordsKey: lockedKey }),
  ]),
  /** `from` is the recoveryVersion the device knows. */
  recovery: z.object({ from: whole, ...recovery }),
  restart: z.object({ vaultId, ...recovery }),
  word: z.object({ id, body: base64url(1, chars(MAX_WORD + BOX_EXTRA)) }),
};

/** What the server answers. A device reads answers only through these. */
export const Answers = {
  status: z.object({ app: z.literal("lingos"), api: z.number().int().positive(), state: z.enum(["no_code", "new", "ready"]) }),
  claim: z.object({ token: hash }),
  recover: z.object({ token: hash, vaultId, recoveryBody: lockedKey }),
  connect: z.object({ token: hash, vaultId, role: z.enum(["full", "words"]), body: lockedKey }),
  me: z.object({ deviceId: id, devices: z.array(DeviceRow), usedBytes: whole, maxBytes: whole, packages: whole, recoveryVersion: whole }),
  invite: z.object({ expiresAt: z.string() }),
  recovery: z.object({ recoveryVersion: whole }),
  packages: z.object({ items: z.array(z.object({ seq: whole, id, bytes: whole })).max(LIST_LIMIT), more: z.boolean() }),
  sent: z.object({ seq: whole }),
  /** `inviteHash` is what the locked words key is tied to. */
  words: z.object({ keys: z.array(z.object({ deviceId: id, inviteHash: hash, body: lockedKey })), items: z.array(z.object({ id, deviceId: id, body: base64url(1, chars(MAX_WORD + BOX_EXTRA)) })) }),
};
export type RequestOf<K extends keyof typeof Requests> = z.infer<(typeof Requests)[K]>;
export type AnswerOf<K extends keyof typeof Answers> = z.infer<(typeof Answers)[K]>;

/** Largest body in bytes. JSON bodies other than words are small. */
export const maxBody = (r: Route) => (r.path === "/packages/:id" ? MAX_PACKAGE + BOX_EXTRA : r.path === "/files/:id" ? MAX_FILE + BOX_EXTRA : r.path === "/words" ? 32 * 1024 : 4 * 1024);

/** The packages a tidied one takes the place of. Undefined when the text is wrong. */
export function readReplaces(text: string | null): number[] | undefined {
  if (!text) return [];
  if (text.length > 20_000 || !/^\d{1,15}(,\d{1,15})*$/.test(text)) return undefined;
  return [...new Set(text.split(",").map(Number))];
}

/**
 * The error in an answer. Anything that is not ours, such as an error page from Cloudflare, means "try later".
 * It must never look like `not_connected`: a device that reads that deletes its key.
 */
export function errorOf(status: number, body: unknown): ErrorCode {
  const code = (body as { error?: unknown } | null)?.error;
  return typeof code === "string" && Object.hasOwn(ERRORS, code) && ERRORS[code as ErrorCode] === status ? (code as ErrorCode) : "server_busy";
}
