import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  Answers, API, BOX_EXTRA, dropsWord, FILE_PART, findRoute, inviteId, lockRecovery, lockWord, MAX_DEVICES, MAX_INVITES, MAX_WORDS_EACH, mayUse, newCode, newCodeNeeded, newId, newVaultId, openFile, openInvite, openPackage, openRecovery, openWord, openWordsKey,
  prepareFile, recoveryProof, ROUTES, storedHash, type Bytes,
} from "@lingos/core/src/sync-box";
import { VECTORS } from "@lingos/core/src/sync-box/vectors";
import { claim, claimBody, connect, crypto, invite, lockAll, patient, phone, send, setup, start, type Owner, type Server } from "./server";

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const running: Server[] = [];
const fresh = async (bindings: Record<string, string>) => {
  const s = await start(bindings);
  running.push(s);
  return s;
};
const ready = async (more: Record<string, string> = {}) => {
  const code = setup(), s = await fresh({ SETUP_CODE: code.text, ...more });
  return { s, code, o: await claim(s, code) };
};
afterAll(async () => void (await Promise.all(running.map((s) => s.stop()))));

const state = async (s: Server) => Answers.status.parse((await s.ask("/status")).json).state;
const me = async (s: Server, o: Owner) => Answers.me.parse((await s.ask("/me", o)).json);
const list = async (s: Server, o: Owner, after = 0) => Answers.packages.parse((await s.ask(`/packages?after=${after}`, o)).json);

describe("claiming (acceptance test 5)", () => {
  it("lets one of many claims at once win, and only its device works", async () => {
    const code = setup(), s = await fresh({ SETUP_CODE: code.text });
    expect(await state(s)).toBe("new");
    const bodies = await Promise.all(Array.from({ length: 12 }, () => claimBody(code.text)));
    const got = await Promise.all(bodies.map((b) => s.ask("/claim", { method: "POST", json: b.json })));
    expect(got.map((g) => g.result).sort()).toEqual([...Array(11).fill("already_set_up"), "ok"]);
    const won = got.findIndex((g) => g.result === "ok");
    const { token } = Answers.claim.parse(got[won].json);
    expect(await me(s, { token, vault: bodies[won].vault } as Owner)).toMatchObject({ devices: [{ name: phone.name, role: "full", current: true }], recoveryVersion: 1 });
    expect(await state(s)).toBe("ready");
  });
  it("never takes a wrong, short, missing or other kind of code", async () => {
    const code = setup(), s = await fresh({ SETUP_CODE: `  ${code.text.toLowerCase()} ` });
    const other = setup().text, recovery = newCode(crypto, "recovery").text;
    const { json } = await claimBody(code.text);
    for (const [wrong, why] of [[other, "not_allowed"], [recovery, "not_allowed"], ["x".repeat(40), "not_allowed"], [code.text.slice(0, -1), "not_allowed"], [code.text.slice(0, 12), "invalid"], ["", "invalid"], [undefined, "invalid"]])
      expect((await s.ask("/claim", { method: "POST", json: { ...json, setupCode: wrong } })).result, String(wrong?.length)).toBe(why);
    expect(await state(s)).toBe("new");
    expect((await s.ask("/claim", { method: "POST", json })).result).toBe("ok");
  });
  it("stays closed without a real setup code in the settings", async () => {
    for (const bindings of [{}, { SETUP_CODE: "" }, { SETUP_CODE: "a long password that somebody made up" }, { SETUP_CODE: newCode(crypto, "recovery").text }, { SETUP_CODE: VECTORS.codes.setup }] as Record<string, string>[]) {
      const s = await fresh(bindings);
      expect(await state(s)).toBe("no_code");
      for (const typed of [bindings.SETUP_CODE || "x".repeat(40), setup().text]) {
        expect((await s.ask("/claim", { method: "POST", json: (await claimBody(typed)).json })).result).toBe("not_allowed");
        expect((await s.ask("/empty", { method: "POST", json: { setupCode: typed } })).result).toBe("not_allowed");
      }
    }
  });
});

