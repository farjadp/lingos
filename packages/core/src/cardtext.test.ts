import { describe, expect, it } from "vitest";
import {
  cardTags, DEFAULT_CONTENT, draftCards, makeDump, parseBackup, parseTags, planSync, plainText, richLines, richRuns, runsToText, spoken, unusedMedia, type Card,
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
  it("has colours, superscript and subscript", () => {
    const t = "%r%red **and bold**%r% x%^%2%^% H%_%2%_%O %G%y%G%";
    expect(runsToText(richRuns(t))).toBe(t);
    expect(plainText(t)).toBe("red and bold x2 H2O y");
    for (const old of ["50% off, 20% more", "%r", "%r%", "100%_%", "a %b% c"]) expect(plainText(old)).toBe(old);
  });
  it("reads lists, and leaves other lines alone", () => {
    expect(richLines("سلام\n• یک\n• **دو**\n۳. سه\n1.5 GB").map((l) => [l.item, l.runs.map((r) => r.text).join("")])).toEqual([
      [undefined, "سلام"], ["•", "یک"], ["•", "دو"], [3, "سه"], [undefined, "1.5 GB"],
    ]);
    expect(spoken("• push it […]\n2. now")).toBe("push it , \nnow");
  });
});

describe("one form, several cards", () => {
  it("keeps a sound away from the question of a blank", () => {
    const media = [{ id: "p", side: "front" as const }, { id: "s", side: "front" as const, kind: "audio" as const }];
    expect(draftCards({ kind: "cloze", front: "{{a}} b", back: "", media })[0].media).toEqual([media[0], { ...media[1], side: "back" }]);
  });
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
    expect(parseBackup(JSON.stringify({ ...d, version: 3 })).data).toEqual(d.data);
    expect(parseBackup(JSON.stringify({ ...d, version: 2, data: { cards: [] } })).version).toBe(2);
  });
});
