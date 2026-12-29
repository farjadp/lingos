import { useEffect, useEffectEvent } from "react";

/**
 * "Erase everything" also reaches the other windows: each has a store of its own (sessionStorage) that no other window can empty.
 * The time of the last wipe stays in this browser, and nothing else. A window compares it with the time it knows, so one
 * that was asleep, or a tab that was somewhere else, still finds out. Both names stay out of what a wipe removes.
 */
const LINE = "lingos-wiped", LAST = "wiped-at", KNOWN = "wiped-known";
const here = new Set<() => void>();
let line: BroadcastChannel | undefined;
/** From a message. It can come before this window sees the new time in the shared store. */
let told = 0;

/** The last wipe, or 0. Keep it before a wait and compare it after. */
export const wipedAt = () => Math.max(told, Number(localStorage.getItem(LAST)) || 0);

const clean = (store: Storage) => {
  for (const k of Object.keys(store)) if (k.startsWith("lingos")) store.removeItem(k);
};

/** Only this window's own store: the shared one is already empty, or holds what the learner entered after the wipe. */
function catchUp() {
  try {
    const last = wipedAt();
    if (last <= Number(sessionStorage.getItem(KNOWN))) return;
    clean(sessionStorage);
    sessionStorage.setItem(KNOWN, String(last));
  } catch {
    return; // Without a store there is nothing to forget.
  }
  here.forEach((f) => f());
}

// Before the first screen reads anything.
if (typeof window !== "undefined") {
  catchUp();
  line = new BroadcastChannel(LINE);
  line.onmessage = (e) => { told = Number(e.data) || 0; catchUp(); };
  addEventListener("pageshow", catchUp);
  document.addEventListener("visibilitychange", catchUp);
}

/** The key and the last typed card are not in the database, so they go here. */
export function forget() {
  clean(localStorage);
  // Never the same twice, also when the clock went back.
  localStorage.setItem(LAST, String(Math.max(Date.now(), wipedAt() + 1)));
  catchUp();
}

export const tellWiped = () => line?.postMessage(wipedAt());

/** Runs when everything was erased, here or in another window. For what a component still remembers from those stores. */
export function useWiped(then: () => void) {
  const run = useEffectEvent(then);
  useEffect(() => {
    const f = () => run();
    here.add(f);
    return () => { here.delete(f); };
  }, []);
}
