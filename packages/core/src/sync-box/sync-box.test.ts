import { describe, expect, it } from "vitest";
import {
  Answers, API, BOX_EXTRA, BoxError, checkVectors, connectLink, DEFAULT_MAX_BYTES, errorOf, ERRORS, FILE_PART, findRoute, fromBase64url, KEPT_FOR_PACKAGES, lockFilePart, MAX_BODY, maxBody, MAX_PARTS, nextDay, NOTICES, partCount, storageOf, lockPackage, lockRecovery, lockWord, MAX_FILE, MAX_PACKAGE,
  mayUse, newCode, newDataKey, newId, newInvite, newToken, newVaultId, NewWord, openFile, openInvite, openPackage, openRecovery, openWord, openWordsKey,
  readCode, readLink, readReplaces, readServer, Requests, ROUTES, splitRecords, storedHash, inviteId, toBase64url, utf8, webCrypto, type BoxCrypto, type BoxProblem, type CodeKind, type DataKey,
} from "./index";
import { VECTORS } from "./vectors";

const crypto = webCrypto();
const KINDS: CodeKind[] = ["setup", "recovery", "connect_full", "connect_words"];
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const problem = async (run: () => unknown): Promise<BoxProblem | "none"> => {
  try {
    await run();
    return "none";
  } catch (e) {
    if (e instanceof BoxError) return e.code;
    throw e;
  }
};
const vault = newVaultId(crypto), key = newDataKey(crypto);

describe("fixed values", () => {
  it("pass on this platform", async () => expect(await checkVectors(crypto)).toEqual([]));
  it("notice a platform that ignores the purpose, the tag or real randomness", async () => {
    const deaf: BoxCrypto = { ...crypto, encrypt: (k, iv, p) => crypto.encrypt(k, iv, p, utf8("")), decrypt: (k, iv, p) => crypto.decrypt(k, iv, p, utf8("")) };
    expect(await checkVectors(deaf)).toEqual(expect.arrayContaining(["lock package", "open package"]));
    const careless: BoxCrypto = { ...crypto, decrypt: async (k, iv, p, a) => crypto.decrypt(k, iv, p, a).catch(() => p) };
    expect((await checkVectors(careless)).length).toBeGreaterThan(50);
    expect(await checkVectors({ ...crypto, random: (n) => new Uint8Array(n) })).toContain("random");
    expect(await checkVectors({ ...crypto, random: (n) => Uint8Array.from({ length: n }, (_, i) => i) })).toContain("random");
  });
});

describe("codes", () => {
  it("come back however they are typed", () => {
    for (const kind of KINDS) {
      const code = newCode(crypto, kind);
      expect(code.text).toMatch(/^([0-9A-HJKMNP-TV-Z]{6}-){4}[0-9A-HJKMNP-TV-Z]{6}$/);
      const persian = code.text.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
      for (const typed of [code.text, code.text.toLowerCase(), code.text.replace(/-/g, " "), code.text.replace(/-/g, "–"), `\u200f ${code.text}\n`, persian, code.text.replace(/0/g, "o").replace(/1/g, "l")])
        expect(readCode(kind, typed)).toEqual({ ok: true, code });
    }
  });
  it("name the group of any single wrong letter and of any two swapped letters", () => {
    const { text } = newCode(crypto, "recovery");
    const s = text.replace(/-/g, "");
    for (let i = 0; i < 30; i++) {
      const group = Math.floor(i / 6);
      for (const c of LETTERS) if (c !== s[i]) expect(readCode("recovery", s.slice(0, i) + c + s.slice(i + 1))).toEqual({ ok: false, why: "typo", groups: [group + 1] });
      for (let j = i + 1; j < (group + 1) * 6; j++) {
        const t = [...s];
        [t[i], t[j]] = [t[j], t[i]];
        expect(readCode("recovery", t.join("")).ok).toBe(s[i] === s[j]);
      }
    }
  });
  it("notice groups in the wrong order, missing letters and letters that do not exist", () => {
    const g = newCode(crypto, "recovery").text.split("-");
    expect(readCode("recovery", [g[1], g[0], g[2], g[3], g[4]].join("-"))).toEqual({ ok: false, why: "typo", groups: [1, 2] });
    expect(readCode("recovery", g.slice(0, 4).join("-"))).toEqual({ ok: false, why: "length" });
    expect(readCode("recovery", " - ")).toEqual({ ok: false, why: "empty" });
    expect(readCode("recovery", [g[0], "UUUUUU", ...g.slice(2)].join("-"))).toEqual({ ok: false, why: "letters", groups: [2] });
    for (const bad of [undefined, null, 7, {}, "x".repeat(1e6)]) expect(readCode("recovery", bad)).toEqual({ ok: false, why: "length" });
  });
  it("say which other code was typed", () => {
    for (const a of KINDS) for (const b of KINDS) if (a !== b) expect(readCode(a, newCode(crypto, b).text)).toEqual({ ok: false, why: "other_kind", kind: b });
  });
  it("use every letter in every place, and never without real randomness", async () => {
    const seen = Array.from({ length: 25 }, () => new Set<string>());
    for (let i = 0; i < 1500; i++) [...newCode(crypto, "setup").secret].forEach((c, j) => seen[j].add(c));
    expect(seen.every((s) => s.size === 32)).toBe(true);
    expect(await problem(() => newCode({ ...crypto, random: (n) => new Uint8Array(n) }, "setup"))).toBe("no_crypto");
    expect(await problem(() => newCode({ ...crypto, random: () => new Uint8Array(3) }, "setup"))).toBe("no_crypto");
  });
});

