import { FILE_PART, inviteId, lockFilePart, lockPackage, lockRecovery, lockWord, openFile, openInvite, openPackage, openRecovery, openWord, openWordsKey, prepareFile, storedHash, type DataKey, type LockableFile, type WordsKey } from "./box";
import { readCode, type Code, type CodeKind } from "./codes";
import { BoxError, fromBase64url, randomBytes, toBase64url, type BoxCrypto, type Bytes } from "./crypto";
import { cardOfWord } from "./word-card";

/**
 * Fixed values that every platform must reach. They were made once by a separate script that follows the written format
 * with Node's own `crypto`, not with this folder. Never change them: old data would stop opening. Test data, no real keys.
 */
export const VECTORS = {
  dataKey: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8",
  wordsKey: "__79_Pv6-fj39vX08_Lx8O_u7ezr6uno5-bl5OPi4eA",
  iv: "oKGio6Slpqeoqaqr",
  vaultId: "QEFCQ0RFRkdISUpLTE1OTw",
  codes: {
    setup: "012345-56789P-ABCDE7-FGHJK2-MNPQRY",
    recovery: "7K2QXW-M9V4TA-HR0WZA-3CEJ8N-NBAYFK",
    connect_full: "HJ5D12-P8XQ2X-RKTM6T-V9SGWK-0ZC4EA",
    connect_words: "ZZZZZH-00000H-YXWVTH-ABCDEQ-987657"
  },
  recoveryProof: "2jjSblN05JAPwBwsq2pP4RhXwvzn8XYKlO6hLH9wBvU",
  recoveryBody: "AaChoqOkpaanqKmqq2hSpn3asUd2g3lMSK25wUJmy0bfv5LIr_O-lzUn9z15nqtphMGkFfAoOsYg1Jte7g",
  inviteId: "oXTTM4m0I_jL4vxaX3q15emmK4-nJXokxvDhjZja1B0",
  inviteBody: "AaChoqOkpaanqKmqq4fNF-wQBIq5HGCER2zDEXBGsk0fN7PXgNC8G-kpmW5C4dLbKEs8QMdl8i5rXNGXbw",
  wordsInviteBody: "AaChoqOkpaanqKmqq8BCThIJYToM0FsH4kgfI4_Zzp--_nxA_6lYMcGo85Dvxmt1k-f9eI63AiJSeob7ZA",
  wordsInviteHash: "GCN1UeNO1yA6P9yb9tHOr4v28KM9uryH739XoQ1Y4dA",
  lockedWordsKey: "AaChoqOkpaanqKmqqxnmgdG-MftHlZNyJ_SIMS6fQrT8eV2rhHvow2KcSZThceO_qL9u8n8Wu_oBnEOa-A",
  tokenHash: "L8vN9K6u-U-km1GGtPqxK-bSoVpPCS-paxIcpXoDwIU",
  records: [
    {
      id: "card-1",
      front: "سلام",
      back: "hello"
    }
  ],
  packageId: "package-1",
  package: "AaChoqOkpaanqKmqq506Cg9_-i6dEADkvHUes_xK9yIy-9NgVr5tR_QbhkQj_lQhjcBMJx9lvtx70P5bXp6eZGRAsnsdKnwxfMwV6dzbnvgyTXq-1EGsAFY3KWBeJ3dfBYk",
  file: "data:image/png;base64,AAEC/f7/",
  fileId: "file-1",
  lockedFile: "AaChoqOkpaanqKmqq5JQUpmFOul7tT2WECotlkkzANW00dgX3igPc0gh64As038uks5FNhIv8mPICHh-B7hZucoYcAcWddiveghmVIDt",
  /** The last part, and the SHA-256 of the first, of a sound of two parts, audio/mp4. Its byte `i` is `i * 31`. */
  twoPartsId: "file-2",
  twoPartsFirst: "Kyc0QxzIkRP3XK4yqOALyJ8VXX0g8NTiGcrAoyHy1Uw",
  twoPartsLast: "AaChoqOkpaanqKmqq6mbx8NKTYDuMYh2KpJdWSl7OaY6kSgyxOjmcMZdQ_exmhHBHRfUppm9jMaqk0uVUNNRbg",
  word: {
    headword: "to follow up",
    fa: "پیگیری کردن",
    addedAt: "2026-01-02T03:04:05.000Z"
  },
  wordId: "word-1",
  /** The id of the card it becomes. */
  wordCard: "f43zvlsh9ACr4v64BWjuNQm6jey_BvCbw9rlNqUdGAs",
  lockedWord: "AaChoqOkpaanqKmqq6mpFsAopkOQw497bFEJ9Gv2IAUMZZcHVDh6s5RQONVYa48jV5d9GDlWBot-1GonbLQOOo0ErtX7fjpyGNWhcE0QFhV7JoteVP4s1JzhvBNOyclhWXzidxia8zCgY0zQiL9DJk4l5PjYuBPO60toQr_xdXKbpGTCuQPAbgQ"
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Runs everything on the given platform and returns what failed. An empty list means it may be used.
 * It needs no test tool, so it runs in Node, in a browser and in a build on a phone.
 */
export async function checkVectors(crypto: BoxCrypto, v: typeof VECTORS = VECTORS): Promise<string[]> {
  const failed: string[] = [];
  const check = async (name: string, run: () => Promise<boolean>) => {
    try {
      if (!(await run())) failed.push(name);
    } catch {
      failed.push(name);
    }
  };
  const refuses = (name: string, run: () => Promise<unknown>) =>
    check(name, () => run().then(() => false, (e: unknown) => e instanceof BoxError && e.code === "cannot_open"));
  const code = <K extends CodeKind>(kind: K): Code<K> => {
    const r = readCode(kind, v.codes[kind]);
    if (!r.ok) throw new BoxError("wrong_code");
    return r.code;
  };
  const b = (s: string): Bytes => fromBase64url(s, 10_000);
  const [data, words] = [b(v.dataKey) as DataKey, b(v.wordsKey) as WordsKey];
  const fixed: BoxCrypto = { random: () => b(v.iv), sha256: (d) => crypto.sha256(d), encrypt: (...a) => crypto.encrypt(...a), decrypt: (...a) => crypto.decrypt(...a) };

  await check("random", async () => !same([...randomBytes(crypto, 32)], [...randomBytes(crypto, 32)]));
  await check("token hash", async () => (await storedHash(crypto, "token", "a-token")) === v.tokenHash);
  await check("lock recovery", async () => same(await lockRecovery(fixed, code("recovery"), v.vaultId, data), { recoveryProof: v.recoveryProof, recoveryBody: v.recoveryBody }));
  await check("open recovery", async () => toBase64url(await openRecovery(crypto, code("recovery"), v.vaultId, v.recoveryBody)) === v.dataKey);
  await check("invite id", async () => (await inviteId(crypto, code("connect_full"))) === v.inviteId);
  await check("open invite", async () => toBase64url(await openInvite(crypto, code("connect_full"), v.vaultId, v.inviteBody)) === v.dataKey);
  await check("open words invite", async () => toBase64url(await openInvite(crypto, code("connect_words"), v.vaultId, v.wordsInviteBody)) === v.wordsKey);
  await check("open words key", async () => toBase64url(await openWordsKey(crypto, data, v.vaultId, v.wordsInviteHash, v.lockedWordsKey)) === v.wordsKey);
  await check("lock package", async () => toBase64url(await lockPackage(fixed, data, v.vaultId, v.packageId, v.records)) === v.package);
  await check("open package", async () => same(await openPackage(crypto, data, v.vaultId, v.packageId, b(v.package)), v.records));
  await check("lock file", async () => toBase64url(await lockFilePart(fixed, data, v.vaultId, v.fileId, await prepareFile(crypto, v.file), 1)) === v.lockedFile);
  await check("open file", async () => (await openFile(crypto, data, v.vaultId, v.fileId, [b(v.lockedFile)])) === v.file);
  await check("lock word", async () => (await lockWord(fixed, words, v.vaultId, v.wordId, v.word)) === v.lockedWord);
  await check("open word", async () => same(await openWord(crypto, words, v.vaultId, v.wordId, v.lockedWord), v.word));
  await check("card of a word", async () => (await cardOfWord(crypto, v.wordsInviteHash, v.wordId, v.word, "deck")).id === v.wordCard);

  const box = b(v.package);
  // The first byte is the version and has its own error.
  for (let i = 1; i < box.length; i++) {
    const changed = box.slice();
    changed[i] ^= 1;
    await refuses(`changed byte ${i}`, () => openPackage(crypto, data, v.vaultId, v.packageId, changed));
  }
  await refuses("cut off", () => openPackage(crypto, data, v.vaultId, v.packageId, box.slice(0, -1)));
  await refuses("other id", () => openPackage(crypto, data, v.vaultId, "package-2", box));
  await refuses("other vault", () => openPackage(crypto, data, `${v.vaultId.slice(0, -1)}A`, v.packageId, box));
  await refuses("other purpose", () => openFile(crypto, data, v.vaultId, v.packageId, [box]));
  await refuses("other key", () => openPackage(crypto, words as Bytes as DataKey, v.vaultId, v.packageId, box));
  let raw = "";
  for (let i = 0; i < FILE_PART + 3 - 11; i++) raw += String.fromCharCode((i * 31) & 255);
  const sound = `data:audio/mp4;base64,${btoa(raw)}`;
  let big: LockableFile;
  await check("prepare file", async () => ((big = await prepareFile(crypto, sound)), big.of === 2));
  const part = (c: BoxCrypto, n: number) => lockFilePart(c, data, v.vaultId, v.twoPartsId, big, n);
  await check("lock two parts", async () =>
    toBase64url(await crypto.sha256(await part(fixed, 1))) === v.twoPartsFirst && toBase64url(await part(fixed, 2)) === v.twoPartsLast);
  await check("open two parts", async () => (await openFile(crypto, data, v.vaultId, v.twoPartsId, [await part(crypto, 1), b(v.twoPartsLast)])) === sound);
  const [first, last] = await Promise.all([part(crypto, 1), part(crypto, 2)]).catch(() => [box, box]);
  for (const [name, parts] of Object.entries({ missing: [first], repeated: [first, first], swapped: [last, first], "too many": [first, last, last] }))
    await refuses(`parts ${name}`, () => openFile(crypto, data, v.vaultId, v.twoPartsId, parts));
  return failed;
}
