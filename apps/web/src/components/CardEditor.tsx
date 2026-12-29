"use client";

import {
  CARD_KIND_FA, CARD_KINDS, cardLabel, COLORS, HIGHLIGHTS, mediaLabel, richAct, richState, cardTags, draftCards, fa, normalize, parseTags, plainText, readMyWords, sameWord, uid, wordOfCard,
  type Card, type CardKind, type CardMedia, type Media, type RichAction, type RichState, type Word,
} from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Baseline, Bold, CircleDot, FileAudio, Highlighter, Image as ImageIcon, Italic, List, ListOrdered, LoaderCircle, Mic, Pin, RemoveFormatting, Square, Subscript, Superscript, Underline, X,
} from "lucide-react";
import { Link, useRouter, useSearchParams } from "@/lib/nav";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import { Rich } from "@/components/CardText";
import En from "@/components/En";
import { useKept } from "@/components/List";
import RichInput from "@/components/RichInput";
import VoiceInput from "@/components/VoiceInput";
import { VOICE_GOES } from "@/lib/ai";
import { changeCard, ensureDeck, saveCards } from "@/lib/cards";
import { useContent } from "@/lib/content";
import { db } from "@/lib/db";
import { shrink } from "@/lib/image";
import { useUnsaved } from "@/lib/unsaved";
import { canRecord, canVoice, dataUrl, useRecorder, useVoice } from "@/lib/voice";
import { addMyWords, getMyWord, saveMyWord } from "@/lib/words";

type Name = "front" | "back";
type Picture = Media & Pick<CardMedia, "side" | "kind">;
type Kind = "word" | CardKind | "many";
const NEW_DECK = "+";
/** The deck for words. It is made with the first word. */
const WORDS = "واژه‌ها";
const WORDS_DECK = "words";
const KINDS: { v: Kind; t: string; note: string }[] = [
  { v: "word", t: "واژه", note: "معنی را می‌بینی و انگلیسی را به یاد می‌آوری. در فهرست واژه‌ها هم می‌ماند." },
  ...CARD_KINDS.map((v) => ({ v, t: CARD_KIND_FA[v].name, note: CARD_KIND_FA[v].about })),
  { v: "many", t: "چند واژه با هم", note: "یک فهرست را یک‌جا بچسبان. هر روز فقط سهم همان روز را می‌بینی." },
];
const TOOLS = [
  [["b", "پررنگ", Bold], ["i", "کج", Italic], ["u", "زیرخط", Underline]],
  [["sup", "بالانویس", Superscript], ["sub", "زیرنویس", Subscript]],
  [["ul", "فهرست نقطه‌ای", List], ["ol", "فهرست شماره‌دار", ListOrdered]],
] as const;
/** A sound this long is still small enough for the backup file. */
const MAX_SOUND = 4_000_000;

/** A list as people write it. It has no cards yet: they come with the daily number of new words. */
function Many({ words }: { words: Word[] }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const r = readMyWords(text, words);
  return (
    <div className="card">
      <div className="field">
        <label htmlFor="many">هر واژه در یک خط، بعد معنی‌اش</label>
        <textarea id="many" dir="auto" rows={8} value={text} onChange={(e) => { setText(e.target.value); setMsg(""); }}
          placeholder={"deadline: مهلت\nfollow up: پیگیری کردن - I will follow up tomorrow."} />
        <p className="muted small">مثال انگلیسی را می‌توانی بعد از یک خط تیره بنویسی. از اکسل هم می‌شود کپی کرد.</p>
      </div>
      {r.words.length > 0 && (
        <ul className="small preview">
          {r.words.slice(0, 5).map((w) => <li key={w.id}><En><b>{w.headword}</b></En> {w.fa.join("، ")}</li>)}
          {r.words.length > 5 && <li className="muted">و {fa(r.words.length - 5)} واژهٔ دیگر</li>}
        </ul>
      )}
      {r.errors.length > 0 && (
        <ul className="small error">
          {r.errors.slice(0, 5).map((e) => <li key={e.line}>خط {fa(e.line)}: {e.message}</li>)}
          {r.errors.length > 5 && <li>و {fa(r.errors.length - 5)} خط دیگر</li>}
        </ul>
      )}
      {fail && <p className="notice" role="alert">{fail}</p>}
      <p role="status" className="small">{msg}</p>
      <div className="row">
        <button className="btn" disabled={!r.words.length} onClick={async () => {
          setFail("");
          try {
            await addMyWords(r.words);
            setMsg(`${fa(r.words.length)} واژه اضافه شد. هر روز فقط سهم همان روز را می‌بینی.`);
            setText("");
          } catch {
            setFail("ذخیره نشد. متن همین‌جا مانده است.");
          }
        }}>{r.words.length ? `افزودن ${fa(r.words.length)} واژه` : "افزودن"}</button>
        <Link className="btn quiet" href="/words">{msg ? "تمام شد" : "بستن"}</Link>
      </div>
    </div>
  );
}

