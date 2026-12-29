import { allWords, CONTENT_KINDS, emptyBundle, offlineContent, parseBundle, planSync, type ContentBundle, type ContentFrom } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";

const hiddenIds = async () => ((await db.meta.get("hidden"))?.value as string[] | undefined) ?? [];

/** Remember what the learner deleted, so the next sync does not bring it back. */
export async function hide(...ids: string[]) {
  await db.meta.put({ key: "hidden", value: [...new Set([...(await hiddenIds()), ...ids])] });
}

/** Set by "delete everything". Until the learner asks, the app's own new items stay away too. A server can still bring new ones. */
export const NO_READY = "noReadyContent";

/** Everything happens in one transaction, so a review saved at the same moment is not lost. */
export async function applyContent(content: ContentBundle, from: ContentFrom, addOnly = false) {
  await db.transaction(
    "rw",
    [db.situations, db.exercises, db.decks, db.cards, db.meta, db.cache, db.attempts],
    async () => {
      if (from === "app" && (await db.meta.get(NO_READY))) {
        const have = new Set([...(await db.situations.toCollection().primaryKeys()), ...(await db.decks.toCollection().primaryKeys())]);
        await hide(...[...content.situation, ...content.deck].map((x) => x.id).filter((id) => !have.has(id)));
      }
      const plan = planSync(content, {
        situations: await db.situations.toArray(),
        exercises: await db.exercises.toArray(),
        decks: await db.decks.toArray(),
        cards: await db.cards.toArray(),
        hidden: await hiddenIds(),
        answered: (await db.attempts.orderBy("situationId").uniqueKeys()) as string[],
        addOnly,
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

/** First visit waits for content. Later visits open at once and refresh behind the page. */
export async function startContent() {
  const refresh = async () => {
    const fresh = await download();
    if (fresh) await applyContent(fresh, "server");
    return !!fresh;
  };
  const kept = await db.cache.get("content");
  const own = offlineContent(kept);
  if (kept) {
    // This version of the app may bring newer content of its own. If saving it fails, the older copy still works.
    if (own.isNew) await applyContent(own.value, own.from).catch(() => {});
    refresh().catch(() => {});
    return;
  }
  if (!(await refresh())) await applyContent(own.value, own.from);
}

export async function showHiddenAgain() {
  const fresh = await download();
  await db.transaction("rw", db.tables, async () => {
    await db.meta.bulkDelete(["hidden", NO_READY]);
    if (fresh) return applyContent(fresh, "server");
    const { value, from } = offlineContent(await db.cache.get("content"));
    // After a restore, the rows can be newer than the kept copy, or the owner's own. So only add.
    await applyContent(value, from, from === "server");
  });
}

const EMPTY = emptyBundle();
export function useContent(): ContentBundle {
  return useLiveQuery(async () => {
    const c = (await db.cache.get("content"))?.value ?? EMPTY;
    return { ...c, word: allWords(c.word, (await db.meta.get("myWords"))?.value) };
  }, [], EMPTY);
}
