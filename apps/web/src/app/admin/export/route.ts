import { requireAdmin } from "@/server/auth";
import { exportContent } from "@/server/content";

export async function GET() {
  const db = await requireAdmin();
  const data = await exportContent(db);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="lingos-content-${data.exportedAt.slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
