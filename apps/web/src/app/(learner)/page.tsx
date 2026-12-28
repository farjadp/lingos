"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { dayKey, fa, streak } from "@lingos/core";
import En from "@/components/En";

export default function Today() {
  const data = useLiveQuery(async () => {
    const now = new Date();
    const cards = await db.cards.toArray();
    const due = cards.filter((c) => new Date(c.due) <= now);
    const [exercises, attempts, reviews] = await Promise.all([
      db.exercises.toArray(),
      db.attempts.toArray(),
      db.reviews.toArray(),
    ]);
    exercises.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const done = new Set(attempts.map((a) => a.exerciseId));
    const baseDone = new Set(
      attempts.filter((a) => a.kind === "base").map((a) => a.situationId),
    );
    // A transfer test opens only after its base exercise was answered.
    const next =
      exercises.find(
        (e) =>
          e.kind === "transfer" && !done.has(e.id) && baseDone.has(e.situationId),
      ) ?? exercises.find((e) => e.kind === "base" && !done.has(e.id));

    const times = [...attempts.map((a) => a.createdAt), ...reviews.map((r) => r.reviewedAt)];
    const today = dayKey(now);
    return {
      due: due.length,
      fresh: due.filter((c) => c.fsrs.state === 0).length,
      learning: due.filter((c) => c.fsrs.state === 1 || c.fsrs.state === 3).length,
      next,
      streak: streak(times, now),
      returning: times.length > 0 && !times.some((t) => dayKey(new Date(t)) === today),
    };
  }, []);

  if (!data) return null;

  return (
    <>
      <h1>
        {data.returning ? "خوش برگشتی." : "امروز کجا دنبال کلمه گشتی؟"}
      </h1>
      <p className="lead">
        {data.returning
          ? "امروز با یک پاسخ کوتاه شروع کنیم؟"
          : "یک موقعیت از جلسهٔ امروزت انتخاب کن و جمله‌اش را تمرین کن."}
      </p>

      {data.next ? (
        <section className="card">
          <span className="label">
            {data.next.kind === "transfer" ? "آزمون موقعیت تازه" : "تمرین بعدی"}
          </span>
          <En block className="question">
            {data.next.question}
          </En>
          <p className="muted">{data.next.goal}</p>
          <div className="row">
            <Link className="btn" href={`/practice/run?id=${data.next.id}`}>
              یک پاسخ تمرین کن
            </Link>
            <Link className="btn ghost" href="/capture">
              ثبت یک موقعیت
            </Link>
          </div>
        </section>
      ) : (
        <section className="card">
          <h2>همهٔ تمرین‌ها را جواب داده‌ای</h2>
          <p className="muted">
            یک موقعیت تازه از کار خودت ثبت کن تا تمرین بعدی از آن ساخته شود.
          </p>
          <Link className="btn" href="/capture">
            ثبت یک موقعیت
          </Link>
        </section>
      )}

      <div className="stats">
        <div className="stat">
          <b>{fa(data.due)}</b>
          <span>کارت آمادهٔ مرور</span>
        </div>
        <div className="stat">
          <b>{fa(data.fresh)}</b>
          <span>تازه</span>
        </div>
        <div className="stat">
          <b>{fa(data.learning)}</b>
          <span>در حال یادگیری</span>
        </div>
      </div>

      <div className="row between">
        {data.due > 0 ? (
          <Link className="btn ghost" href="/review">
            شروع مرور
          </Link>
        ) : (
          <span className="muted small">الان کارتی برای مرور نداری.</span>
        )}
        {data.streak > 1 && (
          <span className="muted small">{fa(data.streak)} روز پشت سر هم تمرین</span>
        )}
      </div>
    </>
  );
}