describe("connecting (acceptance test 6)", () => {
  let s: Server, o: Owner;
  beforeAll(async () => void ({ s, o } = await ready()));
  const use = (id: string) => s.ask("/connect", { method: "POST", json: { inviteId: id, device: { name: "Laptop", kind: "web" } } });

  it("takes a code once, also when two devices use it together", async () => {
    const i = await invite(s, o, "full");
    const got = await Promise.all([use(i.id), use(i.id), use(i.id)]);
    expect(got.map((g) => g.result).sort()).toEqual(["already_used", "already_used", "ok"]);
    expect(Answers.used.parse(got.find((g) => g.result === "already_used")!.json).by).toBe("Laptop");
    const answer = Answers.connect.parse(got.find((g) => g.result === "ok")!.json);
    expect(await openInvite(crypto, i.code as never, answer.vaultId, answer.body)).toEqual(o.key);
    expect((await me(s, { ...o, token: answer.token })).devices).toHaveLength(2);
  });
  it("refuses a code after ten minutes, and forgets the locked key", async () => {
    const [a, b] = [await invite(s, o, "full"), await invite(s, o, "full")];
    s.pass(10 * MINUTE - 5_000);
    expect((await use(a.id)).result).toBe("ok");
    s.pass(5_000);
    expect((await use(b.id)).result).toBe("expired");
    await me(s, o);
    s.pass(DAY);
    await me(s, o);
    expect((await use(b.id)).result).toBe("missing");
  });
  it("refuses a made-up code, and a hash of an id in place of the id", async () => {
    const i = await invite(s, o, "full");
    expect((await use(await storedHash(crypto, "token", "x"))).result).toBe("missing");
    expect((await use(i.invite.inviteHash)).result).toBe("missing");
  });
  it("refuses a device over the limit, but never the recovery code", async () => {
    const { s, o } = await ready();
    const all = [];
    for (let i = 1; i < MAX_DEVICES; i++) all.push(await connect(s, o, "full"));
    const i = await invite(s, o, "full"), ask = () => s.ask("/connect", { method: "POST", json: { inviteId: i.id, device: phone } });
    expect((await ask()).result).toBe("too_many");
    s.pass(DAY);
    for (const token of [o.token, ...all.slice(1).map((a) => a.token)]) await me(s, { ...o, token });
    expect((await s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, o.recovery), device: phone } })).result).toBe("ok");
    expect((await s.ask("/me", { ...o, token: all[0].token })).result).toBe("not_connected");
    expect((await me(s, o)).devices).toHaveLength(MAX_DEVICES);
  });
  it("keeps the owner when a thief filled the list and the recovery code is used", async () => {
    const { s, o } = await ready(), thief: { token: string }[] = [];
    // The same day, so the day alone does not decide.
    for (let i = 1; i < MAX_DEVICES; i++) thief.push(await connect(s, { ...o, token: thief[0]?.token ?? o.token }, "full"));
    const got = await s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, o.recovery), device: phone } });
    expect(Answers.recover.parse(got.json).recoveryVersion).toBe(1);
    expect((await s.ask("/me", o)).result).toBe("ok");
    expect((await s.ask("/me", { ...o, token: thief.at(-1)!.token })).result).toBe("not_connected");
  });
  it("lets one device have 20 open codes, and does not take them from the others", async () => {
    const { s, o } = await ready(), other = await connect(s, o, "full");
    for (let i = 0; i < MAX_INVITES; i++) await invite(s, o, "full");
    await expect(invite(s, o, "full")).rejects.toThrow("too_many");
    await invite(s, { ...o, token: other.token }, "full");
    s.pass(10 * MINUTE);
    await invite(s, o, "full");
  });
  it("lets a device that joins later notice a thief's new recovery code, whenever the invite was made", async () => {
    for (const when of ["before", "after"]) {
      const { s, o } = await ready(), thief = await connect(s, o, "full"), known = 1;
      const made = async (from: number, token = o.token) => s.ask("/recovery", { ...o, token, method: "PUT", json: { from, ...(await lockRecovery(crypto, newCode(crypto, "recovery"), o.vault, o.key)) } });
      const early = await invite(s, o, "full", known);
      expect((await made(1, thief.token)).result).toBe("ok");
      const now = (await me(s, o)).recoveryVersion;
      expect(newCodeNeeded(known, now)).toBe(true);
      const { id } = when === "before" ? early : await invite(s, o, "full", known);
      const joined = Answers.connect.parse((await s.ask("/connect", { method: "POST", json: { inviteId: id, device: phone } })).json);
      expect([when, joined.recoveryVersion, newCodeNeeded(joined.recoveryVersion, now)]).toEqual([when, 1, true]);
      // The owner makes a new code: with the number of the server, not the known one.
      expect((await made(known)).result).toBe("vault_changed");
      const mine = Answers.recovery.parse((await made(now)).json).recoveryVersion;
      expect(newCodeNeeded(mine, (await me(s, o)).recoveryVersion)).toBe(false);
      // The other device still asks until this person confirms the new code there.
      expect(newCodeNeeded(joined.recoveryVersion, mine)).toBe(true);
    }
  });
  it("brings the data back when a thief restarts first", async () => {
    const { s, o, code } = await ready(), thief = await connect(s, o, "full"), theirs = await claimBody("");
    await send(s, o, [{ a: 1 }]);
    expect((await s.ask("/restart", { ...o, token: thief.token, method: "POST", json: theirs.send })).result).toBe("ok");
    expect((await s.ask("/me", o)).result).toBe("not_connected");
    expect((await s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, o.recovery), device: phone } })).result).toBe("not_allowed");
    expect((await s.ask("/empty", { method: "POST", json: { setupCode: code.text } })).status).toBe(204);
    const again = await claim(s, code);
    expect((await send(s, again, [{ a: 1 }])).result).toBe("ok");
    expect((await s.ask("/me", { ...o, vault: theirs.vault, token: thief.token })).result).toBe("not_connected");
  });
  it("drops the open codes of a removed device", async () => {
    const thief = await connect(s, o, "full");
    const i = await invite(s, { ...o, token: thief.token }, "full");
    const id = (await me(s, { ...o, token: thief.token })).deviceId;
    const next = newCode(crypto, "recovery");
    await s.ask("/recovery", { ...o, token: thief.token, method: "PUT", json: { from: 1, ...(await lockRecovery(crypto, next, o.vault, o.key)) } });
    const removed = Answers.removed.parse((await s.ask(`/devices/${id}`, { ...o, method: "DELETE" })).json);
    expect(removed.devices.map((d) => d.id)).not.toContain(id);
    expect(newCodeNeeded(1, removed.recoveryVersion)).toBe(true);
    expect((await use(i.id)).result).toBe("missing");
  });
});

