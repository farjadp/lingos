"use client";

import { dayName, fa, type DayCount } from "@lingos/core";
import { useState } from "react";

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString("fa-IR", { day: "numeric", month: "long" });

/** One column a day. Time goes from right to left, like the text. Point at a day, or tap it, to read it. */
export function Days({ title, unit, data, today, empty, future }: {
  title: string; unit: string; data: DayCount[];
  /** Index of today in the data. */
  today: number; empty: string; future?: boolean;
}) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.n));
  const total = data.reduce((n, d) => n + d.n, 0);
  const name = (i: number) => (i === today ? "امروز" : i === today - 1 ? "دیروز" : i === today + 1 ? "فردا" : `${dayName(data[i].date)} ${dayMonth(data[i].date)}`);
  return (
    <section className="card chart">
      <div className="row between">
        <h2>{title}</h2>
        <span className="read" role="status">{at === null ? <><b>{fa(total)}</b> {unit} در {fa(data.length)} روز</> : <><b>{fa(data[at].n)}</b> {unit}، {name(at)}</>}</span>
      </div>
      {max === 0 ? <p className="muted nomargin">{empty}</p> : (
        <div className={`cols ${future ? "future" : ""}`} onMouseLeave={() => setAt(null)}>
          {data.map((d, i) => (
            <button key={d.date} type="button" className="col" aria-label={`${name(i)}: ${fa(d.n)} ${unit}`}
              onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}>
              <span className="plot">
                {(d.n === max && data.findIndex((x) => x.n === max) === i) && <small>{fa(d.n)}</small>}
                <i style={{ height: d.n ? `max(4px, ${(d.n / max) * 100}%)` : 0 }} />
              </span>
              <span className="tick">{i === today ? "امروز" : (data.length <= 7 || (today - i) % 2 === 0) ? fa(+new Date(d.date).toLocaleDateString("en-u-ca-persian", { day: "numeric" }).replace(/\D/g, "")) : ""}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** One whole in parts, from light to dark. The legend carries every number. */
export function Parts({ title, unit, parts }: { title: string; unit: string; parts: { label: string; n: number; tone: 1 | 2 | 3 }[] }) {
  const total = parts.reduce((n, p) => n + p.n, 0);
  return (
    <section className="card chart">
      <div className="row between"><h2>{title}</h2><span className="read"><b>{fa(total)}</b> {unit}</span></div>
      {total > 0 && (
        <div className="parts" aria-hidden>
          {parts.filter((p) => p.n > 0).map((p) => <i key={p.label} className={`tone${p.tone}`} style={{ flexGrow: p.n }} title={`${p.label}: ${fa(p.n)}`} />)}
        </div>
      )}
      <ul className="legend">{parts.map((p) => <li key={p.label}><i className={`tone${p.tone}`} aria-hidden />{p.label} <b>{fa(p.n)}</b></li>)}</ul>
    </section>
  );
}

/** Names with a bar each, longest first. */
export function Ranks({ title, rows }: { title: string; rows: { key: string; label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="card chart">
      <h2>{title}</h2>
      <ul className="ranks">
        {rows.map((r) => (
          <li key={r.key}><span dir="auto">{r.label}</span><div><i style={{ width: `${(r.n / max) * 88}%` }} aria-hidden /><b>{fa(r.n)}</b></div></li>
        ))}
      </ul>
    </section>
  );
}

/** A share of a whole, with the count in words. */
export function Meter({ label, n, of, none }: { label: string; n: number; of: number; none: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      {of === 0 ? <p className="muted small nomargin">{none}</p> : (
        <>
          <b>{fa(n)} <small>از {fa(of)}</small></b>
          <div className="meter" aria-hidden><i style={{ width: `${(n / of) * 100}%` }} /></div>
        </>
      )}
    </div>
  );
}
