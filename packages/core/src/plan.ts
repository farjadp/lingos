import type { Published } from "./content";
import { dayKey } from "./format";
import { isTooSoon } from "./learn";
import { isMine } from "./mywords";
import { normalize } from "./text";
import type { Attempt, Card, Exercise, ReviewEvent, Situation } from "./types";

/**
 * What to do today, chosen from any amount of content. The learner never has to
 * scroll through a list to start: 20 cards or 2000 give the same short day.
 */

/** New cards and new words a day. More than this comes back as a pile of reviews next week. */
export const NEW_PER_DAY = 10;
export const NEW_PER_DAY_OPTIONS = [5, 10, 15, 20];
/** Cards in one sitting, about three minutes. */
export const SITTING = 20;
/** Rows a list shows at first, and adds with each tap. */
export const ROWS = 20;

export const perDayOf = (saved: unknown) =>
  NEW_PER_DAY_OPTIONS.includes(saved as number) ? (saved as number) : NEW_PER_DAY;

const today = (iso: string, now: Date) => dayKey(new Date(iso)) === dayKey(now);
const isNew = (c: Card) => c.fsrs.state === 0;

/**
 * Cards to review now. Cards seen before always come, first. New ones are limited
 * by day; one deck opened on its own has its own limit, so no deck waits for ever.
 */
export function cardQueue(
  d: { cards: Card[]; reviews: ReviewEvent[] },
  o: { perDay: number; deckId?: string | null; extra?: number; now?: Date },
) {
  const now = o.now ?? new Date();
  const iso = now.toISOString();
  const mine = o.deckId ? d.cards.filter((c) => c.deckId === o.deckId) : d.cards;
  const ids = o.deckId ? new Set(mine.map((c) => c.id)) : null;
  const started = new Set(
    d.reviews.filter((r) => r.before.state === 0 && today(r.reviewedAt, now) && (!ids || ids.has(r.cardId))).map((r) => r.cardId),
  ).size;
  const known = mine.filter((c) => !isNew(c));
  const due = known.filter((c) => c.due <= iso).sort((a, b) => a.due.localeCompare(b.due));
  // What the learner saved comes before ready-made cards.
  const fresh = mine.filter(isNew).sort(
    (a, b) => Number(a.source === "sample") - Number(b.source === "sample") || a.createdAt.localeCompare(b.createdAt),
  );
  const room = Math.max(0, o.perDay + (o.extra ?? 0) - started);
  const later = known.filter((c) => c.due > iso).reduce((m, c) => (!m || c.due < m ? c.due : m), "");
  return {
    queue: [...due, ...fresh.slice(0, room)],
    due: due.length,
    fresh: Math.min(room, fresh.length),
    /** New cards that wait for another day. */
    waiting: Math.max(0, fresh.length - room),
    nextDue: later || null,
  };
}

export const WORD_STATES = ["new", "learning", "known"] as const;
export type WordState = (typeof WORD_STATES)[number];
export const WORD_STATE_FA: Record<WordState, string> = { new: "تازه", learning: "در حال یادگیری", known: "بلدم" };

/** Known: the learner said so, or its card is remembered for three weeks or more. */
export function wordStates(words: Published<"word">[], cards: Card[], known: string[]): Map<string, WordState> {
  const card = new Map(cards.filter((c) => c.source === "word" && c.sourceId).map((c) => [c.sourceId, c]));
  const said = new Set(known);
  return new Map(words.map((w) => {
    const c = card.get(w.id);
    if (c) return [w.id, c.fsrs.state === 2 && c.fsrs.stability >= 21 ? "known" : "learning"];
    return [w.id, said.has(w.id) ? "known" : "new"];
  }));
}

const FREQUENCY_ORDER = { common: 0, occasional: 1, rare: 2 };
/** New words to meet today: the learner's own first, then common ones. */
export function newWords(
  words: Published<"word">[],
  states: Map<string, WordState>,
  cards: Card[],
  o: { perDay: number; topic?: string; extra?: number; now?: Date },
) {
  const now = o.now ?? new Date();
  const added = cards.filter((c) => c.source === "word" && c.sourceId && today(c.createdAt, now)).length;
  const left = words
    .filter((w) => states.get(w.id) === "new" && (!o.topic || w.topic === o.topic))
    .sort((a, b) => Number(isMine(b)) - Number(isMine(a)) || FREQUENCY_ORDER[a.frequency] - FREQUENCY_ORDER[b.frequency]);
  const room = Math.max(0, o.perDay + (o.extra ?? 0) - added);
  return { words: left.slice(0, room), added, left: left.length };
}

