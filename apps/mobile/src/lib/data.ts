import {
  dayKey, hiddenByWipe, makeDump, myWords, newFsrsState, nowIso, offlineContent, perDayOf, planSync, reviewCard, TABLES, uid, unusedMedia,
  type Attempt, type Card, type ContentBundle, type ContentFrom, type Dump, type Grade, type Media, type Word,
} from "@lingos/core";
import type { Store, Tx } from "./store";

/** Every change the learner can make. No screens and no phone APIs here, so it can be tested in Node. */

const hiddenIds = (tx: Pick<Tx, "get">) => (tx.get("meta", "hidden")?.value as string[] | undefined) ?? [];
/** Remember what the learner deleted, so the next sync does not bring it back. */
const hide = (tx: Tx, ...ids: string[]) =>
  tx.put("meta", { key: "hidden", value: [...new Set([...hiddenIds(tx), ...ids])] });

/** Set by "delete everything". Until the learner asks, the app's own new items stay away too. */
const NO_READY = "noReadyContent";

function putContent(tx: Tx, content: ContentBundle, from: ContentFrom, addOnly = false) {
  const plan = planSync(content, {
    situations: tx.all("situations"),
    exercises: tx.all("exercises"),
    decks: tx.all("decks"),
    cards: tx.all("cards"),
    hidden: hiddenIds(tx),
    answered: [...new Set(tx.all("attempts").map((a) => a.situationId))],
    addOnly,
    noNew: from === "app" && !!tx.get("meta", NO_READY),
  });
  tx.put("situations", ...plan.situations);
  tx.put("exercises", ...plan.exercises);
  tx.put("decks", ...plan.decks);
  tx.put("cards", ...plan.cards);
  tx.del("situations", ...plan.removeSituations);
  tx.del("exercises", ...plan.removeExercises);
  tx.del("cards", ...plan.removeCards);
  tx.del("decks", ...plan.removeDecks);
  tx.put("cache", { key: "content", value: content, from });
}
export const applyContent = (s: Store, content: ContentBundle, from: ContentFrom) => s.mutate((tx) => putContent(tx, content, from));

/** `own`: the content inside this version of the app. Runs at every start, before the first screen. */
export async function startContent(s: Store, own?: ContentBundle) {
  const kept = s.get("cache", "content");
  const { value, from, isNew } = offlineContent(kept, own);
  if (!isNew) return;
  const saved = applyContent(s, value, from);
  // An update that cannot be saved must not stop the app: the older copy still works, and the next start tries again.
  await (kept ? saved.catch(() => {}) : saved);
}

export const showHiddenAgain = (s: Store) =>
  s.mutate((tx) => {
    tx.del("meta", "hidden", NO_READY);
    const { value, from } = offlineContent(tx.get("cache", "content"));
    // After a restore, the rows can be newer than the kept copy, or the owner's own. So only add.
    putContent(tx, value, from, from === "server");
  });

/** After sync brought things back that were gone here: what the learner had not used comes from the content again. */
export const contentAgain = (s: Store) =>
  s.mutate((tx) => {
    tx.del("meta", NO_READY);
    const { value, from } = offlineContent(tx.get("cache", "content"));
    putContent(tx, value, from, from === "server");
  });

/** `due` is the date the learner saw. A second tap finds a new date and is ignored. */
export const recordReview = (s: Store, cardId: string, rating: Grade, due: string) =>
  s.mutate((tx) => {
    const card = tx.get("cards", cardId);
    if (!card || card.due !== due) return false;
    const r = reviewCard(card, rating, uid());
    tx.put("cards", r.card);
    tx.put("reviews", r.event);
    return true;
  });

type NewCard = Pick<Card, "front" | "back" | "source"> & Partial<Pick<Card, "example" | "fa" | "sourceId" | "media" | "tags">>;

function putCard(tx: Tx, deckId: string, c: NewCard): boolean {
  const front = c.front.trim();
  const back = c.back.trim();
  if (tx.all("cards").some((x) => x.deckId === deckId && x.front === front && x.back === back)) return false;
  const f = newFsrsState();
  tx.put("cards", {
    ...c, id: uid(), deckId, front, back, example: c.example?.trim() || undefined, fa: c.fa?.trim() || undefined,
    media: c.media?.length ? c.media : undefined, tags: c.tags?.length ? c.tags : undefined,
    createdAt: nowIso(), due: f.due, fsrs: f,
  });
  return true;
}
function deckNamed(tx: Tx, name: string): string {
  const clean = name.trim();
  const found = tx.all("decks").find((d) => d.name === clean);
  if (found) return found.id;
  const id = uid();
  tx.put("decks", { id, name: clean, createdAt: nowIso() });
  return id;
}

