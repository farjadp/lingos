import type { ContentBundle } from "./content";
import { newFsrsState } from "./scheduler";
import type { Card, Deck, Exercise, Situation } from "./types";

/** What the device already has. `hidden` holds content ids the learner deleted. */
export interface LocalSnapshot {
  situations: Situation[];
  exercises: Exercise[];
  decks: Deck[];
  cards: Card[];
  hidden: string[];
  /** Situations that have at least one saved answer. */
  answered: string[];
}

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
 * Content the admin took down is removed only if the learner never used it.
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
    if (hidden.has(s.id)) return;
    const old = situations.get(s.id);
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
    if (hidden.has(d.id)) continue;
    const old = decks.get(d.id);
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
    if (c.source === "sample" && !liveCards.has(c.id) && c.fsrs.reps === 0) {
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
