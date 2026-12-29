import { TABLES, type Book, type Card, type Chat, type ChatMessage, type ContentBundle, type ContentFrom, type Attempt, type Deck,
  type ErrorOccurrence, type ErrorPattern, type Exercise, type Media, type Meta, type ReviewEvent, type Situation } from "@lingos/core";

/**
 * All learner data, held in memory and written to the phone's database.
 * Every change goes through `mutate`: one at a time, saved first, shown after.
 * If saving fails, nothing changes on the screen.
 */
export interface Rows {
  decks: Deck;
  cards: Card;
  reviews: ReviewEvent;
  situations: Situation;
  exercises: Exercise;
  attempts: Attempt;
  errors: ErrorPattern;
  occurrences: ErrorOccurrence;
  chats: Chat;
  messages: ChatMessage;
  media: Media;
  meta: Meta;
  /** Copy of the ready-made content, and where it came from. Not part of a backup. */
  cache: { key: string; value: ContentBundle; from?: ContentFrom };
  /** What sync remembers. It must be in this database, saved with the rows. It holds learner text and is not part of a backup. */
  sync: { key: string; value: Book };
}
export type Table = keyof Rows;
export const ALL_TABLES: Table[] = [...TABLES, "cache", "sync"];
const keyOf = (t: Table, row: unknown) =>
  (t === "meta" || t === "cache" || t === "sync" ? (row as Meta).key : (row as { id: string }).id);

export type Op =
  | { type: "put"; table: Table; id: string; json: string }
  | { type: "del"; table: Table; id: string }
  | { type: "clear"; table: Table };

export interface Driver {
  load(): Promise<{ tbl: string; json: string }[]>;
  /** Must save all operations or none. */
  write(ops: Op[]): Promise<void>;
}

type State = { [T in Table]: ReadonlyMap<string, Rows[T]> };

export interface Tx {
  all<T extends Table>(t: T): Rows[T][];
  get<T extends Table>(t: T, id: string): Rows[T] | undefined;
  put<T extends Table>(t: T, ...rows: Rows[T][]): void;
  del(t: Table, ...ids: string[]): void;
  clear(t: Table): void;
}

export class Store {
  private state = Object.fromEntries(ALL_TABLES.map((t) => [t, new Map()])) as unknown as State;
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  version = 0;

  private constructor(private driver: Driver) {}

  static async open(driver: Driver) {
    const s = new Store(driver);
    for (const r of await driver.load()) {
      const row = JSON.parse(r.json);
      const map = s.state[r.tbl as Table] as Map<string, unknown> | undefined;
      map?.set(keyOf(r.tbl as Table, row), row);
    }
    return s;
  }

  all<T extends Table>(t: T): Rows[T][] {
    return [...this.state[t].values()] as Rows[T][];
  }
  get<T extends Table>(t: T, id: string): Rows[T] | undefined {
    return this.state[t].get(id) as Rows[T] | undefined;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  /** `fn` runs when its turn comes, so it always sees the result of earlier changes. */
  mutate<R>(fn: (tx: Tx) => R): Promise<R> {
    const run = this.queue.then(async () => {
      const draft: Partial<Record<Table, Map<string, unknown>>> = {};
      const ops: Op[] = [];
      const read = (t: Table) => (draft[t] ?? this.state[t]) as Map<string, unknown>;
      const edit = (t: Table) => (draft[t] ??= new Map(this.state[t] as ReadonlyMap<string, unknown>));
      const result = fn({
        all: (t) => [...read(t).values()] as never,
        get: (t, id) => read(t).get(id) as never,
        put: (t, ...rows) => {
          for (const row of rows) {
            const id = keyOf(t, row);
            const json = JSON.stringify(row);
            // Store the parsed copy: what is on the screen is exactly what was saved.
            edit(t).set(id, JSON.parse(json));
            ops.push({ type: "put", table: t, id, json });
          }
        },
        del: (t, ...ids) => {
          for (const id of ids)
            if (edit(t).delete(id)) ops.push({ type: "del", table: t, id });
        },
        clear: (t) => {
          draft[t] = new Map();
          ops.push({ type: "clear", table: t });
        },
      });
      if (ops.length) {
        await this.driver.write(ops);
        this.state = { ...this.state, ...(draft as object) };
        // No screen shows what sync remembers, so nothing is drawn again for it.
        if (ops.some((o) => o.table !== "sync")) {
          this.version++;
          this.listeners.forEach((l) => l());
        }
      }
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }
}