export const ensureDeck = (s: Store, name: string) => s.mutate((tx) => deckNamed(tx, name));
export const addCard = (s: Store, deckId: string, c: NewCard) => s.mutate((tx) => putCard(tx, deckId, c));
export const saveToDeck = async (s: Store, deck: string, ...cards: NewCard[]) => {
  const added = await s.mutate((tx) => {
    const id = deckNamed(tx, deck);
    return cards.filter((c) => putCard(tx, id, c)).length;
  });
  return added ? `به دستهٔ «${deck}» اضافه شد.` : "این کارت قبلاً در مرور بود.";
};

/** Pictures of deleted cards go too. */
export const dropUnusedPictures = (tx: Tx) => tx.del("media", ...unusedMedia(tx.all("media").map((m) => m.id), tx.all("cards")));

type Text = Pick<Card, "front" | "back" | "media">;
type More = Pick<Card, "example" | "fa" | "tags">;
/** Save everything one form makes, with its pictures. Returns the number of new cards. */
export const saveCards = (s: Store, deck: { id?: string; name?: string }, cards: Text[], more: More, pictures: Media[]) =>
  s.mutate((tx) => {
    const id = deck.id ?? deckNamed(tx, deck.name ?? "");
    const added = cards.filter((c) => putCard(tx, id, { ...c, ...more, source: "manual" })).length;
    if (added) tx.put("media", ...pictures);
    return { id, added };
  });
/** New text on the same card. Its review history and next date stay. */
export const changeCard = (s: Store, id: string, deck: { id?: string; name?: string }, change: Text & More, pictures: Media[]) =>
  s.mutate((tx) => {
    const old = tx.get("cards", id);
    if (!old) return;
    tx.put("media", ...pictures);
    tx.put("cards", { ...old, ...change, front: change.front.trim(), back: change.back.trim(), deckId: deck.id ?? deckNamed(tx, deck.name ?? ""), edited: true });
    dropUnusedPictures(tx);
  });

export const removeCard = (s: Store, id: string) =>
  s.mutate((tx) => {
    hide(tx, id);
    tx.del("reviews", ...tx.all("reviews").filter((r) => r.cardId === id).map((r) => r.id));
    tx.del("cards", id);
    dropUnusedPictures(tx);
  });
export const removeDeck = (s: Store, id: string) =>
  s.mutate((tx) => {
    hide(tx, id);
    const cards = new Set(tx.all("cards").filter((c) => c.deckId === id).map((c) => c.id));
    tx.del("reviews", ...tx.all("reviews").filter((r) => cards.has(r.cardId)).map((r) => r.id));
    tx.del("cards", ...cards);
    tx.del("decks", id);
    dropUnusedPictures(tx);
  });

export const getPerDay = (s: Store) => perDayOf(s.get("meta", "newPerDay")?.value);
export const setPerDay = (s: Store, n: number) => s.mutate((tx) => tx.put("meta", { key: "newPerDay", value: perDayOf(n) }));
/** Where the learner needs English most. Its exercises come first. */
export const getFocus = (s: Store) => {
  const v = s.get("meta", "focus")?.value;
  return typeof v === "string" ? v : "";
};
export const setFocus = (s: Store, context: string) => s.mutate((tx) => tx.put("meta", { key: "focus", value: context }));
const knownIn = (tx: Pick<Tx, "get">) => {
  const v = tx.get("meta", "knownWords")?.value;
  return Array.isArray(v) ? (v as string[]) : [];
};
/** Words the learner knew already. They get no card. */
export const getKnown = (s: Store) => knownIn(s as Pick<Tx, "get">);
export const setKnown = (s: Store, id: string, known: boolean) =>
  s.mutate((tx) => {
    const rest = knownIn(tx).filter((x) => x !== id);
    tx.put("meta", { key: "knownWords", value: known ? [...rest, id] : rest });
  });
/** Words the learner adds. They stay on the phone and go into the backup file. */
const mineIn = (tx: Pick<Tx, "get">) => myWords(tx.get("meta", "myWords")?.value);
export const addMyWords = (s: Store, words: Word[]) =>
  s.mutate((tx) => tx.put("meta", { key: "myWords", value: [...mineIn(tx), ...words] }));
