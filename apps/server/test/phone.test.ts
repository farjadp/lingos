import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_CONTENT, fetchNetwork, parseBackup, SyncClient, TABLES } from "@lingos/core";
import * as data from "../../mobile/src/lib/data";
import { sqliteDriver } from "../../mobile/src/lib/sqlite-driver";
import { Store } from "../../mobile/src/lib/store";
import { syncDb } from "../../mobile/src/lib/sync-db";
import { nodeSql } from "../../mobile/src/lib/testing";
import { crypto, forms, setup, start, type Server } from "./server";

/** The storage of the phone app, on real SQLite files, with the real client and server. Not a test of a phone. */

const running: Server[] = [], folder = mkdtempSync(path.join(tmpdir(), "lingos-phone-"));
afterAll(async () => {
  for (const s of running) await s.stop();
  rmSync(folder, { recursive: true, force: true });
});
let count = 0;
class Phone {
  file = path.join(folder, `${++count}.db`);
  secret?: string;
  cut: (method: string, path: string) => "before" | "after" | undefined = () => undefined;
  sent = 0;
  me = { name: `phone ${count}`, kind: "ios" as const };
  s!: Store;
  ctl!: { failOn: string };
  client!: SyncClient;
  /** Opens the app. Only what is in the file and in the secure storage is there. */
  async open(content = false): Promise<this> {
    const { sql, ctl } = nodeSql(this.file), network = fetchNetwork();
    this.ctl = ctl;
    this.s = await Store.open(await sqliteDriver(sql));
    if (content) await data.startContent(this.s);
    this.client = new SyncClient({
      db: syncDb(this.s), crypto, app: "1", wordsDeck: "از وب", now: () => new Date(),
      secrets: { read: async () => this.secret, write: async (t) => void (this.secret = t), clear: async () => void (this.secret = undefined) },
      network: async (r) => {
        const how = this.cut(r.method, new URL(r.url).pathname);
        if (how === "before") throw new Error("cut");
        this.sent++;
        const got = await network(r);
        if (how === "after") throw new Error("cut");
        return got;
      },
    });
    return this;
  }
  card = (front: string, media?: { id: string; data: string }) =>
    data.saveCards(this.s, { name: "کار" }, [{ front, back: "back", ...(media && { media: [{ id: media.id, side: "front" as const }] }) }], {}, media ? [media] : []);
  find = (front: string) => this.s.all("cards").find((c) => c.front === front);
  mine = () => this.s.all("cards").filter((c) => c.source === "manual").map((c) => c.front).sort();
}
/** With the log next to it, where SQLite keeps the newest rows. */
const databaseOf = (p: Phone) => Buffer.concat(readdirSync(folder).filter((f) => f.startsWith(path.basename(p.file))).map((f) => readFileSync(path.join(folder, f))));
const settle = async (...phones: Phone[]) => {
  for (let i = 0; i < 2; i++) for (const p of phones) await p.client.sync();
  for (const p of phones) expect(await p.client.status()).toMatchObject({ connection: "connected", waiting: 0, problem: undefined, question: undefined });
};
async function pair(content = false) {
  const code = setup(), s = await start({ SETUP_CODE: code.text });
  running.push(s);
  const [a, b] = [await new Phone().open(content), await new Phone().open(content)];
  await a.client.claim(s.url.origin, code.text, a.me);
  await b.client.connect(s.url.origin, (await a.client.invite("full")).code, b.me);
  return { a, b, s };
}
const picture = (n: number, size = 3000) => ({
  id: `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`, data: `data:image/png;base64,${Buffer.from(Array.from({ length: size }, (_, i) => (i * n) % 251)).toString("base64")}`,
});

