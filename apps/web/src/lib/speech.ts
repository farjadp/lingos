import type { PartnerContent } from "@lingos/core";

type Accent = PartnerContent["accent"];
const LANG: Record<Accent, string> = { US: "en-US", UK: "en-GB", AU: "en-AU" };

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Reads English aloud with a voice from the device. Nothing is sent by LingOS. */
export function speak(text: string, accent: Accent = "US", rate = 0.95) {
  if (!canSpeak()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANG[accent];
  u.rate = rate;
  const v = speechSynthesis.getVoices().find((x) => x.lang.replace("_", "-") === u.lang);
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function recognitionClass() {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
export const canListen = () => recognitionClass() !== null;

const LISTEN_ERRORS: Record<string, string> = {
  "not-allowed": "اجازهٔ میکروفن داده نشد. از تنظیمات مرورگر فعالش کن یا بنویس.",
  "service-not-allowed": "این مرورگر اجازهٔ تبدیل صدا نمی‌دهد. می‌توانی بنویسی.",
  "audio-capture": "میکروفنی پیدا نشد.",
  network: "تبدیل صدا به اینترنت نیاز دارد و وصل نشد.",
  "no-speech": "صدایی شنیده نشد. دوباره امتحان کن.",
};

/** Live transcript. The browser's own service does the work. Returns a stop function. */
export function listen(lang: Accent | "fa-IR", on: {
  text: (t: string) => void; error: (m: string, code?: string) => void; end: () => void;
}): () => void {
  const C = recognitionClass();
  if (!C) {
    on.error("این مرورگر تبدیل صدا به متن ندارد. می‌توانی بنویسی.");
    on.end();
    return () => {};
  }
  const r = new C();
  r.lang = lang === "fa-IR" ? lang : LANG[lang];
  r.continuous = true;
  r.interimResults = true;
  r.onresult = (e) => on.text(Array.from(e.results, (x) => x[0].transcript.trim()).join(" "));
  r.onerror = (e) => e.error !== "aborted" && on.error(LISTEN_ERRORS[e.error] ?? "تبدیل صدا قطع شد. متن قبلی مانده است.", e.error);
  r.onend = on.end;
  try {
    r.start();
  } catch {
    on.error("میکروفن شروع نشد. دوباره امتحان کن.");
    on.end();
  }
  return () => r.stop();
}
