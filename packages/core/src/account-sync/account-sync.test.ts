import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT, makeDump, parseBackup, reviewCard, type Attempt, type Card, type Deck, type ErrorPattern, type ReviewEvent } from "../index";
import { captureFirst, mergeRecord, mergeSets, parseRecord, recordKey, recordsOfBackup, RecordError, scheduleOf, toSet, type SyncRecord } from "./index";
import { joinCell } from "./merge";
import { canonical } from "./record";
import { Account, copy, Device, newId, settle, START } from "./testing";

const DAY = 86400000;
/** Two devices of one learner that already have the same data. */
function pair(prepare: (d: Device) => void = () => {}) {
  const account = new Account();
  const [a, b] = [new Device("a"), new Device("b")];
  // Something that always stays, so that one delete does not look like "delete everything".
  for (const d of [a, b]) d.list("media").push({ id: "stays" });
  prepare(a);
  settle(account, a, b);
  return { account, a, b };
}
const answers = (d: Device) => d.list<Attempt>("attempts").map((x) => x.firstAnswer).sort();
const card = (d: Device, id: string) => d.row<Card>("cards", id);

describe("first answers", () => {
  it("keeps both when two offline devices answer the same exercise", () => {
    let ex = "";
    const { account, a, b } = pair((d) => void (ex = d.situation("s")));
    a.answer(ex, "from a");
    b.answer(ex, "from b");
    settle(account, a, b);
    for (const d of [a, b]) expect(answers(d)).toEqual(["from a", "from b"]);
  });

  it("keeps both texts when one id has two answers, and the first one keeps its id", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.answer(d.situation("s"), "first")));
    b.now = START - 4000 * DAY;
    b.change<Attempt>("attempts", id, { firstAnswer: "changed" });
    settle(account, b, a);
    for (const d of [a, b]) {
      expect(answers(d)).toEqual(["changed", "first"]);
      expect(d.row<Attempt>("attempts", id)!.firstAnswer).toBe("first");
    }
  });

  it("keeps the account's answer when a backup with another text is restored", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.answer(d.situation("s"), "first")));
    const old = copy(b.rows);
    (old.attempts![0] as unknown as Attempt).firstAnswer = "from file";
    b.rows = old;
    settle(account, b, a);
    expect(a.row<Attempt>("attempts", id)!.firstAnswer).toBe("first");
    expect(answers(a)).toEqual(["first", "from file"]);
  });

  it("joins what was added later, and a used sample stays used", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.answer(d.situation("s"), "x", { usedHint: true })));
    a.change<Attempt>("attempts", id, { usedSample: true, rewrite: "better" });
    b.change<Attempt>("attempts", id, { usedAi: true, focusPoint: "tone" });
    settle(account, a, b);
    for (const d of [a, b])
      expect(d.row<Attempt>("attempts", id)).toMatchObject({ firstAnswer: "x", usedHint: true, usedSample: true, usedAi: true, rewrite: "better", focusPoint: "tone" });
  });

  it("keeps a new answer when its situation was deleted elsewhere", () => {
    let ex = "";
    const { account, a, b } = pair((d) => {
      ex = d.situation("s");
      d.answer(ex, "old");
    });
    a.removeSituation(a.list<{ id: string }>("situations")[0].id);
    b.answer(ex, "new");
    settle(account, a, b);
    for (const d of [a, b]) {
      expect(answers(d)).toEqual(["new"]);
      expect(d.list<Attempt>("attempts")[0].questionText).toBe("s?");
      expect(d.list("situations")).toEqual([]);
    }
  });
});