type Start = { card?: Card; mine?: Word; pictures: Picture[]; decks: { id: string; name: string }[] };
function Editor({ card, mine, pictures: had, decks, deck, forWord, start }: Start & { deck: string | null; forWord?: boolean; start: string }) {
  const router = useRouter();
  // Deck, type, tags and pinned fields stay for the next card, so ten cards in a row are quick.
  const [kept, keep] = useKept("card", { kind: "basic" as CardKind, deck: "", tags: "", pins: [] as string[], front: "", back: "" });
  const { word: words } = useContent();
  const edit = !!(card || mine);
  const [kind, setKind] = useState<Kind>(mine ? "word" : card ? "basic" : forWord ? "word" : kept.kind);
  const isWord = kind === "word";
  const cloze = kind === "cloze";
  const pinned = (n: string) => !edit && !isWord && kept.pins.includes(n);
  const [text, setText] = useState(() => {
    const english = /[a-z]/i.test(start);
    return {
      front: card?.front ?? mine?.fa.join("، ") ?? (pinned("front") ? kept.front : english ? "" : start),
      back: card?.back ?? mine?.headword ?? (pinned("back") ? kept.back : english ? start : ""),
      example: card?.example ?? mine?.example ?? "", fa: card?.fa ?? "",
    };
  });
  const [tags, setTags] = useState(edit ? (card?.tags ?? []).join("، ") : kept.tags);
  const [picked, setPicked] = useState(card?.deckId ?? deck ?? "");
  const deckList = [...decks, ...(decks.some((d) => d.name === WORDS) ? [] : [{ id: WORDS_DECK, name: WORDS }]), { id: NEW_DECK, name: "دستهٔ تازه…" }];
  const usual = isWord ? decks.find((d) => d.name === WORDS)?.id ?? WORDS_DECK : kept.deck;
  const deckId = [picked, usual].find((x) => deckList.some((d) => d.id === x)) ?? deckList[0].id;
  const [deckName, setDeckName] = useState("");
  const [pictures, setPictures] = useState<Picture[]>(had);
  const [active, setActive] = useState<Name>(isWord ? "back" : "front");
  const [on, setOn] = useState<RichState>([]);
  const [palette, setPalette] = useState<"" | "color" | "highlight">("");
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const soundFile = useRef<HTMLInputElement>(null);
  const at: Name = cloze ? "front" : active;
  const addSound = (data: string) => setPictures((l) => [...l, { id: uid(), data, side: at, kind: "audio" }]);
  const recorder = useRecorder(addSound);
  useUnsaved(pictures.map((p) => p.id).join() !== had.map((p) => p.id).join());

  const all = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const known = cardTags(all).slice(0, 8);
  const chosen = parseTags(tags);
  const recent = all.filter((c) => c.source === "manual").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const front = normalize(plainText(text.front));
  const twin = front && !cloze && !isWord ? all.find((c) => c.id !== card?.id && normalize(plainText(c.front)) === front) : undefined;
  const cards = kind === "many" ? [] : draftCards({ kind: isWord ? "basic" : kind, front: text.front, back: text.back, media: pictures.filter((p) => !cloze || p.side === "front").map(({ id, side, kind }) => ({ id, side, ...(kind && { kind }) })) });
  const own = isWord ? wordOfCard(text, mine?.id) : null;
  const same = isWord && plainText(text.back).trim() ? sameWord(words.filter((w) => w.id !== mine?.id), plainText(text.back)) : undefined;
  const ready = !recorder.on && cards.length > 0 && (!isWord || (!!own && !same)) && (deckId !== NEW_DECK || deckName.trim() !== "") && !busy;

  const write = (n: keyof typeof text, v: string) => {
    setText((o) => ({ ...o, [n]: v }));
    setMsg("");
  };
  // Speech goes to the field it started in: `start` keeps the `at` of its own moment.
  const voice = useVoice(text[at], (t) => write(at, t));

  useEffect(() => {
    const look = () => document.activeElement?.classList.contains("richbox") && setOn(richState());
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  const act = (a: RichAction) => {
    if (!richAct(document.getElementById(at)!, a)) return setMsg("اول کلمه یا عبارتی را که باید پنهان شود انتخاب کن.");
    setPalette("");
    setOn(richState());
  };
  async function addFile(f?: File) {
    if (!f || !f.type.startsWith("audio/")) return addPicture(f);
    setFail("");
    if (f.size > MAX_SOUND) return setFail("این فایل صدا بزرگ است. حداکثر ۴ مگابایت انتخاب کن.");
    addSound(await dataUrl(f));
  }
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
      const to = deckId === NEW_DECK ? await ensureDeck(deckName) : deckId === WORDS_DECK ? await ensureDeck(WORDS) : deckId;
      const used = new Set(cards.flatMap((c) => c.media ?? []).map((m) => m.id));
      const media = pictures.filter((p) => used.has(p.id)).map(({ id, data }) => ({ id, data }));
      const extra = { example: text.example.trim() || undefined, fa: text.fa.trim() || undefined, tags: chosen.length ? chosen : undefined };
      if (own) {
        if (!(await saveMyWord(own, to, { ...cards[0], ...extra }, media))) return setMsg("همین کارت در این دسته هست.");
        if (edit) return forWord ? router.push("/words") : router.back();
      } else if (card) {
        await changeCard(card.id, { ...cards[0], ...extra, deckId: to }, media);
        return history.length > 1 ? router.back() : router.push("/decks");
      }
      const added = own ? 1 : await saveCards(to, cards, extra, media);
      if (!added) return setMsg("همین کارت در این دسته هست.");
      setMsg(`${own ? `«${own.headword}»` : added > 1 ? `${fa(added)} کارت` : "کارت"} اضافه شد و آمادهٔ اولین مرور است.`);
      setText({ front: pinned("front") ? text.front : "", back: pinned("back") ? text.back : "", example: "", fa: "" });
      setPictures(pictures.filter((p) => pinned(p.side)).map((p) => ({ ...p, id: uid() })));
      setPicked(to);
      setDeckName("");
      keep({ ...(own ? {} : { deck: to }), tags, front: text.front, back: text.back });
      document.getElementById(isWord || (pinned("front") && !cloze) ? "back" : "front")?.focus();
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
        {!edit && !isWord && (
          <button type="button" className="tool small" aria-pressed={pinned(n)} aria-label={`نگه‌داشتن ${label} برای کارت بعدی`} title="برای کارت بعدی بماند"
            onClick={() => keep({ pins: pinned(n) ? kept.pins.filter((x) => x !== n) : [...kept.pins, n] })}><Pin size={16} aria-hidden /></button>
        )}
      </div>
      <RichInput id={n} labelledBy={`${n}-label`} value={text[n]} readOnly={voice.state !== ""} onChange={(v) => write(n, v)} onFocus={() => setActive(n)} onFile={addFile} />
      <div className="thumbs">
        {pictures.filter((p) => p.side === n).map((p) => (
          <span key={p.id} className={p.kind === "audio" ? "sound" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from this device */}
            {p.kind === "audio" ? <audio controls src={p.data} aria-label="صدای کارت" /> : <img src={p.data} alt="تصویر کارت" />}
            <button type="button" aria-label={p.kind === "audio" ? "برداشتن صدا" : "برداشتن تصویر"} onClick={() => setPictures(pictures.filter((x) => x.id !== p.id))}><X size={16} aria-hidden /></button>
          </span>
        ))}
      </div>
    </div>
  );

  const example = (
    <div className="field">
      <label className="label" htmlFor="example">مثال (اختیاری)</label>
      <VoiceInput id="example" className="en" dir="ltr" lang="en" value={text.example} onChange={(e) => write("example", e.target.value)} />
    </div>
  );

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); save(); }}
      onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }}>
      <h1>{mine ? "ویرایش واژه" : card ? "ویرایش کارت" : isWord || kind === "many" ? "واژهٔ تازه" : "کارت تازه"}</h1>
      <div className="picks">
        {!edit && (
          <label>نوع
            <select id="kind" value={kind} onChange={(e) => { const k = e.target.value as Kind; setKind(k); setMsg(""); setActive(k === "word" ? "back" : "front"); if (k !== "word" && k !== "many") keep({ kind: k }); }}>
              {KINDS.map((k) => <option key={k.v} value={k.v}>{k.t}</option>)}
            </select>
          </label>
        )}
        {kind !== "many" && (
          <label>دسته
            <select id="deck" value={deckId} onChange={(e) => setPicked(e.target.value)}>
              {deckList.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {!edit && <p className="muted small">{KINDS.find((k) => k.v === kind)?.note}</p>}
      {mine && !card && <p className="muted small">با ذخیره، کارت این واژه هم به مرور اضافه می‌شود.</p>}
      {kind === "many" ? <Many words={words} /> : <div className="card">
        {deckId === NEW_DECK && <div className="field"><VoiceInput aria-label="نام دستهٔ تازه" placeholder="مثلاً: گزارش مدیریتی" value={deckName} onChange={(e) => setDeckName(e.target.value)} /></div>}

        <div className="tools" role="toolbar" aria-label="ابزار متن" onMouseDown={(e) => e.preventDefault()}>
          {TOOLS.map((group, i) => (
            <Fragment key={i}>
              {group.map(([m, label, Icon]) => (
                <button key={m} type="button" className="tool" aria-label={label} title={label} aria-pressed={on.includes(m)} onClick={() => act(m)}><Icon size={20} aria-hidden /></button>
              ))}
              {i === 0 && ([["color", "رنگ متن", Baseline, COLORS], ["highlight", "هایلایت", Highlighter, HIGHLIGHTS]] as const).map(([k, label, Icon, list]) => {
                const now = list.find((c) => on.includes(c.mark));
                return (
                  <button key={k} type="button" className="tool" aria-label={label} title={label} aria-expanded={palette === k} onClick={() => setPalette(palette === k ? "" : k)}>
                    <Icon size={20} aria-hidden />{now && <i className={`dot ${now.mark}`} aria-hidden />}
                  </button>
                );
              })}
              <i aria-hidden />
            </Fragment>
          ))}
          <button type="button" className="tool" aria-label="پاک کردن قالب" title="پاک کردن قالب" onClick={() => act("clean")}><RemoveFormatting size={20} aria-hidden /></button>
          <i aria-hidden />
          <button type="button" className="tool" aria-label="افزودن تصویر" title="افزودن تصویر" onClick={() => file.current?.click()}><ImageIcon size={20} aria-hidden /></button>
          <button type="button" className="tool" aria-label="افزودن فایل صدا" title="افزودن فایل صدا" onClick={() => soundFile.current?.click()}><FileAudio size={20} aria-hidden /></button>
          {canVoice() && canRecord() && (
            <button type="button" className={`tool ${recorder.on ? "recording" : ""}`} disabled={voice.state !== ""} aria-label={recorder.on ? "پایان ضبط صدای کارت" : "ضبط صدا برای کارت"} title="ضبط صدا برای کارت" onClick={recorder.toggle}>
              {recorder.on ? <Square size={16} fill="currentColor" aria-hidden /> : <CircleDot size={20} aria-hidden />}
            </button>
          )}
          <i aria-hidden />
          {canVoice() && (isWord ? ([at === "back" ? "en" : "fa"] as const) : (["fa", "en"] as const)).map((l) => {
            const mine = voice.lang === l && voice.state !== "";
            return (
              <button key={l} type="button" className={`tool ${mine && voice.state === "on" ? "recording" : ""}`} disabled={recorder.on || voice.state === "busy" || (voice.state === "on" && !mine)}
                aria-label={mine && voice.state === "on" ? "پایان ضبط" : l === "fa" ? "با صدا بگو، فارسی" : "با صدا بگو، انگلیسی"} onClick={() => voice.start(l)}>
                {mine && voice.state === "busy" ? <LoaderCircle size={20} className="spin" aria-hidden /> : mine ? <Square size={16} fill="currentColor" aria-hidden /> : <Mic size={20} aria-hidden />}
                <small>{l === "fa" ? "فا" : "EN"}</small>
              </button>
            );
          })}
          {cloze && <button type="button" className="tool wide" onClick={() => act("blank")}><b dir="ltr">[…]</b> جای خالی</button>}
        </div>
        {palette && (
          <div className="swatches" role="group" aria-label={palette === "color" ? "رنگ متن" : "رنگ هایلایت"} onMouseDown={(e) => e.preventDefault()}>
            {(palette === "color" ? COLORS : HIGHLIGHTS).map((c) => <button key={c.mark} type="button" aria-label={c.name} title={c.name} aria-pressed={on.includes(c.mark)} onClick={() => act(c.mark)}><i className={`dot ${c.mark}`} aria-hidden /></button>)}
            <button type="button" className="none" onClick={() => act(palette)}>بدون رنگ</button>
          </div>
        )}
        <input ref={soundFile} type="file" accept="audio/*" hidden aria-label="صدای کارت" onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = ""; }} />
        {recorder.on && <p className="small muted" role="status">صدا ضبط می‌شود و فقط روی همین دستگاه می‌ماند.</p>}
        {recorder.error && <p className="error" role="alert">{recorder.error}</p>}
        <input ref={file} type="file" accept="image/*" hidden aria-label="تصویر کارت" onChange={(e) => { addPicture(e.target.files?.[0]); e.target.value = ""; }} />
        {voice.state !== "" && <p className="small muted" role="status">{voice.state === "busy" ? "در حال نوشتن حرف تو…" : voice.live ? "می‌شنوم. سرویس خود مرورگر صدا را متن می‌کند." : VOICE_GOES.after}</p>}
        {voice.error && <p className="error" role="alert">{voice.error}</p>}

        {isWord ? field("back", "واژه یا عبارت انگلیسی") : field("front", cloze ? "جمله" : "روی کارت")}
        {same && <p className="small error" role="status">این واژه از قبل هست: {same.fa.join("، ")}</p>}
        {twin && <p className="small error" role="status">کارتی با همین رو داری: <Link href={`/decks/card?id=${twin.id}`}>{plainText(twin.back) || "بازش کن"}</Link></p>}
        {isWord ? field("front", "معنی فارسی، با ویرگول جدا کن") : !cloze && field("back", "پشت کارت")}
        {isWord && example}

        <details open={edit && !!(text.fa || (!isWord && text.example))}>
          <summary>{isWord ? "یادداشت" : "مثال و یادداشت"}</summary>
          {!isWord && <div className="section-sm">{example}</div>}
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

        {(kind === "both" || cloze) && cards.length > 0 && (
          <div className="preview" aria-label="پیش‌نمایش">
            <p className="muted small">{fa(cards.length)} کارت ساخته می‌شود:</p>
            {cards.map((c, i) => <div key={i} className="pair"><Rich>{c.front || cardLabel(c)}</Rich><Rich>{c.back || mediaLabel(c.media, "back")}</Rich></div>)}
          </div>
        )}
        {fail && <p className="notice" role="alert">{fail}</p>}
        <p className="small" role="status">{msg}</p>
        <div className="row">
          <button className="btn" disabled={!ready} title="Ctrl یا ⌘ + Enter">{edit ? "ذخیرهٔ تغییر" : isWord ? "افزودن واژه" : cards.length > 1 ? `افزودن ${fa(cards.length)} کارت` : "افزودن کارت"}</button>
          <button type="button" className="btn quiet" onClick={() => (history.length > 1 ? router.back() : router.push(isWord ? "/words" : "/decks"))}>{edit ? "انصراف" : "بستن"}</button>
        </div>
      </div>}
      {!edit && !isWord && kind !== "many" && recent.length > 0 && (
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

function Load({ word: forWord }: { word?: boolean }) {
  const params = useSearchParams();
  const id = params.get("id");
  const [data, setData] = useState<(Start & { id: string | null }) | null>(null);
  // Read once: a change somewhere else must not replace what is being typed.
  useEffect(() => {
    let live = true;
    (async () => {
      // A word and its card are one thing here, whichever of the two was opened.
      const [card, decks] = await Promise.all([!id ? undefined : forWord ? db.cards.filter((c) => c.sourceId === id).first() : db.cards.get(id), db.decks.toArray()]);
      const of = forWord ? id : card?.sourceId;
      const mine = of ? await getMyWord(of) : undefined;
      const rows = await db.media.bulkGet((card?.media ?? []).map((m) => m.id));
      const pictures = (card?.media ?? []).flatMap((m, i) => (rows[i] ? [{ ...rows[i], ...m }] : []));
      if (live) setData({ id, card, mine, decks, pictures });
    })();
    return () => void (live = false);
  }, [id, forWord]);
  if (!data || data.id !== id) return null;
  if (id && !data.card && !data.mine) return <div className="card"><h1>این کارت پیدا نشد</h1><Link className="btn" href="/decks">دسته‌ها</Link></div>;
  return <Editor key={id ?? "new"} {...data} deck={params.get("deck")} forWord={forWord} start={params.get("text") ?? ""} />;
}

/** One editor for words and cards, new or changed. */
export default function CardEditor({ word }: { word?: boolean }) {
  return <Suspense><Load word={word} /></Suspense>;
}
