"use server";

import { isContentKind } from "@lingos/core";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AiError, aiSettingsSchema, listModels, PROVIDERS, saveAiSettings, testModel, type AiSettings, type Provider,
} from "@/server/ai";
import { clientAddress, COOKIE, requireAdmin, setSession } from "@/server/auth";
import { login, logout } from "@/server/auth-core";
import {
  deleteContent, importContent, restoreAudit, saveContent, type ImportReport, type SaveResult, type Status,
} from "@/server/content";
import { getDb } from "@/server/db";

export async function loginAction(_prev: string, form: FormData): Promise<string> {
  const password = String(form.get("password") ?? "").slice(0, 500);
  const r = await login(await getDb(), password, await clientAddress());
  if (!r.ok)
    return {
      closed: "پنل بسته است. اول رمز ادمین را روی سرور تنظیم کن.",
      wrong: "رمز درست نیست.",
      slow: "تلاش‌ها زیاد شد. ۱۵ دقیقهٔ دیگر دوباره امتحان کن.",
    }[r.reason];
  await setSession(r.token);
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
  await requireAdmin();
  if (!isProvider(provider)) return { ok: false, message: "سرویس شناخته نشد." };
  return attempt(() => listModels(provider));
}

export async function testAction(provider: Provider, model: string): Promise<Outcome<{ ms: number }>> {
  await requireAdmin();
  if (!isProvider(provider)) return { ok: false, message: "سرویس شناخته نشد." };
  return attempt(() => testModel({ provider, model: String(model).trim() }));
}

export async function saveAiAction(value: AiSettings): Promise<Outcome<null>> {
  const db = await requireAdmin();
  const p = aiSettingsSchema.safeParse(value);
  if (!p.success) return { ok: false, message: "سقف روزانه باید عددی بین ۱ و ۱۰۰۰۰ باشد." };
  if (p.data.enabled && [p.data.chat, p.data.analysis, p.data.vision].some((s) => !s.model))
    return { ok: false, message: "قبل از روشن کردن، برای هر سه کار یک مدل انتخاب کن." };
  await saveAiSettings(db, p.data);
  return { ok: true, value: null };
}
