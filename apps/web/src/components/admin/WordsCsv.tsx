"use client";

import { fa, wordsFromCsv } from "@lingos/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importAction } from "@/app/admin/actions";

const HEAD = "headword,pos,fa,definition,example,exampleFa,topic,ipa,frequency";

/** Many words at once. They arrive as drafts, so nothing reaches the learner before a look. */
export default function WordsCsv({ titles }: { titles: string[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const r = text.trim() ? wordsFromCsv(text, titles) : null;

  async function add() {
    if (!r) return;
    setBusy(true);
    setNote("");
    try {
      const items = r.words.map((w) => ({ ...w, kind: "word", status: "draft" }));
      const out = await importAction(JSON.stringify({ format: "lingos-content", version: 1, items }), true);
      if (out.errors.length) setNote(`وارد نشد. ${out.errors[0].message}`);
      else {
        setText("");
        setNote(`${fa(out.added)} واژه پیش‌نویس شد.`);
        router.push("/admin/content/word?status=draft");
        router.refresh();
      }
    } catch {
      setNote("وارد نشد. متن همین‌جا مانده است.");
    }
    setBusy(false);
  }

  return (
    <details className="card">
      <summary>افزودن گروهی واژه (CSV)</summary>
      <p className="muted small section-sm">ردیف اول باید نام ستون‌ها باشد. سه ستون آخر اختیاری‌اند. چند معنی را با ; جدا کن. واژهٔ تکراری کنار گذاشته می‌شود و همه اول پیش‌نویس‌اند.</p>
      <p dir="ltr" className="quote small en">{HEAD}</p>
      <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" aria-label="فایل واژه‌ها" onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) setText(await file.text());
      }} />
      <textarea dir="auto" aria-label="متن واژه‌ها" placeholder="یا جدول را اینجا بچسبان" value={text} onChange={(e) => setText(e.target.value)} />
      {r && (
        <>
          <p>{fa(r.words.length)} واژه آماده است{r.errors.length > 0 && ` و ${fa(r.errors.length)} ردیف کنار گذاشته شد`}.</p>
          {r.errors.length > 0 && <ul className="small error">{r.errors.slice(0, 10).map((e, i) => <li key={i}>{e.line ? `ردیف ${fa(e.line)}: ` : ""}{e.message}</li>)}</ul>}
          {r.words.length > 0 && <button type="button" className="btn" disabled={busy} onClick={add}>وارد کردن {fa(r.words.length)} واژه</button>}
        </>
      )}
      <p role="status" className="small">{note}</p>
    </details>
  );
}
