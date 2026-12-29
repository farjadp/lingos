import { describe, expect, it } from "vitest";
import {
  API, Answers, BOX_EXTRA, BoxError, DEFAULT_MAX_BYTES, ERRORS, FILE_PART, KEPT_FOR_PACKAGES, MAX_BODY, MAX_DEVICES, MAX_FILE, MAX_PACKAGE, MAX_PARTS, NOTICES, NewWord,
  ROUTES, Requests, WORDS_LIMIT, cardOfWord, checkVectors, connectLink, dropsWord, errorOf, fileContent, findRoute, fromBase64url, inviteId, lostByRestart, lockFilePart, lockPackage,
  lockRecovery, lockWord, maxBody, mayUse, mediaData, newCode, newCodeNeeded, newDataKey, newId, newInvite, newToken, newVault, newVaultId, nextDay, openFile, openInvite,
  openPackage, openRecovery, openWord, openWordsKey, prepareFile, readAfter, readCode, readLink, readReplaces, readServer, recoveryProof, splitRecords, startOver,
  storageOf, storedHash, toBase64url, utf8, webCrypto, type BoxCrypto, type BoxProblem, type Bytes, type CodeKind, type DataKey, type WordsKey,
} from "./index";
import { richLines } from "../cardtext";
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
    expect(readServer("https://a.dev:65535")).toBe("https://a.dev:65535");
    for (const bad of ["https://a.dev:65536", "https://a.dev:99999", "https://a.dev:0", "https://a.dev:0443", "http://localhost:70000", "http://lingos.example.dev", "https://a.dev@evil.dev", "https://a.dev/path", "https://a.dev?x=1", "https://a.dev#x", "javascript:alert(1)", "https://localhost", "https://a..dev", "https://-a.dev", "http://localhost.evil.dev", "https://а.dev", "https://a.dev\nhttps://b.dev", "", null, "https://" + "a".repeat(400) + ".dev"])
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
  });
  it("refuse hostile, cut-off and very large input without a crash", async () => {
    const box = await lockPackage(crypto, key, vault, "p", records);
    const openIt = (b: unknown, id = "p", v = vault) => problem(() => openPackage(crypto, key, v, id, b as never));
    for (let n = 0; n < box.length; n++) expect(await openIt(box.slice(0, n))).toBe(n < BOX_EXTRA ? "damaged" : "cannot_open");
    for (const bad of [undefined, null, "text", [1, 2, 3], {}, new ArrayBuffer(50)]) expect(await openIt(bad)).toBe("damaged");
    expect(await openIt(new Uint8Array(MAX_PACKAGE + BOX_EXTRA + 1))).toBe("too_large");
    expect(await openIt(Uint8Array.from([...box, 0]))).toBe("cannot_open");
    expect(await openIt(Uint8Array.from([0, ...box.slice(1)]))).toBe("damaged");
    // Anyone can change that byte. It must not look like the real "update the app", which stops all syncing.
    expect(await openIt(Uint8Array.from([2, ...box.slice(1)]))).toBe("newer_box");
    for (const id of ["", "../p", "a/b", "a b", "é", "x".repeat(101)]) expect(await openIt(box, id)).toBe("invalid");
    for (const v of ["", `${vault}A`, `${vault.slice(1)}/`]) expect(await openIt(box, "p", v)).toBe("invalid");
    for (const k of [new Uint8Array(16), "k".repeat(32), undefined]) expect(await problem(() => openPackage(crypto, k as DataKey, vault, "p", box))).toBe("invalid");
  });
  it("refuse content that was locked with the right key but is wrong", async () => {
    const write = async (text: string) => {
      const iv = crypto.random(12), sealed = await crypto.encrypt(key, iv, utf8(text), utf8(`lingos/1/package/${vault}/p`));
      return Uint8Array.from([1, ...iv, ...sealed]);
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

const url = (type: string, bytes: Uint8Array) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
/** Bytes that differ between two seeds everywhere. */
const make = (size: number, seed = 0) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + (i >> 11) + seed) & 255);
const HEAD = 2 + "image/jpeg".length;

describe("one file content (finding 1)", () => {
  it("is a version, the type and the raw bytes, however the data URL was written", () => {
    const want = Uint8Array.from([1, 9, ...utf8("audio/mp4"), 1, 2, 3]);
    for (const data of ["data:audio/mp4;base64,AQID", "data:audio/MP4;base64,AQID", "data:audio/mp4;codecs=mp4a.40.2;base64,AQID", "DATA:audio/mp4;BASE64,AQID"]) expect(fileContent(data)).toEqual(want);
    expect(mediaData(want)).toBe("data:audio/mp4;base64,AQID");
    for (const n of [0, 1, 2, 3, 0x8000 + 1]) expect(mediaData(fileContent(url("image/webp", make(n))))).toBe(url("image/webp", make(n)));
  });
  it("refuses what is no picture or sound, and one that can hold scripts", async () => {
    for (const bad of ["", "AQID", "data:image/png,abc", "data:text/html;base64,AQID", "data:image/svg+xml;base64,AQID", "data:;base64,AQID", "data:image/png;base64,***", `data:image/${"x".repeat(300)};base64,AQID`, undefined])
      expect(await problem(() => fileContent(bad as string))).toBe("invalid");
    expect(await problem(() => fileContent(url("image/jpeg", make(MAX_FILE - HEAD))))).toBe("none");
    expect(await problem(() => fileContent(url("image/jpeg", make(MAX_FILE - HEAD + 1))))).toBe("too_large");
    for (const bad of [[], [1], [0, 1, 65], [1, 9, 65], [1, 3, 65, 66, 67], [1, 13, ...utf8("image/svg+xml")]]) expect(await problem(() => mediaData(Uint8Array.from(bad)))).toBe("damaged");
    expect(await problem(() => mediaData(Uint8Array.from([2, 0, 0])))).toBe("update_app");
  });
});

describe("files in parts", () => {
  const parts = async (file: Uint8Array, id = "f") => {
    const ready = await prepareFile(crypto, url("image/jpeg", file));
    return Promise.all(Array.from({ length: ready.of }, (_, i) => lockFilePart(crypto, key, vault, id, ready, i + 1)));
  };
  const read = (list: Bytes[], id = "f") => problem(() => openFile(crypto, key, vault, id, list));
  it("come together again at every size, and no part is larger than a request may be", async () => {
    for (const [size, count] of [[0, 1], [1, 1], [FILE_PART - HEAD, 1], [FILE_PART - HEAD + 1, 2], [2 * FILE_PART - HEAD, 2], [MAX_FILE - HEAD, 8]]) {
      const file = make(size), list = await parts(file);
      expect(list.length).toBe(count);
      expect(Math.max(...list.map((p) => p.length))).toBeLessThanOrEqual(MAX_BODY);
      for (const p of list.slice(0, -1)) expect(p.length).toBe(MAX_BODY);
      expect((await openFile(crypto, key, vault, "f", list)) === url("image/jpeg", file)).toBe(true);
    }
    expect(MAX_PARTS).toBe(8);
  });
  it("refuse a missing, repeated, swapped, cut-off or foreign part", async () => {
    const file = make(2 * FILE_PART + 5), [a, b, c] = await parts(file), [x] = await parts(file, "other");
    expect(await read([a, b, c])).toBe("none");
    for (const bad of [[a, b], [b, c], [a, c], [a, a, c], [b, a, c], [a, b, c, c], [c], [x, b, c], [a, b, c.slice(0, -1)], [a.slice(0, -1), b, c]]) expect(await read(bad)).toBe("cannot_open");
    expect(await read([a, b, new Uint8Array(3)])).toBe("damaged");
    expect(await read([])).toBe("damaged");
    expect(await read(Array(9).fill(c))).toBe("too_large");
    const ready = await prepareFile(crypto, url("image/jpeg", file));
    for (const n of [0, 4, 1.5, NaN]) expect(await problem(() => lockFilePart(crypto, key, vault, "f", ready, n))).toBe("invalid");
  });
  it("refuse parts of two files that were locked under the same id (finding 1)", async () => {
    const [one, two] = [await parts(make(2 * FILE_PART + 5)), await parts(make(2 * FILE_PART + 5, 1))];
    for (let mix = 1; mix < 7; mix++) expect(await read([0, 1, 2].map((i) => ((mix >> i) & 1 ? two : one)[i]))).toBe("damaged");
    // A type alone makes another file too.
    const png = await prepareFile(crypto, url("image/webp", make(2 * FILE_PART + 5)));
    expect(await read([one[0], one[1], await lockFilePart(crypto, key, vault, "f", png, 3)])).toBe("damaged");
  });
  it("refuse a fingerprint that all parts share but that is not the file's", async () => {
    const ready = { ...(await prepareFile(crypto, url("image/jpeg", make(10)))), print: await crypto.sha256(utf8("other")) };
    expect(await read([await lockFilePart(crypto, key, vault, "f", ready, 1)])).toBe("damaged");
  });
  it("hide the fingerprint", async () => {
    const ready = await prepareFile(crypto, url("image/jpeg", make(100)));
    expect(Buffer.from(await lockFilePart(crypto, key, vault, "f", ready, 1)).includes(ready.print)).toBe(false);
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
    const { code, invite } = await newInvite(crypto, key, vault, "full", 1);
    expect(Requests.invite.safeParse(invite).success).toBe(true);
    expect(invite.wordsKey).toBeUndefined();
    expect(await openInvite(crypto, code, vault, invite.body)).toEqual(key);
    expect(await storedHash(crypto, "invite", await inviteId(crypto, code))).toBe(invite.inviteHash);
    expect(await problem(() => openInvite(crypto, newCode(crypto, "connect_full"), vault, invite.body))).toBe("cannot_open");
  });
  it("gives an extension a key that opens only words", async () => {
    const { code, invite } = await newInvite(crypto, key, vault, "words", 1);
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

describe("a claim and a restart (finding 5)", () => {
  it("always come with a new vault, key and recovery code", async () => {
    const [a, b] = [await newVault(crypto), await newVault(crypto)];
    expect(Requests.restart.safeParse(b.send).success).toBe(true);
    expect(new Set([a.send.vaultId, b.send.vaultId]).size + new Set([a.code.text, b.code.text]).size + new Set([a.send.recoveryProof, b.send.recoveryProof]).size).toBe(6);
    expect(b.key).not.toEqual(a.key);
    expect(await openRecovery(crypto, b.code, b.send.vaultId, b.send.recoveryBody)).toEqual(b.key);
    expect(await problem(() => openRecovery(crypto, a.code, b.send.vaultId, b.send.recoveryBody))).toBe("cannot_open");
    expect(JSON.stringify(b.send)).not.toContain(b.code.secret);
  });
});

describe("a word that says it is from a newer version", () => {
  it("is skipped, and never stops all syncing as a package may", async () => {
    const wordsKey = crypto.random(32) as unknown as WordsKey, iv = crypto.random(12), text = utf8('{"v":2,"word":{}}');
    const box = async (by: Bytes, what: string) => Uint8Array.from([1, ...iv, ...(await crypto.encrypt(by, iv, text, utf8(`lingos/1/${what}/${vault}/x`)))]);
    const word = toBase64url(await box(wordsKey, "word"));
    expect(await problem(() => openWord(crypto, wordsKey, vault, "x", word))).toBe("newer_box");
    // Only a full device can make a package, so there it is true.
    const real = await box(key, "package");
    expect(await problem(() => openPackage(crypto, key, vault, "x", real))).toBe("update_app");
  });
});

describe("a word becomes a card (finding 7)", () => {
  const word = { headword: "to follow up", fa: "پیگیری کردن", example: "I'll follow up.", addedAt: "1999-01-01T00:00:00.000Z" }, invite = VECTORS.wordsInviteHash;
  const now = new Date("2026-12-28T10:00:00.000Z");
  it("with the same id on every device, and another for another word or extension", async () => {
    const card = await cardOfWord(crypto, invite, "w1", word, "deck", now);
    expect(card).toMatchObject({ front: word.fa, back: word.headword, example: word.example, deckId: "deck", source: "word", createdAt: now.toISOString(), due: now.toISOString() });
    expect((await cardOfWord(crypto, invite, "w1", { ...word, fa: "دیگر" }, "deck2")).id).toBe(card.id);
    expect((await cardOfWord(crypto, invite, "w2", word, "deck")).id).not.toBe(card.id);
    expect((await cardOfWord(crypto, VECTORS.inviteId, "w1", word, "deck")).id).not.toBe(card.id);
  });
  it("without the time the extension claims", async () => {
    const card = await cardOfWord(crypto, invite, "w1", { ...word, addedAt: "2999-01-01T00:00:00.000Z" }, "deck", now);
    expect(JSON.stringify(card)).not.toMatch(/2999|1999/);
  });
  it("as plain words, whatever marks the page had", async () => {
    for (const [typed, plain] of [["**bold** and ==x==", "bold and x"], ["%r%red%r%", "red"], ["a\n• b", "a • b"], ["• one", "one"], ["1. 2. • three", "three"], ["۱. سلام", "سلام"], ["{{hidden}}", "hidden"], ["*%r%*b*%r%*", "b"], ["2 ** 3", "2 ** 3"], ["  a  \t b ", "a b"]]) {
      const { back, front, example } = await cardOfWord(crypto, invite, "w", { ...word, headword: typed, fa: typed, example: typed }, "d", now);
      expect([back, front, example]).toEqual([plain, plain, plain]);
      const [line, ...more] = richLines(back);
      expect([line.item, line.runs, more]).toEqual([undefined, [{ text: plain, marks: [] }], []]);
    }
    expect((await cardOfWord(crypto, invite, "w", { ...word, fa: "", example: undefined }, "d", now))).toMatchObject({ front: word.headword });
  });
  it("never without a character that can be seen", async () => {
    for (const none of ["", " ", "\u200b", "\u2060\u00ad", "\u3164", "\u200c\ufe0f", "\u2800", "\ufeff", "\udb40\udc41"]) {
      expect(NewWord.safeParse({ ...word, headword: none }).success, JSON.stringify(none)).toBe(false);
      expect(await cardOfWord(crypto, invite, "w", { ...word, fa: none, example: none }, "d", now)).toEqual({ ...(await cardOfWord(crypto, invite, "w", { ...word, fa: "", example: undefined }, "d", now)) });
    }
    // Visible only because of its marks.
    expect(await problem(() => cardOfWord(crypto, invite, "w", { ...word, headword: "**\u200b**" }, "d"))).toBe("damaged");
    for (const fine of ["a", "می\u200cروم", "?", "\u2764\ufe0f", "\ud83d\ude00"]) expect(NewWord.safeParse({ ...word, headword: fine }).success, fine).toBe(true);
  });
  it("never from hidden direction marks or a wrong place, but the half-space of Persian is fine", async () => {
    for (const mark of ["\u202e", "\u2066", "\u200f", "\u061c", "\u0085"]) {
      expect(NewWord.safeParse({ ...word, fa: `a${mark}b` }).success).toBe(false);
      expect(await problem(() => cardOfWord(crypto, invite, "w", { ...word, headword: `a${mark}b` }, "d"))).toBe("invalid");
    }
    expect(NewWord.safeParse({ ...word, fa: "می\u200cروم" }).success).toBe(true);
    for (const [i, w] of [["x", "w"], [invite, "a/b"]]) expect(await problem(() => cardOfWord(crypto, i, w, word, "d"))).toBe("invalid");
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
    const { invite } = await newInvite(crypto, key, vault, "words", 1);
    expect(Requests.invite.safeParse({ ...invite, role: "full" }).success).toBe(false);
    expect(Requests.invite.safeParse({ ...invite, wordsKey: undefined }).success).toBe(false);
    for (const role of ["full", "words"] as const) expect(Requests.invite.safeParse({ ...(await newInvite(crypto, key, vault, role, 1)).invite, recoveryVersion: undefined }).success).toBe(false);
    expect(Answers.claim.safeParse({ token: newToken(crypto), recoveryVersion: 1 }).success).toBe(true);
    expect(Answers.status.safeParse({ app: "other", api: 1, state: "new" }).success).toBe(false);
  });
  it("says whether a package was stored now or was there before (finding 2)", () => {
    expect(Answers.sent.safeParse({ seq: 3, stored: false }).success).toBe(true);
    expect(Answers.sent.safeParse({ seq: 3 }).success).toBe(false);
  });
  it("shows after a removal who is left and whether the recovery code was changed (finding 3)", () => {
    const row = { id: "d", name: "Phone", kind: "ios", role: "full", createdAt: "2026-12-28T10:00:00.000Z", lastSeen: "2026-12-28T10:00:00.000Z", current: true };
    expect(Answers.removed.safeParse({ devices: [row], recoveryVersion: 2 }).success).toBe(true);
    expect(Answers.removed.safeParse({ devices: [row] }).success).toBe(false);
    expect([newCodeNeeded(1, 1), newCodeNeeded(1, 2)]).toEqual([false, true]);
  });
  it("restarts without a question only when this device has everything the server has", () => {
    const device = { seen: 7, due: false, skipped: [] as number[], files: new Map([["photo", true]]) };
    const packages = { items: [] as { seq: number; id: string; bytes: number }[], more: false, last: 7 }, words = { keys: [], items: [], more: false };
    const item = { seq: 8, id: "p", bytes: 1 };
    expect(lostByRestart(device, { packages, words })).toEqual({ safe: true, readAgain: false, packages: [], files: [], words: { waiting: 0, more: false } });
    // Right after a recovery: nothing was read yet.
    expect(lostByRestart({ ...device, seen: 0 }, { packages: { items: [item], more: true, last: 900 }, words })).toMatchObject({ safe: false, readAgain: true, packages: [8] });
    expect(lostByRestart(device, { packages: { items: [item], more: false, last: 8 }, words })).toMatchObject({ safe: false, packages: [8] });
    // One that could not be opened here may open on another device, or after an update.
    expect(lostByRestart({ ...device, skipped: [3] }, { packages, words })).toMatchObject({ safe: false, packages: [3] });
    // All cards are here, but one picture is not.
    expect(lostByRestart({ ...device, files: new Map([["photo", true], ["sound", false]]) }, { packages, words })).toMatchObject({ safe: false, files: ["sound"] });
    const waiting = (count: number, more: boolean) => ({ ...words, more, items: Array.from({ length: count }, (_, i) => ({ seq: i + 1, id: `w${i}`, deviceId: "d", body: "AAAA" })) });
    expect(lostByRestart(device, { packages, words: waiting(1, false) })).toMatchObject({ safe: false, words: { waiting: 1, more: false } });
    expect(lostByRestart(device, { packages, words: waiting(WORDS_LIMIT, true) })).toMatchObject({ safe: false, words: { waiting: 100, more: true } });
    // The server went back, so what this device has seen says nothing about it.
    expect(lostByRestart(device, { packages: { ...packages, last: 2 }, words })).toMatchObject({ safe: false, readAgain: true });
    expect(lostByRestart({ ...device, due: true }, { packages, words })).toMatchObject({ safe: false, readAgain: true });
  });
  it("warns of a thief who changed the recovery code before the owner opens the settings", () => {
    const token = newToken(crypto), me = (recoveryVersion: number) => Answers.me.parse({ deviceId: "d", devices: [], usedBytes: 0, maxBytes: 1, packages: 0, recoveryVersion });
    let known = Answers.claim.parse({ token, recoveryVersion: 1 }).recoveryVersion;
    // The thief was here first, so the first /me already has the thief's number. It warns, and goes on warning.
    for (let i = 0; i < 2; i++) expect(newCodeNeeded(known, me(2).recoveryVersion)).toBe(true);
    // The owner makes a new code. `from` is the number of the server, or it would always be refused.
    expect(Requests.recovery.safeParse({ from: me(2).recoveryVersion, recoveryProof: newToken(crypto), recoveryBody: VECTORS.recoveryBody }).success).toBe(true);
    known = Answers.recovery.parse({ recoveryVersion: 3 }).recoveryVersion;
    expect(newCodeNeeded(known, me(3).recoveryVersion)).toBe(false);
    // Every answer that sets the number has it. Without it a device could only take it from /me.
    const body = VECTORS.recoveryBody;
    expect(Answers.claim.safeParse({ token }).success).toBe(false);
    expect(Answers.recover.safeParse({ token, vaultId: vault, recoveryBody: body }).success).toBe(false);
    expect(Answers.connect.safeParse({ token, vaultId: vault, role: "full", body }).success).toBe(false);
  });
  it("gives a new token after a restart (finding 4)", () => {
    expect(Answers.restart.safeParse({ token: newToken(crypto), recoveryVersion: 2 }).success).toBe(true);
    expect(Answers.restart.safeParse({ recoveryVersion: 2 }).success).toBe(false);
  });
  it("reads the inbox in pages, and only words that never open leave it (finding 6)", async () => {
    const item = (seq: number) => ({ seq, id: `w${seq}`, deviceId: "d", body: "AAAA" });
    const page = (items: unknown[], more: unknown = false) => Answers.words.safeParse({ keys: [], items, more }).success;
    expect([page([item(1), item(5)], true), page([]), page([item(1)]), page([{ ...item(1), seq: undefined }])]).toEqual([true, true, true, false]);
    expect(Answers.words.safeParse({ keys: [], items: [] }).success).toBe(false);
    expect(page(Array.from({ length: WORDS_LIMIT + 1 }, (_, i) => item(i + 1)))).toBe(false);
    expect([readAfter(null), readAfter("7"), readAfter("-1"), readAfter("x"), readAfter("")]).toEqual([0, 7, undefined, undefined, undefined]);
    const reasons: BoxProblem[] = ["damaged", "cannot_open", "update_app", "newer_box", "no_crypto", "invalid", "too_large", "wrong_code"];
    expect(reasons.filter((c) => dropsWord(new BoxError(c), false))).toEqual(["damaged", "cannot_open"]);
    // Of a removed extension nothing stays that does not open, or it would fill the inbox for good.
    expect(reasons.filter((c) => dropsWord(new BoxError(c), true))).toEqual(["damaged", "cannot_open", "newer_box", "too_large"]);
    expect([false, true].map((removed) => dropsWord(new Error("network"), removed))).toEqual([false, false]);
  });
  it("notices a server that lost what this device has already seen (finding 8)", () => {
    const now = new Date("2026-12-28T10:00:00Z"), ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
    const first = { due: false };
    expect([[5, 5], [5, 9], [0, 0], [5, 4], [5, 0]].map(([seen, last]) => startOver(seen, last, first, now).now)).toEqual([false, false, false, true, true]);
    // At most once a day, also when the clock of the device was wrong before.
    expect([1, 24, -9999].map((h) => startOver(5, 0, { before: ago(h), due: false }, now).now)).toEqual([false, true, true]);
    expect(startOver(5, 5, { before: ago(24), due: false }, now)).toEqual({ now: false, due: false });
    // The second time on one day waits. Other devices fill the server again meanwhile, and the next day it still happens, once.
    let saved = { before: ago(20), due: startOver(5, 0, { before: ago(20), due: false }, now).due };
    expect(saved.due).toBe(true);
    saved = { ...saved, due: startOver(5, 8, saved, now).due };
    const later = new Date(now.getTime() + 5 * 3_600_000), got = startOver(5, 9, saved, later);
    expect(got).toEqual({ now: true, due: false });
    expect(startOver(9, 9, { before: later, due: got.due }, later)).toEqual({ now: false, due: false });
    expect(Answers.packages.safeParse({ items: [{ seq: 7, id: "p", bytes: 1 }], more: false, last: 6 }).success).toBe(false);
    expect(Answers.packages.safeParse({ items: [], more: false, last: 0 }).success).toBe(true);
    expect(Answers.packages.safeParse({ items: [], more: false }).success).toBe(false);
  });
  it("says which device used a code first", () => {
    expect(ERRORS.already_used).toBe(410);
    expect(errorOf(410, { error: "already_used", by: "Laptop" })).toBe("already_used");
    expect(Answers.used.safeParse({ error: "already_used", by: "Laptop" }).success).toBe(true);
    expect(Answers.used.safeParse({ error: "already_used", by: "a\u202eb" }).success).toBe(false);
  });
  it("limits lists, order, numbers and times in answers", () => {
    const row = { id: "d", name: "Phone", kind: "ios", role: "full", createdAt: "2026-12-28T10:00:00.000Z", lastSeen: "2026-12-28T10:00:00.000Z", current: true };
    const removed = (devices: unknown[]) => Answers.removed.safeParse({ devices, recoveryVersion: 1 }).success;
    expect([removed(Array(MAX_DEVICES).fill(row)), removed(Array(MAX_DEVICES + 1).fill(row)), removed([{ ...row, lastSeen: "x".repeat(1e5) }])]).toEqual([true, false, false]);
    const list = (...seqs: number[]) => Answers.packages.safeParse({ items: seqs.map((seq) => ({ seq, id: `p${seq}`, bytes: 1 })), more: false, last: 9 }).success;
    expect([list(1, 2, 9), list(2, 1), list(2, 2)]).toEqual([true, false, false]);
    const file = (of: number, ...missing: number[]) => Answers.file.safeParse({ of, missing }).success;
    expect([file(3, 1, 3), file(3, 4), file(3, 2, 2), file(3, 3, 1), file(9)]).toEqual([true, false, false, false, false]);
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
    const list = (n: number) => Array.from({ length: n }, (_, i) => 999_999_999_000_000 + i).join();
    expect(readReplaces(list(200))?.length).toBe(200);
    for (const bad of ["a", "1,", "1;2", "-1", "1.5", "0", "9".repeat(30_000), list(201), Array.from({ length: 201 }, (_, i) => i + 1).join()]) expect(readReplaces(bad)).toBeUndefined();
  });
});

it("keeps the fixed values fixed", async () => {
  // Every device out there depends on them. A change here is a new version of the format.
  expect(toBase64url(await crypto.sha256(utf8(JSON.stringify(VECTORS))))).toMatchInlineSnapshot(`"B50HnP9Fg_c55cWG9dbXm6sItVFTnKZA_mTAZccTcLY"`);
});