/** A word and its card are saved together, new or changed. The review history stays. False: the deck has this card already. */
export const saveMyWord = (s: Store, w: Word, deck: { id?: string; name?: string }, card: Text & More, pictures: Media[]) =>
  s.mutate((tx) => {
    const id = deck.id ?? deckNamed(tx, deck.name ?? "");
    const old = tx.all("cards").filter((c) => c.sourceId === w.id);
    if (old.length) tx.put("cards", ...old.map((c) => ({ ...c, ...card, front: card.front.trim(), back: card.back.trim(), deckId: id })));
    else if (!putCard(tx, id, { ...card, source: "word", sourceId: w.id })) return false;
    const list = mineIn(tx);
    tx.put("meta", { key: "myWords", value: list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? w : x)) : [...list, w] });
    tx.put("media", ...pictures);
    dropUnusedPictures(tx);
    return true;
  });
export const removeMyWord = (s: Store, id: string) =>
  s.mutate((tx) => {
    tx.put("meta", { key: "myWords", value: mineIn(tx).filter((w) => w.id !== id) });
    const cards = new Set(tx.all("cards").filter((c) => c.sourceId === id).map((c) => c.id));
    tx.del("reviews", ...tx.all("reviews").filter((r) => cards.has(r.cardId)).map((r) => r.id));
    tx.del("cards", ...cards);
    dropUnusedPictures(tx);
  });
export const metNewWords = (s: Store) => s.mutate((tx) => tx.put("meta", { key: "wordsDay", value: dayKey(new Date()) }));

/** One sentence is enough between two meetings. The learner makes an exercise from it later. */
export const keepDraft = (s: Store, f: { text: string; context: string; goal: string }, draftId?: string) =>
  s.mutate((tx) => {
    const id = draftId ?? uid();
    tx.put("situations", {
      id, text: f.text.trim(), context: f.context, goal: f.goal.trim(), sourceType: "manual",
      createdAt: tx.get("situations", id)?.createdAt ?? nowIso(),
    });
    return id;
  });

export const capture = (s: Store, f: {
  text: string; context: string; goal: string; question: string; sample: string; transfer: string;
}, draftId?: string) =>
  s.mutate((tx) => {
    const situationId = draftId ?? uid();
    const id = uid();
    const createdAt = nowIso();
    const goal = f.goal.trim();
    tx.put("situations", { id: situationId, text: f.text.trim(), context: f.context, goal, sourceType: "manual", createdAt: tx.get("situations", situationId)?.createdAt ?? createdAt });
    tx.put("exercises", {
      id, situationId, kind: "base", question: f.question.trim(), goal, sample: f.sample.trim() || undefined, version: 1, createdAt,
    });
    if (f.transfer.trim())
      tx.put("exercises", { id: uid(), situationId, kind: "transfer", question: f.transfer.trim(), goal, version: 1, createdAt });
    return id;
  });

export const removeSituation = (s: Store, id: string) =>
  s.mutate((tx) => {
    hide(tx, id);
    for (const t of ["attempts", "exercises"] as const)
      tx.del(t, ...tx.all(t).filter((x) => x.situationId === id).map((x) => x.id));
    tx.del("situations", id);
  });

/** The first answer is written once. Later steps can add fields but never change it. */
export const saveFirstAnswer = (s: Store, a: Attempt) => s.mutate((tx) => {
  if (!tx.get("attempts", a.id)) tx.put("attempts", a);
});
export const updateAttempt = (s: Store, id: string, patch: Omit<Partial<Attempt>, "id" | "firstAnswer">) =>
  s.mutate((tx) => {
    const a = tx.get("attempts", id);
    if (a) tx.put("attempts", { ...a, ...patch, id, firstAnswer: a.firstAnswer });
  });

const addError = (tx: Tx, e: { title: string; reason: string; original: string; corrected: string; attemptId?: string }) => {
  const title = e.title.trim();
  let p = tx.all("errors").find((x) => x.title === title);
  if (!p) {
    p = { id: uid(), title, reason: e.reason.trim(), createdAt: nowIso() };
    tx.put("errors", p);
  }
  tx.put("occurrences", {
    id: uid(), errorId: p.id, original: e.original.trim(), corrected: e.corrected.trim(), attemptId: e.attemptId, createdAt: nowIso(),
  });
};
export const logError = (s: Store, e: Parameters<typeof addError>[1]) => s.mutate((tx) => addError(tx, e));
export const removeError = (s: Store, id: string) =>
  s.mutate((tx) => {
    tx.del("occurrences", ...tx.all("occurrences").filter((o) => o.errorId === id).map((o) => o.id));
    tx.del("errors", id);
  });