describe("who may do what (acceptance test 7)", () => {
  let s: Server, o: Owner, words: Awaited<ReturnType<typeof connect>>;
  beforeAll(async () => {
    ({ s, o } = await ready());
    words = await connect(s, o, "words");
    await send(s, o, [{ a: 1 }]);
  });
  const closed = ROUTES.filter((r) => r.access !== "open");
  const at = (path: string) => path.replace(":id", "1").replace(":part", "1");
  const body = (method: string) => (method === "GET" || method === "DELETE" ? {} : { json: {} });

  it.each(closed.filter((r) => !mayUse("words", r)))("an extension may not $method $path", async (r) => {
    for (const vault of [o.vault, undefined]) expect((await s.ask(at(r.path), { method: r.method, token: words.token, vault, ...body(r.method) })).result).toBe("not_allowed");
  });
  it("leaves an extension exactly two routes", () => {
    expect(closed.filter((r) => mayUse("words", r)).map((r) => `${r.method} ${r.path}`)).toEqual(["DELETE /me", "POST /words"]);
  });
  it.each(closed)("nobody may $method $path without a token, or with a wrong one", async (r) => {
    for (const token of [undefined, "x", newId(crypto), words.token.slice(0, 42) + (words.token.endsWith("A") ? "B" : "A"), await storedHash(crypto, "token", o.token)])
      expect((await s.ask(at(r.path), { method: r.method, token, vault: o.vault, ...body(r.method) })).result).toBe("not_connected");
  });
  it.each(closed.filter((r) => r.access === "full"))("a full device of another vault may not $method $path", async (r) => {
    for (const vault of [undefined, newVaultId(crypto)]) expect((await s.ask(at(r.path), { method: r.method, token: o.token, vault, ...body(r.method) })).result).toBe("vault_changed");
  });
  it("a full device cannot add a word as an extension", async () => {
    expect((await s.ask("/words", { method: "POST", ...o, json: {} })).result).toBe("not_allowed");
  });
  it("changed nothing in all these tries", async () => {
    expect(await me(s, o)).toMatchObject({ packages: 1, devices: [{}, {}] });
  });
  it("knows no other route, and leaves the rest to the web app", async () => {
    for (const [method, where] of [["GET", "/"], ["GET", "/claim"], ["PATCH", "/me"], ["GET", "/files/a/b"], ["GET", "/api/sync/v2/status"], ["POST", "/me"]]) expect((await s.ask(where === "/" ? `${API}/` : where, { method, ...o })).result).toBe("missing");
    expect(new TextDecoder().decode((await s.ask("/api/content")).bytes)).toBe("the web app");
  });
  it("answers other origins without cookies, and is never cached", async () => {
    const pre = await s.ask("/packages/x", { method: "OPTIONS" });
    expect(pre.status).toBe(204);
    for (const h of [pre.headers, (await s.ask("/status")).headers, (await s.ask("/me")).headers]) {
      expect(h.get("access-control-allow-origin")).toBe("*");
      expect(h.get("access-control-allow-credentials")).toBeNull();
      expect(h.get("cache-control")).toBe("no-store");
    }
  });
});

describe("packages", () => {
  let s: Server, o: Owner;
  beforeAll(async () => void ({ s, o } = await ready()));

  it("come back in order and unchanged, and sending twice changes nothing", async () => {
    const a = await send(s, o, [{ card: "salt" }]), again = await send(s, o, [{ card: "other" }], "", a.id), b = await send(s, o, [{ card: "tea" }]);
    expect([a.json, again.json]).toEqual([{ seq: a.seq, stored: true }, { seq: a.seq, stored: false }]);
    const { items, more, last } = await list(s, o);
    expect([items.map((i) => i.id), more, last]).toEqual([[a.id, b.id], false, b.seq]);
    expect((await list(s, o, a.seq)).items.map((i) => i.id)).toEqual([b.id]);
    const got = await s.ask(`/packages/${a.seq}`, o);
    expect(got.bytes.length).toBe(items[0].bytes);
    expect(await openPackage(crypto, o.key, o.vault, a.id, got.bytes)).toEqual([{ card: "salt" }]);
  });
  it("are tidied in one step: two devices tidy together, one wins and nothing is lost", async () => {
    const before = (await list(s, o)).items.map((i) => i.seq);
    const got = await Promise.all([1, 2, 3].map((n) => send(s, o, [{ joined: n }], before.join())));
    expect(got.map((g) => g.result).sort()).toEqual(["missing", "missing", "ok"]);
    expect((await list(s, o)).items.map((i) => i.seq)).toEqual([got.find((g) => g.result === "ok")!.seq]);
    // One that is gone stops the rest, and the ones that are still there stay.
    const [now] = (await list(s, o)).items;
    expect((await send(s, o, [], `${now.seq},${before[0]}`)).result).toBe("missing");
    expect((await list(s, o)).items).toEqual([now]);
    expect((await s.ask(`/packages/${before[0]}`, o)).result).toBe("missing");
  });
  it("refuse a wrong or too large request", async () => {
    const put = (where: string, n: number, headers?: Record<string, string>) => s.ask(where, { ...o, method: "PUT", body: new Uint8Array(n), headers });
    expect((await put("/packages/x", 1024 * 1024 + 1)).result).toBe("too_large");
    expect((await put("/packages/x", BOX_EXTRA - 1)).result).toBe("invalid");
    for (const r of ["a", "1,", "-1", "1;2"]) expect((await put(`/packages/x?replaces=${r}`, 100)).result).toBe("invalid");
    for (const r of ["a", "-1", "1e3"]) expect((await s.ask(`/packages?after=${r}`, o)).result).toBe("invalid");
    expect((await s.ask("/packages/x", o)).result).toBe("missing");
    expect((await s.ask("/invites", { ...o, method: "POST", body: new TextEncoder().encode("{") })).result).toBe("invalid");
    expect((await s.ask("/invites", { ...o, method: "POST", body: new Uint8Array(5000) })).result).toBe("too_large");
  });
  it("refuse a body without a length that is too large", async () => {
    const send = (n: number) =>
      patient(new URL(`${API}/packages/stream${n}`, s.url), () => ({
        method: "PUT", headers: { authorization: `Bearer ${o.token}`, "x-lingos-vault": o.vault }, duplex: "half",
        body: new ReadableStream({ start: (c) => { for (let i = 0; i < n; i++) c.enqueue(new Uint8Array(512 * 1024)); c.close(); } }),
      }) as RequestInit).then((r) => r.status);
    expect([await send(2), await send(3)]).toEqual([201, 413]);
  });
  it("are listed 200 at a time", async () => {
    const { s, o } = await ready();
    for (let i = 0; i < 205; i += 41) await Promise.all(Array.from({ length: 41 }, () => send(s, o, [])));
    const first = await list(s, o), rest = await list(s, o, first.items.at(-1)!.seq);
    expect([first.items.length, first.more, rest.items.length, rest.more]).toEqual([200, true, 5, false]);
  });
});