describe("connection links", () => {
  const code = newCode(crypto, "connect_full"), server = "https://lingos.example.workers.dev";
  it("carry the address and the code", () => {
    expect(readLink("connect_full", ` ${connectLink(`${server}/`, code)}\n`)).toEqual({ ok: true, server, code });
    expect(readLink("connect_words", connectLink(server, code))).toEqual({ ok: false, why: "other_kind", kind: "connect_full" });
    expect(readLink("connect_full", connectLink(server, code).slice(0, -1))).toEqual({ ok: false, why: "length" });
  });
  it("accept only a plain https address", () => {
    expect(readServer("HTTPS://Lingos.Example.workers.dev/")).toBe(server);
    expect(readServer("http://localhost:8787")).toBe("http://localhost:8787");
    for (const bad of ["http://lingos.example.dev", "https://a.dev@evil.dev", "https://a.dev/path", "https://a.dev?x=1", "https://a.dev#x", "javascript:alert(1)", "https://localhost", "https://a..dev", "https://-a.dev", "http://localhost.evil.dev", "https://а.dev", "https://a.dev\nhttps://b.dev", "", null, "https://" + "a".repeat(400) + ".dev"])
      expect(readServer(bad)).toBeUndefined();
    const link = (to: string) => `lingos://connect?to=${to}&code=${code.text}`;
    expect(readLink("connect_full", link("%E0%A4%A"))).toEqual({ ok: false, why: "address" });
    expect(readLink("connect_full", link("http%3A%2F%2Fevil.dev"))).toEqual({ ok: false, why: "address" });
    for (const bad of [`${link("https%3A%2F%2Fa.dev")}&to=https%3A%2F%2Fevil.dev`, "https://a.dev", "", 3, "lingos://connect"]) expect(readLink("connect_full", bad)).toEqual({ ok: false, why: "not_a_link" });
  });
});

