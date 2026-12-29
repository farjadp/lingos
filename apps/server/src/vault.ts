import { DurableObject, type State } from "cloudflare:workers";
import type { z } from "zod";
import {
  API_VERSION, BOX_EXTRA, DEFAULT_MAX_BYTES, ERRORS, findRoute, INVITE_MINUTES, LIST_LIMIT, MAX_BODY, MAX_DEVICES, MAX_INVITES, MAX_WAITING_WORDS, MAX_WORDS_EACH, maxBody, mayUse, newId, newToken, readAfter, readCode, readPart, readReplaces, Requests, storageOf,
  storedHash, UNFINISHED_DAYS, VAULT_HEADER, webCrypto, WORDS_LIMIT, type AnswerOf, type RequestOf, type Role, type Route,
} from "@lingos/core/src/sync-box";
import { VECTORS } from "@lingos/core/src/sync-box/vectors";
import { codeOf, failure, readBody, readJson, Refused, tokenOf } from "./http";
import type { Env } from "./index";
import { DATA_TABLES, MIGRATIONS } from "./schema";

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
/** The free plan ends at 1 GB for one object. With a full disk not even deleting is sure to work, so stay below it. */
const MOST_BYTES = 950_000_000;
/** The shortest part: the fingerprint and one byte, locked. */
const LEAST_PART = BOX_EXTRA + 33;

type Server = { vault_id: string; recovery_hash: string; recovery_body: string; recovery_version: number };
type DeviceRecord = { id: string; name: string; kind: AnswerOf<"me">["devices"][number]["kind"]; role: Role; created_at: string; last_seen: string };
type Secret = ["recovery" | "invite", string];

/** Everything that needs waiting is ready before a handler runs: the body is read, the hashes are made. */
interface Call {
  id: string;
  part: number;
  query: URLSearchParams;
  body: ArrayBuffer;
  json: unknown;
  /** Hash of the proof or invite id in the body. */
  hash: string;
  /** For a device that is added now. */
  token: string;
  tokenHash: string;
  me: DeviceRecord;
}
type Handler = (c: Call) => Response;
type Key<R = Route> = R extends Route ? `${R["method"]} ${R["path"]}` : never;

const ok = (body: unknown, status = 200) => Response.json(body, { status });
const done = () => new Response(null, { status: 204 });
const bytes = (body: ArrayBuffer) => new Response(body, { headers: { "content-type": "application/octet-stream" } });

/**
 * The one object that holds everything. It keeps locked packages and never learns what is in them.
 *
 * Each request changes the database in one step without a pause, and checks the token again inside that step. So two
 * claims at once, or a device that was removed a moment ago, cannot slip in between.
 */
