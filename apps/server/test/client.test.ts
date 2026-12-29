import { afterAll, describe, expect, it } from "vitest";
import { Device, randomFrom, type Rand } from "@lingos/core/src/account-sync/testing";
import type { Attempt, Card, DeviceRows, Media, Missing } from "@lingos/core";
import { fetchNetwork, SyncClient, SyncError, type Book, type SyncStatus } from "@lingos/core/src/sync-client";
import { inviteId, lockPackage, lockWord, newId, openInvite, readCode, type DataKey, type NewWord } from "@lingos/core/src/sync-box";
import { crypto, forms, setup, start, type Server } from "./server";

/** Whole devices with the real client, against the real server in Cloudflare's own runtime. */

const running: Server[] = [];
afterAll(async () => { for (const s of running) await s.stop(); });
async function server(more: Record<string, string> = {}) {
  const code = setup(), s = await start({ SETUP_CODE: code.text, ...more });
  running.push(s);
  return { s, code: code.text, at: s.url.origin };
}
const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

/** More with SEEDS=100. */
const SEEDS = Array.from({ length: Number(process.env.SEEDS ?? 6) }, (_, i) => i + 1);
let names = 0;
/** What an app adds: tables, a place for secrets, and a network that can fail. */
class App {
  d = new Device(`app${++names}`);
  secret?: string;
  book?: Book;
  files = new Map<string, string>();
  /** Everything that left this device. */
  sent: { method: string; url: string; headers: Record<string, string>; body: Uint8Array }[] = [];
  /** `before`: the request never arrives. `after`: the answer gets lost. `twice`: it arrives twice, and the second answer counts. */
  cut: (method: string, path: string) => "before" | "after" | "twice" | undefined = () => undefined;
  /** Runs before a request leaves. */
  meanwhile?: (method: string, path: string) => Promise<void>;
  seen: SyncStatus[] = [];
  content = 0;
  version = "1";
  client: SyncClient = this.open();
  /** The app is closed and opened again: only what was saved is left. */
  open(): SyncClient {
    const network = fetchNetwork();
    this.client = new SyncClient({
      crypto, app: this.version, wordsDeck: "از وب", now: () => new Date(this.d.now), onStatus: (x) => void this.seen.push(x),
      secrets: { read: async () => this.secret, write: async (t) => void (this.secret = t), clear: async () => void (this.secret = undefined) },
      network: async (r) => {
        const path = new URL(r.url).pathname.replace("/api/sync/v1", ""), how = this.cut(r.method, path);
        await this.meanwhile?.(r.method, path);
        if (how === "before") throw new Error("cut");
        this.sent.push({ ...r, body: r.body ?? new Uint8Array() });
        if (how === "twice") await network(r);
        const got = await network(r);
        if (how === "after") throw new Error("cut");
        return got;
      },
      db: {
        transaction: async (withRows, work) => {
          const rows: DeviceRows = withRows ? { ...clone(this.d.rows), media: [...this.files.keys()].map((id) => ({ id })) } : {};
          const { out, book, changes } = work(rows, clone(this.book));
          if (book !== undefined) this.book = book === null ? undefined : clone(book);
          for (const [t, ids] of Object.entries(changes?.del ?? {})) this.d.drop(t as "decks", (x: Record<string, string>) => ids.includes(x[t === "meta" ? "key" : "id"]));
          for (const [t, put] of Object.entries(changes?.put ?? {})) {
            const key = t === "meta" ? "key" : "id", ids = new Set(put.map((x) => x[key]));
            this.d.drop(t as "decks", (x: Record<string, string>) => ids.has(x[key]));
            this.d.list<object>(t as "decks").push(...clone(put));
          }
          return out;
        },
        file: async (id) => this.files.get(id),
        saveFile: async (id, data) => void this.files.set(id, data),
        applyContent: async () => void this.content++,
      },
    });
    return this.client;
  }
  me = { name: `دستگاه ${names}`, kind: "web" as const };
  /** Until nothing waits, however often the network fails. */
  async settle() {
    let x = await this.client.sync();
    for (let i = 0; i < 60 && (x.problem || x.waiting); i++) x = await this.client.sync();
    expect(x).toMatchObject({ connection: "connected", waiting: 0 });
    expect(x.problem).toBeUndefined();
    return x;
  }
  cards = () => this.d.list<Card>("cards").map((c) => c.front).sort();
  answers = () => this.d.list<Attempt>("attempts").map((a) => a.firstAnswer).sort();
  /** Everything a learner has here, in one order. */
  all = () => Object.fromEntries(Object.entries(this.d.rows).filter(([t]) => t !== "meta").map(([t, list]) => [t, [...list!].sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))]).filter(([, l]) => l.length));
}
const settle = async (...apps: App[]) => { for (let i = 0; i < 2; i++) for (const a of apps) await a.settle(); };
async function family(count: number, more?: Record<string, string>) {
  const { s, code, at } = await server(more), apps = Array.from({ length: count }, () => new App());
  await apps[0].client.claim(at, code, apps[0].me);
  for (const a of apps.slice(1)) await a.client.connect(at, (await apps[0].client.invite("full")).code, a.me);
  return { s, code, at, apps };
}
const refused = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof SyncError ? e.code : e));
const picture = (n: number, size = 3000) => `data:image/png;base64,${Buffer.from(Array.from({ length: size }, (_, i) => (i * n) % 251)).toString("base64")}`;
function withPicture(a: App, front: string, data: string) {
  const id = a.d.card("d", front), media = `00000000-0000-4000-9000-${String(++names).padStart(12, "0")}`;
  a.files.set(media, data);
  a.d.edit(id, { media: [{ id: media, side: "front" }] });
  return media;
}
/** The question that must be there. */
const asked = (x: SyncStatus): Missing => (expect(x.question).toBeTruthy(), x.question!);

