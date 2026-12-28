import type { Published } from "./content";

/** Make Persian and English text comparable: Arabic ye/kaf, diacritics, spaces, punctuation. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةۀ]/g, "ه")
    .replace(/[أإآ]/g, "ا")
    .replace(/[\u064B-\u065F\u0670\u0654]/g, "")
    .replace(/[\u200c\u200f\u200e\s]+/g, " ")
    .replace(/[.,!?؟،؛:;"'«»()\-_/]/g, "")
    .trim();
}

export const hasPersian = (s: string) => /[\u0600-\u06FF]/.test(s);

/** Look a word up from either language. Exact matches first, then prefix, then inside. */
export function searchWords(words: Published<"word">[], query: string): Published<"word">[] {
  const q = normalize(query);
  if (!q) return [];
  const squash = (s: string) => normalize(s).replace(/ /g, "");
  const qs = squash(query);
  const score = (w: Published<"word">) => {
    const keys = [w.headword, ...w.fa].map(squash);
    if (keys.includes(qs)) return 3;
    if (keys.some((k) => k.startsWith(qs))) return 2;
    if (qs.length > 2 && keys.some((k) => k.includes(qs))) return 1;
    return 0;
  };
  return words
    .map((w) => ({ w, s: score(w) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.w.headword.localeCompare(b.w.headword))
    .map((x) => x.w);
}

export const wordCard = (w: Published<"word">) => ({
  front: w.fa.join("، "),
  back: `${w.headword}${w.ipa ? ` ${w.ipa}` : ""}`,
  example: w.example,
  fa: w.exampleFa,
});

/** Look for a ready-made intent before anything is sent to a model. */
export function findIntent(intents: Published<"intent">[], query: string): Published<"intent"> | null {
  const q = normalize(query);
  if (q.length < 3) return null;
  return (
    intents.find((i) =>
      [i.title, ...i.variants.flatMap((v) => [v.fa, v.en])].some((t) => normalize(t) === q),
    ) ?? intents.find((i) => normalize(i.title).includes(q)) ?? null
  );
}

/** Compare a typed word with the right spelling, ignoring case and outer spaces. */
export const sameSpelling = (a: string, b: string) =>
  a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase();
