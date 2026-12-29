import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT, type Attempt, type Card, type Deck, type ErrorPattern } from "../index";
import { acknowledge, parseRecord, pendingRecords, recordsOfBackup, type SyncRecord } from "./index";
import { captureFirst } from "./capture";
import { makeDump } from "../backup";
import { Account, copy, Device, settle } from "./testing";

/** Nothing the learner wrote may disappear without a word. */

function pair(prepare: (d: Device) => void = () => {}) {
  const account = new Account();
  const [a, b] = [new Device("a"), new Device("b")];
  // Something that always stays, so that one delete does not look like "delete everything".
  for (const d of [a, b]) d.list("media").push({ id: "stays" });
  prepare(a);
  settle(account, a, b);
  return { account, a, b };
}
const card = (d: Device, id: string) => d.row<Card>("cards", id);
const dropped = (...lists: { conflicts: unknown }[]) => JSON.stringify(lists.map((r) => r.conflicts));
const deck = DEFAULT_CONTENT.deck[0].id;
const ready = `${deck}:${DEFAULT_CONTENT.deck[0].cards[0].id}`;

describe("a change that was already captured", () => {
  it("is reported when a later change from elsewhere wins", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    a.edit(id, { front: "A TEXT" });
    a.step();
    a.step();
    b.now += 5000;
    b.edit(id, { front: "B TEXT" });
    b.sync(account);
    const r = a.sync(account);
    expect(card(a, id)!.front).toBe("B TEXT");
    expect(dropped(r)).toContain("A TEXT");
    // Told once, also when the same records come again.
    expect(a.step(account.all()).conflicts).toEqual([]);
  });

  it("is reported when the card or the chat was deleted elsewhere", () => {
    let id = "", chat = "", ex = "";
    const { account, a, b } = pair((d) => {
      id = d.card("d", "f");
      chat = d.say("hi");
      ex = d.situation("s");
    });
    a.edit(id, { front: "A TEXT" });
    a.say("LONG MESSAGE", chat);
    const sid = a.row<{ id: string; situationId: string }>("exercises", ex)!.situationId;
    a.list<object>("exercises").push({ id: "00000000-0000-4000-8000-0000000000ee", situationId: sid, kind: "transfer", question: "NEW QUESTION", goal: "g", version: 1, createdAt: a.iso() });
    a.step();
    b.now += 5000;
    b.removeCard(id);
    b.removeChat(chat);
    b.removeSituation(sid);
    b.sync(account);
    const r = a.sync(account);
    for (const text of ["A TEXT", "LONG MESSAGE", "NEW QUESTION"]) expect(dropped(r)).toContain(text);
    expect(a.step(account.all()).conflicts).toEqual([]);
  });

  it("is reported also when both sides were accepted before either saw the other", () => {
    let id = "";
    const { a, b } = pair((d) => void (id = d.card("d", "f")));
    a.edit(id, { front: "A TEXT" });
    b.now += 5000;
    b.edit(id, { front: "B TEXT" });
    a.step();
    b.step();
    const [fromA, fromB] = [a, b].map((d) => copy(d.state!.records));
    a.state!.pending = [];
    b.state!.pending = [];
    expect(dropped(a.step(fromB), b.step(fromA))).toContain("A TEXT");
  });

  it("is not reported when the other device had seen it", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    a.edit(id, { front: "A TEXT" });
    settle(account, a, b);
    b.edit(id, { front: "B 1" });
    b.step();
    b.edit(id, { front: "B 2" });
    b.sync(account);
    expect(a.sync(account).conflicts).toEqual([]);
    b.removeCard(id);
    b.sync(account);
    expect(a.sync(account).conflicts).toEqual([]);
  });
});

describe("ready-made cards", () => {
  it.each(["card", "deck"])("reports the learner's text when the %s was hidden elsewhere", (what) => {
    const { account, a, b } = pair((d) => d.content());
    b.content();
    if (what === "card") a.removeCard(ready);
    else a.removeDeck(deck);
    b.edit(ready, { back: "MY OWN NOTE" });
    a.sync(account);
    const r = b.sync(account);
    expect(card(b, ready)).toBeUndefined();
    expect(dropped(r)).toContain("MY OWN NOTE");
    expect(b.step(account.all()).conflicts).toEqual([]);
  });

  it("does not report a text that was deleted knowingly, and comes back clean", () => {
    const { account, a, b } = pair((d) => d.content());
    b.content();
    b.edit(ready, { back: "MY OWN NOTE" });
    settle(account, b, a);
    a.removeCard(ready);
    a.sync(account);
    expect(b.sync(account).conflicts).toEqual([]);
    a.showHidden();
    settle(account, a, b);
    b.content();
    settle(account, a, b);
    for (const d of [a, b]) expect(card(d, ready)!.back).toBe(DEFAULT_CONTENT.deck[0].cards[0].back);
  });
});