describe("connecting", () => {
  it("sends nothing before the learner connects, and nothing after disconnecting", async () => {
    const a = new App(), b = new App();
    a.d.card("d", "one");
    expect(await a.client.sync()).toMatchObject({ connection: "none", syncing: false });
    expect(await refused(a.client.devices())).toBe("not_connected");
    expect(await refused(a.client.invite("full"))).toBe("not_connected");
    expect(await refused(a.client.connect("http://example.com", "x", a.me))).toBe("wrong_address");
    expect(await refused(a.client.connect("https://example.com", "x", a.me))).toBe("wrong_code");
    await a.client.disconnect();
    expect(a.sent).toEqual([]);

    const { code, at } = await server();
    expect(await a.client.look(at)).toMatchObject({ state: "new" });
    await a.client.claim(at, code, a.me);
    const { link } = await a.client.invite("full"), read = b.client.readLink(link);
    expect(b.sent).toEqual([]);
    if (!read.ok) throw new Error("link");
    await b.client.connect(read.server, read.code.text, b.me);
    await settle(a, b);
    expect(b.cards()).toEqual(["one"]);
    expect(b.seen.some((x) => x.syncing) && !b.seen.at(-1)!.syncing).toBe(true);
    expect(await refused(b.client.claim(at, code, b.me))).toBe("already_connected");
    await b.client.disconnect();
    expect([b.secret, b.book, b.cards()]).toEqual([undefined, undefined, ["one"]]);
    const before = b.sent.length;
    await b.client.sync();
    expect([b.sent.length, (await a.client.devices()).length]).toEqual([before, 1]);
  });

  it("finishes a claim whose answer got lost, also after the app was closed", async () => {
    const { code, at } = await server(), a = new App(), other = new App();
    expect(await refused(a.client.claim(at, setup().text, a.me))).toBe("not_allowed");
    expect(a.secret).toBeUndefined();
    a.cut = (_, p) => (p === "/claim" ? "after" : undefined);
    expect(await refused(a.client.claim(at, code, a.me))).toBe("no_network");
    a.open();
    expect(await a.client.status()).toMatchObject({ connection: "none", unfinished: "claim" });
    a.cut = () => undefined;
    await a.client.claim(at, code, a.me);
    expect(await a.settle()).toMatchObject({ codeToWrite: true, newCodeNeeded: false });
    expect(await a.client.devices()).toHaveLength(1);
    // The code on paper works, and the app forgets it.
    const paper = (await a.client.recoveryCode())!;
    await a.client.codeWritten();
    expect([await a.client.recoveryCode(), a.secret!.includes(paper)]).toEqual([undefined, false]);
    a.d.card("d", "one");
    await a.settle();
    await other.client.recover(at, paper, other.me);
    await other.settle();
    expect(other.cards()).toEqual(["one"]);
    expect(await refused(new App().client.claim(at, code, a.me))).toBe("already_set_up");
  });
});