describe("boxes", () => {
  const records = [{ id: "a", text: "سلام" }, { id: "b" }];
  it("open again, and are different each time", async () => {
    const [a, b] = await Promise.all([1, 2].map(() => lockPackage(crypto, key, vault, "p", records)));
    expect(await openPackage(crypto, key, vault, "p", a)).toEqual(records);
    expect(toBase64url(a)).not.toBe(toBase64url(b));
    const file = new Uint8Array(0);
    expect(await openFile(crypto, key, vault, "f", [await lockFilePart(crypto, key, vault, "f", file, 1)])).toEqual(file);
  });
  it("refuse hostile, cut-off and very large input without a crash", async () => {
    const box = await lockPackage(crypto, key, vault, "p", records);
    const openIt = (b: unknown, id = "p", v = vault) => problem(() => openPackage(crypto, key, v, id, b as never));
    for (let n = 0; n < box.length; n++) expect(await openIt(box.slice(0, n))).toBe(n < BOX_EXTRA ? "damaged" : "cannot_open");
    for (const bad of [undefined, null, "text", [1, 2, 3], {}, new ArrayBuffer(50)]) expect(await openIt(bad)).toBe("damaged");
    expect(await openIt(new Uint8Array(MAX_PACKAGE + BOX_EXTRA + 1))).toBe("too_large");
    expect(await openIt(Uint8Array.from([...box, 0]))).toBe("cannot_open");
    expect(await openIt(Uint8Array.from([0, ...box.slice(1)]))).toBe("damaged");
    expect(await openIt(Uint8Array.from([2, ...box.slice(1)]))).toBe("update_app");
    for (const id of ["", "../p", "a/b", "a b", "é", "x".repeat(101)]) expect(await openIt(box, id)).toBe("invalid");
    for (const v of ["", `${vault}A`, `${vault.slice(1)}/`]) expect(await openIt(box, "p", v)).toBe("invalid");
    for (const k of [new Uint8Array(16), "k".repeat(32), undefined]) expect(await problem(() => openPackage(crypto, k as DataKey, vault, "p", box))).toBe("invalid");
    expect(await problem(() => lockFilePart(crypto, key, vault, "f", new Uint8Array(MAX_FILE + 1), 1))).toBe("too_large");
  });
  it("refuse content that was locked with the right key but is wrong", async () => {
    // A file and a package differ only by purpose, so lie about it to write any text into a package.
    const write = (text: string): Promise<Uint8Array<ArrayBuffer>> => {
      const liar: BoxCrypto = { ...crypto, encrypt: (k, iv, p) => crypto.encrypt(k, iv, p, utf8(`lingos/1/package/${vault}/p`)) };
      return lockFilePart(liar, key, vault, "p", utf8(text), 1);
    };
    const read = async (text: string) => { const box = await write(text); return problem(() => openPackage(crypto, key, vault, "p", box)); };
    expect(await read('{"v":1,"records":[]}')).toBe("none");
    for (const bad of ["", "{", "null", "[]", "7", '{"v":1}', '{"v":"1","records":[]}', '{"v":0,"records":[]}', '{"v":1,"records":{}}', "[".repeat(200_000)]) expect(await read(bad)).toBe("damaged");
    expect(await read('{"v":2,"something":"new"}')).toBe("update_app");
  });
  it("share records out over packages", async () => {
    const list = Array.from({ length: 60 }, (_, i) => ({ i, text: "س".repeat(25_000) }));
    const { packages, tooLarge } = splitRecords([...list, { i: 60, text: "x".repeat(MAX_PACKAGE) }, { i: 61, text: "last" }]);
    expect(packages.flat().map((r) => r.i)).toEqual([...list.map((r) => r.i), 61]);
    expect(tooLarge.map((r) => r.i)).toEqual([60]);
    for (const p of packages) expect((await lockPackage(crypto, key, vault, "p", p)).length).toBeLessThanOrEqual(MAX_BODY);
    expect(packages.length).toBe(3);
    expect(splitRecords([])).toEqual({ packages: [], tooLarge: [] });
    // Exactly the largest record still fits.
    const most = MAX_PACKAGE - '{"v":1,"records":[]}'.length - '{"t":""}'.length - 1;
    expect(splitRecords([{ t: "x".repeat(most) }]).packages.length).toBe(1);
    expect(splitRecords([{ t: "x".repeat(most + 1) }]).tooLarge.length).toBe(1);
    expect(await problem(() => lockPackage(crypto, key, vault, "p", [{ t: "x".repeat(most) }]))).toBe("none");
  });
});