it("joins two copies of one record in one delivery, in any order", () => {
  const a = new Device("a");
  const id = a.card("d", "old");
  a.step();
  const one = copy(a.state!.records);
  a.edit(id, { front: "NEW" });
  a.step();
  const two = copy(a.state!.records);
  for (const list of [[...one, ...two], [...two, ...one]]) {
    const b = new Device("b");
    b.step();
    b.step(copy(list));
    expect(card(b, id)!.front).toBe("NEW");
  }
});

it("reports what was written while signed out to something deleted elsewhere, and only that", () => {
  let id = "", same = "";
  const { account, a, b } = pair((d) => {
    id = d.card("d", "f");
    same = d.card("d", "untouched");
  });
  a.removeCard(id);
  a.removeCard(same);
  a.sync(account);
  b.state = null;
  b.seen = 0;
  b.edit(id, { front: "SIGNED OUT" });
  const r = b.sync(account);
  expect(dropped(r)).toContain("SIGNED OUT");
  expect(dropped(r)).not.toContain("untouched");
});

it("reports a ready-made card written on while signed out and hidden elsewhere", () => {
  const { account, a, b } = pair((d) => d.content());
  b.content();
  b.state = null;
  b.seen = 0;
  b.edit(ready, { back: "SIGNED OUT" });
  a.removeCard(ready);
  a.sync(account);
  expect(dropped(b.sync(account))).toContain("SIGNED OUT");
});

it("keeps a change to a mistake that was deleted elsewhere and is still in use", () => {
  const { account, a, b } = pair((d) => void d.mistake("tense", "1"));
  const id = a.list<ErrorPattern>("errors")[0].id;
  a.removeMistake(id);
  b.mistake("tense", "2");
  settle(account, a, b);
  b.change<ErrorPattern>("errors", id, { reason: "NEW REASON" });
  settle(account, b, a);
  for (const d of [a, b]) expect(d.row<ErrorPattern>("errors", id)!.reason).toBe("NEW REASON");
});

it("leaves a text that is too long to send as it is on the device, and names it", () => {
  let id = "";
  const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
  const long = "x".repeat(300000);
  a.edit(id, { front: long });
  b.edit(id, { tags: ["from b"] });
  settle(account, b, a);
  expect(card(a, id)).toMatchObject({ front: long, tags: ["from b"] });
  expect(card(b, id)!.front).toBe("f");
  expect(a.last!.skipped).toContainEqual({ table: "cards", id, field: "text" });
});

it("never mixes the sides of a card, and reports the other version", () => {
  let id = "";
  const { account, a, b } = pair((d) => void (id = d.card("d", "q1", "a1")));
  a.edit(id, { front: "q2", back: "a2" });
  b.now += 9;
  b.edit(id, { back: "a3" });
  a.sync(account);
  const r = b.sync(account);
  settle(account, a, b);
  for (const d of [a, b]) expect(card(d, id)).toMatchObject({ front: "q1", back: "a3" });
  expect(dropped(r)).toContain("q2");
});

it("reports the reason of a mistake that was joined with another", () => {
  const { account, a, b } = pair();
  a.mistake("tense", "1");
  b.mistake("tense", "2");
  b.change<ErrorPattern>("errors", b.list<ErrorPattern>("errors")[0].id, { reason: "B REASON" });
  a.sync(account);
  const r = b.sync(account);
  expect(dropped(r) + JSON.stringify(b.list("errors"))).toContain("B REASON");
});

