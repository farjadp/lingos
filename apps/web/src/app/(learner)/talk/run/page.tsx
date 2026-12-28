"use client";

import { nowIso, uid, type AiReply, type ChatMessage, type Published } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { Mic, Square } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import En from "@/components/En";
import { ai, messageOf } from "@/lib/ai";
import { saveToDeck } from "@/lib/cards";
import { db } from "@/lib/db";
import { usePartners } from "@/lib/partners";
import { canSpeak, speak } from "@/lib/speech";
import { canVoice, useVoice } from "@/lib/voice";

function Conversation({ partner, chatId }: { partner: Published<"partner">; chatId: string | null }) {
  const router = useRouter();
  const data = useLiveQuery(async () => {
    if (!chatId) return { chat: undefined, saved: [] as ChatMessage[] };
    const saved = await db.messages.where("chatId").equals(chatId).toArray();
    saved.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { chat: await db.chats.get(chatId), saved };
  }, [chatId]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "send" | "coach">("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const voice = useVoice(text, setText, partner.accent);
  const on = voice.state !== "";
  const [coach, setCoach] = useState<AiReply<"coach"> | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = data?.saved.length ?? 0;

  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: "nearest" });
  }, [count]);

  if (!data) return null;
  const opener: ChatMessage = { id: "opener", chatId: "", role: "partner", text: partner.opener, createdAt: "" };
  const messages = data.saved.length ? data.saved : [opener];
  const mine = data.saved.filter((m) => m.role === "user").length;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy || on) return;
    setBusy("send");
    setError("");
    try {
      const r = await ai("chat", {
        partner, message, history: messages.slice(-30).map((m) => ({ role: m.role, text: m.text })),
      });
      // The turn is saved only when it is complete. On failure the text stays in the box.
      const id = chatId ?? uid();
      const t = Date.now();
      const at = (n: number) => new Date(t + n).toISOString();
      const rows: ChatMessage[] = [
        ...(data!.saved.length ? [] : [{ ...opener, id: uid(), chatId: id, createdAt: at(0) }]),
        { id: uid(), chatId: id, role: "user", text: message, correction: r.correction ?? undefined, createdAt: at(1) },
        { id: uid(), chatId: id, role: "partner", text: r.reply, createdAt: at(2) },
      ];
      await db.transaction("rw", db.chats, db.messages, async () => {
        const old = await db.chats.get(id);
        await db.chats.put({
          id, partnerId: partner.id, partnerName: partner.name, createdAt: old?.createdAt ?? nowIso(),
          updatedAt: nowIso(), coachNote: old?.coachNote,
        });
        await db.messages.bulkAdd(rows);
      });
      setText("");
      if (!chatId) router.replace(`/talk/run?partner=${partner.id}&chat=${id}`);
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy("");
  }

  async function finish() {
    setBusy("coach");
    setError("");
    try {
      setCoach(await ai("coach", {
        partnerRole: partner.role, history: messages.slice(-40).map((m) => ({ role: m.role, text: m.text })),
      }));
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy("");
  }

  const keep = async (back: string, front: string) =>
    setMsg(await saveToDeck("گفت‌وگوها", { front, back, source: "chat", sourceId: chatId ?? undefined }).catch(() => "ذخیره نشد. دوباره امتحان کن."));

  return (
    <div className="talk">
      <div className="row between nowrap">
        <div><h1><En>{partner.name}</En></h1><p className="small">{partner.role}. شخصیت ساختگی، جواب از هوش مصنوعی.</p></div>
        <Link className="btn quiet" href="/talk">بستن</Link>
      </div>
      <ol className="bubbles" aria-live="polite">
        {messages.map((m) => (
          <li key={m.id} className={m.role}>
            <En block>{m.text}</En>
            {m.role === "partner" && (
              <div className="row">
                {canSpeak() && <button className="btn quiet" onClick={() => speak(m.text, partner.accent)}>شنیدن</button>}
                <button className="btn quiet" onClick={() => keep(m.text, `${partner.role} این را چطور گفت؟`)}>ذخیره برای مرور</button>
              </div>
            )}
            {m.correction && <p className="small fix">{m.correction}</p>}
          </li>
        ))}
        {busy === "send" && <li className="partner small">در حال نوشتن…</li>}
      </ol>
      <div ref={end} />
      <form onSubmit={send} className="say">
        <label className="label" htmlFor="say">جواب تو</label>
        <textarea id="say" className="en" dir="ltr" lang="en" maxLength={2000} value={text} readOnly={on}
          onChange={(e) => setText(e.target.value)} placeholder="Write or record, then check the text before you send it." />
        <div className="row section-sm">
          <button className="btn" disabled={!text.trim() || !!busy || on}>ارسال</button>
          {canVoice() && (
            <button type="button" className={`btn ghost ${voice.state === "on" ? "recording" : ""}`} aria-pressed={voice.state === "on"} disabled={voice.state === "busy"} onClick={() => voice.start("en")}>
              {voice.state === "on" ? <Square size={16} fill="currentColor" aria-hidden /> : <Mic size={20} aria-hidden />}
              {voice.state === "on" ? "پایان ضبط" : voice.state === "busy" ? "در حال نوشتن…" : "حرف بزن"}
            </button>
          )}
          {mine > 0 && <button type="button" className="btn quiet" disabled={!!busy} onClick={finish}>{busy === "coach" ? "در حال خواندن…" : "نکتهٔ مربی"}</button>}
        </div>
      </form>
      {voice.error && <p className="error" role="alert">{voice.error}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {msg && <p className="small" role="status">{msg}</p>}
      <p className="small">
        {canVoice()
          ? voice.live ? "هنگام ضبط، صدای تو را سرویس خود مرورگر به متن تبدیل می‌کند و ممکن است برای شرکت سازندهٔ مرورگر برود. LingOS صدا را ذخیره نمی‌کند."
            : "صدای تو به سرور خودت می‌رود، با سرویسی که در ادمین انتخاب شده متن می‌شود و ذخیره نمی‌شود."
          : "این مرورگر تبدیل صدا به متن ندارد. می‌توانی بنویسی یا از دیکتهٔ کیبورد استفاده کنی."}
      </p>
      {coach && (
        <section className="card light" role="status">
          <h2>نکتهٔ مربی</h2>
          <p>{coach.idea}</p>
          {coach.rewrite && (
            <>
              <div className="compare">
                <div><span className="label">تو گفتی</span><En block className="quote">{coach.rewrite.original}</En></div>
                <div><span className="label">طبیعی‌تر</span><En block className="quote">{coach.rewrite.better}</En></div>
              </div>
              <p className="section-sm">{coach.rewrite.why}</p>
            </>
          )}
          <ul className="list">
            {coach.phrases.map((p) => (
              <li key={p.en} className="row between">
                <span><En><b>{p.en}</b></En><br />{p.fa}</span>
                <button className="btn quiet" onClick={() => keep(p.en, p.fa)}>ذخیره برای مرور</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Run() {
  const params = useSearchParams();
  const chatId = params.get("chat");
  const { ready, partners, custom } = usePartners();
  const chat = useLiveQuery(async () => ({ row: chatId ? await db.chats.get(chatId) : undefined }), [chatId]);
  if (!ready || !chat) return null;
  const id = params.get("partner") ?? chat.row?.partnerId;
  const partner = [...partners, ...(custom ? [custom] : [])].find((p) => p.id === id);
  if (!partner)
    return <div className="card"><p>این هم‌صحبت دیگر در دسترس نیست.</p><Link className="btn" href="/talk">انتخاب یکی دیگر</Link></div>;
  return <Conversation key={partner.id} partner={partner} chatId={chatId} />;
}

export default function Page() {
  return <Suspense><Run /></Suspense>;
}
