import { allWords, dayKey, perDayOf, todayPlan, weekPlan } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";

export const getPerDay = async () => perDayOf((await db.meta.get("newPerDay"))?.value);
export const setPerDay = (n: number) => db.meta.put({ key: "newPerDay", value: perDayOf(n) });

/** Where the learner needs English most. Its exercises come first. */
export const setFocus = (context: string) => db.meta.put({ key: "focus", value: context });

/** Words the learner knew already. They get no card. */
export async function getKnown(): Promise<string[]> {
  const v = (await db.meta.get("knownWords"))?.value;
  return Array.isArray(v) ? v : [];
}
export const setKnown = (id: string, known: boolean) =>
  db.transaction("rw", db.meta, async () => {
    const rest = (await getKnown()).filter((x) => x !== id);
    await db.meta.put({ key: "knownWords", value: known ? [...rest, id] : rest });
  });

export const metNewWords = () => db.meta.put({ key: "wordsDay", value: dayKey(new Date()) });

/** Enough history to know what happened today in any time zone. */
export const recentReviews = () => db.reviews.where("reviewedAt").above(new Date(Date.now() - 48 * 3600000).toISOString()).toArray();

export function useToday() {
  return useLiveQuery(async () => {
    const [cards, reviews, situations, exercises, attempts, content, known, perDay, met, focusRow, everReviewed, mine] = await Promise.all([
      db.cards.toArray(), recentReviews(), db.situations.toArray(), db.exercises.toArray(), db.attempts.toArray(),
      db.cache.get("content"), getKnown(), getPerDay(),
      db.meta.get("wordsDay"), db.meta.get("focus"), db.reviews.count(), db.meta.get("myWords"),
    ]);
    const focus = typeof focusRow?.value === "string" ? focusRow.value : "";
    const data = { cards, reviews, situations, exercises, attempts, known, wordsDay: met?.value, words: allWords(content?.value.word ?? [], mine?.value) };
    const plan = todayPlan(data, { perDay, focus });
    const href = { review: "/review", words: "/words/new", practice: plan.exercise ? `/practice/run?id=${plan.exercise.id}` : "/practice" };
    return {
      ...plan, href, perDay, focus, week: weekPlan(data, { perDay, focus }),
      contexts: [...new Set(situations.map((s) => s.context))],
      /** Nothing done yet: the first screen explains the plan. */
      first: everReviewed + attempts.length === 0 && !met,
    };
  }, []);
}