describe("records from outside", () => {
  const at = "0000000000000005.0000000.z";
  const some = (table: string): SyncRecord => {
    const d = new Device("d");
    const id = d.card("d", "f");
    d.review(id, 3);
    d.answer(d.situation("s"), "x", { kind: "transfer", transferScore: 1 });
    d.say("hi");
    d.mistake("t", "o");
    d.setMeta("newPerDay", 10);
    d.word("kettle");
    return copy([...captureFirst(d.rows).records.values()].find((r) => r.table === table)!);
  };
  const refused = (r: unknown) => expect(() => parseRecord(r)).toThrow(expect.objectContaining({ code: "damaged" }));

  it("refuses a record without a field that the apps need", () => {
    for (const t of ["decks", "cards", "reviews", "situations", "exercises", "attempts", "errors", "occurrences", "chats", "messages", "words", "settings"]) {
      expect(parseRecord(some(t)).table).toBe(t);
      refused({ ...some(t), cells: {} });
    }
  });

  it("refuses junk values, huge text and deep nesting", () => {
    const put = (t: string, f: string, v: unknown) => refused({ ...some(t), cells: { ...some(t).cells, [f]: { v, at } } });
    let deep: unknown = "x";
    for (let i = 0; i < 20000; i++) deep = [deep];
    put("cards", "tags", deep);
    put("cards", "media", [{ id: "m", side: "front", more: deep }]);
    put("cards", "media", [{ id: "m", side: "top" }]);
    put("cards", "source", "zzz");
    put("cards", "createdAt", "junk");
    put("chats", "updatedAt", "junk");
    put("messages", "text", "x".repeat(5e6));
    put("messages", "role", "admin");
    put("attempts", "transferScore", 9);
    put("settings", "value", -1e300);
    put("cards", "media", NaN);
    put("words", "word", { headword: "", fa: ["x"], example: "" });
    put("words", "word", { headword: "x", fa: [], example: "" });
    const fsrs = some("reviews").cells.before.v as object;
    for (const bad of [{ due: "junk" }, { state: 77 }, { reps: 1e300 }, { stability: -5 }, { state: 2, stability: 0 }]) put("cards", "fsrs", { ...fsrs, ...bad });
  });

  it("refuses a review with an impossible grade or date, and never makes one", () => {
    for (const change of [{ rating: 99 }, { rating: 2.5 }, { reviewedAt: "junk" }]) {
      const d = new Device("d");
      const id = d.card("d", "f");
      d.review(id, 3);
      d.rows.reviews = [{ ...d.rows.reviews![0], ...change }];
      const r = d.step();
      expect(r.state.records.some((x) => x.table === "reviews")).toBe(false);
      expect(r.skipped).toEqual([expect.objectContaining({ table: "reviews" })]);
      expect(d.list("reviews")).toHaveLength(1);
    }
  });

  it("refuses an absurd time, and reads its own records whatever its clock says", () => {
    const r = some("chats");
    for (const s of ["8640000000000000.9999999.z", "0004102444800000.0000000.z"]) refused({ ...r, life: { on: true, at: s } });
    for (const now of [-1e15, 0, Date.UTC(2099, 11, 31), Date.UTC(2500, 0), 8.64e15]) {
      const d = new Device("d");
      d.card("d", "f");
      d.step();
      d.list<Card>("cards")[0].front = "changed";
      const seen = d.now;
      d.now = now;
      const out = d.step();
      d.now = seen;
      expect(out.state.pending.length).toBeGreaterThan(0);
      for (const x of out.state.records) parseRecord(copy(x));
    }
  });
});

