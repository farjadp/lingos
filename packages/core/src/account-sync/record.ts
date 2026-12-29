import { isMine } from "../mywords";
import { partnerSchema } from "../content";

/**
 * The unit that devices exchange: one record for one thing the learner has. Every field carries the
 * time of its last change, so two records of the same thing can be joined without asking a server.
 *
 * Only the fields named in `SPECS` can enter a record. Keys, addresses and anything unknown stay out,
 * because nothing here copies a row as a whole.
 *
 * `recordKey` holds ids of content and a short print of an answer. Hash it with a secret before it
 * leaves the device.
 */
export const RECORD_FORMAT = 1;

/**
 * Time, counter and device in one string that sorts by itself. The time never goes back, even when
 * the clock does: see `ticker`.
 */
export type Stamp = string;
/** The year 2100. A later time is an error, and one such time would push every change after it there too. */
export const MAX_TIME = Date.UTC(2100, 0);
/** A clock in the last year is not used, so that later changes still have room before the limit. */
const LAST_CLOCK = Date.UTC(2099, 0);
export const goodClock = (c: Clock) => c.now.getTime() < LAST_CLOCK;
const MAX_COUNT = 9999999;
const stamp = (t: number, n: number, device: string): Stamp =>
  `${String(t).padStart(16, "0")}.${String(n).padStart(7, "0")}.${device}`;
const STAMP = /^\d{16}\.\d{7}\.[A-Za-z0-9-]{0,64}$/;
const STAMP_LENGTH = 25;
export const stampTime = (s: Stamp) => Number(s.slice(0, 16));
export const deviceOf = (s: Stamp) => s.slice(STAMP_LENGTH);

/** For data from before the account. Its real change time is unknown, so any later change wins over it. */
export const BIRTH = stamp(0, 0, "");
/** Same, for a card the learner is known to have changed. */
export const BIRTH_EDITED = stamp(0, 1, "");
/** Made before the account. Only these times have no device. */
export const isBirth = (s: Stamp) => s.length === STAMP_LENGTH;

/**
 * `device` needs a new random id each time a device joins, also when it joins again. With an old id
 * the others would take its new changes for ones they have seen.
 */
export interface Clock { device: string; now: Date }

/** Gives stamps later than every stamp this device has seen, whatever its clock says. */
export function ticker(records: Iterable<SyncRecord>, clock: Clock): () => Stamp {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(clock.device)) throw new Error("device id is not valid");
  let last = BIRTH;
  for (const r of records) for (const s of stampsOf(r)) if (s > last) last = s;
  let t = stampTime(last);
  let n = Number(last.slice(17, 24));
  const now = clock.now.getTime();
  if (now > t && goodClock(clock)) [t, n] = [Math.floor(now), -1];
  return () => {
    if (++n > MAX_COUNT) [t, n] = [t + 1, 0];
    return stamp(t, n, clock.device);
  };
}

/**
 * A change that somebody had seen: its time, or a print of the value when it has no real time.
 * A list of these holds only the latest change of each device, because a device that has seen one
 * change to a record has seen the earlier ones too.
 */
export type Mark = string;
export interface Cell {
  v: unknown;
  at: Stamp;
  /** What the writer had seen of this field. A value that is not in here was lost without anyone knowing. */
  past?: Mark[];
}
export interface SyncRecord {
  format: number;
  table: RecordTable;
  id: string;
  /**
   * Deleted when `on` is false. Fields belong to one life: a deleted thing drops them.
   * `past`: what the device had seen when it started this life or ended the last one.
   */
  life: { on: boolean; at: Stamp; past?: Mark[] };
  cells: Record<string, Cell>;
}
export type RecordSet = ReadonlyMap<string, SyncRecord>;

export const recordKey = (r: Pick<SyncRecord, "table" | "id">) => `${r.table}/${r.id}`;
export function* stampsOf(r: SyncRecord) {
  yield r.life.at;
  for (const m of r.life.past ?? []) if (!isPrint(m)) yield m;
  for (const f in r.cells) {
    yield r.cells[f].at;
    for (const m of r.cells[f].past ?? []) if (!isPrint(m)) yield m;
  }
}

