import { acknowledge, parseRecord, pendingRecords, RecordError, recordKey, recordsOfBackup, renameDevice, syncDevice, toSet, type DeviceRows, type Missing, type SyncRecord } from "../account-sync";
import { same } from "../account-sync/record";
import { idList, metaOf } from "../account-sync/view";
import type { Dump } from "../backup";
import {
  BoxError, cardOfWord, connectLink, dropsWord, fromBase64url, inviteId, isId, LIST_LIMIT, lockFilePart, lockPackage, lockRecovery, lostByRestart, MAX_PACKAGE, newCode, newCodeNeeded, newId,
  newInvite, newVault, nextDay, openFile, openInvite, openPackage, openRecovery, openWord, openWordsKey, prepareFile, randomBytes, readCode, readLink, readServer, recoveryProof, splitRecords,
  startOver, storageOf, toBase64url, type AnswerOf, type Bytes, type Code, type CodeKind, type DataKey, type LockableFile, type Role,
} from "../sync-box";
import type { Card, CardMedia } from "../types";
import { ask, askFor } from "./http";
import { SyncError, type Answer, type Book, type DeviceInfo, type DeviceList, type Secrets, type SyncPlatform, type SyncStatus } from "./types";

type On = NonNullable<Secrets["on"]>;
type Next = NonNullable<Secrets["next"]>;
type Connected = { server: string; on: On; key: DataKey };
type Word = { id: string; card: Card };
/** The secrets with a claim or restart that is not finished. */
type Joining = Secrets & { next: Next };
/** One sync, and what became of its answer or backup file. */
type Run = { answer?: Answer; add?: Dump; joined?: boolean; question?: Missing; error?: SyncError };

const HOUR = 3_600_000;
/** With more small packages than this, a device joins them into one. Otherwise a new device would need a request for each. */
const TIDY_FROM = LIST_LIMIT;
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const keyOf = (text: string) => fromBase64url(text, 32) as DataKey;

const newBook = (app: string): Book =>
  ({ v: 1, vault: "", device: "", state: null, seen: 0, outbox: [], skipped: [], due: false, files: {}, askAgain: {}, words: [], conflicts: [], app });
/** Read everything again, and send what the server turns out not to have. */
const fromZero = (b: Book): Book => ({
  ...b, state: b.state && { ...b.state, pending: b.state.records.map(recordKey) }, seen: 0, outbox: [], skipped: [], words: [], askAgain: {},
  files: Object.fromEntries(Object.entries(b.files).filter(([, x]) => x === "cannot")),
});
/** Packages for everything that waits. Records that are too large for any package stay in `pending`. */
const pack = (b: Book, id: () => string): Book =>
  b.outbox.length || !b.state ? b : { ...b, outbox: splitRecords(pendingRecords(b.state)).packages.map((records) => ({ id: id(), records })) };
const mediaOf = (rows: DeviceRows) => [...new Set((rows.cards ?? []).flatMap((c) => ((c.media ?? []) as CardMedia[]).map((m) => m.id)))];
const isGone = (e: unknown) => e instanceof SyncError && e.code === "missing";

/**
 * Sync between one person's own devices. Web and phone use the same client; see README.md here.
 *
 * It sends nothing before `claim`, `connect` or `recover`, except `look` and `empty`, which a person starts with a button.
 * One thing happens at a time. Every method except `sync` throws a `SyncError`; `sync` puts it in `status`.
 */
export class SyncClient {
  private line: Promise<unknown> = Promise.resolve();
  private running?: Promise<SyncStatus>;
  private problem?: SyncStatus["problem"];
  private retryAt?: Date;
  private question?: SyncStatus["question"];
  private storage: SyncStatus["storage"] = "fine";
  private newCode = false;
  private clock = false;

  constructor(private p: SyncPlatform) {}

  // ---------------------------------------------------------------- connecting

  /** Whether there is a LingOS server at this address, and whether it can be claimed. */
  async look(server: string): Promise<AnswerOf<"status">> {
    return askFor("status", this.p.network, address(server), "GET", "/status");
  }

  /** The first device. Afterwards show `recoveryCode()`. When the answer got lost, call it again. */
  claim(server: string, setupCode: string, me: DeviceInfo): Promise<void> {
    return this.alone(async () => {
      const to = address(server), code = read("setup", setupCode), old = await this.start();
      const mine = old?.next?.via === "claim" && old.server === to ? old.next : undefined;
      const s: Joining = { v: 1, server: to, me, next: mine ?? (await this.nextVault("claim")) };
      if (mine && (await this.landed(s))) return;
      if (!mine) await this.save(s);
      await this.land(s, async () => {
        const got = await askFor("claim", this.p.network, to, "POST", "/claim", { json: { setupCode: code.text, ...sendOf(s.next), device: me } });
        return { token: got.token, known: got.recoveryVersion };
      });
    });
  }