describe("a device that lost data", () => {
  const full = () => pair((d) => {
    const c = d.card("d", "f");
    d.review(c, 3);
    d.answer(d.situation("s"), "FIRST");
    d.say("hi");
    d.word("w");
    d.mistake("t", "o");
    d.known("k", true);
    d.setMeta("newPerDay", 5);
  });
  const tables = ["ALL", "cards", "reviews", "decks", "situations", "exercises", "attempts", "chats", "messages", "errors", "meta"] as const;
  const lose = (d: Device, t: (typeof tables)[number]) => {
    if (t === "ALL") d.rows = {};
    else d.rows[t] = [];
  };

  it.each(tables)("does not delete anything elsewhere when %s is empty", (t) => {
    const { account, a, b } = full();
    const before = copy(b.rows);
    lose(a, t);
    const r = a.sync(account);
    expect(r.confirm).toBeTruthy();
    expect(r.state.pending).toEqual([]);
    b.sync(account);
    expect(b.rows).toEqual(before);
    // The learner did not mean it: everything comes back.
    a.step([], undefined, "restore");
    settle(account, a, b);
    for (const x of ["cards", "attempts", "reviews", "chats", "messages"] as const) expect(a.list(x)).toHaveLength(1);
    expect(b.rows).toEqual(before);
  });

  it("also brings back a mistake that was joined with another", () => {
    const { account, a, b } = pair((d) => void d.card("d", "f"));
    a.mistake("tense", "1");
    b.mistake("tense", "2");
    settle(account, a, b);
    const before = copy(b.rows);
    a.rows = {};
    expect(a.step().confirm).toBeTruthy();
    a.step([], undefined, "restore");
    expect(a.state!.records.every((r) => r.life.on)).toBe(true);
    settle(account, a, b);
    expect(b.rows).toEqual(before);
    expect(a.list("occurrences")).toHaveLength(2);
  });

  it("deletes everywhere when the learner says so", () => {
    const { account, a, b } = full();
    a.rows = {};
    expect(a.step().confirm).toMatchObject({ cards: { gone: 1, of: 1 }, attempts: { gone: 1, of: 1 } });
    a.step([], undefined, "delete");
    settle(account, a, b);
    for (const x of ["cards", "attempts", "reviews", "chats"] as const) expect(b.list(x)).toEqual([]);
  });

  it("asks before an older backup replaces newer first answers", () => {
    let ex = "";
    const { account, a, b } = pair((d) => void (ex = d.situation("s")));
    const file = copy(a.rows);
    a.answer(ex, "FIRST ANSWER");
    settle(account, a, b);
    a.rows = copy(file);
    expect(a.sync(account).confirm).toEqual({ attempts: { gone: 1, of: 1 } });
    expect(b.list<Attempt>("attempts")).toHaveLength(1);
    // Joining the file instead of replacing needs no question.
    a.rows = copy(b.rows);
    expect(a.sync(account, { add: recordsOfBackup(makeDump(file)) }).confirm).toBeNull();
    expect(a.list("attempts")).toHaveLength(1);
  });

  it("does not ask about ordinary deletes, also of a big deck", () => {
    const { account, a, b } = pair((d) => {
      for (let i = 0; i < 30; i++) d.review(d.card("big", `f${i}`), 3);
      d.answer(d.situation("s"), "x");
      d.say("hi");
      d.word("w");
      d.mistake("t", "o");
      d.known("k", true);
      d.say("stays");
    });
    a.removeDeck(a.list<{ id: string }>("decks")[0].id);
    a.removeSituation(a.list<{ id: string }>("situations")[0].id);
    a.removeChat(a.list<{ id: string }>("chats")[0].id);
    a.removeMistake(a.list<{ id: string }>("errors")[0].id);
    a.setMeta("myWords", []);
    a.known("k", false);
    expect(a.sync(account).confirm).toBeNull();
    b.sync(account);
    for (const x of ["cards", "reviews", "attempts", "errors"] as const) expect(b.list(x)).toEqual([]);
    expect(b.list("chats")).toHaveLength(1);
  });

  it.each(["chats", "errors", "occurrences"] as const)("asks when two or more were there and %s is empty", (t) => {
    const { a } = pair((d) => {
      for (const x of ["1", "2"]) {
        d.say(x);
        d.mistake(x, x);
      }
    });
    // The rows that belong to them are gone too, so nothing else gives it away.
    a.rows[t] = [];
    if (t === "chats") a.rows.messages = [];
    if (t === "errors") a.rows.occurrences = [];
    expect(a.step().confirm).toMatchObject({ [t]: { gone: 2, of: 2 } });
  });

  it.each([[5, 8, true], [4, 8, false], [5, 12, false]])("with %i of %i chats gone, asks: %s", (gone, of, asks) => {
    const { a } = pair((d) => {
      for (let i = 0; i < of; i++) d.say(`m${i}`);
    });
    for (const c of a.list<{ id: string }>("chats").slice(0, gone)) a.removeChat(c.id);
    expect(a.step().confirm).toEqual(asks ? { chats: { gone, of } } : null);
  });

  it("asks when all chats are gone at once, although each could have been deleted", () => {
    const { a } = pair((d) => {
      for (let i = 0; i < 6; i++) d.say(`m${i}`);
    });
    a.rows.chats = [];
    a.rows.messages = [];
    expect(a.step().confirm).toMatchObject({ chats: { gone: 6, of: 6 } });
  });
});

