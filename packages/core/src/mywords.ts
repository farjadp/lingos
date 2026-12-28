import type { Published } from "./content";
import { uid } from "./id";
import { plainText, spoken } from "./cardtext";
import { hasPersian, normalize } from "./text";

/**
 * Words the learner adds. They live on the device under the meta key `myWords`, next to the
 * published dictionary, and need only the word and its meaning.
 */
export type Word = Published<"word">;
export const MY_TOPIC = "واژه‌های من";
export const isMine = (w: { id: string }) => w.id.startsWith("my-");

export interface MyWordInput {
  headword: string;
  /** Several meanings are split by a comma. */
  fa: string;
  example?: string;
}

export const meanings = (fa: string) => fa.split(/[،؛;]/).map((x) => x.trim()).filter(Boolean);

export const myWord = (f: MyWordInput, id = `my-${uid()}`): Word => ({
  id, headword: f.headword.trim(), fa: meanings(f.fa), example: f.example?.trim() ?? "",
  pos: "", definition: "", exampleFa: "", frequency: "common", topic: MY_TOPIC, synonyms: [], related: [],
});

/** The word behind a card: meaning on the front, English on the back. Marks stay on the card only. */
export function wordOfCard(c: { front: string; back: string; example?: string }, id?: string): Word | null {
  const headword = plainText(c.back).replace(/\s+/g, " ").trim();
  const w = myWord({ headword, fa: spoken(c.front).replace(/\n/g, "،"), example: c.example }, id);
  return /[a-z]/i.test(headword) && w.fa.length ? w : null;
}

/** Saved data can come from an old or edited backup file. */
export const myWords = (saved: unknown): Word[] =>
  (Array.isArray(saved) ? saved : [])
    .filter((w) => typeof w?.id === "string" && isMine(w) && typeof w.headword === "string" && w.headword && Array.isArray(w.fa) && w.fa.length > 0 && w.fa.every((x: unknown) => typeof x === "string"))
    .map((w) => ({ ...myWord({ headword: w.headword, fa: "", example: typeof w.example === "string" ? w.example : "" }, w.id), fa: w.fa }));

export const allWords = (published: Word[], saved: unknown): Word[] => {
  const mine = myWords(saved);
  return mine.length ? [...mine, ...published] : published;
};

export const sameWord = (words: Word[], headword: string) => {
  const key = normalize(headword);
  return words.find((w) => normalize(w.headword) === key);
};

const SEP = "\\s\\-–—:=|,\\t";
const EN_FIRST = new RegExp(`^([^\\u0600-\\u06FF]*[A-Za-z][^\\u0600-\\u06FF]*?)[${SEP}]*([\\u0600-\\u06FF].*)$`);
const FA_FIRST = new RegExp(`^([\\u0600-\\u06FF][^A-Za-z]*?)[${SEP}]*([A-Za-z].*)$`);
const EXAMPLE = /^(.*?)\s*[-–—:=|,\t]\s*(["']?[A-Za-z].*)$/;

/** A list as people write it: one word on a line, then its meaning, then an example if there is one. */
export function readMyWords(text: string, existing: Word[]) {
  const words: Word[] = [];
  const errors: { line: number; message: string }[] = [];
  const seen = new Set(existing.map((w) => normalize(w.headword)));
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim().replace(/^(?:[\d۰-۹]+[.)-]|[-*•])\s+/, "");
    if (!line) return;
    const bad = (message: string) => void errors.push({ line: i + 1, message });
    let headword = "", rest = "";
    const en = EN_FIRST.exec(line);
    const persian = en ? null : FA_FIRST.exec(line);
    if (en) [, headword, rest] = en;
    else if (persian) [, rest, headword] = persian;
    else return bad(hasPersian(line) ? "واژهٔ انگلیسی ندارد" : `«${line.slice(0, 40)}» معنی فارسی ندارد`);
    headword = headword.split(/[,\t|]/)[0].trim();
    const ex = en ? EXAMPLE.exec(rest) : null;
    const w = myWord({ headword, fa: ex ? ex[1] : rest, example: ex?.[2] });
    if (!/[A-Za-z]/.test(headword) || !w.fa.length) return bad("خوانده نشد");
    const key = normalize(headword);
    if (seen.has(key)) return bad(`«${headword}» از قبل هست`);
    seen.add(key);
    words.push(w);
  });
  return { words, errors };
}
