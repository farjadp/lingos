"use client";

import { fa } from "@lingos/core";
import { useState } from "react";
import { modelsAction, saveAiAction, testAction } from "@/app/admin/actions";
import type { AiSettings, Provider } from "@/server/ai";

const LABEL: Record<Provider, string> = { openai: "OpenAI", gemini: "Google Gemini" };
const SLOTS = [
  { key: "chat", label: "گفت‌وگو و ترجمه", about: "باید سریع باشد." },
  { key: "analysis", label: "بازخورد و نکتهٔ مربی", about: "دقت مهم‌تر از سرعت است." },
  { key: "vision", label: "خواندن عکس", about: "مدل باید تصویر بفهمد." },
] as const;

export default function AiForm({ initial, keys, accessKey }: {
  initial: AiSettings; keys: Record<Provider, boolean>; accessKey: boolean;
}) {
  const [s, setS] = useState(initial);
  const [models, setModels] = useState<Partial<Record<Provider, string[]>>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const say = (k: string, v: string) => setNotes((n) => ({ ...n, [k]: v }));

  async function run(name: string, fn: () => Promise<string>) {
    setBusy(name);
    say(name, "");
    say(name, await fn().catch(() => "انجام نشد. اتصال یا ورودت قطع شده است."));
    setBusy("");
  }

  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      run("save", async () => {
        const r = await saveAiAction(s);
        return r.ok ? "ذخیره شد." : r.message;
      });
    }}>
      <div className="card">
        <h2>سرویس‌ها</h2>
        {(["openai", "gemini"] as const).map((p) => (
          <div key={p} className="item row between">
            <div>
              <b>{LABEL[p]}</b> <span className={`tag ${keys[p] ? "ok" : ""}`}>{keys[p] ? "کلید دارد" : "کلید ندارد"}</span>
              <div className="small muted" role="status">{notes[p]}</div>
            </div>
            {keys[p] ? (
              <button type="button" className="btn ghost" disabled={!!busy} onClick={() => run(p, async () => {
                const r = await modelsAction(p);
                if (!r.ok) return r.message;
                setModels((m) => ({ ...m, [p]: r.value }));
                return `${fa(r.value.length)} مدل پیدا شد.`;
              })}>گرفتن فهرست مدل‌ها</button>
            ) : (
              <span className="small muted">در سرور بگذار: <code dir="ltr">{p === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"}</code></span>
            )}
          </div>
        ))}
      </div>
      {SLOTS.map(({ key, label, about }) => {
        const v = s[key];
        const set = (patch: Partial<typeof v>) => setS({ ...s, [key]: { ...v, ...patch } });
        return (
          <fieldset key={key} className="card">
            <legend>{label}</legend>
            <p className="small muted">{about}</p>
            <div className="compare">
              <div>
                <label className="label" htmlFor={`${key}-p`}>سرویس</label>
                <select id={`${key}-p`} value={v.provider} onChange={(e) => set({ provider: e.target.value as Provider, model: "" })}>
                  <option value="openai">OpenAI</option>
                  <option value="gemini">Google Gemini</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor={`${key}-m`}>نام مدل</label>
                <input id={`${key}-m`} type="text" className="en" dir="ltr" list={`${v.provider}-models`} value={v.model} onChange={(e) => set({ model: e.target.value })} />
              </div>
            </div>
            <div className="row section-sm">
              <button type="button" className="btn quiet" disabled={!!busy || !v.model || !keys[v.provider]} onClick={() => run(key, async () => {
                const r = await testAction(v.provider, v.model);
                return r.ok ? `وصل شد. ${fa(r.value.ms)} میلی‌ثانیه.` : r.message;
              })}>آزمایش اتصال</button>
              <span className="small" role="status">{busy === key ? "در حال آزمایش…" : notes[key]}</span>
            </div>
          </fieldset>
        );
      })}
      {(["openai", "gemini"] as const).map((p) => (
        <datalist key={p} id={`${p}-models`}>{models[p]?.map((m) => <option key={m} value={m} />)}</datalist>
      ))}
      <div className="card">
        <div className="field">
          <label className="label" htmlFor="limit">سقف درخواست در ۲۴ ساعت، برای همه با هم</label>
          <input id="limit" type="number" min={1} max={10000} value={s.dailyLimit} onChange={(e) => setS({ ...s, dailyLimit: Number(e.target.value) })} />
        </div>
        <label className="row">
          <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
          هوش مصنوعی برای زبان‌آموز روشن باشد
        </label>
        <p className="small muted">
          {accessKey
            ? "برنامه برای این بخش‌ها «کلید دسترسی» می‌خواهد. مقدارش در فایل تنظیمات سرور با نام LINGOS_ACCESS_KEY است. مرورگری که وارد ادمین شده به آن نیاز ندارد."
            : "کلید دسترسی روی سرور تنظیم نشده است، پس فقط مرورگری که وارد ادمین شده می‌تواند از این بخش‌ها استفاده کند."}
        </p>
      </div>
      <div className="savebar">
        <button className="btn" disabled={!!busy}>ذخیره</button>
        <span role="status" className="small">{notes.save}</span>
      </div>
    </form>
  );
}
