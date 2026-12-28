"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ask } from "@/lib/ask";
import { db, type ErrorOccurrence } from "@/lib/db";
import { addCard, ensureDeck } from "@/lib/cards";
import { dateLabel, fa, matches, ROWS, uid } from "@lingos/core";
import En from "@/components/En";
import { Chips, Fold, More, Search } from "@/components/List";
import VoiceInput from "@/components/VoiceInput";

export default function Errors() {
  const data = useLiveQuery(async () => ({
    errors: await db.errors.toArray(),
    occ: await db.occurrences.toArray(),
  }));
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [by, setBy] = useState<"often" | "new">("often");
  const [rows, setRows] = useState(ROWS);
  const [open, setOpen] = useState("");
  const [all, setAll] = useState("");
  const [nw, setNw] = useState({ title: "", reason: "", original: "", corrected: "" });

  if (!data) return null;
  const occ = new Map<string, ErrorOccurrence[]>();
  for (const o of [...data.occ].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) occ.set(o.errorId, [...(occ.get(o.errorId) ?? []), o]);
  const of = (id: string) => occ.get(id) ?? [];
  const sorted = data.errors
    .filter((e) => matches(q, e.title, e.reason, ...of(e.id).flatMap((o) => [o.original, o.corrected])))
    .sort((a, b) => by === "often" ? of(b.id).length - of(a.id).length
      : (of(b.id)[0]?.createdAt ?? b.createdAt).localeCompare(of(a.id)[0]?.createdAt ?? a.createdAt));

  async function addManual() {
    const title = nw.title.trim();
    if (!title || !nw.original.trim() || !nw.corrected.trim()) return;
    await db.transaction("rw", db.errors, db.occurrences, async () => {
      let p = await db.errors.where("title").equals(title).first();
      if (!p) {
        p = { id: uid(), title, reason: nw.reason.trim(), createdAt: new Date().toISOString() };
        await db.errors.add(p);
      }
      await db.occurrences.add({
        id: uid(),
        errorId: p.id,
        original: nw.original.trim(),
        corrected: nw.corrected.trim(),
        createdAt: new Date().toISOString(),
      });
    });
    setNw({ title: "", reason: "", original: "", corrected: "" });
  }

  async function practise(o: ErrorOccurrence, title: string, reason: string) {
    const deckId = await ensureDeck("خطاهای من");
    const r = await addCard({
      deckId,
      front: o.original,
      back: o.corrected,
      fa: reason ? `${title}: ${reason}` : title,
      source: "error",
      sourceId: o.id,
    });
    setMsg(r === "added" ? "به دستهٔ «خطاهای من» اضافه شد." : "این نمونه قبلاً در مرور بود.");
  }

  async function removeExample(id: string) {
    if (await ask({ title: "این نمونه حذف شود؟", text: "خود خطا و نمونه‌های دیگرش می‌مانند.", yes: "حذف کن", danger: true })) await db.occurrences.delete(id);
  }

  async function removePattern(id: string, n: number) {
    if (!(await ask({ title: "این خطا حذف شود؟", text: `${fa(n)} نمونه‌اش هم حذف می‌شود.`, yes: "حذف کن", danger: true }))) return;
    await db.transaction("rw", db.errors, db.occurrences, async () => {
      await db.occurrences.where("errorId").equals(id).delete();
      await db.errors.delete(id);
    });
  }

  return (
    <>
      <h1>دفتر خطاها</h1>
      <p className="lead">
        خطاهایی که تکرار می‌شوند، با نمونه‌های قبلی کنار هم. از هر نمونه می‌توانی
        کارت مرور بسازی.
      </p>
      {msg && <p className="notice small" role="status">{msg}</p>}

      <details className="card">
        <summary>ثبت یک خطا</summary>
        <div className="section-sm">
        <div className="field">
          <label className="label" htmlFor="t">نام خطا</label>
          <VoiceInput id="t" list="known" value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} placeholder="مثلاً: حذف a/the" />
          <datalist id="known">
            {data.errors.map((e) => <option key={e.id} value={e.title} />)}
          </datalist>
        </div>
        <div className="field">
          <label className="label" htmlFor="r">چرا اشتباه است؟ (اختیاری)</label>
          <VoiceInput id="r" value={nw.reason} onChange={(e) => setNw({ ...nw, reason: e.target.value })} />
        </div>
        <div className="field">
          <label className="label" htmlFor="o">جملهٔ اصلی</label>
          <VoiceInput id="o" className="en" dir="ltr" lang="en" value={nw.original} onChange={(e) => setNw({ ...nw, original: e.target.value })} placeholder="We need more one week." />
        </div>
        <div className="field">
          <label className="label" htmlFor="c">صورت درست</label>
          <VoiceInput id="c" className="en" dir="ltr" lang="en" value={nw.corrected} onChange={(e) => setNw({ ...nw, corrected: e.target.value })} placeholder="We need one more week." />
        </div>
        <button className="btn" onClick={addManual} disabled={!nw.title.trim() || !nw.original.trim() || !nw.corrected.trim()}>
          ثبت خطا
        </button>
        </div>
      </details>
      {data.errors.length > 5 && <Search id="q" label="جست‌وجو در خطاها" value={q} onChange={(v) => { setQ(v); setRows(ROWS); }} />}
      {data.errors.length > 5 && <div className="filters"><Chips label="ترتیب" value={by} options={[{ v: "often", t: "پرتکرارترین" }, { v: "new", t: "تازه‌ترین" }]} onChange={setBy} /></div>}
      {q.trim() && sorted.length === 0 && <div className="card"><p className="nomargin">چیزی پیدا نشد.</p></div>}
      {data.errors.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            هنوز خطایی ثبت نکرده‌ای. در پایان هر تمرین می‌توانی خطای تکراری‌ات را نام
            بگذاری، یا از فرم بالا دستی اضافه کنی.
          </p>
        </div>
      )}

      {sorted.length > 0 && <ul className="card folds">{sorted.slice(0, rows).map((e) => {
        const items = of(e.id);
        return (
          <Fold key={e.id} open={open === e.id} onToggle={() => setOpen(open === e.id ? "" : e.id)} head={
            <>
              <span className="line two"><b>{e.title}</b>{items[0] && <En block className="muted small">{items[0].corrected}</En>}</span>
              <span className={`tag ${items.length > 1 ? "red" : ""}`}>{fa(items.length)} بار</span>
            </>
          }>
            {e.reason && <p className="muted">{e.reason}</p>}
            <ul className="list" style={{ marginTop: 16 }}>
              {items.slice(0, all === e.id ? undefined : 3).map((o) => (
                <li key={o.id}>
                  <span className="label">{dateLabel(o.createdAt)}</span>
                  <div className="compare">
                    <En block className="quote">{o.original}</En>
                    {editing === o.id ? (
                      <VoiceInput area
                        className="en"
                        dir="ltr"
                        lang="en"
                        value={draft}
                        onChange={(ev) => setDraft(ev.target.value)}
                        aria-label="صورت اصلاح‌شده"
                      />
                    ) : (
                      <En block className="quote">{o.corrected}</En>
                    )}
                  </div>
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="btn quiet" onClick={() => practise(o, e.title, e.reason)}>
                      دوباره تمرین کن
                    </button>
                    {editing === o.id ? (
                      <button
                        className="btn quiet"
                        onClick={async () => {
                          if (draft.trim()) await db.occurrences.update(o.id, { corrected: draft.trim() });
                          setEditing(null);
                        }}
                      >
                        ذخیرهٔ اصلاح
                      </button>
                    ) : (
                      <button
                        className="btn quiet"
                        onClick={() => {
                          setEditing(o.id);
                          setDraft(o.corrected);
                        }}
                      >
                        ویرایش
                      </button>
                    )}
                    <button className="btn quiet danger" onClick={() => removeExample(o.id)}>
                      حذف نمونه
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="row section-sm">
              {items.length > 3 && all !== e.id && <button className="btn ghost" onClick={() => setAll(e.id)}>همهٔ {fa(items.length)} نمونه</button>}
              <button className="btn quiet danger" onClick={() => removePattern(e.id, items.length)}>حذف این خطا</button>
            </div>
          </Fold>
        );
      })}</ul>}
      <More shown={Math.min(rows, sorted.length)} total={sorted.length} onMore={() => setRows(rows + ROWS)} />

    </>
  );
}
