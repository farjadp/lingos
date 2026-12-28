import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiService } from "./ai";
import { AiError, askOwnAi, completeAi, directTransport, NO_VOICE, openOwnAi, type AiCall, type AiTransport, type OwnAi } from "./provider";

const KEY = "test-key-0123456789";
const MODELS: Record<AiService, unknown> = {
  openai: { data: [{ id: "gpt-6.3-astra" }, { id: "gpt-6.2-sol" }, { id: "gpt-transcribe" }] },
  gemini: { models: [{ name: "models/gemini-4-pro", supportedGenerationMethods: ["generateContent"] }, { name: "models/embed", supportedGenerationMethods: ["embedContent"] }] },
  anthropic: { data: [{ id: "claude-opus-5-6" }, { id: "claude-sonnet-5-6" }] },
};
const HOST: Record<AiService, string> = { openai: "api.openai.com", gemini: "generativelanguage.googleapis.com", anthropic: "api.anthropic.com" };
const shape = (s: AiService, text: string) =>
  s === "openai" ? { choices: [{ message: { content: text } }] }
  : s === "gemini" ? { candidates: [{ content: { parts: [{ text }] } }] }
  : { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text }] };

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };
function network(answer: (c: Call) => { status?: number; json: unknown } | Error) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: Call["init"]) => {
    calls.push({ url, init });
    const a = answer({ url, init });
    if (a instanceof Error) throw a;
    return new Response(JSON.stringify(a.json), { status: a.status ?? 200 });
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

const own = (service: AiService, model = "m-1"): OwnAi => ({ service, key: KEY, models: { chat: model, analysis: model, vision: model, voice: service === "anthropic" ? "" : model } });
const tr = { text: "می‌شه عقبش بندازیم؟" };
const SERVICES = ["openai", "gemini", "anthropic"] as const;

describe("the learner's own key", () => {
  it.each(SERVICES)("opens a %s key, picks models and sends nothing but the key", async (s) => {
    const calls = network(() => ({ json: MODELS[s] }));
    const o = await openOwnAi(s, KEY);
    expect(o.models).toEqual({
      openai: { chat: "gpt-6.2-sol", analysis: "gpt-6.3-astra", vision: "gpt-6.3-astra", voice: "gpt-transcribe" },
      gemini: { chat: "gemini-4-pro", analysis: "gemini-4-pro", vision: "gemini-4-pro", voice: "gemini-4-pro" },
      anthropic: { chat: "claude-sonnet-5-6", analysis: "claude-opus-5-6", vision: "claude-opus-5-6", voice: "" },
    }[s]);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0].url).host).toBe(HOST[s]);
    expect(calls[0].url).not.toContain(KEY);
    expect(calls[0].init.body).toBeUndefined();
  });
  it("refuses a wrong key, and text that is not a key without sending it", async () => {
    const calls = network(({ url }) => ({ status: url.includes("google") ? 400 : 401, json: { error: { message: "secret account detail" } } }));
    for (const s of SERVICES) await expect(openOwnAi(s, KEY)).rejects.toThrow("کلید پذیرفته نشد");
    await expect(openOwnAi("openai", "سلام")).rejects.toThrow("شبیه کلید نیست");
    expect(calls).toHaveLength(3);
  });
  it.each(SERVICES)("asks %s directly and reads its answer", async (s) => {
    const calls = network(() => ({ json: shape(s, '```json\n{"direction":"fa-en","translation":"Could we push it back?"}\n```') }));
    expect((await askOwnAi(own(s), "translate", tr)).translation).toBe("Could we push it back?");
    const { url, init } = calls[0];
    expect(new URL(url).host).toBe(HOST[s]);
    expect(init.headers[s === "gemini" ? "x-goog-api-key" : "authorization"]).toBe(s === "gemini" ? KEY : `Bearer ${KEY}`);
    if (s === "anthropic") expect(init.headers["anthropic-version"]).toBe("2026-10-21");
    expect(String(init.body)).toContain(tr.text);
  });
  it("sends a recording to OpenAI as a correct form", async () => {
    const calls = network(() => ({ json: { text: " سلام " } }));
    expect(await askOwnAi(own("openai", "gpt-transcribe"), "transcribe", { audio: "data:audio/m4a;base64,AP9BQg==", lang: "fa" })).toEqual({ text: "سلام" });
    const { url, init } = calls[0];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    const form = await new Response(init.body, { headers: init.headers }).formData();
    expect([form.get("model"), form.get("languages[]")]).toEqual(["gpt-transcribe", "fa"]);
    const file = form.get("file") as File;
    expect([file.name, file.type]).toEqual(["voice.m4a", "audio/m4a"]);
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([0, 255, 65, 66]);
  });
  it("does not send sound to Claude", async () => {
    const calls = network(() => ({ json: {} }));
    await expect(askOwnAi(own("anthropic"), "transcribe", { audio: "data:audio/m4a;base64,AAAA", lang: "en" })).rejects.toThrow(NO_VOICE);
    expect(calls).toHaveLength(0);
  });
  it("finds a new model once when the old one is gone", async () => {
    network(({ url, init }) =>
      url.endsWith("/models") ? { json: MODELS.openai }
      : String(init.body).includes('"old"') ? { status: 404, json: {} }
      : { json: shape("openai", '{"direction":"fa-en","translation":"ok"}') });
    let saved: OwnAi | undefined;
    expect((await askOwnAi(own("openai", "old"), "translate", tr, async (o) => void (saved = o))).translation).toBe("ok");
    expect(saved?.models.chat).toBe("gpt-6.2-sol");
    const calls = network(({ url }) => (url.endsWith("/models") ? { json: MODELS.openai } : { status: 404, json: {} }));
    await expect(askOwnAi(own("openai", "old"), "translate", tr)).rejects.toThrow("این مدل پیدا نشد");
    expect(calls).toHaveLength(3);
  });
  it("gives a clear message for no network, a limit, a refusal and a broken answer", async () => {
    const say = async (a: Parameters<typeof network>[0], s: AiService = "openai") => {
      network(a);
      return askOwnAi(own(s), "translate", tr).then(() => "", (e: Error) => e.message);
    };
    expect(await say(() => new TypeError("Network request failed"))).toContain("وصل نشدم");
    expect(await say(() => ({ status: 429, json: { error: "secret account detail" } }))).toMatch(/سهمیه.*429/);
    expect(await say(() => ({ json: { stop_reason: "refusal", content: [] } }), "anthropic")).toContain("جواب نداد");
    expect(await say(() => ({ json: shape("openai", "sorry") }))).toContain("قابل خواندن نبود");
    expect(await say(() => ({ json: shape("openai", "{}") }))).toContain("کامل نبود");
  });
});

