import { plainText } from "../cardtext";
import { newFsrsState } from "../scheduler";
import type { Card } from "../types";
import { canBeSeen, isId, NewWord } from "./box";
import { BoxError, derive, toBase64url, type BoxCrypto } from "./crypto";

/** The text came from a web page. Without this it could format itself, hide words or turn into a list or a blank. */
export function withoutMarks(text: string): string {
  let now = text.replace(/\s+/g, " ").trim();
  // Taking one mark out can join the halves of another. It always gets shorter, so it ends.
  for (let before = ""; now !== before; ) {
    before = now;
    now = plainText(now).replace(/\{\{|\}\}/g, "").replace(/^(•|[\d۰-۹]{1,3}\.) /, "").trim();
  }
  return now;
}

/**
 * The card a word from an extension becomes, the same on every device.
 *
 * Only create it. When a card with this id exists or was deleted, do nothing: the learner may have changed it, and
 * whoever steals an extension must not be able to change cards. Delete the word on the server only after the package with
 * its card, or with the deletion of that card, is stored there. Before that, this device may be the only one that has it.
 * `now` is the clock of this device. The time in the word is only what the extension says.
 */
export async function cardOfWord(crypto: BoxCrypto, inviteHash: string, wordId: string, word: NewWord, deckId: string, now = new Date()): Promise<Card> {
  const read = NewWord.safeParse(word);
  if (!read.success || !/^[A-Za-z0-9_-]{43}$/.test(inviteHash) || !isId(wordId)) throw new BoxError("invalid");
  const { headword, fa, example = "" } = read.data;
  // An empty side would make a card that cannot be reviewed. What is left without marks may be nothing.
  const back = withoutMarks(headword), meaning = withoutMarks(fa), front = canBeSeen(meaning) ? meaning : back;
  if (!canBeSeen(back)) throw new BoxError("damaged");
  const fsrs = newFsrsState(now), extra = withoutMarks(example);
  return {
    id: toBase64url(await derive(crypto, "word/card", `${inviteHash}/${wordId}`)), deckId, front, back, ...(canBeSeen(extra) && { example: extra }),
    source: "word", createdAt: now.toISOString(), due: fsrs.due, fsrs,
  };
}
