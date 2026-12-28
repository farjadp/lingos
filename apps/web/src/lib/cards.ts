import { newFsrsState, nowIso, reviewCard, uid, type Card, type Grade } from "@lingos/core";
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
    Partial<Pick<Card, "example" | "fa" | "source" | "sourceId">>,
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
