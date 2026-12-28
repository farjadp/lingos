import { describe, expect, it } from "vitest";
import {
  cardTags, DEFAULT_CONTENT, draftCards, makeDump, markedRuns, parseBackup, parseTags, planSync, plainText, richRuns, runsToText, unusedMedia, wordAt, wrapText, type Card,
} from "./index";

describe("card text", () => {
  it("reads and writes marks, also when they cross", () => {
    for (const t of ["Could we **push it back** a week?", "**a ==b** c==", "~~x~~ و __مهلت__", "plain", "a\nb"]) expect(runsToText(richRuns(t))).toBe(t);
    expect(plainText("**a ==b** c==")).toBe("a b c");
  });
  it("leaves ordinary text alone", () => {
    for (const t of ["We ____ it.", "2 ** 3 ** 4", "a == b", "**open", "****", "I ____ and ____ it"]) expect(plainText(t)).toBe(t);
  });
  it("keeps spaces outside the marks", () => {
    const t = runsToText([{ text: "push ", marks: ["b"] }, { text: "it", marks: [] }]);
    expect(t).toBe("**push** it");
  });
  it("keeps every letter for a field that is being typed in", () => {
    for (const t of ["a **b ==c** d==", "**open", "2 ** 3", "a\nb"]) expect(markedRuns(t).map((r) => r.text).join("")).toBe(t);
  });
  it("finds the word under the cursor", () => {
    const at = (t: string, i: number) => t.slice(...wordAt(t, i));
    expect([at("push it back", 6), at("push it back", 12), at("راه‌حل موقت", 2), at("**push**", 4), at("a  b", 2), at("a **b**", 7)]).toEqual(["it", "back", "راه‌حل", "push", "", "b"]);
  });
  it("wraps a selection and takes the mark away again", () => {
    const on = wrapText("push it back now", 0, 13, ["**", "**"]);
    expect(on).toEqual({ text: "**push it back** now", start: 2, end: 14 });
    expect(wrapText(on.text, on.start, on.end, ["**", "**"]).text).toBe("push it back now");
    expect(wrapText("abc", 1, 1, ["**", "**"]).text).toBe("abc");
  });
});

describe("one form, several cards", () => {
  it("makes a card for each blank", () => {
    const c = draftCards({ kind: "cloze", front: "Could we {{push it back}} {{ a week }}?", back: "" });
    expect(c.map((x) => [x.front, x.back])).toEqual([
      ["Could we […] a week?", "Could we ==push it back== a week?"], ["Could we push it back […]?", "Could we push it back ==a week==?"],
    ]);
    expect(draftCards({ kind: "cloze", front: "no blank", back: "" })).toEqual([]);
  });
  it("turns the card and its picture around", () => {
    const [a, b] = draftCards({ kind: "both", front: "", back: "whiteboard", media: [{ id: "m", side: "front" }] });
    expect([a.media![0].side, b.front, b.media![0].side]).toEqual(["front", "whiteboard", "back"]);
    expect(draftCards({ kind: "basic", front: "سلام", back: " " })).toEqual([]);
  });
  it("cleans tags and finds pictures nobody uses", () => {
    expect(parseTags("کار، #جلسه, کار,, ")).toEqual(["کار", "جلسه"]);
    expect(cardTags([{ tags: ["a"] }, { tags: ["b", "a"] }, {}])).toEqual(["a", "b"]);
    expect(unusedMedia(["1", "2"], [{ media: [{ id: "2", side: "back" }] }, {}])).toEqual(["1"]);
  });
  it("keeps the learner's text of a ready-made card after a sync", () => {
    const local = { situations: [], exercises: [], decks: [], cards: [] as Card[], hidden: [], answered: [] };
    const first = planSync(DEFAULT_CONTENT, local).cards;
    const cards = first.map((c, i) => (i ? c : { ...c, front: "متن من", tags: ["کار"], edited: true }));
    expect(planSync(DEFAULT_CONTENT, { ...local, cards }).cards[0]).toMatchObject({ front: "متن من", tags: ["کار"] });
  });
  it("puts pictures in the backup and still reads older files", () => {
    const d = makeDump({ media: [{ id: "m", data: "data:image/jpeg;base64,AA==" }] });
    expect(parseBackup(JSON.stringify(d)).data.media).toHaveLength(1);
    expect(parseBackup(JSON.stringify({ ...d, version: 2, data: { cards: [] } })).version).toBe(2);
  });
});
