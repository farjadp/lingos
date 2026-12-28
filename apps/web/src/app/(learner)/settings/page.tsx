"use client";

import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { countRows, dateLabel, fa, NEW_PER_DAY_OPTIONS, parseBackup } from "@lingos/core";
import AccessKey from "@/components/AccessKey";
import { exportAll, restoreAll, wipeAll } from "@/lib/backup";
import { showHiddenAgain } from "@/lib/content";
import { getPerDay, setPerDay } from "@/lib/plan";

export default function Settings() {
  const counts = useLiveQuery(async () => ({
    cards: await db.cards.count(),
    reviews: await db.reviews.count(),
    situations: await db.situations.count(),
    attempts: await db.attempts.count(),
    errors: await db.errors.count(),
    chats: await db.chats.count(),
    hidden: ((await db.meta.get("hidden"))?.value as string[] | undefined)?.length ?? 0,
    perDay: await getPerDay(),
    lastExport: (await db.meta.get("lastExport"))?.value as string | undefined,
  }));
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");

  if (!counts) return null;

  async function doExport() {
    const dump = await exportAll();
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lingos-backup-${dump.exportedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    await db.meta.put({ key: "lastExport", value: dump.exportedAt });
    setMsg("فایل پشتیبان ساخته شد. آن را جایی بیرون از این مرورگر نگه دار.");
  }

  async function doImport(f: File) {
    try {
      const dump = parseBackup(await f.text());
      const c = countRows(dump);
      const ok = confirm(
        `این فایل ${fa(c.cards)} کارت، ${fa(c.reviews)} مرور، ${fa(c.situations)} موقعیت و ${fa(c.attempts)} پاسخ دارد. همهٔ دادهٔ فعلی این مرورگر با آن جایگزین می‌شود. ادامه بدهم؟`,
      );
      if (!ok) return;
      await restoreAll(dump);
      setMsg("بازیابی انجام شد.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "بازیابی انجام نشد. دادهٔ فعلی تغییر نکرد.");
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  async function doWipe() {
    const ok = confirm(
      `${fa(counts!.cards)} کارت، ${fa(counts!.reviews)} مرور، ${fa(counts!.situations)} موقعیت و ${fa(counts!.attempts)} پاسخ از این مرورگر پاک می‌شود و برنمی‌گردد. فایل‌های پشتیبان قبلی تغییر نمی‌کنند. پاک شود؟`,
    );
    if (!ok) return;
    await wipeAll();
    setMsg("همه چیز از این مرورگر پاک شد.");
  }

  return (
    <>
      <h1>تنظیمات و داده</h1>
      <p className="lead">
        کارت‌ها، جواب‌ها و گفت‌وگوهایت فقط در همین مرورگر ذخیره می‌شوند. متن یا عکس فقط
        وقتی برای هوش مصنوعی می‌رود که خودت دکمه‌اش را بزنی.
      </p>

      <section className="card">
        <h2>اندازهٔ هر روز</h2>
        <p className="muted">روزی چند واژه و کارت تازه ببینی؟ کارت‌های قبلی همیشه سر وقت می‌آیند، پس عدد بزرگ یعنی مرور بیشتر در هفته‌های بعد.</p>
        <div className="chips" role="group" aria-label="تعداد تازه در روز">
          {NEW_PER_DAY_OPTIONS.map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={n === counts.perDay} onClick={() => setPerDay(n)}>{fa(n)}</button>
          ))}
        </div>
      </section>

      <div className="notice small">
        اگر دادهٔ سایت را در مرورگر پاک کنی، کارت‌ها و تاریخچه هم پاک می‌شوند. پیش از
        استفادهٔ جدی، یک بار پشتیبان بگیر و بازیابی را امتحان کن.
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}

      <section className="card">
        <h2>پشتیبان</h2>
        <p className="muted">
          {fa(counts.cards)} کارت · {fa(counts.reviews)} مرور · {fa(counts.situations)} موقعیت ·{" "}
          {fa(counts.attempts)} پاسخ · {fa(counts.errors)} خطا · {fa(counts.chats)} گفت‌وگو
          <br />
          آخرین پشتیبان: {counts.lastExport ? dateLabel(counts.lastExport) : "هنوز نگرفته‌ای"}
        </p>
        <div className="row">
          <button className="btn" onClick={doExport}>
            گرفتن فایل پشتیبان
          </button>
          <button className="btn ghost" onClick={() => file.current?.click()}>
            بازیابی از فایل
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])}
          />
        </div>
      </section>

      <AccessKey />

      {counts.hidden > 0 && (
        <section className="card">
          <h2>محتوای آماده</h2>
          <p className="muted">{fa(counts.hidden)} مورد آماده را حذف کرده‌ای و دیگر نمی‌آید.</p>
          <button className="btn ghost" onClick={async () => {
            await showHiddenAgain();
            setMsg("محتوای آماده برگشت.");
          }}>
            آوردن دوباره
          </button>
        </section>
      )}

      <section className="card">
        <h2>پاک کردن همه چیز</h2>
        <p className="muted">کارت‌ها، مرورها، موقعیت‌ها، پاسخ‌ها، خطاها و گفت‌وگوها از این مرورگر حذف می‌شوند.</p>
        <button className="btn ghost" onClick={doWipe}>
          پاک کردن دادهٔ این مرورگر
        </button>
      </section>
    </>
  );
}
