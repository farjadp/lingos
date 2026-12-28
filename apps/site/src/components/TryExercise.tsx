"use client";

import { Mic, Square } from "lucide-react";
import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { canListen, listen } from "@/lib/listen";
import En from "./En";

const never = () => () => {};

/**
 * One real exercise. What the visitor writes lives in this component only: no request, storage or log.
 * The layout also blocks every connection from the page.
 */
export default function TryExercise({ goal, hint, sample, webAppUrl }: {
  goal: string;
  hint: string;
  sample: string;
  webAppUrl: string | null;
}) {
  const [text, setText] = useState("");
  /** The first answer. Once set, nothing changes it except starting again. */
  const [answer, setAnswer] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState("");
  const hasMic = useSyncExternalStore(never, canListen, () => false);

  const field = useRef<HTMLTextAreaElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const sampleBox = useRef<HTMLDivElement>(null);
  const restarted = useRef(false);
  const swappedAt = useRef(-Infinity);
  const mic = useRef<ReturnType<typeof listen> | null>(null);

  useEffect(() => () => mic.current?.cancel(), []);
  useEffect(() => {
    if (answer !== null) resultTitle.current?.focus();
    else if (restarted.current) field.current?.focus();
  }, [answer]);
  useEffect(() => {
    if (sampleOpen) sampleBox.current?.focus({ preventScroll: true });
  }, [sampleOpen]);

  function record() {
    if (recording) return mic.current?.stop();
    const before = text.trim();
    setMicError("");
    setRecording(true);
    mic.current = listen({
      text: (said) => {
        setText([before, said].filter(Boolean).join(" "));
        setEmpty(false);
      },
      error: setMicError,
      end: () => setRecording(false),
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    mic.current?.cancel();
    setRecording(false);
    const first = text.trim();
    if (!first) {
      setEmpty(true);
      field.current?.focus();
      return;
    }
    setMicError("");
    swappedAt.current = e.timeStamp;
    setAnswer(first);
  }

  function again(e: MouseEvent) {
    swappedAt.current = e.timeStamp;
    restarted.current = true;
    setText("");
    setHintOpen(false);
    setSampleOpen(false);
    setAnswer(null);
  }

  /** The form and the result take each other's place, so the second half of a double click would press whatever came under it. */
  const swap = (children: ReactNode) => (
    <div onClickCapture={(e) => {
      // detail is 0 when the click comes from the keyboard, which cannot land on the wrong button.
      if (e.detail > 0 && e.timeStamp - swappedAt.current < 500) {
        e.preventDefault();
        e.stopPropagation();
      }
    }}>
      {children}
    </div>
  );

  if (answer !== null)
    return swap(
      <>
        <h3 className="result-title" ref={resultTitle} tabIndex={-1}>جواب اولت ثبت شد. حالا مقایسه کن.</h3>
        <div className="pair">
          <div>
            <p className="label">پاسخ اول تو</p>
            <En as="p" className="answer">{answer}</En>
          </div>
          <div>
            <p className="label">نمونه</p>
            {sampleOpen ? (
              <div ref={sampleBox} tabIndex={-1}>
                <En as="p" className="answer">{sample}</En>
                <p className="fine">لازم نیست جوابت شبیه نمونه باشد. ببین دلیل گفتی و تاریخ دادی یا نه.</p>
              </div>
            ) : (
              <button type="button" className="btn line" onClick={() => setSampleOpen(true)}>نمونه را نشان بده</button>
            )}
          </div>
        </div>
        <div className="actions">
          {webAppUrl
            ? <a className="btn" href={webAppUrl}>ادامه در نسخهٔ وب</a>
            : <a className="btn" href="#how">بعدش چه می‌شود؟</a>}
          <button type="button" className="btn text" onClick={again}>از اول</button>
        </div>
      </>,
    );

  return swap(
    <form noValidate className="work" onSubmit={submit}>
      <div>
        <p><b className="label">کار تو</b>{goal}</p>
        <div id="hint" role="status">{hintOpen && <p className="hint">{hint}</p>}</div>
        <noscript>
          <details className="hint">
            <summary>یک نمونه</summary>
            <En as="p">{sample}</En>
          </details>
        </noscript>
      </div>
      <div className="needs-js">
        <label className="label" htmlFor="answer">جواب تو، به انگلیسی</label>
        <div className="write">
          {/* No name, so the text can never become part of an address or a form request. */}
          <textarea id="answer" ref={field} dir="ltr" lang="en" rows={2} autoComplete="off" placeholder="Write what you would say."
            value={text} readOnly={recording} aria-invalid={empty || undefined} aria-describedby={empty ? "answer-error answer-note" : "answer-note"}
            onChange={(e) => {
              setText(e.target.value);
              setEmpty(false);
            }} />
          {hasMic && (
            <button type="button" className={`btn icon ${recording ? "recording" : "line"}`} onClick={record}
              aria-label={recording ? "پایان ضبط" : "جواب را به انگلیسی بگو"}>
              {recording ? <Square size={18} fill="currentColor" aria-hidden /> : <Mic size={22} aria-hidden />}
            </button>
          )}
        </div>
        {empty && <p className="error" id="answer-error" role="alert">اول یک جمله بنویس. ناقص هم باشد قبول است.</p>}
        {micError && <p className="error" role="alert">{micError}</p>}
        <p className="fine" role="status">{recording && "می‌شنوم. وقتی گفتی، ضبط را تمام کن."}</p>
        <div className="actions">
          <button className="btn">ثبت پاسخ</button>
          {!hintOpen && (
            <button type="button" className="btn text" onClick={() => {
              setHintOpen(true);
              field.current?.focus({ preventScroll: true });
            }}>راهنما می‌خواهم</button>
          )}
        </div>
        <p className="fine" id="answer-note">
          نوشته‌ات فقط در همین صفحه است و ذخیره نمی‌شود.
          {hasMic && " اگر میکروفن را بزنی، مرورگر شاید صدا را برای شرکت سازنده‌اش بفرستد."}
        </p>
      </div>
    </form>,
  );
}
