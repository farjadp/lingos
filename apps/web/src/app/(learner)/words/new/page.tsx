"use client";

import { allWords, fa, newWords, wordCard, wordStates, type Published } from "@lingos/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import En from "@/components/En";
import NextStep from "@/components/NextStep";
import SpeakButton from "@/components/SpeakButton";
import { saveToDeck } from "@/lib/cards";
import { db } from "@/lib/db";
import { exitTime } from "@/lib/motion";
import { getKnown, getPerDay, metNewWords, setKnown } from "@/lib/plan";

/** New words, one at a time. The app picks them, the learner only decides. */
function NewWords() {
  const params = useSearchParams();
  const topic = params.get("topic") ?? "";
  const more = params.get("more") === "1";
  // The list is fixed at the start, so a saved word does not move the others.
  const [words, setWords] = useState<Published<"word">[] | null>(null);
  const [at, setAt] = useState(0);
  const [learned, setLearned] = useState(0);
  const [fail, setFail] = useState("");
  const [leaving, setLeaving] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    (async () => {
      const all = allWords((await db.cache.get("content"))?.value.word ?? [], (await db.meta.get("myWords"))?.value);
      const cards = await db.cards.toArray();
      const perDay = await getPerDay();
      const known = await getKnown();
      const pick = (extra: number) => newWords(all, wordStates(all, cards, known), cards, { perDay, topic, extra });
      const today = pick(0);
      setWords(more ? pick(Math.max(0, today.added - perDay) + perDay).words.slice(0, perDay) : today.words);
    })();
  }, [topic, more]);

  if (!words) return null;
  const w = words[at];

  async function choose(what: "learn" | "known" | "later") {
    if (busy.current || !w) return;
    busy.current = true;
    setFail("");
    try {
      setLeaving(`${w.id} ${what === "later" ? "again" : "good"}`);
      await exitTime();
      if (what === "learn") {
        await saveToDeck("واژه‌ها", { ...wordCard(w), source: "word", sourceId: w.id });
        setLearned((n) => n + 1);
      }
      if (what === "known") await setKnown(w.id, true);
      if (at === words!.length - 1) await metNewWords();
      setAt((n) => n + 1);
      window.scrollTo(0, 0);
    } catch {
      setFail("ذخیره نشد. دوباره امتحان کن.");
    } finally {
      setLeaving("");
      // A quick second tap must not decide for the next word.
      setTimeout(() => (busy.current = false), 300);
    }
  }

  if (!w)
    return (
      <div className="card">
        <h1>{words.length ? "واژه‌های این نوبت تمام شد" : "الان واژهٔ تازه‌ای نیست"}</h1>
        <p className="muted">
          {learned > 0 ? `${fa(learned)} واژه به مرور رفت. اولین مرورشان همین امروز است.` : words.length ? "چیزی به مرور اضافه نشد." : "سهم امروز تمام شده یا همه را دیده‌ای."}
        </p>
        <div className="row">
          {learned > 0 ? <Link className="btn" href="/review">مرورشان کن</Link> : <NextStep after="words" />}
          <Link className="btn ghost" href="/words">واژه‌نامه</Link>
        </div>
      </div>
    );

  return (
    <>
      <div className="row between small muted">
        <span>واژهٔ {fa(at + 1)} از {fa(words.length)}{topic && ` · ${topic}`}</span>
        <Link href="/words">توقف</Link>
      </div>
      <div className="progress" aria-hidden><i style={{ width: `${(at / words.length) * 100}%` }} /></div>
      <div className={`pile ${at < words.length - 1 ? "more" : ""}`}>
      <section className={`card meet enter ${leaving.startsWith(`${w.id} `) ? `leave-${leaving.split(" ").at(-1)}` : ""}`} key={w.id}>
        <h1><En>{w.headword}</En></h1>
        <div className="row middle">{w.ipa && <En className="muted">{w.ipa}</En>}<SpeakButton text={w.headword} /></div>
        <p className="big">{w.fa.join("، ")}</p>
        {w.example && <div className="quote"><En block>{w.example}</En><div className="muted small">{w.exampleFa}</div></div>}
        {w.synonyms[0] && <p className="muted small section-sm"><En>{w.synonyms[0].word}</En>: {w.synonyms[0].difference}</p>}
      </section>
      </div>
      <div className="dock">
        {fail && <p className="notice" role="alert">{fail}</p>}
        <button className="btn wide" onClick={() => choose("learn")}>یاد می‌گیرم</button>
        <div className="row even">
          <button className="btn ghost" onClick={() => choose("known")}>بلدم</button>
          <button className="btn ghost" onClick={() => choose("later")}>بعداً</button>
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense><NewWords /></Suspense>;
}
