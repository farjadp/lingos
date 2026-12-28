import type { Card, CardMedia } from "./types";

/**
 * Card text is plain text with a few marks, so search, backup and both apps share one format:
 * **bold**, ~~italic~~, __underline__, ==highlight==. Colours, superscript and subscript look like %r%red%r%:
 * nobody types that by accident, and older cards read as before. A list is lines that start with "• " or "1. ".
 * A blank is written as {{answer}} while editing.
 */
export type Mark = "b" | "i" | "u" | "h" | "hg" | "hb" | "hp" | "cr" | "cg" | "cb" | "co" | "sup" | "sub";
export const MARK: Record<Mark, string> = {
  b: "**", i: "~~", u: "__", h: "==", hg: "%G%", hb: "%B%", hp: "%P%", cr: "%r%", cg: "%g%", cb: "%b%", co: "%o%", sup: "%^%", sub: "%_%",
};
const MARKS = Object.keys(MARK) as Mark[];
export interface Run { text: string; marks: Mark[] }

/** A mark opens only before a letter and only if it is closed later, so "2 ** 3" and "____" stay as typed. */
export function richRuns(text: string): Run[] {
  const runs: Run[] = [];
  const on = new Set<Mark>();
  let part = "";
  const flush = () => {
    if (part) runs.push({ text: part, marks: MARKS.filter((m) => on.has(m)) });
    part = "";
  };
  for (let i = 0; i < text.length; ) {
    const m = MARKS.find((k) => text.startsWith(MARK[k], i));
    const size = m ? MARK[m].length : 0;
    const next = text[i + size];
    if (m && (on.has(m) || (next && !/\s/.test(next) && (size > 2 || next !== text[i]) && text.indexOf(MARK[m], i + size + 1) > 0))) {
      flush();
      if (!on.delete(m)) on.add(m);
      i += size;
    } else part += text[i++];
  }
  flush();
  return runs;
}

/** The lines of a text. In a list, `item` is the bullet or the number, and the runs come without it. */
export function richLines(text: string): { item?: "•" | number; runs: Run[] }[] {
  const lines: { item?: "•" | number; runs: Run[] }[] = [{ runs: [] }];
  for (const r of richRuns(text)) r.text.split("\n").forEach((t, i) => {
    if (i) lines.push({ runs: [] });
    if (t) lines[lines.length - 1].runs.push({ text: t, marks: r.marks });
  });
  for (const l of lines) {
    const [first] = l.runs;
    const m = first && !first.marks.length ? /^(?:(•)|([\d۰-۹]{1,3})\.) /.exec(first.text) : null;
    if (!m) continue;
    l.item = m[1] ? "•" : Number(m[2].replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)));
    l.runs = [{ ...first, text: first.text.slice(m[0].length) }, ...l.runs.slice(1)].filter((r) => r.text);
  }
  return lines;
}

/** Marks never touch a space at their edges, so what is written here is read back the same. */
export function runsToText(runs: Run[]): string {
  let out = "";
  let open: Mark[] = [];
  let gap = "";
  const change = (to: Mark[]) => {
    const close = open.filter((m) => !to.includes(m)).map((m) => MARK[m]).join("");
    const start = to.filter((m) => !open.includes(m)).map((m) => MARK[m]).join("");
    out += close + gap + start;
    gap = "";
    open = to;
  };
  for (const r of runs) {
    const body = r.text.trim();
    if (!body) {
      gap += r.text;
      continue;
    }
    gap += r.text.slice(0, r.text.indexOf(body));
    change(r.marks);
    out += body;
    gap = r.text.slice(r.text.indexOf(body) + body.length);
  }
  change([]);
  return out;
}

export const plainText = (text: string) => richRuns(text).map((r) => r.text).join("");
export const isLatin = (s: string) => /^[\x00-\x7F\u00C0-\u02FF\u2010-\u2027…]+$/.test(s);

/** The words without list signs, for the voice and for the word list. */
export const spoken = (text: string) => richLines(text).map((l) => l.runs.map((r) => r.text).join("")).join("\n").replaceAll("[…]", ", ");

export const CARD_KINDS = ["basic", "both", "cloze"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export const CARD_KIND_FA: Record<CardKind, { name: string; about: string }> = {
  basic: { name: "ساده", about: "یک کارت: رو را می‌بینی و پشت را به یاد می‌آوری." },
  both: { name: "دوطرفه", about: "دو کارت: یکی از رو به پشت، یکی برعکس." },
  cloze: { name: "جای خالی", about: "بخشی از جمله را انتخاب کن و دکمهٔ جای خالی را بزن. هر جای خالی یک کارت می‌شود." },
};

export interface CardDraft { kind: CardKind; front: string; back: string; media?: CardMedia[] }
const BLANK = /\{\{\s*([^{}]+?)\s*\}\}/g;

/** The cards one filled form makes. Empty until both sides have something on them. */
export function draftCards({ kind, front, back, media = [] }: CardDraft): Pick<Card, "front" | "back" | "media">[] {
  const f = front.trim();
  const b = back.trim();
  if (kind === "cloze") {
    // A sound would give the answer away, so it waits on the back.
    const image = media.map((m) => ({ ...m, side: m.kind === "audio" ? "back" as const : "front" as const }));
    return [...f.matchAll(BLANK)].map((_, n) => {
      const fill = (hide: (answer: string) => string) => {
        let i = 0;
        return f.replace(BLANK, (_all, answer: string) => (i++ === n ? hide(answer) : answer));
      };
      return { front: fill(() => "[…]"), back: fill((a) => `==${a.replaceAll("==", "")}==`), media: image };
    });
  }
  const has = (text: string, side: CardMedia["side"]) => plainText(text).trim() !== "" || media.some((m) => m.side === side);
  if (!has(f, "front") || !has(b, "back")) return [];
  const one = { front: f, back: b, media };
  return kind === "basic" ? [one]
    : [one, { front: b, back: f, media: media.map((m) => ({ ...m, side: m.side === "front" ? "back" as const : "front" as const })) }];
}

/** "کار، #جلسه" becomes two tags. */
export const parseTags = (text: string) =>
  [...new Set(text.split(/[,،;\n]/).map((t) => t.trim().replace(/^#/, "").trim().slice(0, 40)).filter(Boolean))].slice(0, 10);

/** Most used first. */
export function cardTags(cards: Pick<Card, "tags">[]): string[] {
  const n = new Map<string, number>();
  for (const c of cards) for (const t of c.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export const mediaLabel = (media: CardMedia[] | undefined, side: CardMedia["side"]) =>
  (media ?? []).some((m) => m.side === side && m.kind !== "audio") ? "تصویر" : "صدا";
export const cardLabel = (c: Pick<Card, "front" | "back" | "media">) => plainText(c.front) || mediaLabel(c.media, "front");
export const cardSearch = (c: Card) => [plainText(c.front), plainText(c.back), c.fa, c.example, ...(c.tags ?? [])];

/** Pictures and sounds that no card uses any more. */
export function unusedMedia(ids: string[], cards: Pick<Card, "media">[]): string[] {
  const used = new Set(cards.flatMap((c) => (c.media ?? []).map((m) => m.id)));
  return ids.filter((id) => !used.has(id));
}
