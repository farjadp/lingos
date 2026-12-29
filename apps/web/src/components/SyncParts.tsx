"use client";

import { SYNC_FAILED, SyncError, syncProblem } from "@lingos/core";
import { useMemo, useState } from "react";
import { toQR } from "toqr";
import En from "./En";

/** Only fixed words. The error itself is never shown or logged: it could hold what the learner wrote. */
export const problemOf = (e: unknown) => (e instanceof SyncError ? syncProblem(e.code, e.by) : SYNC_FAILED);

/** Black on white, with the empty border that a camera needs. */
export function Qr({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const dots = toQR(text), size = Math.sqrt(dots.length);
    let path = "";
    dots.forEach((on, i) => { if (on) path += `M${(i % size) + 4} ${Math.floor(i / size) + 4}h1v1h-1z`; });
    return { size: size + 8, path };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path fill="#000" d={path} />
    </svg>
  );
}

/** Large and easy to copy by hand. `text` is what the button copies. */
export function CodeBox({ code, label, copy, copied, notCopied, text = code }: {
  code: string; label: string; copy: string; copied: string; notCopied: string; text?: string;
}) {
  const [msg, setMsg] = useState("");
  return (
    <>
      <div className="quote code-box" role="group" aria-label={label}><En>{code}</En></div>
      <div className="row section-sm">
        <button type="button" className="btn ghost" onClick={() => navigator.clipboard.writeText(text).then(() => setMsg(copied), () => setMsg(notCopied))}>{copy}</button>
        <span className="small" role="status">{msg}</span>
      </div>
    </>
  );
}