describe("files in parts", () => {
  const make = (size: number) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + (i >> 11)) & 255);
  const parts = (file: Uint8Array<ArrayBuffer>, id = "f") => Promise.all(Array.from({ length: partCount(file.length) }, (_, i) => lockFilePart(crypto, key, vault, id, file, i + 1)));
  const read = (list: Uint8Array<ArrayBuffer>[], id = "f") => problem(() => openFile(crypto, key, vault, id, list));
  it("come together again at every size, and no part is larger than a request may be", async () => {
    for (const [size, count] of [[0, 1], [1, 1], [FILE_PART, 1], [FILE_PART + 1, 2], [2 * FILE_PART, 2], [MAX_FILE, 8]]) {
      const file = make(size), list = await parts(file);
      expect(list.length).toBe(count);
      expect(Math.max(...list.map((p) => p.length))).toBeLessThanOrEqual(MAX_BODY);
      expect(Buffer.compare(await openFile(crypto, key, vault, "f", list), file)).toBe(0);
    }
    expect(MAX_PARTS).toBe(8);
  });
  it("refuse a missing, repeated, swapped, cut-off or foreign part", async () => {
    const file = make(2 * FILE_PART + 5), [a, b, c] = await parts(file), [x] = await parts(make(2 * FILE_PART + 5), "other");
    expect(await read([a, b, c])).toBe("none");
    for (const bad of [[a, b], [b, c], [a, c], [a, a, c], [b, a, c], [a, b, c, c], [c], [x, b, c], [a, b, c.slice(0, -1)], [a.slice(0, -1), b, c]]) expect(await read(bad)).toBe("cannot_open");
    // A longer and a shorter file under the same id do not mix either.
    const [short] = await parts(make(FILE_PART + 5));
    expect(await read([short, b, c])).toBe("cannot_open");
    expect(await read([a, b, new Uint8Array(3)])).toBe("damaged");
    expect(await read([])).toBe("damaged");
    expect(await read(Array(9).fill(c))).toBe("too_large");
    for (const n of [0, 4, 1.5, NaN]) expect(await problem(() => lockFilePart(crypto, key, vault, "f", file, n))).toBe("invalid");
  });
  it("go on after a break with parts locked later", async () => {
    const file = make(2 * FILE_PART + 5), before = await parts(file), later = await parts(file);
    expect(await read([before[0], later[1], before[2]])).toBe("none");
  });
});

describe("recovery and connecting", () => {
  it("brings the data key back only with the right code, vault and body", async () => {
    const code = newCode(crypto, "recovery");
    const { recoveryBody, recoveryProof } = await lockRecovery(crypto, code, vault, key);
    expect(await openRecovery(crypto, code, vault, recoveryBody)).toEqual(key);
    expect(await problem(() => openRecovery(crypto, newCode(crypto, "recovery"), vault, recoveryBody))).toBe("cannot_open");
    expect(await problem(() => openRecovery(crypto, code, newVaultId(crypto), recoveryBody))).toBe("cannot_open");
    expect(await problem(() => openRecovery(crypto, newCode(crypto, "setup") as never, vault, recoveryBody))).toBe("wrong_code");
    // The proof is what the server sees. It must not work as the key.
    const { data } = { data: fromBase64url(recoveryProof, 32) as DataKey };
    expect(data).not.toEqual(key);
    expect(await problem(() => openPackage(crypto, data, vault, "copy", fromBase64url(recoveryBody, 100)))).toBe("cannot_open");
  });
  it("gives a full device the data key", async () => {
    const { code, invite } = await newInvite(crypto, key, vault, "full");
    expect(Requests.invite.safeParse(invite).success).toBe(true);
    expect(invite.wordsKey).toBeUndefined();
    expect(await openInvite(crypto, code, vault, invite.body)).toEqual(key);
    expect(await storedHash(crypto, "invite", await inviteId(crypto, code))).toBe(invite.inviteHash);
    expect(await problem(() => openInvite(crypto, newCode(crypto, "connect_full"), vault, invite.body))).toBe("cannot_open");
  });
  it("gives an extension a key that opens only words", async () => {
    const { code, invite } = await newInvite(crypto, key, vault, "words");
    expect(Requests.invite.safeParse(invite).success).toBe(true);
    const words = await openInvite(crypto, code, vault, invite.body);
    expect(words).not.toEqual(key);
    expect(await openWordsKey(crypto, key, vault, invite.inviteHash, invite.wordsKey!)).toEqual(words);
    expect(await problem(() => openWordsKey(crypto, key, vault, "other", invite.wordsKey!))).toBe("cannot_open");
    // The extension cannot open the locked copy, a package or a file.
    expect(await problem(() => openWordsKey(crypto, words as never, vault, invite.inviteHash, invite.wordsKey!))).toBe("cannot_open");
    expect(await problem(async () => openPackage(crypto, words as never, vault, "p", await lockPackage(crypto, key, vault, "p", [])))).toBe("cannot_open");

    const word: NewWord = { headword: "to follow up", fa: "پیگیری کردن", example: "I'll follow up.", addedAt: "2026-01-02T03:04:05.000Z" };
    const id = newId(crypto), body = await lockWord(crypto, words, vault, id, word);
    expect(Requests.word.safeParse({ id, body }).success).toBe(true);
    expect(await openWord(crypto, words, vault, id, body)).toEqual(word);
    expect(await problem(() => openWord(crypto, words, vault, newId(crypto), body))).toBe("cannot_open");
    for (const bad of [{ ...word, headword: " " }, { ...word, headword: "x".repeat(201) }, { ...word, headword: "a\u0000b" }, { ...word, more: 1 }, { ...word, addedAt: "now" }])
      expect(await problem(() => lockWord(crypto, words, vault, id, bad as NewWord))).toBe("invalid");
    expect(await problem(() => openWord(crypto, words, vault, id, "A".repeat(100_000)))).toBe("too_large");
    const big: NewWord = { headword: "س".repeat(200), fa: "س".repeat(500), example: "س".repeat(1000), addedAt: word.addedAt };
    expect(await openWord(crypto, words, vault, id, await lockWord(crypto, words, vault, id, big))).toEqual(big);
  });
});

