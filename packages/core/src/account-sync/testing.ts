import { DEFAULT_CONTENT } from "../default-content";
import { myWord } from "../mywords";
import { newFsrsState, reviewCard, type Grade } from "../scheduler";
import { hiddenByWipe, planSync } from "../sync";
import type { Attempt, Card, Deck, ErrorOccurrence, ErrorPattern, Exercise, Meta, ReviewEvent, Situation } from "../types";
import { acknowledge, parseRecord, pendingRecords, recordKey, renameDevice, syncDevice, toSet, type DeviceRows, type MissingAnswer, type SyncRecord, type SyncResult, type SyncState } from "./index";
import { NO_READY } from "./record";

/** Simulated devices for the tests. They save rows the way the web and phone apps do. */

export type Rand = () => number;
/** The same numbers for the same seed, so a failure can be repeated. */
export function randomFrom(seed: number): Rand {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(rand: Rand, list: T[]): T => list[Math.floor(rand() * list.length)];

let count = 0;
export const newId = () => `00000000-0000-4000-8000-${(++count).toString(16).padStart(12, "0")}`;
export const START = Date.parse("2026-01-01T08:00:00.000Z");
export const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Keeps the latest copy of each record and refuses a change that was made on an older one. */
export class Account {
  items = new Map<string, { rev: number; json: string }>();
  rev = 0;
  all = () => [...this.items.values()].map((x) => parseRecord(JSON.parse(x.json)));
  push(r: SyncRecord, seen: number) {
    if ((this.items.get(recordKey(r))?.rev ?? 0) > seen) return false;
    this.items.set(recordKey(r), { rev: ++this.rev, json: JSON.stringify(r) });
    return true;
  }
}

/** Keeps every package in order and refuses nothing. Now and then it joins the first ones into one. */
export class Log {
  packages: { seq: number; json: string }[] = [];
  seq = 0;
  since = (seen: number) => this.packages.filter((p) => p.seq > seen).flatMap((p) => (JSON.parse(p.json) as unknown[]).map(parseRecord));
  push = (records: SyncRecord[]) => void this.packages.push({ seq: ++this.seq, json: JSON.stringify(records) });
  tidy(count: number) {
    const old = this.packages.splice(0, count);
    if (!old.length) return;
    const joined = toSet(old.flatMap((p) => (JSON.parse(p.json) as unknown[]).map(parseRecord)));
    this.packages.unshift({ seq: old.at(-1)!.seq, json: JSON.stringify([...joined.values()]) });
  }
}

type Content = Pick<typeof DEFAULT_CONTENT, "situation" | "deck">;

export class Device {
  rows: DeviceRows = {};
  state: SyncState | null = null;
  seen = 0;
  last?: SyncResult;
  /** What this learner says when asked about things that are gone. */
  meant?: MissingAnswer;
  constructor(public name: string, public now = START) {}

  list = <T>(t: keyof DeviceRows) => (this.rows[t] ??= []) as unknown as T[];
  drop = (t: keyof DeviceRows, gone: (r: never) => boolean) => void (this.rows[t] = this.list<never>(t).filter((r) => !gone(r)));
  /** What the client does when its id is in use elsewhere. */
  rename(to: string) {
    if (this.state) this.state = renameDevice(this.state, this.name, to);
    this.name = to;
  }
  /** "Delete everything" as both apps do it. Only the phone app sets the last mark. */
  wipe(phone = true) {
    const hidden = hiddenByWipe({ situations: this.list("situations"), decks: this.list("decks"), cards: this.list("cards"), hidden: this.ids("hidden") });
    this.rows = {};
    this.setMeta("hidden", hidden);
    if (phone) this.setMeta(NO_READY, true);
  }
  iso = () => new Date(this.now).toISOString();
  meta = (key: string) => this.list<Meta>("meta").find((m) => m.key === key)?.value;
  setMeta(key: string, value: unknown) {
    this.drop("meta", (m: Meta) => m.key === key);
    if (value !== undefined) this.list<Meta>("meta").push({ key, value });
  }
  ids = (key: string) => (this.meta(key) as string[] | undefined) ?? [];
  hide = (id: string) => this.setMeta("hidden", [...new Set([...this.ids("hidden"), id])]);
  row = <T extends { id: string }>(t: keyof DeviceRows, id: string) => this.list<T>(t).find((r) => r.id === id);
  change<T extends { id: string }>(t: keyof DeviceRows, id: string, patch: Partial<T>) {
    this.rows[t] = copy(this.list<T>(t).map((r) => (r.id === id ? { ...r, ...patch } : r))) as never;
  }

  /** Ready-made content that comes with the app. */
  content(c: Content = DEFAULT_CONTENT) {
    const p = planSync(c, {
      situations: this.list("situations"), exercises: this.list("exercises"), decks: this.list("decks"), cards: this.list("cards"),
      hidden: this.ids("hidden"), answered: this.list<Attempt>("attempts").map((a) => a.situationId),
      noNew: this.meta(NO_READY) === true,
    }, new Date(this.now));
    for (const [t, put, del] of [
      ["situations", p.situations, p.removeSituations], ["exercises", p.exercises, p.removeExercises],
      ["decks", p.decks, p.removeDecks], ["cards", p.cards, p.removeCards],
    ] as const) {
      const away = new Set([...put.map((x) => x.id), ...del]);
      this.drop(t, (r: { id: string }) => away.has(r.id));
      this.list<unknown>(t).push(...copy(put as unknown[]));
    }
  }
  showHidden(c?: Content) {
    this.setMeta("hidden", undefined);
    this.setMeta(NO_READY, undefined);
    this.content(c);
  }

  deck(name: string) {
    const old = this.list<Deck>("decks").find((d) => d.name === name);
    if (old) return old.id;
    const id = newId();
    this.list<Deck>("decks").push({ id, name, createdAt: this.iso() });
    return id;
  }
  card(deck: string, front: string, back = `${front}!`) {
    const f = newFsrsState(new Date(this.now));
    const c: Card = { id: newId(), deckId: this.deck(deck), front, back, source: "manual", createdAt: this.iso(), due: f.due, fsrs: f };
    this.list<Card>("cards").push(copy(c));
    return c.id;
  }
  edit = (id: string, patch: Partial<Card>) => this.change<Card>("cards", id, { ...patch, edited: true });
  review(id: string, rating: Grade) {
    const r = reviewCard(this.row<Card>("cards", id)!, rating, newId(), new Date(this.now));
    this.change<Card>("cards", id, r.card);
    this.list<ReviewEvent>("reviews").push(copy(r.event));
    return r.event.id;
  }
  removeCard(id: string) {
    this.hide(id);
    this.drop("reviews", (r: ReviewEvent) => r.cardId === id);
    this.drop("cards", (c: Card) => c.id === id);
  }
  removeDeck(id: string) {
    this.hide(id);
    const cards = new Set(this.list<Card>("cards").filter((c) => c.deckId === id).map((c) => c.id));
    this.drop("reviews", (r: ReviewEvent) => cards.has(r.cardId));
    this.drop("cards", (c: Card) => cards.has(c.id));
    this.drop("decks", (d: Deck) => d.id === id);
  }
  situation(text: string) {
    const s: Situation = { id: newId(), text, context: "جلسهٔ تیم", goal: "g", sourceType: "manual", createdAt: this.iso() };
    const e: Exercise = { id: newId(), situationId: s.id, kind: "base", question: `${text}?`, goal: "g", version: 1, createdAt: this.iso() };
    this.list<Situation>("situations").push(s);
    this.list<Exercise>("exercises").push(e);
    return e.id;
  }
  answer(exerciseId: string, firstAnswer: string, extra: Partial<Attempt> = {}) {
    const e = this.row<Exercise>("exercises", exerciseId)!;
    const a: Attempt = {
      id: newId(), exerciseId, situationId: e.situationId, kind: e.kind, questionVersion: e.version, questionText: e.question,
      firstAnswer, usedHint: false, usedSample: false, startedAt: this.iso(), createdAt: this.iso(), ...extra,
    };
    this.list<Attempt>("attempts").push(a);
    return a.id;
  }
  removeSituation(id: string) {
    this.hide(id);
    this.drop("attempts", (a: Attempt) => a.situationId === id);
    this.drop("exercises", (e: Exercise) => e.situationId === id);
    this.drop("situations", (s: Situation) => s.id === id);
  }
  mistake(title: string, original: string) {
    let p = this.list<ErrorPattern>("errors").find((e) => e.title === title);
    if (!p) this.list<ErrorPattern>("errors").push((p = { id: newId(), title, reason: "r", createdAt: this.iso() }));
    const o: ErrorOccurrence = { id: newId(), errorId: p.id, original, corrected: "c", createdAt: this.iso() };
    this.list<ErrorOccurrence>("occurrences").push(o);
    return o.id;
  }
  removeMistake(id: string) {
    this.drop("occurrences", (o: ErrorOccurrence) => o.errorId === id);
    this.drop("errors", (e: ErrorPattern) => e.id === id);
  }
  say(text: string, chat = newId()) {
    this.drop("chats", (c: { id: string }) => c.id === chat);
    this.list<object>("chats").push({ id: chat, partnerId: "p", partnerName: "P", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: this.iso() });
    this.list<object>("messages").push({ id: newId(), chatId: chat, role: "user", text, createdAt: this.iso() });
    return chat;
  }
  removeChat(id: string) {
    this.drop("messages", (m: { chatId: string }) => m.chatId === id);
    this.drop("chats", (c: { id: string }) => c.id === id);
  }
  word(headword: string) {
    const w = myWord({ headword, fa: "معنی" }, `my-${newId()}`);
    this.setMeta("myWords", [...((this.meta("myWords") as object[] | undefined) ?? []), w]);
    return w.id;
  }
  known(id: string, on: boolean) {
    const rest = this.ids("knownWords").filter((x) => x !== id);
    this.setMeta("knownWords", on ? [...rest, id] : rest);
  }

  /** One transaction: read, work out, save. */
  step(remote: SyncRecord[] = [], add?: Map<string, SyncRecord>, missing = this.meant) {
    const r = syncDevice({ state: this.state, rows: copy(this.rows), remote, add, missing, clock: { device: this.name, now: new Date(this.now) } });
    this.last = r;
    if (r.confirm || r.idInUse) return r;
    for (const [t, ids] of Object.entries(r.changes.del)) this.drop(t as "decks", (x: Record<string, string>) => ids.includes(x[t === "meta" ? "key" : "id"]));
    for (const [t, put] of Object.entries(r.changes.put)) {
      const key = t === "meta" ? "key" : "id";
      const ids = new Set(put.map((x) => x[key]));
      this.drop(t as "decks", (x: Record<string, string>) => ids.has(x[key]));
      this.list<object>(t as "decks").push(...copy(put));
    }
    this.state = copy(r.state);
    return r;
  }
  /** `lost`: the account took the changes, but the answer did not arrive. */
  sync(account: Account, o: { lost?: Rand; add?: Map<string, SyncRecord> } = {}) {
    const news = [...account.items.values()].filter((x) => x.rev > this.seen).map((x) => parseRecord(JSON.parse(x.json)));
    const result = this.step(news, o.add);
    if (result.confirm || result.idInUse) return result;
    this.seen = account.rev;
    const seen = this.seen;
    const sent = pendingRecords(this.state!).filter(() => !o.lost || o.lost() > 0.3).filter((r) => account.push(copy(r), seen));
    if (!o.lost || o.lost() > 0.5) this.state = acknowledge(this.state!, sent);
    return result;
  }
  /** The same with a log: save, fetch and join, then send everything that waits in one package. `race` runs between the last two. */
  syncLog(log: Log, o: { lost?: Rand; race?: () => void } = {}) {
    const results = [this.step()];
    if (!results[0].confirm && !results[0].idInUse) results.push(this.step(log.since(this.seen)));
    if (results.some((r) => r.confirm || r.idInUse)) return results;
    this.seen = log.seq;
    o.race?.();
    const sent = pendingRecords(this.state!);
    if (sent.length && !(o.lost && o.lost() < 0.15)) {
      log.push(copy(sent));
      if (!o.lost || o.lost() > 0.2) this.state = acknowledge(this.state!, sent);
    }
    return results;
  }
}

/** Sync all devices until nothing is left to send. */
export function settle(account: Account, ...devices: Device[]) {
  for (let i = 0; i < 4; i++) for (const d of devices) d.sync(account);
}
