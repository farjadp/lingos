import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { audit } from "./content";
import { json, type Database } from "./db";

/** AI services, and keys typed in the admin panel. The database holds only encrypted keys. */

export const PROVIDERS = ["openai", "gemini", "anthropic"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_LABEL: Record<Provider, string> = {
  openai: "OpenAI", gemini: "Google Gemini", anthropic: "Claude (Anthropic)",
};
const ENV: Record<Provider, string> = {
  openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", anthropic: "ANTHROPIC_API_KEY",
};

/** `lost`: saved, but the server's access key changed, so it cannot be opened any more. */
export type KeyState = { from: "panel" | "server" | "lost" | "none"; hint?: string };
type Saved = Partial<Record<Provider, { sealed: string; hint: string }>>;

/** The secret stays in the server's environment, so a copy of the database alone opens nothing. */
const secret = () => {
  const s = process.env.LINGOS_ACCESS_KEY ?? "";
  return s.length >= 16 ? Buffer.from(hkdfSync("sha256", s, "lingos", "ai-keys-v1", 32)) : null;
};
export const canStoreKeys = () => secret() !== null;

function seal(p: Provider, key: string, k: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv).setAAD(Buffer.from(p));
  const body = Buffer.concat([c.update(key, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

function open(p: Provider, sealed: string) {
  const k = secret();
  if (!k) return null;
  try {
    const b = Buffer.from(sealed, "base64");
    const d = createDecipheriv("aes-256-gcm", k, b.subarray(0, 12), { authTagLength: 16 })
      .setAAD(Buffer.from(p)).setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

async function saved(db: Database): Promise<Saved> {
  const [r] = await db.query<{ value: Saved }>("select value from settings where key = 'ai_keys'");
  return r?.value ?? {};
}
const fromEnv = (p: Provider) => process.env[ENV[p]]?.trim() || "";

/** A key typed in the panel wins over the server's own. Empty string: no usable key. */
export async function getKey(db: Database, p: Provider): Promise<string> {
  const s = (await saved(db))[p];
  return (s && open(p, s.sealed)) || fromEnv(p);
}

/** What the panel may know: where the key comes from and its last four letters. */
export async function keyStates(db: Database): Promise<Record<Provider, KeyState>> {
  const all = await saved(db);
  const state = (p: Provider): KeyState => {
    const s = all[p];
    if (s && open(p, s.sealed)) return { from: "panel", hint: s.hint };
    if (fromEnv(p)) return { from: "server" };
    return { from: s ? "lost" : "none" };
  };
  return { openai: state("openai"), gemini: state("gemini"), anthropic: state("anthropic") };
}

export const looksLikeKey = (key: string) => /^[\x21-\x7e]{16,400}$/.test(key);

export async function saveKey(db: Database, p: Provider, key: string) {
  const k = secret();
  if (!k) throw new Error("no server secret");
  const value = json({ [p]: { sealed: seal(p, key, k), hint: key.slice(-4) } });
  await db.tx(async (q) => {
    await q(
      `insert into settings (key, value) values ('ai_keys', $1::text::jsonb)
       on conflict (key) do update set value = settings.value || excluded.value, updated_at = now()`,
      [value],
    );
    await audit(q, { action: "settings", title: `کلید ${PROVIDER_LABEL[p]} ذخیره شد` });
  });
}

export async function removeKey(db: Database, p: Provider) {
  await db.tx(async (q) => {
    await q("update settings set value = value - $1::text, updated_at = now() where key = 'ai_keys'", [p]);
    await audit(q, { action: "settings", title: `کلید ${PROVIDER_LABEL[p]} پاک شد` });
  });
}
