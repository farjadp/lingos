import { describe, expect, it } from "vitest";
import { allWords, DEFAULT_CONTENT, isMine, myWord, myWords, newWords, readMyWords, wordOfCard, wordStates } from "./index";

describe("the learner's own words", () => {
  it("reads a list the way people write it", () => {
    const { words, errors } = readMyWords([
      "deadline: مهلت، موعد", "follow up - پیگیری کردن - I'll follow up tomorrow.", "1. workaround راه‌حل موقت", "بودجه = budget",
      "stand-up,جلسهٔ کوتاه روزانه,The stand-up is at 9.", "scope\tدامنهٔ کار", "", "nomeaning", "فقط فارسی", "Deadline مهلت",
    ].join("\n"), []);
    expect(words.map((w) => [w.headword, w.fa, w.example])).toEqual([
      ["deadline", ["مهلت", "موعد"], ""], ["follow up", ["پیگیری کردن"], "I'll follow up tomorrow."], ["workaround", ["راه‌حل موقت"], ""],
      ["budget", ["بودجه"], ""], ["stand-up", ["جلسهٔ کوتاه روزانه"], "The stand-up is at 9."], ["scope", ["دامنهٔ کار"], ""],
    ]);
    expect(errors.map((e) => e.line)).toEqual([8, 9, 10]);
  });
  it("leaves out words that are already there", () => {
    const has = DEFAULT_CONTENT.word[0];
    expect(readMyWords(`${has.headword.toUpperCase()}: معنی`, DEFAULT_CONTENT.word).words).toEqual([]);
  });
  it("comes before ready-made words, inside the same daily number", () => {
    const mine = Array.from({ length: 30 }, (_, i) => myWord({ headword: `w${i}`, fa: "معنی" }));
    const all = allWords(DEFAULT_CONTENT.word, JSON.parse(JSON.stringify(mine)));
    const today = newWords([...all].reverse(), wordStates(all, [], []), [], { perDay: 10 }).words;
    expect([today.length, today.every(isMine)]).toEqual([10, true]);
  });
  it("reads the word from its card, without the marks", () => {
    expect(wordOfCard({ front: "==مهلت==، موعد\nسررسید", back: "**dead**line", example: "x" }, "my-1")).toMatchObject({ id: "my-1", headword: "deadline", fa: ["مهلت", "موعد", "سررسید"], example: "x" });
    expect([wordOfCard({ front: "مهلت", back: "مهلت" }), wordOfCard({ front: " ", back: "deadline" })]).toEqual([null, null]);
  });
  it("ignores broken saved data", () => {
    expect(myWords("x")).toEqual([]);
    expect(myWords([null, { id: "my-1" }, { id: "w", headword: "a", fa: ["b"] }, { id: "my-2", headword: "a", fa: [] }])).toEqual([]);
  });
});
