import { expect, it } from "vitest";
import { DEFAULT_CONTENT, type Attempt, type Card, type Chat, type Deck, type ErrorPattern, type Exercise, type Grade, type ReviewEvent, type Situation } from "../index";
import { mergeRecord, mergeSets, recordsOfBackup, scheduleOf, toSet, type Conflict, type SyncRecord } from "./index";
import { canonical, same } from "./record";
import { Account, copy, Device, Log, newId, pick, randomFrom, settle, START, type Rand } from "./testing";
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
  // Nothing breaks here, so whatever is gone was deleted.
  for (const d of devices) d.meant = "delete";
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

/**
 * Every text the learner writes has its own number. At the end each one is still somewhere, or was
 * taken away by the learner on a device that showed it, or was reported as lost.
 */
function lostTexts(seed: number, o: { log?: boolean; offline?: boolean; clocks?: boolean; partial?: boolean; double?: boolean; rejoin?: boolean; broken?: boolean }) {
  const rand = randomFrom(seed);
  const [account, log] = [new Account(), new Log()];
  const devices = ["a", "b", "c"].map((n) => new Device(n));
  const [first] = devices;
  const told: Conflict[] = [];
  const hear = (...results: { conflicts: Conflict[] }[]) => results.forEach((r) => told.push(...r.conflicts));
  let asked = 0;
  for (const d of devices) {
    d.meant = "delete";
    const step = d.step;
    d.step = (remote = [], add, missing) => {
      // The same record twice, with an older copy after or before the newer one.
      const again = o.double ? remote.filter(() => rand() > 0.5) : [];
      const old = o.double && d.state && remote.length ? older.filter(() => rand() > 0.8) : [];
      return step.call(d, rand() > 0.5 ? [...old, ...remote, ...again] : [...remote, ...again, ...old], add, missing);
    };
  }
  /** Records as they once were in the account. */
  const older: SyncRecord[] = [];
  const sync = (d: Device, end = false) => {
    if (o.double && rand() > 0.7) older.push(...(o.log ? log.since(0) : account.all()).filter(() => rand() > 0.7).slice(0, 40));
    const lost = o.partial && !end ? rand : undefined;
    if (!o.log) return hear(d.sync(account, { lost }));
    hear(...d.syncLog(log, { lost, race: end || rand() > 0.2 ? undefined : () => hear(...pick(rand, devices.filter((x) => x !== d)).syncLog(log)) }));
    // Only what every device has read. The server cannot see more than that either.
    if (rand() > 0.8) log.tidy(log.packages.filter((p) => devices.every((x) => x.seen >= p.seq)).length);
  };

  const ready = [0, 1].map((i) => `${DEFAULT_CONTENT.deck[0].id}:${DEFAULT_CONTENT.deck[0].cards[i].id}`);
  first.content();
  for (let i = 0; i < 3; i++) {
    first.card("d", `card ${i}`);
    first.answer(first.situation(`situation ${i}`), `answer ${i}`);
    first.say(`message ${i}`);
    first.mistake(`mistake ${i}`, "o");
  }
  for (let i = 0; i < 3; i++) for (const d of devices) sync(d, true);
  for (const d of devices) d.content();
  if (o.clocks) for (const d of devices) d.now += pick(rand, [0, 400, -400]) * DAY;

  const wrote = new Map<string, string>();
  const taken = new Set<string>();
  const texts = (x: unknown) => JSON.stringify(x ?? null).match(/W\d+W/g) ?? [];
  const w = (kind: string) => {
    const t = `W${wrote.size}W`;
    wrote.set(t, kind);
    return t;
  };
  const extra = (d: Device, t: "occurrences" | "exercises", row: object) => void d.list<object>(t).push({ id: newId(), createdAt: d.iso(), ...row });
  for (let i = 0; i < 40; i++) {
    const d = pick(rand, devices);
    d.now += rand() * 3600000;
    const own = <T extends { sourceType?: string; source?: string }>(t: "cards" | "situations") => pick(rand, d.list<T>(t).filter((x) => x.source !== "sample" && x.sourceType !== "sample"));
    const [c, s] = [own<Card>("cards"), own<Situation>("situations")];
    const [chat, mistake, attempt] = [pick(rand, d.list<Chat>("chats")), pick(rand, d.list<ErrorPattern>("errors")), pick(rand, d.list<Attempt>("attempts"))];
    const e = pick(rand, d.list<Exercise>("exercises").filter((x) => !x.id.includes(":")));
    const r = pick(rand, ready);
    const word = pick(rand, (d.meta("myWords") as { id: string; example: string }[] | undefined) ?? []);
    const rarely = (f: () => void) => () => void (rand() < 0.4 && f());
    const act = pick(rand, [
      () => c && d.edit(c.id, { front: w("front") }),
      () => c && d.edit(c.id, { back: w("back") }),
      () => c && d.edit(c.id, { tags: [w("tag")] }),
      () => d.card("d", w("new card")),
      () => d.row("cards", r) && d.edit(r, { back: w("ready card") }),
      () => attempt && d.change<Attempt>("attempts", attempt.id, { rewrite: w("rewrite") }),
      () => e && d.answer(e.id, w("first answer")),
      () => chat && d.say(w("message"), chat.id),
      () => chat && d.change<Chat>("chats", chat.id, { coachNote: w("note") }),
      () => mistake && extra(d, "occurrences", { errorId: mistake.id, original: w("occurrence"), corrected: "c" }),
      () => mistake && d.change<ErrorPattern>("errors", mistake.id, { reason: w("reason") }),
      () => {
        const title = pick(rand, ["same", "name"]);
        d.mistake(title, "o");
        d.change<ErrorPattern>("errors", d.list<ErrorPattern>("errors").find((x) => x.title === title)!.id, { reason: w("joined mistake") });
      },
      () => d.setMeta("focus", w("setting")),
      () => void d.word(w("word")),
      () => word && d.setMeta("myWords", (d.meta("myWords") as { id: string }[]).map((x) => (x.id === word.id ? { ...x, example: w("example") } : x))),
      () => s && d.change<Situation>("situations", s.id, { text: w("situation") }),
      () => s && extra(d, "exercises", { situationId: s.id, kind: "transfer", question: w("exercise"), goal: "g", version: 1 }),
      rarely(() => c && d.removeCard(c.id)),
      rarely(() => d.removeCard(r)),
      rarely(() => chat && d.removeChat(chat.id)),
      rarely(() => s && d.removeSituation(s.id)),
      rarely(() => mistake && d.removeMistake(mistake.id)),
      rarely(() => word && d.setMeta("myWords", (d.meta("myWords") as { id: string }[]).filter((x) => x.id !== word.id))),
      rarely(() => {
        const deck = pick(rand, d.list<Deck>("decks"));
        if (deck && rand() < 0.4) d.removeDeck(deck.id);
      }),
      rarely(() => d.showHidden()),
    ]);
    const before = texts(d.rows);
    act();
    const after = new Set(texts(d.rows));
    for (const t of before) if (!after.has(t)) taken.add(t);

    if (o.offline && rand() > 0.6) hear(d.step());
    if (rand() > 0.75) sync(d);
    if (o.broken && rand() > 0.94) {
      // Everything was saved before. Then the data is lost, or deleted on this device only.
      hear(d.step());
      pick(rand, [() => void (d.rows = {}), () => d.wipe(rand() > 0.5), ...(["cards", "reviews", "situations", "attempts"] as const).map((t) => () => void (d.rows[t] = []))])();
      if (rand() > 0.5) d.card("d", w("new card"));
      d.meant = "restore";
      hear(o.log ? d.step() : d.sync(account));
      d.meant = "delete";
    }
    if (o.rejoin && rand() > 0.95) {
      // Signed out. The rows stay, and what was not sent yet is written again.
      d.state = null;
      d.seen = 0;
      d.name += "x";
    }
  }
  for (const d of devices) {
    // How often an ordinary learner would be asked.
    const [was, state] = [d.meant, d.state];
    d.meant = undefined;
    const r = state && Device.prototype.step.call(Object.assign(Object.create(Device.prototype), d, { rows: copy(d.rows), state: copy(state) }), [], undefined, undefined);
    if (r?.confirm) asked++;
    d.meant = was;
  }
  for (let i = 0; i < 5; i++) for (const d of devices) sync(d, true);
  const [heard, here] = [new Set(texts(told)), new Set(devices.flatMap((d) => texts(d.rows)))];
  const lost = [...wrote].filter(([t]) => !taken.has(t) && !heard.has(t) && !here.has(t)).map(([t, kind]) => `seed ${seed}: ${t} ${kind}`);
  const views = devices.map((d) => canonical({ ...view(d), settings: d.meta("focus") ?? null }));
  return { lost, asked, wrote: wrote.size, told: told.length, same: views.every((v) => v === views[0]), pending: devices.flatMap((d) => d.state!.pending).length };
}

