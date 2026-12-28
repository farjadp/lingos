"use client";

import { fa, matches, PRACTICE_STATE_FA, PRACTICE_STATES, practiceQueue, practiceRows, ROWS, type PracticeRow, type PracticeState } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "@/lib/nav";
import { useDeferredValue, useState } from "react";
import En from "@/components/En";
import { Chips, Fold, More, Search, useKept } from "@/components/List";
import { ask } from "@/lib/ask";
import { hide } from "@/lib/content";
import { db } from "@/lib/db";

const TONE: Record<PracticeState, string> = { draft: "red", new: "", test: "red", wait: "", done: "ok" };

function Detail({ r }: { r: PracticeRow }) {
  async function remove() {
    const id = r.situation.id;
    const ex = await db.exercises.where("situationId").equals(id).count();
    const at = await db.attempts.where("situationId").equals(id).count();
    const yes = await ask({
      title: "این موقعیت حذف شود؟", yes: "حذف کن", danger: true,
      text: `${fa(ex)} تمرین و ${fa(at)} پاسخ ثبت‌شده هم حذف می‌شود. فایل‌های پشتیبان قبلی تغییر نمی‌کنند.`,
    });
    if (!yes) return;
    await db.transaction("rw", db.situations, db.exercises, db.attempts, db.meta, async () => {
      await hide(id);
      await db.attempts.where("situationId").equals(id).delete();
      await db.exercises.where("situationId").equals(id).delete();
      await db.situations.delete(id);
    });
  }
  const { state, base, tests } = r;
  return (
    <>
      {base && <En block><b>{base.question}</b></En>}
      <p className="muted">{r.situation.goal || r.situation.text}</p>
      {state === "wait" && <p className="muted small">آزمون موقعیت تازه از فردا معنی دارد. امروز جواب هنوز در ذهنت است.</p>}
      <div className="row">
        {state === "draft" && <Link className="btn" href={`/capture?id=${r.situation.id}`}>کاملش کن</Link>}
        {state === "new" && <Link className="btn" href={`/practice/run?id=${base!.id}`}>یک پاسخ تمرین کن</Link>}
        {(state === "test" || state === "wait") && <Link className={`btn ${state === "wait" ? "ghost" : ""}`} href={`/practice/run?id=${r.next!.id}`}>شروع آزمون</Link>}
        {r.tries > 0 && base && <Link className="btn ghost" href={`/practice/run?id=${base.id}`}>تمرین اصلی، دوباره</Link>}
        {state === "done" && tests.map((t) => <Link key={t.id} className="btn ghost" href={`/practice/run?id=${t.id}`}>آزمون، دوباره</Link>)}
        <button className="btn quiet danger" onClick={remove}>حذف</button>
      </div>
      {state === "new" && tests.length > 0 && <p className="muted small section-sm">بعد از آن، آزمون موقعیت تازه باز می‌شود.</p>}
    </>
  );
}

export default function Practice() {
  const rows = useLiveQuery(async () => practiceRows({
    situations: await db.situations.toArray(), exercises: await db.exercises.toArray(), attempts: await db.attempts.toArray(),
  }), []);
  const [f, setF] = useKept("practice", { q: "", state: "all" as "all" | PracticeState, context: "", rows: ROWS });
  const [skip, setSkip] = useState(0);
  const [open, setOpen] = useState("");
  const q = useDeferredValue(f.q);
  if (!rows) return null;

  const contexts = [...new Set(rows.map((r) => r.situation.context))].sort((a, b) => a.localeCompare(b, "fa"));
  const context = contexts.includes(f.context) ? f.context : "";
  const queue = practiceQueue(rows, context);
  const pick = queue[skip % (queue.length || 1)];
  const inContext = rows.filter((r) => !context || r.situation.context === context);
  const list = inContext
    .filter((r) => f.state === "all" || r.state === f.state)
    .filter((r) => matches(q, r.base?.question, r.situation.goal, r.situation.text, ...r.tests.map((t) => t.question)));

  return (
    <>
      <div className="row between">
        <h1>تمرین</h1>
        <Link className="btn ghost" href="/capture">ثبت یک موقعیت</Link>
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <p>هنوز موقعیتی نداری. اولین مورد را از جلسهٔ امروزت ثبت کن.</p>
          <Link className="btn" href="/capture">ثبت یک موقعیت</Link>
        </div>
      ) : (
        <section className="card">
          {pick ? (
            <>
              <span className="label">{pick.state === "test" ? "آزمون موقعیت تازه" : "تمرین بعدی"} · {pick.situation.context}</span>
              <En block className="question">{pick.next.question}</En>
              <p className="muted">{pick.next.goal}</p>
              <div className="row">
                <Link className="btn" href={`/practice/run?id=${pick.next.id}`}>شروع</Link>
                {queue.length > 1 && <button className="btn quiet" onClick={() => setSkip(skip + 1)}>یکی دیگر</button>}
              </div>
            </>
          ) : (
            <p className="nomargin">{context ? `در «${context}» تمرین تازه‌ای نمانده.` : "همهٔ تمرین‌های آماده را جواب داده‌ای. یک لحظه از کار خودت ثبت کن."}</p>
          )}
        </section>
      )}

      {rows.length > 0 && (
        <>
          <h2 className="section">همهٔ موقعیت‌ها</h2>
          {rows.length > 5 && <Search id="q" label="جست‌وجو در موقعیت‌ها" value={f.q} onChange={(v) => setF({ q: v, rows: ROWS })} />}
          <div className="filters">
            <Chips label="وضعیت" value={f.state} onChange={(state) => setF({ state, rows: ROWS })}
              options={[{ v: "all" as const, t: "همه", n: inContext.length }, ...PRACTICE_STATES.map((s) => ({ v: s, t: PRACTICE_STATE_FA[s], n: inContext.filter((r) => r.state === s).length }))]} />
            {contexts.length > 1 && (
              <select aria-label="کجا" value={context} onChange={(e) => { setSkip(0); setF({ context: e.target.value, rows: ROWS }); }}>
                <option value="">همه جا</option>
                {contexts.map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
          </div>
          {list.length === 0 && <div className="card"><p className="nomargin">چیزی پیدا نشد. <button className="link" onClick={() => setF({ q: "", state: "all", context: "", rows: ROWS })}>پاک کردن فیلترها</button></p></div>}
          {list.length > 0 && (
            <ul className="card folds">
              {list.slice(0, f.rows).map((r) => (
                <Fold key={r.situation.id} open={open === r.situation.id} onToggle={() => setOpen(open === r.situation.id ? "" : r.situation.id)} head={
                  <>
                    <span className="line two">
                      {r.base ? <En block>{r.base.question}</En> : r.situation.text}
                      <span className="muted small">{r.situation.context}{r.situation.sourceType === "manual" && " · از کار خودت"}</span>
                    </span>
                    <span className={`tag ${r.state === "done" && (r.lastScore ?? 2) < 2 ? "" : TONE[r.state]}`}>{r.state === "done" && r.lastScore !== undefined ? `${fa(r.lastScore)} از ۲` : PRACTICE_STATE_FA[r.state]}</span>
                  </>
                }>
                  <Detail r={r} />
                </Fold>
              ))}
            </ul>
          )}
          <More shown={Math.min(f.rows, list.length)} total={list.length} onMore={() => setF({ rows: f.rows + ROWS })} />
        </>
      )}
    </>
  );
}
