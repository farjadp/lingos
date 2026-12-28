"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { db, nowIso, uid } from "@/lib/db";

const CONTEXTS = ["جلسه با مشتری", "جلسهٔ تیم", "گزارش مدیریتی", "بازبینی فنی", "روزمره"];

export default function Capture() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [context, setContext] = useState(CONTEXTS[0]);
  const [goal, setGoal] = useState("");
  const [question, setQuestion] = useState("");
  const [sample, setSample] = useState("");
  const [transferQ, setTransferQ] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const canSave = text.trim() && goal.trim() && question.trim() && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError("");
    const sid = uid();
    const eid = uid();
    const t = nowIso();
    try {
      await db.transaction("rw", db.situations, db.exercises, async () => {
        await db.situations.add({
          id: sid,
          text: text.trim(),
          context,
          goal: goal.trim(),
          sourceType: "manual",
          createdAt: t,
        });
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

  return (
    <>
      <h1>ثبت یک موقعیت</h1>
      <p className="lead">
        همان بخش کوتاهی را بنویس که در آن مکث کردی. یک جمله کافی است.
      </p>

      <div className="notice small">
        نام مشتری، شرکت و اطلاعات محرمانه را ننویس. این متن فقط در همین مرورگر
        ذخیره می‌شود.
      </div>

      <div className="card">
        <div className="field">
          <label className="label" htmlFor="text">چه چیزی را نتوانستی بگویی؟</label>
          <textarea
            id="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="مثلاً: می‌خواستم محترمانه یک هفته مهلت بخواهم."
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="context">کجا بود؟</label>
          <select id="context" value={context} onChange={(e) => setContext(e.target.value)}>
            {CONTEXTS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="goal">هدفت چه بود؟</label>
          <input
            id="goal"
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="مثلاً: دلیل بیاورم و تاریخ دیگری پیشنهاد کنم."
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="question">طرف مقابل چه پرسید یا گفت؟ (انگلیسی)</label>
          <input
            id="question"
            type="text"
            className="en"
            dir="ltr"
            lang="en"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Can we still launch next week?"
          />
        </div>
        <hr />
        <div className="field">
          <label className="label" htmlFor="sample">پاسخ نمونه (اختیاری)</label>
          <textarea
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
          <input
            id="transfer"
            type="text"
            className="en"
            dir="ltr"
            lang="en"
            value={transferQ}
            onChange={(e) => setTransferQ(e.target.value)}
            placeholder="Same skill, different problem. For example budget instead of time."
          />
          <span className="muted small">همان مهارت با مسئله‌ای دیگر. بعد از تمرین اصلی باز می‌شود.</span>
        </div>
        {error && <p className="notice" role="alert">{error}</p>}
        <button className="btn" onClick={save} disabled={!canSave}>
          ذخیره و شروع تمرین
        </button>
      </div>
    </>
  );
}