describe("nothing secret in errors", () => {
  it("whatever goes wrong", async () => {
    const code = newCode(crypto, "recovery"), sentence = "I missed the deadline";
    const talkative: BoxCrypto = {
      ...crypto,
      encrypt: async (k, _iv, p) => { throw new Error(`${toBase64url(k)} ${new TextDecoder().decode(p)}`); },
      decrypt: async (k) => { throw new Error(toBase64url(k)); },
    };
    const box = await lockPackage(crypto, key, vault, "p", [sentence]);
    const tries: (() => unknown)[] = [
      () => lockPackage(talkative, key, vault, "p", [sentence]), () => openPackage(talkative, key, vault, "p", box), () => lockPackage(crypto, key, "bad vault", sentence, []),
      () => openRecovery(crypto, { ...code, text: `${code.text}x` }, vault, "A"), () => openRecovery(crypto, code, vault, code.text), () => fromBase64url(sentence, 100),
    ];
    for (const run of tries) {
      const e = await Promise.resolve().then(run).then(() => undefined, (x: unknown) => x);
      expect(e).toBeInstanceOf(BoxError);
      const all = [String(e), (e as Error).message, JSON.stringify(e), String((e as Error).cause ?? "")].join(" ") + JSON.stringify(Object.getOwnPropertyDescriptors(e)).replace(/"stack".*?\}/, "");
      for (const secret of [sentence, code.text, code.secret, toBase64url(key), "bad vault"]) expect(all).not.toContain(secret);
      expect((e as Error).stack).not.toContain(sentence);
    }
  });
});

describe("base64url", () => {
  it("has one spelling for each value", async () => {
    for (let n = 0; n < 40; n++) {
      const b = globalThis.crypto.getRandomValues(new Uint8Array(n));
      expect(toBase64url(b)).toBe(Buffer.from(b).toString("base64url"));
      expect(fromBase64url(toBase64url(b), n)).toEqual(b);
    }
    for (const bad of ["AB", "A", "AA==", "A+/A", "AA A", "سلام"]) expect(await problem(() => fromBase64url(bad, 100))).toBe("damaged");
    expect(await problem(() => fromBase64url("AAAA", 2))).toBe("too_large");
  });
});