describe("files in parts", () => {
  let s: Server, o: Owner;
  beforeAll(async () => void ({ s, o } = await ready()));
  const put = (id: string, n: number, of: number, body: Bytes) => s.ask(`/files/${id}/${n}?of=${of}`, { ...o, method: "PUT", body });
  const file = `data:audio/mp4;base64,${randomBytes(2 * FILE_PART + 5).toString("base64")}`;

  it("go on after a break, on another device, and show only when complete", async () => {
    const [a, b, c] = await lockAll(o, "photo", file), other = await connect(s, o, "full");
    expect((await s.ask("/files/photo", o)).result).toBe("missing");
    expect(Answers.file.parse((await put("photo", 3, 3, c)).json)).toEqual({ of: 3, missing: [1, 2] });
    expect((await put("photo", 1, 3, a)).json).toEqual({ of: 3, missing: [2] });
    expect((await put("photo", 1, 3, a)).json).toEqual({ of: 3, missing: [2] });
    for (const n of [1, 2, 3]) expect((await s.ask(`/files/photo/${n}`, o)).result).toBe("missing");
    expect((await s.ask("/files/photo", { ...o, token: other.token })).json).toEqual({ of: 3, missing: [2] });
    expect((await s.ask("/files/photo/2?of=3", { method: "PUT", vault: o.vault, token: other.token, body: b })).json).toEqual({ of: 3, missing: [] });
    const parts = await Promise.all([1, 2, 3].map((n) => s.ask(`/files/photo/${n}`, o)));
    expect((await openFile(crypto, o.key, o.vault, "photo", parts.map((p) => p.bytes))) === file).toBe(true);
  });
  it("cannot be changed or half removed once complete", async () => {
    const before = (await s.ask("/files/photo/3", o)).bytes;
    expect((await put("photo", 3, 3, new Uint8Array(100))).json).toEqual({ of: 3, missing: [] });
    expect((await put("photo", 1, 1, new Uint8Array(100))).result).toBe("invalid");
    expect(Buffer.compare((await s.ask("/files/photo/3", o)).bytes, before)).toBe(0);
    for (let i = 0; i < 2; i++) expect((await s.ask("/files/photo", { ...o, method: "DELETE" })).status).toBe(204);
    expect((await s.ask("/files/photo", o)).result).toBe("missing");
  });
  it("refuse a cut-off part, a wrong number and a wrong total", async () => {
    const [a, , c] = await lockAll(o, "bad", file);
    expect((await put("bad", 1, 3, a.slice(0, -1))).result).toBe("invalid");
    for (const n of [20, BOX_EXTRA, BOX_EXTRA + 32]) expect((await put("bad", 3, 3, c.slice(0, n))).result).toBe("invalid");
    expect((await put("bad", 4, 3, c)).result).toBe("invalid");
    expect((await put("bad", 1, 9, a)).result).toBe("invalid");
    expect((await s.ask("/files/bad/1", { ...o, method: "PUT", body: a })).result).toBe("invalid");
    expect((await put("bad", 1, 3, new Uint8Array(1024 * 1024 + 1))).result).toBe("too_large");
    expect((await s.ask("/files/bad", o)).result).toBe("missing");
  });
  it("are forgotten also when the request that notices it is refused", async () => {
    const [a] = await lockAll(o, "left", file);
    await put("left", 1, 3, a);
    s.pass(8 * DAY);
    expect((await s.ask("/packages/none", o)).result).toBe("missing");
    // Back in time: had the refusal undone the tidying, the part would be here again.
    s.pass(-8 * DAY);
    expect((await s.ask("/files/left", o)).result).toBe("missing");
  });
  it("of another version under the same id are noticed, and one with the original repairs them", async () => {
    const [a, , c] = await lockAll(o, "mix", file), other = await lockAll(o, "mix", `data:audio/mp4;base64,${randomBytes(2 * FILE_PART + 5).toString("base64")}`);
    const all = async () => openFile(crypto, o.key, o.vault, "mix", (await Promise.all([1, 2, 3].map((n) => s.ask(`/files/mix/${n}`, o)))).map((p) => p.bytes));
    for (const [n, p] of [[1, a], [2, other[1]], [3, c]] as const) await put("mix", n, 3, p);
    await expect(all()).rejects.toMatchObject({ code: "damaged" });
    await s.ask("/files/mix", { ...o, method: "DELETE" });
    for (const [i, p] of (await lockAll(o, "mix", file)).entries()) await put("mix", i + 1, 3, p);
    expect((await all()) === file).toBe(true);
  });
  it("are forgotten when unfinished for seven days, and only then", async () => {
    const [a, b, c] = await lockAll(o, "slow", file);
    await put("slow", 1, 3, a);
    const used = (await me(s, o)).usedBytes;
    s.pass(6 * DAY);
    await put("slow", 2, 3, b);
    s.pass(6 * DAY);
    expect((await s.ask("/files/slow", o)).json).toEqual({ of: 3, missing: [3] });
    s.pass(DAY + MINUTE);
    expect((await s.ask("/files/slow", o)).result).toBe("missing");
    expect((await me(s, o)).usedBytes).toBeLessThan(used - 900_000);
    for (const [i, p] of [a, b, c].entries()) await put("slow", i + 1, 3, p);
    s.pass(400 * DAY);
    expect((await s.ask("/files/slow", o)).json).toEqual({ of: 3, missing: [] });
  });
});

