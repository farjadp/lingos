import { connection } from "next/server";
import { healthy } from "@/server/health";

/** For the host and for uptime checks. Public, so it never says what is wrong: the server log has the code. */
export async function GET() {
  await connection();
  const ok = await healthy();
  return Response.json({ status: ok ? "ok" : "unavailable" }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