/** The same text for the same value, whatever the order of its keys. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x ?? null)).join()}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join()}}`;
  return JSON.stringify(v ?? null);
}
export const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

/** A short print of a value. Tells two versions apart; it is not for security. */
function print(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [b, a].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

// ---------------------------------------------------------------- what a writer had seen

const isPrint = (m: Mark) => m.startsWith("0:");
export const markOf = (c: Cell): Mark => (isBirth(c.at) ? `0:${print(canonical(c.v))}` : c.at);

export function joinMarks(...lists: (Mark[] | undefined)[]): Mark[] {
  const latest = new Map<string, Mark>();
  for (const list of lists)
    for (const m of list ?? []) {
      const key = isPrint(m) ? m : deviceOf(m);
      if (!latest.has(key) || m > latest.get(key)!) latest.set(key, m);
    }
  return [...latest.values()].sort();
}

/** Marks to save with a change made at `at`. A device always knows its own earlier changes. */
export function pastFor(at: Stamp, ...lists: (Mark[] | undefined)[]): { past?: Mark[] } {
  const past = joinMarks(...lists).filter((m) => isPrint(m) || deviceOf(m) !== deviceOf(at));
  return past.length ? { past } : {};
}

/** Whether the writer of `by` had seen the value in `c`. */
export function knew(by: { at: Stamp; past?: Mark[] } | undefined, c: Cell): boolean {
  if (!by) return false;
  if (isBirth(c.at)) return !!by.past?.includes(markOf(c));
  const seen = (m: Stamp) => !isPrint(m) && !isBirth(m) && deviceOf(m) === deviceOf(c.at);
  return (seen(by.at) && by.at > c.at) || !!by.past?.some((m) => seen(m) && m >= c.at);
}

/**
 * Everything seen of a record, for the moment it is deleted or comes back. `shown`: false when this
 * device had the record and never showed it, so its text was not seen by the learner here.
 */
export const seenOf = (r: SyncRecord, shown = true): Mark[] =>
  joinMarks(r.life.past, ...Object.entries(r.cells).filter(([f]) => ruleOf(r.table, f) === "last")
    .flatMap(([, c]) => [shown || (c.at === BIRTH && r.table !== "errors") ? [markOf(c)] : [], c.past]));

// ---------------------------------------------------------------- fields

/** Returns a clean copy, or undefined when the value cannot be used. */
type Clean = (v: unknown) => unknown;
const MAX_TEXT = 200000;
const MAX_ID = 200;
const MAX_LIST = 1000;
const short = (max: number): Clean => (v) => (typeof v === "string" && v.length <= max ? v : undefined);
const text = short(MAX_TEXT);
const id: Clean = (v) => (v === "" ? undefined : short(MAX_ID)(v));
/** ISO text, also only a year, as very old files may have. */
const date: Clean = (v) => (typeof v === "string" && v.length <= 40 && /^\d{4}(-|$)/.test(v) && Number.isFinite(Date.parse(v)) ? v : undefined);
const num = (min: number, max: number): Clean => (v) => (typeof v === "number" && v >= min && v <= max ? v : undefined);
const int = (min: number, max: number): Clean => (v) => (Number.isInteger(v) ? num(min, max)(v) : undefined);
const one = (...values: string[]): Clean => (v) => (values.includes(v as string) ? v : undefined);
const bool: Clean = (v) => (typeof v === "boolean" ? v : undefined);
const texts: Clean = (v) => (Array.isArray(v) && v.length <= MAX_LIST && v.every((x) => text(x) !== undefined) ? [...v] : undefined);
const shape = (need: Record<string, Clean>, may: Record<string, Clean> = {}): Clean => (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, clean] of [...Object.entries(need), ...Object.entries(may)]) {
    const raw = (v as Record<string, unknown>)[k];
    const x = raw === undefined || raw === null ? undefined : clean(raw);
    if (x !== undefined) out[k] = x;
    else if (k in need) return undefined;
  }
  return out;
};
const listOf = (item: Clean): Clean => (v) => {
  if (!Array.isArray(v) || v.length > MAX_LIST) return undefined;
  const out = v.map(item);
  return out.includes(undefined) ? undefined : out;
};
const MANY = 1e9;
const fsrsShape = shape(
  {
    due: date, stability: num(0, MANY), difficulty: num(0, 10), elapsed_days: num(0, MANY), scheduled_days: num(0, MANY),
    learning_steps: int(0, MANY), reps: int(0, MANY), lapses: int(0, MANY), state: int(0, 3),
  },
  { last_review: date },
);
const wordShape = shape({ headword: text, fa: texts, example: text });
/** The apps drop a word without these, and that would look like a delete. */
const word: Clean = (v) => {
  const w = wordShape(v) as { headword: string; fa: string[] } | undefined;
  return w && w.headword && w.fa.length ? w : undefined;
};
/** The scheduler cannot go on from a learned card without stability. */
const state: Clean = (v) => {
  const s = fsrsShape(v) as { state: number; stability: number } | undefined;
  return s && (s.state === 0 || s.stability > 0) ? s : undefined;
};

