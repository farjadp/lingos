import { Answers, API, errorOf, VAULT_HEADER, type AnswerOf, type Bytes, utf8 } from "../sync-box";
import { SyncError, type Network } from "./types";

type Way = { token?: string; vault?: string; json?: unknown; body?: Bytes };

/** A request with an answer, or a `SyncError` that holds nothing of what was sent. */
export async function ask(network: Network, server: string, method: string, path: string, way: Way = {}): Promise<Bytes> {
  const headers: Record<string, string> = {};
  if (way.token) headers.authorization = `Bearer ${way.token}`;
  if (way.vault) headers[VAULT_HEADER] = way.vault;
  if (way.json !== undefined) headers["content-type"] = "application/json";
  if (way.body) headers["content-type"] = "application/octet-stream";
  let got: Awaited<ReturnType<Network>>;
  try {
    got = await network({ method, url: server + API + path, headers, body: way.json !== undefined ? utf8(JSON.stringify(way.json)) : way.body });
  } catch {
    throw new SyncError("no_network");
  }
  if (got.status >= 200 && got.status < 300) return got.body;
  const body = json(got.body);
  const code = errorOf(got.status, body);
  throw new SyncError(code, code === "already_used" ? Answers.used.safeParse(body).data?.by : undefined);
}

export async function askFor<K extends keyof typeof Answers>(kind: K, ...a: Parameters<typeof ask>): Promise<AnswerOf<K>> {
  const read = Answers[kind].safeParse(json(await ask(...a)));
  // Something else answered in its place, such as the sign-in page of a hotel.
  if (!read.success) throw new SyncError("server_busy");
  return read.data as AnswerOf<K>;
}

function json(b: Bytes): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(b));
  } catch {
    return undefined;
  }
}

/** No cookies, no address of the page, no cache, and nothing follows a redirect: it could carry the token elsewhere. */
export const fetchNetwork = (send: typeof fetch = (...a) => fetch(...a), seconds = 60): Network => async ({ method, url, headers, body }) => {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), seconds * 1000);
  try {
    const res = await send(url, { method, headers, body, signal: stop.signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
    return { status: res.status, body: new Uint8Array(await res.arrayBuffer()) };
  } finally {
    clearTimeout(timer);
  }
};
