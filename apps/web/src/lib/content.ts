import { allWords, DEFAULT_CONTENT, emptyBundle, parseBundle, planSync, type ContentBundle } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";

const hiddenIds = async () => ((await db.meta.get("hidden"))?.value as string[] | undefined) ?? [];

/** Remember what the learner deleted, so the next sync does not bring it back. */
export async function hide(...ids: string[]) {
  await db.meta.put({ key: "hidden", value: [...new Set([...(await hiddenIds()), ...ids])] });
}

/** Everything happens in one transaction, so a review saved at the same moment is not lost. */
export async function applyContent(content: ContentBundle) {
  await db.transaction(
    "rw",
    [db.situations, db.exercises, db.decks, db.cards, db.meta, db.cache, db.attempts],
    async () => {
      const plan = planSync(content, {
        situations: await db.situations.toArray(),
        exercises: await db.exercises.toArray(),
        decks: await db.decks.toArray(),
        cards: await db.cards.toArray(),
        hidden: await hiddenIds(),
        answered: (await db.attempts.orderBy("situationId").uniqueKeys()) as string[],
      });
      await db.situations.bulkPut(plan.situations);
      await db.exercises.bulkPut(plan.exercises);
      await db.decks.bulkPut(plan.decks);
      await db.cards.bulkPut(plan.cards);
      await db.situations.bulkDelete(plan.removeSituations);
      await db.exercises.bulkDelete(plan.removeExercises);
      await db.cards.bulkDelete(plan.removeCards);
      await db.decks.bulkDelete(plan.removeDecks);
      await db.cache.put({ key: "content", value: content });
    },
  );
}

async function download(): Promise<ContentBundle | null> {
  try {
    const res = await fetch("/api/content", { signal: AbortSignal.timeout(5000) });
    return res.ok ? parseBundle(await res.json()) : null;
  } catch {
    return null;
  }
}

/** First visit waits for content. Later visits open at once and refresh behind the page. */
export async function startContent() {
  const refresh = async () => {
    const fresh = await download();
    if (fresh) await applyContent(fresh);
    return !!fresh;
  };
  if (await db.cache.get("content")) {
    refresh().catch(() => {});
    return;
  }
  if (!(await refresh())) await applyContent(DEFAULT_CONTENT);
}

export async function showHiddenAgain() {
  await db.meta.delete("hidden");
  await applyContent((await download()) ?? (await db.cache.get("content"))?.value ?? DEFAULT_CONTENT);
}

const EMPTY = emptyBundle();
export function useContent(): ContentBundle {
  return useLiveQuery(async () => {
    const c = (await db.cache.get("content"))?.value ?? EMPTY;
    return { ...c, word: allWords(c.word, (await db.meta.get("myWords"))?.value) };
  }, [], EMPTY);
}