describe("two and three devices", () => {
  it("have the same cards, answers, reviews, settings and pictures", async () => {
    const { apps: [a, b, c] } = await family(3);
    const card = a.d.card("work", "from a"), ex = a.d.situation("meeting");
    const file = withPicture(a, "with a picture", picture(7)), big = withPicture(b, "with a large one", picture(3, 1_300_000));
    a.d.answer(ex, "I need one more week.");
    b.d.card("work", "from b");
    b.d.setMeta("focus", "email");
    await settle(a, b, c);
    a.d.now += 60_000;
    a.d.review(card, 3);
    b.d.now += 120_000;
    b.d.review(card, 1);
    c.d.removeCard(c.d.list<Card>("cards").find((x) => x.front === "from b")!.id);
    await settle(a, b, c);
    expect(b.all()).toEqual(a.all());
    expect(c.all()).toEqual(a.all());
    expect([a.cards(), a.d.list("reviews").length, c.answers(), c.d.meta("focus")]).toEqual([["from a", "with a large one", "with a picture"], 2, ["I need one more week."], "email"]);
    for (const x of [a, b, c]) expect([x.files.get(file), x.files.get(big)]).toEqual([picture(7), picture(3, 1_300_000)]);
    // Nothing new: three questions and no package.
    const before = a.sent.length;
    await a.client.sync();
    expect(a.sent.slice(before).map((r) => r.method)).toEqual(["GET", "GET", "GET"]);
  });

  it("lose nothing when requests and answers get lost at any point", async () => {
    for (const seed of SEEDS) {
      const rand: Rand = randomFrom(seed), { s, apps } = await family(3), made: string[] = [], said: string[] = [];
      const flaky = () => { const x = rand(); return x < 0.15 ? "before" as const : x < 0.3 ? "after" as const : undefined; };
      for (const a of apps) a.cut = flaky;
      for (let i = 0; i < 24; i++) {
        const a = apps[Math.floor(rand() * 3)], what = rand();
        a.d.now += 1000 * i;
        if (what < 0.5) { made.push(`card ${i}`); a.d.card("d", `card ${i}`); }
        else if (what < 0.75) { said.push(`answer ${i}`); a.d.answer(a.d.situation(`s ${i}`), `answer ${i}`); }
        else { made.push(`photo ${i}`); withPicture(a, `photo ${i}`, picture(i + 2)); }
        if (rand() < 0.3) a.open();
        await a.client.sync();
      }
      for (const a of apps) a.cut = () => undefined;
      // A file that was not there yet is asked for again after an hour.
      await settle(...apps);
      for (const a of apps) a.d.now += 3 * 3_600_000;
      await settle(...apps);
      for (const a of apps) {
        expect([a.cards(), a.answers()], `seed ${seed}`).toEqual([made.sort(), said.sort()]);
        expect(a.all()).toEqual(apps[0].all());
        expect(new Map([...a.files].sort())).toEqual(new Map([...apps[0].files].sort()));
        expect((await a.client.status()).conflicts).toBe(0);
      }
      expect(s.logs.join()).not.toContain("card");
    }
  });

  it("sees what another device sent between reading and sending", async () => {
    const { apps: [a, b] } = await family(2);
    a.d.card("d", "from a");
    b.d.card("d", "from b");
    a.meanwhile = async (m) => {
      if (m !== "PUT") return;
      a.meanwhile = undefined;
      await b.settle();
    };
    await a.settle();
    expect(a.cards()).toEqual(["from a"]);
    await a.settle();
    expect(a.cards()).toEqual(["from a", "from b"]);
  });

  it("keeps the text that lost until the learner has seen it", async () => {
    const { apps: [a, b] } = await family(2), id = a.d.card("d", "one");
    await settle(a, b);
    a.d.now += 1000;
    a.d.edit(id, { back: "from a" });
    b.d.now += 2000;
    b.d.edit(id, { back: "from b" });
    await settle(a, b, a);
    expect([a.d.row<Card>("cards", id)!.back, b.d.row<Card>("cards", id)!.back]).toEqual(["from b", "from b"]);
    const told = [a, b].filter((x) => x.book!.conflicts.length);
    expect(told).toHaveLength(1);
    expect(JSON.stringify(await told[0].client.conflicts())).toContain("from a");
    await told[0].client.conflictsSeen();
    expect(await told[0].client.sync()).toMatchObject({ conflicts: 0 });
  });

  it("sends a repeated package once, with the same records under the same id", async () => {
    const { apps: [a, b] } = await family(2);
    a.d.card("d", "first");
    a.cut = (m, p) => (m === "PUT" && p.startsWith("/packages/") ? "after" : undefined);
    expect(await a.client.sync()).toMatchObject({ problem: "no_network" });
    a.d.card("d", "second");
    a.cut = () => undefined;
    a.open();
    await settle(a, b);
    const ids = a.sent.filter((r) => r.method === "PUT").map((r) => r.url);
    expect([ids.length, new Set(ids).size, b.cards()]).toEqual([3, 2, ["first", "second"]]);
  });
});

