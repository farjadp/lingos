"use client";

import {
  fa, FREQUENCY_FA, isMine, newWords, normalize, ROWS, sameSpelling, searchWords, WORD_STATE_FA, WORD_STATES, wordCard, wordStates, wordTopics,
  type Published, type WordState,
} from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { Link } from "@/lib/nav";
import { useDeferredValue, useMemo, useState } from "react";
import En from "@/components/En";
import { Chips, Fold, More, Search, useKept } from "@/components/List";
import SpeakButton from "@/components/SpeakButton";
import WordTabs from "@/components/WordTabs";
import { ask } from "@/lib/ask";
import { saveToDeck } from "@/lib/cards";
import { useContent } from "@/lib/content";
import { db } from "@/lib/db";
import { getKnown, getPerDay, setKnown } from "@/lib/plan";
import { canSpeak, speak } from "@/lib/speech";
import { removeMyWord } from "@/lib/words";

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

function Detail({ w, state, open }: { w: Published<"word">; state: WordState; open: (q: string) => void }) {
  const [msg, setMsg] = useState("");
  return (
    <>
      <div className="row between">
        <h2><En>{w.headword}</En> {w.ipa && <En className="muted small">{w.ipa}</En>}</h2>
        <SpeakButton text={w.headword} />
      </div>
      <div className="row">
        {!isMine(w) && <><span className="tag"><En>{w.pos}</En></span><span className="tag">{FREQUENCY_FA[w.frequency]}</span></>}
        {w.topic && <span className="tag">{w.topic}</span>}
        {w.frequencyNote && <span className="muted small">{w.frequencyNote}</span>}
      </div>
      <p className="section-sm"><b>{w.fa.join("، ")}</b></p>
      {w.definition && <En block className="muted">{w.definition}</En>}
      {w.example && <div className="quote section-sm"><En block>{w.example}</En><div className="muted small">{w.exampleFa}</div></div>}
      {w.synonyms.length > 0 && (
        <>
          <h3 className="section-sm">فرقش با کلمه‌های نزدیک</h3>
          <ul>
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
        {(state !== "learning" || msg) && <button className="btn ghost" onClick={async () => setMsg(await saveToDeck("واژه‌ها", { ...wordCard(w), source: "word", sourceId: w.id }).catch(() => "ذخیره نشد. دوباره امتحان کن."))}>
          افزودن به مرور
        </button>}
        {state === "learning" && !msg && <span className="muted small">در مرور تو هست.</span>}
        {state === "new" && <button className="btn quiet" onClick={() => setKnown(w.id, true)}>این را بلدم</button>}
        {state === "known" && <button className="btn quiet" onClick={() => setKnown(w.id, false)}>هنوز بلد نیستم</button>}
        <span role="status" className="small">{msg}</span>
      </div>
      {isMine(w) && (
        <div className="row">
          <Link className="btn quiet" href={`/words/add?id=${w.id}`}>ویرایش</Link>
          <button className="btn quiet danger" onClick={async () => {
            if (await ask({ title: `«${w.headword}» حذف شود؟`, text: "کارت و سابقهٔ مرورش هم حذف می‌شود.", yes: "حذف کن", danger: true }))
              removeMyWord(w.id).catch(() => setMsg("حذف نشد. دوباره امتحان کن."));
          }}>حذف</button>
        </div>
      )}
      {canSpeak() && <Spelling word={w.headword} />}
    </>
  );
}

export default function Words() {
  const { word } = useContent();
  const mine = useLiveQuery(async () => ({
    cards: await db.cards.filter((c) => c.source === "word").toArray(), known: await getKnown(), perDay: await getPerDay(),
  }), []);
  const [f, setF] = useKept("words", { q: "", state: "all" as "all" | WordState, topic: "", rows: ROWS });
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDeferredValue(f.q);
  const topics = useMemo(() => wordTopics(word), [word]);
  const topic = topics.includes(f.topic) ? f.topic : "";
  const states = useMemo(() => wordStates(word, mine?.cards ?? [], mine?.known ?? []), [word, mine]);

  // Search looks everywhere. The filters are for looking around without a word in mind.
  const inTopic = useMemo(() => word.filter((w) => !topic || w.topic === topic), [word, topic]);
  const list = useMemo(
    () => q.trim() ? searchWords(word, q) : inTopic.filter((w) => f.state === "all" || states.get(w.id) === f.state)
      .sort((a, b) => a.headword.localeCompare(b.headword, "en")),
    [word, inTopic, q, f.state, states],
  );
  if (!mine) return null;

  const fresh = newWords(word, states, mine.cards, { perDay: mine.perDay, topic });
  const count = (s: WordState) => inTopic.filter((w) => states.get(w.id) === s).length;
  const exact = q.trim() && list[0] && [list[0].headword, ...list[0].fa].some((k) => normalize(k) === normalize(q)) ? list[0].id : null;
  const opened = openId ?? exact;
  const find = (text: string) => { setOpenId(null); setF({ q: text, rows: ROWS }); };
  const path = `/words/new${topic ? `?topic=${encodeURIComponent(topic)}` : ""}`;

  return (
    <>
      <WordTabs />
      <div className="row between">
        <h1>واژه‌ها</h1>
        <Link className="btn ghost" href="/words/add"><Plus size={18} aria-hidden />واژهٔ تازه</Link>
      </div>
      <Search id="q" label="جست‌وجوی واژه" value={f.q} onChange={find} />

      {!q.trim() && fresh.left > 0 && (
        <section className="card row between">
          <div className="grow">
            <b>{fresh.words.length ? `${fa(fresh.words.length)} واژهٔ تازه برای امروز` : "سهم امروز تمام شد"}</b>
            <div className="muted small">{fa(fresh.left)} واژه{topic && ` از «${topic}»`} هنوز تازه است.</div>
          </div>
          {fresh.words.length
            ? <Link className="btn" href={path}>یاد بگیر</Link>
            : <Link className="btn ghost" href={`${path}${topic ? "&" : "?"}more=1`}>{fa(Math.min(mine.perDay, fresh.left))} تای دیگر</Link>}
        </section>
      )}

      {!q.trim() && (
        <div className="filters">
          <Chips label="وضعیت" value={f.state} onChange={(state) => { setOpenId(null); setF({ state, rows: ROWS }); }}
            options={[{ v: "all" as const, t: "همه", n: inTopic.length }, ...WORD_STATES.map((s) => ({ v: s, t: WORD_STATE_FA[s], n: count(s) }))]} />
          {topics.length > 0 && (
            <select aria-label="موضوع" value={topic} onChange={(e) => { setOpenId(null); setF({ topic: e.target.value, rows: ROWS }); }}>
              <option value="">همهٔ موضوع‌ها</option>
              {topics.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
        </div>
      )}

      {q.trim() && list.length === 0 && (
        <div className="card">
          <p>این کلمه هنوز در واژه‌نامه نیست.</p>
          <Link className="btn" href={`/words/add?text=${encodeURIComponent(q.trim())}`}>خودت اضافه‌اش کن</Link>{" "}
          <Link className="btn ghost" href={`/translate?text=${encodeURIComponent(q.trim())}`}>در ترجمه ببین</Link>
        </div>
      )}
      {q.trim() && list.length > 0 && <p className="muted small" role="status">{fa(list.length)} نتیجه</p>}
      {list.length > 0 && (
        <ul className="card folds">
          {list.slice(0, f.rows).map((w) => {
            const s = states.get(w.id) ?? "new";
            return (
              <Fold key={w.id} open={opened === w.id} onToggle={() => setOpenId(opened === w.id ? "" : w.id)} head={
                <>
                  <span className="line"><En><b>{w.headword}</b></En> <span className="muted">{w.fa.join("، ")}</span></span>
                  {s !== "new" && <span className={`tag ${s === "known" ? "ok" : ""}`}>{WORD_STATE_FA[s]}</span>}
                </>
              }>
                <Detail w={w} state={s} open={find} />
              </Fold>
            );
          })}
        </ul>
      )}
      <More shown={Math.min(f.rows, list.length)} total={list.length} onMore={() => setF({ rows: f.rows + ROWS })} />
    </>
  );
}
