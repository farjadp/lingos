import "server-only";
import { getDb } from "./db";

/** A database that is reachable but silent must not hold the host's check open. */
export const LIMIT_MS = 3000;

async function check() {
  // Opening the database also applies new migrations, so a failed migration fails this check.
  const db = await getDb();
  // Without DATABASE_URL a container would write to its own disk and lose everything on the next deploy.
  if (process.env.LINGOS_REQUIRE_POSTGRES && db.engine !== "postgres") throw { code: "NO_DATABASE_URL" };
  const rows = await db.query("select 1 from settings where key = 'seeded'");
  if (!rows.length) throw { code: "NOT_READY" };
}

let running: Promise<boolean> | undefined;

/** True when the app can read its database. Calls at the same moment share one query, because the route is public. */
export function healthy(): Promise<boolean> {
  if (running) return running;
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, no) => {
    timer = setTimeout(() => no({ code: "TIMEOUT" }), LIMIT_MS);
  });
  running = Promise.race([check(), limit])
    .then(() => true)
    .catch((e: unknown) => {
      // Only the code. The message can hold the address or user name of the database.
      console.error("health check failed:", (e as { code?: string } | null)?.code ?? "unknown");
      return false;
    })
    .finally(() => {
      clearTimeout(timer);
      running = undefined;
    });
  return running;
}
