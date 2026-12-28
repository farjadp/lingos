"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CONTEXTS, type Situation } from "@lingos/core";
import { Chips } from "@/components/List";
import Link from "next/link";
import { db, nowIso, uid } from "@/lib/db";
import VoiceInput from "@/components/VoiceInput";

function Capture({ draft }: { draft?: Situation }) {
  const router = useRouter();
  const [text, setText] = useState(draft?.text ?? "");
  const [context, setContext] = useState(draft?.context ?? CONTEXTS[0]);
  const [goal, setGoal] = useState(draft?.goal ?? "");
  const [question, setQuestion] = useState("");
  const [sample, setSample] = useState("");
  const [transferQ, setTransferQ] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [kept, setKept] = useState(false);

  const canSave = text.trim() && goal.trim() && question.trim() && !saving;

  const situation = (id: string): Situation => ({
    id, text: text.trim(), context, goal: goal.trim(), sourceType: "manual", createdAt: draft?.createdAt ?? nowIso(),
  });

  /** Between two meetings one sentence is enough. The rest can wait. */
  async function keep() {
    if (!text.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      await db.situations.put(situation(draft?.id ?? uid()));
      setKept(true);
    } catch {
      setError("ذخیره نشد. متن تو همین‌جا مانده است. دوباره امتحان کن.");
    }
    setSaving(false);
  }

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError("");
    const sid = draft?.id ?? uid();
    const eid = uid();
    const t = nowIso();
    try {
      await db.transaction("rw", db.situations, db.exercises, async () => {
        await db.situations.put(situation(sid));
        await db.exercises.add({
          id: eid,
          situationId: sid,
          kind: "base",
          question: question.trim(),
          goal: goal.trim(),
          sample: sample.trim() || undefined,
          version: 1,
          createdAt: t,
        });
        if (transferQ.trim())
          await db.exercises.add({
            id: uid(),
            situationId: sid,
            kind: "transfer",
            question: transferQ.trim(),
            goal: goal.trim(),
            version: 1,
            createdAt: t,
          });
      });
      router.push(`/practice/run?id=${eid}`);
    } catch {
      // The text stays in the form so nothing is lost.
      setError("ذخیره نشد. متن تو همین‌جا مانده است. دوباره امتحان کن.");
      setSaving(false);
    }
  }

  if (kept)
    return (
      <div className="card">
        <h1>نگه داشتم</h1>
        <p className="muted">هر وقت فرصت داشتی، از «تمرین» کاملش کن تا به تمرین تبدیل شود.</p>
        <div className="row">
          <Link className="btn" href="/">بازگشت به امروز</Link>
          <button className="btn ghost" onClick={() => { setKept(false); setText(""); setGoal(""); router.replace("/capture"); }}>یکی دیگر</button>
        </div>
      </div>
    );

  return (
    <>
      <h1>{draft ? "کامل کردن موقعیت" : "ثبت یک موقعیت"}</h1>
      <p className="lead">
        یک جمله کافی است. بقیه را می‌توانی همین حالا یا بعداً کامل کنی.
      </p>

      <div className="notice small">
        نام مشتری، شرکت و اطلاعات محرمانه را ننویس. این متن فقط در همین مرورگر
        ذخیره می‌شود.
      </div>

      <div className="card">
        <div className="field">
          <label className="label" htmlFor="text">چه چیزی را نتوانستی بگویی؟</label>
          <VoiceInput area
            id="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="مثلاً: می‌خواستم محترمانه یک هفته مهلت بخواهم."
          />
        </div>
        <div className="field">
          <span className="label">کجا بود؟</span>
          <Chips label="کجا بود؟" value={context} options={CONTEXTS.map((c) => ({ v: c, t: c }))} onChange={setContext} />
        </div>
        <div className="row">
          <button className="btn ghost" onClick={keep} disabled={!text.trim() || saving}>فعلاً همین را نگه دار</button>
        </div>
        <hr />
        <h2>حالا تمرینش کن</h2>
        <div className="field">
          <label className="label" htmlFor="goal">هدفت چه بود؟</label>
          <VoiceInput
            id="goal"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="مثلاً: دلیل بیاورم و تاریخ دیگری پیشنهاد کنم."
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="question">طرف مقابل چه پرسید یا گفت؟ (انگلیسی)</label>
          <VoiceInput
            id="question"
            className="en"
            dir="ltr"
            lang="en"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Can we still launch next week?"
          />
        </div>
        <details className="field">
        <summary>پاسخ نمونه و سؤال تازه (اختیاری)</summary>
        <div className="field section-sm">
          <label className="label" htmlFor="sample">پاسخ نمونه (اختیاری)</label>
          <VoiceInput area
            id="sample"
            className="en"
            dir="ltr"
            lang="en"
            value={sample}
            onChange={(e) => setSample(e.target.value)}
            placeholder="If you already know a better way to say it, write it here."
          />
          <span className="muted small">هنگام تمرین پنهان می‌ماند تا خودت بخواهی آن را ببینی.</span>
        </div>
        <div className="field">
          <label className="label" htmlFor="transfer">سؤال برای موقعیت تازه (اختیاری)</label>
          <VoiceInput
            id="transfer"
            className="en"
            dir="ltr"
            lang="en"
            value={transferQ}
            onChange={(e) => setTransferQ(e.target.value)}
            placeholder="Same skill, different problem. For example budget instead of time."
          />
          <span className="muted small">همان مهارت با مسئله‌ای دیگر. بعد از تمرین اصلی باز می‌شود.</span>
        </div>
        </details>
        {error && <p className="notice" role="alert">{error}</p>}
        <button className="btn" onClick={save} disabled={!canSave}>
          ذخیره و شروع تمرین
        </button>
      </div>
    </>
  );
}

function Load() {
  const id = useSearchParams().get("id");
  const [draft, setDraft] = useState<Situation | null | undefined>(id ? undefined : null);
  useEffect(() => {
    // Only a draft can be opened. A situation with an exercise is not written over.
    if (id) (async () => {
      const busy = await db.exercises.where("situationId").equals(id).count();
      setDraft((!busy && (await db.situations.get(id))) || null);
    })();
  }, [id]);
  return draft === undefined ? null : <Capture key={draft?.id ?? "new"} draft={draft ?? undefined} />;
}

export default function Page() {
  return <Suspense><Load /></Suspense>;
}
