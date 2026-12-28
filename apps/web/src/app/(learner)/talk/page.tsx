"use client";

import { ACCENT_FA, CORRECTION_FA, dateLabel, FORMALITY_FA, partnerSchema, type PartnerContent, type Published } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useState } from "react";
import En from "@/components/En";
import { db } from "@/lib/db";
import { saveCustomPartner, usePartners } from "@/lib/partners";

function PartnerCard({ p, onEdit }: { p: Published<"partner">; onEdit?: () => void }) {
  return (
    <section className="card tile">
      <h2><En>{p.name}</En></h2>
      <p className="muted small">{p.role}{p.city && `، ${p.city}`}</p>
      <p>{p.about}</p>
      <div className="row">
        <span className="tag">{ACCENT_FA[p.accent]}</span>
        <span className="tag">{FORMALITY_FA[p.formality]}</span>
      </div>
      <p className="muted small section-sm">اصلاح: {CORRECTION_FA[p.correction]}</p>
      <div className="row">
        <Link className="btn ghost" href={`/talk/run?partner=${p.id}`}>شروع گفت‌وگو</Link>
        {onEdit && <button className="btn quiet" onClick={onEdit}>ویرایش</button>}
      </div>
    </section>
  );
}

const BLANK: PartnerContent = {
  name: "", role: "", accent: "US", formality: "neutral", slang: false, correction: "on_request",
  about: "هم‌صحبت خودت", interests: "", opener: "", instructions: "",
};

function CustomForm({ initial, onDone }: { initial: PartnerContent; onDone: () => void }) {
  const [p, setP] = useState(initial);
  const [error, setError] = useState("");
  const pick = <K extends "accent" | "formality" | "correction">(k: K, label: string, options: Record<PartnerContent[K], string>) => (
    <div className="field">
      <label className="label" htmlFor={k}>{label}</label>
      <select id={k} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })}>
        {Object.entries<string>(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
  return (
    <form className="card" onSubmit={async (e) => {
      e.preventDefault();
      const r = partnerSchema.safeParse({
        ...p,
        opener: p.opener.trim() || "Hi! What would you like to talk about today?",
        instructions: p.instructions.trim() || "Be a friendly partner. Keep turns short and ask one question at a time.",
      });
      if (!r.success) return setError("نام و نقش را بنویس.");
      await saveCustomPartner(r.data);
      onDone();
    }}>
      <h2>هم‌صحبت خودت</h2>
      <p className="muted small">شخصیت ساختگی بساز. نام و مشخصات آدم واقعی یا مشتری را ننویس.</p>
      <div className="field"><label className="label" htmlFor="name">نام</label><input id="name" type="text" dir="auto" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="role">نقش</label><input id="role" type="text" value={p.role} onChange={(e) => setP({ ...p, role: e.target.value })} placeholder="مثلاً: مدیر خرید" /></div>
      {pick("accent", "لهجه", ACCENT_FA)}
      {pick("formality", "لحن", FORMALITY_FA)}
      {pick("correction", "کی اصلاح کند؟", CORRECTION_FA)}
      <label className="row field"><input type="checkbox" checked={p.slang} onChange={(e) => setP({ ...p, slang: e.target.checked })} /> از اصطلاح خودمانی استفاده کند</label>
      <div className="field"><label className="label" htmlFor="interests">علاقه‌ها (اختیاری)</label><input id="interests" type="text" value={p.interests ?? ""} onChange={(e) => setP({ ...p, interests: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="instructions">چطور حرف بزند؟ (اختیاری)</label><textarea id="instructions" dir="auto" value={p.instructions} onChange={(e) => setP({ ...p, instructions: e.target.value })} placeholder="مثلاً: سخت‌گیر باش و دربارهٔ قیمت چانه بزن." /></div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="btn">ذخیره</button><button type="button" className="btn quiet" onClick={onDone}>انصراف</button></div>
    </form>
  );
}

export default function Talk() {
  const { partners, custom } = usePartners();
  const [edit, setEdit] = useState(false);
  const chats = useLiveQuery(() => db.chats.orderBy("updatedAt").reverse().limit(20).toArray(), []);

  async function remove(id: string) {
    if (!confirm("این گفت‌وگو و پیام‌هایش از این دستگاه حذف شود؟")) return;
    await db.transaction("rw", db.chats, db.messages, async () => {
      await db.messages.where("chatId").equals(id).delete();
      await db.chats.delete(id);
    });
  }

  return (
    <>
      <h1>با کی حرف می‌زنی؟</h1>
      <p className="lead">همه شخصیت ساختگی‌اند و جواب‌ها را هوش مصنوعی می‌سازد. گفت‌وگو روی همین دستگاه ذخیره می‌شود.</p>
      {chats && chats.length > 0 && (
        <section className="card">
          <h2>ادامه بده</h2>
          <ul className="list">
            {chats.map((c) => (
              <li key={c.id} className="row between">
                <span><Link href={`/talk/run?chat=${c.id}`}><b dir="auto">{c.partnerName}</b></Link> <span className="muted small">{dateLabel(c.updatedAt)}</span></span>
                <button className="btn quiet danger" onClick={() => remove(c.id)}>حذف</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="tiles">
        {partners.map((p) => <PartnerCard key={p.id} p={p} />)}
        {custom && !edit && <PartnerCard p={custom} onEdit={() => setEdit(true)} />}
        {!custom && !edit && (
          <section className="card tile">
            <h2>هم‌صحبت خودت</h2>
            <p>نام، نقش، لهجه و لحن را خودت انتخاب کن.</p>
            <button className="btn ghost" onClick={() => setEdit(true)}>ساختن هم‌صحبت</button>
          </section>
        )}
      </div>
      {edit && <div className="section-sm"><CustomForm initial={custom ?? BLANK} onDone={() => setEdit(false)} /></div>}
    </>
  );
}
