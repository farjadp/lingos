"use client";

import { fa, NEW_PER_DAY_OPTIONS, STEP_FA, streak } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, Briefcase, Check, Flame, Layers, Plus } from "lucide-react";
import { Link } from "@/lib/nav";
import En from "@/components/En";
import { db } from "@/lib/db";
import { Chips } from "@/components/List";
import Week from "@/components/Week";
import { setFocus, setPerDay, useToday } from "@/lib/plan";

const ICON = { review: Layers, words: BookOpen, practice: Briefcase };

export default function Today() {
  const day = useToday();
  const days = useLiveQuery(async () => {
    const times = [...(await db.attempts.orderBy("createdAt").keys()), ...(await db.reviews.orderBy("reviewedAt").keys())] as string[];
    return streak(times);
  }, []);
  if (!day) return null;
  const { steps, next, exercise, first, week } = day;
  const busyDays = week.filter((d) => d.minutes > 0);
  const usual = Math.round(busyDays.reduce((n, d) => n + d.minutes, 0) / (busyDays.length || 1));
  const started = steps.some((s) => s.done);

  return (
    <>
      <h1>{first && next ? "برنامهٔ اولیهٔ تو" : next ? "برنامهٔ امروز" : "کار امروز تمام شد"}</h1>
      <p className="lead">
        {first && next
          ? `هفت روز اول را برایت چیدم: روزی حدود ${fa(usual)} دقیقه. از همین قدم اول شروع کن، تنظیمش پایین صفحه است.`
          : next
          ? `${started ? "حدود" : `${fa(steps.length)} قدم، حدود`} ${fa(day.minutes)} دقیقه${started ? " مانده" : ""}. هر جا خواستی توقف کن.`
          : "فردا مرورها دوباره سر وقت خودشان می‌آیند. اگر وقت داری، از کار خودت چیزی ثبت کن."}
      </p>

      {steps.length > 0 && (
        <ol className="card steps">
          {steps.map((s, i) => {
            const Icon = s.done ? Check : ICON[s.key];
            return (
            <li key={s.key} style={{ animationDelay: `${i * 70}ms` }} className={s.done ? "done" : s === next ? "now" : ""}>
              <span className="step-n" aria-hidden><Icon size={20} /></span>
              <div className="grow">
                <Link href={day.href[s.key]}><b>{STEP_FA[s.key]}</b></Link>
                {s.done ? <div className="muted small">انجام شد</div> : (
                  <div className="muted small">
                    {s.key === "review" && `${fa(s.left)} کارت · `}
                    {s.key === "words" && `${fa(s.left)} واژه · `}
                    {fa(s.minutes)} دقیقه
                  </div>
                )}
                {s.key === "practice" && !s.done && exercise && <En block className="step-q">{exercise.question}</En>}
              </div>
            </li>
            );
          })}
        </ol>
      )}

      <div className="dock">
        {next
          ? <Link className="btn wide" href={day.href[next.key]}>{started ? "ادامه" : "شروع"}: {STEP_FA[next.key]}</Link>
          : <Link className="btn wide" href="/capture">ثبت یک موقعیت</Link>}
      </div>

      <div className="row between section-sm">
        <Link className="link" href="/words/add"><Plus size={18} aria-hidden />واژهٔ تازه</Link>
        {next ? <Link className="link" href="/capture"><Plus size={18} aria-hidden />ثبت لحظه‌ای از کار امروز</Link> : <Link className="link" href="/practice">یک تمرین دیگر</Link>}
        {(days ?? 0) > 1 && <span className="muted small flame"><Flame size={18} aria-hidden />{fa(days!)} روز پشت سر هم تمرین</span>}
      </div>

      <h2 className="section">هفت روز پیش رو</h2>
      <Week days={week} />
      <p className="muted small">روزهای بعد تخمین است. جواب‌هایت زمان کارت‌ها را جابه‌جا می‌کند.</p>

      <details className="card" open={first}>
        <summary>تنظیم برنامه</summary>
        <div className="field section-sm">
          <span className="label">هر روز چند واژه و کارت تازه؟</span>
          <Chips label="هر روز چند واژه و کارت تازه؟" value={String(day.perDay)} options={NEW_PER_DAY_OPTIONS.map((n) => ({ v: String(n), t: fa(n) }))} onChange={(v) => setPerDay(Number(v))} />
        </div>
        <div className="field">
          <span className="label">بیشتر کجا انگلیسی لازم داری؟</span>
          <Chips label="بیشتر کجا انگلیسی لازم داری؟" value={day.focus} options={[{ v: "", t: "فرقی ندارد" }, ...day.contexts.map((c) => ({ v: c, t: c }))]} onChange={setFocus} />
        </div>
      </details>
    </>
  );
}
