"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { dateLabel, fa, progress } from "@lingos/core";
import En from "@/components/En";

export default function Insights() {
  const data = useLiveQuery(async () => {
    const [attempts, exercises, reviews, cards] = await Promise.all([
      db.attempts.orderBy("createdAt").reverse().toArray(),
      db.exercises.toArray(),
      db.reviews.toArray(),
      db.cards.count(),
    ]);
    return { attempts, exercises, reviews, cards };
  });
  if (!data) return null;

  const n = progress(data.attempts, data.reviews);
  const q = (id: string) => data.exercises.find((e) => e.id === id)?.question ?? "تمرین حذف‌شده";

  return (
    <>
      <h1>پیشرفت</h1>
      <p className="lead">
        معیار اصلی این است: در موقعیت تازه، بدون راهنما، چند بار پاسخ کامل دادی؟
      </p>

      <div className="stats">
        <div className="stat">
          <b>{n.tests ? `${fa(n.independent)} از ${fa(n.tests)}` : "بدون داده"}</b>
          <span>پاسخ مستقل کامل در آزمون‌های موقعیت تازه (نوشتاری)</span>
        </div>
        <div className="stat">
          <b>{fa(n.week)}</b>
          <span>مرور در ۷ روز گذشته</span>
        </div>
        <div className="stat">
          <b>{n.old ? `${fa(n.remembered)} از ${fa(n.old)}` : "بدون داده"}</b>
          <span>یادآوری کارت‌های قدیمی در ۷ روز گذشته</span>
        </div>
      </div>
      <p className="muted small">
        {fa(data.cards)} کارت در بانک تو هست. این اعداد فقط از پاسخ‌های خودت ساخته
        شده‌اند و سطح زبان تو را اندازه نمی‌گیرند.
      </p>

      <h2 className="section">تاریخچهٔ پاسخ‌ها</h2>
      {data.attempts.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            بعد از اولین تمرین، پاسخ اول و بازنویسی‌ات اینجا کنار هم می‌آیند.
          </p>
        </div>
      )}
      {data.attempts.map((a) => (
        <section className="card" key={a.id}>
          <div className="row between">
            <span className="label">{dateLabel(a.createdAt)}</span>
            <div className="row">
              <span className="tag">{a.kind === "transfer" ? "موقعیت تازه" : "تمرین"}</span>
              {a.usedHint && <span className="tag red">با راهنما</span>}
              {a.usedAi && <span className="tag">بازخورد گرفته شد</span>}
              {a.usedSample && <span className="tag">نمونه دیده شد</span>}
              {a.transferScore !== undefined && (
                <span className={`tag ${a.transferScore === 2 ? "ok" : "red"}`}>
                  امتیاز {fa(a.transferScore)} از ۲
                </span>
              )}
            </div>
          </div>
          <En block><b>{a.questionText ?? q(a.exerciseId)}</b></En>
          <div className="compare" style={{ marginTop: 8 }}>
            <div>
              <span className="label">پاسخ اول</span>
              <En block className="quote">{a.firstAnswer || "—"}</En>
            </div>
            {a.rewrite && (
              <div>
                <span className="label">بازنویسی</span>
                <En block className="quote">{a.rewrite}</En>
              </div>
            )}
          </div>
          {a.focusPoint && <p className="small" style={{ margin: "8px 0 0" }}>نکتهٔ تغییر: {a.focusPoint}</p>}
          {a.scoreReason && <p className="small muted" style={{ margin: "4px 0 0" }}>دلیل امتیاز: {a.scoreReason}</p>}
        </section>
      ))}
    </>
  );
}