  /** With a code from another device. The app has shown the address of the server first, and the person said yes. */
  connect(server: string, connectCode: string, me: DeviceInfo): Promise<void> {
    return this.alone(async () => {
      const to = address(server), code = read("connect_full", connectCode);
      await this.start();
      const got = await askFor("connect", this.p.network, to, "POST", "/connect", { json: { inviteId: await inviteId(this.p.crypto, code), device: me } });
      await this.join(to, me, got, () => openInvite(this.p.crypto, code, got.vaultId, got.body));
    });
  }
  /** The text of a QR code. Reading it sends nothing: show `server`, ask, then call `connect`. */
  readLink = (text: string) => readLink("connect_full", text);

  /** With the recovery code, when no other device is there. */
  recover(server: string, recovery: string, me: DeviceInfo): Promise<void> {
    return this.alone(async () => {
      const to = address(server), code = read("recovery", recovery);
      await this.start();
      const got = await askFor("recover", this.p.network, to, "POST", "/recover", { json: { recoveryProof: await recoveryProof(this.p.crypto, code), device: me } });
      await this.join(to, me, got, () => openRecovery(this.p.crypto, code, got.vaultId, got.recoveryBody));
    });
  }

  /** The way back when a thief was faster: deletes everything on the server, so that it can be claimed again. */
  async empty(server: string, setupCode: string): Promise<void> {
    await ask(this.p.network, address(server), "POST", "/empty", { json: { setupCode: read("setup", setupCode).text } });
  }

  /**
   * Learning data stays. Call this before "delete everything" on this device too, and wait for it: the book holds learner
   * text. It never fails because of the server. Without an answer, this device stays in the list of the others.
   */
  disconnect(): Promise<void> {
    return this.alone(async () => {
      const s = await this.secrets();
      if (s?.on) await ask(this.p.network, s.server, "DELETE", "/me", { token: s.on.token, vault: s.on.vaultId }).catch(() => {});
      await this.forget();
    });
  }
  /** Deletes everything on the server and disconnects all devices. Their learning data stays. */
  deleteServer(): Promise<void> {
    return this.act(async (c) => {
      await this.send(c, "DELETE", "/data");
      await this.forget();
    });
  }

  // ---------------------------------------------------------------- devices and codes

  devices(): Promise<DeviceList> {
    return this.act(async (c) => (await this.me(c)).devices);
  }

  /** A code for one new device, for ten minutes. `new_code_needed`: warn first, then call it with `anyway`. */
  invite(role: Role, anyway = false): Promise<{ code: string; link: string; expiresAt: string }> {
    return this.act(async (c) => {
      const me = await this.me(c);
      if (!anyway && newCodeNeeded(c.on.known, me.recoveryVersion)) throw new SyncError("new_code_needed");
      const { code, invite } = await newInvite(this.p.crypto, c.key, c.on.vaultId, role, c.on.known);
      const { expiresAt } = await askFor("invite", this.p.network, c.server, "POST", "/invites", { ...way(c), json: invite });
      return { code: code.text, link: connectLink(c.server, code), expiresAt };
    });
  }

  /** For a device that is not used any more. For a stolen one use `lockOut`. */
  removeDevice(id: string): Promise<DeviceList> {
    return this.act(async (c) => (await this.remove(c, id)).devices);
  }

  /**
   * A stolen device, steps 1 to 3 of the order in the contract: removes these devices, then makes a new recovery code.
   * Show the list that comes back. Is there a device the person does not know, call it again with that one, also after
   * `vault_changed`. Then show `recoveryCode()`, and at last `restart`, because the stolen device has the key.
   */
  lockOut(ids: string[]): Promise<DeviceList> {
    return this.act(async (c) => {
      let from = 0;
      for (const id of ids) from = (await this.remove(c, id).catch((e) => { if (isGone(e)) return undefined; throw e; }))?.recoveryVersion ?? from;
      await this.changeCode(c, from || (await this.me(c)).recoveryVersion);
      return (await this.me(c)).devices;
    });
  }

  /** The old one stops working. Then show `recoveryCode()`. When this fails, call it again: which code works is not known. */
  newRecoveryCode(): Promise<void> {
    return this.act(async (c) => this.changeCode(c, (await this.me(c)).recoveryVersion));
  }
  /** The code to write down. Undefined after `codeWritten`. */
  recoveryCode = async () => (await this.secrets())?.code;
  codeWritten(): Promise<void> {
    return this.alone(async () => {
      const s = await this.secrets();
      if (s?.code) await this.save({ ...s, code: undefined });
    });
  }
  /** The person says that the new recovery code is theirs, made on another device. */
  codeIsMine(): Promise<void> {
    return this.act(async (c) => {
      const { recoveryVersion } = await this.me(c);
      // The same version: a restart may just have finished, and its code has not been seen yet.
      if (recoveryVersion !== c.on.known) await this.know(c, recoveryVersion);
    });
  }