describe("reviews", () => {
  it("keeps reviews of two devices and gives both the same schedule", () => {
    let id = "";
    const { account, a, b } = pair((d) => {
      id = d.card("d", "f");
      d.review(id, 3);
    });
    [a.now, b.now] = [START + 3 * DAY, START + 5 * DAY];
    a.review(id, 3);
    b.review(id, 1);
    settle(account, a, b);
    expect(a.list("reviews")).toHaveLength(3);
    expect(canonical(card(a, id))).toBe(canonical(card(b, id)));
    expect(card(a, id)!.fsrs.reps).toBe(3);
    // The same as if one device had made all three.
    const one = new Device("one");
    const c = one.card("d", "f");
    for (const [at, g] of [[0, 3], [3, 3], [5, 1]] as const) {
      one.now = START + at * DAY;
      one.review(c, g);
    }
    expect(card(a, id)!.fsrs).toEqual(card(one, c)!.fsrs);
  });

  it("leaves the schedule of one device exactly as it was, also when its clock went back", () => {
    const d = new Device("d");
    const id = d.card("d", "f");
    for (const at of [0, 4, 4, 30]) {
      d.now = START + at * DAY;
      d.review(id, 3);
    }
    const saved = card(d, id)!.fsrs;
    const events = copy(d.list<ReviewEvent>("reviews"));
    expect(scheduleOf(events)).toEqual(saved);
    events[1].reviewedAt = "2035-01-01T00:00:00.000Z";
    expect(scheduleOf(events.reverse())).toEqual(saved);
    d.step();
    expect(card(d, id)!.fsrs).toEqual(saved);
  });

  it("continues after a joined schedule, also when one clock was far behind", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    b.now = START - 900 * DAY;
    b.review(id, 3);
    a.review(id, 3);
    settle(account, b, a);
    a.now += DAY;
    a.review(id, 4);
    const saved = card(a, id)!.fsrs;
    settle(account, a, b);
    expect(saved.reps).toBe(3);
    for (const d of [a, b]) expect(card(d, id)!.fsrs).toEqual(saved);
    expect(a.last!.clockWarning).toBe(false);
  });

  it("keeps a review dated in the future and says that a clock is wrong", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    a.review(id, 3);
    b.now = START + 900 * DAY;
    b.review(id, 3);
    settle(account, b, a);
    expect(a.list("reviews")).toHaveLength(2);
    expect(a.last!.clockWarning).toBe(true);
    expect(canonical(card(a, id))).toBe(canonical(card(b, id)));
  });

  it("does not need a valid saved state", () => {
    const d = new Device("d");
    const id = d.card("d", "f");
    d.review(id, 3);
    const [e] = copy(d.list<ReviewEvent>("reviews"));
    const other = { ...copy(e), id: newId(), before: { ...e.before, state: 2, stability: -1, reps: 0 } };
    expect(scheduleOf([e, other])).toBeTruthy();
    expect(scheduleOf([])).toBeNull();
  });
});

describe("deletes", () => {
  it("does not bring anything back from an older device that changed it", () => {
    let id = "", other = "", chat = "", word = "", pattern = "";
    const { account, a, b } = pair((d) => {
      id = d.card("d", "f");
      other = d.card("d", "g");
      chat = d.say("hello");
      word = d.word("kettle");
      d.mistake("tense", "o");
      pattern = d.list<ErrorPattern>("errors")[0].id;
    });
    a.removeCard(id);
    a.removeChat(chat);
    a.setMeta("myWords", []);
    a.removeMistake(pattern);
    b.now = START + 100 * DAY;
    b.edit(id, { front: "changed" });
    b.review(id, 3);
    b.say("again", chat);
    settle(account, a, b);
    for (const d of [a, b]) {
      expect(d.list<Card>("cards").map((c) => c.id)).toEqual([other]);
      for (const t of ["reviews", "chats", "messages", "errors", "occurrences"] as const) expect(d.list(t)).toEqual([]);
      expect(d.meta("myWords")).toEqual([]);
    }
    expect(word).toMatch(/^my-/);
    // The deleted text itself is gone from the records too.
    const gone = a.state!.records.find((r) => r.id === id)!;
    expect(gone.life.on).toBe(false);
    expect(gone.cells).toEqual({});
  });

  it("tells the learner which change was lost to a delete", () => {
    let id = "", chat = "";
    const { account, a, b } = pair((d) => {
      id = d.card("d", "f");
      chat = d.say("hello");
    });
    a.removeCard(id);
    a.removeChat(chat);
    a.sync(account);
    b.edit(id, { front: "changed" });
    b.say("again", chat);
    const { conflicts } = b.sync(account);
    expect(conflicts).toEqual(expect.arrayContaining([
      { table: "cards", id, field: "text", kept: null, dropped: { front: "changed", back: "f!" }, reason: "deleted" },
      expect.objectContaining({ table: "messages", dropped: "again", reason: "deleted" }),
    ]));
  });

  it("keeps a new card when its deck was deleted elsewhere, without the old cards", () => {
    const { account, a, b } = pair((d) => void d.card("trip", "old"));
    a.removeDeck(a.list<Deck>("decks")[0].id);
    b.card("trip", "new");
    settle(account, a, b);
    for (const d of [a, b]) {
      expect(d.list<Card>("cards").map((c) => c.front)).toEqual(["new"]);
      expect(d.list<Deck>("decks").map((x) => [x.id, x.name])).toEqual([[d.list<Card>("cards")[0].deckId, "trip"]]);
    }
  });

  it("treats a card hidden before joining as deleted, also after ready-made things are shown again", () => {
    const a = new Device("a");
    const id = a.card("d", "f");
    const b = new Device("b");
    b.rows = copy(a.rows);
    a.removeCard(id);
    const account = new Account();
    settle(account, a, b);
    expect(card(b, id)).toBeUndefined();
    a.showHidden({ situation: [], deck: [] });
    settle(account, a, b);
    for (const d of [a, b]) expect(card(d, id)).toBeUndefined();
  });

  it("brings a deleted item back only when the learner restores it", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    const file = copy(a.rows);
    a.removeCard(id);
    settle(account, a, b);
    a.rows = file;
    settle(account, a, b);
    for (const d of [a, b]) expect(card(d, id)!.front).toBe("f");
  });
});

