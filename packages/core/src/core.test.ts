import { describe, expect, it } from "vitest";
import {
  bumpQuestionVersions, cardsFromCsv, uid, CONTENT_KINDS, CONTENT_SCHEMAS, DEFAULT_CONTENT, fa, makeDump, newFsrsState,
  hiddenByWipe, parseBackup, parseBundle, planSync, previewIntervals, reviewCard, searchWords, streak, type Card,
  isTooSoon, offlineContent, progress, serverAddress, type Attempt, type Exercise,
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
  describe("a clock that was corrected back", () => {
    const right = new Date("2026-01-05T10:00:00Z");
    // Reviewed while the clock was `ahead` days too early: once (learning), or until the card reached long reviews.
    const early = (ahead: number, times: number) => {
      let c = card();
      const at = new Date(right.getTime() + ahead * 86_400_000);
      for (let i = 0; i < times; i++) c = reviewCard(c, 4, `e${i}`, at).card;
      return c;
    };
    it.each([[1, 1], [3, 1], [3, 4], [400, 2]])("%i days ahead, %i reviews: shows and saves all four choices", (ahead, times) => {
      const c = early(ahead, times);
      const seen = previewIntervals(c, right);
      expect(seen).toHaveLength(4);
      for (const o of seen) {
        expect(o.due > right).toBe(true);
        const r = reviewCard(c, o.rating, "x", right);
        expect(r.card.due).toBe(o.due.toISOString());
        expect(r.card.fsrs).toMatchObject({ last_review: right.toISOString(), elapsed_days: 0, reps: c.fsrs.reps + 1 });
        // History keeps what was really on the card.
        expect(r.event).toMatchObject({ before: c.fsrs, reviewedAt: right.toISOString() });
      }
    });
    it("two minutes are enough, when midnight in UTC lies between", () => {
      const c = reviewCard(card(), 4, "e", new Date("2026-01-06T00:01:00Z")).card;
      const now = new Date("2026-01-05T23:59:00Z");
      expect(previewIntervals(c, now)).toHaveLength(4);
      expect(reviewCard(c, 3, "x", now).card.fsrs.elapsed_days).toBe(0);
    });
    it("counts as no time since the last review", () => {
      const c = early(3, 2);
      const sameTime = { ...c, fsrs: { ...c.fsrs, last_review: right.toISOString() } };
      for (const g of [1, 2, 3, 4] as const)
        expect(reviewCard(c, g, "x", right).card.fsrs).toEqual(reviewCard(sameTime, g, "x", right).card.fsrs);
    });
  });
  it("keeps the normal results exactly as they were", () => {
    let c = card();
    const dues = ([3, 3, 4, 1, 3, 2, 3] as const).map((g, i) => {
      const at = new Date(Date.parse(c.due) + i * 3_600_000);
      c = reviewCard(c, g, `e${i}`, at).card;
      return [c.due, c.fsrs.stability, c.fsrs.difficulty];
    });
    expect(dues).toMatchInlineSnapshot(`
      [
        [
          "2026-01-01T00:10:00.000Z",
          2.3065,
          2.11810397,
        ],
        [
          "2026-01-03T01:10:00.000Z",
          2.3065,
          2.11121424,
        ],
        [
          "2026-01-22T03:10:00.000Z",
          18.53433169,
          1,
        ],
        [
          "2026-01-22T06:20:00.000Z",
          2.07793599,
          7.02698957,
        ],
        [
          "2026-01-24T10:20:00.000Z",
          2.08074626,
          7.01519095,
        ],
        [
          "2026-01-28T15:20:00.000Z",
          4.39191697,
          8.00377303,
        ],
        [
          "2026-02-05T21:20:00.000Z",
          9.5708019,
          7.99099763,
        ],
      ]
    `);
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
  it("no new items: leaves out what is not here, and still updates and removes what is", () => {
    const [sit, other] = DEFAULT_CONTENT.situation;
    const first = planSync({ situation: [sit, { ...other, id: "sit-gone" }], deck: [] }, empty);
    const p = planSync({ ...DEFAULT_CONTENT, situation: [{ ...sit, text: "newer" }, other] }, { ...empty, ...first, noNew: true });
    expect(p.situations.map((s) => [s.id, s.text])).toEqual([[sit.id, "newer"]]);
    expect([p.decks, p.cards, p.removeSituations]).toEqual([[], [], ["sit-gone"]]);
  });
  it("delete everything hides what is on the device and what was hidden, not what it never had", () => {
    const first = planSync(DEFAULT_CONTENT, empty);
    const [sit, other] = first.situations;
    const [deck] = first.decks;
    const [c, d] = first.cards;
    const own = uid();
    const none = { situations: [], decks: [], cards: [], hidden: [] };
    expect(hiddenByWipe(none)).toEqual([]);
    expect(hiddenByWipe({ ...none, hidden: ["old"] })).toEqual(["old"]);
    expect(hiddenByWipe({
      situations: [sit, { ...other, id: own, sourceType: "manual" }],
      decks: [deck, { ...deck, id: own }],
      // One was moved to the learner's own deck, and one is the learner's.
      cards: [c, { ...d, deckId: own }, { ...d, id: own, deckId: own, source: "manual" }],
      hidden: ["old", sit.id],
    })).toEqual(["old", sit.id, deck.id]);
    // Work from another device can be here without its deck. The rest of that deck was never here.
    expect(hiddenByWipe({ ...none, cards: [c] })).toEqual([c.id]);
    const after = planSync(DEFAULT_CONTENT, { ...empty, hidden: hiddenByWipe({ ...none, ...first }) });
    expect([after.situations, after.decks, after.cards]).toEqual([[], [], []]);
  });
  it("removes a transfer question that was removed in the admin", () => {
    const first = planSync(DEFAULT_CONTENT, empty);
    const content = { ...DEFAULT_CONTENT, situation: [{ ...DEFAULT_CONTENT.situation[0], transfers: [] }, ...DEFAULT_CONTENT.situation.slice(1)] };
    expect(planSync(content, { ...empty, ...first }).removeExercises).toEqual(["sit-launch-date:t1"]);
  });
});

describe("ready-made cards that leave the content", () => {
  const first = planSync(DEFAULT_CONTENT, empty);
  const [c, ...rest] = first.cards;
  const none = { situation: [], deck: [] };
  const own = { id: "own", name: "خودم", createdAt: c.createdAt };
  const media = [{ id: "p1", side: "front" as const }];
  it.each<[string, Partial<Card>]>([
    ["new text", { front: "متن من", edited: true }],
    ["another deck", { deckId: "own", edited: true }],
    ["another deck, with no mark", { deckId: "own" }],
    ["a picture", { media, edited: true }],
    ["a picture, with no mark", { media }],
    ["tags, with no mark", { tags: ["کار"] }],
  ])("stay with their deck after the learner's change: %s", (_, change) => {
    const mine = { ...c, ...change };
    const p = planSync(none, { ...empty, ...first, decks: [...first.decks, own], cards: [mine, ...rest] });
    expect(p.removeCards).not.toContain(c.id);
    expect(p.removeCards).toHaveLength(rest.length);
    expect(p.removeDecks).not.toContain(mine.deckId);
  });
  it("go when nothing was changed", () => {
    const p = planSync(none, { ...empty, ...first });
    expect([p.removeCards.length, p.removeDecks]).toEqual([first.cards.length, first.decks.map((d) => d.id)]);
  });
  it("a moved card stays when its ready-made deck was deleted", () => {
    const p = planSync(DEFAULT_CONTENT, { ...empty, decks: [own], cards: [{ ...c, deckId: "own", edited: true }], hidden: [c.deckId] });
    expect([p.removeCards, p.removeDecks]).toEqual([[], []]);
  });
  it("add only: fills what is missing, and leaves every row that is there", () => {
    const kept = { ...first.situations[0], text: "متن صاحب سرور" };
    const p = planSync(DEFAULT_CONTENT, { ...empty, situations: [kept, { ...kept, id: "sit-owner" }], addOnly: true });
    expect(p.situations.map((x) => x.id)).toEqual(first.situations.slice(1).map((x) => x.id));
    expect(p.exercises.some((e) => e.situationId === kept.id)).toBe(false);
    expect(p.removeSituations).toEqual([]);
  });
});

describe("content without a server", () => {
  const older = { ...DEFAULT_CONTENT, situation: DEFAULT_CONTENT.situation.slice(1) };
  it("the app's newer content replaces only its own older copy", () => {
    expect(offlineContent(undefined)).toEqual({ value: DEFAULT_CONTENT, from: "app", isNew: true });
    expect(offlineContent({ value: older, from: "app" })).toEqual({ value: DEFAULT_CONTENT, from: "app", isNew: true });
    expect(offlineContent({ value: JSON.parse(JSON.stringify(DEFAULT_CONTENT)), from: "app" }).isNew).toBe(false);
  });
  it("the owner's content stays, and so does a copy with no mark", () => {
    for (const kept of [{ value: older, from: "server" as const }, { value: older }])
      expect(offlineContent(kept)).toEqual({ value: older, from: "server", isNew: false });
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
