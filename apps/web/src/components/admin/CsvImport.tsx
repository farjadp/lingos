"use client";

import { cardsFromCsv, fa, type CsvCard } from "@lingos/core";
import { useState } from "react";

export default function CsvImport({ existing, onAdd }: {
  existing: { front: string; back: string }[]; onAdd: (cards: CsvCard[]) => void;
}) {
  const [text, setText] = useState("");
  const result = text.trim() ? cardsFromCsv(text, existing) : null;
  return (
    <details className="card">
      <summary>اضافه کردن از فایل CSV</summary>
      <p className="muted small">ستون‌ها به ترتیب: روی کارت، پشت کارت، مثال، معنی فارسی. خروجی متنی Anki هم خوانده می‌شود.</p>
      <input
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/plain"
        aria-label="فایل CSV"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) setText(await file.text());
        }}
      />
      <textarea dir="auto" aria-label="متن CSV" placeholder="یا متن را اینجا بچسبان" value={text} onChange={(e) => setText(e.target.value)} />
      {result && (
        <>
          <p>{fa(result.cards.length)} کارت آماده است{result.errors.length > 0 && ` و ${fa(result.errors.length)} ردیف کنار گذاشته شد`}.</p>
          {result.errors.length > 0 && (
            <ul className="small error">
              {result.errors.slice(0, 20).map((e, i) => <li key={i}>{e.line ? `ردیف ${fa(e.line)}: ` : ""}{e.message}</li>)}
            </ul>
          )}
          {result.cards.length > 0 && (
            <>
              <ul className="list small">
                {result.cards.slice(0, 5).map((c, i) => <li key={i} className="row between"><span dir="auto">{c.front}</span><span dir="auto">{c.back}</span></li>)}
              </ul>
              <button type="button" className="btn ghost" onClick={() => { onAdd(result.cards); setText(""); }}>
                گذاشتن {fa(result.cards.length)} کارت در فرم
              </button>
            </>
          )}
        </>
      )}
    </details>
  );
}