it.each([
  ["at once", {}],
  ["with wrong clocks", { clocks: true }],
  ["saved offline first", { offline: true }],
  ["saved offline, sent in part, and read twice", { offline: true, partial: true, double: true, clocks: true }],
  ["with a log of packages", { log: true, offline: true, clocks: true }],
  ["with a log, lost packages and records read twice", { log: true, offline: true, partial: true, double: true, clocks: true }],
  ["with devices that sign out and in", { offline: true, rejoin: true, partial: true }],
  ["with lost data and restores", { offline: true, partial: true, broken: true }],
  ["with everything at once", { log: true, offline: true, partial: true, double: true, clocks: true, rejoin: true, broken: true }],
] as const)("tells about every text that is lost, %s", (name, o) => {
  let [wrote, told, asked] = [0, 0, 0];
  const lost: string[] = [];
  for (let seed = 1; seed <= RUNS; seed++) {
    const r = lostTexts(seed, o);
    wrote += r.wrote;
    told += r.told;
    asked += r.asked;
    lost.push(...r.lost);
    expect([r.same, r.pending], `seed ${seed}`).toEqual([true, 0]);
  }
  report(`${name}: ${RUNS} histories, ${wrote} texts, ${told} reported, ${lost.length} lost silently, asked ${asked} times`);
  expect(lost.slice(0, 20), `${lost.length} lost`).toEqual([]);
  // The search is worth nothing when it never finds a loss to report.
  expect(told).toBeGreaterThan(RUNS / 10);
}, 1200000);

function report(line: string) {
  if (RUNS > 60) console.warn(line);
}
