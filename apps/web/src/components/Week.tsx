import { dayName, fa, type PlanDay } from "@lingos/core";
import { BookOpen, Briefcase, Layers } from "lucide-react";
import En from "./En";

/** The next seven days in one look. */
export default function Week({ days }: { days: PlanDay[] }) {
  return (
    <ol className="card week">
      {days.map((d, i) => (
        <li key={d.date}>
          <b className="week-day">{i === 0 ? "امروز" : i === 1 ? "فردا" : dayName(d.date)}</b>
          <div className="grow">
            <div className="week-what">
              {d.reviews > 0 && <span><Layers size={16} aria-hidden />{fa(d.reviews)} کارت</span>}
              {d.words > 0 && <span><BookOpen size={16} aria-hidden />{fa(d.words)} واژه</span>}
              {d.practice && <span><Briefcase size={16} aria-hidden />{d.practice.test ? "موقعیت تازه" : d.practice.context}</span>}
              {d.minutes === 0 && <span>{i === 0 ? "کاری نمانده" : "آزاد. لحظه‌ای از کارت را ثبت کن."}</span>}
            </div>
            {d.practice && <En block className="week-q">{d.practice.question}</En>}
          </div>
          {d.minutes > 0 && <span className="muted small">{fa(d.minutes)} دقیقه</span>}
        </li>
      ))}
    </ol>
  );
}
