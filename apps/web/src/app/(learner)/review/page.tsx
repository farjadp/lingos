"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { dateLabel, fa, previewIntervals, untilLabel, type Grade } from "@lingos/core";
import { recordReview } from "@/lib/cards";
import En from "@/components/En";

const isLatin = (s: string) => /^[\x00-\x7F\u00C0-\u02FF\u2010-\u2027…]+$/.test(s);
const Text = ({ children, className }: { children: string; className?: string }) =>
  isLatin(children) ? (
    <En block className={className}>{children}</En>
  ) : (
    <div className={className}>{children}</div>
  );

function Review() {
  const deckId = useSearchParams().get("deck");
  const [shown, setShown] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [fail, setFail] = useState("");
  const busy = useRef(false);

  // `tick` forces a fresh "now" so cards that became due are picked up.
  const [tick, setTick] = useState(0);
  const data = useLiveQuery(async () => {
    const now = new Date().toISOString();
    const all = deckId
      ? await db.cards.where("deckId").equals(deckId).toArray()
      : await db.cards.toArray();
    all.sort((a, b) => a.due.localeCompare(b.due));
    return {
      queue: all.filter((c) => c.due <= now),
      nextDue: all.find((c) => c.due > now)?.due ?? null,
    };
  }, [deckId, tick]);
  const load = () => setTick((n) => n + 1);

  if (!data) return null;
  const { queue, nextDue } = data;
  const card = queue[0];

  async function rate(rating: Grade) {
    if (busy.current || !card) return;
    busy.current = true;
    setFail("");
    try {
      const saved = await recordReview(card.id, rating, card.due);
      if (saved) setDoneCount((n) => n + 1);
      setShown(false);
      load();
    } catch {
      setFail("امتیاز ذخیره نشد. دوباره انتخاب کن.");
    } finally {
      busy.current = false;
    }
  }

  if (!card)
    return (
      <div className="card">
        <h1>{doneCount > 0 ? "مرور این نوبت تمام شد" : "الان کارتی برای مرور نیست"}</h1>
        <p className="muted">
          {doneCount > 0 && `${fa(doneCount)} کارت را مرور کردی. `}
          {nextDue ? `کارت بعدی: ${dateLabel(nextDue)}` : "هنوز کارتی نساخته‌ای."}
        </p>
        <div className="row">
          <Link className="btn" href="/">
            بازگشت به امروز
          </Link>
          {nextDue && (
            <button className="btn ghost" onClick={load}>
              بررسی دوباره
            </button>
          )}
        </div>
      </div>
    );

  const total = doneCount + queue.length;
  const options = shown ? previewIntervals(card) : [];

  return (
    <>
      <div className="row between small muted" style={{ marginBottom: 8 }}>
        <span>
          کارت {fa(doneCount + 1)} از {fa(total)}
        </span>
        <Link href="/">توقف</Link>
      </div>
      <div className="progress" aria-hidden>
        <i style={{ width: `${(doneCount / total) * 100}%` }} />
      </div>

      <div className="card flash">
        <Text className="front">{card.front}</Text>
        {shown && (
          <>
            <hr style={{ width: "100%" }} />
            <Text className="front">{card.back}</Text>
            {card.fa && <p className="muted" style={{ marginTop: 8 }}>{card.fa}</p>}
            {card.example && (
              <En block className="muted small">{card.example}</En>
            )}
          </>
        )}
      </div>

      {fail && <p className="notice" role="alert">{fail}</p>}

      {!shown ? (
        <button className="btn" style={{ width: "100%" }} onClick={(e) => e.detail < 2 && setShown(true)} autoFocus>
          پاسخ را نشان بده
        </button>
      ) : (
        <div className="grades">
          {options.map((o) => (
            // The second click of a double click must not press the button that takes its place.
            <button key={o.rating} className="grade" onClick={(e) => e.detail < 2 && rate(o.rating)}>
              <b>{o.fa}</b>
              <span>{untilLabel(o.due)} دیگر</span>
            </button>
          ))}
        </div>
      )}
      {!shown && (
        <p className="muted small" style={{ textAlign: "center", marginTop: 16 }}>
          اول از حافظه جواب بده، بعد پاسخ را ببین.
        </p>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Review />
    </Suspense>
  );
}
