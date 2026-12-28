import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { DEFAULT_CONTENT, type SituationContent, type WordContent } from "@lingos/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAiSettings, listModels, PER_MINUTE, runAi, saveAiSettings, serviceFor, testModel, usageToday, type AiSettings } from "./ai";
import { accessKeyValid, hashPassword, login, logout, MAX_PER_CLIENT, sessionValid } from "./auth-core";
import {
  bulkContent, deleteContent, exportContent, getContent, importContent, listAudit, listContent, listHistory, publishedBundle,
  restoreAudit, saveContent, type SaveResult,
} from "./content";
import { openDatabase, type Database } from "./db";
import { getKey, keyStates, removeKey, saveKey, type Provider } from "./keys";

// TEST_DATABASE_URL runs the same tests on a real, empty PostgreSQL database.
let db: Database;
beforeAll(async () => {
  db = await openDatabase({ url: process.env.TEST_DATABASE_URL });
});
afterAll(() => db.close());

const good = (r: SaveResult) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
};
const word = { ...DEFAULT_CONTENT.word[0], id: undefined, headword: "draft-only" };

describe("content", () => {
  it("starts with the default content and stores JSON as objects", async () => {
    const b = await publishedBundle(db);
    expect(b.partner).toHaveLength(12);
    expect(b.situation).toEqual(DEFAULT_CONTENT.situation);
    expect(b.word.map((w) => w.id)).toEqual(DEFAULT_CONTENT.word.map((w) => w.id));
  });
  it("hides drafts until they are published", async () => {
    const a = good(await saveContent(db, { kind: "word", data: word, status: "draft" }));
    expect((await publishedBundle(db)).word.some((w) => w.id === a.id)).toBe(false);
    good(await saveContent(db, { id: a.id, kind: "word", data: word, status: "published", version: 1 }));
    expect((await publishedBundle(db)).word.some((w) => w.id === a.id)).toBe(true);
    expect((await listContent(db, "word", { search: "DRAFT-only" })).total).toBe(1);
  });
  it("names the bad field and writes nothing", async () => {
    const r = await saveContent(db, { kind: "word", data: { ...word, fa: [] }, status: "draft" });
    expect(r).toMatchObject({ ok: false, reason: "invalid", errors: [{ path: "fa" }] });
  });
  it("refuses a save from an old copy, even in parallel", async () => {
    const a = good(await saveContent(db, { kind: "word", data: word, status: "draft" }));
    const save = () => saveContent(db, { id: a.id, kind: "word", data: word, status: "draft", version: 1 });
    const r = await Promise.all([save(), save(), save()]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok && x.reason === "conflict")).toHaveLength(2);
  });
  it("raises the question version only when the text changes", async () => {
    const row = (await getContent(db, "sit-launch-date"))!;
    const d = row.data as (typeof DEFAULT_CONTENT)["situation"][0];
    good(await saveContent(db, {
      id: row.id, kind: "situation", status: "published", version: row.version,
      data: { ...d, base: { ...d.base, question: "Is September still realistic?" } },
    }));
    const s = (await publishedBundle(db)).situation.find((x) => x.id === row.id)!;
    expect([s.base.version, s.transfers[0].version]).toEqual([2, 1]);
  });
  it("deletes, then restores from the history", async () => {
    expect(await deleteContent(db, "p-sam")).toBe(true);
    expect(await getContent(db, "p-sam")).toBeNull();
    const a = (await listAudit(db)).find((x) => x.action === "delete" && x.item_id === "p-sam")!;
    expect(a.can_restore).toBe(true);
    good(await restoreAudit(db, a.id));
    expect((await getContent(db, "p-sam"))?.status).toBe("published");
  });
  it("pages a long list, puts title matches first, and changes many at once", async () => {
    const items = Array.from({ length: 120 }, (_, i) => ({ id: `bulk-${i}`, kind: "word", status: "draft",
      data: { ...DEFAULT_CONTENT.word[0], topic: undefined, headword: `bulk${i}`, example: i === 119 ? "x" : "see bulk119" } }));
    const file = { ...(await exportContent(db)), items };
    await importContent(db, JSON.stringify(file), true);
    const first = await listContent(db, "word", { status: "draft", search: "bulk" });
    expect([first.rows.length, first.total]).toEqual([50, 120]);
    expect((await listContent(db, "word", { search: "bulk", page: 3 })).rows).toHaveLength(20);
    expect((await listContent(db, "word", { search: "bulk119" })).rows[0].title).toBe("bulk119");
    const [h] = await listHistory(db);
    expect([h.action, h.n, h.can_restore]).toEqual(["import", 120, false]);
    expect((await listHistory(db, { group: h.id })).length).toBe(50);
    expect(await bulkContent(db, "word", ["bulk-1", "bulk-2", "p-sam"], { topic: "جلسه" })).toBe(2);
    expect((await listContent(db, "word", { topic: "جلسه" })).total).toBe(2);
    expect(await bulkContent(db, "word", ["bulk-1", "bulk-2"], { status: "published" })).toBe(2);
    expect(await bulkContent(db, "word", ["bulk-1", "bulk-2"], { status: "published" })).toBe(0);
    for (const i of items) await deleteContent(db, i.id);
  });
  it("exports, reports a dry run, and imports all or nothing", async () => {
    const file = await exportContent(db);
    expect(await importContent(db, JSON.stringify(file), false)).toMatchObject({ added: 0, changed: 0, errors: [] });
    const edited = structuredClone(file);
    (edited.items.find((i) => i.id === "p-maya")!.data as { name: string }).name = "Mia";
    edited.items.push({ ...edited.items.find((i) => i.id === "p-leo")!, id: "p-new" });
    expect(await importContent(db, JSON.stringify(edited), false)).toMatchObject({ added: 1, changed: 1 });
    expect(await getContent(db, "p-new")).toBeNull();
    const broken = structuredClone(edited);
    broken.items[0].data = {};
    expect((await importContent(db, JSON.stringify(broken), true)).errors).toHaveLength(1);
    expect((await getContent(db, "p-maya"))?.title).toBe("Maya");
    await importContent(db, JSON.stringify(edited), true);
    expect((await getContent(db, "p-maya"))?.title).toBe("Mia");
    expect(await getContent(db, "p-new")).not.toBeNull();
  });
  it("imports the ready work pack as drafts, with no word twice", async () => {
    const text = readFileSync(new URL("../../../../content/work-pack.json", import.meta.url), "utf8");
    const { items } = JSON.parse(text) as { items: { id: string; kind: string; status: string; data: unknown }[] };
    const words = items.filter((i) => i.kind === "word").map((i) => i.data as WordContent);
    const situations = items.filter((i) => i.kind === "situation").map((i) => i.data as SituationContent);
    expect([words.length, situations.length]).toEqual([200, 20]);
    expect(items.every((i) => i.status === "draft")).toBe(true);
    const heads = [...DEFAULT_CONTENT.word, ...words].map((w) => w.headword.toLowerCase());
    expect(new Set(heads).size).toBe(heads.length);
    expect(situations.every((s) => s.transfers.length > 0 && s.transfers[0].question !== s.base.question)).toBe(true);
    const before = await publishedBundle(db);
    expect(await importContent(db, text, true)).toEqual({ added: 220, changed: 0, same: 0, errors: [] });
    expect(await importContent(db, text, true)).toMatchObject({ added: 0, changed: 0, same: 220 });
    expect(await publishedBundle(db)).toEqual(before);
    for (const i of items) await deleteContent(db, i.id);
  });
  it.each(["nope", "{}", "null", '{"format":"lingos-content","version":1,"items":[null,{"id":"../x"}]}'])(
    "reports a bad import file: %s", async (t) => {
      expect((await importContent(db, t, true)).errors.length).toBeGreaterThan(0);
    });
});

