interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognitionClass() {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** True only when the browser itself can turn speech into text. This site has no server to do it. */
export const canListen = () => recognitionClass() !== undefined;

const REFUSED = "میکروفن باز نشد. بنویس یا اجازهٔ میکروفن را در مرورگر روشن کن.";
const ERRORS: Record<string, string> = {
  "not-allowed": REFUSED,
  "service-not-allowed": REFUSED,
  "audio-capture": "میکروفنی پیدا نشد. می‌توانی بنویسی.",
  "no-speech": "صدایی شنیده نشد. دوباره امتحان کن.",
};

/** Live English transcript from the browser. `stop` keeps the last words; `cancel` drops anything still on its way. */
export function listen(on: { text: (t: string) => void; error: (m: string) => void; end: () => void }) {
  const C = recognitionClass()!;
  const r = new C();
  r.lang = "en-US";
  r.continuous = true;
  r.interimResults = true;
  r.onresult = (e) => on.text(Array.from(e.results, (x) => x[0].transcript.trim()).join(" "));
  r.onerror = (e) => e.error !== "aborted" && on.error(ERRORS[e.error] ?? "تبدیل صدا قطع شد. متن قبلی مانده است.");
  r.onend = on.end;
  try {
    r.start();
  } catch {
    on.error(REFUSED);
    on.end();
  }
  return {
    stop: () => r.stop(),
    cancel: () => {
      r.onresult = r.onerror = r.onend = null;
      r.abort();
    },
  };
}