describe("removing, restarting, recovering", () => {
  it("a removed device keeps its data and work, and has them when it joins again", async () => {
    const { at, apps: [a, b] } = await family(2);
    const id = a.d.card("d", "shared"), gone = a.d.card("d", "deleted later");
    await settle(a, b);
    await a.client.removeDevice((await a.client.devices()).find((d) => !d.current)!.id);
    b.d.card("d", "offline work");
    expect(await b.client.sync()).toMatchObject({ connection: "removed", problem: "not_connected" });
    expect([b.secret, b.cards()]).toEqual([undefined, ["deleted later", "offline work", "shared"]]);
    const before = b.sent.length;
    expect(await b.client.sync()).toMatchObject({ connection: "removed" });
    expect(b.sent.length).toBe(before);
    b.d.now += 1000;
    b.d.edit(id, { back: "changed offline" });
    b.d.removeCard(gone);
    await b.client.connect(at, (await a.client.invite("full")).code, b.me);
    await settle(b, a);
    expect(a.cards()).toEqual(["offline work", "shared"]);
    expect(a.d.row<Card>("cards", id)!.back).toBe("changed offline");
    expect(a.all()).toEqual(b.all());
  });

  it("locks a stolen device out, and restarts with new keys, also when the answer gets lost", async () => {
    const { at, apps: [a, thief, c] } = await family(3), old = (await a.client.recoveryCode())!;
    a.d.card("d", "mine");
    const file = withPicture(a, "photo", picture(5));
    await settle(a, thief, c);
    const key = JSON.parse(a.secret!).on.key as string;
    // The thief changes the recovery code. The others notice and warn.
    await thief.client.newRecoveryCode();
    const his = (await thief.client.recoveryCode())!;
    expect(await a.client.sync()).toMatchObject({ newCodeNeeded: true });
    expect(await refused(a.client.invite("full"))).toBe("new_code_needed");
    const list = await a.client.lockOut([(await a.client.devices()).find((d) => d.name === thief.me.name)!.id]);
    expect(list.map((d) => d.name)).toEqual([a.me.name, c.me.name]);
    expect(await a.client.sync()).toMatchObject({ newCodeNeeded: false, codeToWrite: true });
    expect(await thief.client.sync()).toMatchObject({ connection: "removed" });
    for (const code of [old, his]) expect(await refused(new App().client.recover(at, code, a.me))).toBe("not_allowed");

    // Something only the server has: ask first.
    c.d.card("d", "only on c");
    await c.settle();
    expect(await a.client.restart()).toMatchObject({ safe: false, packages: [expect.any(Number)] });
    await a.settle();
    a.cut = (_, p) => (p === "/restart" ? "after" : undefined);
    expect(await refused(a.client.restart())).toBe("no_network");
    a.open();
    a.cut = () => undefined;
    expect(await a.client.status()).toMatchObject({ unfinished: "restart" });
    await a.settle();
    expect(await a.client.devices()).toHaveLength(1);
    expect(JSON.parse(a.secret!).on.key).not.toBe(key);
    // The other own device joins again with a new code, and everything is there.
    expect(await c.client.sync()).toMatchObject({ connection: "removed" });
    await c.client.connect(at, (await a.client.invite("full")).code, c.me);
    await settle(c, a);
    expect([a.cards(), c.cards()]).toEqual([["mine", "only on c", "photo"], ["mine", "only on c", "photo"]]);
    const fresh = new App();
    await fresh.client.recover(at, (await a.client.recoveryCode())!, fresh.me);
    await fresh.settle();
    expect([fresh.cards(), fresh.files.get(file)]).toEqual([a.cards(), picture(5)]);
  });

  it("a restart that never arrived deletes nothing later, and only the button sends it again", async () => {
    const { s, at, apps: [a, b] } = await family(2), extension = await words(s, a), key = JSON.parse(a.secret!).on.key as string;
    a.d.card("d", "one");
    await settle(a, b);
    a.cut = (_, p) => (p === "/restart" ? "before" : undefined);
    expect(await refused(a.client.restart())).toBe("no_network");
    a.cut = () => undefined;
    const next = JSON.parse(a.secret!).next.key as string;
    // Newer work of the others.
    b.d.card("d", "two");
    await b.settle();
    await extension.add("reluctantly");
    // A button shows no other work, so it must not restart either.
    expect(await a.client.devices()).toHaveLength(3);
    expect(await a.client.restart()).toMatchObject({ safe: false });
    await a.settle();
    expect(await a.client.status()).toMatchObject({ connection: "connected", unfinished: "restart" });
    await settle(b, a);
    for (const x of [a, b]) expect(x.d.list<Card>("cards").map((c) => c.back || c.front).sort()).toHaveLength(3);
    expect(a.sent.filter((r) => r.url.endsWith("/restart"))).toHaveLength(0);
    expect(JSON.parse(a.secret!)).toMatchObject({ on: { key }, next: { key: next } });

    expect(await a.client.restart()).toBeUndefined();
    await a.settle();
    expect(JSON.parse(a.secret!).on.key).toBe(next);
    expect(await a.client.status()).not.toHaveProperty("unfinished");
    expect(await b.client.sync()).toMatchObject({ connection: "removed" });
    const fresh = new App();
    await fresh.client.recover(at, (await a.client.recoveryCode())!, fresh.me);
    await fresh.settle();
    expect(fresh.cards()).toEqual(a.cards());
  });

  it("keeps the new keys when a restart or a claim arrives twice, or late", async () => {
    const { code, at } = await server(), a = new App();
    a.cut = (_, p) => (p === "/claim" || p === "/restart" ? "twice" : undefined);
    await a.client.claim(at, code, a.me);
    expect(await a.client.devices()).toHaveLength(1);
    a.d.card("d", "one");
    await a.settle();
    expect(await a.client.restart()).toBeUndefined();
    await a.settle();
    expect(await a.client.devices()).toHaveLength(1);

    // It arrives in the middle of the next sync, after that had asked for it.
    await a.settle();
    a.cut = (_, p) => (p === "/restart" ? "before" : undefined);
    expect(await refused(a.client.restart())).toBe("no_network");
    a.cut = () => undefined;
    const { on, next: { vaultId, recoveryProof, recoveryBody } } = JSON.parse(a.secret!);
    a.meanwhile = async (_, p) => {
      if (p !== "/words") return;
      a.meanwhile = undefined;
      expect((await running.at(-1)!.ask("/restart", { method: "POST", token: on.token, vault: on.vaultId, json: { vaultId, recoveryProof, recoveryBody } })).status).toBe(200);
    };
    await a.settle();
    expect(JSON.parse(a.secret!).on.vaultId).toBe(vaultId);

    const fresh = new App();
    await fresh.client.recover(at, (await a.client.recoveryCode())!, fresh.me);
    await fresh.settle();
    expect(fresh.cards()).toEqual(["one"]);
  });

  it("codeIsMine keeps a new recovery code that nobody has seen", async () => {
    const { apps: [a] } = await family(1);
    await a.client.codeWritten();
    a.cut = (_, p) => (p === "/restart" ? "after" : undefined);
    expect(await refused(a.client.restart())).toBe("no_network");
    a.cut = () => undefined;
    // This press finds out that the restart had worked.
    await a.client.codeIsMine();
    expect(await a.client.recoveryCode()).toBeTruthy();
    expect(await a.client.status()).toMatchObject({ connection: "connected", codeToWrite: true, newCodeNeeded: false });
  });

  it("keeps the new keys while nobody can say whether the restart worked", async () => {
    const { apps: [a] } = await family(1);
    a.d.card("d", "one");
    await a.settle();
    a.cut = (_, p) => (p === "/restart" ? "after" : p === "/recover" ? "before" : undefined);
    expect(await refused(a.client.restart())).toBe("no_network");
    for (let i = 0; i < 2; i++) expect(await a.client.sync()).toMatchObject({ problem: "no_network", connection: "connected", unfinished: "restart" });
    a.cut = () => undefined;
    await a.settle();
    expect(await a.client.devices()).toHaveLength(1);
  });

  it("after the server was emptied, claims it again and sends everything", async () => {
    const { at, code, apps: [a, b] } = await family(2);
    a.d.card("d", "one");
    await settle(a, b);
    await a.client.empty(at, code);
    expect(await a.client.sync()).toMatchObject({ connection: "removed" });
    await a.client.claim(at, code, a.me);
    await a.settle();
    await b.client.sync();
    await b.client.connect(at, (await a.client.invite("full")).code, b.me);
    await b.settle();
    expect(b.cards()).toEqual(["one"]);
  });
});

