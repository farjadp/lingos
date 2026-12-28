"use server";

import { isContentKind } from "@lingos/core";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AiError, aiSettingsSchema, listModels, saveAiSettings, testModel, type AiSettings,
} from "@/server/ai";
import { COOKIE, loginFrom, requireAdmin, setSession } from "@/server/auth";
import { login, logout } from "@/server/auth-core";
import {
  bulkContent, deleteContent, importContent, restoreAudit, saveContent, type ImportReport, type SaveResult, type Status,
} from "@/server/content";
import { getDb } from "@/server/db";
import {
  canStoreKeys, keyStates, looksLikeKey, PROVIDERS, removeKey, saveKey, type KeyState, type Provider,
} from "@/server/keys";

export async function loginAction(_prev: string, form: FormData): Promise<string> {
  const password = String(form.get("password") ?? "").slice(0, 500);
  const r = await login(await getDb(), { password, ...(await loginFrom()) });
  if (!r.ok)
    return {
      closed: "پنل بسته است. اول رمز ادمین را روی سرور تنظیم کن.",
      wrong: "رمز درست نیست.",
      slow: "تلاش‌ها زیاد شد. ۱۵ دقیقهٔ دیگر دوباره امتحان کن.",
    }[r.reason];
  await setSession(r.token, r.device);
  redirect("/admin");
}

export async function logoutAction() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await logout(await getDb(), token);
  jar.delete(COOKIE);
  redirect("/admin/login");
}

export async function saveAction(input: {
  id?: string; kind: string; data: unknown; status: Status; version?: number;
}): Promise<SaveResult> {
  const db = await requireAdmin();
  if (!isContentKind(input.kind) || !["draft", "published"].includes(input.status))
    return { ok: false, reason: "missing" };
  return saveContent(db, { ...input, kind: input.kind });
}

export async function deleteAction(id: string) {
  const db = await requireAdmin();
  return deleteContent(db, String(id));
}

export async function bulkAction(kind: string, ids: string[], change: { status: Status } | { topic: string }) {
  const db = await requireAdmin();
  if (!isContentKind(kind) || !Array.isArray(ids) || ids.length > 500) return 0;
  if ("status" in change && !["draft", "published"].includes(change.status)) return 0;
  const clean = "status" in change ? { status: change.status } : { topic: String(change.topic).slice(0, 60) };
  const n = await bulkContent(db, kind, ids.map(String), clean);
  refresh();
  return n;
}

export async function restoreAction(auditId: number): Promise<SaveResult> {
  const db = await requireAdmin();
  const r = await restoreAudit(db, Number(auditId));
  refresh();
  return r;
}

export async function importAction(text: string, apply: boolean): Promise<ImportReport> {
  const db = await requireAdmin();
  return importContent(db, String(text), apply === true);
}

type Outcome<T> = { ok: true; value: T } | { ok: false; message: string };
async function attempt<T>(fn: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, message: e.message };
    console.error("admin ai action failed:", e instanceof Error ? e.name : "unknown");
    return { ok: false, message: "جواب سرویس درست نبود." };
  }
}

const isProvider = (p: unknown): p is Provider => PROVIDERS.includes(p as Provider);

export async function modelsAction(provider: Provider): Promise<Outcome<string[]>> {
  const db = await requireAdmin();
  if (!isProvider(provider)) return { ok: false, message: "سرویس شناخته نشد." };
  return attempt(() => listModels(db, provider));
}

/** Checks the key with the service first. A key it rejects is not saved. The key is never sent back. */
export async function saveKeyAction(
  provider: Provider, value: string,
): Promise<Outcome<{ state: KeyState; models: string[]; note: string }>> {
  const db = await requireAdmin();
  if (!isProvider(provider)) return { ok: false, message: "سرویس شناخته نشد." };
  if (!canStoreKeys()) return { ok: false, message: "اول روی سرور رمز ادمین را تنظیم کن تا کلید دسترسی ساخته شود." };
  const key = String(value).trim();
  if (!looksLikeKey(key)) return { ok: false, message: "این شبیه کلید نیست. کل کلید را بدون فاصله کپی کن." };
  let models: string[] = [];
  let note = "";
  try {
    models = await listModels(db, provider, key);
  } catch (e) {
    if (!(e instanceof AiError)) return { ok: false, message: "جواب سرویس درست نبود. ذخیره نشد." };
    // Gemini answers 400 for a wrong key.
    if (e.providerStatus === 401 || (provider === "gemini" && e.providerStatus === 400))
      return { ok: false, message: `${e.message} ذخیره نشد.` };
    note = `ولی هنوز آزموده نشده: ${e.message}`;
  }
  return attempt(async () => {
    await saveKey(db, provider, key);
    return { state: (await keyStates(db))[provider], models, note };
  });
}

export async function removeKeyAction(provider: Provider): Promise<Outcome<KeyState>> {
  const db = await requireAdmin();
  if (!isProvider(provider)) return { ok: false, message: "سرویس شناخته نشد." };
  return attempt(async () => {
    await removeKey(db, provider);
    return (await keyStates(db))[provider];
  });
}

export async function testAction(provider: Provider, model: string): Promise<Outcome<{ ms: number }>> {
  const db = await requireAdmin();
  if (!isProvider(provider)) return { ok: false, message: "سرویس شناخته نشد." };
  return attempt(() => testModel(db, { provider, model: String(model).trim() }));
}

export async function saveAiAction(value: AiSettings): Promise<Outcome<null>> {
  const db = await requireAdmin();
  const p = aiSettingsSchema.safeParse(value);
  const models = [value?.chat, value?.analysis, value?.vision, value?.voice].map((s) => String(s?.model ?? "").trim());
  // A key pasted as a model name would be saved as plain text and shown in the panel.
  if (models.some((m) => /^(sk-|AIza|AQ\.)/.test(m) || m.length > 120))
    return { ok: false, message: "در «نام مدل» کلید گذاشته‌ای. ذخیره نشد. کلید را در بخش «کلیدها» در بالای همین صفحه وارد کن." };
  if (!p.success) return { ok: false, message: p.error.issues.some((i) => i.path[0] === "dailyLimit")
    ? "سقف روزانه باید عددی بین ۱ و ۱۰۰۰۰ باشد." : "تنظیمات کامل نیست. صفحه را تازه کن و دوباره امتحان کن." };
  if (p.data.enabled && [p.data.chat, p.data.analysis, p.data.vision].some((s) => !s.model))
    return { ok: false, message: "قبل از روشن کردن، برای هر سه کار یک مدل انتخاب کن." };
  await saveAiSettings(db, p.data);
  return { ok: true, value: null };
}
