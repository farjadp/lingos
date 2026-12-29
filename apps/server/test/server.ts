import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Log, LogLevel, Miniflare } from "miniflare";
import {
  API, errorOf, inviteId, lockFilePart, lockPackage, newCode, newId, newInvite, newVault, prepareFile, storedHash, VAULT_HEADER, webCrypto,
  type AnswerOf, type Bytes, type Code, type DataKey, type ErrorCode,
} from "@lingos/core/src/sync-box";

export const crypto = webCrypto();
const script = build({
  entryPoints: [path.join(import.meta.dirname, "entry.ts")], bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"],
}).then((r) => r.outputFiles[0].text);

export interface Ask {
  method?: string;
  token?: string;
  vault?: string;
  body?: Bytes;
  json?: unknown;
  headers?: Record<string, string>;
}
export interface Got {
  status: number;
  /** `ok`, or the error as a device understands it. */
  result: "ok" | ErrorCode;
  json: never;
  bytes: Bytes;
  headers: Headers;
}

/**
 * A server may refuse a large body before it has read all of it. Then Node sometimes reports the broken upload and not
 * the answer, which depends only on which came first. Asking again is safe here: a refused request changes nothing.
 */
export async function patient(url: URL, init: () => RequestInit): Promise<Response> {
  for (let left = 20; ; left--) {
    try {
      return await fetch(url, init());
    } catch (e) {
      const { code } = ((e as Error).cause ?? {}) as { code?: string };
      if (!left || (code !== "EPIPE" && code !== "ECONNRESET" && code !== "UND_ERR_SOCKET")) throw e;
    }
  }
}

export type Server = Awaited<ReturnType<typeof start>>;
/** The real runtime, with its storage in a folder of its own. */
export async function start(bindings: Record<string, string>) {
  const folder = mkdtempSync(path.join(tmpdir(), "lingos-server-"));
  const logs: string[] = [];
  class Keep extends Log {
    log(message: string) {
      logs.push(message);
    }
  }
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true, script: await script, compatibilityDate: "2026-12-01", bindings, log: new Keep(LogLevel.VERBOSE), verbose: true, host: "127.0.0.1", port: 0,
      durableObjects: { VAULT: { className: "Vault", useSQLite: true } },
      serviceBindings: { ASSETS: () => new Response("the web app") as never },
    }),
    resourcePersistencePath: folder,
    handleStructuredLogs: (l) => void logs.push(l.message),
    handleUncaughtError: (e) => void logs.push(String(e.stack)),
  });
  const url = await mf.ready;
  let later = 0;
  const ask = async (where: string, a: Ask = {}): Promise<Got> => {
    const headers: Record<string, string> = { "x-test-later": String(later), ...a.headers };
    if (a.token) headers.authorization = `Bearer ${a.token}`;
    if (a.vault) headers[VAULT_HEADER] = a.vault;
    const res = await patient(new URL(where.startsWith("/api") ? where : API + where, url), () => ({
      method: a.method ?? "GET", headers, body: a.json !== undefined ? JSON.stringify(a.json) : a.body,
    }));
    const bytes = new Uint8Array(await res.arrayBuffer());
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {}
    return { status: res.status, result: res.ok ? "ok" : errorOf(res.status, json), json: json as never, bytes, headers: res.headers };
  };
  return {
    ask, logs, url,
    /** Moves the server's clock. */
    pass: (ms: number) => void (later += ms),
    files: () => read(folder),
    stop: async () => {
      await mf.dispose();
      const left = read(folder);
      rmSync(folder, { recursive: true, force: true });
      return left;
    },
  };
}
function read(folder: string): Buffer {
  const all = readdirSync(folder, { recursive: true, encoding: "utf8" }).map((f) => path.join(folder, f)).filter((f) => statSync(f).isFile());
  return Buffer.concat(all.map((f) => readFileSync(f)));
}

export const setup = () => newCode(crypto, "setup");
export interface Owner { token: string; vault: string; key: DataKey; recovery: Code<"recovery"> }
export const phone = { name: "گوشی", kind: "ios" as const };

export async function claimBody(setupCode: string) {
  const made = await newVault(crypto);
  return { json: { setupCode, ...made.send, device: phone }, send: made.send, vault: made.send.vaultId, key: made.key, recovery: made.code };
}
export async function claim(s: Server, code: Code<"setup">): Promise<Owner> {
  const { json, vault, key, recovery } = await claimBody(code.text);
  const got = await s.ask("/claim", { method: "POST", json });
  if (got.result !== "ok") throw new Error(got.result);
  return { token: (got.json as AnswerOf<"claim">).token, vault, key, recovery };
}
export async function invite(s: Server, o: Owner, role: "full" | "words", known = 1) {
  const made = await newInvite(crypto, o.key, o.vault, role, known);
  const got = await s.ask("/invites", { method: "POST", ...o, json: made.invite });
  if (got.result !== "ok") throw new Error(got.result);
  return { ...made, id: await inviteId(crypto, made.code) };
}
export async function connect(s: Server, o: Owner, role: "full" | "words") {
  const made = await invite(s, o, role);
  const got = await s.ask("/connect", { method: "POST", json: { inviteId: made.id, device: { name: role, kind: role === "words" ? "extension" : "web" } } });
  if (got.result !== "ok") throw new Error(got.result);
  return { ...(got.json as AnswerOf<"connect">), code: made.code, inviteId: made.id };
}
export async function send(s: Server, o: Pick<Owner, "token" | "vault" | "key">, records: unknown[], replaces = "", id = newId(crypto)) {
  const got = await s.ask(`/packages/${id}${replaces && `?replaces=${replaces}`}`, { method: "PUT", token: o.token, vault: o.vault, body: await lockPackage(crypto, o.key, o.vault, id, records) });
  return { ...got, id, seq: (got.json as AnswerOf<"sent"> | undefined)?.seq ?? 0 };
}
export async function lockAll(o: Owner, id: string, data: string) {
  const file = await prepareFile(crypto, data);
  return Promise.all(Array.from({ length: file.of }, (_, i) => lockFilePart(crypto, o.key, o.vault, id, file, i + 1)));
}

/** The text or bytes themselves, and as hex and base64 at each of the three positions base64 can start at. */
export function forms(secret: string | Uint8Array): [string, Buffer][] {
  const raw = Buffer.from(secret as never), all: [string, Buffer][] = [["plain", raw], ["hex", Buffer.from(raw.toString("hex"))], ["HEX", Buffer.from(raw.toString("hex").toUpperCase())]];
  if (typeof secret === "string" && /^[A-Za-z0-9_-]{43}$/.test(secret)) all.push(["its bytes", Buffer.from(secret, "base64url")]);
  for (const kind of ["base64", "base64url"] as const)
    for (const shift of [0, 1, 2]) {
      const text = Buffer.concat([Buffer.alloc(shift), raw]).toString(kind).replace(/=+$/, "");
      all.push([`${kind} ${shift}`, Buffer.from(text.slice(shift ? shift + 1 : 0, raw.length % 3 || shift ? -1 : undefined))]);
    }
  return all;
}
