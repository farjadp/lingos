import { describe, expect, it } from "vitest";
import {
  cardQueue, dayPlan, DEFAULT_CONTENT, matches, newFsrsState, newWords, perDayOf, practiceQueue, practiceRows, reviewCard, todayPlan, weekPlan, wordsFromCsv, wordStates,
  type Attempt, type Card, type Exercise, type Published, type ReviewEvent, type Situation,
} from "./index";

const now = new Date("2026-06-10T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86400000);
const card = (id: string, o: Partial<Card> = {}, made = ago(2)): Card => {
  const f = newFsrsState(made);
  return { id, deckId: "d", front: id, back: id, source: "sample", createdAt: f.due, due: f.due, fsrs: f, ...o };
};
const many = (n: number, o?: Partial<Card>) => Array.from({ length: n }, (_, i) => card(`c${i}`, o));
const word = (i: number, o: Partial<Published<"word">> = {}): Published<"word"> => ({ ...DEFAULT_CONTENT.word[0], id: `w${i}`, headword: `word${i}`, ...o });

describe("cards for today", () => {
  it("a thousand new cards are still ten a day", () => {
    const q = cardQueue({ cards: many(1000), reviews: [] }, { perDay: 10, now });
    expect([q.queue.length, q.fresh, q.waiting]).toEqual([10, 10, 990]);
  });
  it("cards started today use up the limit, asking for more adds to it", () => {
    const cards = many(30);
    const reviews: ReviewEvent[] = [];
    for (let i = 0; i < 10; i++) {
      const r = reviewCard(cards[i], 4, `r${i}`, now);
      cards[i] = r.card;
      reviews.push(r.event);
    }
    expect(cardQueue({ cards, reviews }, { perDay: 10, now }).queue).toHaveLength(0);
    expect(cardQueue({ cards, reviews }, { perDay: 10, extra: 10, now }).queue).toHaveLength(10);
    expect(cardQueue({ cards, reviews }, { perDay: 10, now: new Date(now.getTime() + 86400000) }).fresh).toBe(10);
  });
  it("known cards are never held back, and come before new ones", () => {
    const old = Array.from({ length: 50 }, (_, i) => reviewCard(card(`old${i}`), 3, "e", ago(40)).card);
    const q = cardQueue({ cards: [...many(5), ...old], reviews: [] }, { perDay: 10, now });
    expect(q.due).toBe(50);
    expect(q.queue[0].id).toMatch(/^old/);
    expect(q.queue).toHaveLength(55);
  });
  it("the learner's own new cards come before ready-made ones", () => {
    const q = cardQueue({ cards: [...many(20), card("mine", { source: "word" }, ago(1))], reviews: [] }, { perDay: 10, now });
    expect(q.queue[0].id).toBe("mine");
  });
  it("a deck opened on its own has its own limit", () => {
    const first = many(10).map((c) => reviewCard(c, 4, `r${c.id}`, now));
    const cards = [...first.map((r) => r.card), card("x", { deckId: "other" })];
    const reviews = first.map((r) => r.event);
    expect(cardQueue({ cards, reviews }, { perDay: 10, now }).queue).toHaveLength(0);
    expect(cardQueue({ cards, reviews }, { perDay: 10, deckId: "other", now }).queue).toHaveLength(1);
  });
});

describe("words for today", () => {
  it("offers common words first and stops at the daily number", () => {
    const words = [...Array.from({ length: 1000 }, (_, i) => word(i, { frequency: "rare" })), word(5000, { frequency: "common" })];
    const w = newWords(words, wordStates(words, [], []), [], { perDay: 10, now });
    expect(w.words).toHaveLength(10);
    expect(w.words[0].id).toBe("w5000");
    expect(w.left).toBe(1001);
  });
  it("knows what is new, being learned and known", () => {
    const words = [word(1), word(2), word(3), word(4)];
    const known = card("k", { source: "word", sourceId: "w2" });
    const cards = [card("l", { source: "word", sourceId: "w1" }), { ...known, fsrs: { ...known.fsrs, state: 2, stability: 30 } }];
    const s = wordStates(words, cards, ["w3"]);
    expect([...s.values()]).toEqual(["learning", "known", "known", "new"]);
    expect(newWords(words, s, cards, { perDay: 10, now }).words.map((w) => w.id)).toEqual(["w4"]);
  });
  it("can follow one topic", () => {
    const words = [word(1, { topic: "خانه" }), word(2)];
    expect(newWords(words, wordStates(words, [], []), [], { perDay: 10, topic: "خانه", now }).words.map((w) => w.id)).toEqual(["w1"]);
  });
  it("ignores a broken daily number", () => {
    expect([perDayOf(5), perDayOf("5"), perDayOf(1e9), perDayOf(undefined)]).toEqual([5, 10, 10, 10]);
  });
});

describe("practice for today", () => {
  const sit = (id: string, o: Partial<Situation> = {}): Situation => ({ id, text: id, context: "جلسهٔ تیم", goal: "g", sourceType: "sample", createdAt: ago(5).toISOString(), ...o });
  const ex = (s: string, kind: "base" | "transfer"): Exercise => ({ id: `${s}:${kind}`, situationId: s, kind, question: "q", goal: "g", version: 1, createdAt: ago(5).toISOString() });
  const did = (s: string, kind: "base" | "transfer", days: number, transferScore?: 0 | 1 | 2): Attempt => ({
    id: `${s}${kind}${days}`, exerciseId: `${s}:${kind}`, situationId: s, kind, questionVersion: 1, firstAnswer: "a", usedHint: false, usedSample: false,
    startedAt: "", createdAt: ago(days).toISOString(), transferScore,
  });
  const situations = ["fresh", "wait", "ready", "done", "mine", "draft"].map((id) => sit(id, id === "mine" ? { sourceType: "manual" } : {}));
  const exercises = ["fresh", "wait", "ready", "done", "mine"].flatMap((s) => [ex(s, "base"), ex(s, "transfer")]);
  const attempts = [did("wait", "base", 0.1), did("ready", "base", 3), did("done", "base", 3), did("done", "transfer", 1, 2)];

  it("gives each situation one state and one next step", () => {
    const rows = Object.fromEntries(practiceRows({ situations, exercises, attempts }, now).map((r) => [r.situation.id, r]));
    expect(Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.state]))).toEqual(
      { fresh: "new", wait: "wait", ready: "test", done: "done", mine: "new", draft: "draft" });
    expect(rows.done.lastScore).toBe(2);
    expect(rows.ready.next?.kind).toBe("transfer");
  });
  it("queues ready tests, then the learner's own moments, and never a test that is too early", () => {
    expect(practiceQueue(practiceRows({ situations, exercises, attempts }, now)).map((r) => r.situation.id)).toEqual(["ready", "mine", "fresh"]);
  });
  it("puts the day in order and ends it", () => {
    const base = { situations, exercises, words: [word(1)], known: [] as string[], cards: many(3), reviews: [] };
    const start = todayPlan({ ...base, attempts: [] }, { perDay: 10, now });
    expect(start.steps.map((s) => [s.key, s.done])).toEqual([["review", false], ["words", false], ["practice", false]]);
    expect(start.next?.key).toBe("review");
    const end = todayPlan({ ...base, cards: [], known: ["w1"], attempts: [did("fresh", "base", 0)] }, { perDay: 10, now });
    expect(end.next).toBeUndefined();
    expect(end.steps.map((s) => s.key)).toEqual(["practice"]);
  });
});

