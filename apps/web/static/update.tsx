import { useState, useSyncExternalStore } from "react";
import { ask } from "@/lib/ask";
import { hasUnsaved } from "@/lib/unsaved";
import { takeOver } from "./start";

/**
 * A new version waits until it can take over without breaking an open page. It starts when the app is opened again,
 * or when the learner presses the button. A page never reloads by itself after it is shown, except for an urgent build (README.md).
 */

const HOUR = 3_600_000;
let waiting: ServiceWorker | null = null;
const views = new Set<() => void>();
function found(w: ServiceWorker | null) {
  waiting = w;
  views.forEach((f) => f());
}

/** Saves the app for use without a connection, and looks for a new version now and then. */
export async function keepOffline() {
  // Browsers give this only to https and to this same computer.
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  const look = () => navigator.serviceWorker.controller && reg.waiting && found(reg.waiting);
  look();
  reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", look));
  let last = Date.now();
  // A window in the Dock can stay open for days.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - last < HOUR) return;
    last = Date.now();
    reg.update().catch(() => {});
  });
}

const hasText = () => [...document.querySelectorAll<HTMLElement>("main textarea, main input, main [contenteditable]")].some((e) =>
  e instanceof HTMLInputElement ? /^(text|search|password|number)$/.test(e.type) && !!e.value.trim()
  : e instanceof HTMLTextAreaElement ? !!e.value.trim() : !!e.textContent?.trim());

export function UpdateNotice() {
  const w = useSyncExternalStore((f) => { views.add(f); return () => views.delete(f); }, () => waiting);
  const [msg, setMsg] = useState("");
  if (!w) return null;
  return (
    <div className="notice small row between section-sm">
      <span role="status">{msg || "نسخهٔ تازه آماده است. دفعهٔ بعد که LingOS را باز کنی، می‌آید."}</span>
      <button type="button" className="btn quiet" onClick={async () => {
        if ((hasText() || hasUnsaved()) && !(await ask({ title: "کار ذخیره‌نشده داری", text: "با تازه کردن، متن، عکس، صدا یا جوابی که ذخیره نکرده‌ای از این صفحه می‌رود. اول ذخیره‌اش کن.", yes: "تازه کن", no: "صبر کن", danger: true }))) return;
        if (await takeOver(w)) location.reload();
        else setMsg("پنجره‌های دیگر LingOS را ببند و دوباره بزن.");
      }}>همین حالا تازه کن</button>
    </div>
  );
}