describe("ready-made content", () => {
  const [first] = DEFAULT_CONTENT.deck[0].cards;
  const cardId = `${DEFAULT_CONTENT.deck[0].id}:${first.id}`;
  const sit = DEFAULT_CONTENT.situation[0].id;
  const none = { situation: [], deck: [] };
  const both = () => {
    const p = pair((d) => d.content());
    p.b.content();
    settle(p.account, p.a, p.b);
    return p;
  };

  it("sends nothing until the learner uses it", () => {
    const { account } = both();
    expect(account.items.size).toBe(0);
  });

  it("stays deleted on every device after the next download", () => {
    const { account, a, b } = both();
    a.removeSituation(sit);
    a.removeCard(cardId);
    b.review(cardId, 3);
    settle(account, a, b);
    for (const d of [a, b]) {
      d.content();
      expect(d.row("situations", sit)).toBeUndefined();
      expect(d.list<{ situationId: string }>("exercises").some((e) => e.situationId === sit)).toBe(false);
      expect(card(d, cardId)).toBeUndefined();
    }
    b.showHidden();
    settle(account, b, a);
    a.content();
    settle(account, b, a);
    for (const d of [a, b]) expect(d.row("situations", sit)).toBeTruthy();
  });

  it("keeps used content that was unpublished, and does not bring back what nobody used", () => {
    const { account, a, b } = both();
    a.review(cardId, 3);
    a.answer(`${sit}:base`, "x");
    b.content(none);
    expect(b.list("cards")).toEqual([]);
    settle(account, a, b);
    a.content(none);
    settle(account, a, b);
    for (const d of [a, b]) {
      expect(d.list<Card>("cards").map((c) => c.id)).toEqual([cardId]);
      expect(d.list<Deck>("decks").map((x) => x.id)).toEqual([DEFAULT_CONTENT.deck[0].id]);
      expect(d.list<{ id: string }>("situations").map((s) => s.id)).toEqual([sit]);
      expect(d.row("exercises", `${sit}:base`)).toBeTruthy();
    }
  });

  it("does not bring back one question that was taken out", () => {
    const { account, a, b } = both();
    a.answer(`${sit}:base`, "x");
    settle(account, a, b);
    const content = { ...DEFAULT_CONTENT, situation: DEFAULT_CONTENT.situation.map((s) => ({ ...s, transfers: [] })) };
    for (const d of [a, b]) d.content(content);
    settle(account, a, b);
    for (const d of [a, b]) expect(d.list<{ situationId: string }>("exercises").filter((e) => e.situationId === sit)).toHaveLength(1);
  });

  it("does not fight about text when devices have different content", () => {
    const { account, a, b } = both();
    a.review(cardId, 3);
    settle(account, a, b);
    const deck = DEFAULT_CONTENT.deck.map((d) => ({ ...d, cards: d.cards.map((c) => ({ ...c, back: `${c.back} v2` })) }));
    a.content({ ...DEFAULT_CONTENT, deck });
    settle(account, a, b);
    expect(a.state!.pending).toEqual([]);
    expect(card(a, cardId)!.back).toBe(`${first.back} v2`);
    expect(card(b, cardId)!.back).toBe(first.back);
    b.edit(cardId, { back: "mine" });
    settle(account, a, b);
    a.content({ ...DEFAULT_CONTENT, deck });
    settle(account, a, b);
    for (const d of [a, b]) expect(card(d, cardId)).toMatchObject({ back: "mine", edited: true });
  });
});

