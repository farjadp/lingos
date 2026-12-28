import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  accessKeyValid, addressMark, clientFrom, hashPassword, login, loginClient, logout, MAX_PER_CLIENT, MAX_TOTAL, sessionValid,
  type LoginInput,
} from "./auth-core";
import { openDatabase, type Database } from "./db";
import { MIGRATIONS } from "./migrations";

// Other test files use the same PostgreSQL server at the same time, so this one has its own schema.
const SCHEMA = "auth_test";
let db: Database;
beforeAll(async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return void (db = await openDatabase({}));
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql.unsafe(`drop schema if exists ${SCHEMA} cascade`);
  await sql.unsafe(`create schema ${SCHEMA}`);
  await sql.end();
  const own = new URL(url);
  own.searchParams.set("search_path", SCHEMA);
  db = await openDatabase({ url: own.href });
});
afterAll(() => db.close());

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const PW = "correct horse";
let hash = "";
beforeEach(async () => {
  hash ||= await hashPassword(PW);
  process.env.ADMIN_PASSWORD_HASH = hash;
  process.env.LINGOS_ACCESS_KEY = "k".repeat(32);
  for (const t of ["sessions", "login_attempts", "admin_devices"]) await db.query(`delete from ${t}`);
});

const tryIn = (o: Partial<LoginInput> = {}) => login(db, { password: PW, client: "1.1.1.1", ...o });
const inside = async (o: Partial<LoginInput> = {}) => {
  const r = await tryIn(o);
  if (!r.ok) throw new Error(r.reason);
  return r;
};
/** Strangers fill every shared place. */
const attack = () => Promise.all(Array.from({ length: MAX_TOTAL + 10 }, (_, i) => tryIn({ password: "guess", client: `9.9.${i}.1` })));

describe("sign-in", () => {
  it("stays closed without a password", async () => {
    delete process.env.ADMIN_PASSWORD_HASH;
    expect(await tryIn({ password: "" })).toEqual({ ok: false, reason: "closed" });
  });
  it("still works as before, and ends on logout and on a password change", async () => {
    expect(await tryIn({ password: "wrong" })).toEqual({ ok: false, reason: "wrong" });
    const one = await inside();
    const two = await inside();
    expect(await sessionValid(db, one.token)).toBe(true);
    await logout(db, one.token);
    expect(await sessionValid(db, one.token)).toBe(false);
    process.env.ADMIN_PASSWORD_HASH = await hashPassword("another one");
    expect(await sessionValid(db, two.token)).toBe(false);
    expect(await sessionValid(db, "made-up")).toBe(false);
  });
  it("updates an existing database, and keeps its open session", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "lingos-auth-"));
    const later = MIGRATIONS.splice(1);
    try {
      const old = await openDatabase({ dir });
      await old.query(
        `insert into sessions (token_hash, password_mark, expires_at) values ($1, $2, now() + interval '3 days')`,
        [sha("old-token"), sha(hash).slice(0, 16)],
      );
      await old.query("insert into login_attempts (client) values ('someone')");
      await old.close();
    } finally {
      MIGRATIONS.push(...later);
    }
    const now = await openDatabase({ dir });
    expect(await sessionValid(now, "old-token")).toBe(true);
    expect((await login(now, { password: PW, client: "1.1.1.1" })).ok).toBe(true);
    await now.close();
    rmSync(dir, { recursive: true, force: true });
  });
  it("needs a real access key", () => {
    delete process.env.LINGOS_ACCESS_KEY;
    expect(accessKeyValid("Bearer ")).toBe(false);
    process.env.LINGOS_ACCESS_KEY = "k".repeat(32);
    expect(accessKeyValid(`Bearer ${"k".repeat(32)}`)).toBe(true);
    expect(accessKeyValid("Bearer nope")).toBe(false);
    expect(accessKeyValid(null)).toBe(false);
  });
});