  /**
   * New keys, an empty server, and only this device stays connected. Everything here is sent again.
   *
   * Call `sync` first. When something would be lost, nothing happens and the answer names it: show it, then call this with
   * `anyway`. Undefined means done. Then show `recoveryCode()`.
   *
   * After an error it may have worked or not. `sync` finds out, and never sends it again. As long as `status.unfinished`
   * says `restart`, it has not worked: call this again, first without `anyway`, because others may have sent newer work.
   */
  restart(anyway = false): Promise<ReturnType<typeof lostByRestart> | undefined> {
    return this.act(async (c, finished) => {
      // An earlier restart whose answer got lost is done now.
      if (finished) return undefined;
      const saved = (await this.book())!;
      const [rows, packages, words] = [
        await this.p.db.transaction(true, (rows) => ({ out: { wanted: mediaOf(rows), here: new Set((rows.media ?? []).map((m) => m.id)) } })),
        await this.get(c, "packages", `/packages?after=${saved.seen}`), await this.get(c, "words", "/words?after=0"),
      ];
      const lost = lostByRestart(
        { seen: saved.seen, due: saved.due, skipped: saved.skipped.map((x) => x.seq), files: rows.wanted.map((id) => [id, rows.here.has(id)] as const) }, { packages, words },
      );
      if (!lost.safe && !anyway) return lost;
      const secrets = (await this.secrets())!;
      // The same keys as the last time, because that request may still arrive.
      const s: Joining = { ...secrets, next: secrets.next ?? (await this.nextVault("restart")) };
      await this.save(s);
      await this.land(s, async () => {
        const got = await askFor("restart", this.p.network, s.server, "POST", "/restart", { ...way(c), json: sendOf(s.next) });
        return { token: got.token, known: got.recoveryVersion };
      });
      return undefined;
    });
  }

  // ---------------------------------------------------------------- syncing

  /** Does nothing without a connection. Safe to call often: calls at the same time become one. */
  sync(): Promise<SyncStatus> {
    return this.run();
  }
  /** The answer to `status.question`. It counts only while the same things are gone, else the question comes again. */
  answer(a: Answer): Promise<SyncStatus> {
    return this.run({ answer: a });
  }
  /**
   * Joins a backup file with this device, in place of replacing everything. Read it with `parseBackup`.
   *
   * Undefined: it is joined and saved here. It travels with this sync or a later one; `status` tells.
   * A question: nothing is joined, because things are gone here. Ask, then call this again with the file and the answer.
   * An error: nothing is joined.
   */
  async addBackup(add: Dump, answer?: Answer): Promise<Missing | undefined> {
    const o: Run = { add, answer };
    await this.run(o);
    if (o.joined) return undefined;
    if (o.question) return o.question;
    throw o.error ?? new SyncError("server_busy");
  }

  async status(): Promise<SyncStatus> {
    const [s, b] = [await this.secrets(), await this.book()];
    return {
      connection: s?.on && b ? "connected" : b?.removed ? "removed" : "none",
      ...(s?.next && b && { unfinished: s.next.via }), syncing: !!this.running, lastSynced: b?.lastSynced, problem: this.problem,
      ...(this.retryAt && { retryAt: this.retryAt.toISOString() }), question: this.question, storage: this.storage, newCodeNeeded: this.newCode, codeToWrite: !!s?.code && !!s.on,
      waiting: b?.state?.pending.length ?? 0, conflicts: b?.conflicts.length ?? 0, filesOnlyHere: Object.values(b?.files ?? {}).filter((x) => x === "cannot").length,
      unreadable: b?.skipped.length ?? 0, clockWarning: this.clock,
    };
  }
  /** What the learner wrote that lost. It holds learner text. */
  conflicts = async () => (await this.book())?.conflicts ?? [];
  conflictsSeen(): Promise<void> {
    return this.alone(async () => void (await this.change((b) => ({ ...b, conflicts: [] }))));
  }

  private run(o: Run = {}): Promise<SyncStatus> {
    if (this.running && !o.answer && !o.add) return this.running;
    const now: Promise<SyncStatus> = this.alone(async () => {
      const off = !(await this.connected()), idle = off || (this.retryAt && this.p.now() < this.retryAt);
      try {
        if (idle) {
          o.error = new SyncError(off ? "not_connected" : "daily_limit");
          return;
        }
        this.running = now;
        this.problem = this.retryAt = undefined;
        await this.tell();
        await this.connectedDo(() => this.round(o));
      } catch (e) {
        this.failed(e);
        o.error = new SyncError(this.problem!);
      } finally {
        this.running = undefined;
        if (!idle) await this.tell();
      }
    }).then(() => this.status());
    this.running ??= now;
    return now;
  }