describe("who had seen what", () => {
  const three = (prepare: (d: Device) => void) => {
    const p = pair(prepare);
    const c = new Device("c");
    settle(p.account, p.a, p.b, c);
    return { ...p, c };
  };

  it("tells about a loss on one device, and the others stay quiet", () => {
    let id = "";
    const { account, a, b, c } = three((d) => void (id = d.card("d", "f")));
    a.edit(id, { front: "A TEXT" });
    for (const d of [a, c]) d.sync(account);
    b.now += 5000;
    b.edit(id, { front: "B TEXT" });
    expect(dropped(b.sync(account))).toContain("A TEXT");
    for (const d of [a, c]) expect(d.sync(account).conflicts).toEqual([]);
    // The same with a delete that came later.
    a.edit(id, { front: "A AGAIN" });
    for (const d of [a, c]) d.sync(account);
    b.now += 5000;
    b.removeCard(id);
    expect(dropped(b.sync(account))).toContain("A AGAIN");
    for (const d of [a, c]) expect(d.sync(account).conflicts).toEqual([]);
  });

  it("knows all changes of one device when it knows the last", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    a.edit(id, { tags: ["one"] });
    a.step();
    a.now += 5000;
    a.edit(id, { front: "A TEXT" });
    settle(account, a, b);
    b.removeCard(id);
    b.sync(account);
    expect(a.sync(account).conflicts).toEqual([]);
  });

  it("remembers what was seen when a thing is deleted and restored", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    const file = copy(b.rows);
    a.edit(id, { front: "A TEXT" });
    settle(account, a, b);
    b.removeCard(id);
    b.sync(account);
    b.rows = file;
    b.sync(account);
    expect(a.sync(account).conflicts).toEqual([]);
    expect(card(a, id)!.front).toBe("f");
  });

  it("remembers what was seen when a setting is taken away", () => {
    const { account, a, b } = pair((d) => d.setMeta("focus", "x"));
    a.setMeta("focus", "A FOCUS");
    settle(account, a, b);
    b.setMeta("focus", undefined);
    b.meant = "delete";
    b.sync(account);
    expect(a.sync(account).conflicts).toEqual([]);
    expect(a.meta("focus")).toBeUndefined();
  });

  it("stops when a device joins again with its old id, and reports the text with a new one", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    a.now += 50 * 86400000;
    a.edit(id, { front: "1" });
    settle(account, a, b);
    b.edit(id, { front: "2" });
    settle(account, b, a);
    a.edit(id, { front: "3" });
    a.sync(account);
    b.state = null;
    b.seen = 0;
    b.step();
    b.edit(id, { front: "B TEXT" });
    // Under the old id the others would take this for something they have seen.
    const [rows, state] = [copy(b.rows), copy(b.state)];
    expect(b.sync(account)).toMatchObject({ idInUse: true, changes: { put: {}, del: {} }, state });
    expect(b.rows).toEqual(rows);
    b.rename("b2");
    expect(dropped(b.sync(account))).toContain("B TEXT");
  });

  it("does not say that a joined mistake was seen when it was never shown", () => {
    const { account, a, b } = pair();
    b.mistake("tense", "2");
    a.mistake("tense", "1");
    a.change<ErrorPattern>("errors", a.list<ErrorPattern>("errors")[0].id, { reason: "A REASON" });
    a.sync(account);
    b.sync(account);
    b.removeMistake(b.list<ErrorPattern>("errors")[0].id);
    b.sync(account);
    expect(dropped(a.sync(account))).toContain("A REASON");
  });

  it("tells once about a joined mistake, also when it is deleted later", () => {
    const { account, a, b } = pair();
    b.mistake("tense", "2");
    a.mistake("tense", "1");
    a.change<ErrorPattern>("errors", a.list<ErrorPattern>("errors")[0].id, { reason: "A REASON" });
    b.sync(account);
    expect(dropped(a.sync(account))).toContain("A REASON");
    b.sync(account);
    b.removeMistake(b.list<ErrorPattern>("errors")[0].id);
    b.sync(account);
    expect(a.sync(account).conflicts).toEqual([]);
  });
});

describe("what still has to be sent", () => {
  it("keeps a record that changed while it was on its way", () => {
    const a = new Device("a");
    const id = a.card("d", "f");
    a.step();
    const sent = copy(pendingRecords(a.state!));
    a.edit(id, { front: "changed" });
    a.step();
    const left = pendingRecords(acknowledge(a.state!, sent));
    expect(left.map((r) => r.id)).toEqual([id]);
    expect(acknowledge(a.state!, copy(pendingRecords(a.state!))).pending).toEqual([]);
  });

  it("sends a record again when the account shows an older one", () => {
    const { account, a } = pair((d) => void d.card("d", "f"));
    const old = account.all();
    a.edit(a.list<Card>("cards")[0].id, { front: "changed" });
    a.sync(account);
    expect(a.state!.pending).toEqual([]);
    expect(a.step(old).state.pending).toHaveLength(1);
  });

  it("leaves a deleted deck deleted while a new card still uses it", () => {
    const { account, a, b } = pair((d) => void d.card("trip", "old"));
    const deck = a.list<Deck>("decks")[0].id;
    a.removeDeck(deck);
    b.card("trip", "new");
    settle(account, a, b);
    expect(a.state!.records.find((r) => r.table === "decks")!.life.on).toBe(false);
    a.removeCard(a.list<Card>("cards")[0].id);
    settle(account, a, b);
    for (const d of [a, b]) expect(d.list("decks")).toEqual([]);
  });
});

it("says that a clock after the year 2100 is wrong", () => {
  const d = new Device("d", Date.UTC(2150, 0));
  d.rows.decks = [{ id: "x", name: "d" }];
  expect(d.step().clockWarning).toBe(true);
});