describe("words from an extension", () => {
  const word = { headword: "thrifty", fa: "صرفه‌جو", addedAt: "2026-12-28T10:00:00.000Z" };

  it("reach a full device, also after the extension was removed", async () => {
    const { s, o } = await ready(), e = await connect(s, o, "words"), key = await openInvite(crypto, e.code as never, o.vault, e.body);
    const add = async (id: string) => s.ask("/words", { method: "POST", token: e.token, json: { id, body: await lockWord(crypto, key as never, o.vault, id, word) } });
    expect([(await add("w1")).status, (await add("w1")).status, (await add("w2")).status]).toEqual([201, 200, 201]);
    const id = (await me(s, o)).devices.find((d) => d.role === "words")!.id;
    await s.ask(`/devices/${id}`, { ...o, method: "DELETE" });
    expect((await add("w3")).result).toBe("not_connected");
    const { keys, items } = Answers.words.parse((await s.ask("/words", o)).json);
    expect(items.map((i) => i.id)).toEqual(["w1", "w2"]);
    const opened = await openWordsKey(crypto, o.key, o.vault, keys[0].inviteHash, keys[0].body);
    expect(await openWord(crypto, opened, o.vault, "w1", items[0].body)).toEqual(word);
    await s.ask("/words/w1", { ...o, method: "DELETE" });
    expect((await s.ask("/words", o)).json).toMatchObject({ keys: [{ deviceId: id }], items: [{ id: "w2" }] });
    await s.ask("/words/w2", { ...o, method: "DELETE" });
    expect((await s.ask("/words", o)).json).toEqual({ keys: [], items: [], more: false });
  });
  it("stop at 100 from one extension and 500 in all, and go on when some are read", async () => {
    const { s, o } = await ready(), all: { token: string }[] = [];
    for (let i = 0; i < 6; i++) all.push(await connect(s, o, "words"));
    const add = (n: number, id: string) => s.ask("/words", { method: "POST", token: all[n].token, json: { id, body: "AAAA" } }).then((g) => g.result);
    for (let n = 0; n < 5; n++) {
      expect(new Set(await Promise.all(Array.from({ length: MAX_WORDS_EACH }, (_, i) => add(n, `w${n}-${i}`))))).toEqual(new Set(["ok"]));
      expect(await add(n, "more")).toBe("server_full");
      // A full one leaves room for the others.
      if (n === 0) expect([await add(5, "x"), (await s.ask("/words/x", { ...o, method: "DELETE" })).status]).toEqual(["ok", 204]);
    }
    let seen = 0, after = 0;
    for (let more = true; more; ) {
      const page = Answers.words.parse((await s.ask(`/words?after=${after}`, o)).json);
      ({ more } = page);
      seen += page.items.length;
      after = page.items.at(-1)!.seq;
    }
    expect([seen, (await s.ask("/words?after=x", o)).result]).toEqual([500, "invalid"]);
    // Another extension can neither add over the common limit nor take an id that is in use.
    expect([await add(5, "new"), await add(5, "w0-5")]).toEqual(["server_full", "invalid"]);
    expect((await send(s, o, [{}])).result).toBe("ok");
    await s.ask("/words/w0-3", { ...o, method: "DELETE" });
    expect(await add(0, "more")).toBe("ok");
  });
  it("of a removed extension can all be cleared, also those that say they are newer", async () => {
    const { s, o } = await ready(), e = await connect(s, o, "words"), key = (await openInvite(crypto, e.code as never, o.vault, e.body)) as never;
    // Version 2 outside the lock.
    for (let i = 0; i < 3; i++) await s.ask("/words", { method: "POST", token: e.token, json: { id: `w${i}`, body: `Ag${"A".repeat(60)}` } });
    const clear = async () => {
      // Words first, devices second: an extension connected in between would look removed.
      const { items } = Answers.words.parse((await s.ask("/words", o)).json);
      const here = new Set((await me(s, o)).devices.map((d) => d.id));
      for (const w of items)
        await openWord(crypto, key, o.vault, w.id, w.body).catch(async (err) => {
          if (dropsWord(err, !here.has(w.deviceId))) await s.ask(`/words/${w.id}`, { ...o, method: "DELETE" });
        });
      return Answers.words.parse((await s.ask("/words", o)).json);
    };
    expect((await clear()).items).toHaveLength(3);
    await s.ask(`/devices/${(await me(s, o)).devices.find((d) => d.role === "words")!.id}`, { ...o, method: "DELETE" });
    expect(await clear()).toEqual({ keys: [], items: [], more: false });
  });
});

