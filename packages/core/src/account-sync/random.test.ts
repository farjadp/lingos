import { expect, it } from "vitest";
import { DEFAULT_CONTENT, type Attempt, type Card, type Chat, type Deck, type ErrorPattern, type Exercise, type Grade, type ReviewEvent, type Situation } from "../index";
import { mergeRecord, mergeSets, recordsOfBackup, scheduleOf, toSet, type SyncRecord } from "./index";
import { canonical, same } from "./record";
import { Account, copy, Device, pick, randomFrom, settle, START, type Rand } from "./testing";
import { makeDump } from "../backup";

/** Several devices work offline, sync at random moments, lose answers from the account, and have wrong clocks. */

const DAY = 86400000;
/** `RUNS=5000 npx vitest run random` tries more. */
const RUNS = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.RUNS ?? 60);
const NAMES = ["work", "trip", "home"];

interface Truth {
  answers: Map<string, { text: string; hint: boolean; deleted: boolean }>;
  reviews: Map<string, { card: string }>;
  /** Own cards, situations, chats and words. Their ids never come back. */
  deleted: Set<string>;
}

/** One thing a learner could do. */
function act(d: Device, rand: Rand, truth: Truth) {
  const cards = d.list<Card>("cards");
  const own = cards.filter((c) => c.source !== "sample");
  const gone = (id: string) => void truth.deleted.add(id);
  const content = { situation: DEFAULT_CONTENT.situation.filter(() => rand() > 0.3), deck: DEFAULT_CONTENT.deck.filter(() => rand() > 0.2).map((x) => ({ ...x, cards: x.cards.filter(() => rand() > 0.3) })) };
  const todo: (() => void)[] = [
    () => d.card(pick(rand, NAMES), `f${rand()}`),
    () => d.card(pick(rand, NAMES), `f${rand()}`),
    ...Array(5).fill(() => {
      const c = pick(rand, cards.filter((x) => (x.fsrs.last_review ?? "") <= d.iso()));
      if (c) truth.reviews.set(d.review(c.id, (1 + Math.floor(rand() * 4)) as Grade), { card: c.id });
    }),
    () => {
      const c = pick(rand, cards);
      if (c) d.edit(c.id, pick(rand, [{ front: `e${rand()}` }, { back: `e${rand()}`, tags: ["t"] }, { example: undefined }, { deckId: d.deck(pick(rand, NAMES)) }]));
    },
    () => {
      const c = pick(rand, cards);
      if (!c) return;
      d.removeCard(c.id);
      if (c.source !== "sample") gone(c.id);
    },
    () => {
      const x = pick(rand, d.list<Deck>("decks"));
      if (!x || rand() > 0.4) return;
      own.filter((c) => c.deckId === x.id).forEach((c) => gone(c.id));
      d.removeDeck(x.id);
    },
    () => void d.situation(`s${rand()}`),
    ...Array(3).fill(() => {
      const e = pick(rand, d.list<Exercise>("exercises"));
      if (!e) return;
      const [text, hint] = [`answer ${rand()}`, rand() > 0.5];
      truth.answers.set(d.answer(e.id, text, { usedHint: hint }), { text, hint, deleted: false });
    }),
    ...Array(2).fill(() => {
      const a = pick(rand, d.list<Attempt>("attempts"));
      if (a) d.change<Attempt>("attempts", a.id, pick(rand, [{ usedAi: true }, { usedSample: true }, { rewrite: `r${rand()}` }, { focusPoint: "x" }, { rewrite: undefined }]));
    }),
    () => {
      const s = pick(rand, d.list<Situation>("situations"));
      if (!s) return;
      d.list<Attempt>("attempts").filter((a) => a.situationId === s.id).forEach((a) => (truth.answers.get(a.id)!.deleted = true));
      d.removeSituation(s.id);
      if (s.sourceType === "manual") gone(s.id);
    },
    () => d.mistake(pick(rand, NAMES), "o"),
    () => {
      const e = pick(rand, d.list<ErrorPattern>("errors"));
      if (e && rand() > 0.5) d.removeMistake(e.id);
    },
    () => d.say("hi", pick(rand, [undefined, ...d.list<Chat>("chats").map((c) => c.id)])),
    () => {
      const c = pick(rand, d.list<Chat>("chats"));
      if (!c) return;
      d.removeChat(c.id);
      gone(c.id);
    },
    () => void d.word(`w${rand()}`),
    () => {
      const list = (d.meta("myWords") as { id: string }[] | undefined) ?? [];
      const w = pick(rand, list);
      if (!w) return;
      d.setMeta("myWords", list.filter((x) => x !== w));
      gone(w.id);
    },
    () => d.known(pick(rand, NAMES), rand() > 0.5),
    () => d.setMeta(pick(rand, ["focus", "wordsDay"]), `v${rand()}`),
    () => d.content(content),
    () => d.showHidden(content),
  ];
  pick(rand, todo)();
}

