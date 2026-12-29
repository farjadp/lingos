import { AI_SERVICE, aiConsent, askOwnAi, directTransport, NO_VOICE, type AiReply, type AiRequest, type AiTask, type OwnAi } from "@lingos/core";
import { ask } from "@/lib/ask";

/** Takes the place of `src/lib/ai.ts` in the static build: the learner's own key, straight to its own service. */

export interface MyAi extends OwnAi {
  /** The learner said yes to this service by name. */
  agreed: boolean;
}

// Kept out of IndexedDB, so it never ends up in a backup file.
const SLOT = "lingos-own-ai";
function read(store: Storage): MyAi | null {
  try {
    const a = JSON.parse(store.getItem(SLOT) ?? "null") as MyAi | null;
    return a && Object.hasOwn(AI_SERVICE, a.service) && typeof a.key === "string" && a.models ? a : null;
  } catch {
    return null;
  }
}
/** `stays`: kept in this browser. If not, it goes away with this tab or window. */
export function savedAi(): { ai: MyAi; stays: boolean } | null {
  const now = read(sessionStorage);
  if (now) return { ai: now, stays: false };
  const kept = read(localStorage);
  return kept && { ai: kept, stays: true };
}
export function saveAi(ai: MyAi | null, stays = false) {
  sessionStorage.removeItem(SLOT);
  localStorage.removeItem(SLOT);
  if (ai) (stays ? localStorage : sessionStorage).setItem(SLOT, JSON.stringify(ai));
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "انجام نشد. دوباره امتحان کن.");
const NO_KEY = "هنوز کلید هوش مصنوعی نداری. از «بیشتر» و بعد «تنظیمات و داده»، کلید خودت را وارد کن.";
const NO_YES = "چیزی فرستاده نشد. بدون هوش مصنوعی هم مرور، تمرین و واژه‌ها کار می‌کنند.";

export async function ai<T extends AiTask>(task: T, body: AiRequest<T>): Promise<AiReply<T>> {
  const saved = savedAi();
  if (!saved) throw new Error(NO_KEY);
  const { ai: own, stays } = saved;
  if (task === "transcribe" && own.service === "anthropic") throw new Error(NO_VOICE);
  if (!own.agreed) {
    const { title, text } = aiConsent(own.service);
    if (!(await ask({ title, text: text.replace("از همین گوشی", "از همین مرورگر"), yes: "اجازه می‌دهم" }))) throw new Error(NO_YES);
    // Another window may have changed the key while the question was open.
    if (savedAi()?.ai.key !== own.key) throw new Error("کلید هوش مصنوعی همین حالا عوض شد و چیزی فرستاده نشد. دوباره بزن.");
    saveAi({ ...own, agreed: true }, stays);
  }
  return askOwnAi(own, task, body, async (o) => {
    // Only the list of models is new. A key that was removed meanwhile stays removed.
    const now = savedAi();
    if (now?.ai.key === o.key) saveAi({ ...now.ai, models: o.models }, now.stays);
  }, directTransport(own, true));
}

/** Where a recording goes when the browser cannot turn speech into text by itself. */
export const VOICE_GOES = {
  after: "ضبط می‌شود. بعد از پایان، برای تبدیل به متن به سرویس هوش مصنوعی خودت می‌رود.",
  retry: "سرویس صدای این مرورگر کار نکرد. دوباره بزن تا ضبط شود و سرویس هوش مصنوعی خودت آن را متن کند.",
  talk: "صدای تو با کلید خودت به سرویس هوش مصنوعی‌ات می‌رود و متن می‌شود. LingOS آن را ذخیره نمی‌کند.",
};
