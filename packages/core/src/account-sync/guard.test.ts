import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT, reviewCard, type Attempt, type Card, type Deck, type ReviewEvent, type Situation } from "../index";
import { parseRecord, pendingRecords, RecordError, recordsOfBackup, scheduleOf } from "./index";
import { NO_READY } from "./record";
import { makeDump } from "../backup";
import { findLosses, mergeRecord } from "./merge";
import { Account, copy, Device, settle, START } from "./testing";

/** Data that is gone from one device must not go from all of them unasked. */

const DAY = 86400000;
const sit = DEFAULT_CONTENT.situation[0].id;
const deck = DEFAULT_CONTENT.deck[0].id;
const ready = `${deck}:${DEFAULT_CONTENT.deck[0].cards[0].id}`;
const dropped = (r: { conflicts: unknown }) => JSON.stringify(r.conflicts);

function pair(prepare: (d: Device) => void) {
  const account = new Account();
  const [a, b] = [new Device("a"), new Device("b")];
  a.content();
  b.content();
  prepare(a);
  settle(account, a, b);
  return { account, a, b };
}
const answers = (d: Device) => d.list<Attempt>("attempts").map((x) => x.firstAnswer).sort();
const counts = (d: Device) => (["cards", "reviews", "situations", "attempts", "chats", "messages"] as const).map((t) => d.list(t).length);
function answer(d: Device, account: Account, meant: "restore" | "delete") {
  d.meant = meant;
  const r = d.sync(account);
  d.meant = undefined;
  return r;
}

