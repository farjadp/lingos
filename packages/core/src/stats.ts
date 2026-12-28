import { dayKey } from "./format";
import type { Attempt, Card, ErrorOccurrence, ErrorPattern, ReviewEvent } from "./types";

/** Numbers for the progress charts. Web and mobile draw the same ones. */

export interface DayCount { date: string; n: number }
/** A card remembered for three weeks or more. The same line as "بلدم" in the word list. */
const STRONG_DAYS = 21;
const DAY_NAMES = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
export const dayName = (iso: string) => DAY_NAMES[new Date(iso).getDay()];

function days(from: Date, count: number, times: string[], at: (d: Date) => Date = (d) => d): DayCount[] {
  const out = Array.from({ length: count }, (_, i) => {
    // Noon, so a clock change never moves a bar to another day.
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12);
    return { date: d.toISOString(), n: 0 };
  });
  const index = new Map(out.map((d, i) => [dayKey(new Date(d.date)), i]));
  for (const t of times) {
    const i = index.get(dayKey(at(new Date(t))));
    if (i !== undefined) out[i].n++;
  }
  return out;
}

export function stats(
  d: { cards: Card[]; reviews: Pick<ReviewEvent, "reviewedAt">[]; attempts: Attempt[]; errors: ErrorPattern[]; occurrences: ErrorOccurrence[] },
  now = new Date(),
) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13);
  const times = [...d.reviews.map((r) => r.reviewedAt), ...d.attempts.map((a) => a.createdAt)];
  const seen = d.cards.filter((c) => c.fsrs.state !== 0);
  const strong = seen.filter((c) => c.fsrs.state === 2 && c.fsrs.stability >= STRONG_DAYS).length;
  const count = new Map<string, number>();
  for (const o of d.occurrences) count.set(o.errorId, (count.get(o.errorId) ?? 0) + 1);
  return {
    /** Reviews and answers in the last 14 days, today last. */
    past: days(start, 14, times),
    /** Cards that come back in the next 7 days. Late cards count for today. New cards are not in it. */
    ahead: days(now, 7, seen.map((c) => c.due), (due) => (due < now ? now : due)),
    cards: { fresh: d.cards.length - seen.length, learning: seen.length - strong, strong },
    errors: d.errors.map((e) => ({ id: e.id, title: e.title, n: count.get(e.id) ?? 0 }))
      .filter((e) => e.n > 1).sort((a, b) => b.n - a.n).slice(0, 5),
  };
}