describe("removing, recovering and starting again (acceptance test 10)", () => {
  it("a removed device gets 401 at once, and the data stays", async () => {
    const { s, o } = await ready(), other = await connect(s, o, "full"), theirs = { ...o, token: other.token };
    await send(s, theirs, [{ a: 1 }]);
    await s.ask(`/devices/${(await me(s, theirs)).deviceId}`, { ...o, method: "DELETE" });
    expect([(await send(s, theirs, [])).result, (await s.ask("/me", theirs)).status]).toEqual(["not_connected", 401]);
    expect(await me(s, o)).toMatchObject({ packages: 1, devices: [{ current: true }] });
    expect((await s.ask("/devices/nobody", { ...o, method: "DELETE" })).result).toBe("missing");
  });
  it("a device removed during an upload saves nothing", async () => {
    const { s, o } = await ready(), other = await connect(s, o, "full"), id = (await me(s, { ...o, token: other.token })).deviceId;
    let go = () => {};
    const wait = new Promise<void>((r) => (go = r));
    const upload = fetch(new URL(`${API}/packages/late`, s.url), {
      method: "PUT", headers: { authorization: `Bearer ${other.token}`, "x-lingos-vault": o.vault }, duplex: "half",
      body: new ReadableStream({ async start(c) { c.enqueue(new Uint8Array(1000)); await wait; c.enqueue(new Uint8Array(1000)); c.close(); } }),
    } as RequestInit);
    await new Promise((r) => setTimeout(r, 200));
    await s.ask(`/devices/${id}`, { ...o, method: "DELETE" });
    go();
    expect((await upload).status).toBe(401);
    expect((await me(s, o)).packages).toBe(0);
  });
  it("the recovery code opens the key, and an old code stops when a new one is made", async () => {
    const { s, o } = await ready(), use = async (c: Owner["recovery"]) => s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, c), device: phone } });
    const got = Answers.recover.parse((await use(o.recovery)).json);
    expect(await openRecovery(crypto, o.recovery, got.vaultId, got.recoveryBody)).toEqual(o.key);
    const next = newCode(crypto, "recovery");
    const json = { from: 1, ...(await lockRecovery(crypto, next, o.vault, o.key)) };
    const both = await Promise.all([1, 2].map(() => s.ask("/recovery", { ...o, method: "PUT", json })));
    expect(both.map((g) => g.result).sort()).toEqual(["ok", "vault_changed"]);
    expect([(await use(o.recovery)).result, (await use(next)).result, (await use(newCode(crypto, "recovery"))).result]).toEqual(["not_allowed", "ok", "not_allowed"]);
  });
  it("many wrong codes from a stranger lock nobody out", async () => {
    const { s, o, code } = await ready();
    const wrong = Array.from({ length: 60 }, async (_, i) =>
      i % 3 === 0 ? s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, newCode(crypto, "recovery")), device: phone } })
        : i % 3 === 1 ? s.ask("/empty", { method: "POST", json: { setupCode: setup().text } })
          : s.ask("/connect", { method: "POST", json: { inviteId: await inviteId(crypto, newCode(crypto, "connect_full")), device: phone } }));
    expect((await Promise.all(wrong)).every((g) => g.result === "not_allowed" || g.result === "missing")).toBe(true);
    expect((await s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, o.recovery), device: phone } })).result).toBe("ok");
    expect((await s.ask("/empty", { method: "POST", json: { setupCode: code.text } })).status).toBe(204);
  });
  it("after a restart old devices send nothing until they connect again", async () => {
    const { s, o } = await ready(), old = await connect(s, o, "full"), e = await connect(s, o, "words");
    await send(s, o, [{ a: 1 }]);
    await s.ask("/files/f/1?of=1", { ...o, method: "PUT", body: (await lockAll(o, "f", "data:image/png;base64,AQID"))[0] });
    const open = await invite(s, o, "full"), seq = (await list(s, o)).items[0].seq;
    const next = await claimBody("");
    const restart = (json: object) => s.ask("/restart", { ...o, method: "POST", json });
    expect((await restart({ ...next.send, vaultId: o.vault })).result).toBe("invalid");
    expect((await restart({ ...next.send, recoveryProof: await recoveryProof(crypto, o.recovery) })).result).toBe("invalid");
    expect((await me(s, o)).packages).toBe(1);
    const { token, recoveryVersion } = Answers.restart.parse((await restart(next.send)).json);
    expect(recoveryVersion).toBe(2);
    const now = { ...o, token, vault: next.vault, key: next.key };
    expect(await me(s, now)).toMatchObject({ packages: 0, devices: [{ current: true }] });
    // This device, with what it knew before; the other device; the extension; an open code; the old recovery code.
    expect((await send(s, o, [{ old: 1 }])).result).toBe("not_connected");
    expect((await s.ask("/me", { ...now, token: o.token })).result).toBe("not_connected");
    expect((await s.ask("/me", { ...now, vault: o.vault })).result).toBe("vault_changed");
    expect((await send(s, { ...o, token: old.token }, [{ old: 1 }])).result).toBe("not_connected");
    expect((await s.ask("/words", { method: "POST", token: e.token, json: { id: "w", body: "AAAA" } })).result).toBe("not_connected");
    expect((await s.ask("/connect", { method: "POST", json: { inviteId: open.id, device: phone } })).result).toBe("missing");
    expect((await s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, o.recovery), device: phone } })).result).toBe("not_allowed");
    expect((await s.ask("/files/f", now)).result).toBe("missing");
    const again = await connect(s, now, "full"), sent = await send(s, { ...now, token: again.token }, [{ fresh: 1 }]);
    expect(sent.result).toBe("ok");
    // When the answer got lost, the new recovery code brings a token.
    expect((await s.ask("/recover", { method: "POST", json: { recoveryProof: await recoveryProof(crypto, next.recovery), device: phone } })).result).toBe("ok");
    // Numbers are never used twice, so a device that remembers one misses nothing.
    expect(sent.seq).toBeGreaterThan(seq);
  });
  it("emptying, from a device or with the setup code, leaves nothing", async () => {
    for (const how of ["data", "code"]) {
      const { s, o, code } = await ready();
      await send(s, o, [{ a: 1 }]);
      const got = how === "data" ? await s.ask("/data", { ...o, method: "DELETE" }) : await s.ask("/empty", { method: "POST", json: { setupCode: code.text } });
      expect(got.status).toBe(204);
      expect([(await s.ask("/me", o)).result, await state(s)]).toEqual(["not_connected", "new"]);
      const next = await claim(s, code);
      expect(await me(s, next)).toMatchObject({ packages: 0, devices: [{}] });
    }
  });
  it("keeps its limit between 0 and 950 MB, whatever the setting says", async () => {
    for (const [set, max] of [["5000000", 5e6], ["2000000000", 95e7], ["-5", 9e8], ["0", 9e8], ["much", 9e8], ["", 9e8]] as const) {
      const { s, o } = await ready({ MAX_BYTES: set });
      expect((await me(s, o)).maxBytes, set).toBe(max);
    }
  });
  it("writes the day a device was seen, not each time", async () => {
    const { s, o } = await ready(), seen = async () => (await me(s, o)).devices[0].lastSeen;
    const first = await seen();
    expect(await seen()).toBe(first);
    s.pass(DAY);
    const second = await seen();
    expect(second > first).toBe(true);
    s.pass(1);
    expect(await seen()).toBe(second);
  });
});

