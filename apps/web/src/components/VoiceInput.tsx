"use client";

import type { VoiceLang } from "@lingos/core";
import { LoaderCircle, Mic, Square } from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { canVoice, useVoice } from "@/lib/voice";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  /** A tall box in place of one line. */
  area?: boolean;
  /** Languages the learner may speak here. Without it, an English field listens to English. */
  voice?: VoiceLang[];
};

/** A text field that can also be spoken into. The learner sees and corrects the text; nothing is sent by itself. */
export default function VoiceInput({ area, voice, value, onChange, type = "text", ...p }: Props) {
  const v = useVoice(value, (t) => onChange({ target: { value: p.maxLength ? t.slice(0, p.maxLength) : t } }));
  const langs = voice ?? [p.lang === "en" ? "en" : "fa"];
  const locked = p.readOnly || v.state !== "";
  const show = canVoice() && !p.disabled;
  return (
    <div className={`voicebox ${show && langs.length > 1 ? "both" : ""}`}>
      {area
        ? <textarea {...(p as object)} value={value} readOnly={locked} onChange={onChange} />
        : <input {...p} type={type} value={value} readOnly={locked} onChange={onChange} />}
      {show && (
        <span className="mics">
          {langs.map((l) => {
            const mine = v.lang === l && v.state !== "";
            return (
              <button key={l} type="button" className={`mic ${mine && v.state === "on" ? "recording" : ""}`} aria-pressed={mine && v.state === "on"}
                disabled={v.state === "busy" || (v.state === "on" && !mine)}
                aria-label={mine && v.state === "on" ? "پایان ضبط" : l === "fa" ? "با صدا بگو، فارسی" : "با صدا بگو، انگلیسی"} onClick={() => v.start(l)}>
                {mine && v.state === "busy" ? <LoaderCircle size={20} className="spin" aria-hidden /> : mine ? <Square size={16} fill="currentColor" aria-hidden /> : <Mic size={20} aria-hidden />}
                {langs.length > 1 && <small>{l === "fa" ? "فا" : "EN"}</small>}
              </button>
            );
          })}
        </span>
      )}
      {v.state !== "" && (
        <p className="small muted" role="status">
          {v.state === "busy" ? "در حال نوشتن حرف تو…" : v.live ? "می‌شنوم. سرویس خود مرورگر صدا را متن می‌کند." : "ضبط می‌شود. بعد از پایان، سرور خودت آن را متن می‌کند."}
        </p>
      )}
      {v.error && <p className="error" role="alert">{v.error}</p>}
    </div>
  );
}
