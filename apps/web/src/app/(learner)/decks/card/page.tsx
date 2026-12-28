"use client";

import {
  CARD_KIND_FA, CARD_KINDS, cardLabel, cardTags, draftCards, fa, normalize, parseTags, plainText, uid,
  type Card, type CardKind, type CardMedia, type Mark, type Media,
} from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Bold, Highlighter, Image as ImageIcon, Italic, LoaderCircle, Mic, Pin, RemoveFormatting, Square, Underline, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Rich } from "@/components/CardText";
import { Chips, useKept } from "@/components/List";
import RichInput, { markOn, toggleMark } from "@/components/RichInput";
import VoiceInput from "@/components/VoiceInput";
import { changeCard, ensureDeck, saveCards } from "@/lib/cards";
import { db } from "@/lib/db";
import { shrink } from "@/lib/image";
import { canVoice, useVoice } from "@/lib/voice";

type Name = "front" | "back";
type Picture = Media & Pick<CardMedia, "side">;
const NEW_DECK = "+";
const TOOLS = [["b", "پررنگ", Bold], ["i", "کج", Italic], ["u", "زیرخط", Underline], ["h", "هایلایت", Highlighter]] as const;

function Editor({ card, pictures: had, decks, deck }: { card?: Card; pictures: Picture[]; decks: { id: string; name: string }[]; deck: string | null }) {
  const router = useRouter();
  // Deck, type, tags and pinned fields stay for the next card, so ten cards in a row are quick.
  const [kept, keep] = useKept("card", { kind: "basic" as CardKind, deck: "", tags: "", pins: [] as string[], front: "", back: "" });
  const pinned = (n: string) => !card && kept.pins.includes(n);
  const [text, setText] = useState({
    front: card?.front ?? (pinned("front") ? kept.front : ""), back: card?.back ?? (pinned("back") ? kept.back : ""),
    example: card?.example ?? "", fa: card?.fa ?? "",
  });
  const [tags, setTags] = useState(card ? (card.tags ?? []).join("، ") : kept.tags);
  const wanted = card?.deckId ?? deck ?? kept.deck;
  const [deckId, setDeckId] = useState(decks.some((d) => d.id === wanted) ? wanted : decks[0]?.id ?? NEW_DECK);
  const [deckName, setDeckName] = useState("");
  const [pictures, setPictures] = useState<Picture[]>(had);
  const [active, setActive] = useState<Name>("front");
  const [on, setOn] = useState<Mark[]>([]);
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const kind = card ? "basic" : kept.kind;
  const cloze = kind === "cloze";
  const at: Name = cloze ? "front" : active;

  const all = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const known = cardTags(all).slice(0, 8);
  const chosen = parseTags(tags);
  const recent = all.filter((c) => c.source === "manual").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const front = normalize(plainText(text.front));
  const twin = front && !cloze ? all.find((c) => c.id !== card?.id && normalize(plainText(c.front)) === front) : undefined;
  const cards = draftCards({ kind, front: text.front, back: text.back, media: pictures.filter((p) => !cloze || p.side === "front").map(({ id, side }) => ({ id, side })) });
  const ready = cards.length > 0 && (deckId !== NEW_DECK || deckName.trim() !== "") && !busy;

  const write = (n: keyof typeof text, v: string) => {
    setText((o) => ({ ...o, [n]: v }));
    setMsg("");
  };
  // Speech goes to the field it started in: `start` keeps the `at` of its own moment.
  const voice = useVoice(text[at], (t) => write(at, t));

  useEffect(() => {
    const look = () => document.activeElement?.classList.contains("richbox") && setOn(TOOLS.map(([m]) => m).filter(markOn));
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  const format = (m: Mark) => {
    document.getElementById(at)?.focus();
    toggleMark(m);
    setOn(TOOLS.map(([k]) => k).filter(markOn));
  };
  const blank = () => {
    document.getElementById("front")?.focus();
    const part = getSelection()?.toString() ?? "";
    if (part.trim()) document.execCommand("insertText", false, part.replace(/^(\s*)([\s\S]*?)(\s*)$/, "$1{{$2}}$3"));
    else setMsg("اول کلمه یا عبارتی را که باید پنهان شود انتخاب کن.");
  };
  async function addPicture(f?: File) {
    if (!f) return;
    setFail("");
    try {
      const data = await shrink(f, 800);
      setPictures((l) => [...l, { id: uid(), data, side: at }]);
    } catch {
      setFail("این فایل عکس نیست یا خوانده نشد.");
    }
  }

  async function save() {
    if (!ready) return;
    setBusy(true);
    setFail("");
    try {
      const to = deckId === NEW_DECK ? await ensureDeck(deckName) : deckId;
      const used = new Set(cards.flatMap((c) => c.media ?? []).map((m) => m.id));
      const media = pictures.filter((p) => used.has(p.id)).map(({ id, data }) => ({ id, data }));
      const extra = { example: text.example.trim() || undefined, fa: text.fa.trim() || undefined, tags: chosen.length ? chosen : undefined };
      if (card) {
        await changeCard(card.id, { ...cards[0], ...extra, deckId: to }, media);
        return history.length > 1 ? router.back() : router.push("/decks");
      }
      const added = await saveCards(to, cards, extra, media);
      if (!added) return setMsg("همین کارت در این دسته هست.");
      setMsg(`${added > 1 ? `${fa(added)} کارت` : "کارت"} اضافه شد و آمادهٔ اولین مرور است.`);
      setText({ front: pinned("front") ? text.front : "", back: pinned("back") ? text.back : "", example: "", fa: "" });
      setPictures(pictures.filter((p) => pinned(p.side)).map((p) => ({ ...p, id: uid() })));
      setDeckId(to);
      setDeckName("");
      keep({ deck: to, tags, front: text.front, back: text.back });
      document.getElementById(pinned("front") && !cloze ? "back" : "front")?.focus();
    } catch {
      setFail("کارت ذخیره نشد. متن همین‌جا مانده است.");
    } finally {
      setBusy(false);
    }
  }

  const field = (n: Name, label: string) => (
    <div className="field">
      <div className="row between nowrap">
        <span className="label" id={`${n}-label`}>{label}</span>
        {!card && (
          <button type="button" className="tool small" aria-pressed={pinned(n)} aria-label={`نگه‌داشتن ${label} برای کارت بعدی`} title="برای کارت بعدی بماند"
            onClick={() => keep({ pins: pinned(n) ? kept.pins.filter((x) => x !== n) : [...kept.pins, n] })}><Pin size={16} aria-hidden /></button>
        )}
      </div>
      <RichInput id={n} labelledBy={`${n}-label`} value={text[n]} readOnly={voice.state !== ""} onChange={(v) => write(n, v)} onFocus={() => setActive(n)} onImage={addPicture} />
      <div className="thumbs">
        {pictures.filter((p) => p.side === n).map((p) => (
          <span key={p.id}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from this device */}
            <img src={p.data} alt="تصویر کارت" />
            <button type="button" aria-label="برداشتن تصویر" onClick={() => setPictures(pictures.filter((x) => x.id !== p.id))}><X size={16} aria-hidden /></button>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); save(); }}
      onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }}>
      <h1>{card ? "ویرایش کارت" : "کارت تازه"}</h1>
      {!card && (
        <>
          <div className="filters"><Chips label="نوع کارت" value={kind} onChange={(k) => { keep({ kind: k }); setActive("front"); }} options={CARD_KINDS.map((v) => ({ v, t: CARD_KIND_FA[v].name }))} /></div>
          <p className="muted small">{CARD_KIND_FA[kind].about}</p>
        </>
      )}
      <div className="card">
        <div className="field">
          <label className="label" htmlFor="deck">دسته</label>
          <select id="deck" value={deckId} onChange={(e) => setDeckId(e.target.value)}>
            {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            <option value={NEW_DECK}>دستهٔ تازه…</option>
          </select>
          {deckId === NEW_DECK && <div className="section-sm"><VoiceInput aria-label="نام دستهٔ تازه" placeholder="مثلاً: گزارش مدیریتی" value={deckName} onChange={(e) => setDeckName(e.target.value)} /></div>}
        </div>

        <div className="tools" role="toolbar" aria-label="ابزار متن" onMouseDown={(e) => e.preventDefault()}>
          {TOOLS.map(([m, label, Icon]) => (
            <button key={m} type="button" className="tool" aria-label={label} title={label} aria-pressed={on.includes(m)} onClick={() => format(m)}><Icon size={20} aria-hidden /></button>
          ))}
          <button type="button" className="tool" aria-label="پاک کردن قالب" title="پاک کردن قالب" onClick={() => write(at, plainText(text[at]))}><RemoveFormatting size={20} aria-hidden /></button>
          <i aria-hidden />
          <button type="button" className="tool" aria-label="افزودن تصویر" title="افزودن تصویر" onClick={() => file.current?.click()}><ImageIcon size={20} aria-hidden /></button>
          {canVoice() && (["fa", "en"] as const).map((l) => {
            const mine = voice.lang === l && voice.state !== "";
            return (
              <button key={l} type="button" className={`tool ${mine && voice.state === "on" ? "recording" : ""}`} disabled={voice.state === "busy" || (voice.state === "on" && !mine)}
                aria-label={mine && voice.state === "on" ? "پایان ضبط" : l === "fa" ? "با صدا بگو، فارسی" : "با صدا بگو، انگلیسی"} onClick={() => voice.start(l)}>
                {mine && voice.state === "busy" ? <LoaderCircle size={20} className="spin" aria-hidden /> : mine ? <Square size={16} fill="currentColor" aria-hidden /> : <Mic size={20} aria-hidden />}
                <small>{l === "fa" ? "فا" : "EN"}</small>
              </button>
            );
          })}
          {cloze && <button type="button" className="tool wide" onClick={blank}><b dir="ltr">[…]</b> جای خالی</button>}
        </div>
        <input ref={file} type="file" accept="image/*" hidden aria-label="تصویر کارت" onChange={(e) => { addPicture(e.target.files?.[0]); e.target.value = ""; }} />
        {voice.state !== "" && <p className="small muted" role="status">{voice.state === "busy" ? "در حال نوشتن حرف تو…" : voice.live ? "می‌شنوم. سرویس خود مرورگر صدا را متن می‌کند." : "ضبط می‌شود. بعد از پایان، سرور خودت آن را متن می‌کند."}</p>}
        {voice.error && <p className="error" role="alert">{voice.error}</p>}

        {field("front", cloze ? "جمله" : "روی کارت")}
        {twin && <p className="small error" role="status">کارتی با همین رو داری: <Link href={`/decks/card?id=${twin.id}`}>{plainText(twin.back) || "بازش کن"}</Link></p>}
        {!cloze && field("back", "پشت کارت")}

        <details open={!!card && !!(text.example || text.fa)}>
          <summary>مثال و یادداشت</summary>
          <div className="field section-sm">
            <label className="label" htmlFor="example">مثال</label>
            <VoiceInput id="example" className="en" dir="ltr" lang="en" value={text.example} onChange={(e) => write("example", e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="fa">معنی یا یادداشت فارسی</label>
            <VoiceInput id="fa" value={text.fa} onChange={(e) => write("fa", e.target.value)} />
          </div>
        </details>

        <div className="field section-sm">
          <label className="label" htmlFor="tags">برچسب‌ها</label>
          <VoiceInput id="tags" autoComplete="off" placeholder="با ویرگول جدا کن: جلسه، گزارش" value={tags} onChange={(e) => setTags(e.target.value)} />
          {known.some((t) => !chosen.includes(t)) && (
            <div className="chips section-sm">
              {known.filter((t) => !chosen.includes(t)).map((t) => <button key={t} type="button" className="chip" onClick={() => setTags([...chosen, t].join("، "))}>#{t}</button>)}
            </div>
          )}
        </div>

        {kind !== "basic" && cards.length > 0 && (
          <div className="preview" aria-label="پیش‌نمایش">
            <p className="muted small">{fa(cards.length)} کارت ساخته می‌شود:</p>
            {cards.map((c, i) => <div key={i} className="pair"><Rich>{c.front || cardLabel(c)}</Rich><Rich>{c.back || "تصویر"}</Rich></div>)}
          </div>
        )}
        {fail && <p className="notice" role="alert">{fail}</p>}
        <p className="small" role="status">{msg}</p>
        <div className="row">
          <button className="btn" disabled={!ready} title="Ctrl یا ⌘ + Enter">{card ? "ذخیرهٔ تغییر" : cards.length > 1 ? `افزودن ${fa(cards.length)} کارت` : "افزودن کارت"}</button>
          <button type="button" className="btn quiet" onClick={() => (history.length > 1 ? router.back() : router.push("/decks"))}>{card ? "انصراف" : "بستن"}</button>
        </div>
      </div>
      {!card && recent.length > 0 && (
        <details className="card">
          <summary>آخرین کارت‌هایی که ساختی</summary>
          <ul className="list section-sm">
            {recent.map((c) => <li key={c.id}><div className="row between nowrap"><Rich className="grow">{c.front || cardLabel(c)}</Rich><Link className="btn quiet" href={`/decks/card?id=${c.id}`}>ویرایش</Link></div></li>)}
          </ul>
        </details>
      )}
    </form>
  );
}

function Load() {
  const params = useSearchParams();
  const id = params.get("id");
  const [data, setData] = useState<{ id: string | null; card?: Card; decks: { id: string; name: string }[]; pictures: Picture[] } | null>(null);
  // Read once: a change somewhere else must not replace what is being typed.
  useEffect(() => {
    let live = true;
    (async () => {
      const [card, decks] = await Promise.all([id ? db.cards.get(id) : undefined, db.decks.toArray()]);
      const rows = await db.media.bulkGet((card?.media ?? []).map((m) => m.id));
      const pictures = (card?.media ?? []).flatMap((m, i) => (rows[i] ? [{ ...rows[i], side: m.side }] : []));
      if (live) setData({ id, card, decks, pictures });
    })();
    return () => void (live = false);
  }, [id]);
  if (!data || data.id !== id) return null;
  if (id && !data.card) return <div className="card"><h1>این کارت پیدا نشد</h1><Link className="btn" href="/decks">دسته‌ها</Link></div>;
  return <Editor key={id ?? "new"} {...data} deck={params.get("deck")} />;
}

export default function Page() {
  return <Suspense><Load /></Suspense>;
}
