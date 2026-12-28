/** The learner's own data. It lives on the device, never on the server. */

/** Serialized FSRS card state. Dates are ISO strings in UTC. */
export interface FsrsState {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number; // 0 New, 1 Learning, 2 Review, 3 Relearning
  last_review?: string;
}

export interface Deck {
  id: string;
  name: string;
  createdAt: string;
}

export interface Card {
  id: string;
  deckId: string;
  front: string;
  back: string;
  example?: string;
  fa?: string;
  /** Pictures and sounds on the card. The file itself is a row in `media`. */
  media?: CardMedia[];
  tags?: string[];
  /** The learner changed a ready-made card, so a sync leaves its text alone. */
  edited?: boolean;
  source: "manual" | "practice" | "error" | "sample" | "word" | "chat" | "photo";
  sourceId?: string;
  createdAt: string;
  /** Copy of fsrs.due, indexed for the review queue. */
  due: string;
  fsrs: FsrsState;
}

export interface CardMedia {
  id: string;
  side: "front" | "back";
  /** Missing on a picture. */
  kind?: "audio";
}

export interface Media {
  id: string;
  /** A small JPEG or a short sound, as a data URL. */
  data: string;
}

export interface ReviewEvent {
  id: string;
  cardId: string;
  rating: 1 | 2 | 3 | 4;
  reviewedAt: string;
  before: FsrsState;
  after: FsrsState;
  schedulerVersion: string;
}

export interface Situation {
  id: string;
  text: string;
  context: string;
  goal: string;
  sourceType: "manual" | "sample";
  createdAt: string;
}

export interface Exercise {
  id: string;
  situationId: string;
  kind: "base" | "transfer";
  question: string;
  goal: string;
  hint?: string;
  sample?: string;
  targetPhrase?: string;
  version: number;
  createdAt: string;
}

export interface Attempt {
  id: string;
  exerciseId: string;
  situationId: string;
  kind: "base" | "transfer";
  questionVersion: number;
  /** The question as it was shown, so later edits do not rewrite history. */
  questionText?: string;
  /** Never overwritten after it is saved. */
  firstAnswer: string;
  usedHint: boolean;
  usedSample: boolean;
  /** AI feedback was requested after the first answer. */
  usedAi?: boolean;
  focusPoint?: string;
  rewrite?: string;
  /** Only for transfer tests. 0 no answer, 1 partial or helped, 2 independent and complete. */
  transferScore?: 0 | 1 | 2;
  scoreReason?: string;
  startedAt: string;
  createdAt: string;
}

export interface ErrorPattern {
  id: string;
  title: string;
  reason: string;
  createdAt: string;
}

export interface ErrorOccurrence {
  id: string;
  errorId: string;
  original: string;
  corrected: string;
  attemptId?: string;
  createdAt: string;
}

export interface Chat {
  id: string;
  partnerId: string;
  partnerName: string;
  createdAt: string;
  updatedAt: string;
  coachNote?: string;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  role: "user" | "partner";
  text: string;
  correction?: string;
  createdAt: string;
}

export interface Meta {
  key: string;
  value: unknown;
}

/** Every table that goes into a backup file. Web and mobile use the same list. */
export const TABLES = [
  "decks",
  "cards",
  "reviews",
  "situations",
  "exercises",
  "attempts",
  "errors",
  "occurrences",
  "chats",
  "messages",
  "media",
  "meta",
] as const;
export type TableName = (typeof TABLES)[number];
