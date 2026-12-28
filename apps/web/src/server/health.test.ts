import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDb, openDatabase, type Database } from "./db";
import { LIMIT_MS } from "./health";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./db", async (original) => ({ ...(await original<typeof import("./db")>()), getDb: vi.fn() }));

const fake = (query: () => Promise<unknown[]>, engine: Database["engine"] = "postgres") =>
  ({ engine, query, tx: vi.fn(), close: vi.fn() }) as unknown as Database;
const down = { status: "unavailable" };

describe("health check", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.mocked(getDb).mockReset();
  });

  it("is ok when the real tables are there, and says nothing more", async () => {
    const db = await openDatabase({ url: process.env.TEST_DATABASE_URL });
    vi.mocked(getDb).mockResolvedValue(db);
    const r = await GET();
    expect([r.status, r.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(await r.json()).toEqual({ status: "ok" });
    await db.close();
  });
  it("fails without details when the database is down", async () => {
    const error = Object.assign(new Error("password authentication failed for user secret-user at secret-host"), { code: "28P01" });
    vi.mocked(getDb).mockRejectedValue(error);
    const r = await GET();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual(down);
    expect(log.mock.calls.flat().join(" ")).toContain("28P01");
    expect(log.mock.calls.flat().join(" ")).not.toContain("secret");
  });
  it("fails when the database is empty", async () => {
    vi.mocked(getDb).mockResolvedValue(fake(async () => []));
    expect((await GET()).status).toBe(503);
  });
  it("fails on a hosted server that fell back to the local database", async () => {
    vi.mocked(getDb).mockResolvedValue(fake(async () => [{}], "local"));
    expect((await GET()).status).toBe(200);
    vi.stubEnv("LINGOS_REQUIRE_POSTGRES", "1");
    expect((await GET()).status).toBe(503);
  });
  it("stops waiting for a silent database, asks it once for many callers, and recovers", async () => {
    vi.useFakeTimers();
    const query = vi.fn(() => new Promise<unknown[]>(() => {}));
    vi.mocked(getDb).mockResolvedValue(fake(query));
    const all = Promise.all([GET(), GET(), GET()]);
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    expect((await all).map((r) => r.status)).toEqual([503, 503, 503]);
    expect(query).toHaveBeenCalledTimes(1);
    vi.mocked(getDb).mockResolvedValue(fake(async () => [{}]));
    expect((await GET()).status).toBe(200);
  });
});
