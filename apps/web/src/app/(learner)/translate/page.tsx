"use client";

import { AUDIENCES, findIntent, type AiReply, type IntentContent } from "@lingos/core";
import { useSearchParams } from "@/lib/nav";
import { Suspense, useState } from "react";
import En from "@/components/En";
import SpeakButton from "@/components/SpeakButton";
import WordTabs from "@/components/WordTabs";
import { ai, messageOf } from "@/lib/ai";
import { saveToDeck } from "@/lib/cards";
import { useContent } from "@/lib/content";
import { useUnsaved } from "@/lib/unsaved";
import VoiceInput from "@/components/VoiceInput";

type Variant = Pick<IntentContent["variants"][number], "audience" | "en" | "fa" | "why"> & { tone?: string; note?: string };

function VariantRow({ v }: { v: Variant }) {
  const [msg, setMsg] = useState("");
  return (
    <li>
      <div className="row between">
        <span className="row"><b>{v.audience}</b>{v.tone && <span className="tag">{v.tone}</span>}</span>
        <span className="row">
          <SpeakButton text={v.en} />
          <button className="btn quiet" onClick={async () => setMsg(await saveToDeck("جمله‌ها", {
            front: `${v.fa} (به ${v.audience})`, back: v.en, fa: v.why, source: "word",
          }).catch(() => "ذخیره نشد. دوباره امتحان کن."))}>افزودن به مرور</button>
        </span>
      </div>
      <En block><b>{v.en}</b></En>
      <div>{v.fa}</div>
      <div className="muted small">{v.why} {v.note}</div>
      <span role="status" className="small">{msg}</span>
    </li>
  );
}

function Translate() {
  const { intent } = useContent();
  const [text, setText] = useState(useSearchParams().get("text") ?? "");
  const [audience, setAudience] = useState("");
  const [r, setR] = useState<{ for: string; out: AiReply<"translate"> } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const local = findIntent(intent, text);
  useUnsaved(busy || !!r);

  async function send() {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      setR({ for: text.trim(), out: await ai("translate", { text, audience: audience || undefined }) });
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }
  const en = r && (r.out.direction === "fa-en" ? r.out.translation : r.for);
  const faText = r && (r.out.direction === "fa-en" ? r.for : r.out.translation);

  return (
    <>
      <WordTabs />
      <h1>چطور بگویم؟</h1>
      <p className="lead">یک منظور، برای هر آدم یک جمله. فارسی یا انگلیسی بنویس.</p>
      <form className="card" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div className="field">
          <label className="label" htmlFor="text">متن</label>
          <VoiceInput area voice={["fa", "en"]} id="text" dir="auto" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="می‌خواهم پاستا بخورم" />
        </div>
        <div className="field">
          <label className="label" htmlFor="aud">به کی می‌گویی؟ (اختیاری)</label>
          <VoiceInput id="aud" list="audiences" maxLength={100} value={audience} onChange={(e) => setAudience(e.target.value)} />
          <datalist id="audiences">{AUDIENCES.map((a) => <option key={a} value={a} />)}</datalist>
        </div>
        <button className="btn" disabled={busy || !text.trim()}>{busy ? "در حال ترجمه…" : "ترجمه با هوش مصنوعی"}</button>
        <p className="muted small section-sm">متن فقط با زدن این دکمه فرستاده می‌شود. نام مشتری و اطلاعات محرمانه ننویس.</p>
        {error && <p className="error" role="alert">{error}</p>}
      </form>

      {local && (
        <section className="card">
          <h2>{local.title}</h2>
          <p className="muted small">از محتوای آماده. چیزی فرستاده نشد.</p>
          <ul className="list">{local.variants.map((v) => <VariantRow key={v.audience} v={v} />)}</ul>
        </section>
      )}

      {r && en && faText && (
        <section className="card" role="status">
          <span className="label" dir="auto">{r.for}</span>
          {r.out.direction === "fa-en"
            ? <En block className="question">{r.out.translation}</En>
            : <p className="question">{r.out.translation}</p>}
          {r.out.note && <p className="muted">{r.out.note}</p>}
          <div className="row">
            <SpeakButton text={en} />
            <button className="btn ghost" onClick={async () => setMsg(await saveToDeck("جمله‌ها", {
              front: faText, back: en, fa: r.out.note ?? undefined, source: "word",
            }).catch(() => "ذخیره نشد. دوباره امتحان کن."))}>افزودن به مرور</button>
            <span className="small">{msg}</span>
          </div>
          {r.out.alternatives.length > 0 && (
            <>
              <h3 className="section-sm">برای آدم‌های دیگر</h3>
              <ul className="list">{r.out.alternatives.map((v, i) => <VariantRow key={i} v={v} />)}</ul>
            </>
          )}
        </section>
      )}

      {!local && !r && intent.length > 0 && (
        <section className="card">
          <h2>نمونه‌های آماده</h2>
          <div className="row">
            {intent.map((i) => <button key={i.id} className="btn ghost" onClick={() => setText(i.title)}>{i.title}</button>)}
          </div>
        </section>
      )}
    </>
  );
}

export default function Page() {
  return <Suspense><Translate /></Suspense>;
}
