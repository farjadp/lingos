// Checks the finished site in a real browser, before and after the release, at the root and under a path such as /lingos.
// It builds the site itself, so apps/site/out ends as the unreleased version with no address. First, from the root:
//   npm run build:server && LINGOS_CONTACT_EMAIL=test@example.com npm run pages
// Usage: npm run e2e -w apps/site [-- --shots=folder]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const cwd = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_PORT ?? 4191);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SITE = "https://example.github.io/lingos";
/** Both versions of the site. The bought font exists only on its owner's computer, and Rubik is last, so it stays in out. */
const FONTS = [...(existsSync(path.join(cwd, "private-font/FontLicense.txt")) ? ["kalameh"] : []), "rubik"];
let font;
/** The address under test. */
let B = `${ORIGIN}/`;
const APP = "https://app.example.com/";
const read = (file) => readFileSync(path.join(cwd, "out", file), "utf8");

function build(env) {
  const all = { ...process.env, SITE_URL: "", SITE_LISTED: "", LINGOS_CONTACT_EMAIL: "", LINGOS_WEB_APP_URL: "", ASHAVID_URL: "",
    SITE_FONT: font === "rubik" ? "rubik" : "", KALAMEH_LICENCE: "", ...env };
  for (const task of ["build", "assemble"]) execFileSync("npm", ["run", task], { cwd, env: all, stdio: ["ignore", "ignore", "pipe"] });
}

