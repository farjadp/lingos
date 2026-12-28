import type { Card, CardMedia } from "./types";

/**
 * Card text is plain text with a few marks, so search, backup and both apps share one format:
 * **bold**, ~~italic~~, __underline__, ==highlight==. A blank is written as {{answer}} while editing.
 */
export type Mark = "b" | "i" | "u" | "h";
export const MARK: Record<Mark, string> = { b: "**", i: "~~", u: "__", h: "==" };
const MARKS = Object.keys(MARK) as Mark[];
export interface Run { text: string; marks: Mark[] }

/** A mark opens only before a letter and only if it is closed later, so "2 ** 3" and "____" stay as typed. */
export function markedRuns(text: string): (Run & { sign?: true })[] {
  const runs: (Run & { sign?: true })[] = [];
  const on = new Set<Mark>();
  let part = "";
  const flush = () => {
    if (part) runs.push({ text: part, marks: MARKS.filter((m) => on.has(m)) });
    part = "";
  };
  for (let i = 0; i < text.length; ) {
    const m = MARKS.find((k) => text.startsWith(MARK[k], i));
    const next = text[i + 2];
    if (m && (on.has(m) || (next && !/\s/.test(next) && next !== text[i] && text.indexOf(MARK[m], i + 3) > 0))) {
      flush();
      runs.push({ text: MARK[m], marks: [], sign: true });
      if (!on.delete(m)) on.add(m);
      i += 2;
    } else part += text[i++];
  }
  flush();
  return runs;
}
/** The same without the signs: what the learner reads. `markedRuns` keeps them for a field that is being typed in. */
export const richRuns = (text: string): Run[] => markedRuns(text).filter((r) => !r.sign);

/** With nothing selected, a button acts on the word the cursor is in. */
export function wordAt(text: string, at: number): [number, number] {
  const edge = /[\s*~_={}.,;:!?،؛؟()«»"]/;
  let start = at, end = at;
  while (start > 0 && !edge.test(text[start - 1])) start--;
  while (end < text.length && !edge.test(text[end])) end++;
  // Right after a closing sign, the word is the one inside, so a second press takes the mark away.
  if (start === end && /(\*\*|~~|__|==)$/.test(text.slice(0, at))) return wordAt(text, at - 2);
  return [start, end];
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

/** Put a mark around the chosen part of a plain field, or take it away. */
export function wrapText(text: string, start: number, end: number, [open, close]: readonly [string, string]) {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  if (start === end) return { text, start, end };
  const a = open.length;
  if (text.slice(0, start).endsWith(open) && text.slice(end).startsWith(close))
    return { text: text.slice(0, start - a) + text.slice(start, end) + text.slice(end + close.length), start: start - a, end: end - a };
  return { text: text.slice(0, start) + open + text.slice(start, end) + close + text.slice(end), start: start + a, end: end + a };
}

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
    const image = media.filter((m) => m.side === "front");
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

export const cardLabel = (c: Pick<Card, "front" | "back">) => plainText(c.front) || "تصویر";
export const cardSearch = (c: Card) => [plainText(c.front), plainText(c.back), c.fa, c.example, ...(c.tags ?? [])];

/** Pictures that no card uses any more. */
export function unusedMedia(ids: string[], cards: Pick<Card, "media">[]): string[] {
  const used = new Set(cards.flatMap((c) => (c.media ?? []).map((m) => m.id)));
  return ids.filter((id) => !used.has(id));
}