describe("limits (acceptance test 12)", () => {
  it("stops files first, then packages, keeps everything, and tidying makes room", async () => {
    const { s, o } = await ready({ MAX_BYTES: "56000000" }), box = new Uint8Array(randomBytes(1024 * 1024));
    const put = (where: string) => s.ask(where, { ...o, method: "PUT", body: box }).then((g) => g.result);
    let files = 0, packages = 0;
    while ((await put(`/files/f${files}/1?of=1`)) === "ok") files++;
    expect(files).toBeGreaterThan(2);
    expect((await me(s, o)).usedBytes).toBeLessThan(6_000_000);
    while ((await put(`/packages/p${packages}`)) === "ok") packages++;
    expect(packages).toBeGreaterThan(44);
    const full = await me(s, o);
    expect([await put("/files/z/1?of=1"), await put("/packages/z"), full.packages, full.usedBytes < 56_000_000]).toEqual(["server_full", "server_full", packages, true]);
    expect((await s.ask("/files/f0/1", o)).bytes.length).toBe(box.length);
    // Joining two into one works on a full server, and frees space for the next.
    const [a, b, c] = (await list(s, o)).items;
    expect((await send(s, o, [{ joined: true }], `${a.seq},${b.seq},${c.seq}`)).result).toBe("ok");
    expect(await put("/packages/z")).toBe("ok");
    await s.ask("/files/f0", { ...o, method: "DELETE" });
    expect((await me(s, o)).usedBytes).toBeLessThan(full.usedBytes);
  });
  it("calls the daily limit by its name, and every other failure busy", async () => {
    const { s, o } = await ready(), fail = (text: string, how = "throw") => s.ask("/me", { ...o, headers: { [`x-test-${how}`]: text } });
    for (const text of ["Exceeded allowed duration in Durable Objects free tier.", "Exceeded allowed rows written in Durable Objects free tier."]) expect(await fail(text)).toMatchObject({ status: 429, result: "daily_limit" });
    expect((await fail("Network connection lost.")).result).toBe("server_busy");
    const got = await fail(`secret ${o.token}`, "break");
    expect([got.status, got.json]).toEqual([503, { error: "server_busy" }]);
    expect((await fail("database or disk is full: SQLITE_FULL", "break")).result).toBe("server_full");
    expect((await me(s, o)).devices).toHaveLength(1);
  });
});

