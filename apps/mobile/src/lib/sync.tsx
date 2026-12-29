import { fetchNetwork, SYNC_FAILED, SyncClient, SyncError, syncProblem, type DeviceInfo, type SyncProblem, type SyncStatus } from "@lingos/core";
import { fetch } from "expo/fetch";
import Constants from "expo-constants";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { useApp } from "./app";
import { phoneCrypto } from "./box-crypto";
import { syncSecrets } from "./device";
import { syncDb } from "./sync-db";
import { syncWhen } from "./sync-when";

interface Sync {
  client: SyncClient;
  /** Undefined until it has been read for the first time. */
  status?: SyncStatus;
  /** Syncs now, also after a step that changes the connection. */
  now(): Promise<void>;
}
const Ctx = createContext<Sync | null>(null);
export function useSync(): Sync {
  const s = useContext(Ctx);
  if (!s) throw new Error("no sync");
  return s;
}

/** Expo's own fetch, by name: the one of React Native follows a redirect, and that could carry the token elsewhere. */
export const phoneNetwork = () => fetchNetwork(fetch as unknown as typeof globalThis.fetch);

/** One client for the whole app. It sends nothing before the learner connects. */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { store } = useApp();
  const [status, setStatus] = useState<SyncStatus>();
  const [client] = useState(() => new SyncClient({
    db: syncDb(store), secrets: syncSecrets, crypto: phoneCrypto(), network: phoneNetwork(), now: () => new Date(),
    app: Constants.expoConfig?.version ?? "", wordsDeck: "از وب", onStatus: setStatus,
  }));
  const [when, setWhen] = useState<ReturnType<typeof syncWhen>>();
  useEffect(() => {
    client.status().then(setStatus, () => {});
    const w = syncWhen({
      sync: () => client.sync(),
      onChange: (run) => store.subscribe(run),
      onFront: (run) => {
        const l = AppState.addEventListener("change", (s) => run(s === "active"));
        return () => l.remove();
      },
    });
    setWhen(w);
    return w.stop;
  }, [client, store]);
  return <Ctx.Provider value={{ client, status, now: async () => when?.now() }}>{children}</Ctx.Provider>;
}

/** The learner sees the name and can change it before it is sent. The server can read it. */
export const thisDevice = (name: string): DeviceInfo => ({ name: name.trim().slice(0, 60), kind: Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web" });

/** Every step of sync goes through here. An error becomes one of the fixed sentences and is never shown or logged itself. */
export async function safely<T>(work: () => Promise<T>, own: Partial<Record<SyncProblem, string>> = {}): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw new Error(e instanceof SyncError ? own[e.code] ?? syncProblem(e.code, e.by) : SYNC_FAILED);
  }
}
