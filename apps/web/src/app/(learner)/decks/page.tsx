"use client";

import { Link } from "@/lib/nav";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ask } from "@/lib/ask";
import { db } from "@/lib/db";
import { ensureDeck, removeCard, removeDeck } from "@/lib/cards";
import { cardLabel, cardSearch, cardTags, dateLabel, fa, matches, mediaLabel, plainText, ROWS, type Card } from "@lingos/core";
import { Plus } from "lucide-react";
import { Rich } from "@/components/CardText";
import { Chips, Fold, More, Search } from "@/components/List";
import VoiceInput from "@/components/VoiceInput";

async function askRemoveCard(id: string) {
  if (await ask({ title: "این کارت حذف شود؟", text: "سابقهٔ مرورش هم حذف می‌شود.", yes: "حذف کن", danger: true })) await removeCard(id);
}
async function askRemoveDeck(id: string, cards: number) {
  if (await ask({ title: "این دسته حذف شود؟", text: `${fa(cards)} کارت و سابقهٔ مرورشان هم حذف می‌شود.`, yes: "حذف کن", danger: true })) await removeDeck(id);
}

function Cards({ cards }: { cards: Card[] }) {
  const [rows, setRows] = useState(ROWS);
  if (cards.length === 0) return <p className="muted section-sm">کارتی نیست.</p>;
  return (
    <>
      <ul className="list section-sm">
        {cards.slice(0, rows).map((c) => (
          <li key={c.id}>
            <div className="row between nowrap">
              <div className="grow"><b><Rich>{c.front || cardLabel(c)}</Rich></b></div>
              <Link className="btn quiet" aria-label={`ویرایش کارت ${plainText(c.back)}`} href={`/decks/card?id=${c.id}`}>ویرایش</Link>
              <button className="btn quiet danger" aria-label={`حذف کارت ${plainText(c.back)}`} onClick={() => askRemoveCard(c.id)}>حذف</button>
            </div>
            <Rich>{c.back || mediaLabel(c.media, "back")}</Rich>
            <span className="muted small">{c.fsrs.state === 0 ? "هنوز مرور نشده" : `مرور بعدی: ${dateLabel(c.due)}`}{c.tags?.length ? ` · ${c.tags.map((t) => `#${t}`).join(" ")}` : ""}</span>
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
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(ROWS);

  if (!data) return null;
  const now = new Date().toISOString();
  const tags = cardTags(data.cards).slice(0, 8);
  const byDeck = new Map<string, Card[]>();
  for (const c of data.cards) byDeck.set(c.deckId, [...(byDeck.get(c.deckId) ?? []), c]);
  return (
    <>
      <div className="row between">
        <h1>دسته‌ها</h1>
        <Link className="btn" href="/decks/card"><Plus size={18} aria-hidden />کارت تازه</Link>
      </div>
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

      {(data.cards.length > ROWS || tags.length > 0) && <Search id="q" label="جست‌وجو در همهٔ کارت‌ها" value={q} onChange={setQ} />}
      {tags.length > 0 && <div className="filters"><Chips label="برچسب" value={q} onChange={setQ} options={[{ v: "", t: "همه" }, ...tags.map((t) => ({ v: t, t: `#${t}` }))]} /></div>}
      {q.trim() ? (
        <ul className="card folds"><li className="fold-body"><Cards key={q} cards={data.cards.filter((c) => matches(q, ...cardSearch(c)))} /></li></ul>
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
                  <Link className="btn ghost" href={`/decks/card?deck=${d.id}`}>کارت تازه</Link>
                  <button className="btn quiet danger" onClick={() => askRemoveDeck(d.id, cards.length)}>حذف دسته</button>
                </div>
                <Cards cards={cards} />
              </Fold>
            );
          })}
        </ul>
      )}
      {!q.trim() && <More shown={Math.min(rows, data.decks.length)} total={data.decks.length} onMore={() => setRows(rows + ROWS)} />}
    </>
  );
}