describe("lists, decks and settings", () => {
  it("joins words, known words and settings one by one", () => {
    const { account, a, b } = pair((d) => {
      d.known("w1", true);
      d.known("w2", true);
      d.setMeta("newPerDay", 10);
      d.setMeta("lastExport", "2026-01-01");
    });
    expect(b.meta("lastExport")).toBeUndefined();
    a.known("w1", false);
    a.word("kettle");
    b.known("w3", true);
    b.word("pan");
    b.setMeta("newPerDay", 20);
    settle(account, a, b);
    for (const d of [a, b]) {
      expect(d.ids("knownWords").sort()).toEqual(["w2", "w3"]);
      expect((d.meta("myWords") as { headword: string }[]).map((w) => w.headword).sort()).toEqual(["kettle", "pan"]);
      expect(d.meta("newPerDay")).toBe(20);
    }
    b.known("w1", true);
    settle(account, a, b);
    expect(a.ids("knownWords")).toContain("w1");
  });

  it("joins decks with one name and mistakes with one title, and deletes them together", () => {
    const { account, a, b } = pair();
    a.card("trip", "1");
    b.card("trip", "2");
    a.mistake("tense", "1");
    b.mistake("tense", "2");
    a.say("stays");
    settle(account, a, b);
    for (const d of [a, b]) {
      expect(d.list("decks")).toHaveLength(1);
      expect(new Set(d.list<Card>("cards").map((c) => c.deckId)).size).toBe(1);
      expect(d.list("errors")).toHaveLength(1);
      expect(d.list("occurrences")).toHaveLength(2);
    }
    a.removeDeck(a.list<Deck>("decks")[0].id);
    a.removeMistake(a.list<ErrorPattern>("errors")[0].id);
    settle(account, a, b);
    for (const d of [a, b]) for (const t of ["decks", "cards", "errors", "occurrences"] as const) expect(d.list(t)).toEqual([]);
  });

  it("asks for files that are on another device", () => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    a.edit(id, { media: [{ id: "pic", side: "front" }, { id: "snd", side: "back", kind: "audio" }] });
    a.list<object>("media").push({ id: "pic", data: "data:image/jpeg;base64,SECRETPIC" }, { id: "snd", data: "data:audio/mp4;base64,x" });
    settle(account, a, b);
    expect(b.last!.changes.missingMedia).toEqual(["pic", "snd"]);
    expect(a.last!.changes.missingMedia).toEqual([]);
    expect(card(b, id)!.media).toHaveLength(2);
    expect(JSON.stringify(account.all())).not.toContain("SECRETPIC");
  });
});

describe("incomplete and unusual input", () => {
  it("does not take a message for deleted when its chat has not arrived yet", () => {
    const { account, a, b } = pair();
    a.say("hello");
    a.sync(account);
    const records = account.all();
    b.step(records.filter((r) => r.table === "messages"));
    expect(b.list("messages")).toEqual([]);
    expect(b.step().state.pending).toEqual([]);
    b.step(records);
    expect(b.list("messages")).toHaveLength(1);
  });

  it("lets a new mark win over an older one that was taken back elsewhere", () => {
    const { account, a, b } = pair();
    a.known("w", true);
    a.sync(account);
    a.known("w", false);
    a.sync(account);
    b.now = START + DAY;
    b.known("w", true);
    settle(account, b, a);
    for (const d of [a, b]) expect(d.ids("knownWords")).toEqual(["w"]);
  });

  it("joins the same way when two changes have the same time, as on a copied device", () => {
    const at = "0000000000000005.0000000.a";
    const make = (on: boolean, v: unknown): SyncRecord => ({ format: 1, table: "cards", id: "c", life: { on, at }, cells: { front: { v, at } } });
    for (const [x, y] of [[make(true, "x"), make(false, "y")], [make(true, "x"), make(true, null)], [make(true, "x"), make(true, "y")]])
      expect(mergeRecord(x, y)).toEqual(mergeRecord(y, x));
    expect(mergeRecord(make(true, "x"), make(false, "y")).life.on).toBe(false);
    expect(mergeRecord(make(true, null), make(true, "y")).cells.front.v).toBe("y");
    const [old, young] = [{ v: 1, at }, { v: 2, at: at.replace("5", "6") }];
    for (const [x, y] of [[old, young], [young, old]]) {
      expect(joinCell("once", x, y)).toBe(old);
      expect(joinCell("last", x, y)).toBe(young);
      expect(joinCell("flag", { ...x, v: x === old }, { ...y, v: y === old }).at).toBe(at);
    }
  });
});

