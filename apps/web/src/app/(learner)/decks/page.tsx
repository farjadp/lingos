"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { hide } from "@/lib/content";
import { db } from "@/lib/db";
import { addCard, ensureDeck } from "@/lib/cards";
import { dateLabel, fa, matches, ROWS, type Card } from "@lingos/core";
import En from "@/components/En";
import { Fold, More, Search } from "@/components/List";
import VoiceInput from "@/components/VoiceInput";

function Cards({ cards, onRemove }: { cards: Card[]; onRemove: (id: string) => void }) {
  const [rows, setRows] = useState(ROWS);
  if (cards.length === 0) return <p className="muted section-sm">کارتی نیست.</p>;
  return (
    <>
      <ul className="list section-sm">
        {cards.slice(0, rows).map((c) => (
          <li key={c.id}>
            <div className="row between nowrap">
              <span className="grow" dir="auto"><b>{c.front}</b></span>
              <button className="btn quiet danger" aria-label={`حذف کارت ${c.back}`} onClick={() => onRemove(c.id)}>حذف</button>
            </div>
            <En block>{c.back}</En>
            <span className="muted small">{c.fsrs.state === 0 ? "هنوز مرور نشده" : `مرور بعدی: ${dateLabel(c.due)}`}</span>
          </li>
        ))}
      </ul>
      <More shown={Math.min(rows, cards.length)} total={cards.length} onMore={() => setRows(rows + ROWS)} />
    </>
  );
}

export default function Decks() {
  const data = useLiveQuery(async () => ({
    decks: await db.decks.toArray(),
    cards: await db.cards.toArray(),
  }));
  const [deckName, setDeckName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ deckId: "", front: "", back: "", example: "", fa: "" });
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(ROWS);

  if (!data) return null;
  const now = new Date().toISOString();
  const byDeck = new Map<string, Card[]>();
  for (const c of data.cards) byDeck.set(c.deckId, [...(byDeck.get(c.deckId) ?? []), c]);
  const deckId = form.deckId || data.decks[0]?.id || "";
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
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

      <details className="card">
        <summary>دستهٔ تازه</summary>
        <div className="row section-sm">
          <VoiceInput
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
      </details>

      {data.decks.length > 0 && (
        <details className="card">
          <summary>کارت تازه</summary>
          <div className="field section-sm">
            <label className="label" htmlFor="deck">دسته</label>
            <select id="deck" value={deckId} onChange={set("deckId")}>
              {data.decks.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="front">روی کارت (سؤال یا نشانه)</label>
            <VoiceInput id="front" value={form.front} onChange={set("front")} placeholder="محترمانه یک هفته مهلت بخواه" />
          </div>
          <div className="field">
            <label className="label" htmlFor="back">پشت کارت (عبارت هدف)</label>
            <VoiceInput id="back" className="en" dir="ltr" lang="en" value={form.back} onChange={set("back")} placeholder="Could we push it back a week?" />
          </div>
          <div className="field">
            <label className="label" htmlFor="example">مثال (اختیاری)</label>
            <VoiceInput id="example" className="en" dir="ltr" lang="en" value={form.example} onChange={set("example")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="fa">معنی یا یادداشت فارسی (اختیاری)</label>
            <VoiceInput id="fa" value={form.fa} onChange={set("fa")} />
          </div>
          {msg && <p className="notice small" role="status">{msg}</p>}
          <button className="btn" onClick={saveCard} disabled={!form.front.trim() || !form.back.trim()}>
            افزودن کارت
          </button>
        </details>
      )}
      {data.cards.length > ROWS && <Search id="q" label="جست‌وجو در همهٔ کارت‌ها" value={q} onChange={setQ} />}
      {q.trim() ? (
        <ul className="card folds"><li className="fold-body"><Cards key={q} cards={data.cards.filter((c) => matches(q, c.front, c.back, c.fa, c.example))} onRemove={removeCard} /></li></ul>
      ) : data.decks.length > 0 && (
        <ul className="card folds">
          {data.decks.slice(0, rows).map((d) => {
            const cards = byDeck.get(d.id) ?? [];
            const due = cards.filter((c) => c.fsrs.state !== 0 && c.due <= now).length;
            const fresh = cards.filter((c) => c.fsrs.state === 0).length;
            return (
              <Fold key={d.id} open={open === d.id} onToggle={() => setOpen(open === d.id ? null : d.id)} head={
                <span className="line two">
                  <b>{d.name}</b>
                  <span className="muted small">{fa(cards.length)} کارت · {fa(due)} آمادهٔ مرور · {fa(fresh)} تازه</span>
                </span>
              }>
                <div className="row">
                  {due + fresh > 0 && <Link className="btn" href={`/review?deck=${d.id}`}>مرور این دسته</Link>}
                  <button className="btn quiet danger" onClick={() => removeDeck(d.id, cards.length)}>حذف دسته</button>
                </div>
                <Cards cards={cards} onRemove={removeCard} />
              </Fold>
            );
          })}
        </ul>
      )}
      {!q.trim() && <More shown={Math.min(rows, data.decks.length)} total={data.decks.length} onMore={() => setRows(rows + ROWS)} />}
    </>
  );
}
