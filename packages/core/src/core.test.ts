import { describe, expect, it } from "vitest";
import {
  bumpQuestionVersions, cardsFromCsv, uid, CONTENT_KINDS, CONTENT_SCHEMAS, DEFAULT_CONTENT, fa, makeDump, newFsrsState,
  parseBackup, parseBundle, planSync, previewIntervals, reviewCard, searchWords, streak, type Card,
  isTooSoon, progress, serverAddress, todaySummary, type Attempt, type Exercise,
} from "./index";

const card = (): Card => {
  const f = newFsrsState(new Date("2026-01-01T00:00:00Z"));
  return { id: "c", deckId: "d", front: "a", back: "b", source: "manual", createdAt: f.due, due: f.due, fsrs: f };
};
const empty = { situations: [], exercises: [], decks: [], cards: [], hidden: [], answered: [] };

describe("content", () => {
  it("default content passes its own schemas", () => {
    for (const k of CONTENT_KINDS)
      for (const item of DEFAULT_CONTENT[k])
        expect(CONTENT_SCHEMAS[k].safeParse(item).error?.issues ?? []).toEqual([]);
    expect(DEFAULT_CONTENT.partner).toHaveLength(12);
  });
  it("drops bad network items and keeps good ones", () => {
    const b = parseBundle({ word: [{ id: "x" }, DEFAULT_CONTENT.word[0]], deck: "no" });
    expect(b.word.map((w) => w.id)).toEqual(["w-viable"]);
    expect(b.deck).toEqual([]);
  });
  it("raises only the version of the question that changed", () => {
    const s = DEFAULT_CONTENT.situation[0];
    const next = bumpQuestionVersions({ ...s, base: { ...s.base, question: "New?" } }, s);
    expect(next.base.version).toBe(2);
    expect(next.transfers[0].version).toBe(1);
  });
});

describe("scheduler", () => {
  it("orders the four choices and records before and after", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const t = previewIntervals(card(), now).map((o) => o.due.getTime());
    expect([...t].sort((a, b) => a - b)).toEqual(t);
    const r = reviewCard(card(), 3, "e", now);
    expect(r.event.before.state).toBe(0);
    expect(r.card.due).toBe(r.event.after.due);
  });
  it("uses the real answer time for late reviews", () => {
    const late = new Date("2026-03-01T00:00:00Z");
    const r = reviewCard(card(), 4, "e", late);
    expect(new Date(r.card.due) > late).toBe(true);
    expect(r.event.reviewedAt).toBe(late.toISOString());
  });
});

describe("sync", () => {
  it("keeps card schedules and does not bring back deleted items", () => {
    const first = planSync(DEFAULT_CONTENT, empty);
    const reviewed = reviewCard(first.cards[0], 4, "e").card;
    const again = planSync(DEFAULT_CONTENT, {
      ...empty, ...first, cards: [reviewed, ...first.cards.slice(1)], hidden: ["sit-launch-date"],
    });
    expect(again.cards[0].due).toBe(reviewed.due);
    expect(again.situations.some((s) => s.id === "sit-launch-date")).toBe(false);
  });
  it("removes a transfer question that was removed in the admin", () => {
    const first = planSync(DEFAULT_CONTENT, empty);
    const content = { ...DEFAULT_CONTENT, situation: [{ ...DEFAULT_CONTENT.situation[0], transfers: [] }, ...DEFAULT_CONTENT.situation.slice(1)] };
    expect(planSync(content, { ...empty, ...first }).removeExercises).toEqual(["sit-launch-date:t1"]);
  });
});

it("takes down content that was never used, and keeps what was", () => {
  const first = planSync(DEFAULT_CONTENT, empty);
  const used = reviewCard(first.cards[0], 3, "e").card;
  const p = planSync({ situation: [], deck: [] }, {
    ...empty, ...first, cards: [used, ...first.cards.slice(1)], answered: ["sit-launch-date"],
  });
  expect(p.removeSituations).toEqual(["sit-smaller-budget", "sit-skip-pilot"]);
  expect(p.removeExercises).toHaveLength(4);
  expect(p.removeCards).toHaveLength(2);
  expect(p.removeDecks).toEqual([]);
  expect(planSync({ situation: [], deck: [] }, { ...empty, ...first }).removeDecks).toEqual(["deck-client-meeting"]);
});

describe("backup", () => {
  it("round-trips and accepts version 1 files", () => {
    const d = makeDump({ decks: [{ id: "1" }] });
    expect(parseBackup(JSON.stringify(d)).data.decks).toHaveLength(1);
    expect(parseBackup(JSON.stringify({ ...d, version: 1 })).version).toBe(1);
  });
  it.each(["x", "{}", JSON.stringify({ ...makeDump({}), version: 99 }),
    JSON.stringify(makeDump({ cards: [{ no: 1 }] as never }))])("rejects %s", (t) => {
    expect(() => parseBackup(t)).toThrow();
  });
});

