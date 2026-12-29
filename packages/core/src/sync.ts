import type { ContentBundle } from "./content";
import { DEFAULT_CONTENT } from "./default-content";
import { isReadyDeck } from "./id";
import { newFsrsState } from "./scheduler";
import type { Card, Deck, Exercise, Situation } from "./types";

/** `server`: published by the owner. `app`: the content that comes inside this version of the app. */
export type ContentFrom = "server" | "app";
export interface SavedContent {
  value: ContentBundle;
  /** Copies saved by earlier versions have no mark. They count as the server's. */
  from?: ContentFrom;
}

/**
 * What to use without a server. The app's newer content replaces its own older copy, which would otherwise
 * stay for good on a device that never reaches a server. The owner's content is never replaced by it.
 */
export function offlineContent(kept: SavedContent | undefined, own: ContentBundle = DEFAULT_CONTENT): Required<SavedContent> & {
  /** The device does not have this yet. */
  isNew: boolean;
} {
  if (kept && kept.from !== "app") return { value: kept.value, from: "server", isNew: false };
  return { value: own, from: "app", isNew: !kept || JSON.stringify(kept.value) !== JSON.stringify(own) };
}

/** What the device already has. `hidden` holds content ids the learner deleted. */
export interface LocalSnapshot {
  situations: Situation[];
  exercises: Exercise[];
  decks: Deck[];
  cards: Card[];
  hidden: string[];
  /** Situations that have at least one saved answer. */
  answered: string[];
  /** Fill in what is missing and leave every row that is there. */
  addOnly?: boolean;
  /**
   * Leave out items that are not on this device. For the app's own content after "delete everything". These
   * are not in `hidden`: the learner did not delete them, and other devices must not lose them.
   */
  noNew?: boolean;
}

/**
 * What `hidden` holds after "delete everything": what it held before, and the ready-made items that are on this
 * device now. An item that was only published, or held back by `noNew`, was not deleted here. Hiding it would
 * take it away from the other devices.
 */
export function hiddenByWipe(local: Pick<LocalSnapshot, "situations" | "decks" | "cards" | "hidden">): string[] {
  const ids = new Set(local.hidden);
  for (const s of local.situations) if (s.sourceType === "sample") ids.add(s.id);
  for (const d of local.decks) if (isReadyDeck(d.id)) ids.add(d.id);
  // A hidden deck hides its cards. A card can also be here without its deck, when the work on it came from another device.
  const covered = [...ids].map((id) => `${id}:`);
  for (const c of local.cards) if (c.source === "sample" && !covered.some((p) => c.id.startsWith(p))) ids.add(c.id);
  return [...ids];
}

/** Older rows have no `edited` mark, so the place of the card and its extras count too. */
const isChanged = (c: Card) =>
  !!c.edited || !c.id.startsWith(`${c.deckId}:`) || !!c.media?.length || !!c.tags?.length;

export interface SyncPlan {
  situations: Situation[];
  exercises: Exercise[];
  decks: Deck[];
  cards: Card[];
  removeExercises: string[];
  removeSituations: string[];
  removeDecks: string[];
  removeCards: string[];
}

/**
 * Turn published content into rows to save on the device. It never touches
 * answers, reviews, or card schedules, and never brings back deleted items.
 * Content the admin took down is removed only if the learner never used or changed it.
 */
export function planSync(
  content: Pick<ContentBundle, "situation" | "deck">,
  local: LocalSnapshot,
  now = new Date(),
): SyncPlan {
  const plan: SyncPlan = { situations: [], exercises: [], decks: [], cards: [], removeExercises: [], removeSituations: [], removeDecks: [], removeCards: [] };
  const hidden = new Set(local.hidden);
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const [situations, decks, cards] = [byId(local.situations), byId(local.decks), byId(local.cards)];
  const exercises = new Map<string, Exercise[]>();
  for (const e of local.exercises) exercises.set(e.situationId, [...(exercises.get(e.situationId) ?? []), e]);

  content.situation.forEach((s, i) => {
    const old = situations.get(s.id);
    if (hidden.has(s.id) || (local.noNew && !old)) return;
    // One millisecond apart keeps the admin's order.
    const createdAt = old?.createdAt ?? new Date(now.getTime() - i).toISOString();
    plan.situations.push({
      id: s.id, text: s.text, context: s.context, goal: s.goal, sourceType: "sample", createdAt,
    });
    const wanted: Exercise[] = [
      {
        id: `${s.id}:base`, situationId: s.id, kind: "base", goal: s.goal, createdAt,
        question: s.base.question, hint: s.base.hint, sample: s.base.sample,
        targetPhrase: s.base.targetPhrase, version: s.base.version,
      },
      ...s.transfers.map((t) => ({
        id: `${s.id}:${t.id}`, situationId: s.id, kind: "transfer" as const, goal: t.goal,
        createdAt, question: t.question, version: t.version,
      })),
    ];
    plan.exercises.push(...wanted);
    const ids = new Set(wanted.map((e) => e.id));
    for (const e of exercises.get(s.id) ?? []) if (!ids.has(e.id)) plan.removeExercises.push(e.id);
  });

  for (const d of content.deck) {
    const old = decks.get(d.id);
    if (hidden.has(d.id) || (local.noNew && !old)) continue;
    plan.decks.push({ id: d.id, name: d.name, createdAt: old?.createdAt ?? now.toISOString() });
    for (const c of d.cards) {
      const id = `${d.id}:${c.id}`;
      if (hidden.has(id)) continue;
      const have = cards.get(id);
      const text = { front: c.front, back: c.back, example: c.example, fa: c.fa };
      if (have) {
        plan.cards.push(have.edited ? have : { ...have, ...text });
      } else {
        const f = newFsrsState(now);
        plan.cards.push({
          id, deckId: d.id, ...text, source: "sample", createdAt: now.toISOString(),
          due: f.due, fsrs: f,
        });
      }
    }
  }

  if (local.addOnly)
    return {
      ...plan,
      situations: plan.situations.filter((s) => !situations.has(s.id)),
      exercises: plan.exercises.filter((e) => !situations.has(e.situationId)),
      decks: plan.decks.filter((d) => !decks.has(d.id)),
      cards: plan.cards.filter((c) => !cards.has(c.id)),
      removeExercises: [],
    };

  const live = new Set(plan.situations.map((s) => s.id));
  const answered = new Set(local.answered);
  for (const s of local.situations)
    if (s.sourceType === "sample" && !live.has(s.id) && !answered.has(s.id)) {
      plan.removeSituations.push(s.id);
      for (const e of exercises.get(s.id) ?? []) plan.removeExercises.push(e.id);
    }
  const liveCards = new Set(plan.cards.map((c) => c.id));
  const touched = new Set<string>();
  for (const c of local.cards)
    if (c.source === "sample" && !liveCards.has(c.id) && c.fsrs.reps === 0 && !isChanged(c)) {
      plan.removeCards.push(c.id);
      touched.add(c.deckId);
    }
  const gone = new Set(plan.removeCards);
  const liveDecks = new Set(plan.decks.map((d) => d.id));
  for (const id of touched)
    if (!liveDecks.has(id) && !local.cards.some((c) => c.deckId === id && !gone.has(c.id)))
      plan.removeDecks.push(id);
  return plan;
}