/** What the learner has, without the order of rows and without ready-made things nobody used. */
function view(d: Device) {
  const sort = (list: unknown[]) => list.map(canonical).sort();
  const reviewed = new Set(d.list<ReviewEvent>("reviews").map((r) => r.cardId));
  const answered = new Set(d.list<Attempt>("attempts").map((a) => a.situationId));
  const own = new Set(d.list<Situation>("situations").filter((s) => s.sourceType === "manual").map((s) => s.id));
  const cards = d.list<Card>("cards").filter((c) => c.source !== "sample" || reviewed.has(c.id));
  return {
    // Text of a ready-made card that the learner did not edit belongs to the download.
    cards: sort(cards.map((c) => (c.source === "sample" && !c.edited ? { id: c.id, fsrs: c.fsrs, due: c.due } : c))),
    decks: sort(d.list<Deck>("decks").filter((x) => !x.id.startsWith("deck-")).map((x) => [x.id, x.name])),
    situations: d.list<Situation>("situations").filter((s) => own.has(s.id) || answered.has(s.id)).map((s) => s.id).sort(),
    exercises: sort(d.list<Exercise>("exercises").filter((e) => own.has(e.situationId))),
    ...Object.fromEntries((["reviews", "attempts", "errors", "occurrences", "chats", "messages"] as const).map((t) => [t, sort(d.list(t))])),
    lists: [d.ids("hidden").sort(), d.ids("knownWords").sort(), sort((d.meta("myWords") as unknown[]) ?? [])],
    settings: ["focus", "wordsDay"].map((k) => d.meta(k) ?? null),
  };
}

function simulate(seed: number) {
  const rand = randomFrom(seed);
  const account = new Account();
  const truth: Truth = { answers: new Map(), reviews: new Map(), deleted: new Set() };
  const devices = ["a", "b", "c"].map((n) => new Device(n));
  // Some start from the same backup file, some from their own data.
  const [first, ...rest] = devices;
  if (rand() > 0.3) first.content();
  for (let i = 0; i < 12; i++) act(first, rand, truth);
  const file = parse(first);
  for (const d of rest) if (rand() > 0.5) d.rows = copy(first.rows);
  // What was deleted before a device joined left no trace, except for hidden ids. Count only from here.
  const joined = () => devices.every((d) => d.state);
  for (const d of devices) d.sync(account);
  settle(account, ...devices);
  truth.deleted.clear();
  for (const [id, a] of truth.answers) a.deleted = !first.row("attempts", id);

  const wrong = [0, 0, 1, -1, 40, -40, 3000, -9000];
  for (const d of devices) d.now = START + pick(rand, wrong) * DAY;
  const seen: SyncRecord[][] = [];
  for (let i = 0; i < 70; i++) {
    const d = pick(rand, devices);
    d.now += rand() * 2 * DAY * (rand() > 0.05 ? 1 : -30);
    act(d, rand, truth);
    if (rand() > 0.85) d.sync(account, { lost: rand });
    if (rand() > 0.97) d.sync(account, { add: recordsOfBackup(file) });
    if (rand() > 0.8) seen.push(d.step().state.records);
  }
  expect(joined()).toBe(true);
  settle(account, ...devices);
  return { rand, account, truth, devices, seen };
}
const parse = (d: Device) => makeDump(copy(d.rows));