let failed = 0;
const ok = (name, cond) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${font}: ${name}`);
  if (!cond) failed++;
};
const errors = [];
const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

async function open(opts = {}, init) {
  const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  if (init) await ctx.addInitScript(init);
  ctx.setDefaultTimeout(5000);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !m.text().includes("404") && errors.push(m.text()));
  return p;
}
const shot = (p, name) => shots && p.screenshot({ path: path.join(shots, `${font}-${name}.png`), fullPage: true });
const focused = (p) => p.evaluate(() => document.activeElement.id || document.activeElement.textContent);

/** No sideways scrolling, and nothing to press that is under 44px high, apart from links inside a sentence. */
async function layout(state) {
  // Text at double size, as some people read: every size on the page is doubled, and nothing may be cut off.
  for (const width of [320, 390]) {
    const p = await open({ viewport: { width, height: 844 } });
    await p.goto(B, { waitUntil: "networkidle" });
    const { over, small } = await p.evaluate(() => {
      const all = [...document.body.querySelectorAll("*")];
      const sizes = all.map((e) => parseFloat(getComputedStyle(e).fontSize));
      all.forEach((e, i) => { e.style.fontSize = `${sizes[i] * 2}px`; });
      return {
        over: document.documentElement.scrollWidth - innerWidth,
        small: [...document.querySelectorAll(".btn")].filter((e) => e.getBoundingClientRect().height < 44 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      };
    });
    ok(`${state}, ${width}px, double text: no sideways scrolling (${over}px over), and buttons hold their text ${small}`, over <= 0 && !small.length);
    // The skip link is out of sight until it has the focus, however tall its text makes it.
    const skip = () => p.locator(".skip").evaluate((e) => [e.getBoundingClientRect().top, e.getBoundingClientRect().bottom]);
    const [, hiddenTo] = await skip();
    await p.locator(".skip").focus();
    ok(`${state}, ${width}px, double text: the skip link shows only with the focus`, hiddenTo <= 0 && (await skip())[0] >= 0);
    await p.locator(".skip").blur();
    await shot(p, `${state}-${width}-double`);
    await p.context().close();
  }
  for (const width of [320, 390, 820, 1440]) {
    const p = await open({ viewport: { width, height: 844 } });
    await p.goto(B, { waitUntil: "networkidle" });
    ok(`${state}, ${width}px: no sideways scrolling`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const small = await p.evaluate(() => [...document.querySelectorAll("a:not(p a, .skip), button, textarea")]
      .filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 44).map((e) => e.textContent));
    ok(`${state}, ${width}px: targets are at least 44px high ${small}`, !small.length);
    const [ask, h1] = await p.evaluate(() => [".ask", "h1"].map((s) => getComputedStyle(document.querySelector(s)).direction));
    ok(`${state}, ${width}px: English runs left to right, Persian right to left`, ask === "ltr" && h1 === "rtl");
    await shot(p, `${state}-${width}`);
    await p.context().close();
  }
}

/** Every file loads, and each footer link and the 404 page lead somewhere real. */
async function links(state) {
  const p = await open({ viewport: { width: 390, height: 844 } });
  const lost = [];
  p.on("response", (r) => r.status() >= 400 && lost.push(r.url()));
  for (const [link, title] of [["حریم خصوصی", "حریم خصوصی"], ["پشتیبانی و تماس", "پشتیبانی"], ["Privacy", "Privacy policy"], ["Support", "Support"]]) {
    await p.goto(B, { waitUntil: "networkidle" });
    await p.locator("footer").getByRole("link", { name: link, exact: true }).click();
    await p.waitForLoadState("networkidle");
    ok(`${state}: the footer opens ${title}`, (await p.locator("h1").innerText()) === title && p.url().startsWith(B));
  }
  ok(`${state}: every file is found ${lost}`, !lost.length);
  const missing = await p.goto(`${B}nothing-here`);
  ok(`${state}: an unknown address says so`, missing.status() === 404 && (await p.locator("h1").innerText()) === "این صفحه پیدا نشد.");
  ok(`${state}: the 404 page has its logo`, await p.locator("img").evaluate((e) => e.naturalWidth > 0));
  await shot(p, `${state}-404`);
  await p.click("text=صفحهٔ اول");
  await p.waitForSelector(".ask");
  ok(`${state}: and leads home`, p.url() === B);
  await p.context().close();
}

/** The two sentences of the headline take one line each at every width. */
async function headline() {
  const p = await open();
  await p.goto(B, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  const wrong = [];
  for (let width = 320; width <= 2600; width += 2) {
    await p.setViewportSize({ width, height: 844 });
    const lines = await p.evaluate(() => [...document.querySelectorAll("h1 span")].map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))));
    if (lines.join() !== "1,1") wrong.push(width);
  }
  ok(`the headline has two lines at every width from 320 to 2600px ${wrong.length ? `(not from ${wrong[0]} to ${wrong.at(-1)})` : ""}`, !wrong.length);
  await p.context().close();
}

/** The page is in the font it was built for, and the headline keeps its place while that font arrives. */
async function type() {
  const media = readdirSync(path.join(cwd, "out/_next/static/media"));
  // Privacy and support bring the fonts of the web app, so other names are fine.
  ok("the site is built with its own font, and without the other", read("index.html").includes(`data-font="${font}"`)
    && media.some((f) => f.toLowerCase().startsWith(font)) && !media.some((f) => f.toLowerCase().startsWith(font === "rubik" ? "kalameh" : "rubik"))
    && media.includes("FontLicense.txt") === (font === "kalameh"));
  for (const width of [320, 390, 820, 1440]) {
    const p = await open({ viewport: { width, height: 844 } });
    let release;
    const wait = new Promise((resolve) => { release = resolve; });
    await p.route("**/*.woff2", async (route) => { await wait; await route.continue(); });
    await p.goto(B, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(400);
    const place = () => p.evaluate(() => { const { top, height } = document.querySelector("h1").getBoundingClientRect(); return `${Math.round(top)}+${Math.round(height)}`; });
    const early = await place();
    release();
    await p.waitForLoadState("networkidle");
    await p.evaluate(() => document.fonts.ready);
    const loaded = await p.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight}`).filter((f) => !f.startsWith("Meanwhile")));
    ok(`${width}px: the font is used ${loaded}`, loaded.length > 0 && loaded.every((f) => f.replace(/"/g, "").toLowerCase().startsWith(font)));
    const late = await place();
    ok(`${width}px: the headline does not move when the font arrives (${early}, ${late})`, early === late);
    await p.context().close();
  }
}

async function doubleClick() {
  // At this width a short answer puts the next link where submit was, and a long one puts the sample button there.
  const LONG = "We found two issues in testing last week and the team needs more time. ".repeat(3);
  for (const [kind, text] of [["short", "One more week, please."], ["long", LONG]]) {
    const p = await open({ viewport: { width: 768, height: 844 }, reducedMotion: "reduce" });
    await p.goto(`${B}#try`);
    await p.fill("#answer", text);
    await p.dblclick("text=ثبت پاسخ", { delay: 40 });
    await p.waitForSelector(".result-title");
    await p.waitForTimeout(100);
    ok(`a double click on submit presses nothing after a ${kind} answer`, !(await p.locator("body").innerText()).includes("October 14") && p.url().endsWith("#try"));
    await p.waitForTimeout(600);
    await p.click("text=نمونه را نشان بده");
    ok("a later click opens the sample", (await p.locator("body").innerText()).includes("October 14"));
    await p.context().close();
  }
}

async function exercise() {
  const p = await open();
  await p.goto(B, { waitUntil: "networkidle" });
  const requests = [];
  p.on("request", (r) => requests.push(r.url()));
  const secret = "We need one more week, sorry.";

  await p.keyboard.press("Tab");
  ok("the first Tab reaches the skip link", (await focused(p)) === "رفتن به متن");
  await p.locator("header .btn").focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.activeElement.id === "answer");
  ok("the main button moves to the exercise and focuses the field", await p.evaluate(() => {
    const top = document.querySelector("#try").getBoundingClientRect().top;
    return location.hash === "#try" && document.querySelector("#answer").getBoundingClientRect().top > top;
  }));

  await p.locator("text=ثبت پاسخ").focus();
  await p.keyboard.press("Enter");
  ok("an empty answer shows an error and returns to the field", (await p.locator("[role=alert]:has-text('اول یک جمله بنویس')").isVisible())
    && (await p.locator("#answer").getAttribute("aria-invalid")) === "true" && (await focused(p)) === "answer");
  await shot(p, "exercise-empty");

  await p.locator("text=راهنما می‌خواهم").focus();
  await p.keyboard.press("Enter");
  ok("the hint opens on request", await p.locator("#hint .hint").isVisible());
  ok("the sample is not on the page before the answer", !(await p.locator("body").innerText()).includes("October 14"));

  await p.locator("#answer").focus();
  await p.keyboard.type(secret);
  ok("typing clears the error", !(await p.locator("#answer-error").count()));
  await shot(p, "exercise-typed");
  for (let i = 0; i < 4 && (await focused(p)) !== "ثبت پاسخ"; i++) await p.keyboard.press("Tab");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".result-title");
  ok("the answer is locked and focus moves to the result", (await focused(p)).startsWith("جواب اولت ثبت شد") && !(await p.locator("textarea").count())
    && (await p.locator(".answer").innerText()) === secret);
  ok("the sample stays closed until asked for", !(await p.locator("body").innerText()).includes("October 14"));
  await p.keyboard.press("Tab");
  await p.keyboard.press("Enter");
  ok("the sample opens", (await p.locator("body").innerText()).includes("October 14"));
  await shot(p, "exercise-answered");

  const kept = await p.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href, history.state, await indexedDB.databases(), await caches.keys()]));
  ok("the answer is not stored or put in the address", !kept.includes("one more week") && kept.startsWith('[{},{},""'));
  // Clicks in the first half second after submitting are taken as part of a double click.
  await p.waitForTimeout(600);
  await p.click("text=از اول");
  await p.waitForFunction(() => document.activeElement.id === "answer");
  ok("starting again clears everything", (await p.inputValue("#answer")) === "" && !(await p.locator("#hint .hint").count()));
  ok(`the exercise makes no request ${requests}`, !requests.length);
  ok("the browser blocks connections from the page", await p.evaluate(() => fetch("robots.txt").then(() => false, () => true)));
  errors.splice(0, errors.length, ...errors.filter((e) => !/robots\.txt|Content Security Policy|Fetch API/.test(e)));
  await p.context().close();
}