describe("delete everything on one device", () => {
  const work = (own: boolean) => pair((d) => {
    d.answer(`${sit}:base`, "TO READY");
    d.review(ready, 3);
    d.edit(ready, { back: "MY OWN" });
    if (!own) return;
    d.answer(d.situation("s"), "TO MINE");
    d.review(d.card("d", "f"), 3);
    d.say("hi");
    d.word("w");
  });

  it.each([[true, true], [true, false], [false, true], [false, false]])("asks first, and can take all of it back (own things: %s, phone: %s)", (own, phone) => {
    const { account, a, b } = work(own);
    const before = counts(b);
    a.wipe(phone);
    // New work after it does not hide what happened.
    const extra = a.card("new", "after");
    expect(a.sync(account).confirm).toMatchObject({ attempts: { gone: own ? 2 : 1, of: own ? 2 : 1 }, reviews: { gone: own ? 2 : 1, of: own ? 2 : 1 } });
    b.sync(account);
    expect(counts(b)).toEqual(before);

    expect(answer(a, account, "restore").confirm).toBeNull();
    expect(a.meta(NO_READY)).toBeUndefined();
    expect(a.ids("hidden")).toEqual([]);
    a.content();
    settle(account, a, b);
    expect(answers(a)).toEqual(own ? ["TO MINE", "TO READY"] : ["TO READY"]);
    expect(answers(b)).toEqual(answers(a));
    expect(a.list("reviews")).toHaveLength(own ? 2 : 1);
    expect(a.row<Card>("cards", ready)!.back).toBe("MY OWN");
    expect(b.row("cards", extra)).toBeTruthy();
    expect(a.last!.confirm).toBeNull();
  });

  it("deletes it everywhere when the learner says so, and does not ask again", () => {
    const { account, a, b } = work(true);
    a.wipe();
    answer(a, account, "delete");
    b.sync(account);
    expect(b.last!.confirm).toBeNull();
    expect(counts(b)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(a.sync(account).confirm).toBeNull();
    // The mark for the app's own new items is about this device. It stays here and is no fault.
    expect(a.meta(NO_READY)).toBe(true);
    expect(b.meta(NO_READY)).toBeUndefined();
    expect(a.last!.skipped).toEqual([]);
  });

  it("asks when a device joins again after it", () => {
    const { account, a, b } = work(true);
    const before = counts(b);
    a.wipe();
    a.state = null;
    a.seen = 0;
    a.name = "a2";
    const r = a.sync(account);
    expect(r).toMatchObject({ confirm: { attempts: { gone: 1, of: 2 }, reviews: { gone: 1, of: 2 }, cards: { gone: 1, of: 2 } }, changes: { put: {}, del: {} } });
    expect(a.state).toBeNull();
    answer(a, account, "restore");
    settle(account, a, b);
    expect(counts(b)).toEqual(before);
    expect(answers(a)).toEqual(["TO MINE", "TO READY"]);
    expect(a.meta(NO_READY)).toBeUndefined();
  });

  it("does not ask a joining device that deleted one thing, or whose things nobody used", () => {
    const { account } = work(true);
    const c = new Device("c");
    c.content();
    c.removeDeck(deck);
    expect(c.sync(account).confirm).toBeNull();
    const other = new Account();
    new Device("x").sync(other);
    const d = new Device("d");
    d.wipe();
    expect(d.sync(other).confirm).toBeNull();
    expect(d.ids("hidden").length).toBeGreaterThan(1);
  });
});

describe("lost tables", () => {
  it("asks when work that was kept in a deleted deck and situation is lost", () => {
    const account = new Account();
    const [a, b] = [new Device("a"), new Device("b")];
    a.card("trip", "old");
    a.say("stays");
    const ex = a.situation("s");
    settle(account, a, b);
    a.removeDeck(a.list<Deck>("decks")[0].id);
    a.removeSituation(a.list<Situation>("situations")[0].id);
    for (let i = 0; i < 6; i++) {
      b.review(b.card("trip", `new ${i}`), 3);
      b.answer(ex, `kept ${i}`);
    }
    settle(account, a, b);
    const before = counts(b);
    a.rows.cards = [];
    a.rows.reviews = [];
    a.rows.attempts = [];
    expect(a.sync(account).confirm).toMatchObject({ cards: { gone: 6, of: 6 }, attempts: { gone: 6, of: 6 } });
    answer(a, account, "restore");
    settle(account, a, b);
    expect(counts(b)).toEqual(before);
    expect(counts(a)).toEqual(before);
  });

  it("asks when all of one table was deleted, and can take it back", () => {
    const { account, a, b } = pair((d) => {
      d.answer(d.situation("s"), "one");
      d.answer(d.situation("t"), "two");
      d.card("d", "f");
    });
    for (const s of copy(a.list<Situation>("situations"))) if (s.sourceType === "manual") a.removeSituation(s.id);
    expect(a.sync(account).confirm).toEqual({ situations: { gone: 2, of: 2 }, exercises: { gone: 2, of: 2 }, attempts: { gone: 2, of: 2 } });
    answer(a, account, "restore");
    settle(account, a, b);
    for (const d of [a, b]) expect(answers(d)).toEqual(["one", "two"]);
  });

  it("asks when the database is new, also when there was only one chat", () => {
    const { account, a, b } = pair((d) => void d.say("only"));
    a.rows = {};
    expect(a.sync(account).confirm).toEqual({ chats: { gone: 1, of: 1 } });
    answer(a, account, "restore");
    b.sync(account);
    for (const d of [a, b]) expect(d.list("messages")).toHaveLength(1);
  });

  it("asks when a few cards are gone and their reviews are not", () => {
    const { account, a, b } = pair((d) => {
      for (let i = 0; i < 10; i++) d.review(d.card("d", `f${i}`), 3);
    });
    const ids = a.list<Card>("cards").filter((c) => c.source !== "sample").slice(0, 2).map((c) => c.id);
    a.drop("cards", (c: Card) => ids.includes(c.id));
    expect(a.sync(account).confirm).toEqual({ cards: { gone: 2, of: 10 } });
    answer(a, account, "restore");
    settle(account, a, b);
    expect(a.list("cards")).toHaveLength(b.list("cards").length);
    expect(b.list("reviews")).toHaveLength(10);
  });

  it.each(["attempts", "exercises"] as const)("asks when one situation is gone and its %s are not", (left) => {
    const { a } = pair((d) => {
      for (let i = 0; i < 4; i++) d.answer(d.situation(`s${i}`), `a${i}`);
    });
    const s = a.list<Situation>("situations").find((x) => x.sourceType === "manual")!;
    a.drop("situations", (x: Situation) => x.id === s.id);
    a.drop(left === "attempts" ? "exercises" : "attempts", (x: Attempt) => x.situationId === s.id);
    expect(a.step().confirm).toMatchObject({ situations: { gone: 1, of: 4 } });
  });

  it("asks when a deck is gone and its cards are not", () => {
    const { a } = pair((d) => {
      d.card("d", "f");
      d.card("e", "g");
    });
    const id = a.list<Deck>("decks").find((d) => d.name === "d")!.id;
    a.hide(id);
    a.drop("decks", (d: Deck) => d.id === id);
    expect(a.step().confirm).toEqual({ decks: { gone: 1, of: 2 } });
  });

  it("brings back an edited ready-made card that has no reviews", () => {
    const { account, a, b } = pair((d) => {
      d.edit(ready, { back: "MINE" });
      d.card("d", "f");
    });
    a.rows.cards = [];
    expect(a.sync(account).confirm).toMatchObject({ cards: { gone: 2, of: 2 } });
    answer(a, account, "restore");
    settle(account, a, b);
    for (const d of [a, b]) expect(d.row<Card>("cards", ready)!.back).toBe("MINE");
  });

  it("does not ask about the only own word, deleted with its card", () => {
    const { account, a, b } = pair((d) => {
      const w = d.word("kettle");
      const c = d.card("d", "kettle");
      d.change<Card>("cards", c, { source: "word", sourceId: w });
      d.review(c, 3);
      d.say("stays");
    });
    const all = copy(a.rows);
    const drop = () => {
      a.setMeta("myWords", []);
      a.drop("reviews", (r: ReviewEvent) => !!r);
      a.drop("cards", (c: Card) => c.source === "word");
    };
    drop();
    expect(a.sync(account).confirm).toBeNull();
    b.sync(account);
    expect(b.list("reviews")).toEqual([]);
    expect(b.list<Card>("cards").some((c) => c.source === "word")).toBe(false);
    // Lost together with everything else, it comes back with the rest.
    a.rows = all;
    settle(account, a, b);
    drop();
    a.rows.chats = [];
    expect(a.step().confirm).toEqual({ words: { gone: 1, of: 1 }, chats: { gone: 1, of: 1 } });
    answer(a, account, "restore");
    expect(a.list("reviews")).toHaveLength(1);
    expect(a.list<Card>("cards").some((c) => c.source === "word")).toBe(true);
  });

  it("shows a newer text that an older file replaced, when lost things are restored", () => {
    let [id, ex] = ["", ""];
    const { account, a, b } = pair((d) => {
      id = d.card("d", "OLD");
      ex = d.situation("s");
    });
    const file = copy(a.rows);
    b.edit(id, { front: "NEW TEXT" });
    b.answer(ex, "SECOND");
    settle(account, b, a);
    a.rows = copy(file);
    expect(a.sync(account).confirm).toEqual({ attempts: { gone: 1, of: 1 } });
    const r = answer(a, account, "restore");
    expect(dropped(r)).toContain("NEW TEXT");
    expect(r.conflicts).toHaveLength(1);
    b.sync(account);
    expect(answers(b)).toEqual(["SECOND"]);
    expect(b.last!.conflicts).toEqual([]);
    // Joining the file loses nothing.
    b.edit(id, { front: "NEWER" });
    settle(account, b, a);
    a.sync(account, { add: recordsOfBackup(makeDump(file)) });
    expect(a.row<Card>("cards", id)!.front).toBe("NEWER");
  });
});

describe("one id on two devices", () => {
  it.each([false, true])("stops a phone restored from a system backup, and reports its text under a new id (offline first: %s)", (offline) => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "v1")));
    a.edit(id, { tags: ["before"] });
    a.sync(account);
    const backup = copy({ rows: a.rows, state: a.state, seen: a.seen });
    a.now += DAY;
    a.edit(id, { front: "AFTER BACKUP" });
    a.sync(account);
    Object.assign(a, copy(backup));
    a.now += DAY;
    a.edit(id, { front: "ON RESTORED" });
    if (offline) a.step();
    expect(a.sync(account).idInUse).toBe(true);
    a.rename("a2");
    const r = a.sync(account);
    expect(r.idInUse).toBe(false);
    expect(dropped(r)).toContain("AFTER BACKUP");
    b.sync(account);
    expect(b.row<Card>("cards", id)!.front).toBe("ON RESTORED");
  });

  it("does not stop for its own older changes", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    const old = [];
    for (const front of ["1", "2", "3"]) {
      a.edit(id, { front });
      a.sync(account);
      old.push(...copy(a.state!.records));
      b.sync(account);
      b.edit(id, { front: `${front}b` });
      settle(account, b, a);
    }
    a.removeCard(id);
    a.sync(account);
    expect(a.step(old.map(parseRecord)).idInUse).toBe(false);
  });
});

