import { allWords, CONTENT_KINDS, DEFAULT_CONTENT, emptyBundle, parseBundle, planSync, type ContentBundle } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";

const hiddenIds = async () => ((await db.meta.get("hidden"))?.value as string[] | undefined) ?? [];

/** Remember what the learner deleted, so the next sync does not bring it back. */
export async function hide(...ids: string[]) {
  await db.meta.put({ key: "hidden", value: [...new Set([...(await hiddenIds()), ...ids])] });
}

/** `server`: published by the owner. `app`: the content that comes inside this version of the app. */
export type ContentFrom = "server" | "app";

/** Everything happens in one transaction, so a review saved at the same moment is not lost. */
export async function applyContent(content: ContentBundle, from: ContentFrom) {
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
      await db.cache.put({ key: "content", value: content, from });
    },
  );
}

async function download(): Promise<ContentBundle | null> {
  try {
    const res = await fetch("/api/content", { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const raw = await res.json();
    // Some hosts answer any address with a page or a message. An empty bundle would remove ready-made content.
    return CONTENT_KINDS.some((k) => Array.isArray(raw?.[k])) ? parseBundle(raw) : null;
  } catch {
    return null;
  }
}

/**
 * What to use without a server. The app's own content is always the newest one: a copy of an older version's
 * content would otherwise stay for good on a device that never reaches a server. The owner's content is never replaced by it.
 */
async function offlineContent(): Promise<{ value: ContentBundle; from: ContentFrom }> {
  const kept = await db.cache.get("content");
  return kept && kept.from !== "app" ? { value: kept.value, from: "server" } : { value: DEFAULT_CONTENT, from: "app" };
}

/** First visit waits for content. Later visits open at once and refresh behind the page. */
export async function startContent() {
  const refresh = async () => {
    const fresh = await download();
    if (fresh) await applyContent(fresh, "server");
    return !!fresh;
  };
  const kept = await db.cache.get("content");
  if (kept) {
    // This version of the app may bring newer content of its own. If saving it fails, the older copy still works.
    if (kept.from === "app" && JSON.stringify(kept.value) !== JSON.stringify(DEFAULT_CONTENT))
      await applyContent(DEFAULT_CONTENT, "app").catch(() => {});
    refresh().catch(() => {});
    return;
  }
  if (!(await refresh())) await applyContent(DEFAULT_CONTENT, "app");
}

export async function showHiddenAgain() {
  await db.meta.delete("hidden");
  const fresh = await download();
  const { value, from } = fresh ? { value: fresh, from: "server" as const } : await offlineContent();
  await applyContent(value, from);
}

const EMPTY = emptyBundle();
export function useContent(): ContentBundle {
  return useLiveQuery(async () => {
    const c = (await db.cache.get("content"))?.value ?? EMPTY;
    return { ...c, word: allWords(c.word, (await db.meta.get("myWords"))?.value) };
  }, [], EMPTY);
}