it(`${RUNS} random histories of three devices end the same everywhere and lose nothing`, () => {
  for (let seed = 1; seed <= RUNS; seed++) {
    const { truth, devices, account } = simulate(seed);
    const want = view(devices[0]);
    for (const d of devices) {
      const at = `seed ${seed}, device ${d.name}`;
      expect(view(d), at).toEqual(want);

      // First answers: all of them, unchanged, unless the learner deleted the situation with them.
      const attempts = new Map(d.list<Attempt>("attempts").map((a) => [a.id, a]));
      for (const [id, a] of truth.answers)
        if (a.deleted) expect(attempts.has(id), at).toBe(false);
        else expect([attempts.get(id)?.firstAnswer, attempts.get(id)?.usedHint], at).toEqual([a.text, a.hint]);

      // Every review of a card that is still here, and a schedule that follows from them.
      for (const c of d.list<Card>("cards")) {
        const events = d.list<ReviewEvent>("reviews").filter((r) => r.cardId === c.id);
        if (c.source !== "sample") for (const [id, r] of truth.reviews) if (r.card === c.id) expect(events.some((e) => e.id === id), at).toBe(true);
        if (events.length) expect(c.fsrs, at).toEqual(scheduleOf(events));
        expect(c.due, at).toBe(c.fsrs.due);
        expect(d.row("decks", c.deckId), at).toBeTruthy();
      }

      const ids = new Set([...d.list<Card>("cards"), ...d.list<Situation>("situations"), ...d.list<Chat>("chats"), ...((d.meta("myWords") as { id: string }[]) ?? [])].map((x) => x.id));
      for (const id of truth.deleted) expect(ids.has(id), `${at}, ${id}`).toBe(false);

      // Nothing left to do.
      expect(d.state!.pending, at).toEqual([]);
      const again = d.step(account.all());
      expect([again.changes.put, again.changes.del, again.state.pending, again.conflicts], at).toEqual([{}, {}, [], []]);
    }
  }
}, 600000);

it("merges in any order and any grouping, and a second time changes nothing", () => {
  const flat = (m: Map<string, SyncRecord>) => canonical([...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
  let differ = 0;
  for (let seed = 1; seed <= Math.min(RUNS, 300); seed++) {
    const { seen, rand } = simulate(seed);
    const sets = seen.map(toSet);
    const want = flat(sets.reduce((m, s) => mergeSets(m, s), new Map()));
    const mixed = [...sets, ...sets].map((s) => [rand(), s] as const).sort(([a], [b]) => a - b).map(([, s]) => s);
    const half = Math.floor(mixed.length / 2);
    const join = (list: Map<string, SyncRecord>[]) => list.reduceRight((m, s) => mergeSets(s, m), new Map());
    expect(flat(mergeSets(join(mixed.slice(half)), join(mixed.slice(0, half)))), `seed ${seed}`).toBe(want);
    for (let i = 0; i < 40; i++) {
      const [x, y, z] = [pick(rand, sets), pick(rand, sets), pick(rand, sets)];
      const k = pick(rand, [...x.keys()]);
      const [a, b, c] = [x.get(k)!, y.get(k), z.get(k)];
      if (!b || !c) continue;
      if (!same(a, b)) differ++;
      expect(same(mergeRecord(a, b), mergeRecord(b, a))).toBe(true);
      expect(same(mergeRecord(mergeRecord(a, b), c), mergeRecord(a, mergeRecord(b, c)))).toBe(true);
      expect(same(mergeRecord(a, a), a)).toBe(true);
    }
  }
  expect(differ).toBeGreaterThan(50);
}, 600000);
