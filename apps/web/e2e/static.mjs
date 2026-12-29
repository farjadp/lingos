// The static build in a real browser: every learner screen without a connection, the content policy, the learner's own
// AI key, and a new version over an old offline copy.
// Run `npm run build:static` first. Usage: node e2e/static.mjs [--shots=folder] [--base=http://localhost:8787]
// With --base, the first part runs against that host (for example a local Worker) and the parts that change files are skipped.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startHost } from "./static-host.mjs";
import { watch } from "./watch.mjs";

const flag = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const shots = flag("shots");
if (shots) mkdirSync(shots, { recursive: true });
const OUT = path.join(import.meta.dirname, "../build/out");
if (!existsSync(path.join(OUT, "sw.js"))) throw new Error("Run `npm run build:static` first.");
const tmp = mkdtempSync(path.join(tmpdir(), "lingos-static-"));

let failed = 0;
const seen = watch(() => rmSync(tmp, { recursive: true, force: true }));
const ok = (name, cond, more = "") => {
  seen(name);
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : ` ${more}`}`);
  if (!cond) failed++;
};
const until = async (f) => {
  for (let i = 0; i < 250; i++) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

/** The next version, as a host gets it: new names, and the old files are gone. `crash` stops the app before its first screen. */
function nextVersion(from, n, { urgent = false, crash = false } = {}) {
  const dir = path.join(tmp, `v${n}`);
  cpSync(from, dir, { recursive: true });
  const old = /assets\/(index-[\w-]+)\.js/.exec(readFileSync(path.join(dir, "index.html"), "utf8"))[1];
  const main = path.join(dir, `assets/index-v${n}.js`);
  renameSync(path.join(dir, `assets/${old}.js`), main);
  writeFileSync(main, `${readFileSync(main, "utf8")}\ndocument.documentElement.dataset.version="${n}";\n`);
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(dir).filter((f) => /\.html$|sw\.js$/.test(f)))
    writeFileSync(f, readFileSync(f, "utf8").replaceAll(`${old}.js`, `index-v${n}.js`).replace(/VERSION = "\w+"/, `VERSION = "test${n}"`).replace(/URGENT = \w+/, `URGENT = ${urgent}`));
  if (crash) {
    const app = path.join(dir, "assets", readdirSync(path.join(dir, "assets")).find((f) => /^main-.*\.js$/.test(f)));
    writeFileSync(app, `throw new Error("broken on purpose");${readFileSync(app, "utf8")}`);
  }
  return dir;
}

const at = "2026-12-01T10:00:00.000Z";
const SEED = {
  decks: [{ id: "d1", name: "جلسه", createdAt: at }],
  errors: [{ id: "e1", title: "حذف a/the", reason: "", createdAt: at }],
  occurrences: [{ id: "o1", errorId: "e1", original: "I need week.", corrected: "I need a week.", createdAt: at }],
};
const db = (p, all) => p.evaluate((all) => new Promise((done, fail) => {
  const q = indexedDB.open("lingos");
  q.onerror = fail;
  q.onsuccess = () => {
    const names = all ? Object.keys(all) : [...q.result.objectStoreNames].filter((n) => n !== "cache");
    const t = q.result.transaction(names, "readwrite");
    const out = {};
    for (const n of names) {
      if (all) for (const r of all[n]) t.objectStore(n).put(r);
      else t.objectStore(n).getAll().onsuccess = (e) => { out[n] = e.target.result; };
    }
    t.onerror = fail;
    t.oncomplete = () => { q.result.close(); done(out); };
  };
}), all);

const host = flag("base") ? null : await startHost(OUT, Number(process.env.E2E_PORT ?? 4186));
const B = host?.base ?? flag("base");
const br = await chromium.launch({ args: ["--mute-audio", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const errs = [];
const outside = [];
const newContext = async (opts = {}) => {
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  ctx.setDefaultTimeout(30_000);
  await ctx.addInitScript(() => {
    SpeechSynthesis.prototype.speak = () => {};
    document.addEventListener("securitypolicyviolation", (e) => console.error(`POLICY ${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`));
  });
  ctx.on("request", (r) => { if (!r.url().startsWith(B) && !/^(data|blob):/.test(r.url())) outside.push(r); });
  ctx.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`${m.page()?.url()} ${m.text()}`); });
  ctx.on("weberror", (e) => errs.push(e.error().message));
  return ctx;
};
const saved = (p) => until(() => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active && !!navigator.serviceWorker.controller));
const heading = (p) => p.locator("main h1, main h2, main .question, main .label").first();

try {
  /* Every screen, without a connection */
  const ctx = await newContext();
  const p = await ctx.newPage();
  const top = await p.goto(B);
  await heading(p).waitFor();
  const policy = top.headers()["content-security-policy"] ?? "";
  ok("the policy is strict", !/unsafe|\*|\bhttps?:(?!\/\/)/.test(policy.replace("style-src-attr 'unsafe-inline'", "")) && /default-src 'none'/.test(policy) && /script-src 'self';/.test(policy) && /frame-ancestors 'none'/.test(policy)
    && /connect-src 'self' https:\/\/api\.openai\.com https:\/\/generativelanguage\.googleapis\.com https:\/\/api\.anthropic\.com;/.test(policy));
  ok("the other protective headers are there", top.headers()["x-content-type-options"] === "nosniff" && top.headers()["x-frame-options"] === "DENY" && top.headers()["referrer-policy"] === "no-referrer");
  const none = await ctx.request.get(`${B}/assets/none.js`);
  ok("a missing file is a 404 that no browser keeps", none.status() === 404 && !/max-age=[1-9]|immutable/.test(none.headers()["cache-control"] ?? ""), `${none.status()} ${none.headers()["cache-control"]}`);
  const lost = await newContext({ serviceWorkers: "block" });
  const l = await lost.newPage();
  const answer = await l.goto(`${B}/nothing-here`);
  ok("an unknown address on the first visit is a 404 with a page that says so", answer.status() === 404 && await l.getByText("این صفحه پیدا نشد").waitFor({ timeout: 10_000 }).then(() => true, () => false), `${answer.status()}`);
  await lost.close();
  ok("the app is saved for offline use after the first visit", await saved(p));
  const content = JSON.parse(await p.evaluate(() => fetch("/api/content").then((r) => r.text())));
  ok("the content file has situations and words", content.situation.length > 0 && content.word.length > 0);
  await until(async () => (await db(p)).exercises.length > 0);
  await db(p, SEED);
  const rows = await db(p);
  const go = (x) => p.goto(B + x);
  if (host) await host.stop();
  await ctx.setOffline(true);

  const files = readdirSync(OUT, { recursive: true }).map(String).filter((f) => f.endsWith(".html") && !/^(index|404)\.html$/.test(f));
  const SCREENS = ["/", ...files.map((f) => `/${f.slice(0, -5)}`)].map((s) =>
    s === "/practice/run" ? `${s}?id=${rows.exercises[0].id}` : s === "/decks/card" ? `${s}?deck=d1` : s === "/talk/run" ? `${s}?partner=${content.partner[0].id}` : s);
  ok("there is a page for every learner screen", SCREENS.length === 19, `${SCREENS.length}`);
  for (const s of SCREENS) {
    await go(s);
    // A review shows only the card, with no title.
    const shown = await (s === "/review" ? p.getByRole("button", { name: "پاسخ را نشان بده" }) : heading(p)).waitFor().then(() => true, () => false);
    await p.waitForTimeout(150);
    const wide = {};
    const styled = await p.evaluate(() => getComputedStyle(document.body).fontFamily.includes("Vazirmatn") && document.fonts.size > 0);
    // The interface is Persian. The other direction shows a layout that depends on one side.
    for (const dir of ["rtl", "ltr"]) {
      await p.evaluate((d) => { document.documentElement.dir = d; }, dir);
      await p.waitForTimeout(50);
      wide[dir] = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (shots) await p.screenshot({ path: path.join(shots, `${s.split("?")[0].slice(1).replaceAll("/", "-") || "today"}-${dir}.png`), fullPage: true });
    }
    const missing = (await p.getByText("این صفحه پیدا نشد").count()) > 0;
    ok(`offline ${s.split("?")[0]}: opens, is styled, and nothing goes sideways at 390px`, shown && styled && !missing && wide.rtl <= 0 && wide.ltr <= 0, JSON.stringify({ shown, styled, missing, wide }));
  }
  await go("/nothing-here");
  ok("an unknown address says so", await p.getByText("این صفحه پیدا نشد").waitFor().then(() => true, () => false));

  /* Moving around */
  await go("/more");
  await p.evaluate(() => { window.same = true; });
  await p.getByRole("link", { name: /دفتر خطاها/ }).click();
  await p.waitForURL("**/errors");
  await p.getByText("حذف a/the").first().waitFor();
  ok("a link changes the screen without loading the page again", await p.evaluate(() => window.same === true));
  await p.goBack();
  ok("the back button works", await p.getByRole("link", { name: /دفتر خطاها/ }).waitFor().then(() => true, () => false) && new URL(p.url()).pathname === "/more");

  /* Writing without a connection */
  await go(`/practice/run?id=${rows.exercises[0].id}`);
  await p.locator("#answer").fill("We need one more week.");
  await p.getByRole("button", { name: "ثبت پاسخ" }).click();
  ok("an answer is saved offline", await until(async () => (await db(p)).attempts.some((a) => a.firstAnswer === "We need one more week.")));
  await go("/translate");
  await p.locator("textarea").first().fill("سلام");
  await p.locator("main form button.btn").last().click();
  ok("without a key, AI says what to do and keeps the text", await until(async () => /کلید خودت را وارد کن/.test(await p.locator("main").innerText())) && await p.locator("textarea").first().inputValue() === "سلام");
  ok("nothing went to another address", outside.length === 0, outside.map((r) => r.url()).join(" "));
  ok("no error and no broken content policy", errs.length === 0, [...new Set(errs)].join("\n"));
  await ctx.setOffline(false);
  await ctx.close();

  if (host) {
    await host.start();

    /* The learner's own key. All three services are stand-ins here. */
    errs.length = outside.length = 0;
    const KEY = "sk-test-not-a-real-key-0001";
    const c = await newContext();
    const got = [];
    let hold = null;
    await c.route(/^https:\/\//, async (r) => {
      const q = r.request();
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      got.push({ url: q.url(), headers: q.headers(), body: q.postData() ?? "" });
      await hold;
      const json = (body) => r.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (q.url().endsWith("/audio/transcriptions")) return json({ text: "We need one more week." });
      if (q.url().endsWith("/models")) return json({ data: [{ id: "gpt-6.2-sol" }, { id: "gpt-6.3-astra" }, { id: "gpt-transcribe" }] });
      return json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ direction: "fa-en", translation: "Could we meet tomorrow?", note: "مؤدبانه است.", alternatives: [{ audience: "دوست", en: "Meet tomorrow?", fa: "فردا؟", why: "خودمانی" }] }) } }] });
    });
    const s = await c.newPage();
    await s.goto(`${B}/settings`);
    await s.locator("#ai-key").fill(KEY);
    ok("typing a key sends nothing", got.length === 0);
    await s.getByRole("button", { name: "بررسی و ذخیره" }).click();
    await s.getByText("کلید درست بود و ذخیره شد.").waitFor();
    ok("the key goes only to its own service", got.length > 0 && got.every((g) => g.url.startsWith("https://api.openai.com/")) && got[0].headers.authorization === `Bearer ${KEY}`);
    const places = () => s.evaluate(() => [sessionStorage.getItem("lingos-own-ai"), localStorage.getItem("lingos-own-ai")].map((x) => !!x).join());
    ok("the key is kept for this visit only, unless the learner says otherwise", (await places()) === "true,false");
    await s.getByLabel("در این مرورگر بماند").check();
    ok("the learner can keep it in this browser", (await places()) === "false,true");
    ok("the key is not in the learner's data, which backups are made from", !JSON.stringify(await db(s)).includes(KEY));

    got.length = 0;
    const box = s.locator("dialog.ask, dialog[open]").first();
    const translate = async () => {
      await s.goto(`${B}/translate`);
      await s.locator("textarea").first().fill("فردا ببینیم همو؟");
      await s.locator("main form button.btn").last().click();
    };
    await translate();
    await box.waitFor();
    const text = await box.innerText();
    ok("before the first request, the app names the company", /OpenAI/.test(text) && /از همین مرورگر/.test(text) && !/گوشی/.test(text));
    await box.getByRole("button", { name: "نه", exact: true }).click();
    ok("after a no, nothing is sent and the text stays", await s.getByText("چیزی فرستاده نشد").first().waitFor().then(() => true, () => false) && got.length === 0 && await s.locator("textarea").first().inputValue() === "فردا ببینیم همو؟");
    await translate();
    await box.waitFor();
    await box.getByRole("button", { name: "اجازه می‌دهم" }).click();
    ok("after a yes, the answer comes", await s.getByText("Could we meet tomorrow?").first().waitFor().then(() => true, () => false));
    const sent = got.at(-1);
    ok("the request has the text, and no cookie or address of the page", !!sent?.body.includes("فردا ببینیم همو؟") && !sent.headers.cookie && !sent.headers.referer);
    await translate();
    await s.getByText("Could we meet tomorrow?").first().waitFor();
    ok("it does not ask again", !(await box.isVisible()));
    // Sound to text, with the microphone and the learner's own key.
    await s.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
    await s.goto(`${B}/words/add`);
    await s.locator("#example").waitFor();
    const mic = s.locator(".voicebox:has(#example) .mic");
    await mic.click();
    await s.waitForTimeout(700);
    await mic.click();
    ok("a recording becomes text", await until(async () => (await s.locator("#example").inputValue()) === "We need one more week.") && got.at(-1).url === "https://api.openai.com/v1/audio/transcriptions");
    await s.goto(`${B}/settings`);
    await s.getByRole("button", { name: "پس گرفتن اجازه" }).click();
    got.length = 0;
    await translate();
    ok("after the yes is taken back, it asks again", await box.waitFor().then(() => true, () => false) && got.length === 0);
    await s.goto(`${B}/settings`);
    await s.getByRole("button", { name: "پاک کردن کلید" }).click();
    ok("the key can be removed", (await places()) === "false,false");
    for (const stays of [true, false]) {
      await s.getByLabel("در این مرورگر بماند").setChecked(stays);
      await s.locator("#ai-key").fill(KEY);
      await s.getByRole("button", { name: "بررسی و ذخیره" }).click();
      await s.getByText("کلید درست بود و ذخیره شد.").waitFor();
      const had = await places();
      // Another window with a key of its own visit.
      const o = await c.newPage();
      await o.goto(`${B}/settings`);
      await o.locator("#ai-key").waitFor();
      await o.evaluate((k) => sessionStorage.setItem("lingos-own-ai", k), JSON.stringify({ service: "openai", key: KEY, models: { chat: "m", analysis: "m", vision: "m", voice: "m" }, agreed: true }));
      await o.reload();
      await o.getByText("کلید ذخیره‌شده").waitFor();
      await s.getByRole("button", { name: "پاک کردن دادهٔ این مرورگر" }).click();
      await s.getByRole("alertdialog").getByRole("button", { name: "پاک کن", exact: true }).click();
      await s.getByText("همه چیز از این مرورگر پاک شد").waitFor();
      ok(`"erase everything" removes the key too (${stays ? "kept in this browser" : "this visit"})`, had === `${!stays},${stays}` && (await places()) === "false,false" && (await s.getByText("کلید ذخیره‌شده").count()) === 0);
      ok(`and another open window forgets its own key and says so (${stays ? "kept in this browser" : "this visit"})`, await o.getByText("کلید ذخیره‌شده").waitFor({ state: "detached", timeout: 5000 }).then(() => true, () => false) && await o.evaluate(() => !sessionStorage.getItem("lingos-own-ai")));
      await o.close();
    }
    const wipe = async (p) => {
      await p.goto(`${B}/settings`);
      await p.getByRole("button", { name: "پاک کردن دادهٔ این مرورگر" }).click();
      await p.getByRole("alertdialog").getByRole("button", { name: "پاک کن", exact: true }).click();
      await p.getByText("همه چیز از این مرورگر پاک شد").waitFor();
    };
    // Everything is erased in another window while the service still looks at a key.
    const eraser = await c.newPage();
    for (const stays of [true, false]) {
      await s.getByLabel("در این مرورگر بماند").setChecked(stays);
      await s.locator("#ai-key").fill(KEY);
      got.length = 0;
      let release;
      hold = new Promise((r) => { release = r; });
      await s.getByRole("button", { name: "بررسی و ذخیره" }).click();
      await until(() => got.length > 0);
      const fixed = await s.getByLabel("در این مرورگر بماند").isDisabled();
      await wipe(eraser);
      hold = null;
      release();
      await until(async () => (await s.getByRole("button", { name: "در حال بررسی…" }).count()) === 0);
      ok(`a key that was being checked during "erase everything" is not saved (${stays ? "kept in this browser" : "this visit"})`, (await places()) === "false,false" && (await s.getByText("کلید ذخیره‌شده").count()) === 0 && await s.getByText("کلید ذخیره نشد").isVisible());
      ok("and where the key goes cannot change during the check", fixed);
      await s.reload();
    }
    // A tab that has left LingOS hears nothing, but its store is still there when it comes back.
    const away = await c.newPage();
    await away.goto(`${B}/settings`);
    await away.locator("#ai-key").waitFor();
    await away.evaluate((k) => { sessionStorage.setItem("lingos-own-ai", k); sessionStorage.setItem("lingos:card", JSON.stringify({ front: "typed before" })); }, JSON.stringify({ service: "openai", key: KEY, models: { chat: "m", analysis: "m", vision: "m", voice: "m" }, agreed: true }));
    await away.reload();
    await away.getByText("کلید ذخیره‌شده").waitFor();
    await away.goto("about:blank");
    await wipe(eraser);
    await away.goto(`${B}/settings`);
    await away.getByText("کلید هوش مصنوعی تو").waitFor();
    ok("a tab that comes back after \"erase everything\" has no key and no typed card", await away.evaluate(() => !Object.keys(sessionStorage).some((k) => k.startsWith("lingos"))) && (await away.getByText("کلید ذخیره‌شده").count()) === 0);
    ok("what stays is only the time of the wipe", await away.evaluate(() => { const all = Object.entries(localStorage); return all.length === 1 && all[0][0] === "wiped-at" && Math.abs(Date.now() - all[0][1]) < 600_000; }));
    await away.locator("#ai-key").fill(KEY);
    await away.getByRole("button", { name: "بررسی و ذخیره" }).click();
    await away.getByText("کلید درست بود و ذخیره شد.").waitFor();
    await away.reload();
    ok("a key entered after the wipe stays for its visit", await away.getByText("کلید ذخیره‌شده").waitFor().then(() => true, () => false));
    ok("the key was never sent to the file host", !JSON.stringify(host.seen).includes(KEY) && host.seen.every((r) => r.method === "GET"));
    ok("no error and no broken content policy with AI", errs.length === 0, [...new Set(errs)].join("\n"));
    await c.close();

    /* Everything that a content policy can break */
    errs.length = outside.length = 0;
    const k = await newContext({ acceptDownloads: true });
    await k.addInitScript(() => { delete window.showSaveFilePicker; });
    const e = await k.newPage();
    await e.goto(`${B}/decks/card`);
    await saved(e);
    await e.reload();
    const front = e.locator("#front");
    await front.click();
    await e.keyboard.type("plain ");
    const tool = (name) => e.getByRole("toolbar").getByRole("button", { name, exact: true });
    await tool("پررنگ").click();
    await e.keyboard.type("bold");
    await tool("پررنگ").click();
    for (const [name, i] of [["رنگ متن", 1], ["هایلایت", 1]]) {
      await front.press("ControlOrMeta+a");
      await tool(name).click();
      await e.locator(".swatches button").nth(i).click();
    }
    const look2 = await front.evaluate((el) => {
      const all = [...el.querySelectorAll("*")].map((x) => getComputedStyle(x));
      const base = getComputedStyle(el);
      return { bold: all.some((c) => Number(c.fontWeight) >= 600), color: all.some((c) => c.color !== base.color), mark: all.some((c) => c.backgroundColor !== "rgba(0, 0, 0, 0)") };
    });
    ok("the editor shows bold, colour and highlight", look2.bold && look2.color && look2.mark, JSON.stringify(look2));
    await front.evaluate((el) => {
      getSelection().selectAllChildren(el);
      getSelection().collapseToEnd();
      const d = new DataTransfer();
      d.setData("text/html", '<b style="color:red" onclick="window.bad=1">pasted</b><img src=x onerror="window.bad=1">');
      d.setData("text/plain", " pasted");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    });
    ok("a paste brings its text and no code", /pasted/.test(await front.innerText()) && await e.evaluate(() => window.bad === undefined));
    const png = readFileSync(path.join(OUT, "icon-192.png"));
    await e.locator("form.editor input[type=file][accept*=image]").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
    const pic = e.locator(".thumbs img").first();
    await pic.waitFor();
    ok("a picture on a card shows", await until(() => pic.evaluate((i) => i.naturalWidth > 0)));
    await tool("ضبط صدا برای کارت").click();
    await e.waitForTimeout(900);
    await tool("پایان ضبط صدای کارت").click();
    const snd = e.locator(".thumbs audio").first();
    await snd.waitFor();
    ok("a recorded sound can be played", await until(() => snd.evaluate((a) => a.readyState >= 1 && !a.error)));
    await e.locator("#back").click();
    await e.keyboard.type("the back");
    await e.locator("form.editor button.btn:not(.quiet)").click();
    ok("the card is saved with its colour, picture and sound", await until(async () => { const d = await db(e); return d.media.length === 2 && d.cards.some((c) => /\*\*bold/.test(c.front) && /==|%/.test(c.front)); }), JSON.stringify((await db(e)).cards.at(-1)?.front));
    const mine = (await db(e)).cards.find((c) => /\*\*bold/.test(c.front));
    await e.goto(`${B}/decks/card?id=${mine.id}`);
    await front.waitFor();
    const again = await front.evaluate((el) => [...el.querySelectorAll("span")].map((x) => x.style.color + x.style.backgroundColor).join());
    ok("opened again, the editor still shows the colours", /rgb/.test(again), again);
    await e.goto(`${B}/photo`);
    await e.locator("#photo").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
    ok("a photo is made smaller and shown before it is sent", await until(() => e.locator("img.photo").evaluate((i) => i.naturalWidth > 0).catch(() => false)));
    await e.goto(`${B}/settings`);
    const down = e.waitForEvent("download");
    await e.getByRole("button", { name: "گرفتن فایل پشتیبان" }).click();
    ok("the backup file downloads", /lingos-backup/.test(readFileSync(await (await down).path(), "utf8")));
    ok("the fonts load", await e.evaluate(async () => { await document.fonts.ready; return ["Vazirmatn", "Inter"].every((n) => [...document.fonts].some((f) => f.family.includes(n) && f.status === "loaded")); }));
    ok("none of that breaks the policy or sends anything", errs.length === 0 && outside.length === 0, [...new Set(errs)].join("\n"));

    // The other way round: the policy must really stop these.
    const stopped = await e.evaluate(async () => {
      const seen = [];
      document.addEventListener("securitypolicyviolation", (v) => seen.push(v.effectiveDirective));
      const s = document.createElement("script");
      s.textContent = "window.bad = 1";
      document.body.append(s);
      const o = document.createElement("script");
      o.src = "https://example.com/x.js";
      document.body.append(o);
      const st = document.createElement("div");
      st.innerHTML = '<style>p{}</style><button onclick="window.bad = 1">x</button>';
      document.body.append(st);
      st.querySelector("button").click();
      const f = document.createElement("iframe");
      f.src = "https://example.com/";
      document.body.append(f);
      new Image().src = "https://example.com/x.png";
      const sent = await fetch("https://example.com/", { method: "POST", body: "x" }).then(() => true, () => false);
      await new Promise((r) => setTimeout(r, 300));
      return { seen: [...new Set(seen)].sort().join(), bad: window.bad, sent };
    });
    ok("the policy stops foreign and inline code, frames, pictures and requests", stopped.bad === undefined && !stopped.sent && stopped.seen === "connect-src,frame-src,img-src,script-src-attr,script-src-elem,style-src-elem", JSON.stringify(stopped));
    const frame = await k.newPage();
    await frame.route("http://127.0.0.1:1/", (r) => r.fulfill({ contentType: "text/html", body: `<iframe src="${B}/"></iframe>` }));
    await frame.goto("http://127.0.0.1:1/");
    await frame.waitForTimeout(800);
    ok("another site cannot show the app in a frame", frame.frames().length === 2 && !frame.frames()[1].url().startsWith(B));
    await k.close();

    /* A new version over an old offline copy */
    errs.length = 0;
    const u = await newContext();
    const a = await u.newPage();
    await a.goto(B);
    await saved(a);
    await until(async () => (await db(a)).exercises.length > 0);
    await db(a, SEED);
    const png2 = readFileSync(path.join(OUT, "icon-192.png"));
    const [first, second] = (await db(a)).exercises;
    await a.goto(`${B}/practice/run?id=${first.id}`);
    await a.locator("#answer").fill("An answer from the old version.");
    await a.getByRole("button", { name: "ثبت پاسخ" }).click();
    await until(async () => (await db(a)).attempts.length === 1);
    await a.goto(`${B}/practice/run?id=${second.id}`);
    await a.locator("#answer").fill("Not finished yet");
    await a.evaluate(() => { window.same = true; });
    const before = JSON.stringify(await db(a));
    const look = (page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => {}, () => {}));
    const version = (page) => page.evaluate(() => document.documentElement.dataset.version ?? "1");
    const notice = a.getByText("نسخهٔ تازه آماده است");

    host.dir = nextVersion(OUT, 2);
    host.missing = /index-v2\.js$/;
    await look(a);
    await a.waitForTimeout(1000);
    ok("half of a new version is not used", !(await notice.isVisible()) && (await a.evaluate(() => caches.keys())).length === 1);
    host.missing = null;
    await look(a);
    ok("the app says that a new version is ready", await notice.waitFor().then(() => true, () => false));
    ok("the page did not reload, and the unfinished answer is still there", await a.evaluate(() => window.same === true) && await a.locator("#answer").inputValue() === "Not finished yet" && (await version(a)) === "1");
    if (shots) await a.screenshot({ path: path.join(shots, "update.png"), fullPage: true });
    await a.getByRole("button", { name: "همین حالا تازه کن" }).click();
    const q = a.locator("dialog[open]");
    await q.waitFor();
    await q.getByRole("button", { name: "صبر کن" }).click();
    ok("with unsaved text, it asks first, and a no keeps everything", await a.locator("#answer").inputValue() === "Not finished yet" && await a.evaluate(() => window.same === true));

    // Work that is in no text field. Each one alone must bring the question.
    const w = await u.newPage();
    w.on("dialog", (d) => d.dismiss());
    await w.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
    const asks = async () => {
      await w.getByRole("button", { name: "همین حالا تازه کن" }).click();
      const came = await w.locator("dialog[open]").waitFor({ timeout: 5000 }).then(() => true, () => false);
      if (came) await w.locator("dialog[open]").getByRole("button", { name: "صبر کن" }).click();
      return came;
    };
    const image = { name: "a.png", mimeType: "image/png", buffer: png2 };
    await w.goto(`${B}/photo`);
    await w.locator("#photo").waitFor({ state: "attached" });
    ok("with nothing unsaved, it does not ask", !(await asks()));
    await w.locator("#photo").setInputFiles(image);
    await w.locator("img.photo").waitFor();
    ok("a chosen photo: it asks first, and a no keeps it", await asks() && await w.locator("img.photo").isVisible());
    await w.evaluate(() => localStorage.setItem("lingos-own-ai", JSON.stringify({ service: "openai", key: "sk-test-not-a-real-key-0003", models: { chat: "m", analysis: "m", vision: "m", voice: "m" }, agreed: true })));
    await u.route(/^https:\/\/api\.openai\.com\//, (r) => r.fulfill({ status: r.request().method() === "OPTIONS" ? 204 : 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" },
      body: r.request().url().endsWith("/models") ? JSON.stringify({ data: [{ id: "gpt-6.3-astra" }] }) : JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ summaryFa: "یک لیوان.", textEn: null, words: [{ en: "mug", fa: "لیوان", example: null }] }) } }] }) }));
    await w.getByRole("button", { name: "ارسال عکس" }).click();
    await w.getByRole("checkbox").check();
    ok("an AI answer with a ticked word: it asks first, and a no keeps it", await asks() && await w.getByRole("checkbox").isChecked());
    await w.evaluate(() => localStorage.removeItem("lingos-own-ai"));
    await w.goto(`${B}/decks/card`);
    await w.locator("#front").waitFor();
    ok("an empty new card does not ask", !(await asks()));
    await w.locator("form.editor input[type=file][accept*=image]").setInputFiles(image);
    await w.locator(".thumbs img").waitFor();
    ok("a picture on a new card: it asks first, and a no keeps it", await asks() && await w.locator(".thumbs img").isVisible());
    await w.getByRole("button", { name: "برداشتن تصویر" }).click();
    ok("without the picture, it does not ask again", !(await asks()));
    await w.getByRole("button", { name: "ضبط صدا برای کارت" }).click();
    ok("a recording: it asks first, and a no keeps it", await asks() && await w.getByRole("button", { name: "پایان ضبط صدای کارت" }).isVisible());
    await w.getByRole("button", { name: "پایان ضبط صدای کارت" }).click();
    await w.locator(".thumbs audio").waitFor();
    ok("a recorded sound: it asks first", await asks());
    await w.close();

    const b = await u.newPage();
    await b.goto(`${B}/words`);
    await heading(b).waitFor();
    ok("a second window does not take the first one's version away", (await version(b)) === "1" && await a.locator("#answer").inputValue() === "Not finished yet" && await a.evaluate(() => window.same === true));
    await b.getByRole("button", { name: "همین حالا تازه کن" }).click();
    ok("with two windows open, it says to close the others", await b.getByText("پنجره‌های دیگر LingOS را ببند").waitFor().then(() => true, () => false));
    await b.close();
    await a.getByRole("button", { name: "ثبت پاسخ" }).click();
    ok("the answer can still be saved in the old version", await until(async () => (await db(a)).attempts.length === 2));
    const kept = await db(a);
    ok("the learner's data did not change", JSON.stringify({ ...kept, attempts: kept.attempts.filter((x) => x.firstAnswer !== "Not finished yet") }) === before);

    // Closed and opened again, now without a connection.
    await a.close();
    await host.stop();
    await u.setOffline(true);
    const n = await u.newPage();
    await n.goto(B);
    await heading(n).waitFor();
    ok("opened again, it is the new version, even offline", await until(async () => (await version(n).catch(() => "")) === "2"));
    ok("with all of the learner's data", JSON.stringify(await db(n)) === JSON.stringify(kept));
    ok("the old copy is gone", (await n.evaluate(() => caches.keys())).join() === "lingos-test2");
    await n.goto(`${B}/errors`);
    ok("and its screens work", await n.getByText("حذف a/the").first().waitFor().then(() => true, () => false));

    await u.setOffline(false);
    host.dir = nextVersion(host.dir, 3);
    await host.start();
    await look(n);
    await n.getByText("نسخهٔ تازه آماده است").waitFor();
    await n.getByRole("button", { name: "همین حالا تازه کن" }).click();
    ok("the button brings the new version at once", await until(async () => (await version(n).catch(() => "")) === "3"));
    ok("no error during updates", errs.length === 0, [...new Set(errs)].join("\n"));
    await u.close();

    /* An urgent version, and versions that do not start */
    const x = await newContext();
    const one = await x.newPage();
    await one.goto(B);
    await saved(one);
    await until(async () => (await db(one)).exercises.length > 0);
    await db(one, SEED);
    const two = await x.newPage();
    await two.goto(`${B}/translate`);
    await two.locator("textarea").first().fill("not saved");
    const data = JSON.stringify(await db(one));
    const isNow = (page, v) => until(async () => (await version(page).catch(() => "")) === v);
    host.dir = nextVersion(host.dir, 4, { urgent: true });
    await look(one);
    ok("an urgent version starts at once in every open window", await isNow(one, "4") && await isNow(two, "4"));
    await heading(two).waitFor();
    ok("and the learner's data did not change", JSON.stringify(await db(two)) === data && (await two.evaluate(() => caches.keys())).join() === "lingos-test4");
    await two.evaluate(() => { window.same = true; });
    await two.waitForTimeout(1500);
    ok("it loads the pages again only once", await two.evaluate(() => window.same === true));
    await two.close();

    const good = host.dir;
    const sorry = one.getByText("مشکلی پیش آمد");
    const reopen = async () => { await one.goto(B); await one.waitForTimeout(1000); };
    const waits = () => until(() => one.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting).catch(() => false));
    host.dir = nextVersion(good, 5, { crash: true });
    await look(one);
    await waits();
    await reopen();
    ok("a version that does not start says so", await sorry.waitFor().then(() => true, () => false));
    host.dir = nextVersion(good, 6);
    await reopen();
    await waits();
    await one.getByRole("button", { name: "باز کردن دوباره" }).click();
    ok("an ordinary version replaces one that does not start", await isNow(one, "6") && await heading(one).waitFor().then(() => true, () => false) && !(await sorry.isVisible()));
    host.dir = nextVersion(good, 7, { crash: true });
    await look(one);
    await waits();
    await reopen();
    await sorry.waitFor();
    host.dir = nextVersion(good, 8, { urgent: true });
    await one.goto(B);
    ok("an urgent version replaces it with no press at all", await isNow(one, "8") && await heading(one).waitFor().then(() => true, () => false) && !(await sorry.isVisible()));
    ok("after all of that, the learner's data did not change", JSON.stringify(await db(one)) === data);
    await x.close();

    // A browser with no saved copy asks in the middle of an update, and again after it.
    const y = await newContext({ serviceWorkers: "block" });
    const mid = await y.newPage();
    host.missing = /^\/assets\//;
    await mid.goto(B);
    await mid.waitForTimeout(500);
    host.missing = null;
    await mid.goto(B);
    ok("a file that was missing during an update is asked for again", await heading(mid).waitFor({ timeout: 10_000 }).then(() => true, () => false));
    await y.close();

    // The real switch of the build.
    const urgentOut = path.join(tmp, "urgent");
    execFileSync("npm", ["run", "build:static"], { cwd: path.join(import.meta.dirname, ".."), env: { ...process.env, LINGOS_URGENT: "1", LINGOS_STATIC_OUT: urgentOut }, stdio: "ignore", timeout: 100_000 });
    const build = (to) => { try { execFileSync("npm", ["run", "build:static"], { cwd: path.join(import.meta.dirname, ".."), env: { ...process.env, LINGOS_STATIC_OUT: to }, stdio: "ignore", timeout: 100_000 }); return true; } catch { return false; } };
    const theirs = path.join(tmp, "theirs");
    mkdirSync(theirs);
    writeFileSync(path.join(theirs, "notes.txt"), "mine");
    ok("a build never empties a folder that is not its own", !build(theirs) && readFileSync(path.join(theirs, "notes.txt"), "utf8") === "mine" && build(urgentOut));
    // A copy, because a failure here would delete the real one.
    const source = path.join(tmp, "source");
    cpSync(path.join(import.meta.dirname, "../static"), source, { recursive: true });
    writeFileSync(path.join(source, "content.json"), "the owner's");
    ok("and never the source of the static app", !build(source) && readFileSync(path.join(source, "content.json"), "utf8") === "the owner's");
    execFileSync("npm", ["run", "build:static"], { cwd: path.join(import.meta.dirname, ".."), env: { ...process.env, LINGOS_URGENT: "1", LINGOS_STATIC_OUT: urgentOut }, stdio: "ignore", timeout: 100_000 });
    const [plain, quick] = [OUT, urgentOut].map((d) => readFileSync(path.join(d, "sw.js"), "utf8"));
    const number = (t) => /VERSION = "(\w+)"/.exec(t)[1];
    ok("a build is urgent only when asked, and then has its own version number", plain.includes("URGENT = false;") && quick.includes("URGENT = true;") && number(plain) !== number(quick));
  }

  /* What the Dock and the phone's home screen read */
  const m = JSON.parse(readFileSync(path.join(OUT, "manifest.webmanifest"), "utf8"));
  ok("the installed app has a name, an icon, a start address and its own window", m.name === "LingOS" && m.start_url === "/" && m.display === "standalone" && m.icons.every((i) => existsSync(path.join(OUT, i.src))));
  const all = readdirSync(OUT, { recursive: true }).map(String).filter((f) => /\.(js|html)$/.test(f)).map((f) => readFileSync(path.join(OUT, f), "utf8")).join("\n");
  ok("no server code and no inline script in the files", !/requireAdmin|DATABASE_URL|ADMIN_PASSWORD/.test(all) && !/<script(?![^>]*\bsrc=)/.test(readFileSync(path.join(OUT, "index.html"), "utf8")));
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await br.close();
  await host?.stop().catch(() => {});
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) { console.error(`${failed} failed.`); console.error([...new Set(errs)].slice(0, 10).join("\n")); }
process.exit(failed ? 1 : 0);
