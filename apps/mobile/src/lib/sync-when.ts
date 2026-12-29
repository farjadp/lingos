import type { SyncStatus } from "@lingos/core";

const MINUTE = 60_000;
const AFTER_CHANGE = 30_000;
/** These pass by themselves, so the app tries again, each time later. */
const PASSES = ["no_network", "server_busy"];

/**
 * When the phone syncs by itself: at the start, when the app comes back, half a minute after the last change, and when
 * it is closed with work that waits. Without a connection `sync` sends nothing, and there is no timer either.
 */
export function syncWhen(o: {
  sync(): Promise<SyncStatus>;
  /** After every change of the learner's data. */
  onChange(run: () => void): () => void;
  /** True when the app comes to the front, false when it leaves. */
  onFront(run: (front: boolean) => void): () => void;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let on = false, front = true, stopped = false, fails = 0, changed = false;
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(now, ms);
  };
  const now = async () => {
    clearTimeout(timer);
    timer = undefined;
    changed = false;
    // An error here is one of the phone itself, such as a full disk. The next reason to sync tries again.
    const s = await o.sync().catch(() => undefined);
    if (!s || stopped) return;
    on = s.connection === "connected";
    fails = s.problem && PASSES.includes(s.problem) ? fails + 1 : 0;
    if (on && fails && front) later(Math.min(2 ** (fails - 1), 30) * MINUTE);
  };
  const offs = [
    o.onChange(() => {
      changed = true;
      if (on && !fails) later(AFTER_CHANGE);
    }),
    o.onFront((is) => {
      if (is === front) return;
      front = is;
      if (is || (on && changed)) void now();
      else clearTimeout(timer);
    }),
  ];
  void now();
  return {
    /** After connecting, and for the button. */
    now,
    stop() {
      stopped = true;
      clearTimeout(timer);
      offs.forEach((f) => f());
    },
  };
}
