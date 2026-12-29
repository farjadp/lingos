"use client";

import type { AiReply } from "@lingos/core";
import { useState } from "react";
import En from "@/components/En";
import SpeakButton from "@/components/SpeakButton";
import WordTabs from "@/components/WordTabs";
import { ai, messageOf } from "@/lib/ai";
import { saveToDeck } from "@/lib/cards";
import { shrink } from "@/lib/image";
import { useUnsaved } from "@/lib/unsaved";

export default function Photo() {
  const [image, setImage] = useState("");
  const [mode, setMode] = useState<"object" | "text">("object");
  const [r, setR] = useState<AiReply<"photo"> | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useUnsaved(!!image || !!r);

  function reset() {
    setImage("");
    setR(null);
    setPicked(new Set());
    setError("");
  }

  async function save() {
    if (!r) return;
    const words = r.words.filter((_, i) => picked.has(i));
    try {
      for (const w of words)
        await saveToDeck("از عکس‌ها", { front: w.fa, back: w.en, example: w.example ?? undefined, source: "photo" });
      reset();
      setMsg("کلمه‌های انتخابی به دستهٔ «از عکس‌ها» رفت.");
    } catch {
      setError("ذخیره نشد. دوباره امتحان کن.");
    }
  }

  return (
    <>
      <WordTabs />
      <h1>اسم این چیست؟</h1>
      <p className="lead">از یک وسیله، منو یا تابلو عکس بگیر و کلمه‌هایش را یاد بگیر.</p>
      {msg && <p className="notice" role="status">{msg}</p>}
      <div className="card">
        {!image ? (
          <>
            <label className="btn" htmlFor="photo">انتخاب یا گرفتن عکس</label>
            <input id="photo" className="sr" type="file" accept="image/*" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              setMsg("");
              if (!f) return;
              try {
                setImage(await shrink(f));
                setError("");
              } catch {
                setError("این فایل خوانده نشد. یک عکس JPEG یا PNG انتخاب کن.");
              }
            }} />
            <p className="muted small section-sm">عکس ذخیره نمی‌شود و تا دکمهٔ ارسال را نزنی، از دستگاهت بیرون نمی‌رود.</p>
          </>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="عکس انتخابی تو" className="photo" />
            {!r && (
              <>
                <div className="row section-sm" role="radiogroup" aria-label="دنبال چه هستی؟">
                  <label className="row"><input type="radio" name="mode" checked={mode === "object"} onChange={() => setMode("object")} /> اسم وسیله‌ها</label>
                  <label className="row"><input type="radio" name="mode" checked={mode === "text"} onChange={() => setMode("text")} /> متن داخل عکس</label>
                </div>
                <p className="muted small">با ارسال، عکس به سرویس هوش مصنوعی می‌رود. عکس آدم‌ها، مدارک و اسناد کاری نفرست.</p>
                <div className="row">
                  <button className="btn" disabled={busy} onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      setR(await ai("photo", { image, mode }));
                    } catch (e) {
                      setError(messageOf(e));
                    }
                    setBusy(false);
                  }}>{busy ? "در حال خواندن عکس…" : "ارسال عکس"}</button>
                  <button className="btn quiet" disabled={busy} onClick={reset}>عکس دیگر</button>
                </div>
              </>
            )}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      {r && (
        <div className="card" role="status">
          <p>{r.summaryFa}</p>
          {r.textEn && <En block className="quote">{r.textEn}</En>}
          {r.words.length === 0 ? <p className="muted">کلمهٔ روشنی پیدا نشد.</p> : (
            <ul className="list section-sm">
              {r.words.map((w, i) => (
                <li key={i}>
                  <div className="row between">
                    <label className="row">
                      <input type="checkbox" checked={picked.has(i)} onChange={() => setPicked((s) => {
                        const n = new Set(s);
                        if (!n.delete(i)) n.add(i);
                        return n;
                      })} />
                      <En><b>{w.en}</b></En> {w.fa}
                    </label>
                    <SpeakButton text={w.en} />
                  </div>
                  {w.example && <En block className="muted small">{w.example}</En>}
                </li>
              ))}
            </ul>
          )}
          <div className="row section-sm">
            {r.words.length > 0 && <button className="btn" disabled={picked.size === 0} onClick={save}>افزودن انتخاب‌ها به مرور</button>}
            <button className="btn ghost" onClick={reset}>فعلاً نه</button>
          </div>
        </div>
      )}
    </>
  );
}
