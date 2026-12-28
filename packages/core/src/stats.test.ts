import { expect, it } from "vitest";
import { newFsrsState, stats, type Card } from "./index";

it("counts days, late cards and card strength for the charts", () => {
  const now = new Date(2026, 5, 20, 9);
  const day = (n: number, h = 23) => new Date(2026, 5, 20 + n, h).toISOString();
  const card = (due: string, state: number, stability = 1): Card => ({
    id: due + state + stability, deckId: "d", front: "a", back: "b", source: "manual", createdAt: due, due,
    fsrs: { ...newFsrsState(now), due, state, stability } as Card["fsrs"],
  });
  const s = stats({
    cards: [card(day(-9), 2, 5), card(day(0), 2, 40), card(day(6), 1), card(day(7), 2, 60), card(day(0), 0)],
    reviews: [day(0, 1), day(-13, 1), day(-14)].map((reviewedAt) => ({ reviewedAt })),
    attempts: [], errors: [{ id: "a", title: "A", reason: "", createdAt: "" }, { id: "b", title: "B", reason: "", createdAt: "" }],
    occurrences: ["a", "a", "b"].map((errorId, i) => ({ id: `${i}`, errorId, original: "", corrected: "", createdAt: "" })),
  }, now);
  expect(s.past.map((d) => d.n)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  expect(s.ahead.map((d) => d.n)).toEqual([2, 0, 0, 0, 0, 0, 1]);
  expect(s.cards).toEqual({ fresh: 1, learning: 2, strong: 2 });
  expect(s.errors).toEqual([{ id: "a", title: "A", n: 2 }]);
});
