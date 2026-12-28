import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  AI_TASKS, AiError, aiOffline, aiRefused, aiSlow, bestModel, completeAi, listAiModels, parseAiJson, readAiReply, sendAi,
  type AiAccount, type AiCompletion, type AiInput, type AiReply, type AiTask,
} from "@lingos/core";
import { z } from "zod";
import { audit } from "./content";
import { json, type Database } from "./db";
import { getKey, PROVIDER_LABEL, PROVIDERS, type Provider } from "./keys";

const slot = z.object({ provider: z.enum(PROVIDERS), model: z.string().trim().max(120) });
export const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  chat: slot,
  analysis: slot,
  vision: slot,
  /** Speech to text. An empty model means: pick by yourself. Older saved settings do not have it. */
  voice: slot.default({ provider: "openai", model: "" }),
  dailyLimit: z.number().int().min(1).max(10_000),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;

/** No model names here: they go out of date. The admin picks one from the provider's own list. */
const DEFAULTS: AiSettings = {
  enabled: false,
  chat: { provider: "openai", model: "" },
  analysis: { provider: "openai", model: "" },
  vision: { provider: "openai", model: "" },
  voice: { provider: "openai", model: "" },
  dailyLimit: 200,
};

export async function getAiSettings(db: Database): Promise<AiSettings> {
  const [r] = await db.query<{ value: unknown }>("select value from settings where key = 'ai'");
  const p = aiSettingsSchema.safeParse(r?.value);
  return p.success ? p.data : DEFAULTS;
}