describe("when something is wrong here", () => {
  it("asks before a large delete, and sends nothing until the answer", async () => {
    const { apps: [a, b] } = await family(2);
    for (let i = 0; i < 8; i++) a.d.card("d", `card ${i}`);
    await settle(a, b);
    const lost = () => { b.d.rows = {}; };
    lost();
    const question = asked(await b.client.sync());
    expect(question.cards).toEqual({ gone: 8, of: 8 });
    expect(b.sent.filter((r) => r.method === "PUT")).toHaveLength(0);
    // An answer to another question does not count.
    expect(asked(await b.client.answer({ question: { cards: { gone: 1, of: 8 } }, choice: "delete" }))).toEqual(question);
    // What others send meanwhile is not skipped.
    a.d.card("d", "card 8");
    await a.settle();
    expect(asked(await b.client.sync())).toEqual(question);
    expect(await b.client.answer({ question, choice: "restore" })).toMatchObject({ question: undefined });
    expect([b.cards().length, b.content]).toEqual([9, 1]);
    lost();
    await b.client.answer({ question: asked(await b.client.sync()), choice: "delete" });
    await settle(b, a);
    expect(a.cards()).toEqual([]);
  });

  it("takes a new device id after a restore from a system backup, and loses no work of either time", async () => {
    const { apps: [a, b] } = await family(2);
    a.d.card("d", "before");
    await settle(a, b);
    const saved = clone({ rows: a.d.rows, book: a.book }), device = JSON.parse(a.secret!).on.device;
    a.d.card("d", "after the backup");
    await settle(a, b);
    // The database is old again. The secrets are still the newest.
    [a.d.rows, a.book] = [saved.rows, saved.book];
    a.open();
    a.d.card("d", "after the restore");
    await settle(a, b);
    expect(JSON.parse(a.secret!).on.device).not.toBe(device);
    expect(a.cards()).toEqual(["after the backup", "after the restore", "before"]);
    expect(b.all()).toEqual(a.all());
  });

  it("does not connect by itself with keys that a deleted app left behind", async () => {
    const { apps: [a] } = await family(1), again = new App();
    again.secret = a.secret;
    expect(await again.client.sync()).toMatchObject({ connection: "none" });
    expect(again.sent).toEqual([]);
  });

  it("sends everything again to a server that knows less, once a day", async () => {
    const { s, apps: [a, b] } = await family(2);
    a.d.card("d", "one");
    await a.settle();
    const { on } = JSON.parse(a.secret!), { items } = (await s.ask("/packages", { token: on.token, vault: on.vaultId })).json as { items: { seq: number }[] };
    // As if this device had seen more than the server has now.
    a.book!.seen = items[0].seq + 50;
    a.d.card("d", "two");
    await settle(a, b);
    expect([b.cards(), a.book!.seen < 50, !!a.book!.startedOver]).toEqual([["one", "two"], true, true]);
    a.book!.seen = 999;
    await a.client.sync();
    expect(a.book!.due).toBe(true);
    a.d.now += 86_400_000;
    await a.settle();
    expect(a.book!.due).toBe(false);
  });

  it("notes a package it cannot open and goes on, and stops for a newer app", async () => {
    const { s, apps: [a, b] } = await family(2), { on } = JSON.parse(a.secret!), key = new Uint8Array(Buffer.from(on.key, "base64url")) as DataKey;
    const put = (id: string, body: Uint8Array<ArrayBuffer>) => s.ask(`/packages/${id}`, { method: "PUT", token: on.token, vault: on.vaultId, body });
    await put("bad", new Uint8Array(100).fill(1));
    const newer = await lockPackage(crypto, key, on.vaultId, "newer", []);
    newer[0] = 2;
    await put("newer", newer);
    a.d.card("d", "one");
    await settle(a, b);
    expect([b.cards(), (await b.client.status()).unreadable]).toEqual([["one"], 2]);
    b.version = "2";
    b.open();
    await b.settle();
    expect((await b.client.status()).unreadable).toBe(2);
    await put("later", await lockPackage(crypto, key, on.vaultId, "later", [{ format: 99 }]));
    const seen = b.book!.seen;
    expect(await b.client.sync()).toMatchObject({ problem: "update_app" });
    expect(b.book!.seen).toBe(seen);
  });

  it("waits for the next day after the daily limit, and says when the network is gone", async () => {
    const { apps: [a] } = await family(1), real = globalThis.fetch;
    try {
      globalThis.fetch = async () => Response.json({ error: "daily_limit" }, { status: 429 });
      expect(await a.client.sync()).toMatchObject({ problem: "daily_limit", retryAt: "2026-01-02T00:00:00.000Z" });
      const before = a.sent.length;
      await a.client.sync();
      expect(a.sent.length).toBe(before);
      a.d.now += 86_400_000;
      globalThis.fetch = async () => new Response("<h1>Sign in to the hotel</h1>");
      expect(await a.client.sync()).toMatchObject({ problem: "server_busy", connection: "connected" });
      globalThis.fetch = async () => { throw new TypeError("offline"); };
      expect(await a.client.sync()).toMatchObject({ problem: "no_network" });
    } finally {
      globalThis.fetch = real;
    }
    await a.settle();
  });

  it("goes on with an upload that was cut, and repairs one that does not open", async () => {
    const { s, apps: [a, b] } = await family(2), data = picture(3, 2_500_000);
    const id = withPicture(a, "photo", data), odd = withPicture(a, "not a picture", "data:text/html;base64,AAAA");
    let parts = 0;
    a.cut = (m, p) => (m === "PUT" && p.startsWith("/files/") && ++parts === 2 ? "before" : undefined);
    expect(await a.client.sync()).toMatchObject({ problem: "no_network" });
    a.cut = () => undefined;
    // Somebody else's version of part 2.
    const { on } = JSON.parse(a.secret!);
    await s.ask(`/files/${id}/2?of=3`, { method: "PUT", token: on.token, vault: on.vaultId, body: new Uint8Array(1024 * 1024) });
    expect(await a.settle()).toMatchObject({ filesOnlyHere: 1 });
    await b.settle();
    expect([b.files.get(id) === data, b.files.has(odd)]).toEqual([true, false]);
  });
});

