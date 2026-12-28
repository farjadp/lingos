import { callAi, type AiRequest, type AiTask } from "@lingos/core";

// Kept out of IndexedDB so it never ends up in a backup file.
const KEY = "lingos-access-key";
export const getAccessKey = () => localStorage.getItem(KEY) ?? "";
export const setAccessKey = (v: string) =>
  v.trim() ? localStorage.setItem(KEY, v.trim()) : localStorage.removeItem(KEY);

export const ai = <T extends AiTask>(task: T, body: AiRequest<T>) =>
  callAi(task, body, { accessKey: getAccessKey() || undefined });

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "انجام نشد. دوباره امتحان کن.");