describe("the phone's storage", () => {
  it("carries a card, a review, a picture and a delete both ways", async () => {
    const { a, b } = await pair(true), pa = picture(7), pb = picture(3, 900_000);
    await a.card("from a", pa);
    await b.card("from b", pb);
    await settle(a, b);
    for (const p of [a, b]) expect([p.mine(), p.s.get("media", pa.id)?.data === pa.data, p.s.get("media", pb.id)?.data === pb.data]).toEqual([["from a", "from b"], true, true]);
    const c = b.find("from a")!;
    expect(await data.recordReview(b.s, c.id, 3, c.due)).toBe(true);
    await settle(b, a);
    expect([a.s.all("reviews"), a.find("from a")]).toEqual([b.s.all("reviews"), b.find("from a")]);
    await data.removeCard(a.s, c.id);
    await data.removeCard(b.s, b.find("from b")!.id);
    await settle(a, b);
    // The pictures go with their cards, on the other phone too.
    for (const p of [a, b]) expect([p.mine(), p.s.all("reviews"), p.s.all("media")]).toEqual([[], [], []]);
  });

  it("works without a network, and joins both sides when it is back", async () => {
    const { a, b } = await pair();
    await settle(a, b);
    a.cut = () => "before";
    await a.card("on the plane");
    await b.card("at home");
    expect(await a.client.sync()).toMatchObject({ problem: "no_network", connection: "connected" });
    expect((await b.client.sync()).problem).toBeUndefined();
    a.cut = () => undefined;
    await settle(a, b);
    for (const p of [a, b]) expect(p.mine()).toEqual(["at home", "on the plane"]);
  });

  it("loses and doubles nothing when the app closes in the middle, or the phone is full", async () => {
    const { a, b } = await pair(), p = picture(5);
    await a.card("one", p);
    await b.card("two");
    await settle(b);
    // The package arrives, and the app closes before it knows.
    a.cut = (m, path) => (m === "PUT" && path.includes("/packages/") ? "after" : undefined);
    expect((await a.client.sync()).problem).toBe("no_network");
    a.cut = () => undefined;
    await a.open();
    await a.card("three");
    a.ctl.failOn = "INSERT";
    await a.client.sync().catch(() => {});
    a.ctl.failOn = "";
    await a.open();
    await settle(a, b);
    for (const x of [a, b]) expect([x.mine(), x.s.get("media", p.id)?.data === p.data]).toEqual([["one", "three", "two"], true]);
  });

  it("puts no key, token or recovery code in a backup or in the database", async () => {
    const { a } = await pair();
    await a.card("one");
    await a.client.sync();
    const s = JSON.parse(a.secret!), recovery = (await a.client.recoveryCode())!;
    const backup = Buffer.from(JSON.stringify(data.exportAll(a.s))), file = databaseOf(a);
    expect(file.includes("one")).toBe(true);
    for (const secret of [s.on.key, s.on.token, recovery, recovery.replaceAll("-", "")])
      for (const [how, form] of forms(secret)) expect([how, backup.includes(form), file.includes(form)]).toEqual([how, false, false]);
    expect(Object.keys(data.exportAll(a.s).data)).not.toContain("sync");
  });

  it("deletes everything here and nothing on the other phone", async () => {
    const { a, b } = await pair();
    await a.card("one");
    await settle(a, b);
    await a.client.disconnect();
    await data.wipeAll(a.s);
    const before = a.sent;
    await a.client.sync();
    expect([a.secret, a.s.all("sync"), a.mine(), a.sent]).toEqual([undefined, [], [], before]);
    await settle(b);
    expect([b.mine(), (await b.client.devices()).length]).toEqual([["one"], 1]);
  });

  it("leaves nothing of the learner behind after a delete, even when the book was still there", async () => {
    const { a } = await pair();
    await a.card("one");
    await a.client.sync();
    expect(a.s.all("sync")).toHaveLength(1);
    await data.wipeAll(a.s);
    expect(a.s.all("sync")).toEqual([]);
  });

  it("joins a backup with every phone", async () => {
    const { a, b } = await pair(), old = await new Phone().open(), p = picture(9);
    await old.card("from the file", p);
    await a.card("one");
    await settle(a, b);
    expect(await a.client.addBackup(parseBackup(JSON.stringify(data.exportAll(old.s))))).toMatchObject({ problem: undefined, question: undefined });
    await settle(a, b);
    for (const x of [a, b]) expect([x.mine(), x.s.get("media", p.id)?.data === p.data]).toEqual([["from the file", "one"], true]);
  });

  it("asks before a large delete, and brings the ready-made content back too", async () => {
    const { a, b } = await pair(true);
    for (let i = 0; i < 40; i++) await a.card(`card ${i}`);
    await settle(a, b);
    const ready = a.s.all("situations").length;
    expect(ready).toBe(DEFAULT_CONTENT.situation.length);
    // A fault emptied the tables.
    await a.s.mutate((tx) => { for (const t of TABLES) tx.clear(t); });
    const { question } = await a.client.sync();
    expect(question).toBeTruthy();
    await b.client.sync();
    expect(b.mine()).toHaveLength(40);
    await a.client.answer({ question: question!, choice: "restore" });
    await settle(a, b);
    for (const p of [a, b]) expect([p.mine().length, p.s.all("situations").length]).toEqual([40, ready]);
  });

  it("gets a new place after the phone was restored on another one", async () => {
    const { a, b } = await pair();
    await a.card("one");
    await settle(a, b);
    // The system backup carries the database and not the key.
    const c = new Phone();
    c.file = a.file;
    await c.open();
    expect(await c.client.sync()).toMatchObject({ connection: "none" });
    expect(c.sent).toBe(0);
    await c.card("on the new phone");
    await c.client.connect(JSON.parse(b.secret!).server, (await b.client.invite("full")).code, c.me);
    await settle(c, b);
    expect([JSON.parse(c.secret!).on.device === JSON.parse(a.secret!).on.device, b.mine(), c.mine()]).toEqual([false, ["on the new phone", "one"], ["on the new phone", "one"]]);
  });
});