/**
 * How two values of one field join.
 * last: the later change. once: the earlier one, for things written a single time.
 * flag: once true, stays true. max: the greater text, for dates that only move forward.
 */
export type Rule = "last" | "once" | "flag" | "max";
type Field = [Clean, Rule?];
interface Spec {
  fields: Record<string, Field>;
  /** Without these a row means nothing: it is not sent, and not accepted. */
  need?: string[];
  /** Written once and never changed. The content is part of the id, so two versions are two records. */
  frozen?: string[];
  /** Goes on and off (hidden, known). The latest one wins, also for the first time. */
  toggle?: true;
  /** The name stays after a delete, because new work from another device may still need it. */
  keeps?: true;
}

export const SPECS = {
  decks: { fields: { name: [text], createdAt: [date] }, need: ["name"], keeps: true },
  cards: {
    fields: {
      /** One field for all sides: a question from one device never meets an answer from another. */
      text: [shape({ front: text, back: text }, { example: text, fa: text })],
      deckId: [id], media: [listOf(shape({ id, side: one("front", "back") }, { kind: one("audio") }))], tags: [texts], edited: [bool, "flag"],
      source: [one("manual", "practice", "error", "sample", "word", "chat", "photo")], sourceId: [id], createdAt: [date],
      /** Only for a card without reviews. With reviews, the schedule comes from them. */
      fsrs: [state, "once"],
    },
    need: ["text", "deckId"],
  },
  reviews: {
    fields: { cardId: [id, "once"], rating: [int(1, 4), "once"], reviewedAt: [date, "once"], before: [state, "once"], after: [state, "once"], schedulerVersion: [id, "once"] },
    need: ["cardId", "rating", "reviewedAt"],
    frozen: ["cardId", "rating", "reviewedAt", "before", "after", "schedulerVersion"],
  },
  situations: { fields: { text: [text], context: [text], goal: [text], sourceType: [one("manual", "sample")], createdAt: [date] }, need: ["text"] },
  exercises: {
    fields: {
      situationId: [id], kind: [one("base", "transfer")], question: [text], goal: [text], hint: [text], sample: [text],
      targetPhrase: [text], version: [int(0, MANY)], createdAt: [date],
    },
    need: ["situationId", "question"],
  },
  attempts: {
    fields: {
      exerciseId: [id, "once"], situationId: [id, "once"], kind: [one("base", "transfer"), "once"], questionVersion: [int(0, MANY), "once"],
      questionText: [text, "once"], firstAnswer: [text, "once"], usedHint: [bool, "once"], startedAt: [date, "once"], createdAt: [date, "once"],
      usedSample: [bool, "flag"], usedAi: [bool, "flag"], focusPoint: [text], rewrite: [text], transferScore: [int(0, 2)], scoreReason: [text],
    },
    need: ["exerciseId", "situationId", "firstAnswer"],
    frozen: ["exerciseId", "situationId", "kind", "questionVersion", "questionText", "firstAnswer", "usedHint", "startedAt", "createdAt"],
  },
  errors: { fields: { title: [text], reason: [text], createdAt: [date] }, need: ["title"], keeps: true },
  occurrences: { fields: { errorId: [id], original: [text], corrected: [text], attemptId: [id], createdAt: [date] }, need: ["errorId", "original"] },
  chats: { fields: { partnerId: [id], partnerName: [text], createdAt: [date], updatedAt: [date, "max"], coachNote: [text] }, need: ["partnerId"] },
  messages: { fields: { chatId: [id], role: [one("user", "partner")], text: [text], correction: [text], createdAt: [date] }, need: ["chatId", "role", "text"] },
  // The parts of `meta`, one record for each word or setting.
  words: { fields: { word: [word] }, need: ["word"] },
  known: { fields: {}, toggle: true },
  hidden: { fields: {}, toggle: true },
  settings: { fields: { value: [(v) => v] } },
} satisfies Record<string, Spec>;

