"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { dateLabel, progress, fa, ROWS, stats } from "@lingos/core";
import { Days, Meter, Parts, Ranks } from "@/components/Charts";
import En from "@/components/En";
import { Chips, Fold, More } from "@/components/List";

export default function Insights() {
  const [rows, setRows] = useState(ROWS);
  const [kind, setKind] = useState<"all" | "base" | "transfer">("all");
  const [open, setOpen] = useState("");
  const data = useLiveQuery(async () => {
    const [attempts, exercises, reviews, cards, errors, occurrences] = await Promise.all([
      db.attempts.orderBy("createdAt").reverse().toArray(),
      db.exercises.toArray(),
      db.reviews.toArray(),
      db.cards.toArray(),
      db.errors.toArray(),
      db.occurrences.toArray(),
    ]);
    return { attempts, exercises, reviews, cards, errors, occurrences };
  });
  if (!data) return null;

  const n = progress(data.attempts, data.reviews);
  const c = stats(data);
  const list = data.attempts.filter((a) => kind === "all" || a.kind === kind);
  const names = new Map(data.exercises.map((e) => [e.id, e.question]));
  const q = (id: string) => names.get(id) ?? "تمرین حذف‌شده";

  return (
    <>
      <h1>پیشرفت</h1>
      <p className="lead">
        معیار اصلی این است: در موقعیت تازه، بدون راهنما، چند بار پاسخ کامل دادی؟
      </p>

      <div className="stats two">
        <Meter label="پاسخ مستقل کامل در موقعیت تازه" n={n.independent} of={n.tests} none="بعد از اولین آزمون موقعیت تازه پر می‌شود." />
        <Meter label="یادآوری کارت‌های قدیمی، ۷ روز گذشته" n={n.remembered} of={n.old} none="بعد از مرور کارت‌های قدیمی پر می‌شود." />
      </div>
      <Days title="تمرین ۱۴ روز گذشته" unit="مرور و پاسخ" data={c.past} today={13} empty="هنوز تمرینی ثبت نشده. اولین مرور، اولین ستون را می‌سازد." />
      <Days title="مرورهای ۷ روز آینده" unit="کارت" data={c.ahead} today={0} future empty="کارتی برای این هفته نیست. با هر مرور، کارت بعدی اینجا می‌آید." />
      <Parts title="کارت‌های تو" unit="کارت" parts={[
        { label: "تازه", n: c.cards.fresh, tone: 1 }, { label: "در حال یادگیری", n: c.cards.learning, tone: 2 }, { label: "محکم، سه هفته یا بیشتر", n: c.cards.strong, tone: 3 },
      ]} />
      {c.errors.length > 0 && <Ranks title="خطاهایی که بیشتر برمی‌گردند" rows={c.errors.map((e) => ({ key: e.id, label: e.title, n: e.n }))} />}
      <p className="muted small">این اعداد فقط از پاسخ‌های خودت ساخته شده‌اند و سطح زبان تو را اندازه نمی‌گیرند.</p>

      <h2 className="section">تاریخچهٔ پاسخ‌ها</h2>
      {data.attempts.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            بعد از اولین تمرین، پاسخ اول و بازنویسی‌ات اینجا کنار هم می‌آیند.
          </p>
        </div>
      )}
      <div className="filters"><Chips label="نوع" value={kind} onChange={(v) => { setKind(v); setRows(ROWS); }} options={[
        { v: "all", t: "همه", n: data.attempts.length }, ...(["base", "transfer"] as const).map((v) => ({ v, t: v === "base" ? "تمرین" : "موقعیت تازه", n: data.attempts.filter((a) => a.kind === v).length })),
      ]} /></div>
      {data.attempts.length > 0 && (
        <ul className="card folds">
          {list.slice(0, rows).map((a) => (
            <Fold key={a.id} open={open === a.id} onToggle={() => setOpen(open === a.id ? "" : a.id)} head={
              <>
                <span className="line two">
                  <En block>{a.questionText ?? q(a.exerciseId)}</En>
                  <span className="muted small">{dateLabel(a.createdAt)} · {a.kind === "transfer" ? "موقعیت تازه" : "تمرین"}</span>
                </span>
                {a.transferScore !== undefined && <span className={`tag ${a.transferScore === 2 ? "ok" : "red"}`}>{fa(a.transferScore)} از ۲</span>}
              </>
            }>
              <div className="row">
                {a.usedHint && <span className="tag red">با راهنما</span>}
                {a.usedAi && <span className="tag">بازخورد گرفته شد</span>}
                {a.usedSample && <span className="tag">نمونه دیده شد</span>}
              </div>
              <div className="compare section-sm">
                <div><span className="label">پاسخ اول</span><En block className="quote">{a.firstAnswer || "—"}</En></div>
                {a.rewrite && <div><span className="label">بازنویسی</span><En block className="quote">{a.rewrite}</En></div>}
              </div>
              {a.focusPoint && <p className="small section-sm">نکتهٔ تغییر: {a.focusPoint}</p>}
              {a.scoreReason && <p className="small muted">دلیل امتیاز: {a.scoreReason}</p>}
            </Fold>
          ))}
        </ul>
      )}
      <More shown={Math.min(rows, list.length)} total={list.length} onMore={() => setRows(rows + ROWS)} />
    </>
  );
}
