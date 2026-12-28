import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Database } from "./db";

export const SESSION_DAYS = 14;
const WINDOW_MIN = 15;
export const MAX_PER_CLIENT = 5;
export const MAX_TOTAL = 30;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Format: scrypt:salt:key, hex. No "$", because .env files expand it. */
const HASH = /^scrypt:([0-9a-f]{32}):([0-9a-f]{128})$/;
export const passwordConfigured = () => HASH.test(process.env.ADMIN_PASSWORD_HASH ?? "");

const derive = (pw: string, salt: string) =>
  new Promise<Buffer>((ok, no) =>
    scrypt(pw, Buffer.from(salt, "hex"), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) =>
      e ? no(e) : ok(k),
    ),
  );

export async function hashPassword(pw: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${(await derive(pw, salt)).toString("hex")}`;
}

export async function checkPassword(pw: string) {
  const m = HASH.exec(process.env.ADMIN_PASSWORD_HASH ?? "");
  if (!m) return false;
  return timingSafeEqual(await derive(pw, m[1]), Buffer.from(m[2], "hex"));
}

/** Changing the password ends every session, because this mark changes too. */
const passwordMark = () => sha(process.env.ADMIN_PASSWORD_HASH ?? "").slice(0, 16);

export type LoginResult = { ok: true; token: string } | { ok: false; reason: "closed" | "wrong" | "slow" };

export async function login(db: Database, password: string, client: string): Promise<LoginResult> {
  if (!passwordConfigured()) return { ok: false, reason: "closed" };
  const who = sha(client).slice(0, 24);
  // The guess is counted before it is checked, one at a time, so parallel guesses cannot slip by.
  // A blocked try is not counted, so the block ends 15 minutes after the last real guess.
  const allowed = await db.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7230912)");
    await q(`delete from login_attempts where at < now() - interval '1 day'`);
    const [n] = await q<{ own: number; total: number }>(
      `select count(*) filter (where client = $1)::int as own, count(*)::int as total
       from login_attempts where at > now() - make_interval(mins => $2::int)`,
      [who, WINDOW_MIN],
    );
    if (n.own >= MAX_PER_CLIENT || n.total >= MAX_TOTAL) return false;
    await q("insert into login_attempts (client) values ($1)", [who]);
    return true;
  });
  if (!allowed) return { ok: false, reason: "slow" };
  if (!(await checkPassword(password))) return { ok: false, reason: "wrong" };
  await db.query("delete from login_attempts where client = $1", [who]);
  await db.query("delete from sessions where expires_at < now()");
  const token = randomBytes(32).toString("base64url");
  await db.query(
    `insert into sessions (token_hash, password_mark, expires_at)
     values ($1, $2, now() + make_interval(days => $3::int))`,
    [sha(token), passwordMark(), SESSION_DAYS],
  );
  return { ok: true, token };
}

export async function sessionValid(db: Database, token: string | undefined) {
  if (!token || !passwordConfigured()) return false;
  const rows = await db.query(
    "select 1 from sessions where token_hash = $1 and password_mark = $2 and expires_at > now()",
    [sha(token), passwordMark()],
  );
  return rows.length > 0;
}

export const logout = (db: Database, token: string) =>
  db.query("delete from sessions where token_hash = $1", [sha(token)]);

export function accessKeyValid(header: string | null) {
  const want = process.env.LINGOS_ACCESS_KEY;
  const got = /^Bearer (.+)$/.exec(header ?? "")?.[1];
  if (!want || want.length < 16 || !got) return false;
  return timingSafeEqual(Buffer.from(sha(want)), Buffer.from(sha(got)));
}

export const clientMark = (s: string) => sha(s).slice(0, 24);
