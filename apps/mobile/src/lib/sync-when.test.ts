import type { SyncStatus } from "@lingos/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncWhen } from "./sync-when";

function app(first: Partial<SyncStatus>) {
  let status = first, count = 0, change = () => {}, front = (_: boolean) => {};
  const w = syncWhen({
    sync: async () => { count++; return status as SyncStatus; },
    onChange: (run) => { change = run; return () => {}; }, onFront: (run) => { front = run; return () => {}; },
  });
  return { w, set: (s: Partial<SyncStatus>) => void (status = s), change: () => change(), front: (x: boolean) => front(x), count: () => count };
}
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const on = { connection: "connected" as const }, bad = { ...on, problem: "no_network" as const };

describe("when the phone syncs", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("starts no timer before the learner has connected", async () => {
    const a = app({ connection: "none" });
    await pass(0);
    a.change();
    await pass(3600);
    expect(a.count()).toBe(1);
  });
  it("waits for a pause after changes, and syncs when the app comes back or leaves with work", async () => {
    const a = app(on);
    await pass(0);
    for (let i = 0; i < 5; i++) { a.change(); await pass(20); }
    expect(a.count()).toBe(1);
    await pass(11);
    expect(a.count()).toBe(2);
    a.front(false);
    a.front(true);
    await pass(0);
    expect(a.count()).toBe(3);
    a.change();
    a.front(false);
    await pass(3600);
    expect(a.count()).toBe(4);
  });
  it("waits longer each time without a network, and not after a problem that stays", async () => {
    const a = app(bad);
    await pass(0);
    // After 1, 2 and 4 minutes. A change does not make it faster.
    for (const [seconds, count] of [[59, 1], [2, 2], [118, 2], [3, 3], [236, 3], [3, 4]]) {
      a.change();
      await pass(seconds);
      expect(a.count()).toBe(count);
    }
    a.set({ ...on, problem: "update_app" });
    await a.w.now();
    await pass(3600);
    expect(a.count()).toBe(5);
  });
  it("stops with the app, and lives through an error of the phone", async () => {
    let count = 0;
    const w = syncWhen({ sync: async () => { count++; throw new Error("disk"); }, onChange: () => () => {}, onFront: () => () => {} });
    await pass(3600);
    w.stop();
    expect(count).toBe(1);
  });
});
