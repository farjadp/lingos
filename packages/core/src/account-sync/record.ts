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
const MAX_TIME = 8.64e15;
const MAX_COUNT = 9999999;
const stamp = (t: number, n: number, device: string): Stamp =>
  `${String(t).padStart(16, "0")}.${String(n).padStart(7, "0")}.${device}`;
const STAMP = /^\d{16}\.\d{7}\.[A-Za-z0-9-]{0,64}$/;
export const stampTime = (s: Stamp) => Number(s.slice(0, 16));

/** For data from before the account. Its real change time is unknown, so any later change wins over it. */
export const BIRTH = stamp(0, 0, "");
/** Same, for a card the learner is known to have changed. */
export const BIRTH_EDITED = stamp(0, 1, "");

export interface Clock { device: string; now: Date }

/** Gives stamps later than every stamp this device has seen, whatever its clock says. */
export function ticker(records: Iterable<SyncRecord>, clock: Clock): () => Stamp {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(clock.device)) throw new Error("device id is not valid");
  let last = BIRTH;
  for (const r of records) for (const s of stampsOf(r)) if (s > last) last = s;
  let t = stampTime(last);
  let n = Number(last.slice(17, 24));
  const now = clock.now.getTime();
  if (now > t && now <= MAX_TIME) [t, n] = [Math.floor(now), -1];
  return () => {
    if (++n > MAX_COUNT) [t, n] = [t + 1, 0];
    return stamp(t, n, clock.device);
  };
}

export interface Cell { v: unknown; at: Stamp }
export interface SyncRecord {
  format: number;
  table: RecordTable;
  id: string;
  /** Deleted when `on` is false. Fields belong to one life: a deleted thing drops them. */
  life: { on: boolean; at: Stamp };
  cells: Record<string, Cell>;
}
export type RecordSet = ReadonlyMap<string, SyncRecord>;

export const recordKey = (r: Pick<SyncRecord, "table" | "id">) => `${r.table}/${r.id}`;
export const toSet = (list: Iterable<SyncRecord>): Map<string, SyncRecord> => {
  const m = new Map<string, SyncRecord>();
  for (const r of list) m.set(recordKey(r), r);
  return m;
};
export function* stampsOf(r: SyncRecord) {
  yield r.life.at;
  for (const f in r.cells) yield r.cells[f].at;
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

// ---------------------------------------------------------------- fields

/** Returns a clean copy, or undefined when the value cannot be used. */
type Clean = (v: unknown) => unknown;
const text: Clean = (v) => (typeof v === "string" ? v : undefined);
const num: Clean = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const bool: Clean = (v) => (typeof v === "boolean" ? v : undefined);
const texts: Clean = (v) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? [...v] : undefined);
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
  if (!Array.isArray(v)) return undefined;
  const out = v.map(item);
  return out.includes(undefined) ? undefined : out;
};
const state = shape(
  { due: text, stability: num, difficulty: num, elapsed_days: num, scheduled_days: num, learning_steps: num, reps: num, lapses: num, state: num },
  { last_review: text },
);

/**
 * How two values of one field join.
 * last: the later change. once: the earlier one, for things written a single time.
 * flag: once true, stays true. max: the greater text, for dates that only move forward.
 */
export type Rule = "last" | "once" | "flag" | "max";
type Field = [Clean, Rule?];
interface Spec {
  fields: Record<string, Field>;
  /** Written once and never changed. The content is part of the id, so two versions are two records. */
  frozen?: string[];
  /** Goes on and off (hidden, known). The latest one wins, also for the first time. */
  toggle?: true;
  /** The name stays after a delete, because new work from another device may still need it. */
  keeps?: true;
}