it("on a nearly full server cards still travel, and on a full one work stays here", async () => {
  const { apps: [a, b] } = await family(2, { MAX_BYTES: "51100000" }), { apps: [c] } = await family(1, { MAX_BYTES: "1100000" });
  const id = withPicture(a, "photo", picture(4));
  await settle(a, b);
  expect(await a.client.status()).toMatchObject({ storage: "no_files", problem: undefined });
  expect([b.cards(), b.files.has(id)]).toEqual([["photo"], false]);
  c.d.card("d", "one");
  expect(await c.client.sync()).toMatchObject({ storage: "full", problem: "server_full", connection: "connected", waiting: 2 });
  expect(c.cards()).toEqual(["one"]);
});

describe("joining a backup file", () => {
  const backup = () => {
    const old = new App(), media = withPicture(old, "from the file", picture(9));
    return { media, dump: { format: "lingos-backup" as const, version: 4, exportedAt: "", data: { ...clone(old.d.rows), media: [{ id: media, data: old.files.get(media)! } satisfies Media] as never } } };
  };

  it("brings it to every device, also when only the sending fails", async () => {
    const { apps: [a, b] } = await family(2), { media, dump } = backup();
    a.d.card("d", "here");
    await settle(a, b);
    a.cut = (m) => (m === "PUT" ? "before" : undefined);
    expect(await a.client.addBackup(dump)).toBeUndefined();
    expect(await a.client.status()).toMatchObject({ problem: "no_network" });
    expect(a.cards()).toEqual(["from the file", "here"]);
    a.cut = () => undefined;
    await settle(a, b);
    expect([b.cards(), b.files.get(media)]).toEqual([["from the file", "here"], picture(9)]);
  });

  it("says so when it was not joined", async () => {
    const { dump } = backup(), alone = new App(), { apps: [a] } = await family(1), real = globalThis.fetch;
    expect(await refused(alone.client.addBackup(dump))).toBe("not_connected");
    a.cut = () => "before";
    expect(await refused(a.client.addBackup(dump))).toBe("no_network");
    a.cut = () => undefined;
    try {
      globalThis.fetch = async () => Response.json({ error: "daily_limit" }, { status: 429 });
      for (let i = 0; i < 2; i++) expect(await refused(a.client.addBackup(dump))).toBe("daily_limit");
    } finally {
      globalThis.fetch = real;
    }
    expect([alone.cards(), a.cards()]).toEqual([[], []]);
  });

  it("gives the question back, and joins it with the answer", async () => {
    for (const choice of ["restore", "delete"] as const) {
      const { apps: [a] } = await family(1), { dump } = backup();
      for (let i = 0; i < 8; i++) a.d.card("d", `card ${i}`);
      await a.settle();
      a.d.rows = {};
      const question = (await a.client.addBackup(dump))!;
      expect(question.cards).toEqual({ gone: 8, of: 8 });
      expect(a.cards()).toEqual([]);
      expect(await a.client.addBackup(dump, { question: { cards: { gone: 1, of: 8 } }, choice })).toEqual(question);
      expect(await a.client.addBackup(dump, { question, choice })).toBeUndefined();
      expect(a.cards()).toHaveLength(choice === "restore" ? 9 : 1);
      expect(a.cards()).toContain("from the file");
    }
  });
});

