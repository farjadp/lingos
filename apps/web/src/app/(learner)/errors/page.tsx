"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type ErrorOccurrence } from "@/lib/db";
import { addCard, ensureDeck } from "@/lib/cards";
import { dateLabel, fa, uid } from "@lingos/core";
import En from "@/components/En";

export default function Errors() {
  const data = useLiveQuery(async () => ({
    errors: await db.errors.toArray(),
    occ: await db.occurrences.toArray(),
  }));
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  const [nw, setNw] = useState({ title: "", reason: "", original: "", corrected: "" });

  if (!data) return null;
  const sorted = [...data.errors].sort(
    (a, b) =>
      data.occ.filter((o) => o.errorId === b.id).length -
      data.occ.filter((o) => o.errorId === a.id).length,
  );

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

  async function removePattern(id: string, n: number) {
    if (!confirm(`این خطا و ${fa(n)} نمونه‌اش حذف شود؟`)) return;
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

      {sorted.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            هنوز خطایی ثبت نکرده‌ای. در پایان هر تمرین می‌توانی خطای تکراری‌ات را نام
            بگذاری، یا از فرم پایین دستی اضافه کنی.
          </p>
        </div>
      )}

      {sorted.map((e) => {
        const items = data.occ.filter((o) => o.errorId === e.id);
        return (
          <section className="card" key={e.id}>
            <div className="row between">
              <h2 style={{ margin: 0 }}>{e.title}</h2>
              <div className="row">
                <span className={`tag ${items.length > 1 ? "red" : ""}`}>
                  {fa(items.length)} بار
                </span>
                <button className="btn quiet danger" onClick={() => removePattern(e.id, items.length)}>
                  حذف
                </button>
              </div>
            </div>
            {e.reason && <p className="muted">{e.reason}</p>}
            <ul className="list" style={{ marginTop: 16 }}>
              {items.map((o) => (
                <li key={o.id}>
                  <span className="label">{dateLabel(o.createdAt)}</span>
                  <div className="compare">
                    <En block className="quote">{o.original}</En>
                    {editing === o.id ? (
                      <textarea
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
                    <button className="btn quiet danger" onClick={() => db.occurrences.delete(o.id)}>
                      حذف نمونه
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="card">
        <h2>افزودن دستی</h2>
        <div className="field">
          <label className="label" htmlFor="t">نام خطا</label>
          <input id="t" type="text" list="known" value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} placeholder="مثلاً: حذف a/the" />
          <datalist id="known">
            {data.errors.map((e) => <option key={e.id} value={e.title} />)}
          </datalist>
        </div>
        <div className="field">
          <label className="label" htmlFor="r">چرا اشتباه است؟ (اختیاری)</label>
          <input id="r" type="text" value={nw.reason} onChange={(e) => setNw({ ...nw, reason: e.target.value })} />
        </div>
        <div className="field">
          <label className="label" htmlFor="o">جملهٔ اصلی</label>
          <input id="o" type="text" className="en" dir="ltr" lang="en" value={nw.original} onChange={(e) => setNw({ ...nw, original: e.target.value })} placeholder="We need more one week." />
        </div>
        <div className="field">
          <label className="label" htmlFor="c">صورت درست</label>
          <input id="c" type="text" className="en" dir="ltr" lang="en" value={nw.corrected} onChange={(e) => setNw({ ...nw, corrected: e.target.value })} placeholder="We need one more week." />
        </div>
        <button className="btn" onClick={addManual} disabled={!nw.title.trim() || !nw.original.trim() || !nw.corrected.trim()}>
          ثبت خطا
        </button>
      </section>
    </>
  );
}