describe("text", () => {
  it("finds words from Persian or English, with Arabic letters and joined spelling", () => {
    expect(searchWords(DEFAULT_CONTENT.word, "كتري")[0].headword).toBe("kettle");
    expect(searchWords(DEFAULT_CONTENT.word, "عملي")[0].headword).toBe("viable");
    expect(searchWords(DEFAULT_CONTENT.word, "امکان پذیر")[0].headword).toBe("feasible");
    expect(searchWords(DEFAULT_CONTENT.word, "Pushback")[0].headword).toBe("push back");
    expect(searchWords(DEFAULT_CONTENT.word, "  ")).toEqual([]);
  });
  it("formats digits and streaks", () => {
    expect(fa(12.5)).toBe("۱۲٫۵");
    const now = new Date(2026, 0, 10, 12);
    const day = (n: number) => new Date(2026, 0, n, 9).toISOString();
    expect(streak([day(9), day(8), day(6)], now)).toBe(2);
    expect(streak([day(7)], now)).toBe(0);
  });
});

describe("csv", () => {
  it("reads quotes, commas, a header, and reports bad rows with line numbers", () => {
    const r = cardsFromCsv('front,back,example\nسلام,"Hi, there","She said ""hi""."\n,x\nسلام,"Hi, there"\n');
    expect(r.cards).toEqual([{ front: "سلام", back: "Hi, there", example: 'She said "hi".', fa: undefined }]);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4]);
  });
  it("reads Anki-style tab files and rejects an open quote", () => {
    expect(cardsFromCsv("a\tb, c\nd\te").cards).toHaveLength(2);
    expect(cardsFromCsv('a,"b').errors).toHaveLength(1);
  });
});

it("makes valid ids without crypto.randomUUID", () => {
  const real = globalThis.crypto;
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  const a = uid();
  Object.defineProperty(globalThis, "crypto", { value: real, configurable: true });
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

describe("shared learning rules", () => {
  const ex = (id: string, kind: "base" | "transfer", createdAt = "2026-01-01T00:00:00.000Z") =>
    ({ id, situationId: "s", kind, question: "q", goal: "g", version: 1, createdAt }) as Exercise;
  const at = (exerciseId: string, kind: "base" | "transfer", createdAt: string, extra: Partial<Attempt> = {}) =>
    ({ id: exerciseId + createdAt, exerciseId, situationId: "s", kind, questionVersion: 1, firstAnswer: "a",
      usedHint: false, usedSample: false, startedAt: createdAt, createdAt, ...extra }) as Attempt;
  const now = new Date("2026-01-10T12:00:00.000Z");

  it("offers a transfer test only after the base answer", () => {
    const exercises = [ex("b", "base"), ex("t", "transfer")];
    expect(todaySummary({ cards: [], exercises, attempts: [], reviews: [] }, now).next?.id).toBe("b");
    const attempts = [at("b", "base", "2026-01-09T12:00:00.000Z")];
    const s = todaySummary({ cards: [], exercises, attempts, reviews: [] }, now);
    expect(s.next?.id).toBe("t");
    expect(s.returning).toBe(true);
  });
  it("warns when a transfer test is too soon", () => {
    const early = [at("b", "base", "2026-01-10T02:00:00.000Z"), at("b", "base", "2026-01-01T02:00:00.000Z")];
    expect(isTooSoon(ex("t", "transfer"), early, now)).toBe(true);
    expect(isTooSoon(ex("t", "transfer"), early.slice(1), now)).toBe(false);
    expect(isTooSoon(ex("b", "base"), early, now)).toBe(false);
  });
  it("does not count a helped answer as independent", () => {
    const a = [
      at("t", "transfer", "2026-01-09T12:00:00.000Z", { transferScore: 2 }),
      at("t", "transfer", "2026-01-10T12:00:00.000Z", { transferScore: 2, usedHint: true }),
    ];
    expect(progress(a, [], now)).toMatchObject({ tests: 2, independent: 1 });
  });
  it("cleans server addresses and refuses open http on the internet", () => {
    expect(serverAddress(" 192.168.1.10:3000/ ")).toBe("http://192.168.1.10:3000");
    expect(serverAddress("lingos.example.com")).toBe("https://lingos.example.com");
    expect(serverAddress("http://localhost:3000")).toBe("http://localhost:3000");
    for (const bad of ["", "http://example.com", "example", "https://a.com/path", "ftp://a.com", "a b.com", "192.168.1.1:99999"])
      expect(serverAddress(bad)).toBeNull();
  });
});