/** The extension, connected by `a`. */
async function words(s: Server, a: App) {
  const { code } = await a.client.invite("words"), read = readCode("connect_words", code);
  if (!read.ok) throw new Error("code");
  const e = (await s.ask("/connect", { method: "POST", json: { inviteId: await inviteId(crypto, read.code), device: { name: "Chrome", kind: "extension" } } })).json as { token: string; vaultId: string; body: string };
  const key = await openInvite(crypto, read.code, e.vaultId, e.body);
  const add = async (headword: string, id = newId(crypto)) => {
    const word: NewWord = { headword, fa: "معنی", addedAt: "2026-12-28T10:00:00.000Z" };
    expect((await s.ask("/words", { method: "POST", token: e.token, json: { id, body: await lockWord(crypto, key, e.vaultId, id, word) } })).result).toBe("ok");
    return id;
  };
  const waiting = async () => ((await s.ask("/words", { token: JSON.parse(a.secret!).on.token, vault: e.vaultId })).json as { items: unknown[] }).items.length;
  return { add, waiting };
}

it("keeps a word on a full server until its card is there", async () => {
  const { s, apps: [a, b] } = await family(2, { MAX_BYTES: "4000000" }), { add, waiting } = await words(s, a), { on } = JSON.parse(a.secret!);
  await add("reluctantly");
  const junk = async (id: string, size: number, replaces = "") =>
    (await s.ask(`/packages/${id}${replaces}`, { method: "PUT", token: on.token, vault: on.vaultId, body: new Uint8Array(size).fill(1) })).result;
  let n = 0;
  while ((await junk(`junk${n}`, 500_000)) === "ok") n++;
  expect(n).toBeGreaterThan(0);
  expect(await a.client.sync()).toMatchObject({ problem: "server_full", storage: "full" });
  expect([a.d.list("cards").length, await waiting()]).toEqual([1, 1]);
  const { items } = (await s.ask("/packages", { token: on.token, vault: on.vaultId })).json as { items: { seq: number }[] };
  expect(await junk("small", 100, `?replaces=${items.map((p) => p.seq).join()}`)).toBe("ok");
  await settle(a, b);
  expect([b.d.list("cards").length, await waiting()]).toEqual([1, 0]);
});

