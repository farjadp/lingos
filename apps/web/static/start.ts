/** What runs before the app. It imports nothing, so a mistake in the app cannot stop it from bringing the next version. */

const within = <T,>(ms: number, p: Promise<T>, late: T) => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(late), ms))]);

/** After this, the old version goes on and the learner may start to write. */
const WAIT = 4000;

/** False: another window is open, or there was no answer. Then the old version goes on. */
export async function takeOver(w: ServiceWorker): Promise<boolean> {
  const line = new MessageChannel();
  const answer = new Promise<boolean>((done) => { line.port1.onmessage = (e) => done(e.data === "yes"); });
  const changed = new Promise<boolean>((done) => navigator.serviceWorker.addEventListener("controllerchange", () => done(true), { once: true }));
  w.postMessage({ do: "use-now", until: Date.now() + WAIT }, [line.port2]);
  return (await within(2000, answer, false)) && (await within(WAIT, changed, false));
}

/** Before the first screen, when there is nothing to lose yet. True: the page is loading again. */
export async function startWithNewest(): Promise<boolean> {
  try {
    const w = (await navigator.serviceWorker?.getRegistration())?.waiting;
    if (!w || !(await takeOver(w))) return false;
    location.reload();
    return true;
  } catch {
    return false;
  }
}

/** In place of an empty page. Without React, because that may be the part that failed. */
export function broken() {
  // The next opening starts with a repaired version, when there is one.
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
  const add = (to: Element, tag: string, className: string, text = "") => {
    const e = document.createElement(tag);
    e.className = className;
    e.textContent = text;
    to.append(e);
    return e;
  };
  document.body.replaceChildren();
  const card = add(add(document.body, "main", "page"), "div", "card");
  add(card, "h1", "", "مشکلی پیش آمد");
  add(card, "p", "", "چیزهایی که ذخیره کرده‌ای سر جایشان است. پنجره‌های دیگر LingOS را ببند و دوباره باز کن.");
  add(card, "button", "btn", "باز کردن دوباره").addEventListener("click", () => {
    history.replaceState(null, "", "/");
    location.reload();
  });
}