it("names only what the learner wrote as lost, not links, dates or the day of the words", () => {
  let id = "";
  const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
  const told = [a, b].flatMap((d, i) => {
    d.edit(id, { deckId: d.deck(`deck ${i}`), createdAt: new Date(START + i).toISOString(), tags: [`tag ${i}`] });
    d.setMeta("wordsDay", `day ${i}`);
    return d.sync(account).conflicts;
  });
  settle(account, a, b);
  expect(told.map((c) => c.field)).toEqual(["tags"]);
  expect(a.row("cards", id)).toEqual(b.row("cards", id));
});

it("reports the other text when one id gave the same time twice", () => {
  const d = new Device("a");
  const id = d.card("d", "f");
  d.step();
  d.edit(id, { front: "one" });
  d.step();
  const one = d.state!.records.find((r) => r.id === id)!;
  const two = { ...one, cells: { ...one.cells, text: { ...one.cells.text, v: { front: "two", back: "b" } } } };
  const merged = mergeRecord(one, two);
  const lost = [one, two].flatMap((r) => findLosses(r, merged).conflicts);
  expect(lost).toHaveLength(1);
});

it("leaves room before the last time that is accepted", () => {
  const d = new Device("a", Date.parse("2099-12-31T23:59:59.999Z"));
  const id = d.card("d", "f");
  d.step();
  for (let i = 0; i < 3; i++) {
    d.edit(id, { front: `${i}` });
    d.step();
  }
  expect(d.last!.clockWarning).toBe(true);
  for (const r of pendingRecords(d.state!).filter((x) => x.table === "cards")) expect(Number(parseRecord(copy(r)).cells.text.at.slice(0, 16))).toBeLessThan(Date.UTC(2099, 0));
});

