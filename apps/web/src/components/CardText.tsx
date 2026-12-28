"use client";

import { isLatin, plainText, richRuns, type Card, type CardMedia } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Volume2 } from "lucide-react";
import { db } from "@/lib/db";
import { canSpeak, speak } from "@/lib/speech";

/** Card text with its bold, italic, underlined and highlighted parts. The direction comes from the letters. */
export function Rich({ children, className = "" }: { children: string; className?: string }) {
  const latin = isLatin(plainText(children));
  return (
    <div className={`rich ${latin ? "en" : ""} ${className}`} dir={latin ? "ltr" : "auto"} lang={latin ? "en" : undefined}>
      {richRuns(children).map((r, i) => {
        let t: React.ReactNode = r.text;
        if (r.marks.includes("b")) t = <b>{t}</b>;
        if (r.marks.includes("i")) t = <i>{t}</i>;
        if (r.marks.includes("u")) t = <u>{t}</u>;
        if (r.marks.includes("h")) t = <mark>{t}</mark>;
        return <span key={i}>{t}</span>;
      })}
    </div>
  );
}

export function Pictures({ media, side }: { media?: CardMedia[]; side: CardMedia["side"] }) {
  const ids = (media ?? []).filter((m) => m.side === side).map((m) => m.id);
  const rows = useLiveQuery(() => db.media.bulkGet(ids), [ids.join()]);
  // eslint-disable-next-line @next/next/no-img-element -- the picture is a data URL from this device
  return rows?.map((m) => m && <img key={m.id} className="card-image" src={m.data} alt="تصویر کارت" />);
}

/** One side of a card. English can be heard with a voice from the device. */
export function Side({ card, side, className, speak: listen }: { card: Card; side: "front" | "back"; className?: string; speak?: boolean }) {
  const text = plainText(card[side]);
  return (
    <>
      <Pictures media={card.media} side={side} />
      {text && <Rich className={className}>{card[side]}</Rich>}
      {listen && /[a-z]/i.test(text) && isLatin(text) && canSpeak() && (
        <button type="button" className="btn quiet" aria-label="شنیدن" onClick={() => speak(text.replaceAll("[…]", ", "))}><Volume2 size={20} aria-hidden /></button>
      )}
    </>
  );
}
