import { BoxError, ERRORS, type ErrorCode } from "@lingos/core/src/sync-box";

/** Leaves a handler and undoes what it wrote. Holds only a code. */
export class Refused extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}
export const failure = (error: ErrorCode) => Response.json({ error }, { status: ERRORS[error] });

export const tokenOf = (req: Request) => /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get("authorization") ?? "")?.[1];

/** The whole body, or `too_large`. The length in the header may be missing. */
export async function readBody(req: Request, max: number): Promise<ArrayBuffer> {
  if (Number(req.headers.get("content-length") ?? 0) > max) throw new Refused("too_large");
  // With a length, the platform reads no more than it says. This way costs the least.
  if (req.headers.has("content-length")) {
    const body = await req.arrayBuffer();
    if (body.byteLength !== Number(req.headers.get("content-length"))) throw new Refused("invalid");
    return body;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let r = await reader?.read(); r && !r.done; r = await reader?.read()) {
    size += r.value.length;
    if (size > max) {
      await reader?.cancel();
      throw new Refused("too_large");
    }
    chunks.push(r.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all.buffer;
}

export function readJson(body: ArrayBuffer): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new Refused("invalid");
  }
}

/** What an unexpected error becomes. Its text can quote stored values, so it is only looked at here and goes no further. */
export function codeOf(e: unknown): ErrorCode {
  if (e instanceof Refused) return e.code;
  if (e instanceof BoxError) return "invalid";
  const text = e instanceof Error ? e.message : "";
  return /SQLITE_FULL|disk is full/i.test(text) ? "server_full" : /free tier|daily/i.test(text) ? "daily_limit" : "server_busy";
}
