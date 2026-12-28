import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { isIPv6 } from "node:net";
import type { Database } from "./db";

export const SESSION_DAYS = 14;
const WINDOW_MIN = 15;
export const MAX_PER_CLIENT = 5;
/** For everyone who has not signed in here before, together. Known devices do not count and are not stopped by it. */
export const MAX_TOTAL = 30;
export const DEVICE_DAYS = 180;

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

/**
 * The visitor's address. A caller can write anything in `X-Forwarded-For`; each proxy adds what it saw at the end.
 * `hops` (LINGOS_PROXY_HOPS) says how many proxies are ours. Without one, nothing in the header can be trusted.
 */
const trusted = (forwarded: string | null, hops: string | undefined) => {
  const n = Math.trunc(Number(hops)) || 0;
  return n > 0 ? (forwarded ?? "").split(",").map((x) => x.trim()).at(-n) || undefined : undefined;
};

/** For the AI limits. Without a proxy it believes the header, so that devices at home do not share one limit. */
export const clientFrom = (forwarded: string | null, hops: string | undefined) =>
  trusted(forwarded, hops) ?? (forwarded?.split(",")[0].trim() || "local");

/** For sign-in. Without a proxy all unknown browsers count as one, so a made-up address gives no extra tries. */
export const loginClient = (forwarded: string | null, hops: string | undefined) => trusted(forwarded, hops) ?? "unknown";

/** One home or server usually owns a whole /64 of IPv6 addresses, so those count as one. A port is left out. */
export function addressMark(address: string) {
  let a = address.toLowerCase().replace(/^\[([^\]]+)\](:\d+)?$/, "$1").replace(/^::ffff:(?=\d+\.)/, "").replace(/^([\d.]+):\d+$/, "$1");
  if (isIPv6(a)) {
    const [head, tail] = a.split("%")[0].split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
    a = all.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(":");
  }
  return sha(a).slice(0, 24);
}

export interface LoginInput {
  password: string;
  client: string;
  /** The cookie of a browser that has signed in before. */
  device?: string;
}
export type LoginResult =
  | { ok: true; token: string; device: string }
  | { ok: false; reason: "closed" | "wrong" | "slow" };

const newToken = () => randomBytes(32).toString("base64url");

/**
 * Guesses are counted in separate places, so strangers cannot use up the owner's: a browser that has signed in
 * before has its own five, and everyone else has five for each address and thirty together.
 */
export async function login(db: Database, { password, client, device }: LoginInput): Promise<LoginResult> {
  if (!passwordConfigured()) return { ok: false, reason: "closed" };
  // The guess is counted before it is checked, one at a time, so parallel guesses cannot slip by.
  // A blocked try is not counted, so the block ends 15 minutes after the last real guess.
  const place = await db.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7230912)");
    await q(`delete from login_attempts where at < now() - interval '1 day'`);
    const known = !!device &&
      (await q("select 1 from admin_devices where token_hash = $1 and expires_at > now()", [sha(device)])).length > 0;
    const who = known ? `device:${sha(device).slice(0, 24)}` : addressMark(client);
    const [n] = await q<{ own: number; total: number }>(
      `select count(*) filter (where client = $1)::int as own, count(*) filter (where stranger)::int as total
       from login_attempts where at > now() - make_interval(mins => $2::int)`,
      [who, WINDOW_MIN],
    );
    if (n.own >= MAX_PER_CLIENT || (!known && n.total >= MAX_TOTAL)) return null;
    await q("insert into login_attempts (client, stranger) values ($1, $2)", [who, !known]);
    return { who, known };
  });
  if (!place) return { ok: false, reason: "slow" };
  if (!(await checkPassword(password))) return { ok: false, reason: "wrong" };
  await db.query("delete from login_attempts where client = $1", [place.who]);
  await db.query("delete from sessions where expires_at < now()");
  await db.query("delete from admin_devices where expires_at < now()");
  const token = newToken();
  await db.query(
    `insert into sessions (token_hash, password_mark, expires_at)
     values ($1, $2, now() + make_interval(days => $3::int))`,
    [sha(token), passwordMark(), SESSION_DAYS],
  );
  const mark = place.known ? device! : newToken();
  await db.query(
    `insert into admin_devices (token_hash, expires_at) values ($1, now() + make_interval(days => $2::int))
     on conflict (token_hash) do update set expires_at = excluded.expires_at`,
    [sha(mark), DEVICE_DAYS],
  );
  return { ok: true, token, device: mark };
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