it("gives a review from an early clock the date that the scheduler gives", () => {
  let id = "";
  const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
  a.now += DAY;
  a.review(id, 3);
  b.now += 5 * DAY;
  b.review(id, 3);
  // The clock of b goes back, and b goes on with the same card.
  b.now -= 3 * DAY;
  b.review(id, 3);
  settle(account, a, b);
  const events = [a, b].flatMap((d) => d.list<ReviewEvent>("reviews")).filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i);
  const at = (d: number) => events.find((e) => e.reviewedAt === new Date(START + d * DAY).toISOString())!;
  const want = [at(1), at(5), at(2)].reduce((c, e) => reviewCard(c, e.rating, e.id, new Date(e.reviewedAt)).card, { fsrs: at(1).before } as Card);
  for (const d of [a, b]) expect(d.row<Card>("cards", id)!.fsrs).toEqual(want.fsrs);
  expect(scheduleOf(events.reverse())).toEqual(want.fsrs);
});

it("refuses a list of marks with a hole in it", () => {
  const d = new Device("a");
  d.card("d", "f");
  d.step();
  const r = pendingRecords(d.state!)[0];
  const past = ["0:0123456789abcdef"];
  past[2] = "0:0123456789abcdee";
  expect(() => parseRecord({ ...r, life: { ...r.life, past } })).toThrow(RecordError);
});
