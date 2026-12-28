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
    await data.applyContent(s, DEFAULT_CONTENT);
    await data.saveToDeck(s, "واژه‌ها", { front: "مهلت", back: "deadline", source: "word" });
    await data.saveFirstAnswer(s, attempt(s));
    const again = (await open(file)).s;
    expect(data.exportAll(again).data).toEqual(data.exportAll(s).data);
    expect(again.all("attempts")).toHaveLength(1);
    expect(again.get("cache", "content")?.value.partner).toHaveLength(12);
  });

  it("records one review for two quick taps", async () => {
    const { s } = await open();
    await data.applyContent(s, DEFAULT_CONTENT);
    const c = s.all("cards")[0];
    const r = await Promise.all([data.recordReview(s, c.id, 3, c.due), data.recordReview(s, c.id, 3, c.due)]);
    expect(r).toEqual([true, false]);
    expect(s.all("reviews")).toHaveLength(1);
  });

  it("changes nothing when the phone cannot save", async () => {
    const { s, ctl, file } = await open();
    await data.applyContent(s, DEFAULT_CONTENT);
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
    await data.applyContent(s, DEFAULT_CONTENT);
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
    await data.applyContent(s, DEFAULT_CONTENT);
    const [sit] = s.all("situations");
    await data.removeSituation(s, sit.id);
    await data.removeDeck(s, s.all("decks")[0].id);
    await data.applyContent(s, DEFAULT_CONTENT);
    expect(s.get("situations", sit.id)).toBeUndefined();
    expect(s.all("cards")).toHaveLength(0);
    await data.showHiddenAgain(s);
    expect(s.get("situations", sit.id)).toBeDefined();
    await data.wipeAll(s);
    await data.applyContent(s, DEFAULT_CONTENT);
    expect(s.all("situations")).toHaveLength(0);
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