it("makes one card from a word of the extension, and never brings back a deleted one", async () => {
  const { s, apps: [a, b] } = await family(2), { add, waiting } = await words(s, a);
  const id = await add("reluctantly");
  // The package with the card does not arrive, so the word stays on the server.
  a.cut = (m, p) => (m === "PUT" && p.startsWith("/packages/") ? "before" : undefined);
  await a.client.sync();
  expect(await waiting()).toBe(1);
  a.cut = () => undefined;
  await settle(b, a);
  expect(await waiting()).toBe(0);
  for (const x of [a, b]) expect(x.d.list<Card>("cards").map((c) => [c.back, x.d.row<{ id: string; name: string }>("decks", c.deckId)!.name])).toEqual([["reluctantly", "از وب"]]);
  a.d.removeCard(a.d.list<Card>("cards")[0].id);
  await a.settle();
  await add("reluctantly", id);
  await settle(b, a);
  expect([a.cards(), b.cards(), await waiting()]).toEqual([[], [], 0]);
});

it("joins many small packages into one, and a new device still gets everything", async () => {
  const { s, at, apps: [a, b] } = await family(2), { on } = JSON.parse(a.secret!);
  for (let i = 0; i < 5; i++) {
    a.d.card("d", `card ${i}`);
    await a.settle();
  }
  // The same package again and again, under new ids.
  const list = async () => ((await s.ask("/packages", { token: on.token, vault: on.vaultId })).json as { items: { seq: number }[] }).items;
  const key = new Uint8Array(Buffer.from(on.key, "base64url")) as DataKey, records = a.book!.state!.records.slice(0, 2);
  for (let i = 0; i < 200; i++) await s.ask(`/packages/x${i}`, { method: "PUT", token: on.token, vault: on.vaultId, body: await lockPackage(crypto, key, on.vaultId, `x${i}`, records) });
  await a.settle();
  expect((await list()).length).toBeLessThan(10);
  const c = new App();
  await c.client.connect(at, (await a.client.invite("full")).code, c.me);
  await settle(b, c, a);
  expect([b.cards().length, c.cards().length]).toEqual([5, 5]);
}, 120_000);

it("nothing readable, no key and no AI key leaves the device or is on the server", async () => {
  const { s, code, apps: [a, b] } = await family(2);
  const text = "Could you walk me through the invoice", fa = "می‌توانی فاکتور را توضیح بدهی", answer = "I would like one more week please", ai = "sk-test-not-a-real-key-0001", inFile = "a very private sound", deck = "پروژهٔ محرمانه";
  a.d.card(deck, text, fa);
  a.d.answer(a.d.situation("a private situation"), answer);
  a.d.say("a private chat message");
  a.d.setMeta("ownAi", { key: ai });
  withPicture(a, "sound", `data:audio/mp4;base64,${Buffer.from(inFile.repeat(5000)).toString("base64")}`);
  const paper = (await a.client.recoveryCode())!;
  await settle(a, b);
  await a.client.newRecoveryCode();
  expect(await a.client.restart()).toBeUndefined();
  await a.settle();
  expect(b.answers()).toEqual([answer]);
  expect(JSON.stringify([b.d.rows, b.book])).not.toContain(ai);

  const secrets = { text, fa, answer, ai, inFile, deck, situation: "a private situation", chat: "a private chat message", paper, "new code": (await a.client.recoveryCode())!, "key of b": JSON.parse(b.secret!).on.key as string, "key of a": JSON.parse(a.secret!).on.key as string };
  const wire = Buffer.concat([a, b].flatMap((x) => x.sent.flatMap((r) => [Buffer.from(`${r.method} ${r.url} ${JSON.stringify(r.headers)}\n`), Buffer.from(r.body), Buffer.from("\n")])));
  const live = s.files();
  running.splice(running.indexOf(s), 1);
  const places = { wire, live, closed: await s.stop(), logs: Buffer.from(s.logs.join("\n")), statuses: Buffer.from(JSON.stringify([...a.seen, ...b.seen])) };
  expect(wire.includes(code) && wire.includes(JSON.parse(a.secret!).on.token) && live.includes(a.me.name)).toBe(true);
  for (const [name, secret] of Object.entries(secrets)) for (const [form, needle] of forms(secret)) for (const [where, data] of Object.entries(places)) expect(data.includes(needle), `${name} as ${form} in ${where}`).toBe(false);
}, 120_000);