describe("clocks", () => {
  it.each([[-9000, "behind"], [9000, "ahead"]])("does not lose a change silently when a clock is %i days off (%s)", (days) => {
    let id = "";
    const { account, a, b } = pair((d) => void (id = d.card("d", "f")));
    b.now = START + days * DAY;
    a.edit(id, { front: "from a" });
    b.edit(id, { front: "from b" });
    a.sync(account);
    const { conflicts } = b.sync(account);
    expect(conflicts).toHaveLength(1);
    const [kept, dropped] = [conflicts[0].kept, conflicts[0].dropped].map((x) => (x as Card).front);
    expect([kept, dropped].sort()).toEqual(["from a", "from b"]);
    settle(account, a, b);
    expect(card(a, id)!.front).toBe(kept);
    // Whoever changes it after seeing the result wins, whatever the clocks say.
    for (const d of [a, b, a]) {
      d.edit(id, { front: `again ${d.name}` });
      settle(account, d, a, b);
      for (const x of [a, b]) expect(card(x, id)!.front).toBe(`again ${d.name}`);
    }
    // And a delete still wins.
    a.removeCard(id);
    settle(account, b, a);
    expect(card(b, id)).toBeUndefined();
  });
});

describe("joining and backups", () => {
  it("does not write old data over newer changes", () => {
    let id = "";
    const { account, a } = pair((d) => void (id = d.card("d", "f")));
    const old = new Device("old", START + 50 * DAY);
    old.rows = copy(a.rows);
    a.edit(id, { front: "new" });
    settle(account, a, old);
    expect(card(old, id)!.front).toBe("new");
  });

  it("joins an older backup with the device and keeps deletes", () => {
    let gone = "", kept = "";
    const { account, a, b } = pair((d) => {
      gone = d.card("d", "gone");
      kept = d.card("d", "kept");
    });
    const file = JSON.stringify(makeDump(copy(a.rows)));
    a.removeCard(gone);
    a.edit(kept, { front: "newer" });
    settle(account, a, b);
    const other = new Device("x");
    other.card("d", "only in file");
    const dump = parseBackup(file);
    dump.data.cards!.push(...(copy(other.rows.cards!)));
    a.sync(account, { add: recordsOfBackup(dump) });
    settle(account, a, b);
    for (const d of [a, b]) expect(d.list<Card>("cards").map((c) => c.front).sort()).toEqual(["newer", "only in file"]);
  });

  // The tables and fields each version had.
  const deck = { id: newId(), name: "d", createdAt: "2026-01-01T00:00:00.000Z" };
  const old = new Device("v");
  const base = { ...card(old, old.card("d", "f"))!, deckId: deck.id };
  const r = reviewCard(base, 3, newId(), new Date(START));
  const files: [number, Record<string, object[]>][] = [
    [1, { decks: [deck], cards: [r.card], reviews: [r.event], meta: [{ key: "hidden", value: ["x"] }] }],
    [2, { decks: [deck], cards: [r.card], reviews: [r.event], chats: [{ id: "c", partnerId: "p", partnerName: "P", createdAt: "2026", updatedAt: "2026" }], messages: [{ id: "m", chatId: "c", role: "user", text: "t", createdAt: "2026" }] }],
    [3, { decks: [deck], cards: [{ ...r.card, tags: ["t"], media: [{ id: "p", side: "front" }] }], reviews: [r.event], media: [{ id: "p", data: "data:image/jpeg;base64,x" }] }],
    [4, { decks: [deck], cards: [{ ...r.card, media: [{ id: "s", side: "back", kind: "audio" }] }], reviews: [r.event], media: [{ id: "s", data: "data:audio/mp4;base64,x" }] }],
  ];
  it.each(files)("opens a version %i backup and gives the same rows back", (version, data) => {
    const dump = parseBackup(JSON.stringify({ ...makeDump(data as never), version }));
    const d = new Device("new");
    d.step([], recordsOfBackup(dump));
    for (const [t, rows] of Object.entries(data)) if (t !== "media") expect(d.rows[t as "cards"]).toEqual(copy(rows));
    expect(d.last!.skipped).toEqual([]);
  });

  it("does not stop at damaged or unknown fields, and names them", () => {
    const d = new Device("d");
    const id = d.card("d", "f");
    d.change<Card>("cards", id, { tags: "no" as never, extra: 1 } as never);
    const { skipped } = d.step();
    expect(skipped).toEqual([{ table: "cards", id, field: "tags" }, { table: "cards", id, field: "extra" }]);
    expect(card(d, id)).toMatchObject({ tags: "no", extra: 1 });
  });
});

