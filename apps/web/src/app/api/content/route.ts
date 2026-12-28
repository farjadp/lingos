import { connection } from "next/server";
import { publishedBundle } from "@/server/content";
import { getDb } from "@/server/db";

/** Published content for web and mobile. Public on purpose: it holds no personal data. */
export async function GET() {
  await connection();
  const headers = { "access-control-allow-origin": "*", "cache-control": "no-store" };
  try {
    return Response.json(await publishedBundle(await getDb()), { headers });
  } catch (e) {
    console.error("content failed:", e instanceof Error ? e.message : "unknown");
    return Response.json({ error: "محتوا در دسترس نیست." }, { status: 503, headers });
  }
}
