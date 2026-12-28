import { newFsrsState, nowIso, reviewCard, uid, unusedMedia, type Card, type Grade, type Media } from "@lingos/core";
import { hide } from "./content";
import { db } from "./db";

/**
 * Save one review. The rating event and the new due date are written in one
 * transaction. The card is re-read inside the transaction, so a double click
 * that arrives after the first write is ignored.
 */
export async function recordReview(cardId: string, rating: Grade, expectedDue: string): Promise<boolean> {
  return db.transaction("rw", db.cards, db.reviews, async () => {
    const card = await db.cards.get(cardId);
    if (!card || card.due !== expectedDue) return false;
    const r = reviewCard(card, rating, uid());
    await db.cards.put(r.card);
    await db.reviews.add(r.event);
    return true;
  });
}

/** Add a card unless the same front and back already exist in that deck. */
export async function addCard(
  input: Pick<Card, "deckId" | "front" | "back"> &
    Partial<Pick<Card, "example" | "fa" | "source" | "sourceId" | "media" | "tags">>,
): Promise<"added" | "duplicate"> {
  const front = input.front.trim();
  const back = input.back.trim();
  return db.transaction("rw", db.cards, async () => {
    const same = await db.cards.where("[deckId+front+back]").equals([input.deckId, front, back]).count();
    if (same > 0) return "duplicate";
    const f = newFsrsState();
    await db.cards.add({
      id: uid(),
      deckId: input.deckId,
      front,
      back,
      example: input.example?.trim() || undefined,
      fa: input.fa?.trim() || undefined,
      media: input.media?.length ? input.media : undefined,
      tags: input.tags?.length ? input.tags : undefined,
      source: input.source ?? "manual",
      sourceId: input.sourceId,
      createdAt: nowIso(),
      due: f.due,
      fsrs: f,
    });
    return "added";
  });
}

export async function ensureDeck(name: string): Promise<string> {
  const clean = name.trim();
  return db.transaction("rw", db.decks, async () => {
    const found = await db.decks.where("name").equals(clean).first();
    if (found) return found.id;
    const id = uid();
    await db.decks.add({ id, name: clean, createdAt: nowIso() });
    return id;
  });
}

/** Add to a deck by name and return a short Persian result. */
export async function saveToDeck(
  deck: string,
  card: { front: string; back: string; example?: string; fa?: string; source: Card["source"]; sourceId?: string },
) {
  const r = await addCard({ ...card, deckId: await ensureDeck(deck) });
  return r === "added" ? `به دستهٔ «${deck}» اضافه شد.` : "این کارت قبلاً در مرور بود.";
}

type Text = Pick<Card, "front" | "back" | "media">;
type Extra = Pick<Card, "example" | "fa" | "tags">;

/** Save everything one form makes, with its pictures, or nothing at all. Returns the number of new cards. */
export const saveCards = (deckId: string, cards: Text[], extra: Extra, pictures: Media[]) =>
  db.transaction("rw", db.cards, db.media, async () => {
    let added = 0;
    for (const c of cards) if ((await addCard({ ...c, ...extra, deckId })) === "added") added++;
    if (added) await db.media.bulkPut(pictures);
    return added;
  });

/** New text on the same card. Its review history and next date stay. */
export async function changeCard(id: string, change: Text & Extra & Pick<Card, "deckId">, pictures: Media[]) {
  await db.transaction("rw", db.cards, db.media, async () => {
    await db.media.bulkPut(pictures);
    await db.cards.update(id, { ...change, front: change.front.trim(), back: change.back.trim(), edited: true });
  });
  await dropUnusedPictures();
}

export const dropUnusedPictures = () =>
  db.transaction("rw", db.cards, db.media, async () => {
    const ids = (await db.media.toCollection().primaryKeys()) as string[];
    if (ids.length) await db.media.bulkDelete(unusedMedia(ids, await db.cards.toArray()));
  });

export async function removeCard(id: string) {
  await db.transaction("rw", db.cards, db.reviews, db.meta, async () => {
    await hide(id);
    await db.reviews.where("cardId").equals(id).delete();
    await db.cards.delete(id);
  });
  await dropUnusedPictures();
}

export async function removeDeck(id: string) {
  await db.transaction("rw", db.decks, db.cards, db.reviews, db.meta, async () => {
    await hide(id);
    const ids = await db.cards.where("deckId").equals(id).primaryKeys();
    await db.reviews.where("cardId").anyOf(ids).delete();
    await db.cards.bulkDelete(ids);
    await db.decks.delete(id);
  });
  await dropUnusedPictures();
}