describe("admin login", () => {
  it("stays closed without a password", async () => {
    delete process.env.ADMIN_PASSWORD_HASH;
    expect(await login(db, "", "a")).toEqual({ ok: false, reason: "closed" });
  });
  it("opens a session, ends it on logout and on a password change", async () => {
    process.env.ADMIN_PASSWORD_HASH = await hashPassword("correct horse");
    expect(await login(db, "wrong", "a")).toEqual({ ok: false, reason: "wrong" });
    const one = await login(db, "correct horse", "a");
    const two = await login(db, "correct horse", "a");
    if (!one.ok || !two.ok) throw new Error("no session");
    expect(await sessionValid(db, one.token)).toBe(true);
    await logout(db, one.token);
    expect(await sessionValid(db, one.token)).toBe(false);
    process.env.ADMIN_PASSWORD_HASH = await hashPassword("another one");
    expect(await sessionValid(db, two.token)).toBe(false);
    expect(await sessionValid(db, "made-up")).toBe(false);
  });
  it("blocks parallel guessing, and then blocks the right password too", async () => {
    process.env.ADMIN_PASSWORD_HASH = await hashPassword("correct horse");
    const r = await Promise.all(Array.from({ length: 12 }, () => login(db, "guess", "bad")));
    expect(r.filter((x) => !x.ok && x.reason === "wrong")).toHaveLength(MAX_PER_CLIENT);
    expect(await login(db, "correct horse", "bad")).toEqual({ ok: false, reason: "slow" });
    expect((await login(db, "correct horse", "good")).ok).toBe(true);
  });
  it("needs a real access key", () => {
    delete process.env.LINGOS_ACCESS_KEY;
    expect(accessKeyValid("Bearer ")).toBe(false);
    process.env.LINGOS_ACCESS_KEY = "k".repeat(32);
    expect(accessKeyValid(`Bearer ${"k".repeat(32)}`)).toBe(true);
    expect(accessKeyValid("Bearer nope")).toBe(false);
    expect(accessKeyValid(null)).toBe(false);
  });
});