it("one sitting finishes the day's review, even with a backlog", () => {
  const day = (reviewedToday: number) => dayPlan({ queue: 300, reviewedToday, words: 0, wordsToday: 0, practice: 0, practisedToday: 0 })[0];
  expect(day(0)).toMatchObject({ left: 20, done: false });
  expect(day(20)).toMatchObject({ left: 0, done: true });
});

it("search reads Persian and English, in any order", () => {
  expect(matches("جلسه client", "Client call", "جلسهٔ مشتری")).toBe(true);
  expect(matches("كتري", "کتری")).toBe(true);
  expect(matches("بودجه", "زمان")).toBe(false);
});

it("reads a word list, and never replaces a word that is there", () => {
  const r = wordsFromCsv(`headword,pos,fa,definition,example,exampleFa,topic
agenda,noun,دستور جلسه; برنامه,A list of things to discuss.,What's on the agenda?,در دستور جلسه چیست؟,جلسه
Viable,adj,x,d,y,z,
bad,noun,,d,y,z,`, ["viable"]);
  expect(r.words.map((w) => [w.data.headword, w.data.fa, w.data.topic])).toEqual([["agenda", ["دستور جلسه", "برنامه"], "جلسه"]]);
  expect(r.errors.map((e) => e.line)).toEqual([3, 4]);
  expect(wordsFromCsv("a,b\n1,2").errors[0].message).toContain("headword");
});

describe("the first week", () => {
  const sit = (id: string, context: string): Situation => ({ id, text: id, context, goal: "g", sourceType: "sample", createdAt: ago(1).toISOString() } as Situation);
  const ex = (id: string, situationId: string, kind: "base" | "transfer"): Exercise => ({ id, situationId, kind, question: id, goal: "g", version: 1, createdAt: ago(1).toISOString() });
  const d = {
    cards: many(1000), reviews: [], attempts: [], known: [], words: Array.from({ length: 1000 }, (_, i) => word(i)),
    situations: [sit("a", "A"), sit("b", "B")], exercises: [ex("a1", "a", "base"), ex("b1", "b", "base"), ex("b2", "b", "transfer")],
  };
  it("is short every day, whatever the amount", () => {
    const w = weekPlan(d, { perDay: 10, now });
    expect(w).toHaveLength(7);
    for (const x of w) expect([x.reviews <= 20, x.words, x.minutes <= 12]).toEqual([true, 10, true]);
  });
  it("starts with the place the learner chose, and tests it a day later", () => {
    const w = weekPlan(d, { perDay: 10, focus: "B", now });
    expect(w.slice(0, 4).map((x) => x.practice?.question)).toEqual(["b1", "b2", "a1", undefined]);
    expect(w[1].practice?.test).toBe(true);
    expect(todayPlan(d, { perDay: 10, focus: "B", now }).exercise?.id).toBe("b1");
  });
  it("runs out of words without going below zero", () => {
    expect(weekPlan({ ...d, cards: [], words: d.words.slice(0, 12) }, { perDay: 5, now }).map((x) => x.words)).toEqual([5, 5, 2, 0, 0, 0, 0]);
  });
});
