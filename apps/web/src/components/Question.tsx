"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { answer, useQuestion, type OpenQuestion } from "@/lib/ask";
import { usePathname } from "@/lib/nav";

/** Longer than a double click, so its second press never lands on "yes". */
const WAIT = 500;

function Dialog({ q }: { q: OpenQuestion }) {
  const box = useRef<HTMLDialogElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const d = box.current;
    d?.showModal();
    no.current?.focus();
    // Closing gives the focus back to the button that asked.
    return () => d?.close();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), WAIT);
    const back = () => answer(q, false);
    window.addEventListener("popstate", back);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popstate", back);
    };
  }, [q]);

  return (
    <dialog ref={box} className="ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby={q.text ? "ask-text" : undefined}
      onCancel={(e) => { e.preventDefault(); answer(q, false); }}
      onClose={(e) => !e.currentTarget.open && answer(q, false)}
      onClick={(e) => e.target === e.currentTarget && ready && answer(q, false)}>
      <div className="ask-in">
        <h2 id="ask-title">{q.title}</h2>
        {q.text && <p id="ask-text">{q.text}</p>}
        <div className="row">
          <button ref={no} type="button" className="btn" onClick={() => answer(q, false)}>{q.no ?? "نه"}</button>
          <button type="button" className={`btn ghost ${q.danger ? "danger" : ""}`} disabled={!ready} onClick={() => answer(q, true)}>{q.yes}</button>
        </div>
      </div>
    </dialog>
  );
}

/** The one place that shows questions from `ask()`. Leaving the page is a "no". */
export default function Question() {
  const q = useQuestion();
  const path = usePathname();
  const now = useRef(q);
  useEffect(() => { now.current = q; }, [q]);
  useEffect(() => () => { if (now.current) answer(now.current, false); }, [path]);
  return q && <Dialog key={q.id} q={q} />;
}