async function microphone() {
  let p = await open({}, () => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
  await p.goto(B);
  await p.fill("#answer", "a");
  ok("with no speech in the browser there is no microphone and no sentence about it", !(await p.locator(".btn.icon").count()) && !(await p.locator("#answer-note").innerText()).includes("میکروفن"));
  await p.context().close();

  p = await open({}, () => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { window.rec = this; }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    };
  });
  await p.goto(B);
  await p.fill("#answer", "Well,");
  await p.click(".btn.icon");
  const button = p.getByRole("button", { name: "پایان ضبط" });
  ok("recording is bright red with a black icon", (await button.evaluate((e) => getComputedStyle(e).backgroundColor + getComputedStyle(e).color)) === "rgb(252, 42, 0)rgb(8, 8, 8)");
  await p.evaluate(() => window.rec.onresult({ results: [[{ transcript: "we need a week" }]] }));
  await p.waitForFunction(() => document.querySelector("#answer").value !== "Well,");
  ok("speech is added to the text and nothing is submitted", (await p.inputValue("#answer")) === "Well, we need a week" && !(await p.locator(".result-title").count()));
  await shot(p, "exercise-recording");
  await button.click();
  await p.click(".btn.icon");
  await p.evaluate(() => { window.rec.onerror({ error: "not-allowed" }); window.rec.onend(); });
  await p.waitForSelector(".error");
  ok("a refused microphone is explained and the text stays", (await p.locator("[role=alert]:has-text('میکروفن باز نشد')").isVisible()) && (await p.inputValue("#answer")) === "Well, we need a week");
  await p.context().close();
}

