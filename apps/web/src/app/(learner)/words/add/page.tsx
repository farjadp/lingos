"use client";

import { fa, isMine, meanings, myWord, readMyWords, sameWord } from "@lingos/core";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import En from "@/components/En";
import { Chips } from "@/components/List";
import VoiceInput from "@/components/VoiceInput";
import { useContent } from "@/lib/content";
import { addMyWords, changeMyWord } from "@/lib/words";

const EMPTY = { headword: "", fa: "", example: "" };
const FAILED = "ذخیره نشد. متن همین‌جا مانده است.";

function One({ start, id }: { start: typeof EMPTY; id: string | null }) {
  const { word } = useContent();
  const router = useRouter();
  const [f, setF] = useState(start);
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((o) => ({ ...o, [k]: e.target.value }));
    setMsg("");
  };
  const twin = f.headword.trim() ? sameWord(word.filter((w) => w.id !== id), f.headword) : undefined;
  const ready = /[a-z]/i.test(f.headword) && meanings(f.fa).length > 0 && !twin;
  return (
    <form className="card" onSubmit={async (e) => {
      e.preventDefault();
      if (!ready) return;
      setFail("");
      try {
        if (id) {
          await changeMyWord(id, f);
          return router.push("/words");
        }
        await addMyWords([myWord(f)]);
        setMsg(`«${f.headword.trim()}» اضافه شد. در نوبت واژه‌های تازه، جلوتر از بقیه می‌آید.`);
        setF(EMPTY);
        document.getElementById("headword")?.focus();
      } catch {
        setFail(FAILED);
      }
    }}>
      <div className="field">
        <label htmlFor="headword">واژه یا عبارت انگلیسی</label>
        <VoiceInput id="headword" lang="en" dir="ltr" className="en" maxLength={80} autoComplete="off" autoCapitalize="off" value={f.headword} onChange={set("headword")} />
        {twin && <p className="error" role="status">این واژه از قبل هست: {twin.fa.join("، ")}</p>}
      </div>
      <div className="field">
        <label htmlFor="fa">معنی فارسی</label>
        <VoiceInput id="fa" maxLength={300} autoComplete="off" value={f.fa} onChange={set("fa")} />
        <p className="muted small">چند معنی را با ویرگول جدا کن.</p>
      </div>
      <div className="field">
        <label htmlFor="example">مثال (اختیاری)</label>
        <VoiceInput area id="example" lang="en" dir="ltr" className="en" maxLength={500} value={f.example} onChange={set("example")} />
        <p className="muted small">جمله‌ای از کار خودت بهتر از مثال آماده یادت می‌ماند.</p>
      </div>
      {fail && <p className="notice" role="alert">{fail}</p>}
      <p role="status" className="small">{msg}</p>
      <div className="row">
        <button className="btn" disabled={!ready}>{id ? "ذخیرهٔ تغییر" : "افزودن واژه"}</button>
        <Link className="btn quiet" href="/words">{msg ? "تمام شد" : "بازگشت"}</Link>
      </div>
    </form>
  );
}

function Many() {
  const { word } = useContent();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const r = readMyWords(text, word);
  return (
    <div className="card">
      <div className="field">
        <label htmlFor="many">هر واژه در یک خط، بعد معنی‌اش</label>
        <textarea id="many" dir="auto" rows={8} value={text} onChange={(e) => { setText(e.target.value); setMsg(""); }}
          placeholder={"deadline: مهلت\nfollow up: پیگیری کردن - I will follow up tomorrow."} />
        <p className="muted small">مثال انگلیسی را می‌توانی بعد از یک خط تیره بنویسی. از اکسل هم می‌شود کپی کرد.</p>
      </div>
      {r.words.length > 0 && (
        <ul className="small preview">
          {r.words.slice(0, 5).map((w) => <li key={w.id}><En><b>{w.headword}</b></En> {w.fa.join("، ")}</li>)}
          {r.words.length > 5 && <li className="muted">و {fa(r.words.length - 5)} واژهٔ دیگر</li>}
        </ul>
      )}
      {r.errors.length > 0 && (
        <ul className="small error">
          {r.errors.slice(0, 5).map((e) => <li key={e.line}>خط {fa(e.line)}: {e.message}</li>)}
          {r.errors.length > 5 && <li>و {fa(r.errors.length - 5)} خط دیگر</li>}
        </ul>
      )}
      {fail && <p className="notice" role="alert">{fail}</p>}
      <p role="status" className="small">{msg}</p>
      <div className="row">
        <button className="btn" disabled={!r.words.length} onClick={async () => {
          setFail("");
          try {
            await addMyWords(r.words);
            setMsg(`${fa(r.words.length)} واژه اضافه شد. هر روز فقط سهم همان روز را می‌بینی.`);
            setText("");
          } catch {
            setFail(FAILED);
          }
        }}>{r.words.length ? `افزودن ${fa(r.words.length)} واژه` : "افزودن"}</button>
        <Link className="btn quiet" href="/words">{msg ? "تمام شد" : "بازگشت"}</Link>
      </div>
    </div>
  );
}

function Add() {
  const params = useSearchParams();
  const { word } = useContent();
  const [how, setHow] = useState<"one" | "many">("one");
  const id = params.get("id");
  const old = id ? word.find((w) => w.id === id && isMine(w)) : undefined;
  const text = params.get("text") ?? "";
  if (id && !old) return null;
  const start = old ? { headword: old.headword, fa: old.fa.join("، "), example: old.example } : /[a-z]/i.test(text) ? { ...EMPTY, headword: text } : { ...EMPTY, fa: text };
  return (
    <>
      <h1>{old ? "ویرایش واژه" : "واژهٔ تازه"}</h1>
      <p className="lead">{old ? "کارت مرورش هم با همین متن عوض می‌شود." : "واژه‌ای که سر کار کم آوردی را همین‌جا بنویس. فقط در همین مرورگر می‌ماند."}</p>
      {!old && <div className="filters"><Chips label="چند تا؟" value={how} onChange={setHow} options={[{ v: "one" as const, t: "یک واژه" }, { v: "many" as const, t: "چند واژه با هم" }]} /></div>}
      {how === "one" ? <One key={old?.id ?? "new"} id={old?.id ?? null} start={start} /> : <Many />}
    </>
  );
}

export default function Page() {
  return <Suspense><Add /></Suspense>;
}
