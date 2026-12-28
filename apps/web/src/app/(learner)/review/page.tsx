"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { cardQueue, dateLabel, fa, previewIntervals, SITTING, untilLabel, type Grade } from "@lingos/core";
import { recordReview } from "@/lib/cards";
import { getPerDay, recentReviews } from "@/lib/plan";
import En from "@/components/En";
import { exitTime } from "@/lib/motion";
import NextStep from "@/components/NextStep";

const isLatin = (s: string) => /^[\x00-\x7F\u00C0-\u02FF\u2010-\u2027…]+$/.test(s);
const Text = ({ children, className }: { children: string; className?: string }) =>
  isLatin(children) ? (
    <En block className={className}>{children}</En>
  ) : (
    <div className={className}>{children}</div>
  );

function Review() {
  const deckId = useSearchParams().get("deck");
  const [shownId, setShownId] = useState("");
  const [leaving, setLeaving] = useState("");
  const [doneCount, setDoneCount] = useState(0);
  const [fail, setFail] = useState("");
  // A sitting is short. After it, the learner chooses to go on or stop.
  const [sat, setSat] = useState(0);
  const [extra, setExtra] = useState(0);
  const busy = useRef(false);

  // `tick` forces a fresh "now" so cards that became due are picked up.
  const [tick, setTick] = useState(0);
  const data = useLiveQuery(async () => {
    const [cards, reviews, perDay] = await Promise.all([db.cards.toArray(), recentReviews(), getPerDay()]);
    return { ...cardQueue({ cards, reviews }, { perDay, deckId, extra }), perDay };
  }, [deckId, tick, extra]);
  const load = () => setTick((n) => n + 1);

  if (!data) return null;
  const { queue, nextDue, waiting, perDay } = data;
  const resting = doneCount - sat >= SITTING && queue.length > 0;
  const card = resting ? undefined : queue[0];
  const id = card ? card.id + card.due : "";
  const shown = shownId === id;

  async function rate(rating: Grade) {
    if (busy.current || !card) return;
    busy.current = true;
    setFail("");
    try {
      // The card leaves first. Saving at once would swap its text in mid air.
      setLeaving(`${id} ${rating === 1 ? "again" : "good"}`);
      await exitTime();
      const saved = await recordReview(card.id, rating, card.due);
      if (saved) setDoneCount((n) => n + 1);
      load();
    } catch {
      setFail("امتیاز ذخیره نشد. دوباره انتخاب کن.");
    } finally {
      setLeaving("");
      busy.current = false;
    }
  }

  if (!card)
    return (
      <div className="card">
        <h1>{resting ? "این نوبت تمام شد" : doneCount > 0 ? "مرورهای امروز تمام شد" : "الان کارتی برای مرور نیست"}</h1>
        <p className="muted">
          {doneCount > 0 && `${fa(doneCount)} کارت را مرور کردی. `}
          {resting ? `${fa(queue.length)} کارت دیگر مانده. می‌توانی بعداً ادامه بدهی.`
            : nextDue ? `کارت بعدی: ${dateLabel(nextDue)}.` : waiting === 0 && "هنوز کارتی نساخته‌ای."}
          {!resting && waiting > 0 && ` ${fa(waiting)} کارت تازه برای روزهای بعد مانده.`}
        </p>
        <div className="row">
          {resting ? (
            <>
              <button className="btn" onClick={() => setSat(doneCount)}>ادامه</button>
              <Link className="btn ghost" href="/">فعلاً بس است</Link>
            </>
          ) : (
            <>
              <NextStep after="review" />
              {waiting > 0 && <button className="btn ghost" onClick={() => setExtra(extra + perDay)}>{fa(Math.min(perDay, waiting))} کارت تازهٔ دیگر</button>}
              {nextDue && waiting === 0 && <button className="btn ghost" onClick={load}>بررسی دوباره</button>}
            </>
          )}
        </div>
      </div>
    );

  const inSitting = doneCount - sat;
  const total = Math.min(SITTING, inSitting + queue.length);
  const options = shown ? previewIntervals(card) : [];

  return (
    <>
      <div className="row between small muted" style={{ marginBottom: 8 }}>
        <span>
          کارت {fa(inSitting + 1)} از {fa(total)}
        </span>
        <Link href="/">توقف</Link>
      </div>
      <div className="progress" aria-hidden>
        <i style={{ width: `${(inSitting / total) * 100}%` }} />
      </div>

      <div className={`pile ${queue.length > 1 ? "more" : ""}`}>
        {/* Two layers: fading the turned layer itself would flatten it and show its front mirrored. */}
        <div key={id} className={`enter ${leaving.startsWith(`${id} `) ? `leave-${leaving.split(" ").at(-1)}` : ""}`}>
        <div className={`flip ${shown ? "on" : ""}`}>
          <div className="card flash" aria-hidden={shown}>
            <Text className="front">{card.front}</Text>
          </div>
          {shown && (
            <div className="card flash back">
              <Text className="muted">{card.front}</Text>
              <hr />
              <Text className="front">{card.back}</Text>
              {card.fa && <p className="muted" style={{ marginTop: 8 }}>{card.fa}</p>}
              {card.example && <En block className="muted small">{card.example}</En>}
            </div>
          )}
        </div>
        </div>
      </div>

      {fail && <p className="notice" role="alert">{fail}</p>}

      <div className="dock">
      {!shown ? (
        <button className="btn wide" onClick={(e) => e.detail < 2 && setShownId(id)} autoFocus>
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
      </div>
      {!shown && (
        <p className="muted small center">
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