export type RecordTable = keyof typeof SPECS;
export const RECORD_TABLES = Object.keys(SPECS) as RecordTable[];
export const specOf = (t: RecordTable): Spec => SPECS[t];
export const ruleOf = (t: RecordTable, field: string): Rule => specOf(t).fields[field]?.[1] ?? "last";

/** The only rows of `meta` that travel. Unknown rows stay where they are. */
export const SETTINGS: Record<string, Clean> = {
  newPerDay: int(1, 1000),
  focus: text,
  wordsDay: short(40),
  customPartner: (v) => partnerSchema.safeParse(v).data,
};

/** Kept on the device and never sent: when it was last exported, and that everything was deleted here. */
export const NO_READY = "noReadyContent";
export const LOCAL_META = ["lastExport", NO_READY];

/** Where a thing belongs and when it was made. The learner did not write these, so they are never told as a loss. */
export const NOT_WRITTEN = ["createdAt", "deckId", "errorId", "sourceId", "attemptId", "situationId", "chatId", "partnerId"];

export function cleanField(table: RecordTable, id: string, field: string, v: unknown): unknown {
  if (table === "settings") return field === "value" && Object.hasOwn(SETTINGS, id) ? SETTINGS[id](v) : undefined;
  const fields = specOf(table).fields;
  return Object.hasOwn(fields, field) ? fields[field][0](v) : undefined;
}

/** The sides of a card are separate in a row and one field in a record. */
const SIDES = ["front", "back", "example", "fa"];
export function fieldsOfRow(table: RecordTable, row: Record<string, unknown>): Record<string, unknown> {
  if (table !== "cards") return row;
  const rest = Object.fromEntries(Object.entries(row).filter(([f]) => !SIDES.includes(f)));
  return { ...rest, text: Object.fromEntries(SIDES.filter((f) => row[f] != null).map((f) => [f, row[f]])) };
}
export function rowOfFields(table: RecordTable, fields: Record<string, unknown>): Record<string, unknown> {
  if (table !== "cards") return fields;
  if (!("text" in fields)) return fields;
  const { text: sides, ...rest } = fields;
  return { ...rest, ...Object.fromEntries(SIDES.map((f) => [f, (sides as Record<string, unknown> | null)?.[f] ?? null])) };
}

export const goodId = (v: unknown): v is string => id(v) !== undefined;
export const lacks = (table: RecordTable, values: Record<string, unknown>) => (specOf(table).need ?? []).find((f) => values[f] == null);

/** Record id of a row that is written once: the row's id and a print of what was written. */
export function frozenId(table: RecordTable, rowId: string, values: Record<string, unknown>): string {
  const body = Object.fromEntries((specOf(table).frozen ?? []).map((f) => [f, values[f] ?? undefined]));
  const tail = `~${print(canonical(body))}`;
  return rowId.endsWith(tail) ? rowId : rowId + tail;
}
export const baseId = (id: string) => id.replace(/~[0-9a-f]{16}$/, "");

