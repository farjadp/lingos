"use client";

import { COLORS, fa, HIGHLIGHTS, isLatin, plainText, richLines, richRuns, spoken, type Card, type CardMedia, type Run } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Volume2 } from "lucide-react";
import { db } from "@/lib/db";
import { canSpeak, speak } from "@/lib/speech";

const Runs = ({ runs }: { runs: Run[] }) => runs.map((r, i) => {
  let t: React.ReactNode = r.text;
  if (r.marks.includes("b")) t = <b>{t}</b>;
  if (r.marks.includes("i")) t = <i>{t}</i>;
  if (r.marks.includes("u")) t = <u>{t}</u>;
  if (r.marks.includes("sup")) t = <sup>{t}</sup>;
  if (r.marks.includes("sub")) t = <sub>{t}</sub>;
  const back = HIGHLIGHTS.find((h) => r.marks.includes(h.mark));
  if (back) t = <mark className={`m-${back.mark}`}>{t}</mark>;
  const color = COLORS.find((c) => r.marks.includes(c.mark));
  return <span key={i} className={color && `m-${color.mark}`}>{t}</span>;
});

/** Card text with its formatting and lists. The direction comes from the letters. */
export function Rich({ children, className = "" }: { children: string; className?: string }) {
  const latin = isLatin(plainText(children));
  const lines = richLines(children);
  return (
    <div className={`rich ${latin ? "en" : ""} ${className}`} dir={latin ? "ltr" : "auto"} lang={latin ? "en" : undefined}>
      {lines.some((l) => l.item !== undefined)
        ? lines.map((l, i) => l.item === undefined ? <div key={i}>{l.runs.length ? <Runs runs={l.runs} /> : <br />}</div>
          : <div key={i} className="item"><span>{l.item === "•" ? "•" : `${latin ? l.item : fa(l.item)}.`}</span><div><Runs runs={l.runs} /></div></div>)
        : <Runs runs={richRuns(children)} />}
    </div>
  );
}

/** The pictures and sounds of one side. */
export function Files({ media, side }: { media?: CardMedia[]; side: CardMedia["side"] }) {
  const list = (media ?? []).filter((m) => m.side === side);
  const ids = list.map((m) => m.id);
  const rows = useLiveQuery(() => db.media.bulkGet(ids), [ids.join()]);
  return rows?.map((m, i) => m && (list[i]?.kind === "audio"
    ? <audio key={m.id} className="card-sound" controls src={m.data} aria-label="صدای کارت" />
    // eslint-disable-next-line @next/next/no-img-element -- the picture is a data URL from this device
    : <img key={m.id} className="card-image" src={m.data} alt="تصویر کارت" />));
}

/** One side of a card. English can be heard with a voice from the device. */
export function Side({ card, side, className, speak: listen }: { card: Card; side: "front" | "back"; className?: string; speak?: boolean }) {
  const text = plainText(card[side]);
  return (
    <>
      <Files media={card.media} side={side} />
      {text && <Rich className={className}>{card[side]}</Rich>}
      {listen && /[a-z]/i.test(text) && isLatin(text) && canSpeak() && (
        <button type="button" className="btn quiet" aria-label="شنیدن" onClick={() => speak(spoken(card[side]))}><Volume2 size={20} aria-hidden /></button>
      )}
    </>
  );
}