describe("what a record may hold", () => {
  const KEY = "sk-ant-secret-1234567890";
  it("never holds a key, wherever one was put", () => {
    const d = new Device("d");
    const id = d.card("d", "f");
    d.review(id, 3);
    d.answer(d.situation("s"), "x");
    d.word("kettle");
    for (const key of ["lingos-ai", "lingos-connection", "accessKey", "apiKey", "ai", "constructor", "__proto__"]) d.setMeta(key, { key: KEY });
    d.setMeta("newPerDay", KEY);
    d.setMeta("customPartner", {
      name: "n", role: "r", accent: "US", formality: "neutral", slang: false, correction: "on_request", about: "a", interests: "", opener: "o", instructions: "i", key: KEY,
    });
    (d.rows as Record<string, unknown>).cache = [{ key: "x", value: KEY }];
    for (const t of ["decks", "cards", "reviews", "situations", "exercises", "attempts"] as const)
      d.rows[t] = d.list<object>(t).map((x) => ({ ...x, apiKey: KEY, accessKey: KEY })) as never;
    d.change<Card>("cards", id, { media: [{ id: "m", side: "front", key: KEY }] as never });
    d.change<ReviewEvent>("reviews", d.list<ReviewEvent>("reviews")[0].id, { before: { ...d.list<ReviewEvent>("reviews")[0].before, key: KEY } as never });
    const r = d.step();
    expect(JSON.stringify(r.state)).not.toContain(KEY);
    expect(JSON.stringify(r.skipped)).not.toContain(KEY);
    expect(r.skipped.length).toBeGreaterThan(10);
    expect(r.state.records.some((x) => x.table === "settings" && x.id === "customPartner")).toBe(true);
  });

  const good = (): SyncRecord => {
    const d = new Device("d");
    d.answer(d.situation("s"), "secret words");
    return copy([...captureFirst(d.rows).records.values()].find((r) => r.table === "attempts")!);
  };
  it("reads its own records", () => {
    expect(parseRecord(good())).toEqual(good().id ? expect.objectContaining({ table: "attempts" }) : null);
  });
  it("refuses unknown fields, tables, settings, times and a changed first answer", () => {
    const at = good().life.at;
    const cases: ((r: SyncRecord) => unknown)[] = [
      (r) => ({ ...r, cells: { ...r.cells, apiKey: { v: KEY, at } } }),
      (r) => ({ ...r, cells: { ...r.cells, constructor: { v: KEY, at } } }),
      (r) => ({ ...r, table: "cache" }),
      (r) => ({ ...r, table: "toString" }),
      (r) => ({ ...r, table: "settings", id: "apiKey", cells: { value: { v: KEY, at } } }),
      (r) => ({ ...r, table: "settings", id: "customPartner", cells: { value: { v: { key: KEY }, at } } }),
      (r) => ({ ...r, life: { on: true, at: "tomorrow" } }),
      (r) => ({ ...r, cells: { ...r.cells, firstAnswer: { v: "other", at } } }),
      (r) => ({ ...r, format: "1" }),
      () => null,
    ];
    for (const change of cases) {
      let e: unknown;
      try {
        parseRecord(change(good()));
      } catch (x) {
        e = x;
      }
      expect(e, String(change)).toBeInstanceOf(RecordError);
      expect((e as RecordError).code).toBe("damaged");
      expect((e as Error).message).not.toContain("secret");
    }
  });
  it("asks for an update when a record is from a newer app", () => {
    expect(() => parseRecord({ ...good(), format: 2, anything: 1 })).toThrow(expect.objectContaining({ code: "update_app" }));
  });
});

it("merging sets does not change them", () => {
  const d = new Device("d");
  d.card("d", "f");
  const s = captureFirst(d.rows).records;
  const before = canonical([...s.values()]);
  expect(canonical([...mergeSets(s, s).values()])).toBe(before);
  expect(toSet(s.values()).size).toBe(s.size);
  expect([...s.values()].map(recordKey)).toEqual([...s.keys()]);
});