export class Vault extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  private crypto = webCrypto();

  constructor(state: State, env: Env) {
    super(state, env);
    state.storage.transactionSync(() => {
      this.sql.exec("CREATE TABLE IF NOT EXISTS migrations (n INTEGER PRIMARY KEY)");
      const { n } = this.one<{ n: number }>("SELECT count(*) AS n FROM migrations")!;
      MIGRATIONS.slice(n).forEach((m, i) => {
        this.sql.exec(m);
        this.sql.exec("INSERT INTO migrations VALUES (?)", n + i);
      });
    });
  }

  protected now() {
    return Date.now();
  }

  async fetch(req: Request): Promise<Response> {
    try {
      return await this.handle(req);
    } catch (e) {
      return failure(codeOf(e));
    }
  }

  private async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const found = findRoute(req.method, url.pathname);
    if (!found) throw new Refused("missing");
    const { route, id = "", part = 0 } = found;
    const vaultId = req.headers.get(VAULT_HEADER);
    const token = tokenOf(req);
    const mine = token ? await storedHash(this.crypto, "token", token) : "";
    // Before the body is read, so that only a connected device can send a large one.
    if (route.access !== "open") this.device(route, mine, vaultId);

    const key = `${route.method} ${route.path}` as Key;
    const input = this.inputs[key];
    const body = route.method === "GET" || route.method === "DELETE" ? new ArrayBuffer(0) : await readBody(req, maxBody(route));
    const parsed = input?.schema.safeParse(readJson(body));
    if (parsed && !parsed.success) throw new Refused("invalid");
    const secret = input?.secret?.(parsed?.data as never);
    const fresh = newToken(this.crypto);
    const call = {
      id, part, query: url.searchParams, body, json: parsed?.data, token: fresh, tokenHash: await storedHash(this.crypto, "token", fresh),
      hash: secret ? await storedHash(this.crypto, ...secret) : "",
    };

    // Nothing waits from here on. Tidying is a step of its own, because a refused request undoes what its handler wrote.
    this.ctx.storage.transactionSync(() => this.tidyUp());
    return this.ctx.storage.transactionSync(() => {
      const me = route.access === "open" ? undefined : this.device(route, mine, vaultId);
      if (me) this.seen(me);
      return this.handlers[key]({ ...call, me: me! });
    });
  }

  // Small helpers.

  private one<T>(query: string, ...values: (string | number)[]): T | undefined {
    return this.sql.exec<T>(query, ...values).toArray()[0];
  }
  private server = () => this.one<Server>("SELECT * FROM server");
  private iso = () => new Date(this.now()).toISOString();
  private max = () => {
    const n = Math.floor(Number(this.env.MAX_BYTES));
    return n > 0 ? Math.min(n, MOST_BYTES) : DEFAULT_MAX_BYTES;
  };
  private storage = () => storageOf(this.sql.databaseSize, this.max());
  private clear = (tables: string[]) => tables.forEach((t) => this.sql.exec(`DELETE FROM ${t}`));
  private clearAll = () => this.clear([...DATA_TABLES, "devices", "server"]);

  private device(route: Route, tokenHash: string, vaultId: string | null): DeviceRecord {
    const me = tokenHash ? this.one<DeviceRecord>("SELECT id, name, kind, role, created_at, last_seen FROM devices WHERE token_hash = ?", tokenHash) : undefined;
    if (!me) throw new Refused("not_connected");
    if (!mayUse(me.role, route)) throw new Refused("not_allowed");
    if (route.access === "full" && vaultId !== this.server()?.vault_id) throw new Refused("vault_changed");
    return me;
  }
  private devices(me: DeviceRecord): AnswerOf<"me">["devices"] {
    return this.sql.exec<DeviceRecord>("SELECT * FROM devices ORDER BY created_at, id").toArray()
      .map((d) => ({ id: d.id, name: d.name, kind: d.kind, role: d.role, createdAt: d.created_at, lastSeen: d.last_seen, current: d.id === me.id }));
  }
  private isFull = () => this.one<{ n: number }>("SELECT count(*) AS n FROM devices")!.n >= MAX_DEVICES;
  private after(query: URLSearchParams): number {
    const after = readAfter(query.get("after"));
    if (after === undefined) throw new Refused("invalid");
    return after;
  }
  private addDevice(c: Call, device: RequestOf<"recover">["device"], role: Role): string {
    const id = newId(this.crypto);
    this.sql.exec("INSERT INTO devices VALUES (?, ?, ?, ?, ?, ?, ?)", id, device.name, device.kind, role, c.tokenHash, this.iso(), this.iso());
    return id;
  }
  /** Its open invites go too: a stolen device may have made one just before. */
  private removeDevice(id: string): boolean {
    const gone = this.one("DELETE FROM devices WHERE id = ? RETURNING id", id) !== undefined;
    this.sql.exec("DELETE FROM invites WHERE made_by = ?", id);
    this.dropWordsKey(id);
    return gone;
  }
  /** The key of a removed extension stays until the words it locked are read. */
  private dropWordsKey(deviceId: string) {
    this.sql.exec(
      "DELETE FROM words_keys WHERE device_id = ?1 AND NOT EXISTS (SELECT 1 FROM devices WHERE id = ?1) AND NOT EXISTS (SELECT 1 FROM words WHERE device_id = ?1)",
      deviceId,
    );
  }

  private file = (id: string) => this.one<{ of: number; done: number }>("SELECT of, done FROM files WHERE id = ?", id);
  private missing(id: string, of: number): number[] {
    const here = new Set(this.sql.exec<{ n: number }>("SELECT n FROM parts WHERE file_id = ?", id).toArray().map((p) => p.n));
    return Array.from({ length: of }, (_, i) => i + 1).filter((n) => !here.has(n));
  }
  private dropFile(id: string) {
    this.sql.exec("DELETE FROM parts WHERE file_id = ?", id);
    this.sql.exec("DELETE FROM files WHERE id = ?", id);
  }

  /** With each request, because there is no timer. Writes only when there is something to do. */
  private tidyUp() {
    const now = this.now();
    // The locked key goes at once. The rest stays a day, so that a late code is called expired and not wrong.
    this.sql.exec("UPDATE invites SET body = '', words_key = NULL WHERE expires_at <= ? AND body != ''", now);
    this.sql.exec("DELETE FROM invites WHERE expires_at <= ?", now - DAY);
    for (const f of this.sql.exec<{ id: string }>("SELECT id FROM files WHERE done = 0 AND touched_at <= ?", now - UNFINISHED_DAYS * DAY).toArray()) this.dropFile(f.id);
  }
  /** Only the day, so that not every request writes. */
  private seen(me: DeviceRecord) {
    if (me.last_seen.slice(0, 10) !== this.iso().slice(0, 10)) this.sql.exec("UPDATE devices SET last_seen = ? WHERE id = ?", this.iso(), me.id);
  }

  /** Only a code made by the app counts. A word somebody made up, or the published example, keeps the server closed. */
  private setupCode(): ReturnType<typeof readCode<"setup">> {
    const read = readCode("setup", this.env.SETUP_CODE ?? "");
    return read.ok && read.code.text === VECTORS.codes.setup ? { ok: false, why: "empty" } : read;
  }
  private setupIs(typed: string): boolean {
    const right = this.setupCode(), given = readCode("setup", typed);
    if (!right.ok || !given.ok) return false;
    let differs = 0;
    for (let i = 0; i < right.code.secret.length; i++) differs |= right.code.secret.charCodeAt(i) ^ given.code.secret.charCodeAt(i);
    return differs === 0;
  }

  // What comes in as JSON, and the secret in it that is looked up by its hash.

  private inputs: Partial<Record<Key, { schema: z.ZodType; secret?: (v: never) => Secret }>> = {
    "POST /claim": { schema: Requests.claim, secret: (v: RequestOf<"claim">) => ["recovery", v.recoveryProof] },
    "POST /recover": { schema: Requests.recover, secret: (v: RequestOf<"recover">) => ["recovery", v.recoveryProof] },
    "POST /connect": { schema: Requests.connect, secret: (v: RequestOf<"connect">) => ["invite", v.inviteId] },
    "POST /empty": { schema: Requests.empty },
    "POST /invites": { schema: Requests.invite },
    "PUT /recovery": { schema: Requests.recovery, secret: (v: RequestOf<"recovery">) => ["recovery", v.recoveryProof] },
    "POST /restart": { schema: Requests.restart, secret: (v: RequestOf<"restart">) => ["recovery", v.recoveryProof] },
    "POST /words": { schema: Requests.word },
  };

  // One entry for each route of the contract. TypeScript complains when one is missing.

  private handlers: Record<Key, Handler> = {
    "GET /status": () => ok({ app: "lingos", api: API_VERSION, state: this.server() ? "ready" : this.setupCode().ok ? "new" : "no_code" } satisfies AnswerOf<"status">),

    "POST /claim": (c) => {
      const v = c.json as RequestOf<"claim">;
      if (!this.setupIs(v.setupCode)) throw new Refused("not_allowed");
      if (this.server()) throw new Refused("already_set_up");
      this.sql.exec("INSERT INTO server VALUES (1, ?, ?, ?, 1, ?)", v.vaultId, c.hash, v.recoveryBody, this.iso());
      this.addDevice(c, v.device, "full");
      return ok({ token: c.token, recoveryVersion: 1 } satisfies AnswerOf<"claim">, 201);
    },

    "POST /recover": (c) => {
      const s = this.one<Server>("SELECT * FROM server WHERE recovery_hash = ?", c.hash);
      if (!s) throw new Refused("not_allowed");
      // This code is the last way back, so a full list must not stop it.
      // Of the devices whose last day is the longest ago the newest goes: whoever filled the list came after the owner.
      if (this.isFull()) this.removeDevice(this.one<DeviceRecord>("SELECT id FROM devices ORDER BY substr(last_seen, 1, 10), created_at DESC, rowid DESC LIMIT 1")!.id);
      this.addDevice(c, (c.json as RequestOf<"recover">).device, "full");
      return ok({ token: c.token, vaultId: s.vault_id, recoveryBody: s.recovery_body, recoveryVersion: s.recovery_version } satisfies AnswerOf<"recover">);
    },

    "POST /connect": (c) => {
      const s = this.server(), i = this.one<{ role: Role; body: string; words_key: string | null; expires_at: number; used_by: string | null; recovery_version: number }>("SELECT * FROM invites WHERE hash = ?", c.hash);
      if (!s || !i) throw new Refused("missing");
      if (i.used_by !== null) return ok({ error: "already_used", by: i.used_by } satisfies AnswerOf<"used">, ERRORS.already_used);
      if (i.expires_at <= this.now()) throw new Refused("expired");
      if (this.isFull()) throw new Refused("too_many");
      const { device } = c.json as RequestOf<"connect">;
      this.sql.exec("UPDATE invites SET body = '', words_key = NULL, used_by = ? WHERE hash = ?", device.name, c.hash);
      const id = this.addDevice(c, device, i.role);
      if (i.words_key) this.sql.exec("INSERT INTO words_keys VALUES (?, ?, ?)", id, c.hash, i.words_key);
      return ok({ token: c.token, vaultId: s.vault_id, role: i.role, body: i.body, recoveryVersion: i.recovery_version } satisfies AnswerOf<"connect">);
    },

    "POST /empty": (c) => {
      if (!this.setupIs((c.json as RequestOf<"empty">).setupCode)) throw new Refused("not_allowed");
      this.clearAll();
      return done();
    },

    "GET /me": ({ me }) =>
      ok({
        deviceId: me.id, devices: this.devices(me), usedBytes: this.sql.databaseSize, maxBytes: this.max(),
        packages: this.one<{ n: number }>("SELECT count(*) AS n FROM packages")!.n, recoveryVersion: this.server()!.recovery_version,
      } satisfies AnswerOf<"me">),

    "DELETE /me": ({ me }) => {
      this.removeDevice(me.id);
      return done();
    },

    "DELETE /devices/:id": ({ id, me }) => {
      if (!this.removeDevice(id)) throw new Refused("missing");
      return ok({ devices: this.devices(me), recoveryVersion: this.server()!.recovery_version } satisfies AnswerOf<"removed">);
    },

    "POST /invites": (c) => {
      const v = c.json as RequestOf<"invite">;
      if (this.one("SELECT 1 FROM invites WHERE hash = ?", v.inviteHash)) throw new Refused("invalid");
      // For each device, so that a stolen one cannot use up the codes of the others.
      const { n } = this.one<{ n: number }>("SELECT count(*) AS n FROM invites WHERE made_by = ? AND used_by IS NULL AND expires_at > ?", c.me.id, this.now())!;
      if (n >= MAX_INVITES) throw new Refused("too_many");
      const expires = this.now() + INVITE_MINUTES * MINUTE;
      this.sql.exec("INSERT INTO invites (hash, made_by, role, body, words_key, expires_at, recovery_version) VALUES (?, ?, ?, ?, ?, ?, ?)", v.inviteHash, c.me.id, v.role, v.body, v.role === "words" ? v.wordsKey : null, expires, v.recoveryVersion);
      return ok({ expiresAt: new Date(expires).toISOString() } satisfies AnswerOf<"invite">, 201);
    },

    "PUT /recovery": (c) => {
      const v = c.json as RequestOf<"recovery">;
      // Another device was faster, and its code is the one that works.
      if (v.from !== this.server()!.recovery_version) throw new Refused("vault_changed");
      this.sql.exec("UPDATE server SET recovery_hash = ?, recovery_body = ?, recovery_version = recovery_version + 1", c.hash, v.recoveryBody);
      return ok({ recoveryVersion: v.from + 1 } satisfies AnswerOf<"recovery">);
    },

    "POST /restart": (c) => {
      const v = c.json as RequestOf<"restart">;
      const old = this.server()!;
      // Whoever knows the old recovery code must not come back with it.
      if (v.vaultId === old.vault_id || c.hash === old.recovery_hash) throw new Refused("invalid");
      this.clear(DATA_TABLES);
      this.sql.exec("DELETE FROM devices WHERE id != ?", c.me.id);
      this.sql.exec("UPDATE devices SET token_hash = ?", c.tokenHash);
      this.sql.exec("UPDATE server SET vault_id = ?, recovery_hash = ?, recovery_body = ?, recovery_version = recovery_version + 1", v.vaultId, c.hash, v.recoveryBody);
      return ok({ token: c.token, recoveryVersion: old.recovery_version + 1 } satisfies AnswerOf<"restart">);
    },

    "DELETE /data": () => {
      this.clearAll();
      return done();
    },

    "GET /packages": ({ query }) => {
      const items = this.sql.exec<{ seq: number; id: string; bytes: number }>("SELECT seq, id, bytes FROM packages WHERE seq > ? ORDER BY seq LIMIT ?", this.after(query), LIST_LIMIT + 1).toArray();
      return ok({ items: items.slice(0, LIST_LIMIT), more: items.length > LIST_LIMIT, last: this.one<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name = 'packages'")?.seq ?? 0 } satisfies AnswerOf<"packages">);
    },

    "GET /packages/:id": ({ id }) => {
      const p = /^\d{1,15}$/.test(id) ? this.one<{ body: ArrayBuffer }>("SELECT body FROM packages WHERE seq = ?", Number(id)) : undefined;
      if (!p) throw new Refused("missing");
      return bytes(p.body);
    },

    "PUT /packages/:id": ({ id, query, body }) => {
      const known = this.one<{ seq: number }>("SELECT seq FROM packages WHERE id = ?", id);
      if (known) return ok({ seq: known.seq, stored: false } satisfies AnswerOf<"sent">);
      const old = readReplaces(query.get("replaces"));
      if (!old || body.byteLength < BOX_EXTRA) throw new Refused("invalid");
      let freed = 0;
      for (const seq of old) {
        const p = this.one<{ bytes: number }>("DELETE FROM packages WHERE seq = ? RETURNING bytes", seq);
        // Another device joined it first. Everything here is undone, and that device's package holds the same.
        if (!p) throw new Refused("missing");
        freed += p.bytes;
      }
      if (freed < body.byteLength && this.storage() === "full") throw new Refused("server_full");
      const [{ seq }] = this.sql.exec<{ seq: number }>("INSERT INTO packages (id, bytes, body) VALUES (?, ?, ?) RETURNING seq", id, body.byteLength, body).toArray();
      return ok({ seq, stored: true } satisfies AnswerOf<"sent">, 201);
    },

    "GET /files/:id": ({ id }) => {
      const f = this.file(id);
      if (!f) throw new Refused("missing");
      return ok({ of: f.of, missing: this.missing(id, f.of) } satisfies AnswerOf<"file">);
    },

    "GET /files/:id/:part": ({ id, part }) => {
      const p = this.file(id)?.done ? this.one<{ body: ArrayBuffer }>("SELECT body FROM parts WHERE file_id = ? AND n = ?", id, part) : undefined;
      if (!p) throw new Refused("missing");
      return bytes(p.body);
    },

    "PUT /files/:id/:part": ({ id, part, query, body }) => {
      const of = readPart(query.get("of"));
      // Every part but the last is full, so a cut-off one is noticed here already.
      if (!of || part > of || body.byteLength < LEAST_PART || (part < of && body.byteLength !== MAX_BODY)) throw new Refused("invalid");
      const f = this.file(id);
      if (f?.done) {
        if (f.of !== of) throw new Refused("invalid");
        return ok({ of, missing: [] } satisfies AnswerOf<"file">);
      }
      if (this.storage() === "no_files" || this.storage() === "full") throw new Refused("server_full");
      if (f && f.of !== of) this.dropFile(id);
      this.sql.exec("INSERT OR IGNORE INTO parts VALUES (?, ?, ?)", id, part, body);
      const missing = this.missing(id, of);
      this.sql.exec("INSERT OR REPLACE INTO files VALUES (?, ?, ?, ?)", id, of, this.now(), missing.length ? 0 : 1);
      return ok({ of, missing } satisfies AnswerOf<"file">);
    },

    "DELETE /files/:id": ({ id }) => {
      this.dropFile(id);
      return done();
    },

    "GET /words": ({ query }) => {
      const items = this.sql.exec<{ seq: number; id: string; deviceId: string; body: string }>("SELECT seq, id, device_id AS deviceId, body FROM words WHERE seq > ? ORDER BY seq LIMIT ?", this.after(query), WORDS_LIMIT + 1).toArray();
      return ok({
        keys: this.sql.exec<{ deviceId: string; inviteHash: string; body: string }>("SELECT device_id AS deviceId, invite_hash AS inviteHash, body FROM words_keys").toArray(),
        items: items.slice(0, WORDS_LIMIT), more: items.length > WORDS_LIMIT,
      } satisfies AnswerOf<"words">);
    },

    "DELETE /words/:id": ({ id }) => {
      const w = this.one<{ device_id: string }>("DELETE FROM words WHERE id = ? RETURNING device_id", id);
      if (w) this.dropWordsKey(w.device_id);
      return done();
    },

    "POST /words": (c) => {
      const v = c.json as RequestOf<"word">;
      const known = this.one<{ device_id: string }>("SELECT device_id FROM words WHERE id = ?", v.id);
      if (known && known.device_id !== c.me.id) throw new Refused("invalid");
      if (known) return ok({});
      const { mine } = this.one<{ mine: number }>("SELECT count(*) AS mine FROM words WHERE device_id = ?", c.me.id)!;
      if (mine >= MAX_WORDS_EACH || this.one<{ n: number }>("SELECT count(*) AS n FROM words")!.n >= MAX_WAITING_WORDS || this.storage() === "full") throw new Refused("server_full");
      this.sql.exec("INSERT INTO words (id, device_id, body, created_at) VALUES (?, ?, ?, ?)", v.id, c.me.id, v.body, this.iso());
      return ok({}, 201);
    },
  };
}
