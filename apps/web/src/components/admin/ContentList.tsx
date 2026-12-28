"use client";

import { fa, type ContentKind } from "@lingos/core";
import Link from "next/link";
import { useState } from "react";
import { bulkAction } from "@/app/admin/actions";

export interface ListRow { id: string; title: string; note: string; topic?: string; published: boolean }

/** Rows with checkboxes. The actions show up when something is chosen. */
export default function ContentList({ kind, rows, topics, from }: { kind: ContentKind; rows: ListRow[]; topics: string[]; from: string }) {
  const [on, setOn] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = on.filter((id) => rows.some((r) => r.id === id));

  async function run(change: Parameters<typeof bulkAction>[2]) {
    setBusy(true);
    try {
      setNote(`${fa(await bulkAction(kind, chosen, change))} مورد تغییر کرد. در تاریخچه می‌ماند.`);
      setOn([]);
    } catch {
      setNote("انجام نشد. اتصال یا ورودت قطع شده است.");
    }
    setBusy(false);
  }

  return (
    <>
      <div className="row between section-sm">
        <label className="row small">
          <input type="checkbox" checked={chosen.length === rows.length} onChange={(e) => setOn(e.target.checked ? rows.map((r) => r.id) : [])} />
          انتخاب همهٔ این صفحه
        </label>
        <span role="status" className="small">{note}</span>
      </div>
      <ul className="card folds">
        {rows.map((r) => (
          <li key={r.id} className="fold pick">
            <input type="checkbox" aria-label={`انتخاب ${r.title}`} checked={on.includes(r.id)}
              onChange={(e) => setOn(e.target.checked ? [...on, r.id] : on.filter((x) => x !== r.id))} />
            <Link href={`/admin/content/${kind}/${r.id}${from ? `?from=${encodeURIComponent(from)}` : ""}`} className="line two">
              <b dir="auto">{r.title}</b>
              <span className="muted small">{[r.note, r.topic].filter(Boolean).join(" · ")}</span>
            </Link>
            {!r.published && <span className="tag">پیش‌نویس</span>}
          </li>
        ))}
      </ul>
      {chosen.length > 0 && (
        <div className="savebar">
          <b className="small">{fa(chosen.length)} مورد</b>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => run({ status: "published" })}>انتشار</button>
            <button className="btn ghost" disabled={busy} onClick={() => run({ status: "draft" })}>برداشتن از انتشار</button>
          </div>
          {kind === "word" && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); run({ topic }); }}>
              <input type="text" list="topics" className="short" aria-label="موضوع" placeholder="موضوع" maxLength={60} value={topic} onChange={(e) => setTopic(e.target.value)} />
              <datalist id="topics">{topics.map((t) => <option key={t} value={t} />)}</datalist>
              <button className="btn ghost" disabled={busy || !topic.trim()}>گذاشتن موضوع</button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
