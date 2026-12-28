"use client";

import { fa } from "@lingos/core";
import { useState } from "react";
import { modelsAction, removeKeyAction, saveAiAction, saveKeyAction, testAction } from "@/app/admin/actions";
import type { AiSettings } from "@/server/ai";
import type { KeyState, Provider } from "@/server/keys";

const SERVICES: { id: Provider; label: string; get: string }[] = [
  { id: "openai", label: "OpenAI", get: "https://platform.openai.com/api-keys" },
  { id: "gemini", label: "Google Gemini", get: "https://aistudio.google.com/apikey" },
  { id: "anthropic", label: "Claude (Anthropic)", get: "https://platform.claude.com/settings/keys" },
];
const usable = (k: KeyState) => k.from === "panel" || k.from === "server";
const SLOTS = [
  { key: "chat", label: "گفت‌وگو و ترجمه", about: "باید سریع باشد." },
  { key: "analysis", label: "بازخورد و نکتهٔ مربی", about: "دقت مهم‌تر از سرعت است." },
  { key: "vision", label: "خواندن عکس", about: "مدل باید تصویر بفهمد." },
] as const;

export default function AiForm({ initial, initialKeys, accessKey }: {
  initial: AiSettings; initialKeys: Record<Provider, KeyState>; accessKey: boolean;
}) {
  const [keys, setKeys] = useState(initialKeys);
  const [typed, setTyped] = useState<Partial<Record<Provider, string>>>({});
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

  const found = (n: number) => `${fa(n)} مدل پیدا شد. پایین‌تر انتخابش کن.`;

  return (
    <>
    <div className="card">
      <h2>کلیدها</h2>
      {!accessKey && <p className="small">برای ذخیرهٔ کلید، اول روی سرور رمز ادمین را با دستور راهنما تنظیم کن.</p>}
      {SERVICES.map(({ id: p, label, get }) => {
        const k = keys[p];
        return (
          <form key={p} className="item" autoComplete="off" onSubmit={(e) => {
            e.preventDefault();
            run(p, async () => {
              const r = await saveKeyAction(p, typed[p] ?? "");
              if (!r.ok) return r.message;
              setKeys((x) => ({ ...x, [p]: r.value.state }));
              setModels((m) => ({ ...m, [p]: r.value.models }));
              setTyped((t) => ({ ...t, [p]: "" }));
              // Uses still waiting for a key move to the service that has one now.
              setS((x) => {
                const move = (v: typeof x.chat) => (usable(keys[v.provider]) || v.provider === p ? v : { provider: p, model: "" });
                return { ...x, chat: move(x.chat), analysis: move(x.analysis), vision: move(x.vision) };
              });
              return `کلید ذخیره شد${r.value.note ? `، ${r.value.note}` : `. ${found(r.value.models.length)}`}`;
            });
          }}>
            <div className="row between">
              <label className="label" htmlFor={`${p}-key`}>{label}</label>
              <span className={`tag ${usable(k) ? "ok" : ""}`}>
                {k.from === "panel" ? <>کلید دارد، آخرش <bdi dir="ltr">{k.hint}</bdi></>
                  : k.from === "server" ? "کلید از فایل سرور"
                  : k.from === "lost" ? "کلید باز نمی‌شود، دوباره وارد کن"
                  : "کلید ندارد"}
              </span>
            </div>
            <div className="row keyrow">
              <input id={`${p}-key`} type="password" className="en" dir="ltr" autoComplete="new-password" spellCheck={false}
                disabled={!accessKey} value={typed[p] ?? ""} onChange={(e) => setTyped((t) => ({ ...t, [p]: e.target.value }))} />
              <button className="btn" disabled={!!busy || !typed[p]?.trim()} aria-label={`ذخیرهٔ کلید ${label}`}>ذخیره</button>
            </div>
            <div className="row">
              <a className="small" href={get} target="_blank" rel="noreferrer">گرفتن کلید</a>
              {usable(k) && (
                <button type="button" className="btn quiet" disabled={!!busy} onClick={() => run(p, async () => {
                  const r = await modelsAction(p);
                  if (!r.ok) return r.message;
                  setModels((m) => ({ ...m, [p]: r.value }));
                  return found(r.value.length);
                })}>گرفتن فهرست مدل‌ها</button>
              )}
              {(k.from === "panel" || k.from === "lost") && (
                <button type="button" className="btn quiet danger" disabled={!!busy} onClick={() => {
                  if (!window.confirm(`کلید ${label} از این سرور پاک شود؟`)) return;
                  run(p, async () => {
                    const r = await removeKeyAction(p);
                    if (!r.ok) return r.message;
                    setKeys((x) => ({ ...x, [p]: r.value }));
                    return "کلید پاک شد.";
                  });
                }}>پاک کردن کلید</button>
              )}
              <span className="small" role="status">{busy === p ? "در حال بررسی…" : notes[p]}</span>
            </div>
          </form>
        );
      })}
    </div>
    <form onSubmit={(e) => {
      e.preventDefault();
      run("save", async () => {
        const r = await saveAiAction(s);
        return r.ok ? "ذخیره شد." : r.message;
      });
    }}>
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
                  {SERVICES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor={`${key}-m`}>نام مدل</label>
                <input id={`${key}-m`} type="text" className="en" dir="ltr" list={`${v.provider}-models`} value={v.model}
                  disabled={!usable(keys[v.provider])} onChange={(e) => set({ model: e.target.value })} />
              </div>
            </div>
            {!usable(keys[v.provider]) && <p className="small">اول کلید این سرویس را در بخش «کلیدها» در بالای صفحه ذخیره کن.</p>}
            <div className="row section-sm">
              <button type="button" className="btn quiet" disabled={!!busy || !v.model || !usable(keys[v.provider])} onClick={() => run(key, async () => {
                const r = await testAction(v.provider, v.model);
                return r.ok ? `وصل شد. ${fa(r.value.ms)} میلی‌ثانیه.` : r.message;
              })}>آزمایش اتصال</button>
              <span className="small" role="status">{busy === key ? "در حال آزمایش…" : notes[key]}</span>
            </div>
          </fieldset>
        );
      })}
      {SERVICES.map(({ id: p }) => (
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
    </>
  );
}
