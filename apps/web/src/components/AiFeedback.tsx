"use client";

import { fa, type AiReply } from "@lingos/core";
import { useState } from "react";
import { ai, messageOf } from "@/lib/ai";
import { useUnsaved } from "@/lib/unsaved";
import En from "./En";

/** Opens only after the first answer is saved. One point, on request. The learner still scores. */
export default function AiFeedback({ question, goal, answer, transfer, onUsed }: {
  question: string; goal: string; answer: string; transfer: boolean; onUsed: () => Promise<void>;
}) {
  const [r, setR] = useState<AiReply<"feedback"> | null>(null);
  const [state, setState] = useState<"" | "busy" | string>("");
  useUnsaved(!!r || state === "busy");

  if (!r)
    return (
      <div className="card">
        <h3>یک نکته از هوش مصنوعی</h3>
        <p className="muted small">با زدن دکمه، سؤال، هدف و همین پاسخ به سرویس هوش مصنوعی فرستاده می‌شود. اختیاری است.</p>
        <button className="btn ghost" disabled={state === "busy"} onClick={async () => {
          setState("busy");
          try {
            const out = await ai("feedback", { question, goal, answer, transfer });
            await onUsed();
            setR(out);
            setState("");
          } catch (e) {
            setState(messageOf(e));
          }
        }}>{state === "busy" ? "در حال خواندن پاسخ…" : "یک نکته بگو"}</button>
        {state && state !== "busy" && <p className="error" role="alert">{state}</p>}
      </div>
    );
  return (
    <div className="card" role="status">
      <h3>یک نکته از هوش مصنوعی</h3>
      <p><b>شنونده این را می‌فهمد:</b> {r.understood}</p>
      <p><b>این را عوض کن:</b> {r.change} {r.why}</p>
      <En block className="quote">{r.example}</En>
      {transfer && r.suggestedScore != null && (
        <p className="muted small section-sm">پیشنهاد مدل: {fa(r.suggestedScore)} از ۲. امتیاز را خودت می‌دهی، چون مدل هم اشتباه می‌کند.</p>
      )}
    </div>
  );
}
