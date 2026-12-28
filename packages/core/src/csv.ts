import { wordSchema, type WordContent } from "./content";
import { uid } from "./id";

/** Split CSV or tab-separated text into rows. Handles quotes, commas and line breaks in cells. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.slice(0, (text + "\n").indexOf("\n"));
  const sep = firstLine.includes("\t") ? "\t" : !firstLine.includes(",") && firstLine.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (quoted) throw new Error("یک گیومه در فایل بسته نشده است.");
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

export interface CsvCard {
  front: string;
  back: string;
  example?: string;
  fa?: string;
}
export interface CsvResult {
  cards: CsvCard[];
  errors: { line: number; message: string }[];
}

/** Columns: front, back, example, fa. A header row is optional. */
export function cardsFromCsv(text: string, existing: { front: string; back: string }[] = []): CsvResult {
  const out: CsvResult = { cards: [], errors: [] };
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (e) {
    return { cards: [], errors: [{ line: 0, message: (e as Error).message }] };
  }
  const header = rows[0]?.map((c) => c.toLowerCase());
  const hasHeader = !!header?.includes("front") && header.includes("back");
  const at = (name: string, i: number) => (hasHeader ? header.indexOf(name) : i);
  const cols = { front: at("front", 0), back: at("back", 1), example: at("example", 2), fa: at("fa", 3) };
  const seen = new Set(existing.map((c) => `${c.front}\n${c.back}`));
  rows.slice(hasHeader ? 1 : 0).forEach((r, i) => {
    const line = i + (hasHeader ? 2 : 1);
    const front = r[cols.front] ?? "";
    const back = r[cols.back] ?? "";
    if (!front || !back) {
      out.errors.push({ line, message: !front ? "روی کارت خالی است" : "پشت کارت خالی است" });
      return;
    }
    const key = `${front}\n${back}`;
    if (seen.has(key)) {
      out.errors.push({ line, message: "تکراری است" });
      return;
    }
    seen.add(key);
    out.cards.push({ front, back, example: r[cols.example] || undefined, fa: r[cols.fa] || undefined });
  });
  return out;
}

/**
 * Dictionary words from a table with a header row, ready for the content import.
 * Words that are already in the dictionary are left out, so a list never replaces finished work.
 */
export function wordsFromCsv(text: string, existing: string[] = []) {
  const out = { words: [] as { id: string; data: WordContent }[], errors: [] as CsvResult["errors"] };
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (e) {
    return { ...out, errors: [{ line: 0, message: (e as Error).message }] };
  }
  const header = rows[0]?.map((c) => c.toLowerCase()) ?? [];
  const missing = ["headword", "pos", "fa", "definition", "example", "examplefa"].filter((c) => !header.includes(c));
  if (missing.length) return { ...out, errors: [{ line: 1, message: `ستون ${missing.join("، ")} در ردیف اول نیست` }] };
  const key = (w: string) => w.trim().toLowerCase();
  const seen = new Set(existing.map(key));
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c: string) => r[header.indexOf(c)]?.trim() || undefined;
    const headword = get("headword") ?? "";
    if (seen.has(key(headword))) return void out.errors.push({ line, message: `«${headword}» تکراری است` });
    const p = wordSchema.safeParse({
      headword, pos: get("pos"), ipa: get("ipa"), fa: (get("fa") ?? "").split(/[،;|]/).map((x) => x.trim()).filter(Boolean),
      definition: get("definition"), example: get("example"), exampleFa: get("examplefa"),
      frequency: get("frequency") ?? "common", topic: get("topic"),
    });
    if (!p.success) return void out.errors.push({ line, message: [...new Set(p.error.issues.map((x) => String(x.path[0])))].join("، ") + " درست نیست" });
    seen.add(key(headword));
    out.words.push({ id: `word-${uid()}`, data: p.data });
  });
  return out;
}
