import type {
  Attempt, Card, Chat, ChatMessage, ContentBundle, Deck, ErrorOccurrence, ErrorPattern, Exercise, Media, Meta,
  Book, ReviewEvent, Situation,
} from "@lingos/core";
import Dexie, { type EntityTable } from "dexie";

export type { Attempt, Card, Deck, ErrorOccurrence } from "@lingos/core";
export { nowIso, TABLES, uid } from "@lingos/core";

export const db = new Dexie("lingos") as Dexie & {
  decks: EntityTable<Deck, "id">;
  cards: EntityTable<Card, "id">;
  reviews: EntityTable<ReviewEvent, "id">;
  situations: EntityTable<Situation, "id">;
  exercises: EntityTable<Exercise, "id">;
  attempts: EntityTable<Attempt, "id">;
  errors: EntityTable<ErrorPattern, "id">;
  occurrences: EntityTable<ErrorOccurrence, "id">;
  chats: EntityTable<Chat, "id">;
  messages: EntityTable<ChatMessage, "id">;
  media: EntityTable<Media, "id">;
  meta: EntityTable<Meta, "key">;
  /** Copy of the published content. `from` is missing in older copies, which count as the server's. Not part of a backup. */
  cache: EntityTable<{ key: string; value: ContentBundle; from?: "server" | "app" }, "key">;
  /** What sync remembers (`Book`). Same database, so it is saved together with the rows. Not part of a backup: it holds learner text of all devices. */
  sync: EntityTable<{ key: "book"; value: Book }, "key">;
};

db.version(1).stores({
  decks: "id, name",
  cards: "id, deckId, due, [deckId+front+back]",
  reviews: "id, cardId, reviewedAt",
  situations: "id, createdAt",
  exercises: "id, situationId, kind",
  attempts: "id, exerciseId, situationId, kind, createdAt",
  errors: "id, title",
  occurrences: "id, errorId, attemptId",
  meta: "key",
});
db.version(2).stores({
  chats: "id, updatedAt",
  messages: "id, chatId, createdAt",
  cache: "key",
});
db.version(3).stores({ media: "id" });
db.version(4).stores({ sync: "key" });