export const wordTopics = (words: Published<"word">[]) =>
  [...new Set(words.map((w) => w.topic).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b, "fa"));

export const PRACTICE_STATES = ["draft", "new", "test", "wait", "done"] as const;
export type PracticeState = (typeof PRACTICE_STATES)[number];
export const PRACTICE_STATE_FA: Record<PracticeState, string> = {
  draft: "نیمه‌کاره", new: "تازه", test: "آمادهٔ آزمون", wait: "آزمون از فردا", done: "انجام‌شده",
};

export interface PracticeRow {
  situation: Situation;
  base?: Exercise;
  tests: Exercise[];
  state: PracticeState;
  /** What the main button starts. */
  next?: Exercise;
  tries: number;
  lastScore?: 0 | 1 | 2;
}

/** One row for each situation, newest first, with the one thing to do next. */
export function practiceRows(
  d: { situations: Situation[]; exercises: Exercise[]; attempts: Attempt[] },
  now = new Date(),
): PracticeRow[] {
  const group = <T extends { situationId: string }>(list: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of list) m.set(x.situationId, [...(m.get(x.situationId) ?? []), x]);
    return m;
  };
  const exercises = group(d.exercises);
  const attempts = group([...d.attempts].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  return [...d.situations].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((situation) => {
    const mine = exercises.get(situation.id) ?? [];
    const tried = attempts.get(situation.id) ?? [];
    const base = mine.find((e) => e.kind === "base");
    const tests = mine.filter((e) => e.kind === "transfer");
    const tries = tried.filter((a) => a.kind === "base").length;
    const open = tests.find((t) => !tried.some((a) => a.exerciseId === t.id));
    const state: PracticeState = !base ? "draft" : !tries ? "new" : !open ? "done" : isTooSoon(open, tried, now) ? "wait" : "test";
    const lastScore = tried.filter((a) => a.transferScore !== undefined).at(-1)?.transferScore;
    return { situation, base, tests, state, tries, lastScore, next: state === "test" || state === "wait" ? open : base };
  });
}

/** Exercises worth doing now, best first: tests that are ready, then the learner's own moments, then ready-made ones. */
export function practiceQueue(rows: PracticeRow[], context?: string): (PracticeRow & { next: Exercise })[] {
  const rank = (r: PracticeRow) => (r.state === "test" ? 0 : r.situation.sourceType === "manual" ? 1 : 2);
  return rows
    .filter((r): r is PracticeRow & { next: Exercise } => (r.state === "test" || r.state === "new") && !!r.next && (!context || r.situation.context === context))
    .sort((a, b) => rank(a) - rank(b));
}

/** Search in any mix of Persian and English texts. Every word of the query must be there. */
export function matches(query: string, ...texts: (string | undefined)[]): boolean {
  const q = normalize(query);
  if (!q) return true;
  const all = normalize(texts.filter(Boolean).join(" "));
  return q.split(" ").every((part) => all.includes(part));
}

export interface DayStep {
  key: "review" | "words" | "practice";
  /** Things left to do. */
  left: number;
  done: boolean;
  minutes: number;
}

export const STEP_FA: Record<DayStep["key"], string> = { review: "مرور کارت‌ها", words: "واژه‌های تازه", practice: "یک موقعیت از کار" };

/** The short path for today. Steps with nothing to do and nothing done are left out. */
export function dayPlan(d: { queue: number; reviewedToday: number; words: number; wordsToday: number; practice: number; practisedToday: number }): DayStep[] {
  const sitting = Math.min(d.queue, Math.max(0, SITTING - d.reviewedToday));
  const steps: DayStep[] = [
    // One sitting is enough for a day. A backlog is never shown as today's debt.
    { key: "review", left: sitting, done: sitting === 0, minutes: Math.ceil(sitting / 6) },
    { key: "words", left: d.words, done: d.words === 0, minutes: Math.ceil(d.words / 3) },
    { key: "practice", left: d.practisedToday ? 0 : Math.min(1, d.practice), done: d.practisedToday > 0 || d.practice === 0, minutes: 4 },
  ];
  const did = { review: d.reviewedToday, words: d.wordsToday, practice: d.practisedToday };
  return steps.filter((s) => s.left > 0 || did[s.key] > 0);
}