describe("another sender", () => {
  const answers = (s: AiService): AiTransport => async ({ method }) =>
    new Response(JSON.stringify(method === "GET" ? MODELS[s] : shape(s, '{"direction":"fa-en","translation":"ok"}')));

  it.each(SERVICES)("gets every %s request, never the key, and fetch is not used", async (s) => {
    const direct = network(() => new Error("must not be used"));
    const calls: AiCall[] = [];
    const via: AiTransport = (c) => (calls.push(c), answers(s)(c));
    const o = await openOwnAi(s, "", via);
    expect(o.key).toBe("");
    // Even when an account still holds a key, the sender does not see it.
    await askOwnAi({ ...o, key: KEY }, "translate", tr, undefined, via);
    expect(direct).toHaveLength(0);
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST"]);
    expect(calls.every((c) => c.service === s && c.path.startsWith("/"))).toBe(true);
    expect(JSON.stringify(calls)).not.toContain(KEY);
    expect(Object.keys(Object.assign({}, ...calls.map((c) => c.headers))).sort()).toEqual(s === "anthropic" ? ["anthropic-version", "content-type"] : ["content-type"]);
  });
  it("gets a recording as bytes", async () => {
    let got: AiCall | undefined;
    await askOwnAi(own("openai"), "transcribe", { audio: "data:audio/m4a;base64,AP9BQg==", lang: "fa" }, undefined, async (c) => (got = c, new Response('{"text":"x"}')));
    expect(got?.body).toBeInstanceOf(Uint8Array);
    expect(got?.headers["content-type"]).toMatch(/^multipart\/form-data/);
  });
  it("still checks a key that is typed here", async () => {
    await expect(openOwnAi("openai", "سلام", answers("openai"))).rejects.toThrow("شبیه کلید نیست");
  });
  it("turns its failures into the usual messages, without its own text", async () => {
    const say = (t: AiTransport) => askOwnAi(own("openai"), "translate", tr, undefined, t).then(() => "", (e: Error) => e.message);
    expect(await say(async () => { throw new Error(`socket ${KEY}`); })).toMatch(/^(?!.*test-key).*وصل نشدم/);
    expect(await say(async () => ({ status: 401, json: async () => ({ error: KEY }) }))).toMatch(/^(?!.*test-key).*کلید پذیرفته نشد.*401/);
    expect(await say(async () => ({ status: 200, json: async () => { throw new Error("cut"); } }))).toContain("وصل نشدم");
  });
  it("ends on time even if it never answers", async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const r = completeAi({ service: "openai", key: "", transport: (c) => (signal = c.signal, new Promise(() => {})) }, "m", "s", [{ role: "user", text: "x" }]).catch((e) => e);
      await vi.advanceTimersByTimeAsync(45_000);
      expect(await r).toBeInstanceOf(AiError);
      expect((await r).status).toBe(504);
      expect(signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each(SERVICES)("from a web page, the %s key goes only to its own service and never follows a redirect", async (s) => {
    const calls = network(() => ({ json: MODELS[s] }));
    await openOwnAi(s, KEY, directTransport({ service: s, key: KEY }, true));
    const { url, init } = calls[0];
    expect(new URL(url).host).toBe(HOST[s]);
    expect(url).not.toContain(KEY);
    expect(init).toMatchObject({ redirect: "error", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    const name = { openai: "authorization", gemini: "x-goog-api-key", anthropic: "x-api-key" }[s];
    expect(Object.entries(init.headers).filter(([, v]) => v.includes(KEY)).map(([k]) => k)).toEqual([name]);
    if (s === "anthropic") expect(init.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
  });
});
