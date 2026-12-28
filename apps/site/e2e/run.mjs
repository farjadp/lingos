// Checks the finished site in a real browser, before and after the release. It builds the site itself, twice, so
// apps/site/out ends as the unreleased version with no domain. First, from the root:
//   npm run build && LINGOS_CONTACT_EMAIL=test@example.com npm run pages
// Usage: npm run e2e -w apps/site [-- --shots=folder]
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const cwd = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_PORT ?? 4191);
const B = `http://127.0.0.1:${PORT}`;
const APP = "https://app.example.com/";
const read = (file) => readFileSync(path.join(cwd, "out", file), "utf8");

function build(env) {
  const all = { ...process.env, SITE_URL: "", LINGOS_CONTACT_EMAIL: "", LINGOS_WEB_APP_URL: "", ...env };
  for (const task of ["build", "assemble"]) execFileSync("npm", ["run", task], { cwd, env: all, stdio: ["ignore", "ignore", "inherit"] });
}

let failed = 0;
const ok = (name, cond) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`);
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
const shot = (p, name) => shots && p.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
const focused = (p) => p.evaluate(() => document.activeElement.id || document.activeElement.textContent);

/** No sideways scrolling, and nothing to press that is under 44px high, apart from links inside a sentence. */
async function layout(state) {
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
  await p.click("text=از اول");
  await p.waitForFunction(() => document.activeElement.id === "answer");
  ok("starting again clears everything", (await p.inputValue("#answer")) === "" && !(await p.locator("#hint .hint").count()));
  ok(`the exercise makes no request ${requests}`, !requests.length);
  ok("the browser blocks connections from the page", await p.evaluate(() => fetch("/robots.txt").then(() => false, () => true)));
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
try {
  build({ SITE_URL: "https://example.com", LINGOS_CONTACT_EMAIL: "test@example.com", LINGOS_WEB_APP_URL: APP });
  server = await serve(PORT);
  await layout("after");
  // Only the markup a visitor gets, without the framework's own data.
  const page = (file) => read(file).replace(/<script\b[\s\S]*?<\/script>/g, "");
  const after = page("index.html");
  ok("after: the web app opens from the header, the first section and the last", after.split(`href="${APP}"`).length === 4);
  ok("after: nothing says it is unreleased", !/هنوز منتشر نشده|هنوز در دسترس/.test(after));
  ok("after: the page may be listed and has its own address", !after.includes("noindex") && after.includes('<link rel="canonical" href="https://example.com/"/>') && after.includes("https://example.com/og.png"));
  ok("after: the sitemap has five pages", read("sitemap.xml").split("<loc>").length === 6);
  const privacy = page("privacy/index.html");
  ok("after: privacy knows its address and its English twin", privacy.includes('canonical" href="https://example.com/privacy/"') && privacy.includes("https://example.com/privacy/en/") && !privacy.includes("noindex"));

  build({});
  await layout("before");
  const before = page("index.html");
  ok("before: no link to the app", !before.includes(APP) && before.includes("هنوز منتشر نشده."));
  ok("before: every page asks search engines to stay away", ["index.html", "404.html", "privacy/index.html", "privacy/en/index.html", "support/index.html", "support/en/index.html"].every((f) => page(f).includes("noindex")));
  ok("before: the sitemap is empty", !read("sitemap.xml").includes("<loc>"));
  ok("no price and no unbuilt product", !/رایگان|\bfree\b|اپل واچ|افزونه|Apple Watch|extension/i.test(before.replace(/<[^>]*>/g, " ")));
  await exercise();
  await microphone();
  await preferences();

  const p = await open({ viewport: { width: 390, height: 844 } });
  for (const [link, title] of [["حریم خصوصی", "حریم خصوصی"], ["پشتیبانی و تماس", "پشتیبانی"], ["Privacy", "Privacy policy"], ["Support", "Support"]]) {
    await p.goto(B);
    await p.locator("footer").getByRole("link", { name: link, exact: true }).click();
    ok(`the footer opens ${title}`, (await p.locator("h1").innerText()) === title);
  }
  const missing = await p.goto(`${B}/nothing-here`);
  ok("an unknown address says so", missing.status() === 404 && (await p.locator("h1").innerText()) === "این صفحه پیدا نشد.");
  await shot(p, "404");
  await p.click("text=صفحهٔ اول");
  await p.waitForSelector(".ask");
  ok("and leads home", new URL(p.url()).pathname === "/");
  ok(`no errors in the browser ${errors.join(" | ")}`, !errors.length);
} finally {
  await br.close();
  server?.close();
}
console.log(failed ? `${failed} failed` : "All passed");
process.exit(failed ? 1 : 0);
