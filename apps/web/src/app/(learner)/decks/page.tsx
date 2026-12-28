"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { hide } from "@/lib/content";
import { db } from "@/lib/db";
import { addCard, ensureDeck } from "@/lib/cards";
import { dateLabel, fa } from "@lingos/core";
import En from "@/components/En";

export default function Decks() {
  const data = useLiveQuery(async () => ({
    decks: await db.decks.toArray(),
    cards: await db.cards.toArray(),
  }));
  const [deckName, setDeckName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ deckId: "", front: "", back: "", example: "", fa: "" });
  const [msg, setMsg] = useState("");

  if (!data) return null;
  const now = new Date().toISOString();
  const deckId = form.deckId || data.decks[0]?.id || "";
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function saveCard() {
    if (!deckId || !form.front.trim() || !form.back.trim()) return;
    try {
      const r = await addCard({ ...form, deckId });
      if (r === "duplicate") return setMsg("همین کارت در این دسته هست.");
      setForm({ ...form, deckId, front: "", back: "", example: "", fa: "" });
      setMsg("کارت اضافه شد و آمادهٔ اولین مرور است.");
    } catch {
      setMsg("کارت ذخیره نشد. دوباره امتحان کن.");
    }
  }

  async function removeDeck(id: string, count: number) {
    if (!confirm(`این دسته با ${fa(count)} کارت و سابقهٔ مرورشان حذف می‌شود. حذف شود؟`)) return;
    await db.transaction("rw", db.decks, db.cards, db.reviews, db.meta, async () => {
      await hide(id);
      const ids = await db.cards.where("deckId").equals(id).primaryKeys();
      await db.reviews.where("cardId").anyOf(ids).delete();
      await db.cards.bulkDelete(ids);
      await db.decks.delete(id);
    });
  }

  async function removeCard(id: string) {
    if (!confirm("این کارت و سابقهٔ مرورش حذف شود؟")) return;
    await db.transaction("rw", db.cards, db.reviews, db.meta, async () => {
      await hide(id);
      await db.reviews.where("cardId").equals(id).delete();
      await db.cards.delete(id);
    });
  }

  return (
    <>
      <h1>دسته‌ها</h1>
      <p className="lead">کارت‌هایت را بر اساس موقعیت جدا کن و هر دسته را جداگانه مرور کن.</p>

      {data.decks.map((d) => {
        const cards = data.cards.filter((c) => c.deckId === d.id);
        const due = cards.filter((c) => c.due <= now).length;
        return (
          <section className="card" key={d.id}>
            <div className="row between">
              <h2 style={{ margin: 0 }}>{d.name}</h2>
              <span className="muted small">
                {fa(cards.length)} کارت · {fa(due)} آمادهٔ مرور
              </span>
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              {due > 0 && (
                <Link className="btn" href={`/review?deck=${d.id}`}>
                  مرور این دسته
                </Link>
              )}
              <button className="btn ghost" onClick={() => setOpen(open === d.id ? null : d.id)}>
                {open === d.id ? "بستن کارت‌ها" : "دیدن کارت‌ها"}
              </button>
              <button className="btn quiet danger" onClick={() => removeDeck(d.id, cards.length)}>
                حذف دسته
              </button>
            </div>
            {open === d.id && (
              <ul className="list" style={{ marginTop: 24 }}>
                {cards.length === 0 && <li className="muted">این دسته هنوز کارتی ندارد.</li>}
                {cards.map((c) => (
                  <li key={c.id}>
                    <div className="row between">
                      <b>{c.front}</b>
                      <button className="btn quiet danger" onClick={() => removeCard(c.id)}>
                        حذف
                      </button>
                    </div>
                    <En block>{c.back}</En>
                    <span className="muted small">مرور بعدی: {dateLabel(c.due)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <section className="card">
        <h2>دستهٔ تازه</h2>
        <div className="row">
          <input
            type="text"
            style={{ flex: 1, minWidth: 200 }}
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            placeholder="مثلاً: گزارش مدیریتی"
            aria-label="نام دسته"
          />
          <button
            className="btn ghost"
            disabled={!deckName.trim()}
            onClick={async () => {
              await ensureDeck(deckName);
              setDeckName("");
            }}
          >
            ساختن دسته
          </button>
        </div>
      </section>

      {data.decks.length > 0 && (
        <section className="card">
          <h2>کارت تازه</h2>
          <div className="field">
            <label className="label" htmlFor="deck">دسته</label>
            <select id="deck" value={deckId} onChange={set("deckId")}>
              {data.decks.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="front">روی کارت (سؤال یا نشانه)</label>
            <input id="front" type="text" value={form.front} onChange={set("front")} placeholder="محترمانه یک هفته مهلت بخواه" />
          </div>
          <div className="field">
            <label className="label" htmlFor="back">پشت کارت (عبارت هدف)</label>
            <input id="back" type="text" className="en" dir="ltr" lang="en" value={form.back} onChange={set("back")} placeholder="Could we push it back a week?" />
          </div>
          <div className="field">
            <label className="label" htmlFor="example">مثال (اختیاری)</label>
            <input id="example" type="text" className="en" dir="ltr" lang="en" value={form.example} onChange={set("example")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="fa">معنی یا یادداشت فارسی (اختیاری)</label>
            <input id="fa" type="text" value={form.fa} onChange={set("fa")} />
          </div>
          {msg && <p className="notice small" role="status">{msg}</p>}
          <button className="btn" onClick={saveCard} disabled={!form.front.trim() || !form.back.trim()}>
            افزودن کارت
          </button>
        </section>
      )}
    </>
  );
}
