"use client";

import { ACCENT_FA, BLANK_PARTNER, completePartner, CORRECTION_FA, dateLabel, fa, FORMALITY_FA, matches, partnerSchema, ROWS, type PartnerContent, type Published } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "@/lib/nav";
import { useState } from "react";
import En from "@/components/En";
import { Fold, More, Search } from "@/components/List";
import { ask } from "@/lib/ask";
import { db } from "@/lib/db";
import { saveCustomPartner, usePartners } from "@/lib/partners";
import VoiceInput from "@/components/VoiceInput";

function PartnerRow({ p, open, onToggle, onEdit }: { p: Published<"partner">; open: boolean; onToggle: () => void; onEdit?: () => void }) {
  return (
    <Fold open={open} onToggle={onToggle} head={
      <>
        <span className="line two"><En><b>{p.name}</b></En><span className="muted small">{p.role}{p.city && `، ${p.city}`}</span></span>
        <span className="tag">{ACCENT_FA[p.accent]}</span>
      </>
    }>
      <p>{p.about}</p>
      <p className="muted small">لحن {FORMALITY_FA[p.formality]} · اصلاح: {CORRECTION_FA[p.correction]}</p>
      <div className="row">
        <Link className="btn" href={`/talk/run?partner=${p.id}`}>شروع گفت‌وگو</Link>
        {onEdit && <button className="btn quiet" onClick={onEdit}>ویرایش</button>}
      </div>
    </Fold>
  );
}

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
      const r = partnerSchema.safeParse(completePartner(p));
      if (!r.success) return setError("نام و نقش را بنویس.");
      await saveCustomPartner(r.data);
      onDone();
    }}>
      <h2>هم‌صحبت خودت</h2>
      <p className="muted small">شخصیت ساختگی بساز. نام و مشخصات آدم واقعی یا مشتری را ننویس.</p>
      <div className="field"><label className="label" htmlFor="name">نام</label><VoiceInput id="name" dir="auto" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="role">نقش</label><VoiceInput id="role" value={p.role} onChange={(e) => setP({ ...p, role: e.target.value })} placeholder="مثلاً: مدیر خرید" /></div>
      {pick("accent", "لهجه", ACCENT_FA)}
      {pick("formality", "لحن", FORMALITY_FA)}
      {pick("correction", "کی اصلاح کند؟", CORRECTION_FA)}
      <label className="row field"><input type="checkbox" checked={p.slang} onChange={(e) => setP({ ...p, slang: e.target.checked })} /> از اصطلاح خودمانی استفاده کند</label>
      <div className="field"><label className="label" htmlFor="interests">علاقه‌ها (اختیاری)</label><VoiceInput id="interests" value={p.interests ?? ""} onChange={(e) => setP({ ...p, interests: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="instructions">چطور حرف بزند؟ (اختیاری)</label><VoiceInput area id="instructions" dir="auto" value={p.instructions} onChange={(e) => setP({ ...p, instructions: e.target.value })} placeholder="مثلاً: سخت‌گیر باش و دربارهٔ قیمت چانه بزن." /></div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="btn">ذخیره</button><button type="button" className="btn quiet" onClick={onDone}>انصراف</button></div>
    </form>
  );
}

export default function Talk() {
  const { partners, custom } = usePartners();
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(3);
  const [people, setPeople] = useState(ROWS);
  const chats = useLiveQuery(async () => ({
    total: await db.chats.count(), list: await db.chats.orderBy("updatedAt").reverse().limit(rows).toArray(),
  }), [rows]);
  const all = [...(custom ? [custom] : []), ...partners].filter((p) => matches(q, p.name, p.role, p.city, p.about, ACCENT_FA[p.accent]));

  async function remove(id: string) {
    if (!(await ask({ title: "این گفت‌وگو حذف شود؟", text: "پیام‌هایش هم از این دستگاه حذف می‌شود.", yes: "حذف کن", danger: true }))) return;
    await db.transaction("rw", db.chats, db.messages, async () => {
      await db.messages.where("chatId").equals(id).delete();
      await db.chats.delete(id);
    });
  }

  return (
    <>
      <h1>با کی حرف می‌زنی؟</h1>
      <p className="lead">همه شخصیت ساختگی‌اند و جواب‌ها را هوش مصنوعی می‌سازد. گفت‌وگو روی همین دستگاه ذخیره می‌شود.</p>
      {chats && chats.list.length > 0 && (
        <section className="card">
          <h2>ادامه بده</h2>
          <ul className="list">
            {chats.list.map((c) => (
              <li key={c.id} className="row between">
                <span><Link href={`/talk/run?chat=${c.id}`}><b dir="auto">{c.partnerName}</b></Link> <span className="muted small">{dateLabel(c.updatedAt)}</span></span>
                <button className="btn quiet danger" onClick={() => remove(c.id)}>حذف</button>
              </li>
            ))}
          </ul>
          {chats.total > rows && <button className="btn quiet" onClick={() => setRows(rows + ROWS)}>گفت‌وگوهای قبلی ({fa(chats.total - rows)})</button>}
        </section>
      )}
      {partners.length > 15 && <Search id="q" label="جست‌وجو: نام، نقش یا لهجه" value={q} onChange={(v) => { setQ(v); setPeople(ROWS); }} />}
      {all.length > 0 ? (
        <ul className="card folds">
          {all.slice(0, people).map((p) => (
            <PartnerRow key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? "" : p.id)}
              onEdit={p.id === custom?.id ? () => setEdit(true) : undefined} />
          ))}
        </ul>
      ) : q.trim() && <div className="card"><p className="nomargin">کسی با این مشخصات نیست.</p></div>}
      <More shown={Math.min(people, all.length)} total={all.length} onMore={() => setPeople(people + ROWS)} />
      {!custom && !edit && <button className="btn ghost" onClick={() => setEdit(true)}>ساختن هم‌صحبت خودت</button>}
      {edit && <div className="section-sm"><CustomForm initial={custom ?? BLANK_PARTNER} onDone={() => setEdit(false)} /></div>}
    </>
  );
}