describe("what the server keeps (acceptance test 8)", () => {
  it("holds no key, code, token or sentence, in storage or in logs", async () => {
    const { s, o, code } = await ready(), full = await connect(s, o, "full"), e = await connect(s, o, "words"), unused = await invite(s, o, "full");
    const text = "Could you walk me through the invoice", fa = "می‌توانی فاکتور را برایم توضیح بدهی", inFile = "a very private sound", word = { headword: "reluctantly", fa: "با اکراه", addedAt: "2026-12-28T10:00:00.000Z" };
    await send(s, o, [{ text, fa }]);
    const file = `data:audio/mp4;base64,${Buffer.from(inFile.repeat(60_000)).toString("base64")}`;
    for (const [i, p] of (await lockAll(o, "sound", file)).entries()) await s.ask(`/files/sound/${i + 1}?of=2`, { ...o, method: "PUT", body: p });
    const wordsKey = await openInvite(crypto, e.code as never, o.vault, e.body);
    expect((await s.ask("/words", { method: "POST", token: e.token, json: { id: "w", body: await lockWord(crypto, wordsKey as never, o.vault, "w", word) } })).result).toBe("ok");
    const proof = await recoveryProof(crypto, o.recovery);
    const back = Answers.recover.parse((await s.ask("/recover", { method: "POST", json: { recoveryProof: proof, device: phone } })).json);
    const next = newCode(crypto, "recovery"), nextProof = await recoveryProof(crypto, next);
    await s.ask("/recovery", { ...o, method: "PUT", json: { from: 1, ...(await lockRecovery(crypto, next, o.vault, o.key)) } });
    // Requests that go wrong, because errors like to quote what they were given.
    await s.ask("/claim", { method: "POST", json: { ...(await claimBody(code.text)).json, text } });
    await s.ask("/invites", { ...o, method: "POST", body: new TextEncoder().encode(`{"x":"${text}"`) });
    expect((await s.ask("/me", { ...o, headers: { "x-test-break": `${text} ${o.token} ${code.text}` } })).json).toEqual({ error: "server_busy" });
    await s.ask("/words", { method: "POST", token: e.token, json: { id: "w", body: text } });

    const secrets: Record<string, string | Uint8Array> = {
      "data key": o.key, "words key": wordsKey, "first token": o.token, "second token": full.token, "extension token": e.token, "recovered token": back.token,
      "recovery proof": proof, "new proof": nextProof, "invite id": full.inviteId, "open invite id": unused.id, "fingerprint of a file": (await prepareFile(crypto, file)).print, sentence: text, persian: fa, "in a file": inFile, headword: word.headword, meaning: word.fa,
    };
    for (const [name, c] of Object.entries({ setup: code, recovery: o.recovery, "new recovery": next, connect: full.code, extension: e.code, open: unused.code })) {
      secrets[`${name} code`] = c.text;
      secrets[`${name} code, only letters`] = c.secret;
    }
    // While it runs, and again after it was closed properly.
    const live = s.files();
    running.splice(running.indexOf(s), 1);
    const places: Record<string, Buffer> = { live, closed: await s.stop(), logs: Buffer.from(s.logs.join("\n")) };

    // The search itself must work: what the server may know is found.
    const vault = o.vault, tokenHash = await storedHash(crypto, "token", o.token);
    for (const known of [vault, tokenHash, phone.name]) for (const where of ["live", "closed"]) expect(places[where].includes(known), `${known} in ${where}`).toBe(true);
    for (const [name, secret] of Object.entries(secrets)) for (const [form, needle] of forms(secret)) for (const [where, data] of Object.entries(places)) expect(data.includes(needle), `${name} as ${form} in ${where}`).toBe(false);
  });
});

it("the search above finds a secret in every form and at every place", () => {
  for (const secret of ["Could you walk me", "می‌توانی", new Uint8Array(randomBytes(32)), "abcd"]) {
    const raw = Buffer.from(secret as never), all = forms(secret);
    for (const before of [0, 1, 2, 3]) for (const after of [0, 1, 2]) {
      const data = Buffer.concat([Buffer.alloc(before, 7), raw, Buffer.alloc(after, 9)]);
      for (const text of [data.toString("base64"), data.toString("base64url"), data.toString("hex"), data.toString("hex").toUpperCase()]) expect(all.some(([, needle]) => needle.length > 2 && Buffer.from(text).includes(needle)), `${before} ${after} ${text}`).toBe(true);
    }
  }
});

/** The text or bytes themselves, and as hex and base64 at each of the three positions base64 can start at. */
function forms(secret: string | Uint8Array): [string, Buffer][] {
  const raw = Buffer.from(secret as never), all: [string, Buffer][] = [["plain", raw], ["hex", Buffer.from(raw.toString("hex"))], ["HEX", Buffer.from(raw.toString("hex").toUpperCase())]];
  if (typeof secret === "string" && /^[A-Za-z0-9_-]{43}$/.test(secret)) all.push(["its bytes", Buffer.from(secret, "base64url")]);
  for (const kind of ["base64", "base64url"] as const)
    for (const shift of [0, 1, 2]) {
      const text = Buffer.concat([Buffer.alloc(shift), raw]).toString(kind).replace(/=+$/, "");
      all.push([`${kind} ${shift}`, Buffer.from(text.slice(shift ? shift + 1 : 0, raw.length % 3 || shift ? -1 : undefined))]);
    }
  return all;
}