export async function saveAiSettings(db: Database, value: AiSettings) {
  await db.tx(async (q) => {
    await q(
      `insert into settings (key, value) values ('ai', $1::text::jsonb)
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [json(value)],
    );
    await audit(q, { action: "settings", title: "تنظیمات هوش مصنوعی" });
  });
}

export { AiError };

async function needKey(db: Database, p: Provider) {
  const key = await getKey(db, p);
  if (!key) throw new AiError(`کلید ${PROVIDER_LABEL[p]} هنوز وارد نشده است.`, 503);
  return key;
}

async function claude<T>(key: string, ms: number, call: (c: Anthropic) => Promise<T>): Promise<T> {
  try {
    return await call(new Anthropic({ apiKey: key, authToken: null, timeout: ms, maxRetries: 0 }));
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw aiSlow();
    if (e instanceof Anthropic.APIConnectionError) throw aiOffline("anthropic");
    if (e instanceof Anthropic.APIError && e.status) throw aiRefused("anthropic", e.status);
    throw e;
  }
}

/** Claude goes through its own SDK here, which reads ANTHROPIC_BASE_URL by itself. */
const account = (service: Provider, key: string): AiAccount => ({
  service, key,
  base: { openai: process.env.OPENAI_BASE_URL, gemini: process.env.GEMINI_BASE_URL, anthropic: undefined }[service] || undefined,
  claude: (body) => claude(key, 45_000, (c) => c.messages.create(body)),
});

/** `key` is given to check a new key before it is saved. */
export async function listModels(db: Database, p: Provider, key?: string): Promise<string[]> {
  key ??= await needKey(db, p);
  if (p !== "anthropic") return listAiModels(account(p, key));
  return claude(key, 15_000, async (c) => {
    const ids: string[] = [];
    for await (const m of c.models.list({ limit: 100 })) ids.push(m.id);
    return ids.sort();
  });
}

async function ready(db: Database, s: { provider: Provider; model: string }) {
  if (!s.model) throw new AiError("هنوز مدلی در پنل ادمین انتخاب نشده است.", 503);
  return account(s.provider, await needKey(db, s.provider));
}

/** Short call used by the "test connection" button. */
export async function testModel(db: Database, s: { provider: Provider; model: string }) {
  const start = Date.now();
  const r = await completeAi(await ready(db, s), s.model, 'Reply only with the JSON object {"ok": true}.', [{ role: "user", text: "ping" }]);
  if ((parseAiJson(r.text) as { ok?: unknown } | null)?.ok !== true) throw new AiError("مدل جواب داد، ولی قالب جواب درست نبود.");
  return { ms: Date.now() - start };
}

/** The service and model for speech. Claude does not take sound, so OpenAI comes first and then Gemini. */
async function voiceModel(db: Database, s: AiSettings["voice"]): Promise<AiSettings["voice"]> {
  if (s.model && s.provider !== "anthropic") return s;
  for (const provider of [s.provider, "openai", "gemini"] as const) {
    if (provider === "anthropic" || !(await getKey(db, provider))) continue;
    const model = bestModel(provider, "voice", await listModels(db, provider));
    if (model) return { provider, model };
  }
  throw new AiError("برای تبدیل صدا به متن، کلید OpenAI یا Gemini لازم است. آن را در پنل ادمین وارد کن.", 503);
}

/** The service and model that a task uses now. */
async function slotFor(db: Database, task: AiTask) {
  const settings = await getAiSettings(db);
  if (!settings.enabled) throw new AiError("هوش مصنوعی هنوز در پنل ادمین روشن نشده است.", 503);
  return { settings, s: task === "transcribe" ? await voiceModel(db, settings.voice) : settings[AI_TASKS[task].model] };
}
export const serviceFor = async (db: Database, task: AiTask): Promise<Provider> => (await slotFor(db, task)).s.provider;

export const PER_MINUTE = 12;

/**
 * Check limits, call the model, check its answer. Learner text is never written to the database.
 * `agreed` is the service the learner said yes to. Nothing goes to another one.
 */
export async function runAi<T extends AiTask>(
  db: Database, task: T, input: AiInput<T>, client: string, agreed?: string | null,
): Promise<AiReply<T>> {
  const { settings, s } = await slotFor(db, task);
  if (agreed && agreed !== s.provider) throw new AiError("سرویس هوش مصنوعی همین حالا عوض شد و چیزی فرستاده نشد. دوباره بزن.", 409);

  // Counted one at a time and before the call, so parallel requests cannot pass the limits.
  const use = await db.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7230913)");
    const [n] = await q<{ minute: number; day: number }>(
      `select count(*) filter (where client = $1 and at > now() - interval '1 minute')::int as minute,
       count(*)::int as day from ai_usage where at > now() - interval '1 day'`, [client]);
    if (n.day >= settings.dailyLimit) throw new AiError("سقف امروز پر شده است. فردا ادامه بده.", 429);
    if (n.minute >= PER_MINUTE) throw new AiError("کمی آهسته‌تر. یک دقیقهٔ دیگر امتحان کن.", 429);
    const [row] = await q<{ id: number }>(
      "insert into ai_usage (client, task, provider, model) values ($1, $2, $3, $4) returning id::int as id",
      [client, task, s.provider, s.model]);
    return row;
  });

  const start = Date.now();
  let done: AiCompletion | null = null;
  let ok = false;
  try {
    done = await sendAi(await ready(db, s), s.model, task, input);
    const reply = readAiReply(task, done.text);
    ok = true;
    return reply;
  } finally {
    await db.query(
      `update ai_usage set ok = $2, latency_ms = $3::int, input_tokens = $4::int, output_tokens = $5::int where id = $1::int`,
      [use.id, ok, Date.now() - start, done?.input ?? null, done?.output ?? null]);
  }
}

/** AI requests a day, for the last 14 days of the server's clock. */
export const usageByDay = (db: Database) =>
  db.query<{ date: string; n: number }>(
    `select to_char(d, 'YYYY-MM-DD') || 'T12:00:00' as date, count(u.id)::int as n
     from generate_series(current_date - 13, current_date, interval '1 day') d
     left join ai_usage u on u.at >= d and u.at < d + interval '1 day' group by d order by d`);

export async function usageToday(db: Database) {
  const [r] = await db.query<{ calls: number; failed: number; ms: number | null; input: number; output: number }>(
    `select count(*)::int as calls, count(*) filter (where ok = false)::int as failed,
     (percentile_cont(0.5) within group (order by latency_ms))::int as ms,
     coalesce(sum(input_tokens), 0)::int as input, coalesce(sum(output_tokens), 0)::int as output
     from ai_usage where at > now() - interval '1 day'`);
  return r;
}
