"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { hide } from "@/lib/content";
import { db } from "@/lib/db";
import { fa } from "@lingos/core";
import En from "@/components/En";

export default function Practice() {
  const data = useLiveQuery(async () => {
    const [situations, exercises, attempts] = await Promise.all([
      db.situations.orderBy("createdAt").reverse().toArray(),
      db.exercises.toArray(),
      db.attempts.toArray(),
    ]);
    return { situations, exercises, attempts };
  }, []);

  if (!data) return null;
  const { situations, exercises, attempts } = data;

  async function remove(id: string) {
    const ex = exercises.filter((e) => e.situationId === id).length;
    const at = attempts.filter((a) => a.situationId === id).length;
    const ok = confirm(
      `این موقعیت با ${fa(ex)} تمرین و ${fa(at)} پاسخ ثبت‌شده حذف می‌شود. فایل‌های پشتیبان قبلی تغییر نمی‌کنند. حذف شود؟`,
    );
    if (!ok) return;
    await db.transaction("rw", db.situations, db.exercises, db.attempts, db.meta, async () => {
      await hide(id);
      await db.attempts.where("situationId").equals(id).delete();
      await db.exercises.where("situationId").equals(id).delete();
      await db.situations.delete(id);
    });
  }

  return (
    <>
      <div className="row between">
        <h1>تمرین</h1>
        <Link className="btn ghost" href="/capture">
          ثبت یک موقعیت
        </Link>
      </div>
      <p className="lead">
        اول خودت جواب بده. نمونه و راهنما تا وقتی نخواهی پنهان می‌مانند.
      </p>

      {situations.length === 0 && (
        <div className="card">
          <p>هنوز موقعیتی نداری. اولین مورد را از جلسهٔ امروزت ثبت کن.</p>
          <Link className="btn" href="/capture">
            ثبت یک موقعیت
          </Link>
        </div>
      )}

      {situations.map((s) => {
        const base = exercises.find((e) => e.situationId === s.id && e.kind === "base");
        const transfers = exercises.filter(
          (e) => e.situationId === s.id && e.kind === "transfer",
        );
        const baseTries = base ? attempts.filter((a) => a.exerciseId === base.id).length : 0;
        return (
          <section className="card" key={s.id}>
            <div className="row between">
              <div className="row">
                <span className="tag">{s.context}</span>
                {s.sourceType === "sample" && <span className="tag">مثال آماده</span>}
              </div>
              <button className="btn quiet danger" onClick={() => remove(s.id)}>
                حذف
              </button>
            </div>
            {base && <En block className="question">{base.question}</En>}
            <p className="muted">{s.goal}</p>
            <ul className="list">
              {base && (
                <li className="row between">
                  <span>
                    تمرین اصلی{" "}
                    {baseTries > 0 && (
                      <span className="tag ok">{fa(baseTries)} پاسخ</span>
                    )}
                  </span>
                  <Link className="btn" href={`/practice/run?id=${base.id}`}>
                    {baseTries > 0 ? "دوباره تمرین کن" : "یک پاسخ تمرین کن"}
                  </Link>
                </li>
              )}
              {transfers.map((t) => {
                const tries = attempts.filter((a) => a.exerciseId === t.id);
                const last = tries.at(-1);
                return (
                  <li className="row between" key={t.id}>
                    <span>
                      آزمون موقعیت تازه{" "}
                      {last?.transferScore !== undefined && (
                        <span className={`tag ${last.transferScore === 2 ? "ok" : "red"}`}>
                          امتیاز {fa(last.transferScore)} از ۲
                        </span>
                      )}
                    </span>
                    {baseTries > 0 ? (
                      <Link className="btn ghost" href={`/practice/run?id=${t.id}`}>
                        شروع آزمون
                      </Link>
                    ) : (
                      <span className="muted small">بعد از تمرین اصلی باز می‌شود</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