/** Last step of an exercise. One save, so a second tap or a failure cannot leave half of it. */
export const finishAttempt = (s: Store, id: string, f: {
  focus: string; rewrite: string; score: 0 | 1 | 2 | null; reason: string; phrase: string; errTitle: string; errWhy: string;
}) =>
  s.mutate((tx) => {
    const a = tx.get("attempts", id);
    if (!a) throw new Error("attempt is gone");
    const ex = tx.get("exercises", a.exerciseId);
    const rewrite = f.rewrite.trim();
    const changed = rewrite !== "" && rewrite !== a.firstAnswer;
    tx.put("attempts", {
      ...a, focusPoint: f.focus.trim() || undefined, rewrite: changed ? rewrite : undefined,
      transferScore: a.kind === "transfer" ? (f.score ?? undefined) : undefined,
      scoreReason: a.kind === "transfer" ? f.reason.trim() || undefined : undefined,
    });
    const notes: string[] = [];
    if (f.phrase.trim()) {
      const deck = deckNamed(tx, tx.get("situations", a.situationId)?.context ?? "تمرین‌ها");
      const added = putCard(tx, deck, {
        front: ex?.goal ?? a.questionText ?? "", back: f.phrase, example: a.questionText, source: "practice", sourceId: id,
      });
      notes.push(added ? "عبارت به مرور اضافه شد." : "این عبارت قبلاً در مرور بود.");
    }
    if (f.errTitle.trim() && changed) {
      addError(tx, { title: f.errTitle, reason: f.errWhy, original: a.firstAnswer, corrected: rewrite, attemptId: id });
      notes.push("خطا در دفتر خطاها ثبت شد.");
    }
    return notes.join(" ");
  });

export const saveTurn = (s: Store, t: {
  chatId: string; partner: { id: string; name: string; opener: string }; message: string; correction?: string; reply: string;
}) =>
  s.mutate((tx) => {
    const base = Date.now();
    const at = (n: number) => new Date(base + n).toISOString();
    const old = tx.get("chats", t.chatId);
    tx.put("chats", {
      id: t.chatId, partnerId: t.partner.id, partnerName: t.partner.name, createdAt: old?.createdAt ?? at(0),
      updatedAt: at(2), coachNote: old?.coachNote,
    });
    if (!old) tx.put("messages", { id: uid(), chatId: t.chatId, role: "partner", text: t.partner.opener, createdAt: at(0) });
    tx.put("messages",
      { id: uid(), chatId: t.chatId, role: "user", text: t.message, correction: t.correction, createdAt: at(1) },
      { id: uid(), chatId: t.chatId, role: "partner", text: t.reply, createdAt: at(2) });
  });
export const removeChat = (s: Store, id: string) =>
  s.mutate((tx) => {
    tx.del("messages", ...tx.all("messages").filter((m) => m.chatId === id).map((m) => m.id));
    tx.del("chats", id);
  });

export const exportAll = (s: Store): Dump => ({
  ...makeDump(Object.fromEntries(TABLES.map((t) => [t, s.all(t)])) as unknown as Dump["data"]),
  ...(s.get("cache", "content")?.from === "app" && { contentFrom: "app" as const }),
});
/**
 * If the app brought the ready-made items in the file, they get its newer text at once. If not, or if the file
 * does not say, they count as the owner's: the app's content no longer replaces or removes anything here.
 */
export const restoreAll = (s: Store, d: Dump) =>
  s.mutate((tx) => {
    for (const t of TABLES) {
      tx.clear(t);
      tx.put(t, ...((d.data[t] ?? []) as never[]));
    }
    const kept = tx.get("cache", "content");
    if (kept?.from !== "app") return;
    if (d.contentFrom === "app") putContent(tx, kept.value, "app");
    else tx.put("cache", { ...kept, from: "server" });
  });
/** The app waits for `disconnect` of the sync client first. What sync remembers holds learner text, so it goes here as well. Ready-made content stays away too, until the learner asks for it or connects a server with other content. */
export const wipeAll = (s: Store) =>
  s.mutate((tx) => {
    const hidden = hiddenByWipe({ situations: tx.all("situations"), decks: tx.all("decks"), cards: tx.all("cards"), hidden: hiddenIds(tx) });
    for (const t of [...TABLES, "sync"] as const) tx.clear(t);
    tx.put("meta", { key: "hidden", value: hidden });
    tx.put("meta", { key: NO_READY, value: true });
  });
