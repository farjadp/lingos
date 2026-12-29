import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEFAULT_CONTENT, myWord, myWords, newFsrsState, parseBackup, practiceRows, uid, type Attempt } from "@lingos/core";
import { describe, expect, it } from "vitest";
import * as data from "./data";
import { sqliteDriver, type Sql } from "./sqlite-driver";
import { Store } from "./store";

/** Same calls as expo-sqlite, on a real SQLite file. */
function nodeSql(file: string) {
  const db = new DatabaseSync(file);
  const ctl = { failOn: "" };
  const sql: Sql = {
    execAsync: async (q) => db.exec(q),
    runAsync: async (q, p) => {
      if (ctl.failOn && q.startsWith(ctl.failOn)) throw new Error("disk full");
      return db.prepare(q).run(...p);
    },
    getAllAsync: async <T,>(q: string) => db.prepare(q).all() as T[],
    withTransactionAsync: async (fn) => {
      db.exec("BEGIN");
      try {
        await fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return { sql, ctl };
}
const newFile = () => path.join(mkdtempSync(path.join(tmpdir(), "lingos-m-")), "t.db");
async function open(file = newFile()) {
  const { sql, ctl } = nodeSql(file);
  return { s: await Store.open(await sqliteDriver(sql)), ctl, file };
}
const attempt = (s: Store, extra: Partial<Attempt> = {}): Attempt => {
  const e = s.all("exercises").find((x) => x.kind === "base")!;
  const t = new Date().toISOString();
  return {
    id: uid(), exerciseId: e.id, situationId: e.situationId, kind: "base", questionVersion: 1, questionText: e.question,
    firstAnswer: "I need more one week.", usedHint: false, usedSample: false, startedAt: t, createdAt: t, ...extra,
  };
};

describe("mobile data", () => {
  it("saves a word with its card, and changes both without losing the reviews", async () => {
    const { s } = await open();
    const w = myWord({ headword: "deadline", fa: "مهلت" });
    const pic = { id: "p1", data: "data:image/jpeg;base64,AA" };
    const card = { front: "==مهلت==", back: "deadline", media: [{ id: "p1", side: "front" as const }], tags: ["کار"] };
    expect(await data.saveMyWord(s, w, { name: "واژه‌ها" }, card, [pic])).toBe(true);
    const made = s.all("cards")[0];
    expect(made).toMatchObject({ ...card, source: "word", sourceId: w.id });
    await data.recordReview(s, made.id, 3, made.due);
    const due = s.get("cards", made.id)!.due;
    await data.saveMyWord(s, { ...w, headword: "due date" }, { id: made.deckId }, { front: "مهلت", back: "due date", media: [], tags: undefined }, []);
    expect(s.all("cards")).toHaveLength(1);
    expect(s.get("cards", made.id)).toMatchObject({ back: "due date", due });
    expect([myWords(s.get("meta", "myWords")?.value).map((x) => x.headword), s.all("reviews").length, s.all("media").length]).toEqual([["due date"], 1, 0]);
    expect(await data.saveMyWord(s, myWord({ headword: "due date", fa: "مهلت" }), { id: made.deckId }, { front: "مهلت", back: "due date" }, [])).toBe(false);
    expect(myWords(s.get("meta", "myWords")?.value)).toHaveLength(1);
  });
  it("keeps everything after the app is closed and opened again", async () => {
    const { s, file } = await open();
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    await data.saveToDeck(s, "واژه‌ها", { front: "مهلت", back: "deadline", source: "word" });
    await data.saveFirstAnswer(s, attempt(s));
    const again = (await open(file)).s;
    expect(data.exportAll(again).data).toEqual(data.exportAll(s).data);
    expect(again.all("attempts")).toHaveLength(1);
    expect(again.get("cache", "content")?.value.partner).toHaveLength(12);
  });

  it("records one review for two quick taps", async () => {
    const { s } = await open();
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    const c = s.all("cards")[0];
    const r = await Promise.all([data.recordReview(s, c.id, 3, c.due), data.recordReview(s, c.id, 3, c.due)]);
    expect(r).toEqual([true, false]);
    expect(s.all("reviews")).toHaveLength(1);
  });

  it("changes nothing when the phone cannot save", async () => {
    const { s, ctl, file } = await open();
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    const c = s.all("cards")[0];
    const before = JSON.stringify(data.exportAll(s).data);
    ctl.failOn = "INSERT";
    await expect(data.recordReview(s, c.id, 3, c.due)).rejects.toThrow("disk full");
    await expect(data.restoreAll(s, data.exportAll(s))).rejects.toThrow("disk full");
    expect(JSON.stringify(data.exportAll(s).data)).toBe(before);
    ctl.failOn = "";
    expect(JSON.stringify(data.exportAll((await open(file)).s).data.cards)).toBe(JSON.stringify(data.exportAll(s).data.cards));
    expect(await data.recordReview(s, c.id, 3, c.due)).toBe(true);
  });

  it("never changes the first answer", async () => {
    const { s } = await open();
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    const a = attempt(s);
    await data.saveFirstAnswer(s, a);
    await data.saveFirstAnswer(s, { ...a, firstAnswer: "changed" });
    await data.updateAttempt(s, a.id, { usedSample: true, firstAnswer: "changed" } as never);
    const note = await data.finishAttempt(s, a.id, {
      focus: "f", rewrite: "We need one more week.", score: 2, reason: "", phrase: "one more week", errTitle: "ترتیب", errWhy: "",
    });
    const saved = s.get("attempts", a.id)!;
    expect(saved).toMatchObject({ firstAnswer: a.firstAnswer, rewrite: "We need one more week.", usedSample: true });
    expect(saved.transferScore).toBeUndefined();
    expect(s.all("occurrences")).toHaveLength(1);
    expect(note).toContain("مرور");
  });

  it("does not bring back deleted content, until asked", async () => {
    const { s } = await open();
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    const [sit] = s.all("situations");
    await data.removeSituation(s, sit.id);
    await data.removeDeck(s, s.all("decks")[0].id);
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    expect(s.get("situations", sit.id)).toBeUndefined();
    expect(s.all("cards")).toHaveLength(0);
    await data.showHiddenAgain(s);
    expect(s.get("situations", sit.id)).toBeDefined();
    await data.wipeAll(s);
    await data.applyContent(s, DEFAULT_CONTENT, "app");
    expect(s.all("situations")).toHaveLength(0);
  });

  describe("content that comes inside the app", () => {
    const [sit, second, third] = DEFAULT_CONTENT.situation;
    const deck = DEFAULT_CONTENT.deck[0];
    /** What an older version of the app came with: other texts, one situation less, one that is gone now. */
    const older = {
      ...DEFAULT_CONTENT,
      situation: [{ ...sit, text: "متن قدیمی" }, third, { ...second, id: "sit-gone", text: "رفته" }],
      deck: [{ ...deck, cards: deck.cards.map((c) => ({ ...c, front: `قدیمی ${c.front}` })) }, ...DEFAULT_CONTENT.deck.slice(1)],
    };

    it("replaces the older copy after an update, and keeps all the learner's work", async () => {
      const { s, file } = await open();
      await data.startContent(s, older);
      const [first, edited, removed] = s.all("cards");
      await data.recordReview(s, first.id, 3, first.due);
      await data.changeCard(s, edited.id, { id: edited.deckId }, { front: "متن من", back: "mine", tags: ["کار"] }, []);
      await data.removeCard(s, removed.id);
      await data.removeSituation(s, third.id);
      await data.saveFirstAnswer(s, attempt(s));
      await data.addMyWords(s, [myWord({ headword: "deadline", fa: "مهلت" })]);
      await data.saveToDeck(s, "خودم", { front: "سلام", back: "hi", source: "manual" });
      const kept = () => ({
        ...Object.fromEntries((["reviews", "attempts", "meta"] as const).map((t) => [t, s2.all(t)])),
        fsrs: s2.get("cards", first.id)!.fsrs, edited: s2.get("cards", edited.id), own: s2.all("cards").filter((c) => c.source === "manual"),
      });
      let s2 = s;
      const before = kept();

      s2 = (await open(file)).s;
      await data.startContent(s2);
      expect(s2.get("cache", "content")).toEqual({ key: "content", from: "app", value: JSON.parse(JSON.stringify(DEFAULT_CONTENT)) });
      expect(s2.get("situations", sit.id)?.text).toBe(sit.text);
      expect(s2.get("situations", second.id)).toBeDefined();
      expect(s2.get("situations", "sit-gone")).toBeUndefined();
      expect(s2.get("cards", first.id)?.front).toBe(deck.cards[0].front);
      expect(s2.get("cards", removed.id)).toBeUndefined();
      expect(s2.get("situations", third.id)).toBeUndefined();
      expect(kept()).toEqual(before);
    });
    it("never replaces content from the owner's server, even when it is older", async () => {
      const { s } = await open();
      await data.applyContent(s, older, "server");
      await data.startContent(s);
      await data.showHiddenAgain(s);
      expect(s.get("cache", "content")).toMatchObject({ from: "server", value: { situation: [{ text: "متن قدیمی" }, {}, {}] } });
      expect(s.get("situations", sit.id)?.text).toBe("متن قدیمی");
    });
    it("counts a copy without a mark, saved by an earlier version, as the server's", async () => {
      const { s } = await open();
      await data.applyContent(s, older, "server");
      await s.mutate((tx) => tx.put("cache", { key: "content", value: tx.get("cache", "content")!.value }));
      await data.startContent(s);
      expect(s.get("situations", sit.id)?.text).toBe("متن قدیمی");
    });
    it("writes nothing when the app has nothing newer", async () => {
      const { s, file } = await open();
      await data.startContent(s);
      const again = (await open(file)).s;
      await data.startContent(again);
      expect(again.version).toBe(0);
    });
    it("opens with the older copy when the update cannot be saved, and tries again next time", async () => {
      const { s, ctl, file } = await open();
      await data.startContent(s, older);
      ctl.failOn = "INSERT";
      await data.startContent(s);
      expect(s.get("situations", sit.id)?.text).toBe("متن قدیمی");
      const next = (await open(file)).s;
      await data.startContent(next);
      expect(next.get("situations", sit.id)?.text).toBe(sit.text);
    });
    it.each(["text", "deck", "picture"])("keeps a card the learner changed when it leaves the content: %s", async (what) => {
      const { s } = await open();
      await data.startContent(s);
      const c = s.all("cards")[0];
      const pic = { id: "p1", data: "data:image/jpeg;base64,AA" };
      const media = what === "picture" ? [{ id: "p1", side: "front" as const }] : [];
      await data.changeCard(s, c.id, what === "deck" ? { name: "خودم" } : { id: c.deckId },
        { front: what === "text" ? "متن من" : c.front, back: c.back, media }, media.length ? [pic] : []);
      const mine = s.get("cards", c.id)!;
      if (what === "deck") await data.removeDeck(s, c.deckId);
      await data.applyContent(s, { ...DEFAULT_CONTENT, deck: [] }, "server");
      expect(s.all("cards")).toEqual([mine]);
      expect(s.all("decks").map((d) => d.id)).toEqual([mine.deckId]);
      expect(s.all("media").map((m) => m.id)).toEqual(media.map((m) => m.id));
    });

    const backup = (s: Store) => parseBackup(JSON.stringify(data.exportAll(s)));
    /** The owner changed one situation of the app and wrote one more. */
    const owners = { ...DEFAULT_CONTENT, situation: [{ ...sit, text: "متن صاحب سرور" }, { ...second, id: "sit-owner" }] };
    it("a backup from a device with a server loses nothing on a phone without one", async () => {
      const a = (await open()).s;
      await data.applyContent(a, owners, "server");
      const { s, file } = await open();
      await data.startContent(s, older);
      await data.restoreAll(s, backup(a));
      const again = (await open(file)).s;
      await data.startContent(again);
      expect(again.all("situations")).toEqual(a.all("situations"));
      expect(again.all("cards")).toEqual(a.all("cards"));
      // Asking for the hidden items adds what is missing and changes nothing else.
      await data.showHiddenAgain(again);
      for (const x of a.all("situations")) expect(again.get("situations", x.id)).toEqual(x);
    });
    it("a backup of the app's own older content gets the newer text at once, and later updates", async () => {
      const a = (await open()).s;
      await data.startContent(a, older);
      const { s } = await open();
      await data.startContent(s);
      await data.restoreAll(s, backup(a));
      expect(s.get("situations", sit.id)?.text).toBe(sit.text);
      expect(s.get("situations", "sit-gone")).toBeUndefined();
      expect(s.get("cache", "content")?.from).toBe("app");
    });
    it("a restore never changes the mark of a server's copy", async () => {
      const a = (await open()).s;
      await data.startContent(a);
      const { s } = await open();
      await data.applyContent(s, owners, "server");
      await data.restoreAll(s, backup(a));
      expect(s.get("cache", "content")).toMatchObject({ from: "server", value: { situation: [{ text: "متن صاحب سرور" }, {}] } });
      expect(backup(s).contentFrom).toBeUndefined();
    });
    it("after deleting everything, an update brings no ready-made items until asked", async () => {
      const { s } = await open();
      await data.startContent(s, older);
      await data.wipeAll(s);
      await data.startContent(s);
      expect([s.all("situations"), s.all("cards")]).toEqual([[], []]);
      await data.showHiddenAgain(s);
      expect(s.all("situations")).toHaveLength(DEFAULT_CONTENT.situation.length);
    });
    it("that update does not count as items the learner deleted, also in a backup", async () => {
      const { s } = await open();
      await data.startContent(s, older);
      await data.wipeAll(s);
      const deleted = s.get("meta", "hidden")?.value;
      expect(deleted).toEqual([...older.situation, ...older.deck].map((x) => x.id));
      await data.startContent(s);
      expect(s.get("meta", "hidden")?.value).toEqual(deleted);
      const next = (await open()).s;
      await data.startContent(next);
      await data.restoreAll(next, backup(s));
      expect([next.all("situations"), next.get("meta", "hidden")?.value]).toEqual([[], deleted]);
    });
    it("a second wipe does not count held back items as deleted, and keeps what was hidden", async () => {
      const { s } = await open();
      await data.startContent(s, older);
      const card = s.all("cards")[0]?.id ?? "card-gone";
      await s.mutate((tx) => tx.put("meta", { key: "hidden", value: [card] }));
      await data.wipeAll(s);
      const deleted = s.get("meta", "hidden")?.value as string[];
      expect(deleted).toEqual([card, ...[...older.situation, ...older.deck].map((x) => x.id)]);
      await data.startContent(s);
      await data.wipeAll(s);
      expect(s.get("meta", "hidden")?.value).toEqual(deleted);
    });
    it("a wipe before the first content hides nothing: the app's items stay away, a server can bring its own", async () => {
      const { s } = await open();
      await data.wipeAll(s);
      await data.startContent(s);
      expect([s.all("situations"), s.get("meta", "hidden")?.value]).toEqual([[], []]);
      await data.applyContent(s, DEFAULT_CONTENT, "server");
      expect(s.all("situations")).toHaveLength(DEFAULT_CONTENT.situation.length);
    });
    it("a first start that cannot be saved is an error", async () => {
      const { s, ctl } = await open();
      ctl.failOn = "INSERT";
      await expect(data.startContent(s)).rejects.toThrow("disk full");
    });
  });

  it("restores a large backup and an old version 1 file", async () => {
    const { s } = await open();
    const f = newFsrsState();
    const cards = Array.from({ length: 2500 }, (_, i) => ({
      id: `c${i}`, deckId: "d", front: `${i}`, back: "b", source: "manual", createdAt: f.due, due: f.due, fsrs: f,
    }));
    const file = { format: "lingos-backup", version: 1, exportedAt: f.due, data: { cards, decks: [{ id: "d", name: "x", createdAt: f.due }] } };
    await data.restoreAll(s, parseBackup(JSON.stringify(file)));
    expect(s.all("cards")).toHaveLength(2500);
    expect(parseBackup(JSON.stringify(data.exportAll(s))).data.cards).toEqual(cards);
  });

  it("keeps a short note and finishes it later as the same situation", async () => {
    const { s } = await open();
    const id = await data.keepDraft(s, { text: " زمان کم بود ", context: "جلسه", goal: "" });
    expect(practiceRows({ situations: s.all("situations"), exercises: [], attempts: [] })[0].state).toBe("draft");
    await data.capture(s, { text: "زمان کم بود", context: "جلسه", goal: "g", question: "Q?", sample: "", transfer: "" }, id);
    expect(s.all("situations")).toHaveLength(1);
    expect(s.all("exercises")[0].situationId).toBe(id);
  });

  it("remembers known words and the daily number", async () => {
    const { s, file } = await open();
    await data.setKnown(s, "w1", true);
    await data.setKnown(s, "w2", true);
    await data.setKnown(s, "w1", false);
    await data.setPerDay(s, 5);
    const again = (await open(file)).s;
    expect([data.getKnown(again), data.getPerDay(again)]).toEqual([["w2"], 5]);
  });

  it("saves a chat turn as a whole", async () => {
    const { s } = await open();
    const partner = { id: "p", name: "Maya", opener: "Hi!" };
    await data.saveTurn(s, { chatId: "c", partner, message: "hello", reply: "How are you?" });
    await data.saveTurn(s, { chatId: "c", partner, message: "fine", reply: "Good." });
    expect(s.all("messages").map((m) => m.text)).toEqual(["Hi!", "hello", "How are you?", "fine", "Good."]);
    await data.removeChat(s, "c");
    expect(s.all("messages")).toHaveLength(0);
  });
});