  private async round(o: Run): Promise<void> {
    const { answer, add } = o;
    let c = await this.need();
    // Words first and the devices after them: the other way round, an extension connected in between would look removed.
    const waiting = await this.readWords(c);
    const me = await this.me(c);
    const words = await this.openWords(c, waiting, new Set(me.devices.map((d) => d.id)));
    if (add) for (const m of add.data.media ?? []) await this.keepFile(m as { id: string; data: string }, add);

    for (let left = 5; ; left--) {
      if (!left) throw new SyncError("server_busy");
      const book = await this.settle(c.on), news = await this.fetchNews(c, book);
      if (!news) continue;
      const got = await this.p.db.transaction(true, (rows, saved) => {
        if (!saved || saved.seen !== book.seen || saved.vault !== book.vault || saved.device !== book.device) return { out: undefined };
        const mine = withWords(rows, saved, words, news.records, this.p.wordsDeck, this.p.now(), () => this.uuid());
        const input = { state: saved.state, rows: mine.rows, remote: news.records, clock: { device: saved.device, now: this.p.now() }, ...(add && { add: recordsOfBackup(add) }) };
        let r = syncDevice(input), restored = false;
        if (r.confirm && answer && same(r.confirm, answer.question)) {
          r = syncDevice({ ...input, missing: answer.choice });
          restored = answer.choice === "restore";
        }
        if (r.confirm || r.idInUse) return { out: { r, restored } };
        for (const t of ["decks", "cards"] as const) {
          const known = new Set([...(r.changes.put[t] ?? []).map((x) => x.id), ...(r.changes.del[t] ?? [])]);
          const more = mine[t].filter((x) => !known.has(x.id));
          if (more.length) r.changes.put[t] = [...(r.changes.put[t] ?? []), ...more];
        }
        const next: Book = {
          ...saved, state: r.state, seen: news.seen, skipped: news.skipped, app: this.p.app, conflicts: [...saved.conflicts, ...r.conflicts],
          words: [...saved.words.filter((w) => !words.some((x) => x.id === w.id)), ...words.map((w) => ({ id: w.id, card: w.card.id }))],
        };
        return { out: { r, restored }, book: pack(next, () => newId(this.p.crypto)), changes: r.changes };
      });
      if (!got) continue;
      this.clock = got.r.clockWarning;
      this.question = got.r.confirm ?? undefined;
      if (got.r.idInUse) {
        // This phone was copied or restored from a system backup. `settle` renames what waits.
        const s = (await this.secrets())!;
        await this.save({ ...s, on: { ...s.on!, device: this.deviceId() } });
        c = await this.need();
        continue;
      }
      if (got.r.confirm) {
        o.question = got.r.confirm;
        return;
      }
      o.joined = true;
      if (got.restored) await this.p.db.applyContent();
      break;
    }

    // With a full server the rest still helps: it brings what is missing here, and tidying frees space.
    const full = await this.push(c).then(() => undefined, (e) => { if (e instanceof SyncError && e.code === "server_full") return e; throw e; });
    await this.dropWords(c);
    await this.sendFiles(c);
    await this.fetchFiles(c);
    await this.tidy(c, me.packages);
    if (full) throw full;
    await this.change((b) => ({ ...b, lastSynced: this.p.now().toISOString() }));
  }

  /** Makes the book fit the connection: new after joining, compared from zero after a restart or with a new device id. */
  private settle(on: On): Promise<Book> {
    return this.p.db.transaction(false, (_, b = newBook(this.p.app)) => {
      if (b.vault === on.vaultId && b.device === on.device) return { out: b };
      const state = b.state && b.device && b.device !== on.device ? renameDevice(b.state, b.device, on.device) : b.state;
      const book: Book = { ...fromZero({ ...b, state }), vault: on.vaultId, device: on.device, startedOver: undefined, due: false, removed: undefined };
      return { out: book, book };
    });
  }

  /** Everything new, opened and checked. Undefined: begin again. Nothing is saved here, so nothing can be skipped. */
  private async fetchNews(c: Connected, book: Book): Promise<{ records: SyncRecord[]; skipped: Book["skipped"]; seen: number } | undefined> {
    let list = await this.get(c, "packages", `/packages?after=${book.seen}`);
    const over = startOver(book.seen, list.last, { before: book.startedOver ? new Date(book.startedOver) : undefined, due: book.due }, this.p.now());
    if (over.now) {
      await this.change((b) => ({ ...fromZero(b), startedOver: this.p.now().toISOString(), due: false }));
      return undefined;
    }
    if (over.due !== book.due) await this.change((b) => ({ ...b, due: over.due }));

    const records: SyncRecord[] = [], skipped: Book["skipped"] = [];
    const readOne = async (seq: number, id?: string) => {
      const body = await this.send(c, "GET", `/packages/${seq}`);
      // The list names the id; a skipped package is found by its number, and its id comes from the list as well.
      const got = await this.unlock(c, id!, body);
      records.push(...got.records);
      if (got.why) skipped.push({ seq, why: got.why });
    };
    if (book.app === this.p.app) skipped.push(...book.skipped);
    else for (const x of book.skipped) {
      const page = await this.get(c, "packages", `/packages?after=${x.seq - 1}`);
      if (page.items[0]?.seq === x.seq) await readOne(x.seq, page.items[0].id).catch((e) => { if (!isGone(e)) throw e; });
    }
    let seen = book.seen;
    for (;;) {
      for (const p of list.items) {
        try {
          await readOne(p.seq, p.id);
        } catch (e) {
          // Tidied a moment ago. Its content is in a newer package.
          if (isGone(e)) return undefined;
          throw e;
        }
        seen = p.seq;
      }
      if (!list.more || !list.items.length) return { records, skipped, seen };
      list = await this.get(c, "packages", `/packages?after=${seen}`);
    }
  }

