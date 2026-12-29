"use client";

import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { countRows, dateLabel, fa, lastSyncedLine, missingLines, NEW_PER_DAY_OPTIONS, nowIso, parseBackup, SYNC_TEXT, type Dump } from "@lingos/core";
import AccessKey from "@/components/AccessKey";
import { ask } from "@/lib/ask";
import { exportAll, restoreAll, wipeAll } from "@/lib/backup";
import { showHiddenAgain } from "@/lib/content";
import { Link } from "@/lib/nav";
import { getPerDay, setPerDay } from "@/lib/plan";
import { saveJson } from "@/lib/save-file";
import { addFile, isConnected, useSync } from "@/lib/sync";
import { SYNC_HERE } from "@/lib/sync-here";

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
  const sync = useSync().status;
  const connected = sync?.connection === "connected";

  if (!counts) return null;

  /** «آخرین پشتیبان» changes only when the file is really there: the browser says so, or the learner has seen it. */
  async function doExport() {
    setMsg("");
    const name = `lingos-backup-${nowIso().slice(0, 10)}.json`;
    let at = "";
    try {
      const saved = await saveJson(name, async () => {
        const dump = await exportAll();
        at = dump.exportedAt;
        return JSON.stringify(dump, null, 2);
      });
      if (saved === "cancelled") return setMsg("پشتیبان گرفته نشد.");
      const seen = saved === "saved" || (await ask({
        title: "فایل پشتیبان را دیدی؟", yes: "بله، آنجاست",
        text: `این مرورگر نمی‌گوید فایل ذخیره شد یا نه. در پوشهٔ دانلودها دنبال ${name} بگرد.`,
      }));
      if (!seen) return setMsg("این بار به عنوان پشتیبان ثبت نشد. اگر فایل را پیدا نکردی، دوباره بگیر.");
      await db.meta.put({ key: "lastExport", value: at });
      setMsg("پشتیبان ذخیره شد. آن را جایی بیرون از این مرورگر نگه دار.");
    } catch {
      setMsg("پشتیبان ذخیره نشد. جای دیگری را انتخاب کن یا دوباره امتحان کن.");
    }
  }

  async function doImport(f: File) {
    setMsg("");
    try {
      let dump: Dump;
      try {
        dump = parseBackup(await f.text());
      } catch (e) {
        return setMsg(e instanceof Error ? e.message : "این فایل خوانده نشد.");
      }
      if (await isConnected()) {
        const t = SYNC_TEXT.backup;
        if (!(await ask({ title: t.title, text: t.text, yes: t.yes }))) return;
        const q = SYNC_TEXT.question;
        const how = await addFile(dump, async (gone) => {
          const lines = missingLines(gone).join("، ");
          if (await ask({ title: t.askTitle, text: `${t.askText} ${lines}`, yes: q.restore, no: t.askNo })) return "restore";
          if (await ask({ title: q.askTitle, text: `${lines}. ${q.removeHelp}`, yes: q.askYes, danger: true })) return "delete";
        });
        return setMsg({ joined: t.done, cancelled: t.cancelled, no_network: t.noNetwork, failed: t.failed }[how]);
      }
      const c = countRows(dump);
      const yes = await ask({
        title: "دادهٔ فعلی با این فایل جایگزین شود؟", yes: "جایگزین کن", danger: true,
        text: `این فایل ${fa(c.cards)} کارت، ${fa(c.reviews)} مرور، ${fa(c.situations)} موقعیت و ${fa(c.attempts)} پاسخ دارد. همهٔ دادهٔ فعلی این مرورگر پاک می‌شود و این‌ها جایش می‌آیند.`,
      });
      if (!yes) return;
      await restoreAll(dump);
      setMsg("بازیابی انجام شد.");
    } catch {
      setMsg("بازیابی انجام نشد. دادهٔ فعلی تغییر نکرد.");
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  async function doShowHidden() {
    setMsg("");
    try {
      await showHiddenAgain();
      setMsg("محتوای آماده برگشت.");
    } catch {
      setMsg("محتوای آماده برنگشت و چیزی عوض نشد. دوباره امتحان کن.");
    }
  }

  async function doWipe() {
    setMsg("");
    const yes = await ask({
      title: "همه چیز از این مرورگر پاک شود؟", yes: "پاک کن", danger: true,
      text: `${fa(counts!.cards)} کارت، ${fa(counts!.reviews)} مرور، ${fa(counts!.situations)} موقعیت و ${fa(counts!.attempts)} پاسخ پاک می‌شود و برنمی‌گردد. کلیدی که وارد کرده‌ای هم پاک می‌شود، در پنجره‌های باز دیگر هم. فایل‌های پشتیبان قبلی تغییر نمی‌کنند.${connected ? ` ${SYNC_TEXT.wipe.text}` : ""}${connected && sync.codeToWrite ? ` ${SYNC_TEXT.disconnect.codeFirst}` : ""}`,
    });
    if (!yes) return;
    try {
      await wipeAll();
      setMsg("همه چیز از این مرورگر پاک شد.");
    } catch {
      setMsg("پاک نشد. دوباره امتحان کن.");
    }
  }

  return (
    <>
      <h1>تنظیمات و داده</h1>
      <p className="lead">
        {connected ? SYNC_TEXT.lead : "کارت‌ها، جواب‌ها و گفت‌وگوهایت فقط در همین مرورگر ذخیره می‌شوند. متن یا عکس فقط وقتی برای هوش مصنوعی می‌رود که خودت دکمه‌اش را بزنی."}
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

      {SYNC_HERE && (
        <section className="card">
          <h2>{SYNC_TEXT.title}</h2>
          <p className="muted">{connected ? lastSyncedLine(sync) : SYNC_TEXT.about}</p>
          <Link className="btn ghost" href="/settings/sync">{SYNC_TEXT.open}</Link>
        </section>
      )}

      <AccessKey />

      {counts.hidden > 0 && (
        <section className="card">
          <h2>محتوای آماده</h2>
          <p className="muted">{fa(counts.hidden)} مورد آماده را حذف کرده‌ای و دیگر نمی‌آید.</p>
          <button className="btn ghost" onClick={doShowHidden}>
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
