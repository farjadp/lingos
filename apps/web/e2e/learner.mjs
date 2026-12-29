// Questions before a delete, the backup file, and ready-made content without a server, in a real browser.
// Run `npm run build:server` first. Usage: node e2e/learner.mjs [--shots=folder]
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";
import { watch } from "./watch.mjs";

const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const { base: B, stop, log } = await startServer(Number(process.env.E2E_PORT ?? 4184));

let failed = 0;
const seen = watch(() => { console.log(log().slice(-1500)); stop(); });
const ok = (name, cond) => {
  seen(name);
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) failed++;
};
const errs = [];

/** Every row of the learner, as one text. The copy of the published content is left out. */
const data = (p) => p.evaluate(() => new Promise((done, fail) => {
  const q = indexedDB.open("lingos");
  q.onerror = fail;
  q.onsuccess = () => {
    const names = [...q.result.objectStoreNames].filter((n) => n !== "cache");
    const t = q.result.transaction(names);
    const out = {};
    for (const n of names) t.objectStore(n).getAll().onsuccess = (e) => { out[n] = e.target.result; };
    t.oncomplete = () => { q.result.close(); done(JSON.stringify(out)); };
  };
}));
const rows = async (p) => JSON.parse(await data(p));
/** `gone`: ids to delete first, for each table. `null` empties the table. */
const put = (p, all, gone) => p.evaluate(([all, gone]) => new Promise((done, fail) => {
  const q = indexedDB.open("lingos");
  q.onsuccess = () => {
    const t = q.result.transaction(Object.keys({ ...all, ...gone }), "readwrite");
    for (const [n, ids] of Object.entries(gone)) for (const id of ids ?? [null]) id === null ? t.objectStore(n).clear() : t.objectStore(n).delete(id);
    for (const [n, list] of Object.entries(all)) for (const r of list) t.objectStore(n).put(r);
    t.oncomplete = () => { q.result.close(); done(); };
    t.onerror = fail;
  };
}), [all, gone || {}]);
const until = async (f) => {
  for (let i = 0; i < 200; i++) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

let br;
try {
  br = await chromium.launch({ args: ["--mute-audio"], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const open = async (opts = {}, picker = "none") => {
    const ctx = await br.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true, ...opts });
    ctx.setDefaultTimeout(30_000); // a busy computer is slow, not wrong
    await ctx.addInitScript((kind) => {
      SpeechSynthesis.prototype.speak = () => {};
      delete window.showSaveFilePicker;
      if (kind === "none") return;
      window.showSaveFilePicker = async () => {
        if (kind === "cancel") throw new DOMException("no", "AbortError");
        if (kind === "refused") throw new DOMException("no", "SecurityError");
        const parts = [];
        return {
          createWritable: async () => ({
            write: async (b) => { if (kind === "full") throw new DOMException("no", "QuotaExceededError"); parts.push(b); },
            close: async () => { window.savedFile = await new Blob(parts).text(); },
            abort: async () => {},
          }),
          getFile: async () => new Blob(kind === "short" ? ["x"] : parts),
        };
      };
    }, picker);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(`${p.url()} ${e.message}`));
    p.on("dialog", (d) => { errs.push(`a browser dialog: ${d.message()}`); d.dismiss(); });
    return p;
  };
  const box = (p) => p.getByRole("alertdialog");
  const yes = async (p, name) => { await box(p).getByRole("button", { name, exact: true }).click(); await box(p).waitFor({ state: "detached" }); };
  const no = async (p) => { await box(p).getByRole("button", { name: "نه", exact: true }).click(); await box(p).waitFor({ state: "detached" }); };

  // ---------- Every question ----------
  const backup = { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    format: "lingos-backup", version: 4, exportedAt: "2026-01-01T00:00:00.000Z", data: { decks: [{ id: "from-file", name: "از فایل", createdAt: "2026-01-01T00:00:00.000Z" }] },
  })) };
  const fold = (p, text) => p.locator(".fold", { hasText: text });
  const unfold = async (p, text) => { await p.locator(".fold-head", { hasText: text }).first().click(); };
  /** `find` brings the learner to the button. `gone` is true after a yes. The wipe and the restore come last. */
  const CASES = [
    { name: "a card", at: "/decks", yes: "حذف کن", find: async (p) => { await unfold(p, "کارت‌های آزمون"); return fold(p, "کارت‌های آزمون").locator(".list .danger").first(); }, gone: (d) => d.cards.filter((c) => c.deckId === "t-deck").length === 1 && d.reviews.length === 1 },
    { name: "a deck", at: "/decks", yes: "حذف کن", find: async (p) => { await unfold(p, "کارت‌های آزمون"); return p.getByRole("button", { name: "حذف دسته" }); }, gone: (d) => !d.decks.some((x) => x.id === "t-deck") && !d.cards.some((c) => c.deckId === "t-deck") && d.reviews.length === 0 },
    { name: "an own word", at: "/words", yes: "حذف کن", find: async (p) => { await p.fill("#q", "workaround"); return p.locator(".fold-body .danger"); }, gone: (d) => !JSON.stringify(d.meta).includes("workaround") && !d.cards.some((c) => c.back === "workaround") },
    { name: "an example of an error", at: "/errors", yes: "حذف کن", find: async (p) => { await unfold(p, "حذف a/the"); return p.getByRole("button", { name: "حذف نمونه" }).first(); }, gone: (d) => d.errors.length === 1 && d.occurrences.length === 1 },
    { name: "an error", at: "/errors", yes: "حذف کن", find: async (p) => { await unfold(p, "حذف a/the"); return p.getByRole("button", { name: "حذف این خطا" }); }, gone: (d) => d.errors.length === 0 && d.occurrences.length === 0 },
    { name: "a situation", at: "/practice", yes: "حذف کن", find: async (p) => { await unfold(p, "smaller budget"); return fold(p, "smaller budget").locator(".danger"); }, gone: (d) => !JSON.stringify(d.exercises).includes("smaller budget") && d.meta.some((m) => m.key === "hidden") },
    { name: "a chat", at: "/talk", yes: "حذف کن", find: async (p) => p.locator("main .list .danger").first(), gone: (d) => d.chats.length === 0 && d.messages.length === 0 },
    { name: "a restore", at: "/settings", yes: "جایگزین کن", file: true, gone: (d) => d.decks.length === 1 && d.decks[0].id === "from-file" && d.cards.length === 0 },
    { name: "a full wipe", at: "/settings", yes: "پاک کن", find: async (p) => p.getByRole("button", { name: "پاک کردن دادهٔ این مرورگر" }), gone: (d) => d.decks.length + d.cards.length + d.situations.length + d.attempts.length === 0 },
  ];
  const p = await open();
  await p.goto(`${B}/`);
  await p.waitForSelector(".steps");
  const at = "2026-01-02T10:00:00.000Z";
  const some = (await rows(p)).cards[0];
  const card = (id, back) => ({ ...some, id, deckId: "t-deck", front: id, back, source: "manual" });
  await put(p, {
    decks: [{ id: "t-deck", name: "کارت‌های آزمون", createdAt: at }],
    cards: [card("t1", "first"), card("t2", "second")],
    reviews: ["t1", "t2"].map((c) => ({ id: `r-${c}`, cardId: c, rating: 3, reviewedAt: at })),
    errors: [{ id: "e1", title: "حذف a/the", reason: "", createdAt: at }],
    occurrences: [{ id: "o1", errorId: "e1", original: "I need week.", corrected: "I need a week.", createdAt: at }, { id: "o2", errorId: "e1", original: "It is good idea.", corrected: "It is a good idea.", createdAt: at }],
    chats: [{ id: "c1", partnerId: "p-maya", partnerName: "Maya", createdAt: at, updatedAt: at }],
    messages: [{ id: "m1", chatId: "c1", role: "partner", text: "Hi", createdAt: at }],
  });
  await p.goto(`${B}/words/add?text=workaround`);
  await p.waitForSelector("#back");
  await p.click("#front");
  await p.keyboard.type("راه‌حل موقت");
  await p.click("button:has-text('افزودن واژه')");
  await p.waitForSelector("text=اضافه شد");

  /** The question takes a yes only after a moment. A press before that says nothing. */
  const canAnswer = (p, name) => until(() => box(p).getByRole("button", { name, exact: true }).isEnabled());
  /** Opens the page fresh and asks. `press` is how the button is pressed. */
  const start = async (c, press = (b) => b.click()) => {
    await p.goto(B + c.at);
    await p.waitForSelector("main h1");
    let button = null;
    if (c.file) await p.setInputFiles("input[type=file]", backup);
    else {
      button = await c.find(p);
      await button.waitFor();
      await p.waitForTimeout(150);
      await press(button);
    }
    await box(p).waitFor();
    return button;
  };
  for (const c of CASES) {
    // A page load brings ready-made content back after a restore. Only what happens after that counts here.
    await p.goto(B + c.at);
    await p.waitForSelector("main h1");
    await p.waitForTimeout(500);
    const before = await data(p);
    if (JSON.parse(before).cards.length === 0) throw new Error("There is nothing to delete, so the check says nothing.");
    const bad = [];
    const same = async (how) => { await p.waitForTimeout(150); if ((await data(p)) !== before) bad.push(how); };
    const closed = async (how) => { if (!(await until(async () => (await box(p).count()) === 0))) bad.push(`${how}: still open`); };

    let button = await start(c);
    const focus = await p.evaluate(() => document.activeElement?.textContent);
    const named = await box(p).evaluate((d) => !!document.getElementById(d.getAttribute("aria-labelledby"))?.textContent && (!d.hasAttribute("aria-describedby") || !!document.getElementById(d.getAttribute("aria-describedby"))?.textContent) && d.matches(":modal"));
    ok(`${c.name}: a named modal question, and the focus is on "no"`, named && focus === "نه");
    if (shots) await p.waitForTimeout(600).then(() => p.screenshot({ path: path.join(shots, `ask-${CASES.indexOf(c)}.png`) }));
    await canAnswer(p, c.yes);
    await same("no answer");
    for (let i = 0; i < 5; i++) {
      await p.keyboard.press("Tab");
      if (await p.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest("dialog"))) bad.push("Tab leaves the question");
    }
    await p.reload();
    await p.waitForSelector("main h1");
    await same("reload while it is open");

    button = await start(c);
    await p.keyboard.press("Escape");
    await closed("Escape");
    await same("Escape");
    if (button && !(await button.evaluate((b) => b === document.activeElement))) bad.push("the focus does not come back");

    await start(c);
    await no(p);
    await same("no");

    await start(c, async (b) => { await b.focus(); await p.keyboard.press("Enter"); });
    await p.keyboard.press("Enter");
    await closed("Enter twice");
    await same("Enter twice");

    if (!c.file) {
      await start(c, (b) => b.dblclick());
      await same("double click");
      if ((await box(p).count()) !== 1) bad.push("a double click closes or doubles the question");
      await p.keyboard.press("Escape");
      // Read in the page at the moment the question appears, so a slow computer cannot be late.
      let shut = 0;
      await start(c, async (b) => {
        shut = await b.evaluate((x, name) => new Promise((done) => {
          let since = 0;
          const o = new MutationObserver(() => {
            const it = [...document.querySelectorAll("dialog[role=alertdialog] button")].find((y) => y.textContent === name);
            if (!it) return;
            since ||= performance.now();
            if (!it.disabled) { o.disconnect(); done(performance.now() - since); }
          });
          o.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
          x.click(); x.click(); x.click();
        }), c.yes);
      });
      if (shut < 400) bad.push(`yes is ready after ${Math.round(shut)} ms`);
      await same("three presses in one moment");
      await p.keyboard.press("Escape");
      await closed("Escape after three presses");
      await p.waitForTimeout(100);
      if (await box(p).count()) bad.push("a second question waits behind the first");
    }

    await start(c);
    await canAnswer(p, c.yes);
    await p.mouse.click(5, 5);
    await closed("outside");
    await same("a press outside");

    // Leaving with the browser's own button, inside the app.
    await p.goto(B + c.at);
    await p.waitForSelector("main h1");
    await p.locator(".nav a").first().click();
    await p.waitForSelector(".steps");
    await p.goBack();
    await p.waitForURL(`**${c.at}`);
    await p.waitForSelector("main h1");
    if (c.file) await p.setInputFiles("input[type=file]", backup);
    else await (await c.find(p)).click();
    await box(p).waitFor();
    await p.goForward();
    await p.waitForSelector(".steps");
    await closed("leaving");
    await same("leaving the page");
    ok(`${c.name}: every other way deletes nothing ${bad.join(" | ")}`, bad.length === 0);

    await start(c);
    await canAnswer(p, c.yes);
    const other = c.name === "a full wipe" && await p.context().newPage();
    if (other) {
      await other.goto(`${B}/settings`);
      await other.evaluate(() => sessionStorage.setItem("lingos:card", JSON.stringify({ front: "typed in the other window" })));
      await other.goto(`${B}/decks/card`);
      await other.getByRole("button", { name: "نگه‌داشتن روی کارت برای کارت بعدی" }).waitFor();
      await other.evaluate(() => { window.same = true; });
    }
    if (other) await p.evaluate(() => {
      localStorage.setItem("lingos-access-key", "sk-test-not-a-real-key-0002");
      sessionStorage.setItem("lingos:card", JSON.stringify({ front: "typed before" }));
    });
    await box(p).getByRole("button", { name: c.yes, exact: true }).evaluate((b) => { b.click(); b.click(); });
    ok(`${c.name}: a yes does it, once`, (await until(async () => c.gone(await rows(p)))) && (await box(p).count()) === 0);
  }
  const other = p.context().pages().find((x) => x !== p);
  ok("another open window forgets its last typed card too, without a reload", await until(() => other.evaluate(() => window.same && !Object.keys(sessionStorage).some((k) => k.startsWith("lingos")))));
  await other.getByRole("button", { name: "نگه‌داشتن روی کارت برای کارت بعدی" }).click();
  ok("and does not write it back later", await until(() => other.evaluate(() => sessionStorage.getItem("lingos:card") !== null)) && !(await other.evaluate(() => sessionStorage.getItem("lingos:card"))).includes("typed"));
  ok("a full wipe also removes the key and the last typed card", await until(() => p.evaluate(() => ![...Object.keys(localStorage), ...Object.keys(sessionStorage)].some((k) => k.startsWith("lingos")))));
  ok("a wiped browser stays empty after a reload", await p.reload().then(() => p.waitForSelector("text=۰ کارت")).then(() => true));
  await p.context().close();

  // ---------- The backup is saved only when it is ----------
  const last = async (p) => (await rows(p)).meta.find((m) => m.key === "lastExport");
  const take = async (p) => {
    await p.goto(`${B}/settings`);
    await p.click("text=گرفتن فایل پشتیبان");
  };
  const status = (p) => p.innerText("p.notice[role=status]");
  const b = await open();
  const got = b.waitForEvent("download");
  await take(b);
  const file = JSON.parse(readFileSync(await (await got).path(), "utf8"));
  await box(b).waitFor();
  ok("a download alone is not called saved", !(await last(b)) && (await b.locator("text=ذخیره شد.").count()) === 0 && file.format === "lingos-backup");
  await no(b);
  ok("the learner did not see the file: not counted", (await status(b)).includes("ثبت نشد") && !(await last(b)) && (await b.locator("text=هنوز نگرفته‌ای").count()) === 1);
  await take(b);
  await yes(b, "بله، آنجاست");
  await b.waitForSelector("text=پشتیبان ذخیره شد");
  ok("the learner saw the file: counted", !!(await last(b)));
  await b.context().close();
  for (const [kind, text, saved] of [["good", "پشتیبان ذخیره شد", true], ["cancel", "پشتیبان گرفته نشد", false], ["full", "پشتیبان ذخیره نشد", false], ["short", "پشتیبان ذخیره نشد", false]]) {
    const s = await open({}, kind);
    await take(s);
    await s.waitForSelector(`text=${text}`);
    const kept = await last(s);
    const whole = kind !== "good" || JSON.parse(await s.evaluate(() => window.savedFile)).exportedAt === kept?.value;
    ok(`a save window, ${kind}: told as it is`, !!kept === saved && whole && (await box(s).count()) === 0);
    await s.context().close();
  }
  const r = await open({}, "refused");
  const usual = r.waitForEvent("download");
  await take(r);
  ok("a refused save window falls back to a download", !!(await usual));
  await r.context().close();

  // ---------- Ready-made content without a server ----------
  const o = await open();
  await o.route("**/api/content", (x) => x.abort());
  const cached = () => o.evaluate(() => new Promise((done) => {
    const q = indexedDB.open("lingos");
    q.onsuccess = () => { q.result.transaction("cache").objectStore("cache").get("content").onsuccess = (e) => { q.result.close(); done(e.target.result); }; };
  }));
  const visit = async () => { await o.goto(`${B}/practice`); await o.waitForSelector("main h1"); await o.waitForTimeout(400); };
  await visit();
  const now = await cached();
  ok("the first visit without a server uses the app's own content", now.from === "app" && now.value.word.length > 0);
  const older = structuredClone(now);
  const gone = older.value.word.pop();
  older.value.situation[0].base.question = "An older question?";
  const answered = (await rows(o)).exercises.find((e) => e.kind === "base" && e.situationId === older.value.situation[0].id);
  const attempt = { id: "a1", exerciseId: answered.id, situationId: answered.situationId, kind: "base", question: "An older question?", answer: "Mine.", createdAt: at };
  await put(o, { cache: [older], exercises: [{ ...answered, question: "An older question?" }], attempts: [attempt] });
  await visit();
  const fresh = await cached();
  const after = await rows(o);
  ok("newer content of the app replaces its older copy, without a server",
    fresh.value.word.some((w) => w.id === gone.id) && after.exercises.find((e) => e.id === answered.id).question === answered.question);
  ok("the learner's answer keeps its own wording", JSON.stringify(after.attempts) === JSON.stringify([attempt]));
  for (const from of ["server", undefined]) {
    await put(o, { cache: [{ ...older, from }] });
    await visit();
    ok(`the owner's content is not replaced by the app's (${from ?? "a copy from before"})`, !(await cached()).value.word.some((w) => w.id === gone.id));
  }
  await o.unroute("**/api/content");
  for (const [name, answer] of [["an empty object", { json: {} }], ["a web page", { body: "<!doctype html>", contentType: "text/html" }]]) {
    await o.route("**/api/content", (x) => x.fulfill(answer));
    await visit();
    ok(`${name} in place of content removes nothing`, (await rows(o)).situations.length === after.situations.length);
    await o.unroute("**/api/content");
  }
  await visit();
  ok("the server's content comes back when it answers", (await cached()).from === "server");
  await o.context().close();

  // ---------- Ready-made content after a restore and after "delete everything", without a server ----------
  const w = await open();
  await w.route("**/api/content", (x) => x.abort());
  const settings = async () => { await w.goto(`${B}/settings`); await w.waitForSelector("text=گرفتن فایل پشتیبان"); await w.waitForTimeout(400); };
  const backupNow = async () => {
    await settings();
    const f = w.waitForEvent("download");
    await w.click("text=گرفتن فایل پشتیبان");
    const text = readFileSync(await (await f).path(), "utf8");
    await no(w);
    return JSON.parse(text);
  };
  const bring = async (dump) => {
    await settings();
    await w.setInputFiles("input[type=file]", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(dump)) });
    await yes(w, "جایگزین کن");
    await w.waitForSelector("text=بازیابی انجام شد");
    await w.waitForTimeout(300);
  };
  const by = (list, id) => list.find((x) => x.id === id);
  await settings();
  const plain = await backupNow();
  ok("a backup says that the app brought its ready-made items", plain.contentFrom === "app");
  const [q0] = plain.data.exercises.filter((e) => e.kind === "base");
  const [c0, c1] = plain.data.cards;
  const old = structuredClone(plain);
  old.contentFrom = "app";
  by(old.data.exercises, q0.id).question = "An older question?";
  by(old.data.cards, c0.id).back = "older text";
  Object.assign(by(old.data.cards, c1.id), { back: "my own text", edited: true });
  old.data.situations.push({ ...by(old.data.situations, q0.situationId), id: "sit-gone" });
  old.data.attempts = [{ ...attempt, exerciseId: q0.id, situationId: q0.situationId }];
  await bring(old);
  let d = await rows(w);
  ok("an older backup gets the app's newer ready-made text at once",
    by(d.exercises, q0.id).question === q0.question && by(d.cards, c0.id).back === c0.back && !by(d.situations, "sit-gone"));
  ok("and the learner's own text and answer stay", by(d.cards, c1.id).back === "my own text" && JSON.stringify(d.attempts) === JSON.stringify(old.data.attempts));

  const owners = structuredClone(old);
  delete owners.contentFrom;
  await bring(owners);
  await settings();
  d = await rows(w);
  const same = (t) => JSON.stringify(d[t]) === JSON.stringify([...owners.data[t]].sort((x, y) => (x.id < y.id ? -1 : 1)));
  ok("a backup with the owner's content is not changed or thinned out by the app's", ["situations", "exercises", "decks", "cards"].every(same));
  ok("its next backup does not call it the app's", (await backupNow()).contentFrom === undefined);
  await put(w, { meta: [{ key: "hidden", value: ["sit-x"] }] });
  await settings();
  await w.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    window.repair = () => { IDBObjectStore.prototype.put = real; };
    IDBObjectStore.prototype.put = () => { throw new DOMException("no", "QuotaExceededError"); };
  });
  await w.click("text=آوردن دوباره");
  await w.waitForSelector("text=محتوای آماده برنگشت");
  d = await rows(w);
  ok("when hidden items cannot come back, it says so and changes nothing",
    ["situations", "exercises", "decks", "cards"].every(same) && by(d.meta.map((x) => ({ ...x, id: x.key })), "hidden").value.join() === "sit-x");
  await w.evaluate(() => window.repair());
  await w.click("text=آوردن دوباره");
  await w.waitForSelector("text=محتوای آماده برگشت");
  d = await rows(w);
  ok("asking for hidden items changes no row that is there", ["situations", "exercises", "decks", "cards"].every(same));

  for (const [name, from] of [["the app", "app"], ["the server", "server"]]) {
    const cx = await open();
    const whole = { ...now.value };
    const less = { ...whole, situation: whole.situation.slice(1), deck: [] };
    let answer = null;
    await cx.route("**/api/content", (x) => (answer ? x.fulfill({ json: answer }) : x.abort()));
    if (from === "server") answer = less;
    await cx.goto(`${B}/settings`);
    await cx.waitForSelector("text=پاک کردن دادهٔ این مرورگر");
    await until(async () => (await rows(cx)).situations.length > 0);
    // The device has an older copy, with fewer items than what comes after the wipe.
    await put(cx, { cache: [{ key: "content", value: less, from }] }, from === "app" && { situations: [whole.situation[0].id], decks: null, cards: null });
    await cx.click("text=پاک کردن دادهٔ این مرورگر");
    await yes(cx, "پاک کن");
    await cx.waitForSelector("text=همه چیز از این مرورگر پاک شد");
    if (from === "server") answer = whole;
    for (let i = 0; i < 2; i++) {
      await cx.reload();
      await cx.waitForSelector("text=گرفتن فایل پشتیبان");
      if (from === "server") await until(async () => (await rows(cx)).situations.length > 0);
      await cx.waitForTimeout(500);
    }
    let e = await rows(cx);
    if (from === "app") {
      ok("after deleting everything, new items of the app stay away", e.situations.length + e.cards.length + e.decks.length + e.exercises.length === 0);
      const deleted = () => e.meta.find((x) => x.key === "hidden").value.toSorted().join() === less.situation.map((x) => x.id).toSorted().join();
      ok("and they do not count as deleted by the learner", deleted());
      await put(cx, { meta: [{ key: "before", value: true }] });
      await cx.click("text=پاک کردن دادهٔ این مرورگر");
      await yes(cx, "پاک کن");
      await until(async () => !(e = await rows(cx)).meta.some((x) => x.key === "before"));
      ok("also not when everything is deleted again", deleted());
    }
    else ok("after deleting everything, a server still brings what is new, and nothing that was deleted",
      e.situations.map((x) => x.id).join() === whole.situation[0].id && e.decks.length === whole.deck.length);
    await cx.click("text=آوردن دوباره");
    ok(`everything comes back when the learner asks (${name})`, await until(async () => { e = await rows(cx); return e.situations.length === whole.situation.length && e.decks.length === whole.deck.length; }));
    await cx.context().close();
  }
  await w.context().close();

  // ---------- Phone size, both directions ----------
  const m = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const dir of ["rtl", "ltr"]) {
    await m.goto(`${B}/settings`);
    await m.evaluate((d) => { document.documentElement.dir = d; }, dir);
    await m.click("text=پاک کردن دادهٔ این مرورگر");
    await box(m).waitFor();
    const fits = await box(m).evaluate((d) => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; });
    if (shots) await m.waitForTimeout(600).then(() => m.screenshot({ path: path.join(shots, `ask-phone-${dir}.png`) }));
    ok(`the question fits a phone, ${dir}`, fits);
    await m.keyboard.press("Escape");
  }
  ok(`no page errors ${errs.join(" | ")}`, errs.length === 0);
} catch (e) {
  failed++;
  console.log("STOPPED", e.message.split("\n").slice(0, 6).join("\n"));
  const page = br?.contexts().flatMap((c) => c.pages()).at(-1);
  if (page) console.log("at", page.url(), (await page.innerText("body").catch(() => "")).slice(0, 600));
  console.log(log().slice(-1500));
} finally {
  await br?.close();
  stop();
}
process.exit(failed ? 1 : 0);
