import { afterEach, describe, expect, it } from "vitest";
import { answer, ask, onQuestion, openQuestion } from "./ask";

const Q = { title: "حذف شود؟", yes: "حذف کن" };
let leave = () => {};
const show = () => { leave = onQuestion(() => {}); };
afterEach(() => leave());

describe("one question", () => {
  it("is a no when nothing can show it", async () => {
    expect(await ask(Q)).toBe(false);
    expect(openQuestion()).toBeNull();
  });
  it("waits, and does nothing without an answer", async () => {
    show();
    let result: boolean | undefined;
    void ask(Q).then((r) => { result = r; });
    await new Promise((r) => setTimeout(r, 20));
    expect(result).toBeUndefined();
    expect(openQuestion()?.title).toBe(Q.title);
  });
  it("gives yes only for a yes", async () => {
    show();
    for (const yes of [true, false]) {
      const r = ask(Q);
      answer(openQuestion()!, yes);
      expect(await r).toBe(yes);
    }
    const r = ask(Q);
    answer(openQuestion()!, "yes" as never);
    expect(await r).toBe(false);
  });
  it("is a no when asked a second time while it is open", async () => {
    show();
    const first = ask(Q);
    expect(await ask(Q)).toBe(false);
    answer(openQuestion()!, true);
    expect(await first).toBe(true);
  });
  it("does not let a late press answer the next question", async () => {
    show();
    const first = ask(Q);
    const old = openQuestion()!;
    answer(old, false);
    const second = ask(Q);
    answer(old, true);
    expect(openQuestion()).not.toBeNull();
    answer(openQuestion()!, false);
    expect([await first, await second]).toEqual([false, false]);
  });
  it("is a no when the page that shows it goes away", async () => {
    show();
    const r = ask(Q);
    leave();
    expect(await r).toBe(false);
  });
});
