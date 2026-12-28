import { allWords, callAi, DEFAULT_CONTENT, emptyBundle, parseBundle, partnerSchema, CUSTOM_PARTNER_ID,
  type AiReply, type AiRequest, type AiTask, type ContentBundle, type Published } from "@lingos/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { applyContent } from "./data";
import { loadConnection, saveConnection, type Connection } from "./device";
import { openDriver } from "./driver";
import { Store } from "./store";

interface App {
  store: Store;
  connection: Connection | null;
  /** Save a new address and key. Returns true if content was loaded from it. */
  connect: (c: Connection | null) => Promise<boolean>;
}
const Ctx = createContext<App | null>(null);
export function useApp(): App {
  const a = useContext(Ctx);
  if (!a) throw new Error("no app");
  return a;
}

async function download(address: string): Promise<ContentBundle | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const res = await fetch(`${address}/api/content`, { signal: stop.signal });
    if (!res.ok) return null;
    const bundle = parseBundle(await res.json());
    // An address that answers with something else must not remove the content we have.
    return Object.values(bundle).some((l) => l.length > 0) ? bundle : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function refresh(store: Store, address: string) {
  const fresh = await download(address);
  if (fresh) await applyContent(store, fresh);
  return !!fresh;
}

export function AppProvider({ children, loading, failed }: { children: ReactNode; loading: ReactNode; failed: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [error, setError] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const s = await Store.open(await openDriver());
      // The app opens with what is on the phone. The network never blocks it.
      if (!s.get("cache", "content")) await applyContent(s, DEFAULT_CONTENT);
      const c = await loadConnection();
      setConnection(c);
      setStore(s);
      if (c) refresh(s, c.address).catch(() => {});
    })().catch(() => setError(true));
  }, []);

  const connect = useCallback(async (c: Connection | null) => {
    await saveConnection(c);
    setConnection(c);
    return !!c && !!store && refresh(store, c.address);
  }, [store]);
  const value = useMemo(() => (store ? { store, connection, connect } : null), [store, connection, connect]);

  if (error) return failed;
  if (!value) return loading;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Read data and draw again after every change. */
export function useStore(): Store {
  const { store } = useApp();
  useSyncExternalStore(store.subscribe, () => store.version, () => 0);
  return store;
}

const EMPTY = emptyBundle();
export function useContent() {
  const s = useStore();
  const c = s.get("cache", "content")?.value ?? EMPTY;
  const mine = s.get("meta", "myWords")?.value;
  return useMemo(() => ({ ...c, word: allWords(c.word, mine) }), [c, mine]);
}

export function usePartners(): Published<"partner">[] {
  const s = useStore();
  const { partner } = useContent();
  const own = partnerSchema.safeParse(s.get("meta", "customPartner")?.value);
  return own.success ? [...partner, { id: CUSTOM_PARTNER_ID, ...own.data }] : partner;
}

export function useAi() {
  const { connection } = useApp();
  return useCallback(async <T extends AiTask>(task: T, body: AiRequest<T>): Promise<AiReply<T>> => {
    if (!connection) throw new Error("هنوز به سرور وصل نیستی. از «بیشتر» و بعد «تنظیمات و داده»، نشانی سرور و کلید را وارد کن.");
    return callAi(task, body, { base: connection.address, accessKey: connection.key || undefined });
  }, [connection]);
}

export const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "انجام نشد. دوباره امتحان کن.");

/** Runs one job at a time. A second tap while it works is ignored. */
export function useJob() {
  const busy = useRef(false);
  const [job, setJob] = useState("");
  const [error, setError] = useState("");
  const run = async (name: string, fn: () => Promise<void>, failText?: string) => {
    if (busy.current) return;
    busy.current = true;
    setJob(name);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(failText ?? messageOf(e));
    } finally {
      busy.current = false;
      setJob("");
    }
  };
  return { job, error, setError, run };
}
export const NOT_SAVED = "ذخیره نشد. متن تو همین‌جا مانده است. دوباره امتحان کن.";
