import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The service worker in a browser that loses the request to take over, which Chrome does when it stops the old worker at that moment.
const source = readFileSync(path.join(import.meta.dirname, "sw.js"), "utf8");
function worker({ urgent = false } = {}) {
  const on: Record<string, (e: object) => void> = {};
  const w = { windows: 1, asked: 0, waiting: true };
  const self = {
    addEventListener: (type: string, f: (e: object) => void) => { on[type] = f; },
    skipWaiting: async () => { w.asked++; },
    registration: { get waiting() { return w.waiting ? {} : null; } },
    clients: { matchAll: async () => Array(w.windows).fill({}) },
  };
  const cache = { put: async () => {} };
  const caches = { open: async () => cache, delete: async () => true };
  const page = { ok: true, redirected: false, headers: new Headers(), clone: () => page };
  new Function("self", "caches", "fetch", "Request", source.replace('"__URGENT__"', String(urgent)).replace('["__FILES__"]', '["/a.js"]'))(self, caches, async () => page, class {});
  const answers: string[] = [];
  return {
    w, answers,
    install: () => on.install({ waitUntil() {} }),
    /** The page waits for four seconds. A page of the first static build sends only the words. */
    ask: (data: unknown = { do: "use-now", until: Date.now() + 4000 }) => on.message({ data, ports: [{ postMessage: (x: string) => answers.push(x) }], waitUntil() {} }),
  };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("asks again while the page waits, and then stops", async () => {
  const s = worker();
  s.ask();
  await vi.advanceTimersByTimeAsync(0);
  expect([s.answers, s.w.asked]).toEqual([["yes"], 1]);
  await vi.advanceTimersByTimeAsync(3900);
  const asked = s.w.asked;
  expect(asked).toBeGreaterThan(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.w.asked).toBe(asked);
});

it("does not ask again when another window has opened", async () => {
  const s = worker();
  s.ask();
  await vi.advanceTimersByTimeAsync(0);
  s.w.windows = 2;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.w.asked).toBe(1);
});

it("does nothing for a page that has already stopped waiting", async () => {
  const s = worker();
  s.ask();
  vi.setSystemTime(Date.now() + 5000);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.w.asked).toBe(0);
});

it("says no when two windows are open", async () => {
  const s = worker();
  s.w.windows = 2;
  s.ask();
  await vi.advanceTimersByTimeAsync(60_000);
  expect([s.answers, s.w.asked]).toEqual([["no"], 0]);
});

it("takes over from a page of the first static build, for a short time only", async () => {
  const s = worker();
  s.ask("use-now");
  await vi.advanceTimersByTimeAsync(2000);
  const asked = s.w.asked;
  expect(s.answers).toEqual(["yes"]);
  expect(asked).toBeGreaterThan(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.w.asked).toBe(asked);
});

it("says no to such a page too when two windows are open", async () => {
  const s = worker();
  s.w.windows = 2;
  s.ask("use-now");
  await vi.advanceTimersByTimeAsync(60_000);
  expect([s.answers, s.w.asked]).toEqual([["no"], 0]);
});

it("an urgent version asks again whatever is open, until it has taken over", async () => {
  const s = worker({ urgent: true });
  s.w.windows = 3;
  s.install();
  await vi.advanceTimersByTimeAsync(2000);
  const asked = s.w.asked;
  expect(asked).toBeGreaterThan(1);
  s.w.waiting = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.w.asked).toBe(asked);
});

it("an ordinary version does not take over by itself", async () => {
  const s = worker();
  s.install();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.w.asked).toBe(0);
});
