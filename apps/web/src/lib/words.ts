import { meanings, myWords, wordCard, type MyWordInput, type Word } from "@lingos/core";
import { dropUnusedPictures } from "./cards";
import { db } from "./db";

/** Words the learner adds stay in this browser, in one row, and go into the backup file with everything else. */
const read = async () => myWords((await db.meta.get("myWords"))?.value);
const write = (value: Word[]) => db.meta.put({ key: "myWords", value });

export const addMyWords = (words: Word[]) => db.transaction("rw", db.meta, async () => write([...(await read()), ...words]));

/** The card made from the word changes with it. Its review history stays. */
export const changeMyWord = (id: string, f: MyWordInput) =>
  db.transaction("rw", db.meta, db.cards, async () => {
    const list = await read();
    const old = list.find((w) => w.id === id);
    if (!old) return;
    const w = { ...old, headword: f.headword.trim(), fa: meanings(f.fa), example: f.example?.trim() ?? "" };
    await write(list.map((x) => (x.id === id ? w : x)));
    const card = wordCard(w);
    await db.cards.filter((c) => c.sourceId === id).modify({ front: card.front, back: card.back, example: card.example || undefined });
  });

export async function removeMyWord(id: string) {
  await db.transaction("rw", db.meta, db.cards, db.reviews, async () => {
    await write((await read()).filter((w) => w.id !== id));
    const cards = (await db.cards.filter((c) => c.sourceId === id).primaryKeys()) as string[];
    await db.reviews.where("cardId").anyOf(cards).delete();
    await db.cards.bulkDelete(cards);
  });
  await dropUnusedPictures();
}