/** The learner's own things have a plain random id. Ids from the admin have a prefix or a readable name. */
const OWN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isReadyDeck = (id: string) => !OWN.test(id);

/** A thing that came from the content download, not from the learner. */
export function isReady(r: SyncRecord): boolean {
  const v = (f: string) => r.cells[f]?.v;
  if (r.table === "decks") return isReadyDeck(r.id);
  if (r.table === "cards") return v("source") === "sample";
  if (r.table === "situations") return v("sourceType") === "sample";
  return r.table === "exercises" && r.id.startsWith(`${v("situationId")}:`);
}

// ---------------------------------------------------------------- reading what arrives

/** `update_app`: made by a newer app. Stop syncing and ask for an update; nothing is lost. */
export class RecordError extends Error {
  constructor(readonly code: "update_app" | "damaged") {
    super(code === "update_app" ? "این داده با نسخهٔ جدیدتری ساخته شده است. برنامه را به‌روز کن." : "این داده خراب است و خوانده نشد.");
  }
}

const goodStamp = (s: unknown): s is Stamp => typeof s === "string" && STAMP.test(s) && stampTime(s) < MAX_TIME && (!isBirth(s) || stampTime(s) === 0);
const goodPast = (v: unknown) =>
  v === undefined || (Array.isArray(v) && v.length > 0 && v.length <= MAX_LIST
    && [...v].every((m) => typeof m === "string" && (isPrint(m) ? /^0:[0-9a-f]{16}$/.test(m) : goodStamp(m) && !isBirth(m)))
    && same(joinMarks(v), v));
const fits = (clean: unknown, v: unknown) => clean !== undefined && same(clean, v);
/** Checked before anything walks through the value, because a very deep one stops the program. */
const flat = (v: unknown, depth = 6): boolean => !v || typeof v !== "object" || (depth > 0 && Object.values(v).every((x) => flat(x, depth - 1)));

/** Check one decrypted record. The error never holds the learner's text. */
export function parseRecord(input: unknown): SyncRecord {
  const bad = () => new RecordError("damaged");
  if (!input || typeof input !== "object") throw bad();
  const r = input as Partial<SyncRecord>;
  if (typeof r.format !== "number") throw bad();
  if (r.format > RECORD_FORMAT) throw new RecordError("update_app");
  const { table, id, life } = r;
  if (r.format !== RECORD_FORMAT || typeof table !== "string" || !Object.hasOwn(SPECS, table) || !goodId(id)) throw bad();
  if (typeof life?.on !== "boolean" || !goodStamp(life.at) || !goodPast(life.past)) throw bad();
  if (!r.cells || typeof r.cells !== "object" || Array.isArray(r.cells)) throw bad();
  const cells: Record<string, Cell> = {};
  for (const [f, c] of Object.entries(r.cells)) {
    if (!c || !goodStamp(c.at) || !goodPast(c.past) || c.v === undefined || !flat(c.v)) throw bad();
    const known = table === "settings" ? f === "value" && Object.hasOwn(SETTINGS, id) : Object.hasOwn(specOf(table).fields, f);
    if (!known || (c.v !== null && !fits(cleanField(table, id, f, c.v), c.v))) throw bad();
    cells[f] = { v: c.v, at: c.at, ...(c.past && { past: c.past }) };
  }
  const values = Object.fromEntries(Object.entries(cells).map(([f, c]) => [f, c.v]));
  if (life.on ? lacks(table, values) || (table === "settings" && !cells.value) : !specOf(table).keeps && Object.keys(cells).length) throw bad();
  if (table === "words" && !isMine({ id })) throw bad();
  if (life.on && specOf(table).frozen && frozenId(table, baseId(id), values) !== id) throw bad();
  return { format: RECORD_FORMAT, table, id, life: { on: life.on, at: life.at, ...(life.past && { past: life.past }) }, cells };
}
