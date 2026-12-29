import { aiConsent, aiServiceFor, allWords, askOwnAi, callAi, emptyBundle, NO_VOICE, parseBundle, partnerSchema, CUSTOM_PARTNER_ID,
  type AiReply, type AiRequest, type AiService, type AiTask, type ContentBundle, type Published } from "@lingos/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { applyContent, startContent } from "./data";
import { ask, savedAi, savedConnection, syncSecrets, type Connection, type MyAi } from "./device";
import { openDriver } from "./driver";
import { Store } from "./store";

interface App {
  store: Store;
  connection: Connection | null;
  /** Save a new address and key. Returns true if content was loaded from it. */
  connect: (c: Connection | null) => Promise<boolean>;
  /** Save which AI services the learner allows for this server. */
  agree: (services: AiService[]) => Promise<void>;
  /** The learner's own AI key. With it, requests go straight to the service. */
  myAi: MyAi | null;
  setMyAi: (a: MyAi | null) => Promise<void>;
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
  if (fresh) await applyContent(store, fresh, "server");
  return !!fresh;
}

export function AppProvider({ children, loading, failed }: { children: ReactNode; loading: ReactNode; failed: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [myAi, putMyAi] = useState<MyAi | null>(null);
  const [error, setError] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const s = await Store.open(await openDriver());
      // The app opens with what is on the phone. The network never blocks it.
      if (!s.get("cache", "content")) {
        // First start. An iPhone keeps saved keys after the app is deleted, so old ones are removed here.
        // The app must open even when the secure storage does not answer.
        await Promise.allSettled([savedConnection.save(null), savedAi.save(null), syncSecrets.clear()]);
      }
      await startContent(s);
      const c = await savedConnection.load();
      setConnection(c);
      putMyAi(await savedAi.load());
      setStore(s);
      if (c) refresh(s, c.address).catch(() => {});
    })().catch(() => setError(true));
  }, []);

  const connect = useCallback(async (c: Connection | null) => {
    // A yes belongs to one server. It stays when only the key changes.
    const next = c && c.address === connection?.address ? { ...c, agreed: connection.agreed } : c;
    await savedConnection.save(next);
    setConnection(next);
    return !!c && !!store && refresh(store, c.address);
  }, [store, connection]);
  const agree = useCallback(async (agreed: AiService[]) => {
    if (!connection) return;
    const next = { ...connection, agreed };
    await savedConnection.save(next);
    setConnection(next);
  }, [connection]);
  const setMyAi = useCallback(async (a: MyAi | null) => {
    await savedAi.save(a);
    putMyAi(a);
  }, []);
  const value = useMemo(() => (store ? { store, connection, connect, agree, myAi, setMyAi } : null), [store, connection, connect, agree, myAi, setMyAi]);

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

export const NO_AI = "هنوز کلید هوش مصنوعی نداری. از «بیشتر» و بعد «تنظیمات و داده»، کلید خودت را وارد کن.";
const NO_YES = "چیزی فرستاده نشد. بدون هوش مصنوعی هم مرور، تمرین و واژه‌ها کار می‌کنند.";

/** Finds out which AI service will get the request and asks the learner once for each one. Throws on a no. */
export function useConsent() {
  const { connection, agree, myAi, setMyAi } = useApp();
  return useCallback(async (task: AiTask): Promise<AiService> => {
    const allow = async (service: AiService, address?: string) => {
      const { title, text } = aiConsent(service, address);
      if (!(await ask(title, text, "اجازه می‌دهم", false))) throw new Error(NO_YES);
    };
    // The learner's own key comes before the server.
    if (myAi) {
      if (task === "transcribe" && myAi.service === "anthropic") throw new Error(NO_VOICE);
      if (!myAi.agreed) {
        await allow(myAi.service);
        await setMyAi({ ...myAi, agreed: true });
      }
      return myAi.service;
    }
    if (!connection) throw new Error(NO_AI);
    const service = await aiServiceFor(task, { base: connection.address, accessKey: connection.key || undefined });
    if (connection.agreed?.includes(service)) return service;
    await allow(service, connection.address);
    await agree([...(connection.agreed ?? []), service]);
    return service;
  }, [connection, agree, myAi, setMyAi]);
}

/** Every AI request of the app goes through here. `agreed`: the service the learner has just said yes to. */
export function useAi() {
  const { connection, myAi, setMyAi } = useApp();
  const consent = useConsent();
  return useCallback(async <T extends AiTask>(task: T, body: AiRequest<T>, agreed?: AiService): Promise<AiReply<T>> => {
    const service = agreed ?? await consent(task);
    if (myAi) {
      if (service !== myAi.service) throw new Error("سرویس هوش مصنوعی همین حالا عوض شد و چیزی فرستاده نشد. دوباره بزن.");
      return askOwnAi(myAi, task, body, (o) => setMyAi({ ...o, agreed: true }));
    }
    return callAi(task, body, { base: connection?.address, accessKey: connection?.key || undefined, service });
  }, [connection, consent, myAi, setMyAi]);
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
