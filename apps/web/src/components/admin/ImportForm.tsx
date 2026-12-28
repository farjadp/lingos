"use client";

import { fa } from "@lingos/core";
import { useState } from "react";
import { importAction } from "@/app/admin/actions";
import type { ImportReport } from "@/server/content";

export default function ImportForm() {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(t: string, apply: boolean) {
    setBusy(true);
    setError("");
    try {
      const r = await importAction(t, apply);
      setReport(r);
      setDone(apply && r.errors.length === 0);
    } catch {
      setError("انجام نشد. شاید فایل از ۴ مگابایت بزرگ‌تر است یا ورودت تمام شده.");
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>ورودی</h2>
      <p>اول نتیجه را می‌بینی، بعد تأیید می‌کنی. چیزی حذف نمی‌شود. اگر حتی یک مورد خراب باشد، هیچ‌چیز وارد نمی‌شود.</p>
      <input type="file" accept=".json,application/json" aria-label="فایل محتوا" disabled={busy} onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        const t = await file.text();
        setText(t);
        setName(file.name);
        await run(t, false);
      }} />
      {error && <p className="error" role="alert">{error}</p>}
      {report && (
        <div className="section-sm" role="status">
          <p><b dir="auto">{name}</b>: {fa(report.added)} تازه، {fa(report.changed)} تغییرکرده، {fa(report.same)} بدون تغییر.</p>
          {report.errors.length > 0 ? (
            <ul className="error small">{report.errors.slice(0, 30).map((e, i) => <li key={i}><span dir="auto">{e.item}</span>: {e.message}</li>)}</ul>
          ) : done ? (
            <p><b>وارد شد.</b> هر تغییر در تاریخچه هست.</p>
          ) : report.added + report.changed > 0 ? (
            <button className="btn" disabled={busy} onClick={() => run(text, true)}>وارد کردن {fa(report.added + report.changed)} مورد</button>
          ) : <p>چیزی برای وارد کردن نیست.</p>}
        </div>
      )}
    </div>
  );
}
