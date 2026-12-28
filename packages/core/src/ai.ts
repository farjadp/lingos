import { z } from "zod";
import { partnerSchema } from "./content";

/** Requests and answers for /api/ai/*. Web, mobile and server share these. */

const text = (max: number) => z.string().trim().min(1).max(max);

export const chatRequest = z.object({
  partner: partnerSchema,
  history: z
    .array(z.object({ role: z.enum(["user", "partner"]), text: z.string().max(4000) }))
    .max(40),
  message: text(2000),
});
export const chatReply = z.object({
  reply: z.string().min(1),
  correction: z.string().nullish(),
});

export const coachRequest = z.object({
  partnerRole: z.string().max(200),
  history: chatRequest.shape.history.min(2),
});
export const coachReply = z.object({
  idea: z.string(),
  rewrite: z.object({ original: z.string(), better: z.string(), why: z.string() }).nullish(),
  phrases: z.array(z.object({ en: z.string(), fa: z.string() })).max(5).default([]),
});

export const translateRequest = z.object({
  text: text(1000),
  audience: z.string().trim().max(100).optional(),
});
export const translateReply = z.object({
  direction: z.enum(["fa-en", "en-fa"]),
  translation: z.string().min(1),
  note: z.string().nullish(),
  alternatives: z
    .array(z.object({ audience: z.string(), en: z.string(), fa: z.string(), why: z.string() }))
    .max(4)
    .default([]),
});

export const feedbackRequest = z.object({
  question: text(1000),
  goal: text(1000),
  answer: text(3000),
  transfer: z.boolean(),
});
export const feedbackReply = z.object({
  understood: z.string(),
  change: z.string(),
  why: z.string(),
  example: z.string(),
  suggestedScore: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullish(),
});

export const photoRequest = z.object({
  /** JPEG, PNG or WebP as a data URL, already made smaller on the device. */
  image: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
    .max(3_000_000),
  mode: z.enum(["object", "text"]),
});
export const photoReply = z.object({
  summaryFa: z.string(),
  textEn: z.string().nullish(),
  words: z
    .array(z.object({ en: z.string().min(1), fa: z.string().min(1), example: z.string().nullish() }))
    .max(12),
});

/** Languages the learner speaks into the app. */
export type VoiceLang = "fa" | "en";
/** Recordings stop by themselves after this. It also keeps the request small. */
export const MAX_VOICE_SECONDS = 120;
export const transcribeRequest = z.object({
  /** A short recording as a data URL. The server turns it into text and keeps nothing. */
  audio: z.string().regex(/^data:audio\/(webm|mp4|m4a|x-m4a|aac|ogg|wav|mpeg);base64,[A-Za-z0-9+/=]+$/).max(3_000_000),
  lang: z.enum(["fa", "en"]),
});
export const transcribeReply = z.object({ text: z.string().max(10_000) });

export const AI_TASKS = {
  chat: { request: chatRequest, reply: chatReply, model: "chat" },
  coach: { request: coachRequest, reply: coachReply, model: "analysis" },
  translate: { request: translateRequest, reply: translateReply, model: "chat" },
  feedback: { request: feedbackRequest, reply: feedbackReply, model: "analysis" },
  photo: { request: photoRequest, reply: photoReply, model: "vision" },
  transcribe: { request: transcribeRequest, reply: transcribeReply, model: "voice" },
} as const;

export type AiTask = keyof typeof AI_TASKS;
export type AiRequest<T extends AiTask> = z.input<(typeof AI_TASKS)[T]["request"]>;
export type AiReply<T extends AiTask> = z.output<(typeof AI_TASKS)[T]["reply"]>;
export const isAiTask = (t: string): t is AiTask => t in AI_TASKS;

/** The services a request can go to, by the name the learner sees. */
export const AI_SERVICE = { openai: "OpenAI", gemini: "Google (Gemini)", anthropic: "Anthropic (Claude)" } as const;
export type AiService = keyof typeof AI_SERVICE;

/** What the learner agrees to before the first request to a service. With no `address`, the phone sends it by itself. */
export const aiConsent = (s: AiService, address?: string) => ({
  title: `به ${AI_SERVICE[s]} فرستاده شود؟`,
  text: `متن، عکس یا صدای هر درخواست، با چیزهایی که برای جواب لازم است (مثل سؤال تمرین یا پیام‌های قبلی همان گفت‌وگو)، ${address ? `از راه سرور تو (${address})` : "از همین گوشی و با کلید خودت، مستقیم"} به ${AI_SERVICE[s]} می‌رود. نگه داشتن یا نداشتنش آنجا با قانون‌های همان سرویس است.\n\nکارت‌ها و مرورهایت فرستاده نمی‌شوند. این اجازه را هر وقت خواستی از «تنظیمات و داده» پس بگیر.`,
});

/** Asks the server which service will get this kind of request. Sends nothing of the learner's. */
export async function aiServiceFor(task: AiTask, opts: { base?: string; accessKey?: string } = {}): Promise<AiService> {
  let res: Response;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20_000);
  try {
    res = await fetch(`${opts.base ?? ""}/api/ai/${task}`, {
      headers: opts.accessKey ? { authorization: `Bearer ${opts.accessKey}` } : {}, signal: stop.signal,
    });
  } catch {
    throw new Error("به سرور وصل نشدم. چیزی فرستاده نشد.");
  } finally {
    clearTimeout(timer);
  }
  const json = (await res.json().catch(() => null)) as { service?: string; error?: string } | null;
  if (res.ok && json?.service && Object.hasOwn(AI_SERVICE, json.service)) return json.service as AiService;
  throw new Error(json?.error ?? "سرور نگفت درخواست به کدام سرویس می‌رود، پس چیزی فرستاده نشد. نسخهٔ سرور را تازه کن.");
}

/** One client for web and mobile. `base` is "" on the web. The server refuses if it would use another `service`. */
export async function callAi<T extends AiTask>(
  task: T,
  body: AiRequest<T>,
  opts: { base?: string; accessKey?: string; service?: AiService } = {},
): Promise<AiReply<T>> {
  let res: Response;
  // Longer than the server's own limit. AbortSignal.timeout is missing on some phones.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 75_000);
  try {
    res = await fetch(`${opts.base ?? ""}/api/ai/${task}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(opts.accessKey ? { authorization: `Bearer ${opts.accessKey}` } : {}),
        ...(opts.service ? { "x-ai-service": opts.service } : {}),
      },
      body: JSON.stringify(body),
      signal: stop.signal,
    });
  } catch {
    throw new Error("به سرور وصل نشدم. متن تو همین‌جا مانده است.");
  } finally {
    clearTimeout(timer);
  }
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok || !json) throw new Error(json?.error ?? "سرویس جواب نداد. دوباره امتحان کن.");
  return json as AiReply<T>;
}
