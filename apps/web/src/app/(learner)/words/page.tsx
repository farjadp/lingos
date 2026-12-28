"use client";

import { FREQUENCY_FA, sameSpelling, searchWords, wordCard, type Published } from "@lingos/core";
import { useState } from "react";
import En from "@/components/En";
import SpeakButton from "@/components/SpeakButton";
import WordTabs from "@/components/WordTabs";
import { saveToDeck } from "@/lib/cards";
import { useContent } from "@/lib/content";
import { canSpeak, speak } from "@/lib/speech";

function Spelling({ word }: { word: string }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<"" | "right" | "wrong">("");
  return (
    <details className="section-sm" onToggle={(e) => e.currentTarget.open && speak(word)}>
      <summary>املایش را تمرین کن</summary>
      <form className="row section-sm" onSubmit={(e) => {
        e.preventDefault();
        setResult(sameSpelling(text, word) ? "right" : "wrong");
      }}>
        <button type="button" className="btn quiet" onClick={() => speak(word, "US", 0.75)}>دوباره بشنو</button>
        <input type="text" className="en grow" dir="ltr" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-label="آنچه شنیدی" value={text} onChange={(e) => { setText(e.target.value); setResult(""); }} />
        <button className="btn ghost" disabled={!text.trim()}>بررسی</button>
      </form>
      <p role="status" className="small">
        {result === "right" && "درست نوشتی."}
        {result === "wrong" && <>این‌طور نوشته می‌شود: <En><b>{word}</b></En></>}
      </p>
    </details>
  );
}

function Word({ w, open }: { w: Published<"word">; open: (q: string) => void }) {
  const [msg, setMsg] = useState("");
  return (
    <section className="card">
      <div className="row between">
        <h2><En>{w.headword}</En> {w.ipa && <En className="muted small">{w.ipa}</En>}</h2>
        <SpeakButton text={w.headword} />
      </div>
      <div className="row">
        <span className="tag"><En>{w.pos}</En></span>
        <span className="tag">{FREQUENCY_FA[w.frequency]}</span>
        {w.frequencyNote && <span className="muted small">{w.frequencyNote}</span>}
      </div>
      <p className="section-sm"><b>{w.fa.join("، ")}</b></p>
      <En block className="muted">{w.definition}</En>
      <div className="quote section-sm">
        <En block>{w.example}</En>
        <span className="muted small">{w.exampleFa}</span>
      </div>
      {w.synonyms.length > 0 && (
        <>
          <h3 className="section-sm">فرقش با کلمه‌های نزدیک</h3>
          <ul className="list">
            {w.synonyms.map((s) => (
              <li key={s.word}><button className="link" onClick={() => open(s.word)}><En>{s.word}</En></button> ({s.fa}): {s.difference}</li>
            ))}
          </ul>
        </>
      )}
      {w.related.length > 0 && (
        <p className="muted section-sm">مرتبط: {w.related.map((r, i) => <span key={r.word}>{i > 0 && "، "}<En>{r.word}</En> ({r.fa})</span>)}</p>
      )}
      <div className="row section-sm">
        <button className="btn ghost" onClick={async () => setMsg(await saveToDeck("واژه‌ها", { ...wordCard(w), source: "word", sourceId: w.id }).catch(() => "ذخیره نشد. دوباره امتحان کن."))}>
          افزودن به مرور
        </button>
        <span role="status" className="small">{msg}</span>
      </div>
      {canSpeak() && <Spelling word={w.headword} />}
    </section>
  );
}

export default function Words() {
  const { word } = useContent();
  const [q, setQ] = useState("");
  const found = q.trim() ? searchWords(word, q) : word;
  return (
    <>
      <WordTabs />
      <h1>واژه‌نامه</h1>
      <div className="field">
        <label className="label" htmlFor="q">فارسی یا انگلیسی</label>
        <input id="q" type="text" dir="auto" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="مثلاً: عملی یا viable" />
      </div>
      {q.trim() && found.length === 0 && (
        <div className="card">
          <p>این کلمه هنوز در واژه‌نامه نیست.</p>
          <a className="btn ghost" href={`/translate?text=${encodeURIComponent(q.trim())}`}>در ترجمه ببین</a>
        </div>
      )}
      {q.trim() ? (
        found.slice(0, 10).map((w) => <Word key={w.id} w={w} open={setQ} />)
      ) : (
        <ul className="card list">
          {found.map((w) => (
            <li key={w.id} className="row between">
              <button className="link" onClick={() => setQ(w.headword)}><En>{w.headword}</En></button>
              <span className="muted">{w.fa.join("، ")}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