describe("limits", () => {
  it("blocks parallel guessing from one address, and then the right password too", async () => {
    const r = await Promise.all(Array.from({ length: 12 }, () => tryIn({ password: "guess" })));
    expect(r.filter((x) => !x.ok && x.reason === "wrong")).toHaveLength(MAX_PER_CLIENT);
    expect(await tryIn()).toEqual({ ok: false, reason: "slow" });
    expect((await tryIn({ client: "2.2.2.2" })).ok).toBe(true);
  });
  it("caps guesses from many addresses, even in parallel", async () => {
    const r = await attack();
    expect(r.filter((x) => !x.ok && x.reason === "wrong")).toHaveLength(MAX_TOTAL);
    expect(await tryIn({ client: "fresh" })).toEqual({ ok: false, reason: "slow" });
  });
  it("never lets strangers lock out a device that has signed in before", async () => {
    const { device } = await inside();
    await attack();
    expect((await tryIn({ client: "fresh", device })).ok).toBe(true);
    // Not even from the owner's own address.
    await Promise.all(Array.from({ length: 9 }, () => tryIn({ password: "guess" })));
    expect((await tryIn({ device })).ok).toBe(true);
  });
  it("limits a known device too, so a stolen device cookie does not open unlimited guessing", async () => {
    const { device } = await inside();
    const r = await Promise.all(Array.from({ length: 12 }, () => tryIn({ password: "guess", device })));
    expect(r.filter((x) => !x.ok && x.reason === "wrong")).toHaveLength(MAX_PER_CLIENT);
    expect(await tryIn({ device })).toEqual({ ok: false, reason: "slow" });
    // Its misses do not use up the places of other people.
    expect((await tryIn({ client: "fresh" })).ok).toBe(true);
  });
  it("treats a made-up or expired device as a stranger", async () => {
    const { device } = await inside();
    await db.query("update admin_devices set expires_at = now() - interval '1 minute'");
    await attack();
    expect(await tryIn({ client: "fresh", device })).toEqual({ ok: false, reason: "slow" });
    expect(await tryIn({ client: "fresh", device: "made-up" })).toEqual({ ok: false, reason: "slow" });
  });
  it("opens again after the waiting time", async () => {
    await attack();
    await db.query("update login_attempts set at = at - interval '16 minutes'");
    expect((await tryIn()).ok).toBe(true);
  });
  it("counts one IPv6 network as one client, and reads the address a trusted proxy added", () => {
    expect(addressMark("2001:db8:1:2:aaaa::1")).toBe(addressMark("2001:db8:1:2:bbbb:1:2:3"));
    expect(addressMark("2001:db8::1")).toBe(addressMark("2001:db8:0:0:9::"));
    expect(addressMark("2001:db8:1:3::1")).not.toBe(addressMark("2001:db8:1:2::1"));
    expect(addressMark("::ffff:1.2.3.4")).toBe(addressMark("1.2.3.4"));
    expect(clientFrom("6.6.6.6, 1.2.3.4", undefined)).toBe("6.6.6.6");
    expect(clientFrom("6.6.6.6, 1.2.3.4", "1")).toBe("1.2.3.4");
    expect(clientFrom("6.6.6.6, 1.2.3.4, 10.0.0.1", "2")).toBe("1.2.3.4");
    expect(clientFrom("1.2.3.4", "2")).toBe("1.2.3.4");
    expect(clientFrom(null, "1")).toBe("local");
  });
  it("gives no extra tries for a made-up address when no proxy is set", async () => {
    for (const hops of [undefined, "", "0", "-1", "x"])
      expect(new Set(["1.1.1.1", "2.2.2.2, 3.3.3.3", "", null].map((h) => loginClient(h, hops))).size).toBe(1);
    expect(loginClient("6.6.6.6, 1.2.3.4", "1")).toBe("1.2.3.4");
    // A header with fewer entries than our proxies did not come through them.
    expect(loginClient("6.6.6.6", "2")).toBe(loginClient(null, "2"));
    const r = await Promise.all(Array.from({ length: 12 }, (_, i) => tryIn({ password: "guess", client: loginClient(`9.9.9.${i}`, undefined) })));
    expect(r.filter((x) => !x.ok && x.reason === "wrong")).toHaveLength(MAX_PER_CLIENT);
  });
});

describe("guards", () => {
  const root = path.join(import.meta.dirname, "../app/admin");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" });
  it("every admin page, layout and route calls requireAdmin itself", () => {
    const found = files.filter((f) => /(page|layout|route)\.tsx?$/.test(f) && !f.startsWith("login"));
    expect(found.length).toBeGreaterThan(7);
    for (const f of found) expect([f, /await requireAdmin\(/.test(readFileSync(path.join(root, f), "utf8"))]).toEqual([f, true]);
  });
  it("every admin action calls it first", () => {
    const actions = files.filter((f) => f.endsWith("actions.ts")).flatMap((f) =>
      readFileSync(path.join(root, f), "utf8").split(/^export async function /m).slice(1));
    expect(actions.length).toBeGreaterThan(10);
    for (const a of actions) {
      const name = /^\w+/.exec(a)![0];
      const first = /\{\n\s+(?:const db = )?await (\w+)\(/.exec(a)?.[1];
      if (!["loginAction", "logoutAction"].includes(name)) expect([name, first]).toEqual([name, "requireAdmin"]);
    }
  });
  it("adds migrations and never renumbers them", () => {
    expect(MIGRATIONS.slice(0, 2).map((m) => m.id)).toEqual([1, 2]);
  });
});