async function preferences() {
  let p = await open({ reducedMotion: "reduce" });
  await p.goto(B);
  ok("with less motion nothing scrolls smoothly or moves", await p.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior === "auto" && !document.getAnimations().length));
  await p.context().close();

  p = await open({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  await p.goto(B);
  ok("without scripts there is a question and a closed sample, and no field", (await p.locator(".ask").isVisible()) && !(await p.locator("textarea").isVisible())
    && (await p.locator("details.hint summary").isVisible()) && !(await p.locator("details.hint p").isVisible()));
  await shot(p, "no-scripts");
  await p.context().close();
}

let server;
async function check() {
  const released = { SITE_URL: SITE, LINGOS_CONTACT_EMAIL: "test@example.com", LINGOS_WEB_APP_URL: APP, ASHAVID_URL: "https://ashavid.example.com/" };
  if (font === "kalameh") {
    let message = "";
    try { build(released); } catch (e) { message = String(e.stderr); }
    ok("a public build with the bought font and no licence code stops and says why", message.includes("for the public (SITE_URL, LINGOS_WEB_APP_URL) and contains Kalameh"));
    released.KALAMEH_LICENCE = "000000"; // Not a real code.
  }
  build({ ...released, SITE_LISTED: "true" });
  server = await serve(PORT, "/lingos");
  B = `${ORIGIN}/lingos/`;
  await layout("after");
  // Only the markup a visitor gets, without the framework's own data.
  const page = (file) => read(file).replace(/<script\b[\s\S]*?<\/script>/g, "");
  const after = page("index.html");
  if (font === "kalameh")
    ok("after: the licence code is before the font and in the text file beside it", /\(000000\)\s*\*\/@font-face/.test(after) && read("_next/static/media/FontLicense.txt").split("(000000)").length === 3);
  ok("after: the web app opens from the header, the first section and the last", after.split(`href="${APP}"`).length === 4);
  ok("after: nothing says it is unreleased", !/هنوز منتشر نشده|هنوز نشانی عمومی/.test(after));
  ok("after: the page may be listed and has its own address", !after.includes("noindex") && after.includes(`<link rel="canonical" href="${SITE}/"/>`) && after.includes(`${SITE}/og.png`));
  ok("after: the sitemap has five pages under the path", read("sitemap.xml").split(`<loc>${SITE}/`).length === 6);
  ok("after: AshaVid is a link when it has an address", after.includes('href="https://ashavid.example.com/"'));
  const privacy = page("privacy/index.html");
  ok("after: privacy knows its address and its English twin", privacy.includes(`canonical" href="${SITE}/privacy/"`) && privacy.includes(`${SITE}/privacy/en/`) && !privacy.includes("noindex"));
  await links("after");

  const FILES = ["index.html", "404.html", "privacy/index.html", "privacy/en/index.html", "support/index.html", "support/en/index.html"];
  /** One tag on each page: none lets a search engine in, and two is a mistake. */
  const hidden = () => FILES.every((f) => page(f).split(/<meta name="robots" content="noindex/).length === 2);
  ok("after: only the 404 page is hidden", FILES.filter((f) => page(f).includes("noindex")).join() === "404.html");
  build(released);
  ok("a published address stays hidden from search until it is listed", hidden() && !read("sitemap.xml").includes("<loc>"));

  build({});
  server.close();
  server = await serve(PORT);
  B = `${ORIGIN}/`;
  await layout("before");
  const before = page("index.html");
  ok("before: no link to the app", !before.includes(APP) && before.includes("هنوز منتشر نشده."));
  ok("before: every page asks search engines to stay away, once", hidden());
  ok("before: the first section says it is not released", /class="wrap hero"[\s\S]*?هنوز منتشر نشده[\s\S]*?<\/section>/.test(before.split('id="try"')[0] + "</section>"));
  ok("before: AshaVid has no link", before.includes("AshaVid") && !/<a [^>]*><span[^>]*>AshaVid/.test(before));
  ok("before: the sitemap is empty", !read("sitemap.xml").includes("<loc>"));
  ok("no promise of sync, accounts or other apps", !/همگام|حساب کاربری|یک حساب|اپل واچ|افزونه|Apple Watch|extension|\bsync\b/i.test(before.replace(/<[^>]*>/g, " ")));
  await headline();
  await type();
  await exercise();
  await doubleClick();
  await microphone();
  await preferences();
  await links("before");
  ok(`no errors in the browser ${errors.join(" | ")}`, !errors.length);
  server.close();
}

try {
  for (font of FONTS) await check();
} finally {
  await br.close();
  server?.close();
}
console.log(failed ? `${failed} failed` : "All passed");
process.exit(failed ? 1 : 0);
