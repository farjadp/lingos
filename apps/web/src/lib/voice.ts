import { MAX_VOICE_SECONDS, type PartnerContent, type VoiceLang } from "@lingos/core";
import { useEffect, useRef, useState } from "react";
import { ai, messageOf } from "./ai";
import { canListen, listen } from "./speech";

/**
 * Speaking in place of typing. The browser's own service comes first: it is live and needs no key.
 * Where that is missing or refused, a short recording goes to this server and comes back as text.
 */

const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
/** Some browsers have the feature but no service behind it. Then recording is used until the page is closed. */
let liveRefused = false;
const live = () => canListen() && !liveRefused;
/** Browsers open the microphone only on https or on this same computer, not on a home address like http://192.168.x.x. */
export const canVoice = () => typeof window !== "undefined" && window.isSecureContext && (canListen() || canRecord());

/** Only one microphone at a time. */
let stopOther: (() => void) | null = null;

const dataUrl = (b: Blob) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).replace(/^data:([^;,]+)[^,]*,/, "data:$1;base64,"));
  r.onerror = fail;
  r.readAsDataURL(b);
});

/** Calls `end` once with the recording, or null if it was dropped. */
async function capture(end: (b: Blob | null) => void): Promise<(drop?: boolean) => void> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ["audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  const r = new MediaRecorder(mic, { mimeType: type, audioBitsPerSecond: 32_000 });
  const parts: Blob[] = [];
  let dropped = false;
  r.ondataavailable = (e) => parts.push(e.data);
  const timer = setTimeout(() => r.state !== "inactive" && r.stop(), MAX_VOICE_SECONDS * 1000);
  r.onstop = () => {
    clearTimeout(timer);
    mic.getTracks().forEach((t) => t.stop());
    end(dropped ? null : new Blob(parts, { type: r.mimeType }));
  };
  r.start();
  return (drop) => {
    dropped = !!drop;
    if (r.state !== "inactive") r.stop();
  };
}

export function useVoice(value: string, onText: (t: string) => void, accent: PartnerContent["accent"] = "US") {
  const [state, setState] = useState<"" | "on" | "busy">("");
  const [lang, setLang] = useState<VoiceLang>("fa");
  const [error, setError] = useState("");
  const stop = useRef<((drop?: boolean) => void) | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stop.current?.(true);
    };
  }, []);

  async function start(l: VoiceLang) {
    if (state === "on") return stop.current?.();
    if (state === "busy") return;
    stopOther?.();
    setError("");
    setLang(l);
    setState("on");
    const before = value.trim() ? `${value.trim()} ` : "";
    const over = () => {
      stop.current = null;
      if (!gone.current) setState("");
    };
    if (live()) {
      const s = listen(l === "fa" ? "fa-IR" : accent, {
        text: (t) => !gone.current && onText(before + t),
        error: (m, code) => {
          if ((code === "network" || code === "service-not-allowed") && canRecord()) {
            liveRefused = true;
            setError("سرویس صدای این مرورگر کار نکرد. دوباره بزن تا سرور خودت آن را متن کند.");
          } else setError(m);
        },
        end: over,
      });
      stop.current = stopOther = s;
      return;
    }
    try {
      const s = await capture(async (b) => {
        if (!b || gone.current) return over();
        setState("busy");
        try {
          const { text } = await ai("transcribe", { audio: await dataUrl(b), lang: l });
          if (gone.current) return;
          if (text.trim()) onText(before + text.trim());
          else setError("صدایی شنیده نشد. دوباره امتحان کن.");
        } catch (e) {
          setError(messageOf(e));
        }
        over();
      });
      stop.current = stopOther = s;
      if (gone.current) s(true);
    } catch {
      setError("میکروفن باز نشد. اجازهٔ آن را در مرورگر بده یا بنویس.");
      over();
    }
  }
  return { state, lang, error, start, live: live() };
}
