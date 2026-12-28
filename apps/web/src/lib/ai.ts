import { callAi, type AiRequest, type AiTask } from "@lingos/core";

/**
 * Every AI request of the learner screens goes through this file, here to the learner's own server.
 * The static build has another one in this place, with the same exports, for the learner's own key.
 */

// Kept out of IndexedDB so it never ends up in a backup file.
const KEY = "lingos-access-key";
export const getAccessKey = () => localStorage.getItem(KEY) ?? "";
export const setAccessKey = (v: string) =>
  v.trim() ? localStorage.setItem(KEY, v.trim()) : localStorage.removeItem(KEY);

export const ai = <T extends AiTask>(task: T, body: AiRequest<T>) =>
  callAi(task, body, { accessKey: getAccessKey() || undefined });

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "انجام نشد. دوباره امتحان کن.");

/** Where a recording goes when the browser cannot turn speech into text by itself. */
export const VOICE_GOES = {
  after: "ضبط می‌شود. بعد از پایان، سرور خودت آن را متن می‌کند.",
  retry: "سرویس صدای این مرورگر کار نکرد. دوباره بزن تا سرور خودت آن را متن کند.",
  talk: "صدای تو به سرور خودت می‌رود، با سرویسی که در ادمین انتخاب شده متن می‌شود و ذخیره نمی‌شود.",
};