describe("ai", () => {
  let mock: Server;
  let last: { url: string; auth: unknown; body: string };
  let stop = "end_turn";
  let answer: { status: number; text: string } = { status: 200, text: '{"ok":true}' };
  const settings = (provider: Provider, dailyLimit = 1000): AiSettings => {
    const s = { provider, model: "m-1" };
    return { enabled: true, chat: s, analysis: s, vision: s, voice: { provider, model: "" }, dailyLimit };
  };
  beforeAll(async () => {
    mock = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        last = { url: req.url!, auth: req.headers.authorization ?? req.headers["x-goog-api-key"], body };
        res.writeHead(answer.status, { "content-type": "application/json" });
        const url = req.url!;
        if (answer.status !== 200) res.end('{"error":{"message":"secret account detail"}}');
        else if (url === "/openai/models") res.end('{"data":[{"id":"m-2"},{"id":"m-1"},{"id":"gpt-4o-transcribe"},{"id":"gpt-transcribe"}]}');
        else if (url.startsWith("/gemini/models?"))
          res.end('{"models":[{"name":"models/gemini-4-pro","supportedGenerationMethods":["generateContent"]},{"name":"models/embed","supportedGenerationMethods":["embedContent"]}]}');
        else if (url.startsWith("/anthropic/v1/models")) res.end('{"data":[{"id":"c-1","type":"model"}],"has_more":false}');
        else if (url.startsWith("/anthropic"))
          res.end(JSON.stringify({ type: "message", role: "assistant", stop_reason: stop, content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: answer.text }], usage: { input_tokens: 7, output_tokens: 3 } }));
        else if (url === "/openai/audio/transcriptions") res.end('{"text":" We need more one week. "}');
        else if (url.startsWith("/openai"))
          res.end(JSON.stringify({ choices: [{ message: { content: answer.text } }], usage: { prompt_tokens: 7, completion_tokens: 3 } }));
        else res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: answer.text }] } }] }));
      });
    });
    await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
    const { port } = mock.address() as { port: number };
    process.env.OPENAI_BASE_URL = `http://127.0.0.1:${port}/openai`;
    process.env.GEMINI_BASE_URL = `http://127.0.0.1:${port}/gemini`;
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}/anthropic`;
    process.env.ANTHROPIC_API_KEY = "test-anthropic";
    process.env.OPENAI_API_KEY = "test-openai";
    process.env.GEMINI_API_KEY = "test-gemini";
  });
  afterAll(() => mock.close());

  const tr = { text: "می‌شه عقبش بندازیم؟" };
  it("is off until the admin turns it on", async () => {
    expect((await getAiSettings(db)).enabled).toBe(false);
    await expect(runAi(db, "translate", tr, "c")).rejects.toThrow("روشن نشده");
  });
  it("lists models from the provider and tests them", async () => {
    expect(await listModels(db, "openai")).toEqual(["gpt-4o-transcribe", "gpt-transcribe", "m-1", "m-2"]);
    expect(await listModels(db, "gemini")).toEqual(["gemini-4-pro"]);
    expect(await listModels(db, "anthropic")).toEqual(["c-1"]);
    for (const provider of ["openai", "gemini", "anthropic"] as const) {
      expect((await testModel(db, { provider, model: "m-1" })).ms).toBeGreaterThanOrEqual(0);
      expect(last.auth).toContain(`test-${provider}`);
    }
  });
  it.each(["openai", "gemini", "anthropic"] as const)("translates through %s and counts tokens, not text", async (p) => {
    await saveAiSettings(db, settings(p));
    answer = { status: 200, text: '```json\n{"direction":"fa-en","translation":"Could we push it back?"}\n```' };
    expect((await runAi(db, "translate", tr, p)).translation).toBe("Could we push it back?");
    expect(last.body).toContain(tr.text);
    const rows = await db.query("select * from ai_usage");
    expect(JSON.stringify(rows)).not.toContain(tr.text);
  });
  it("names the service first and never sends to one the learner did not agree to", async () => {
    await saveAiSettings(db, settings("gemini"));
    expect(await serviceFor(db, "translate")).toBe("gemini");
    last = { url: "", auth: "", body: "" };
    const used = async () => (await db.query("select id from ai_usage")).length;
    const before = await used();
    await expect(runAi(db, "translate", tr, "agreed", "openai")).rejects.toThrow("عوض شد");
    expect([last.url, await used()]).toEqual(["", before]);
    expect((await runAi(db, "translate", tr, "agreed", "gemini")).direction).toBe("fa-en");
    await saveAiSettings(db, settings("anthropic"));
    expect([await serviceFor(db, "chat"), await serviceFor(db, "transcribe")]).toEqual(["anthropic", "openai"]);
  });
  it("sends a photo in each provider's shape", async () => {
    answer = { status: 200, text: '{"summaryFa":"کتری","words":[{"en":"kettle","fa":"کتری"}]}' };
    for (const [p, part] of [["openai", "image_url"], ["gemini", "inlineData"], ["anthropic", "media_type"]] as const) {
      await saveAiSettings(db, settings(p));
      await runAi(db, "photo", { image: "data:image/jpeg;base64,AAAA", mode: "object" }, `photo-${p}`);
      expect(last.body).toContain(part);
    }
  });
  it("turns speech into text, picks the model itself and keeps nothing", async () => {
    const audio = "data:audio/webm;base64,QUJDRA==";
    await saveAiSettings(db, settings("anthropic"));
    expect(await runAi(db, "transcribe", { audio, lang: "en" }, "voice")).toEqual({ text: "We need more one week." });
    expect(last.url).toBe("/openai/audio/transcriptions");
    for (const part of ["gpt-transcribe", 'name="languages[]"', 'filename="voice.webm"', "ABCD"]) expect(last.body).toContain(part);
    await saveAiSettings(db, settings("gemini"));
    answer = { status: 200, text: '{"text":"سلام"}' };
    expect((await runAi(db, "transcribe", { audio, lang: "fa" }, "voice")).text).toBe("سلام");
    expect(last.url).toContain("gemini-4-pro");
    expect(last.body).toContain("audio/webm");
    expect(JSON.stringify(await db.query("select * from ai_usage"))).not.toContain("one week");
  });
  it("reads settings saved before speech was there", async () => {
    await saveAiSettings(db, settings("gemini"));
    await db.query("update settings set value = value - 'voice' where key = 'ai'");
    expect(await getAiSettings(db)).toMatchObject({ enabled: true, voice: { model: "" } });
  });
  it("gives Claude the learner's side first, and explains a refusal", async () => {
    await saveAiSettings(db, settings("anthropic"));
    answer = { status: 200, text: '{"reply":"Hi","correction":null}' };
    const chat = { partner: DEFAULT_CONTENT.partner[0], history: [{ role: "partner" as const, text: "Hello!" }], message: "hi" };
    await runAi(db, "chat", chat, "claude");
    const sent = JSON.parse(last.body);
    expect(sent.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(sent.messages[1].content).toBe("Hello!");
    stop = "refusal";
    await expect(runAi(db, "chat", chat, "claude")).rejects.toThrow("جواب نداد");
    stop = "end_turn";
    answer = { status: 401, text: "" };
    const e = await runAi(db, "chat", chat, "claude").catch((x: Error) => x.message);
    expect(e).toContain("کد 401");
    expect(e).not.toContain("secret");
    await db.query("delete from ai_usage");
    await saveAiSettings(db, settings("gemini"));
  });
  it("keeps a key from the panel encrypted, and prefers it", async () => {
    const access = process.env.LINGOS_ACCESS_KEY;
    delete process.env.LINGOS_ACCESS_KEY;
    await expect(saveKey(db, "openai", "sk-typed-in-panel-1234")).rejects.toThrow();
    process.env.LINGOS_ACCESS_KEY = "k".repeat(32);
    await saveKey(db, "openai", "sk-typed-in-panel-1234");
    await saveKey(db, "gemini", "gm-typed-in-panel-5678");
    expect(await getKey(db, "openai")).toBe("sk-typed-in-panel-1234");
    expect((await keyStates(db)).openai).toEqual({ from: "panel", hint: "1234" });
    const stored = JSON.stringify([await db.query("select * from settings"), await db.query("select * from audit")]);
    expect(stored).not.toContain("typed-in-panel");
    expect(JSON.stringify(await exportContent(db))).not.toContain("sealed");
    // One service's sealed key does not open as another's.
    await db.query(`update settings set value = jsonb_set(value, '{anthropic}', value->'openai') where key = 'ai_keys'`);
    expect(await getKey(db, "anthropic")).toBe("test-anthropic");
    // A new access key cannot open old ones: fall back to the server's key, or say it is lost.
    process.env.LINGOS_ACCESS_KEY = "z".repeat(32);
    expect(await getKey(db, "openai")).toBe("test-openai");
    delete process.env.OPENAI_API_KEY;
    expect((await keyStates(db)).openai).toEqual({ from: "lost" });
    process.env.OPENAI_API_KEY = "test-openai";
    for (const p of ["openai", "gemini", "anthropic"] as const) await removeKey(db, p);
    expect((await keyStates(db)).openai).toEqual({ from: "server" });
    if (access === undefined) delete process.env.LINGOS_ACCESS_KEY;
    else process.env.LINGOS_ACCESS_KEY = access;
  });
  it("rejects a broken answer and hides the provider's error text", async () => {
    answer = { status: 200, text: "not json" };
    await expect(runAi(db, "translate", tr, "x")).rejects.toThrow("قابل خواندن");
    answer = { status: 200, text: '{"direction":"up"}' };
    await expect(runAi(db, "translate", tr, "x")).rejects.toThrow("کامل نبود");
    answer = { status: 401, text: "" };
    const e = await runAi(db, "translate", tr, "x").catch((x: Error) => x.message);
    expect(e).toContain("کد 401");
    expect(e).not.toContain("secret");
    expect((await usageToday(db)).failed).toBe(3);
  });
  it("limits each client per minute and everyone per day", async () => {
    answer = { status: 200, text: '{"direction":"fa-en","translation":"ok"}' };
    const r = await Promise.allSettled(Array.from({ length: PER_MINUTE + 4 }, () => runAi(db, "translate", tr, "fast")));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(PER_MINUTE);
    await saveAiSettings(db, settings("openai", 1));
    await expect(runAi(db, "translate", tr, "new")).rejects.toThrow("سقف امروز");
  });
});
