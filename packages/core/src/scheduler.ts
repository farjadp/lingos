import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  type Card as FCard,
  type Grade,
} from "ts-fsrs";
import type { Card, FsrsState, ReviewEvent } from "./types";

export type { Grade };

/** Stored with every review event so old history stays readable if settings change. */
export const SCHEDULER_VERSION = "ts-fsrs@5/fsrs6-default/retention-0.9";

const engine = fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: true }));

const toState = (c: FCard): FsrsState => ({
  due: c.due.toISOString(),
  stability: c.stability,
  difficulty: c.difficulty,
  elapsed_days: c.elapsed_days,
  scheduled_days: c.scheduled_days,
  learning_steps: c.learning_steps,
  reps: c.reps,
  lapses: c.lapses,
  state: c.state,
  last_review: c.last_review?.toISOString(),
});

const fromState = (s: FsrsState): FCard => ({
  ...s,
  due: new Date(s.due),
  last_review: s.last_review ? new Date(s.last_review) : undefined,
});

/**
 * The card as the scheduler should see it at `now`. If the clock was corrected back, the last review can lie
 * in the future, and the scheduler throws. No time has passed then. Every other card stays as it is.
 */
const at = (s: FsrsState, now: Date): FCard => {
  const c = fromState(s);
  return c.last_review && c.last_review > now ? { ...c, last_review: now } : c;
};

export function newFsrsState(now = new Date()): FsrsState {
  return toState(createEmptyCard(now));
}

export const GRADES: { rating: Grade; label: string; fa: string }[] = [
  { rating: Rating.Again, label: "Again", fa: "یادم نبود" },
  { rating: Rating.Hard, label: "Hard", fa: "سخت بود" },
  { rating: Rating.Good, label: "Good", fa: "خوب بود" },
  { rating: Rating.Easy, label: "Easy", fa: "آسان بود" },
];

/** Next due date for each of the four choices, without saving anything. */
export function previewIntervals(card: Card, now = new Date()) {
  const p = engine.repeat(at(card.fsrs, now), now);
  return GRADES.map((g) => ({ ...g, due: p[g.rating].card.due }));
}

/** Work out one review. The caller must save `card` and `event` in one transaction. */
export function reviewCard(
  card: Card,
  rating: Grade,
  eventId: string,
  now = new Date(),
): { card: Card; event: ReviewEvent } {
  const after = toState(engine.next(at(card.fsrs, now), now, rating).card);
  return {
    card: { ...card, fsrs: after, due: after.due },
    event: {
      id: eventId,
      cardId: card.id,
      rating: rating as 1 | 2 | 3 | 4,
      reviewedAt: now.toISOString(),
      before: card.fsrs,
      after,
      schedulerVersion: SCHEDULER_VERSION,
    },
  };
}