export const SPECS = {
  decks: { fields: { name: [text], createdAt: [text] }, keeps: true },
  cards: {
    fields: {
      deckId: [text], front: [text], back: [text], example: [text], fa: [text],
      media: [listOf(shape({ id: text, side: text }, { kind: text }))], tags: [texts], edited: [bool, "flag"],
      source: [text], sourceId: [text], createdAt: [text],
      /** Only for a card without reviews. With reviews, the schedule comes from them. */
      fsrs: [state, "once"],
    },
  },
  reviews: {
    fields: { cardId: [text, "once"], rating: [num, "once"], reviewedAt: [text, "once"], before: [state, "once"], after: [state, "once"], schedulerVersion: [text, "once"] },
    frozen: ["cardId", "rating", "reviewedAt", "before", "after", "schedulerVersion"],
  },
  situations: { fields: { text: [text], context: [text], goal: [text], sourceType: [text], createdAt: [text] } },
  exercises: {
    fields: {
      situationId: [text], kind: [text], question: [text], goal: [text], hint: [text], sample: [text],
      targetPhrase: [text], version: [num], createdAt: [text],
    },
  },
  attempts: {
    fields: {
      exerciseId: [text, "once"], situationId: [text, "once"], kind: [text, "once"], questionVersion: [num, "once"],
      questionText: [text, "once"], firstAnswer: [text, "once"], usedHint: [bool, "once"], startedAt: [text, "once"], createdAt: [text, "once"],
      usedSample: [bool, "flag"], usedAi: [bool, "flag"], focusPoint: [text], rewrite: [text], transferScore: [num], scoreReason: [text],
    },
    frozen: ["exerciseId", "situationId", "kind", "questionVersion", "questionText", "firstAnswer", "usedHint", "startedAt", "createdAt"],
  },
  errors: { fields: { title: [text], reason: [text], createdAt: [text] }, keeps: true },
  occurrences: { fields: { errorId: [text], original: [text], corrected: [text], attemptId: [text], createdAt: [text] } },
  chats: { fields: { partnerId: [text], partnerName: [text], createdAt: [text], updatedAt: [text, "max"], coachNote: [text] } },
  messages: { fields: { chatId: [text], role: [text], text: [text], correction: [text], createdAt: [text] } },
  // The parts of `meta`, one record for each word or setting.
  words: { fields: { word: [shape({ headword: text, fa: texts, example: text })] } },
  known: { fields: {}, toggle: true },
  hidden: { fields: {}, toggle: true },
  settings: { fields: { value: [(v) => v] } },
} satisfies Record<string, Spec>;

export type RecordTable = keyof typeof SPECS;
export const RECORD_TABLES = Object.keys(SPECS) as RecordTable[];
export const specOf = (t: RecordTable): Spec => SPECS[t];
export const ruleOf = (t: RecordTable, field: string): Rule => specOf(t).fields[field]?.[1] ?? "last";

/** The only rows of `meta` that travel. `lastExport` belongs to one device, and unknown rows stay where they are. */
export const SETTINGS: Record<string, Clean> = {
  newPerDay: num,
  focus: text,
  wordsDay: text,
  customPartner: (v) => partnerSchema.safeParse(v).data,
};

export function cleanField(table: RecordTable, id: string, field: string, v: unknown): unknown {
  if (table === "settings") return field === "value" && Object.hasOwn(SETTINGS, id) ? SETTINGS[id](v) : undefined;
  const fields = specOf(table).fields;
  return Object.hasOwn(fields, field) ? fields[field][0](v) : undefined;
}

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

/** Check one decrypted record. The error never holds the learner's text. */
export function parseRecord(input: unknown): SyncRecord {
  const bad = () => new RecordError("damaged");
  if (!input || typeof input !== "object") throw bad();
  const r = input as Partial<SyncRecord>;
  if (typeof r.format !== "number") throw bad();
  if (r.format > RECORD_FORMAT) throw new RecordError("update_app");
  const { table, id, life } = r;
  if (r.format !== RECORD_FORMAT || typeof table !== "string" || !Object.hasOwn(SPECS, table) || typeof id !== "string" || !id) throw bad();
  if (typeof life?.on !== "boolean" || typeof life.at !== "string" || !STAMP.test(life.at) || stampTime(life.at) > MAX_TIME) throw bad();
  if (!r.cells || typeof r.cells !== "object" || Array.isArray(r.cells)) throw bad();
  const cells: Record<string, Cell> = {};
  for (const [f, c] of Object.entries(r.cells)) {
    if (!c || typeof c.at !== "string" || !STAMP.test(c.at) || stampTime(c.at) > MAX_TIME || c.v === undefined) throw bad();
    const known = table === "settings" ? f === "value" && Object.hasOwn(SETTINGS, id) : Object.hasOwn(specOf(table).fields, f);
    if (!known || (c.v !== null && !same(cleanField(table, id, f, c.v) ?? null, c.v))) throw bad();
    cells[f] = { v: c.v, at: c.at };
  }
  if (table === "words" && !isMine({ id })) throw bad();
  if (life.on && specOf(table).frozen) {
    const values = Object.fromEntries(Object.entries(cells).map(([f, c]) => [f, c.v]));
    if (frozenId(table, baseId(id), values) !== id) throw bad();
  }
  return { format: RECORD_FORMAT, table, id, life: { on: life.on, at: life.at }, cells };
}
