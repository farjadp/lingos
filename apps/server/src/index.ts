import { findRoute, maxBody, VAULT_HEADER } from "@lingos/core/src/sync-box";
import { codeOf, failure, tokenOf } from "./http";
export { Vault } from "./vault";

export interface Env {
  VAULT: { getByName(name: string): { fetch(req: Request): Promise<Response> } };
  ASSETS: { fetch(req: Request): Promise<Response> };
  /** Without a real setup code nobody can claim the server. The web app still works. */
  SETUP_CODE?: string;
  MAX_BYTES?: string;
}

/**
 * Other origins may ask: the extension, the Mac app, a page on another address. This is safe because there are no
 * cookies, so a strange page has no token to send.
 */
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, DELETE",
  "access-control-allow-headers": `authorization, content-type, ${VAULT_HEADER}`,
  "access-control-max-age": "86400",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

async function answer(req: Request, env: Env, pathname: string): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  const found = findRoute(req.method, pathname);
  if (!found) return failure("missing");
  if (Number(req.headers.get("content-length") ?? 0) > maxBody(found.route)) return failure("too_large");
  // Without a token there is nothing to look up, so a stranger does not wake the object.
  if (found.route.access !== "open" && !tokenOf(req)) return failure("not_connected");
  try {
    return await env.VAULT.getByName("vault").fetch(req);
  } catch (e) {
    return failure(codeOf(e));
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith("/api/sync/")) return env.ASSETS.fetch(req);
    const res = await answer(req, env, pathname);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(HEADERS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  },
};