  /** One package. A record from a newer app stops everything; a package that does not open is only noted. */
  private async unlock(c: Connected, id: string, body: Bytes): Promise<{ records: SyncRecord[]; why?: Book["skipped"][number]["why"] }> {
    let raw: unknown[], why: Book["skipped"][number]["why"] | undefined;
    try {
      raw = await openPackage(this.p.crypto, c.key, c.on.vaultId, id, body);
    } catch (e) {
      if (!(e instanceof BoxError) || e.code === "update_app" || e.code === "no_crypto") throw e;
      return { records: [], why: e.code };
    }
    const records = raw.flatMap((r) => {
      try {
        return parseRecord(r);
      } catch (e) {
        if (!(e instanceof RecordError) || e.code === "update_app") throw e instanceof RecordError ? new SyncError("update_app") : e;
        why = "damaged";
        return [];
      }
    });
    return { records, why };
  }

  private async push(c: Connected): Promise<void> {
    for (;;) {
      const next = (await this.change((b) => pack(b, () => newId(this.p.crypto)))).outbox[0];
      if (!next) return;
      const body = await lockPackage(this.p.crypto, c.key, c.on.vaultId, next.id, next.records);
      // `stored: false` means that an earlier try had arrived. The id always goes with these records, so both are fine.
      const { seq } = await this.get(c, "sent", `/packages/${next.id}`, "PUT", { body });
      await this.change((b) => ({
        ...b, state: b.state && acknowledge(b.state, next.records), outbox: b.outbox.filter((x) => x.id !== next.id), seen: seq === b.seen + 1 ? seq : b.seen,
      }));
    }
  }

  // ---------------------------------------------------------------- words from the extension

  private async readWords(c: Connected): Promise<AnswerOf<"words">> {
    const all = await this.get(c, "words", "/words?after=0");
    for (let page = all; page.more && page.items.length; all.items.push(...page.items)) page = await this.get(c, "words", `/words?after=${page.items.at(-1)!.seq}`);
    return all;
  }
  private async openWords(c: Connected, { keys, items }: AnswerOf<"words">, devices: Set<string>): Promise<Word[]> {
    const words: Word[] = [];
    for (const w of items) {
      const lock = keys.find((k) => k.deviceId === w.deviceId);
      if (!lock) continue;
      try {
        const key = await openWordsKey(this.p.crypto, c.key, c.on.vaultId, lock.inviteHash, lock.body);
        const word = await openWord(this.p.crypto, key, c.on.vaultId, w.id, w.body);
        words.push({ id: w.id, card: await cardOfWord(this.p.crypto, lock.inviteHash, w.id, word, "-", this.p.now()) });
      } catch (e) {
        if (dropsWord(e, !devices.has(w.deviceId))) await this.send(c, "DELETE", `/words/${w.id}`);
        else if (!(e instanceof BoxError) || e.code === "no_crypto") throw e;
      }
    }
    return words;
  }
  /** Only words whose card, or its deletion, is on the server. Until then this device may be the only one that has it. */
  private async dropWords(c: Connected): Promise<void> {
    const b = (await this.book())!;
    const waits = new Set(b.state?.pending), has = new Set(b.state?.records.map(recordKey));
    for (const w of b.words) {
      if (![`cards/${w.card}`, `hidden/${w.card}`].some((k) => has.has(k) && !waits.has(k))) continue;
      await this.send(c, "DELETE", `/words/${w.id}`);
      await this.change((now) => ({ ...now, words: now.words.filter((x) => x.id !== w.id) }));
    }
  }

  // ---------------------------------------------------------------- pictures and sounds

  private files = () => this.p.db.transaction(true, (rows) => {
    const here = new Set((rows.media ?? []).map((m) => m.id as string)), wanted = mediaOf(rows);
    return { out: { here: wanted.filter((id) => here.has(id)), missing: wanted.filter((id) => !here.has(id)) } };
  });
  private mark = (id: string, how: "up" | "cannot") => this.change((b) => ({ ...b, files: { ...b.files, [id]: how } }));