describe("the contract", () => {
  it("lets an extension add a word and disconnect itself, and nothing else", () => {
    const allowed = ROUTES.filter((r) => r.access !== "open" && mayUse("words", r)).map((r) => `${r.method} ${r.path}`);
    expect(allowed.sort()).toEqual(["DELETE /me", "POST /words"]);
    expect(ROUTES.filter((r) => mayUse(undefined, r)).map((r) => r.path)).toEqual(["/status", "/claim", "/recover", "/connect", "/empty"]);
    expect(ROUTES.filter((r) => !mayUse("full", r)).map((r) => `${r.method} ${r.path}`)).toEqual(["POST /words"]);
  });
  it("finds only the routes in the list", () => {
    for (const r of ROUTES) expect(findRoute(r.method, API + r.path.replace(":id", "abc").replace(":part", "2"))?.route).toBe(r);
    for (const [m, p] of [["GET", "/api/content"], ["GET", API], ["GET", `${API}/`], ["POST", `${API}/status`], ["GET", `${API}/files/`], ["GET", `${API}/files/a/b`], ["GET", `${API}/files/a/0`], ["GET", `${API}/files/a/01`], ["GET", `${API}/files/a/9`], ["GET", `${API}/files/a/1/2`], ["PUT", `${API}/files/a`], ["GET", `${API}/packages/1/1`], ["GET", `${API}/files/..`], ["GET", `${API}/files/a%2Fb`], ["GET", `${API}/status/`], ["get", `${API}/status`], ["GET", `${API}/:id`]])
      expect(findRoute(m, p)).toBeUndefined();
  });
  it("accepts real values and refuses strange ones", async () => {
    const code = newCode(crypto, "recovery"), device = { name: "Phone", kind: "ios" };
    const claim = { setupCode: newCode(crypto, "setup").text, vaultId: vault, ...(await lockRecovery(crypto, code, vault, key)), device };
    expect(Requests.claim.safeParse(claim).success).toBe(true);
    for (const bad of [{ ...claim, vaultId: "x" }, { ...claim, recoveryProof: "x" }, { ...claim, recoveryBody: `${claim.recoveryBody}A` }, { ...claim, device: { ...device, name: "a\u202eb" } }, { ...claim, device: { ...device, name: " " } }, { ...claim, setupCode: "short" }, null, []])
      expect(Requests.claim.safeParse(bad).success).toBe(false);
    expect(Requests.connect.safeParse({ inviteId: await inviteId(crypto, newCode(crypto, "connect_full")), device }).success).toBe(true);
    const { invite } = await newInvite(crypto, key, vault, "words");
    expect(Requests.invite.safeParse({ ...invite, role: "full" }).success).toBe(false);
    expect(Requests.invite.safeParse({ ...invite, wordsKey: undefined }).success).toBe(false);
    expect(Answers.claim.safeParse({ token: newToken(crypto) }).success).toBe(true);
    expect(Answers.status.safeParse({ app: "other", api: 1, state: "new" }).success).toBe(false);
  });
  it("never takes a strange answer for ours", () => {
    for (const [code, status] of Object.entries(ERRORS)) expect(errorOf(status, { error: code })).toBe(code);
    for (const [status, body] of [[401, "<html>"], [401, null], [401, {}], [200, { error: "not_connected" }], [403, { error: "not_connected" }], [500, { error: "toString" }], [429, { error: { code: 1027 } }]] as const) expect(errorOf(status, body)).toBe("server_busy");
  });
  it("keeps every large body under one megabyte", () => {
    expect(Math.max(...ROUTES.map(maxBody))).toBe(1024 * 1024);
  });
  it("stops files before cards, and both before the limit of the free plan", () => {
    const max = DEFAULT_MAX_BYTES;
    expect(max).toBeLessThan(1_000_000_000);
    expect([0, 0.8 * max - 1, 0.8 * max, max - KEPT_FOR_PACKAGES - MAX_BODY, max - KEPT_FOR_PACKAGES - MAX_BODY + 1, max - MAX_BODY, max - MAX_BODY + 1, 2 * max].map((n) => storageOf(n, max)))
      .toEqual(["fine", "fine", "almost_full", "almost_full", "no_files", "no_files", "full", "full"]);
    expect(Object.values(NOTICES).every((t) => /[آ-ی]/.test(t) && !/[a-z]/i.test(t))).toBe(true);
    expect(nextDay(new Date("2026-12-31T23:59:59.999Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(nextDay(new Date("2026-02-28T00:00:00.000Z")).toISOString()).toBe("2026-03-01T00:00:00.000Z");
  });
  it("reads the list of replaced packages", () => {
    expect(readReplaces(null)).toEqual([]);
    expect(readReplaces("3,4,4")).toEqual([3, 4]);
    for (const bad of ["a", "1,", "1;2", "-1", "1.5", "9".repeat(30_000)]) expect(readReplaces(bad)).toBeUndefined();
  });
});

it("keeps the fixed values fixed", async () => {
  // Every device out there depends on them. A change here is a new version of the format.
  expect(toBase64url(await crypto.sha256(utf8(JSON.stringify(VECTORS))))).toMatchInlineSnapshot(`"NR8t45eY9bC7CyzGHQsrVoFwo9X4eu-C1iM_XEpBMao"`);
});
