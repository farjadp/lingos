"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, nowIso, uid, type Attempt } from "@/lib/db";
import { addCard, ensureDeck } from "@/lib/cards";
import { isTooSoon, practiceQueue, practiceRows, SCORES } from "@lingos/core";
import AiFeedback from "@/components/AiFeedback";
import En from "@/components/En";
import VoiceInput from "@/components/VoiceInput";

function Run() {
  const id = useSearchParams().get("id") ?? "";
  const data = useLiveQuery(async () => {
    const exercise = await db.exercises.get(id);
    if (!exercise) return { exercise: null };
    const situation = await db.situations.get(exercise.situationId);
    const errors = await db.errors.toArray();
    const attempts = await db.attempts.toArray();
    const tooSoon = isTooSoon(exercise, attempts.filter((a) => a.situationId === exercise.situationId));
    // What comes after this one, so the learner never goes back to a list to continue.
    const rows = practiceRows({ situations: await db.situations.toArray(), exercises: await db.exercises.toArray(), attempts });
    const next = practiceQueue(rows).find((r) => r.situation.id !== exercise.situationId)?.next;
    return { exercise, situation, errors, tooSoon, next };
  }, [id]);

  const startedAt = useRef(nowIso());
  const [answer, setAnswer] = useState("");
  const [usedHint, setUsedHint] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [showSample, setShowSample] = useState(false);
  const [focus, setFocus] = useState("");
  const [rewrite, setRewrite] = useState("");
  const [score, setScore] = useState<0 | 1 | 2 | null>(null);
  const [reason, setReason] = useState("");
  const [phrase, setPhrase] = useState("");
  const [errTitle, setErrTitle] = useState("");
  const [errWhy, setErrWhy] = useState("");
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const [done, setDone] = useState(false);
  const busy = useRef(false);

  if (!data) return null;
  if (!data.exercise)
    return (
      <div className="card">
        <p>این تمرین پیدا نشد.</p>
        <Link className="btn" href="/practice">
          بازگشت به تمرین‌ها
        </Link>
      </div>
    );

  const ex = data.exercise;
  const isTransfer = ex.kind === "transfer";
  const tooSoon = data.tooSoon;

  async function guard(fn: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setFail("");
    try {
      await fn();
    } catch {
      setFail("ذخیره نشد. متن تو همین‌جا مانده است. دوباره امتحان کن.");
    } finally {
      busy.current = false;
    }
  }

  // Step 1: the first answer is saved once and never replaced.
  const submitFirst = () =>
    guard(async () => {
      const a: Attempt = {
        id: uid(),
        exerciseId: ex.id,
        situationId: ex.situationId,
        kind: ex.kind,
        questionVersion: ex.version,
        questionText: ex.question,
        firstAnswer: answer.trim(),
        usedHint,
        usedSample: false,
        startedAt: startedAt.current,
        createdAt: nowIso(),
      };
      await db.attempts.add(a);
      setAttempt(a);
      setRewrite(answer.trim());
    });

  const revealSample = () =>
    guard(async () => {
      if (!attempt) return;
      await db.attempts.update(attempt.id, { usedSample: true });
      setAttempt({ ...attempt, usedSample: true });
      setShowSample(true);
    });

  const finish = () =>
    guard(async () => {
      if (!attempt) return;
      const changed = rewrite.trim() && rewrite.trim() !== attempt.firstAnswer;
      await db.attempts.update(attempt.id, {
        focusPoint: focus.trim() || undefined,
        rewrite: changed ? rewrite.trim() : undefined,
        transferScore: isTransfer ? (score ?? undefined) : undefined,
        scoreReason: isTransfer ? reason.trim() || undefined : undefined,
      });
      const notes: string[] = [];
      if (phrase.trim()) {
        const deckId = await ensureDeck(data!.situation?.context ?? "تمرین‌ها");
        const r = await addCard({
          deckId,
          front: ex.goal,
          back: phrase.trim(),
          example: ex.question,
          source: "practice",
          sourceId: attempt.id,
        });
        notes.push(r === "added" ? "عبارت به مرور اضافه شد." : "این عبارت قبلاً در مرور بود.");
      }
      if (errTitle.trim() && changed) {
        await db.transaction("rw", db.errors, db.occurrences, async () => {
          const title = errTitle.trim();
          let pattern = await db.errors.where("title").equals(title).first();
          if (!pattern) {
            pattern = { id: uid(), title, reason: errWhy.trim(), createdAt: nowIso() };
            await db.errors.add(pattern);
          }
          await db.occurrences.add({
            id: uid(),
            errorId: pattern.id,
            original: attempt.firstAnswer,
            corrected: rewrite.trim(),
            attemptId: attempt.id,
            createdAt: nowIso(),
          });
        });
        notes.push("خطا در دفتر خطاها ثبت شد.");
      }
      setMsg(notes.join(" "));
      setDone(true);
    });

  if (done)
    return (
      <div className="card">
        <h1>ثبت شد</h1>
        <p>
          {isTransfer && score !== null
            ? SCORES[score].t + "."
            : "پاسخ اول و بازنویسی‌ات کنار هم در تاریخچه مانده‌اند."}{" "}
          {msg}
        </p>
        <div className="row">
          {data.next
            ? <Link className="btn" href={`/practice/run?id=${data.next.id}`}>تمرین بعدی</Link>
            : <Link className="btn" href="/practice">همهٔ تمرین‌ها</Link>}
          <Link className="btn ghost" href="/">بس است</Link>
          <Link className="btn quiet" href="/insights">دیدن تاریخچه</Link>
        </div>
      </div>
    );

  return (
    <>
      <span className="label">
        {isTransfer ? "آزمون موقعیت تازه" : "تمرین"} · {data.situation?.context}
      </span>
      <En block className="question">{ex.question}</En>
      <p className="lead">{ex.goal}</p>

      {tooSoon && !attempt && (
        <div className="notice small">
          تمرین اصلی را کمتر از یک روز پیش انجام داده‌ای. برای سنجش واقعی، فردا این
          آزمون را بده. اگر می‌خواهی، الان هم می‌توانی ادامه بدهی.
        </div>
      )}

      {!attempt ? (
        <div className="card">
          <label className="label" htmlFor="answer">پاسخ تو</label>
          <VoiceInput area
            id="answer"
            className="en"
            dir="ltr"
            lang="en"
            autoFocus
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Write what you would say."
          />
          {usedHint && ex.hint && <p className="notice small">{ex.hint}</p>}
          {fail && <p className="notice" role="alert">{fail}</p>}
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn" onClick={submitFirst} disabled={!answer.trim()}>
              ثبت پاسخ
            </button>
            {ex.hint && !usedHint && (
              <button className="btn quiet" onClick={() => setUsedHint(true)}>
                راهنما می‌خواهم
              </button>
            )}
            {isTransfer && (
              <button
                className="btn quiet"
                onClick={() => {
                  setAnswer("");
                  setScore(0);
                  guard(async () => {
                    const a: Attempt = {
                      id: uid(),
                      exerciseId: ex.id,
                      situationId: ex.situationId,
                      kind: ex.kind,
                      questionVersion: ex.version,
        questionText: ex.question,
                      firstAnswer: "",
                      usedHint,
                      usedSample: false,
                      transferScore: 0,
                      startedAt: startedAt.current,
                      createdAt: nowIso(),
                    };
                    await db.attempts.add(a);
                    setDone(true);
                  });
                }}
              >
                جوابی ندارم
              </button>
            )}
          </div>
          {usedHint && (
            <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
              این پاسخ با راهنما ثبت می‌شود.
            </p>
          )}
        </div>
      ) : (
        <div className="stack">
          <div className="card">
            <span className="label">
              پاسخ اول تو {attempt.usedHint && <span className="tag red">با راهنما</span>}
            </span>
            <En block className="quote">{attempt.firstAnswer}</En>

            {!isTransfer && ex.sample && (
              <div style={{ marginTop: 16 }}>
                {showSample ? (
                  <>
                    <span className="label">نمونه</span>
                    <En block className="quote">{ex.sample}</En>
                    {ex.targetPhrase && (
                      <p className="small muted" style={{ marginTop: 8 }}>
                        الگو: <En>{ex.targetPhrase}</En>
                      </p>
                    )}
                    <button className="btn quiet" onClick={() => setPhrase(ex.sample ?? "")}>
                      این جمله را برای مرور انتخاب کن
                    </button>
                  </>
                ) : (
                  <button className="btn ghost" onClick={revealSample}>
                    نمونه را نشان بده
                  </button>
                )}
              </div>
            )}
          </div>

          <AiFeedback
            question={ex.question}
            goal={ex.goal}
            answer={attempt.firstAnswer}
            transfer={isTransfer}
            onUsed={async () => {
              await db.attempts.update(attempt.id, { usedAi: true });
              setAttempt((a) => a && { ...a, usedAi: true });
            }}
          />

          {isTransfer && (
            <div className="card">
              <h3>به پاسخت امتیاز بده</h3>
              <p className="muted small">
                معیار: بدون دیدن الگو، هم دلیل گفتی و هم یک پیشنهاد روشن دادی؟ بیان
                طبیعیِ متفاوت هم قبول است.
              </p>
              <div className="stack">
                {SCORES.map((s) => {
                  const blocked = s.v === 2 && attempt.usedHint;
                  return (
                    <label key={s.v} className="row" style={{ opacity: blocked ? 0.45 : 1 }}>
                      <input
                        type="radio"
                        name="score"
                        disabled={blocked}
                        checked={score === s.v}
                        onChange={() => setScore(s.v)}
                      />
                      <b>{["۰", "۱", "۲"][s.v]}</b> {s.t}
                    </label>
                  );
                })}
              </div>
              {attempt.usedHint && (
                <p className="muted small" style={{ marginTop: 8 }}>
                  چون راهنما گرفتی، بیشترین امتیاز ۱ است.
                </p>
              )}
              <div className="field" style={{ marginTop: 16, marginBottom: 0 }}>
                <label className="label" htmlFor="reason">چرا این امتیاز؟</label>
                <VoiceInput
                  id="reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثلاً: دلیل گفتم ولی پیشنهاد مشخص ندادم."
                />
              </div>
            </div>
          )}

          <div className="card">
            <h3>یک نکته را بهتر کن</h3>
            <div className="field">
              <label className="label" htmlFor="focus">کدام یک نکته را تغییر می‌دهی؟</label>
              <VoiceInput
                id="focus"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="مثلاً: تاریخ جایگزین را هم اضافه می‌کنم."
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label className="label" htmlFor="rewrite">بازنویسی</label>
              <VoiceInput area
                id="rewrite"
                className="en"
                dir="ltr"
                lang="en"
                value={rewrite}
                onChange={(e) => setRewrite(e.target.value)}
              />
              <span className="muted small">پاسخ اول تو دست‌نخورده می‌ماند.</span>
            </div>
          </div>

          <details className="card">
            <summary>برای بعد نگه دار: یک عبارت یا یک خطا (اختیاری)</summary>
            <div className="field">
              <label className="label" htmlFor="phrase">عبارتی که می‌خواهی یادت بماند (اختیاری)</label>
              <VoiceInput
                id="phrase"
                className="en"
                dir="ltr"
                lang="en"
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                placeholder="A phrase you want to be able to say next time."
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="errTitle">خطایی که تکرار می‌کنی (اختیاری)</label>
              <VoiceInput
                id="errTitle"
                list="patterns"
                value={errTitle}
                onChange={(e) => setErrTitle(e.target.value)}
                placeholder="مثلاً: حذف a/the یا زمان فعل"
              />
              <datalist id="patterns">
                {data.errors?.map((e) => <option key={e.id} value={e.title} />)}
              </datalist>
              <span className="muted small">
                اگر همین نام را قبلاً ثبت کرده باشی، این نمونه به آن وصل می‌شود. برای
                ثبت خطا، بازنویسی باید با پاسخ اول فرق کند.
              </span>
            </div>
            {errTitle.trim() && !data.errors?.some((e) => e.title === errTitle.trim()) && (
              <div className="field">
                <label className="label" htmlFor="errWhy">چرا اشتباه است؟</label>
                <VoiceInput
                  id="errWhy"
                  value={errWhy}
                  onChange={(e) => setErrWhy(e.target.value)}
                />
              </div>
            )}
          </details>
          <div className="dock">
            {fail && <p className="notice" role="alert">{fail}</p>}
            {isTransfer && score === null && <p className="muted small center">اول به پاسخت امتیاز بده.</p>}
            <button className="btn wide" onClick={finish} disabled={isTransfer && score === null}>پایان تمرین</button>
          </div>
        </div>
      )}
    </>
  );
}

/** A new exercise starts clean: nothing typed for the last one stays. */
function Fresh() {
  return <Run key={useSearchParams().get("id")} />;
}

export default function Page() {
  return (
    <Suspense>
      <Fresh />
    </Suspense>
  );
}