  private async sendFiles(c: Connected): Promise<void> {
    if (this.storage === "no_files" || this.storage === "full") return;
    const { files } = (await this.book())!;
    for (const id of (await this.files()).here) {
      if (files[id]) continue;
      const data = await this.p.db.file(id);
      if (data === undefined) continue;
      let file: LockableFile;
      try {
        if (!isId(id)) throw new BoxError("invalid");
        file = await prepareFile(this.p.crypto, data);
      } catch (e) {
        if (!(e instanceof BoxError) || e.code === "no_crypto") throw e;
        await this.mark(id, "cannot");
        continue;
      }
      try {
        await this.sendFile(c, id, file);
      } catch (e) {
        // Cards and answers still have room.
        if (!(e instanceof SyncError) || e.code !== "server_full") throw e;
        this.storage = "no_files";
        return;
      }
      await this.mark(id, "up");
    }
  }
  private fileState = (c: Connected, id: string) => this.get(c, "file", `/files/${id}`).catch((e) => { if (isGone(e)) return undefined; throw e; });
  private async sendFile(c: Connected, id: string, file: LockableFile): Promise<void> {
    let there = await this.fileState(c, id);
    for (;;) {
      if (there && there.of === file.of && !there.missing.length) return;
      const parts = there?.of === file.of ? there.missing : Array.from({ length: file.of }, (_, i) => i + 1);
      if (there && there.of !== file.of) await this.send(c, "DELETE", `/files/${id}`);
      for (const n of parts) await this.get(c, "file", `/files/${id}/${n}?of=${file.of}`, "PUT", { body: await lockFilePart(this.p.crypto, c.key, c.on.vaultId, id, file, n) });
      if (parts.length === file.of) return;
      // Some parts were there before, perhaps from another version of the file. Nobody else notices while the original is here.
      try {
        await this.getFile(c, id, file.of);
        return;
      } catch (e) {
        if (!(e instanceof BoxError)) throw e;
        await this.send(c, "DELETE", `/files/${id}`);
        there = undefined;
      }
    }
  }
  private async getFile(c: Connected, id: string, of: number): Promise<string> {
    const parts: Bytes[] = [];
    for (let n = 1; n <= of; n++) parts.push(await this.send(c, "GET", `/files/${id}/${n}`));
    return openFile(this.p.crypto, c.key, c.on.vaultId, id, parts);
  }
  private async fetchFiles(c: Connected): Promise<void> {
    const { askAgain } = (await this.book())!, now = this.p.now().getTime();
    for (const id of (await this.files()).missing) {
      if (!isId(id) || Date.parse(askAgain[id] ?? "") > now) continue;
      const later = (hours: number) => this.change((b) => ({ ...b, askAgain: { ...b.askAgain, [id]: new Date(now + hours * HOUR).toISOString() } }));
      const there = await this.fileState(c, id);
      // The device that has it has not sent it yet.
      if (!there || there.missing.length) {
        await later(1);
        continue;
      }
      try {
        await this.p.db.saveFile(id, await this.getFile(c, id, there.of));
        await this.mark(id, "up");
      } catch (e) {
        if (!(e instanceof BoxError) && !isGone(e)) throw e;
        await later(24);
      }
    }
  }
  /** From a backup file that is joined. */
  private async keepFile(m: { id: string; data: string }, from: Dump): Promise<void> {
    if (typeof m.data === "string" && mediaOf(from.data).includes(m.id) && (await this.p.db.file(m.id)) === undefined) await this.p.db.saveFile(m.id, m.data);
  }

  // ---------------------------------------------------------------- tidying

  /**
   * Joins many small packages into one. The new one gets the highest number, so every device reads it again, and nothing
   * is lost when another device or a lost answer comes in between. It never touches a package that did not open here.
   */
  private async tidy(c: Connected, count: number): Promise<void> {
    if (count <= TIDY_FROM) return;
    try {
      const { seen, skipped } = (await this.book())!, closed = new Set(skipped.map((x) => x.seq));
      const small = (await this.get(c, "packages", "/packages?after=0")).items.filter((p) => p.seq <= seen && !closed.has(p.seq) && p.bytes < MAX_PACKAGE / 4);
      if (small.length < LIST_LIMIT / 2) return;
      const records: SyncRecord[] = [];
      for (const p of small) {
        const got = await this.unlock(c, p.id, await this.send(c, "GET", `/packages/${p.seq}`));
        if (got.why) return;
        records.push(...got.records);
      }
      const { packages, tooLarge } = splitRecords(toSet(records).values());
      if (tooLarge.length || !packages.length) return;
      for (const [i, list] of packages.entries()) {
        const id = newId(this.p.crypto), last = i === packages.length - 1;
        await this.get(c, "sent", `/packages/${id}${last ? `?replaces=${small.map((p) => p.seq).join()}` : ""}`, "PUT", { body: await lockPackage(this.p.crypto, c.key, c.on.vaultId, id, list) });
      }
    } catch (e) {
      // Another device was faster. Everything else can be tried again next time too: the sync itself is complete.
      if (!(e instanceof SyncError)) throw e;
    }
  }

  // ---------------------------------------------------------------- small helpers

