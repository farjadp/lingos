import { reviewCard } from "../scheduler";
import type { Card, FsrsState, ReviewEvent } from "../types";
import { canonical } from "./record";

/**
 * The schedule of a card from all its reviews, on any number of devices.
 *
 * A review knows the state it started from. As long as each one continues the last, the saved
 * result is used as it is. Where two devices went on from the same state, the rest is worked out
 * again in time order. A wrong clock cannot put a review before the one it was based on.
 */
export function scheduleOf(events: ReviewEvent[]): FsrsState | null {
  const order = (a: ReviewEvent, b: ReviewEvent) =>
    time(a) - time(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const left = events.filter((e) => e.before && e.after).sort(order);
  if (!left.length) return null;
  const from = new Map(left.map((e) => [e, canonical(e.before)]));
  const results = new Map<string, ReviewEvent>();
  for (const e of left) if (!results.has(canonical(e.after))) results.set(canonical(e.after), e);

  let state = left.reduce((m, e) => (e.before.reps < m.before.reps ? e : m)).before;
  const done = new Set<ReviewEvent>();
  const ready = (e: ReviewEvent) => {
    const parent = results.get(from.get(e)!);
    return parent && parent !== e ? done.has(parent) : e.before.reps <= state.reps;
  };
  while (left.length) {
    const i = Math.max(0, left.findIndex(ready));
    const [e] = left.splice(i, 1);
    state = from.get(e) === canonical(state) ? e.after : next(state, e);
    done.add(e);
  }
  return state;
}

const time = (e: ReviewEvent) => new Date(e.reviewedAt).getTime() || 0;

function next(state: FsrsState, e: ReviewEvent): FsrsState {
  // The scheduler counts a review dated before the last one as one made just now. A date that is damaged becomes the last one.
  const last = state.last_review ? new Date(state.last_review).getTime() || 0 : 0;
  try {
    return reviewCard({ fsrs: state } as Card, e.rating, e.id, new Date(time(e) || last)).card.fsrs;
  } catch {
    // A damaged state in an edited backup. The saved result is better than nothing.
    return e.after;
  }
}
