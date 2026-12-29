import { useEffect, useEffectEvent } from "react";

/** "Erase everything" also reaches the other open windows: each has a store of its own that no other window can empty. */
const LINE = "lingos-wiped";

/** The key and the last typed card are not in the database, so they go here. */
export function forget() {
  for (const store of [localStorage, sessionStorage])
    for (const k of Object.keys(store)) if (k.startsWith("lingos")) store.removeItem(k);
}

export function tellWiped() {
  const line = new BroadcastChannel(LINE);
  line.postMessage(null);
  line.close();
}

/** Runs when everything was erased, here or in another window. For what a component still remembers from those stores. */
export function useWiped(then: () => void) {
  const run = useEffectEvent(then);
  useEffect(() => {
    const line = new BroadcastChannel(LINE);
    line.onmessage = () => run();
    return () => line.close();
  }, []);
}