  private alone<T>(work: () => Promise<T>): Promise<T> {
    const now = this.line.then(() => (this.p.alone ? this.p.alone(work) : work())).catch((e) => { throw e instanceof BoxError ? new SyncError(e.code) : e; });
    this.line = now.catch(() => {});
    return now;
  }
  /** For a button that needs the connection. */
  private act<T>(work: (c: Connected, finished: boolean) => Promise<T>): Promise<T> {
    return this.alone(async () => {
      try {
        return await this.connectedDo(async (finished) => work(await this.need(), finished));
      } finally {
        await this.tell();
      }
    });
  }
  /**
   * First asks whether a restart had worked whose answer got lost. The request can also arrive while `work` runs. Then
   * the server does not know the old token any more, so it asks once more before it deletes a key.
   */
  private async connectedDo<T>(work: (finished: boolean) => Promise<T>): Promise<T> {
    const finished = await this.finishRestart();
    try {
      return await work(finished);
    } catch (e) {
      if (!(e instanceof SyncError) || e.code !== "not_connected") throw e;
      if (await this.finishRestart()) return work(true);
      await this.removed();
      throw e;
    }
  }
  private failed(e: unknown): void {
    if (!(e instanceof SyncError) && !(e instanceof BoxError)) throw e;
    this.problem = e.code;
    if (e.code === "daily_limit") this.retryAt = nextDay(this.p.now());
    if (e.code === "server_full") this.storage = "full";
  }
  private tell = async () => this.p.onStatus?.(await this.status());

