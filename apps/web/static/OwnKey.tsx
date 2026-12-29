import { AI_KEY_PAGE, AI_SERVICE, openOwnAi, directTransport, type AiService } from "@lingos/core";
import { useState } from "react";
import En from "@/components/En";
import { useWiped, wipedAt } from "@/lib/wiped";
import { messageOf, savedAi, saveAi } from "./ai";

/** Takes the place of `AccessKey` in the static build. */
export default function OwnKey() {
  const [saved, setSaved] = useState(savedAi);
  const [service, setService] = useState<AiService>(saved?.ai.service ?? "openai");
  const [key, setKey] = useState("");
  const [stays, setStays] = useState(saved?.stays ?? false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  useWiped(() => { setSaved(null); setKey(""); setStays(false); });
  const say = (text: string) => { setError(""); setMsg(text); };

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    say("");
    const before = wipedAt();
    try {
      const clean = key.trim();
      const next = await openOwnAi(service, clean, directTransport({ service, key: clean }, true));
      if (wipedAt() !== before) throw new Error("کلید ذخیره نشد، چون همه چیز همین حالا پاک شد. اگر می‌خواهی، دوباره واردش کن.");
      // A yes belongs to one service. It stays when only the key changes.
      const old = savedAi()?.ai;
      saveAi({ ...next, agreed: old?.service === service && old.agreed }, stays);
      setSaved(savedAi());
      setKey("");
      say("کلید درست بود و ذخیره شد.");
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <section className="card">
      <h2>کلید هوش مصنوعی تو</h2>
      <p className="muted">
        ترجمه، گفت‌وگو، عکس، بازخورد و تبدیل صدا به متن با کلید <En>API</En> خودت کار می‌کنند. هزینه‌اش را همان سرویس از حساب خودت می‌گیرد. بقیهٔ برنامه بدون کلید کار می‌کند.
      </p>
      <form onSubmit={check}>
        <div className="field">
          <label className="label" htmlFor="ai-service">سرویس</label>
          <select id="ai-service" value={service} disabled={busy} onChange={(e) => { setService(e.target.value as AiService); say(""); }}>
            {Object.entries(AI_SERVICE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
          {service === "anthropic" && <p className="muted small">این سرویس صدا نمی‌گیرد. برای تبدیل صدا به متن، <En>OpenAI</En> یا <En>Gemini</En> را انتخاب کن.</p>}
        </div>
        <div className="field">
          <label className="label" htmlFor="ai-key">کلید <En>API</En></label>
          <input id="ai-key" type="password" className="en" dir="ltr" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
          <p className="muted small">کلید فقط به همان سرویس می‌رود و در فایل پشتیبان نیست.</p>
        </div>
        <label className="row field"><input type="checkbox" checked={stays} disabled={busy} onChange={(e) => {
          setStays(e.target.checked);
          const now = savedAi();
          if (now) { saveAi(now.ai, e.target.checked); setSaved(savedAi()); }
        }} /> در این مرورگر بماند</label>
        <p className="muted small">{stays ? "هر کس به این مرورگر دسترسی دارد می‌تواند از کلید استفاده کند. روی دستگاه مشترک این را خاموش کن." : "با بستن این پنجره پاک می‌شود."}</p>
        <div className="row">
          <button className="btn" disabled={busy || !key.trim()}>{busy ? "در حال بررسی…" : "بررسی و ذخیره"}</button>
          <a className="btn quiet" href={AI_KEY_PAGE[service]} target="_blank" rel="noreferrer">گرفتن کلید</a>
        </div>
      </form>
      {saved && (
        <div className="section-sm">
          <p className="muted small">
            کلید ذخیره‌شده: <En>{AI_SERVICE[saved.ai.service]}</En>. مدل‌ها: <En>{[...new Set(Object.values(saved.ai.models).filter(Boolean))].join(", ")}</En>
            {saved.ai.agreed && <><br />اجازه داده‌ای متن، عکس یا صدای هر درخواست به این سرویس برود.</>}
          </p>
          <div className="row">
            {saved.ai.agreed && <button type="button" className="btn quiet" onClick={() => {
              const now = savedAi();
              if (now) saveAi({ ...now.ai, agreed: false }, now.stays);
              setSaved(savedAi());
              say("اجازه پس گرفته شد. دفعهٔ بعد دوباره می‌پرسیم.");
            }}>پس گرفتن اجازه</button>}
            <button type="button" className="btn quiet danger" onClick={() => { saveAi(null); setSaved(null); say("کلید از این مرورگر پاک شد."); }}>پاک کردن کلید</button>
          </div>
        </div>
      )}
      <p className="small" role="status">{msg}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
