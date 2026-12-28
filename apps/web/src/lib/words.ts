import { myWords, type Card, type Media, type Word } from "@lingos/core";
import { addCard, dropUnusedPictures } from "./cards";
import { db } from "./db";

/** Words the learner adds stay in this browser, in one row, and go into the backup file with everything else. */
const read = async () => myWords((await db.meta.get("myWords"))?.value);
const write = (value: Word[]) => db.meta.put({ key: "myWords", value });

export const addMyWords = (words: Word[]) => db.transaction("rw", db.meta, async () => write([...(await read()), ...words]));

export const getMyWord = async (id: string) => (await read()).find((w) => w.id === id);

/** A word and its card are saved together, new or changed. The review history stays. False: the deck has this card already. */
export async function saveMyWord(w: Word, deckId: string, card: Pick<Card, "front" | "back" | "example" | "fa" | "media" | "tags">, pictures: Media[]) {
  const saved = await db.transaction("rw", db.meta, db.cards, db.media, async () => {
    const old = await db.cards.filter((c) => c.sourceId === w.id).toArray();
    if (old.length) await db.cards.bulkPut(old.map((c) => ({ ...c, ...card, front: card.front.trim(), back: card.back.trim(), deckId })));
    else if ((await addCard({ ...card, deckId, source: "word", sourceId: w.id })) === "duplicate") return false;
    const list = await read();
    await write(list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? w : x)) : [...list, w]);
    await db.media.bulkPut(pictures);
    return true;
  });
  await dropUnusedPictures();
  return saved;
}

export async function removeMyWord(id: string) {
  await db.transaction("rw", db.meta, db.cards, db.reviews, async () => {
    await write((await read()).filter((w) => w.id !== id));
    const cards = (await db.cards.filter((c) => c.sourceId === id).primaryKeys()) as string[];
    await db.reviews.where("cardId").anyOf(cards).delete();
    await db.cards.bulkDelete(cards);
  });
  await dropUnusedPictures();
}