/** Where the learner needs English most comes first. Nothing is hidden. */
const focusFirst = <T extends { situation: Situation }>(rows: T[], focus?: string) =>
  focus ? [...rows].sort((a, b) => Number(b.situation.context === focus) - Number(a.situation.context === focus)) : rows;

/** Everything the "today" screen shows, from the raw data on the device. */
export function todayPlan(
  d: { cards: Card[]; reviews: ReviewEvent[]; situations: Situation[]; exercises: Exercise[]; attempts: Attempt[]; words: Published<"word">[]; known: string[];
    /** The day the learner last went through the new words. They may have saved none, and that is fine. */
    wordsDay?: unknown },
  o: { perDay: number; focus?: string; now?: Date },
) {
  const now = o.now ?? new Date();
  const met = d.wordsDay === dayKey(now);
  const q = cardQueue(d, { ...o, now });
  const fresh = newWords(d.words, wordStates(d.words, d.cards, d.known), d.cards, { ...o, now });
  const practice = focusFirst(practiceQueue(practiceRows(d, now)), o.focus);
  const steps = dayPlan({
    queue: q.queue.length, reviewedToday: d.reviews.filter((r) => today(r.reviewedAt, now)).length,
    words: met ? 0 : fresh.words.length, wordsToday: fresh.added + Number(met),
    practice: practice.length, practisedToday: d.attempts.filter((a) => today(a.createdAt, now)).length,
  });
  return { steps, next: steps.find((s) => !s.done), exercise: practice[0]?.next, minutes: steps.reduce((n, s) => n + (s.done ? 0 : s.minutes), 0) };
}

export interface PlanDay {
  date: string;
  reviews: number;
  words: number;
  practice?: { question: string; context: string; test: boolean };
  minutes: number;
}

/**
 * The next seven days, today first, so the learner sees where this goes before the first tap.
 * It follows the same limits as the real days. Later days are an estimate: grades move the cards.
 */
export function weekPlan(
  d: Parameters<typeof todayPlan>[0],
  o: { perDay: number; focus?: string; now?: Date },
): PlanDay[] {
  const now = o.now ?? new Date();
  const first = todayPlan(d, { ...o, now });
  const left = (key: DayStep["key"]) => first.steps.find((s) => s.key === key)?.left ?? 0;
  const day = (i: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
  const due = Array.from({ length: 7 }, () => 0);
  const index = new Map(due.map((_, i) => [dayKey(day(i)), i]));
  let fresh = 0;
  for (const c of d.cards) {
    if (isNew(c)) fresh++;
    else {
      const i = c.due <= now.toISOString() ? 0 : index.get(dayKey(new Date(c.due)));
      if (i !== undefined) due[i]++;
    }
  }
  let words = [...wordStates(d.words, d.cards, d.known).values()].filter((s) => s === "new").length;
  const waiting = focusFirst(practiceQueue(practiceRows(d, now)), o.focus)
    .map((r) => ({ question: r.next.question, context: r.situation.context, test: r.state === "test", then: r.state === "new" ? r.tests[0] : undefined }));
  let late = 0;
  return due.map((n, i) => {
    const today = i === 0;
    const room = Math.min(o.perDay, fresh);
    const all = n + late + room;
    const reviews = today ? left("review") : Math.min(SITTING, all);
    fresh -= room;
    late = Math.max(0, all - SITTING);
    const meet = today ? left("words") : Math.min(o.perDay, words);
    words -= meet;
    fresh += meet;
    const did = today && !left("practice") ? undefined : waiting.shift();
    // The new situation comes a day after its exercise.
    if (did?.then) waiting.unshift({ question: did.then.question, context: did.context, test: true, then: undefined });
    return {
      date: day(i).toISOString(), reviews, words: meet,
      practice: did && { question: did.question, context: did.context, test: did.test },
      minutes: Math.ceil(reviews / 6) + Math.ceil(meet / 3) + (did ? 4 : 0),
    };
  });
}