  private uuid(): string {
    const b = randomBytes(this.p.crypto, 16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    return hex(b).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  }
  private deviceId = () => hex(randomBytes(this.p.crypto, 16));

  private async secrets(): Promise<Secrets | undefined> {
    const text = await this.p.secrets.read();
    if (text === undefined) return undefined;
    try {
      return JSON.parse(text) as Secrets;
    } catch {
      // The original error would quote the text.
      throw new SyncError("damaged");
    }
  }
  private save = (s: Secrets) => this.p.secrets.write(JSON.stringify(s));
  private book = () => this.p.db.transaction(false, (_, book) => ({ out: book }));
  private change(work: (b: Book) => Book): Promise<Book> {
    return this.p.db.transaction(false, (_, b) => {
      if (!b) throw new SyncError("not_connected");
      const book = work(b);
      return { out: book, ...(book !== b && { book }) };
    });
  }

  /** Keys without a book are left over from an app that was deleted: they are not used. */
  private async connected(): Promise<Secrets | undefined> {
    const s = await this.secrets();
    return s?.on && (await this.book()) ? s : undefined;
  }
  private async need(): Promise<Connected> {
    const s = await this.connected();
    if (!s) throw new SyncError("not_connected");
    return { server: s.server, on: s.on!, key: keyOf(s.on!.key) };
  }
  /** Before joining a server. The book is there before the first secret, so that a crash in between cannot hide a claim. */
  private async start(): Promise<Secrets | undefined> {
    const had = await this.book(), s = had && (await this.secrets());
    if (s?.on) throw new SyncError("already_connected");
    if (!had) await this.p.db.transaction(false, () => ({ out: undefined, book: newBook(this.p.app) }));
    return s;
  }
  private async forget(): Promise<void> {
    await this.p.secrets.clear();
    await this.p.db.transaction(false, () => ({ out: undefined, book: null }));
    this.problem = this.retryAt = this.question = undefined;
    [this.storage, this.newCode, this.clock] = ["fine", false, false];
    await this.tell();
  }
  /** The key goes, and all learning data stays. The book stays too, so that work from now on is known when it joins again. */
  private async removed(): Promise<void> {
    if (!(await this.connected())) return;
    await this.p.secrets.clear();
    await this.change((b) => ({ ...b, removed: true }));
  }

  private send = (c: Connected, method: string, path: string) => ask(this.p.network, c.server, method, path, way(c));
  private get = <K extends Parameters<typeof askFor>[0]>(c: Connected, kind: K, path: string, method = "GET", more: { body?: Bytes } = {}) =>
    askFor(kind, this.p.network, c.server, method, path, { ...way(c), ...more });

  private async me(c: Connected): Promise<AnswerOf<"me">> {
    const me = await this.get(c, "me", "/me");
    this.storage = storageOf(me.usedBytes, me.maxBytes);
    this.newCode = newCodeNeeded(c.on.known, me.recoveryVersion);
    return me;
  }
  private async remove(c: Connected, id: string): Promise<AnswerOf<"removed">> {
    if (!isId(id)) throw new SyncError("invalid");
    const got = await this.get(c, "removed", `/devices/${id}`, "DELETE");
    this.newCode = newCodeNeeded(c.on.known, got.recoveryVersion);
    return got;
  }
  private async changeCode(c: Connected, from: number): Promise<void> {
    const code = newCode(this.p.crypto, "recovery");
    const { recoveryVersion } = await askFor("recovery", this.p.network, c.server, "PUT", "/recovery", { ...way(c), json: { from, ...(await lockRecovery(this.p.crypto, code, c.on.vaultId, c.key)) } });
    await this.know(c, recoveryVersion, code.text);
  }
  private async know(c: Connected, known: number, code?: string): Promise<void> {
    const s = (await this.secrets())!;
    c.on.known = known;
    await this.save({ ...s, on: { ...s.on!, known }, code });
    this.newCode = false;
  }

  private async join(server: string, me: DeviceInfo, got: { token: string; vaultId: string; recoveryVersion: number }, open: () => Promise<DataKey>): Promise<void> {
    let key: DataKey;
    try {
      key = await open();
    } catch (e) {
      await ask(this.p.network, server, "DELETE", "/me", { token: got.token }).catch(() => {});
      throw e;
    }
    await this.save({ v: 1, server, me, on: { vaultId: got.vaultId, key: toBase64url(key), token: got.token, device: this.deviceId(), known: got.recoveryVersion } });
    await this.joined();
  }
  private async joined(): Promise<void> {
    this.problem = this.retryAt = this.question = undefined;
    this.newCode = false;
    await this.settle((await this.need()).on);
    await this.tell();
  }

  private async nextVault(via: Next["via"]): Promise<Next> {
    const { key, code, send } = await newVault(this.p.crypto);
    return { via, key: toBase64url(key), code: code.text, ...send };
  }

  /** Only asks. The old connection stays in use until the restart has worked, and only the button sends it again. */
  private async finishRestart(): Promise<boolean> {
    const s = await this.connected();
    return s?.next?.via === "restart" && this.landed(s as Joining);
  }

  /** Whether a claim or restart had worked although its answer got lost: only then the server knows its recovery code. */
  private async landed(s: Joining): Promise<boolean> {
    const got = await askFor("recover", this.p.network, s.server, "POST", "/recover", { json: { recoveryProof: s.next.recoveryProof, device: s.me } })
      .catch((e) => { if (e instanceof SyncError && e.code === "not_allowed") return undefined; throw e; });
    if (!got) return false;
    await this.moveIn(s, got.token, got.recoveryVersion);
    // Nobody else had this code, so every other row is this device before the answer got lost.
    const c = await this.need();
    for (const d of (await this.me(c)).devices) if (!d.current) await this.remove(c, d.id);
    return true;
  }

  /**
   * Sends a claim or a restart. The new keys are saved already, and go only when the server has clearly said no, and does
   * not know them either: the same request may have arrived twice.
   */
  private async land(s: Joining, go: () => Promise<{ token: string; known: number }>): Promise<void> {
    let got: { token: string; known: number };
    try {
      got = await go();
    } catch (e) {
      if (!(e instanceof SyncError) || !["invalid", "not_allowed", "already_set_up", "vault_changed"].includes(e.code)) throw e;
      if (await this.landed(s)) return;
      if (s.next.via === "claim") await this.p.secrets.clear();
      else await this.save({ ...s, next: undefined });
      throw e;
    }
    await this.moveIn(s, got.token, got.known);
  }
  private async moveIn({ server, me, on, next }: Joining, token: string, known: number): Promise<void> {
    await this.save({ v: 1, server, me, code: next.code, on: { vaultId: next.vaultId, key: next.key, token, device: on?.device ?? this.deviceId(), known } });
    await this.joined();
  }
}

const way = (c: Connected) => ({ token: c.on.token, vault: c.on.vaultId });
const sendOf = ({ vaultId, recoveryProof, recoveryBody }: Next) => ({ vaultId, recoveryProof, recoveryBody });
function address(text: string): string {
  const server = readServer(text);
  if (!server) throw new SyncError("wrong_address");
  return server;
}
/** A screen reads the code with `readCode` first, to name the group with the mistake. */
function read<K extends CodeKind>(kind: K, text: string): Code<K> {
  const got = readCode(kind, text);
  if (!got.ok) throw new SyncError("wrong_code");
  return got.code;
}

/** The rows with a card for each new word. A card that is here, was deleted, or comes from another device is left alone. */
function withWords(rows: DeviceRows, book: Book, words: Word[], remote: SyncRecord[], deckName: string, now: Date, uuid: () => string) {
  const known = new Set([...(rows.cards ?? []).map((c) => c.id as string), ...idList(metaOf(rows, "hidden")), ...[...(book.state?.records ?? []), ...remote].filter((r) => r.table === "cards").map((r) => r.id)]);
  const fresh = words.filter((w) => !known.has(w.card.id));
  if (!fresh.length) return { rows, cards: [], decks: [] };
  const deck = (rows.decks ?? []).find((d) => d.name === deckName);
  const decks = deck ? [] : [{ id: uuid(), name: deckName, createdAt: now.toISOString() }];
  const cards = fresh.map((w): Record<string, unknown> => ({ ...w.card, deckId: deck?.id ?? decks[0].id }));
  return { rows: { ...rows, decks: [...(rows.decks ?? []), ...decks], cards: [...(rows.cards ?? []), ...cards] } as DeviceRows, cards, decks: decks as Record<string, unknown>[] };
}
