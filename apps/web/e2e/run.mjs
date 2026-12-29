// End-to-end check in a real browser, on a real server with a fake AI service.
// Run `npm run build:server` first. Usage: npm run e2e [-- --shots=folder]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { CLAUDE_KEY, KEY, PASSWORD, startServer } from "./server.mjs";
import { watch } from "./watch.mjs";

const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const { base: B, ai, tmp, stop, log } = await startServer(Number(process.env.E2E_PORT ?? 4180));

let failed = 0;
const seen = watch(() => { console.log(log().slice(-1500)); stop(); });
const ok = (name, cond) => {
  seen(name);
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) failed++;
};
const errs = [];
let br;
try {
  br = await chromium.launch({ args: ["--mute-audio", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const open = async (opts = {}) => {
    const ctx = await br.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true, ...opts });
    // The tests make no sound. The browser flag does not cover the computer's own reading voice.
    await ctx.addInitScript(() => { SpeechSynthesis.prototype.speak = () => {}; delete window.showSaveFilePicker; });
    ctx.setDefaultTimeout(8000);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(`${p.url()} ${e.message}`));
    p.on("dialog", (d) => d.accept());
    return p;
  };
  const shot = (p, name) => shots && p.waitForTimeout(700).then(() => p.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true }));
  /** The learner screens ask in the page. */
  const yes = (p, name = "حذف کن") => p.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  // ---------- Admin ----------
  const a = await open();
  for (const u of ["/admin", "/admin/content/word", "/admin/ai", "/admin/transfer", "/admin/history", "/admin/content/word/new"]) {
    await a.goto(B + u);
    if (!a.url().endsWith("/admin/login")) ok(`${u} is protected`, false);
  }
  ok("admin pages need a login", a.url().endsWith("/admin/login"));
  ok("export needs a login", (await fetch(`${B}/admin/export`, { redirect: "manual" })).status === 307);
  await a.fill("#password", "wrong password");
  await a.click("button:has-text('ورود')");
  await a.waitForSelector("text=رمز درست نیست");
  await a.fill("#password", PASSWORD);
  await a.click("button:has-text('ورود')");
  await a.waitForSelector("h1:has-text('نمای کلی')");
  ok("login works", true);
  await shot(a, "admin-home");
  const jar = (await a.context().cookies()).find((c) => c.name === "lingos_admin");
  ok("session cookie is httpOnly and strict", jar.httpOnly && jar.sameSite === "Strict");

  await a.goto(`${B}/admin/content/word/new`);
  await a.click("text=ذخیرهٔ پیش‌نویس");
  await a.waitForSelector("text=ذخیره نشد");
  ok("empty form shows errors on fields", (await a.locator("[aria-invalid=true]").count()) >= 5);
  await a.getByLabel("کلمه", { exact: true }).fill("deadline");
  await a.getByLabel("معنی فارسی").fill("مهلت\n\nموعد");
  await a.getByLabel("تعریف انگلیسی").fill("The time by which something must be finished.");
  await a.getByLabel("مثال", { exact: true }).fill("The deadline is Friday.");
  await a.getByLabel("ترجمهٔ مثال").fill("مهلت جمعه است.");
  await a.click("text=اضافه کردن کلمه >> nth=0");
  await a.locator(".item").getByLabel("کلمه", { exact: true }).fill("due date");
  await a.locator(".item").getByLabel("معنی", { exact: true }).fill("سررسید");
  await a.locator(".item").getByLabel("فرقش چیست؟").fill("برای پرداخت هم می‌آید.");
  ok("fixed fields turn clean while typing", (await a.locator("[aria-invalid=true]").count()) === 0);
  await shot(a, "admin-word");
  await a.click("text=ذخیرهٔ پیش‌نویس");
  await a.waitForURL(/content\/word\/word-/);
  const api = async () => (await fetch(`${B}/api/content`)).json();
  ok("a draft is not public", !(await api()).word.some((w) => w.headword === "deadline"));
  await a.click("button:has-text('انتشار')");
  await a.waitForSelector("text=برداشتن از انتشار");
  const pub = (await api()).word.find((w) => w.headword === "deadline");
  ok("published word is public and tidy", pub?.fa.join() === "مهلت,موعد" && pub.synonyms.length === 1);

  // Two windows on the same item: the second save must not win silently.
  const url = a.url();
  const a2 = await a.context().newPage();
  await a2.goto(url);
  await a2.getByLabel("تعریف انگلیسی").fill("Second window.");
  await a.getByLabel("تعریف انگلیسی").fill("First window.");
  await a.click("text=ذخیره و انتشار");
  await a.waitForSelector("text=نسخهٔ", { state: "detached" }).catch(() => {});
  await a.waitForFunction(() => document.querySelector("[role=status]")?.textContent === "");
  await a2.click("text=ذخیره و انتشار");
  await a2.waitForSelector("text=در پنجرهٔ دیگری تغییر کرده");
  ok("old copy cannot overwrite", (await api()).word.find((w) => w.headword === "deadline").definition === "First window.");
  await a2.close({ runBeforeUnload: false });

  await a.goto(`${B}/admin/content/deck/deck-client-meeting`);
  await a.click("summary");
  await a.getByLabel("متن CSV").fill('front,back,example\nدیر می‌رسم,"I\'m running late.",\nفقط رو,,\n');
  await a.waitForSelector("text=ردیف ۳");
  await a.click("text=گذاشتن ۱ کارت در فرم");
  await shot(a, "admin-deck");
  await a.click("text=ذخیره و انتشار");
  await a.waitForFunction(() => document.querySelectorAll(".item").length === 4);
  await a.reload();
  ok("CSV card saved", (await api()).deck[0].cards.length === 4);

  // Sixty words from one table: drafts first, then published together.
  await a.goto(`${B}/admin/content/word`);
  await a.click("summary");
  const table = ["headword,pos,fa,definition,example,exampleFa,topic", "kettle,noun,کتری,x,x,x,", ...Array.from({ length: 60 }, (_, i) => `listed${i},noun,واژه,d,An example.,یک مثال.,آزمایش`)].join("\n");
  await a.getByLabel("متن واژه‌ها").fill(table);
  await a.click("text=وارد کردن ۶۰ واژه");
  await a.waitForURL(/status=draft/);
  await a.waitForSelector("text=۶۰ مورد");
  ok("a word list comes in as drafts, 50 on a page", (await a.locator(".pick").count()) === 50 && !(await api()).word.some((w) => w.headword.startsWith("listed")));
  await shot(a, "admin-words");
  await a.getByLabel("انتخاب همهٔ این صفحه").check();
  await a.locator(".savebar").getByText("انتشار", { exact: true }).click();
  await a.waitForSelector("text=۵۰ مورد تغییر کرد");
  ok("fifty published at once", (await api()).word.filter((w) => w.headword.startsWith("listed")).length === 50);
  await a.goto(`${B}/admin/content/word?q=listed&page=2`);
  await a.locator(".pick a").first().click();
  await a.waitForSelector(".savebar");
  ok("the way back keeps search and page", (await a.getAttribute("main a >> nth=0", "href")).includes("q=listed&page=2"));
  // Back to the small dictionary for the rest of the check.
  await a.goto(`${B}/admin/content/word?q=listed`);
  await a.getByLabel("انتخاب همهٔ این صفحه").check();
  await a.locator(".savebar").getByText("برداشتن از انتشار").click();
  await a.waitForSelector("text=مورد تغییر کرد");
  await a.goto(`${B}/admin/content/word?q=listed&status=published`);
  if (await a.locator(".pick").count()) {
    await a.getByLabel("انتخاب همهٔ این صفحه").check();
    await a.locator(".savebar").getByText("برداشتن از انتشار").click();
    await a.waitForSelector("text=مورد تغییر کرد");
  }

  await a.goto(`${B}/admin/content/partner/p-ruby`);
  await a.click("button:has-text('حذف')");
  await a.waitForURL(/content\/partner$/);
  ok("deleted partner is gone", (await api()).partner.length === 11);
  await a.goto(`${B}/admin/history`);
  await a.locator("li", { hasText: "حذف شد" }).first().getByText("برگرداندن").click();
  await a.waitForFunction(() => document.body.innerText.includes("برگردانده شد"));
  ok("restored from history", (await api()).partner.length === 12);
  await shot(a, "admin-history");

  await a.goto(`${B}/admin/transfer`);
  const [dl] = await Promise.all([a.waitForEvent("download"), a.click("text=گرفتن فایل")]);
  const file = path.join(tmp, "content.json");
  await dl.saveAs(file);
  const dump = JSON.parse(readFileSync(file, "utf8"));
  ok("export holds no keys", !/fake|scrypt|e2e-access/.test(JSON.stringify(dump)));
  dump.items.find((i) => i.id === "w-kettle").data.definition = "Used for boiling water.";
  writeFileSync(file, JSON.stringify(dump));
  await a.setInputFiles("input[type=file]", file);
  await a.waitForSelector("text=۱ تغییرکرده");
  await a.click("text=وارد کردن ۱ مورد");
  await a.waitForSelector("text=وارد شد.");
  ok("import applied after preview", (await api()).word.find((w) => w.id === "w-kettle").definition === "Used for boiling water.");

  // ---------- AI settings ----------
  const call = (task, body, headers = {}) =>
    fetch(`${B}/api/ai/${task}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const auth = { authorization: `Bearer ${KEY}` };
  ok("AI needs a key", (await call("translate", { text: "x" })).status === 401);
  ok("AI is off at first", (await call("translate", { text: "x" }, auth)).status === 503);
  await a.goto(`${B}/admin/ai`);
  const claude = a.locator("form", { has: a.locator("#anthropic-key") });
  await a.selectOption("#chat-p", "anthropic");
  ok("no model name before a key", await a.isDisabled("#chat-m"));
  await a.fill("#anthropic-key", "sk-ant-this-is-a-wrong-key");
  await claude.getByLabel("ذخیرهٔ کلید").click();
  await claude.getByText("کلید پذیرفته نشد").waitFor();
  ok("a rejected key is not saved", await claude.getByText("کلید ندارد").isVisible());
  await a.fill("#anthropic-key", CLAUDE_KEY);
  await claude.getByLabel("ذخیرهٔ کلید").click();
  await claude.getByText("کلید ذخیره شد").waitFor();
  ok("a good key is saved and the field is emptied", (await a.inputValue("#anthropic-key")) === "");
  await a.selectOption("#analysis-p", "anthropic");
  ok("a strong model is chosen for each use",
    (await a.inputValue("#chat-m")) === "claude-sonnet-5-6" && (await a.inputValue("#analysis-m")) === "claude-opus-5-6" &&
    (await a.inputValue("select#vision-m")) === "gpt-6.3-astra");
  ok("models for other jobs are hidden", !(await a.innerText("#vision-m")).includes("tts"));
  await a.reload();
  ok("only the end of a saved key comes back", (await claude.getByText("wxyz").isVisible()) && !(await a.content()).includes(CLAUDE_KEY));
  await shot(a, "admin-keys");
  await claude.getByText("پاک کردن کلید").click();
  await claude.getByText("کلید پاک شد").waitFor();
  ok("a key can be removed", await claude.getByText("کلید ندارد").isVisible());
  await a.click("text=گرفتن فهرست مدل‌ها");
  await a.waitForSelector("text=۵ مدل پیدا شد");
  for (const k of ["chat", "analysis", "vision"]) await a.selectOption(`select#${k}-m`, "test-model");
  await a.locator("text=آزمایش اتصال").first().click();
  await a.waitForSelector("text=وصل شد");
  await a.check("input[type=checkbox]");
  await a.click(".savebar button");
  await a.waitForSelector("text=ذخیره شد");
  await shot(a, "admin-ai");
  ok("admin page never shows a key", !(await a.content()).includes("fake") && !(await a.content()).includes(KEY));
  ok("AI works with the key", (await call("translate", { text: "x" }, auth)).status === 200);
  ok("AI refuses bad input", (await call("translate", { text: "" }, auth)).status === 400);
  ok("unknown AI task is 404", (await call("nope", {}, auth)).status === 404);
  await a.click("text=خروج");
  await a.waitForURL(/login/);
  await a.goto(`${B}/admin`);
  ok("logout ends the session", a.url().endsWith("/admin/login"));

  // ---------- Learner ----------
  const p = await open();
  await p.goto(`${B}/`);
  await p.waitForSelector(".steps");
  ok("today has three steps and one main button", (await p.locator(".steps li").count()) === 3 && (await p.locator("main .btn:not(.quiet):not(.ghost)").count()) === 1);
  ok("cards from the server are due", (await p.innerText(".steps li >> nth=0")).includes("۴"));
  ok("today names the first exercise", (await p.textContent(".step-q")).includes("September"));
  ok("the first screen is a plan for seven days", (await p.innerText("h1")) === "برنامهٔ اولیهٔ تو" && (await p.locator(".week li").count()) === 7);
  await shot(p, "web-today");
  const second = () => p.innerText(".week li >> nth=1");
  const wasSecond = await second();
  await p.locator("details").getByRole("button", { name: "۵", exact: true }).click();
  await p.waitForFunction((t) => document.querySelectorAll(".week li")[1].innerText !== t, wasSecond);
  ok("the learner can change the plan here", (await second()).includes("۵ واژه"));
  await p.locator("details").getByRole("button", { name: "۱۰", exact: true }).click();
  await p.waitForFunction((t) => document.querySelectorAll(".week li")[1].innerText === t, wasSecond);
  await p.goto(`${B}/practice`);
  await p.click("text=شروع");
  await p.waitForSelector("#answer");
  ok("no sample and no AI before the answer", !/October 14|یک نکته بگو/.test(await p.content()));
  await p.fill("#answer", "September is hard because test need more time.");
  await p.click("text=ثبت پاسخ");
  await p.waitForSelector("#rewrite");
  const before = ai.seen.length;
  await p.click("text=یک نکته بگو");
  await p.waitForSelector("text=کلید دسترسی");
  ok("no access key: clear message, nothing sent", ai.seen.length === before);
  const s = await p.context().newPage();
  await s.goto(`${B}/settings`);
  await s.getByLabel("کلید دسترسی").fill(KEY);
  await s.locator("form >> text=ذخیره").click();
  await s.waitForSelector("text=کلید در این مرورگر ذخیره است");
  await s.close();
  await p.click("text=یک نکته بگو");
  await p.waitForSelector("text=تاریخ تازه را اضافه کن");
  ok("AI feedback shows one point", true);
  await p.click("text=نمونه را نشان بده");
  await p.waitForSelector("text=October 14");
  await p.fill("#rewrite", "September is tight. Could we aim for October 14 instead?");
  await p.click("summary:has-text('برای بعد نگه دار')");
  await p.fill("#phrase", "Could we aim for October 14 instead?");
  await p.fill("#errTitle", "فعل سوم شخص");
  await shot(p, "web-practice");
  await p.click("text=پایان تمرین");
  await p.waitForSelector("text=ثبت شد");
  ok("the next exercise is one tap away", /run\?id=/.test(await p.getAttribute("a:has-text('تمرین بعدی')", "href")));
  await p.click("a:has-text('تمرین بعدی')");
  await p.waitForSelector("#answer");
  ok("the next exercise starts empty", (await p.inputValue("#answer")) === "" && !(await p.innerText("main")).includes("September"));
  await p.goto(`${B}/practice`);
  ok("today's answer is not tested today", !(await p.innerText("section.card")).includes("آزمون"));
  await p.locator(".fold-head", { hasText: "آزمون از فردا" }).click();
  await p.click("text=شروع آزمون");
  await p.waitForSelector("#answer");
  await p.fill("#answer", "We could, but only if we cut reporting.");
  await p.click("text=ثبت پاسخ");
  await p.waitForSelector("input[name=score]");
  await p.click("text=یک نکته بگو");
  await p.waitForSelector("text=پیشنهاد مدل");
  ok("AI does not score for the learner", (await p.locator("input[name=score]:checked").count()) === 0 && (await p.isDisabled("text=پایان تمرین")));
  await p.locator("input[name=score]").nth(2).check();
  await p.click("text=پایان تمرین");
  await p.waitForSelector("text=ثبت شد");
  await p.goto(`${B}/insights`);
  await p.waitForSelector(".stat");
  ok("transfer result 1 of 1, with a chart of days", (await p.textContent(".stat b")) === "۱ از ۱" && (await p.locator(".plot").count()) > 0);
  await p.locator(".fold-head").last().click();
  ok("first answer is kept", (await p.content()).includes("test need more time"));

  await p.goto(`${B}/review`);
  const count = (t) => p.evaluate((t) => new Promise((r) => {
    const q = indexedDB.open("lingos");
    q.onsuccess = () => { const c = q.result.transaction(t).objectStore(t).count(); c.onsuccess = () => { q.result.close(); r(c.result); }; };
  }), t);
  await p.dblclick("text=پاسخ را نشان بده");
  await p.waitForSelector(".grade");
  await p.evaluate(() => { const b = document.querySelectorAll(".grade")[2]; b.click(); b.click(); });
  await p.waitForSelector("text=پاسخ را نشان بده");
  ok("double click makes one review", (await count("reviews")) === 1);

  // A question changed in the admin updates here, and the saved answer keeps the old wording.
  await p.goto(`${B}/practice`);
  await p.locator(".fold-head", { hasText: "smaller budget" }).click();
  await p.locator(".fold", { hasText: "smaller budget" }).getByText("حذف", { exact: true }).click();
  await yes(p);
  await p.waitForFunction(() => document.querySelectorAll(".fold").length === 2);
  const b = await open();
  await b.goto(`${B}/admin/login`);
  await b.fill("#password", PASSWORD);
  await b.click("button:has-text('ورود')");
  await b.waitForSelector("h1:has-text('نمای کلی')");
  await b.goto(`${B}/admin/content/situation/sit-launch-date`);
  await b.getByLabel("سؤال", { exact: true }).first().fill("Is a September release realistic?");
  await b.click("text=ذخیره و انتشار");
  await b.waitForFunction(() => document.querySelector(".savebar [role=status]")?.textContent === "");
  await p.reload();
  await p.waitForSelector("text=Is a September release realistic?");
  ok("deleted situation does not come back", (await p.locator(".fold").count()) === 2);
  ok("review was not reset by the sync", (await count("reviews")) === 1);
  await p.goto(`${B}/insights`);
  await p.waitForSelector("text=Is a September launch still viable?");
  ok("history keeps the old wording", true);

  // Speaking in place of typing: recorded and turned into text by the server, or live in the browser.
  const v = await p.context().newPage();
  v.on("pageerror", (e) => errs.push(`${v.url()} ${e.message}`));
  await v.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
  await v.goto(`${B}/translate`);
  await v.fill("#text", "Hello.");
  await v.getByRole("button", { name: "با صدا بگو، انگلیسی" }).first().click();
  await v.waitForTimeout(700);
  await shot(v, "web-voice");
  ok("nothing is sent while recording", ai.voice.length === 0);
  await v.getByRole("button", { name: "پایان ضبط" }).click();
  await v.waitForFunction(() => document.querySelector("#text").value.includes("one week"));
  ok("a recording becomes text after what was there", (await v.inputValue("#text")) === "Hello. We need more one week." && ai.voice[0].model && ai.voice[0].lang === "en" && ai.voice[0].size > 500);
  const w = await p.context().newPage();
  w.on("pageerror", (e) => errs.push(`${w.url()} ${e.message}`));
  await w.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { setTimeout(() => this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: `زبان ${this.lang}` }], { isFinal: true })] }), 50); }
      stop() { setTimeout(() => this.onend(), 10); }
      abort() { this.stop(); }
    };
  });
  await w.goto(`${B}/capture`);
  await w.locator("#text").locator("..").getByRole("button", { name: "با صدا بگو، فارسی" }).click();
  await w.waitForFunction(() => document.querySelector("#text").value.includes("fa-IR"));
  await w.getByRole("button", { name: "پایان ضبط" }).click();
  await w.getByRole("button", { name: "پایان ضبط" }).waitFor({ state: "detached" });
  ok("the browser's own speech service is used first, in Persian", ai.voice.length === 1);
  await v.close();
  await w.close();

  await p.goto(`${B}/words`);
  await p.fill("#q", "كتري");
  await p.locator(".fold-body").waitFor();
  await p.click("text=افزودن به مرور");
  await p.waitForSelector("text=به دستهٔ «واژه‌ها» اضافه شد");
  await p.reload();
  await p.waitForSelector(".fold-body");
  ok("dictionary works with Arabic letters, keeps the search, saves once",
    (await p.inputValue("#q")) === "كتري" && (await p.locator("text=افزودن به مرور").count()) === 0 && (await p.locator("text=در مرور تو هست").count()) === 1);
  await p.click(".fold-body summary");
  await p.getByLabel("آنچه شنیدی").fill("ketle");
  await p.click("text=بررسی");
  await p.waitForSelector("text=این‌طور نوشته می‌شود");
  ok("spelling practice", true);
  await shot(p, "web-words");

  // New words come one by one, up to the daily number.
  await p.goto(`${B}/words/new`);
  const w0 = await p.innerText("main h1");
  await p.click("button:has-text('بلدم')");
  await p.waitForFunction((w) => document.querySelector("main h1")?.innerText !== w, w0);
  await p.waitForTimeout(320);
  const cards0 = await count("cards");
  while (await p.locator("button:has-text('یاد می‌گیرم')").count()) {
    const w = await p.innerText("main h1");
    await p.click("button:has-text('یاد می‌گیرم')");
    await p.waitForFunction((w) => document.querySelector("main h1")?.innerText !== w, w);
    await p.waitForTimeout(320); // A quick second tap is ignored on purpose.
  }
  ok("today's new words become cards", (await count("cards")) - cards0 >= 5);
  await p.goto(`${B}/`);
  await p.waitForSelector(".steps");
  ok("the words step of today is done", (await p.locator(".steps li.done", { hasText: "واژه‌های تازه" }).count()) === 1);

  // The learner adds words without the admin: one, then a list, then changes and deletes one.
  await p.goto(`${B}/words`);
  await p.fill("#q", "workaround");
  await p.click("text=خودت اضافه‌اش کن");
  await p.waitForSelector("#back");
  ok("the search text is already in the form", (await p.innerText("#back")).trim() === "workaround");
  await p.click("#front");
  await p.keyboard.type("راه‌حل موقت");
  await p.keyboard.press("ControlOrMeta+a");
  await p.getByRole("button", { name: "پررنگ", exact: true }).click();
  await p.fill("#tags", "کار");
  await p.click("button:has-text('افزودن واژه')");
  await p.waitForSelector("text=اضافه شد");
  await shot(p, "web-add-word");
  ok("a new word gets its card at once, with marks and tags", await p.evaluate(() => new Promise((r) => {
    const q = indexedDB.open("lingos");
    q.onsuccess = () => { const c = q.result.transaction("cards").objectStore("cards").getAll(); c.onsuccess = () => { q.result.close(); r(c.result.some((x) => x.front === "**راه‌حل موقت**" && x.back === "workaround" && x.tags[0] === "کار" && x.sourceId.startsWith("my-"))); }; };
  })));
  await p.selectOption("#kind", "many");
  await p.fill("#many", "scope: دامنهٔ کار\nfollow up - پیگیری کردن - I will follow up.\nworkaround: تکراری\nnothing");
  await p.waitForSelector("text=خط ۴");
  await shot(p, "web-add-words");
  await p.click("button:has-text('افزودن ۲ واژه')");
  await p.waitForSelector("text=۲ واژه اضافه شد");
  await p.goto(`${B}/words/new?more=1`);
  ok("own words come first", ["scope", "follow up"].includes(await p.innerText("main h1")));
  await p.goto(`${B}/words`);
  await p.fill("#q", "");
  await p.selectOption("select", "واژه‌های من");
  await p.waitForFunction(() => document.querySelectorAll(".fold").length === 3);
  await p.locator(".fold-head", { hasText: "scope" }).click();
  await p.click("text=افزودن به مرور");
  await p.waitForSelector("text=به دستهٔ «واژه‌ها» اضافه شد");
  const withCard = await count("cards");
  await shot(p, "web-my-word");
  await p.click("text=ویرایش");
  await p.fill("#front", "محدودهٔ پروژه");
  await p.click("text=ذخیرهٔ تغییر");
  await p.locator(".fold", { hasText: "محدودهٔ پروژه" }).waitFor();
  await p.locator(".fold-head", { hasText: "scope" }).click();
  await p.locator(".fold-body").getByText("حذف", { exact: true }).click();
  await yes(p);
  await p.waitForFunction(() => document.querySelectorAll(".fold").length === 2);
  ok("own words can be changed and deleted, with their card", (await count("cards")) === withCard - 1);

  // The card editor: marks, two directions, blanks, a picture, pins, tags, and changing a card.
  const rows = (t) => p.evaluate((t) => new Promise((r) => {
    const q = indexedDB.open("lingos");
    q.onsuccess = () => { const c = q.result.transaction(t).objectStore(t).getAll(); c.onsuccess = () => { q.result.close(); r(c.result); }; };
  }), t);
  const chooseText = (id, part) => p.evaluate(([id, part]) => {
    const el = document.getElementById(id);
    el.focus();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.data.indexOf(part);
      if (i >= 0) return getSelection().setBaseAndExtent(n, i, n, i + part.length);
    }
    throw new Error(`no ${part}`);
  }, [id, part]);
  const tool = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto(`${B}/decks`);
  await p.locator("a.btn", { hasText: "کارت تازه" }).first().click();
  await p.waitForSelector("#front");
  await p.click("#front");
  await p.keyboard.type("یک هفته مهلت بخواه");
  await p.keyboard.press("Enter");
  await p.keyboard.type("محترمانه");
  await chooseText("front", "مهلت");
  await tool("هایلایت");
  await tool("زرد");
  await p.click("#back");
  await p.keyboard.type("Could we push it back a week?");
  await chooseText("back", "push it back");
  await tool("پررنگ");
  await chooseText("back", "a week");
  await p.keyboard.press("ControlOrMeta+u");
  await p.getByRole("button", { name: "نگه‌داشتن روی کارت برای کارت بعدی" }).click();
  await p.fill("#tags", "جلسه، مهلت");
  await p.selectOption("#kind", "both");
  await p.waitForSelector("text=۲ کارت ساخته می‌شود");
  await shot(p, "web-card");
  await p.focus("#back");
  await p.keyboard.press("ControlOrMeta+Enter");
  await p.waitForSelector("text=۲ کارت اضافه شد");
  let made = (await rows("cards")).filter((c) => c.tags?.includes("جلسه"));
  ok("marks are saved, both directions", made.length === 2 && made.some((c) => c.front === "یک هفته ==مهلت== بخواه\nمحترمانه" && c.back === "Could we **push it back** __a week__?") && made.some((c) => c.back.startsWith("یک هفته")));
  ok("a pinned field and the tags stay", (await p.innerText("#front")).startsWith("یک هفته") && (await p.innerText("#back")).trim() === "" && (await p.inputValue("#tags")) === "جلسه، مهلت");
  await p.getByRole("button", { name: "نگه‌داشتن روی کارت برای کارت بعدی" }).click();
  await p.selectOption("#kind", "cloze");
  await p.fill("#front", "");
  await p.click("#front");
  await p.keyboard.type("We need to iron out the details by Friday.");
  await chooseText("front", "iron out");
  await p.click(".tool.wide");
  await chooseText("front", "by Friday");
  await p.click(".tool.wide");
  await p.waitForSelector("text=We need to […] the details by Friday.");
  await p.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 900;
    const g = c.getContext("2d"); g.fillStyle = "#46895F"; g.fillRect(0, 0, 1600, 900);
    const f = new File([await new Promise((r) => c.toBlob(r))], "x.png", { type: "image/png" });
    const d = new DataTransfer(); d.items.add(f);
    document.getElementById("front").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await p.waitForSelector(".thumbs img");
  await shot(p, "web-cloze");
  await p.click("button:has-text('افزودن ۲ کارت')");
  await p.waitForSelector("text=۲ کارت اضافه شد");
  made = (await rows("cards")).filter((c) => c.front.includes("[…]"));
  ok("each blank is a card, with one small picture", made.length === 2 && made.some((c) => c.back === "We need to ==iron out== the details by Friday.") && (await rows("media")).length === 1 && (await rows("media"))[0].data.startsWith("data:image/jpeg"));
  await p.goto(`${B}/decks/card?id=${made[0].id}`);
  await p.click("#back");
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("<b>changed</b> text");
  await p.fill("#tags", "");
  await p.click("text=ذخیرهٔ تغییر");
  await p.waitForFunction(() => !location.search);
  const now = (await rows("cards")).find((c) => c.id === made[0].id);
  ok("a changed card keeps its schedule, and typed code stays text", now.back === "<b>changed</b> text" && !now.tags && now.due === made[0].due && now.media.length === 1);
  await p.goto(`${B}/decks`);
  await p.click(".chip:has-text('#مهلت')");
  await p.waitForFunction(() => document.querySelectorAll(".list > li").length >= 3);
  await shot(p, "web-card-tags");
  await p.fill("#q", "iron out");
  for (const c of made) {
    await p.fill("#q", c.id === made[0].id ? "changed" : "iron out");
    await p.locator(".list > li .danger").first().click();
    await yes(p);
    await p.waitForFunction(() => document.querySelectorAll(".list > li").length === 0);
  }
  for (let i = 0; i < 20 && (await count("media")); i++) await p.waitForTimeout(100);
  ok("the picture goes with its last card", (await count("media")) === 0);

  // Colours, lists, raised text and sound. An older card opens and saves without a change.
  // One short tone, so the sound tests need no file in the repository.
  const wav = () => {
    const b = Buffer.alloc(44 + 8000);
    b.write("RIFF"); b.writeUInt32LE(36 + 8000, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(8000, 40);
    for (let i = 0; i < 8000; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i / 3));
    return b;
  };
  await p.goto(`${B}/decks/card`);
  await p.selectOption("#kind", "basic");
  await p.fill("#tags", "");
  await p.click("#front");
  await p.keyboard.type("قید زمان");
  await chooseText("front", "زمان");
  await tool("رنگ متن");
  await tool("قرمز");
  await p.click("#back");
  await p.keyboard.type("Say:");
  await p.keyboard.press("Enter");
  await tool("فهرست نقطه‌ای");
  await p.keyboard.type("by Friday");
  await p.keyboard.press("Enter");
  await p.keyboard.type("on the 2nd");
  await chooseText("back", "nd");
  await tool("بالانویس");
  await chooseText("back", "Friday");
  await tool("هایلایت");
  await tool("سبز");
  await p.setInputFiles('input[aria-label="صدای کارت"]', { name: "a.wav", mimeType: "audio/wav", buffer: wav() });
  await p.waitForSelector(".thumbs audio");
  const heardBefore = ai.voice.length;
  await tool("ضبط صدا برای کارت");
  await p.waitForTimeout(700);
  await shot(p, "web-card-full");
  await tool("پایان ضبط صدای کارت");
  await p.waitForFunction(() => document.querySelectorAll(".thumbs audio").length === 2);
  await p.click("button:has-text('افزودن کارت')");
  await p.waitForSelector("text=کارت اضافه شد");
  const full = (await rows("cards")).find((c) => c.back.startsWith("Say:"));
  const sounds = await rows("media");
  ok("colour, list, raised text and highlight are saved", full?.front === "قید %r%زمان%r%" && full.back === "Say:\n• by %G%Friday%G%\n• on the 2%^%nd%^%");
  ok("a sound file and a recording stay on the device", full.media.length === 2 && full.media.every((m) => m.kind === "audio" && m.side === "back") && sounds.length === 2 && sounds.every((m) => m.data.startsWith("data:audio/")) && ai.voice.length === heardBefore);
  await p.goto(`${B}/decks/card?id=${full.id}`);
  await p.waitForSelector("#back li");
  ok("the editor shows formatting, never the signs", !(await p.innerText("#back")).includes("%") && !(await p.innerText("#front")).includes("%"));
  await p.click("text=ذخیرهٔ تغییر");
  await p.waitForFunction(() => !location.search);
  ok("opening and saving changes nothing", JSON.stringify((await rows("cards")).find((c) => c.id === full.id)) === JSON.stringify({ ...full, edited: true }) || JSON.stringify((await rows("cards")).find((c) => c.id === full.id)) === JSON.stringify(full));
  await p.goto(`${B}/decks`);
  await p.fill("#q", "by Friday");
  await p.waitForSelector(".list .item");
  ok("search reads the words, and the list shows as a list", (await p.locator(".list .item").count()) === 2 && (await p.locator(".list .m-hg").innerText()) === "Friday");
  await p.locator(".list > li", { has: p.locator(".item") }).locator(".danger").click();
  await yes(p);
  await p.waitForFunction(() => !document.querySelector(".list .item"));
  for (let i = 0; i < 20 && (await count("media")); i++) await p.waitForTimeout(100);
  ok("sounds go with their card", (await count("media")) === 0);

  // A moment from work, saved with one sentence.
  await p.goto(`${B}/capture`);
  await p.fill("#text", "می‌خواستم بگویم زمان کم است.");
  await p.click("text=فعلاً همین را نگه دار");
  await p.waitForSelector("text=نگه داشتم");
  await p.goto(`${B}/practice`);
  await p.locator(".fold-head", { hasText: "زمان کم است" }).click();
  await p.click("text=کاملش کن");
  await p.waitForSelector("#goal");
  ok("a short note is kept to finish later", (await p.inputValue("#text")).includes("زمان کم است"));

  await p.goto(`${B}/translate`);
  const n1 = ai.seen.length;
  await p.fill("#text", "می‌خواهم پاستا بخورم");
  await p.waitForSelector("text=Fancy grabbing some pasta?");
  ok("ready-made audiences need no AI", ai.seen.length === n1);
  await shot(p, "web-translate");
  await p.fill("#text", "می‌شه فردا همدیگه رو ببینیم؟");
  await p.click("text=ترجمه با هوش مصنوعی");
  await p.waitForSelector("text=Up for meeting tomorrow?");
  ok("AI translation with another audience", ai.seen.length === n1 + 1);

  await p.goto(`${B}/talk`);
  await p.waitForSelector(".fold");
  ok("12 partners", (await p.locator(".fold").count()) === 12);
  await shot(p, "web-partners");
  await p.click("text=ساختن هم‌صحبت");
  await p.fill("#name", "Dana");
  await p.fill("#role", "مدیر خرید");
  await p.click("form >> text=ذخیره");
  await p.locator(".fold", { hasText: "Dana" }).waitFor();
  await p.locator(".fold-head", { hasText: "Aisha" }).click();
  await p.locator(".fold", { hasText: "Aisha" }).getByText("شروع گفت‌وگو").click();
  await p.waitForSelector("text=Are we still on track?");
  ai.down = true;
  await p.fill("#say", "We need more one week.");
  await p.click("button:has-text('ارسال')");
  await p.waitForSelector(".talk .error");
  ok("message stays after a failure", (await p.inputValue("#say")) === "We need more one week." && (await count("messages")) === 0);
  ai.down = false;
  await p.click("button:has-text('ارسال')");
  await p.waitForSelector("text=Got it. What changed?");
  await p.waitForSelector("text=بگو: We need one more week.");
  ok("chat saved with its correction", (await count("messages")) === 3 && p.url().includes("chat="));
  await p.click("text=نکتهٔ مربی");
  await p.waitForSelector("h2:has-text('نکتهٔ مربی')");
  await p.locator(".light").getByText("ذخیره برای مرور").click();
  await p.waitForSelector("text=به دستهٔ «گفت‌وگوها» اضافه شد");
  await shot(p, "web-chat");
  await p.reload();
  await p.waitForSelector("text=Got it. What changed?");
  ok("chat is still there after a reload", true);

  // A small real picture, made in the browser.
  const png = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 2000; c.height = 1000; c.getContext("2d").fillRect(0, 0, 900, 900); return c.toDataURL("image/png").split(",")[1]; });
  await p.goto(`${B}/photo`);
  const n2 = ai.seen.length;
  await p.setInputFiles("#photo", { name: "x.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await p.waitForSelector("img.photo");
  ok("photo waits for a click", ai.seen.length === n2);
  await p.click("text=ارسال عکس");
  await p.waitForSelector("text=یک کتری روی اجاق");
  const cards = await count("cards");
  await p.click("text=فعلاً نه");
  ok("'not now' makes no cards", (await count("cards")) === cards && (await p.locator("img.photo").count()) === 0);
  await p.setInputFiles("#photo", { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await p.waitForSelector("text=این فایل خوانده نشد");
  ok("a file that is not a photo is refused", true);

  await p.goto(`${B}/settings`);
  await p.waitForSelector("text=گرفتن فایل پشتیبان");
  const [bk] = await Promise.all([p.waitForEvent("download"), p.click("text=گرفتن فایل پشتیبان")]);
  await yes(p, "بله، آنجاست");
  const back = path.join(tmp, "backup.json");
  await bk.saveAs(back);
  const text = readFileSync(back, "utf8");
  const d = JSON.parse(text);
  ok("backup has chats and no access key", d.version === 4 && d.data.messages.length === 3 && !text.includes(KEY));
  await p.click("text=پاک کردن دادهٔ این مرورگر");
  await yes(p, "پاک کن");
  await p.waitForSelector("text=همه چیز از این مرورگر پاک شد");
  await p.reload();
  await p.waitForSelector("text=۰ کارت");
  ok("wipe stays empty after a reload", true);
  await p.setInputFiles("input[type=file]", back);
  await yes(p, "جایگزین کن");
  await p.waitForSelector("text=بازیابی انجام شد");
  ok("restore brings everything back", (await count("cards")) === d.data.cards.length && (await count("messages")) === 3);
  writeFileSync(back, '{"x":1}');
  await p.setInputFiles("input[type=file]", back);
  await p.waitForSelector("text=پشتیبان LingOS نیست");
  ok("a wrong file is refused", true);

  // ---------- Phone size, and a page that cannot reach the server ----------
  const m = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.route("**/api/content", (r) => r.abort());
  await m.goto(`${B}/`);
  await m.waitForSelector(".step-q");
  ok("content is there even without the server", true);
  await shot(m, "phone-today");
  await m.unroute("**/api/content");
  // A thousand words and three hundred cards: the day and the lists stay short.
  const big = await api();
  big.word = Array.from({ length: 1000 }, (_, i) => ({ ...big.word[0], id: `big-${i}`, headword: `big${i}`, fa: ["زیاد"] }));
  big.deck = [{ ...big.deck[0], cards: Array.from({ length: 300 }, (_, i) => ({ id: `c${i}`, front: `f${i}`, back: `b${i}` })) }];
  const L = await open({ viewport: { width: 390, height: 844 } });
  await L.route("**/api/content", (r) => r.fulfill({ json: big }));
  await L.goto(`${B}/words`);
  await L.waitForSelector("text=۱۰ واژهٔ تازه برای امروز");
  await L.waitForSelector("text=۲۰ از ۱۰۰۰");
  ok("1000 words: 20 rows, 10 to learn today", (await L.locator(".fold").count()) === 20);
  await L.locator(".fold-head").nth(5).click();
  await L.click("text=مورد دیگر");
  ok("more rows on request, the open one stays open", (await L.locator(".fold").count()) === 40 && (await L.locator(".fold-body").count()) === 1);
  await L.goto(`${B}/review`);
  await L.waitForSelector("text=پاسخ را نشان بده");
  ok("300 new cards: only today's part is asked", /کارت ۱ از ۱۰(?![۰-۹])/.test(await L.innerText("main")));
  await L.goto(`${B}/`);
  await L.waitForSelector(".steps");
  const dock = await L.locator(".dock").boundingBox();
  ok("the main button of the day is on the first screen", dock.y + dock.height <= 844);
  await L.context().close();

  const bad = [];
  for (const u of ["/", "/practice", "/capture", "/review", "/words", "/words/new", "/translate", "/photo", "/talk", "/talk/run?partner=p-maya", "/more", "/decks", "/decks/card", "/errors", "/insights", "/settings", "/settings/sync"]) {
    await m.goto(B + u);
    await m.waitForSelector("main h1, main .card");
    if (!(await wide(m))) bad.push(u);
  }
  await m.goto(`${B}/talk/run?partner=p-maya`);
  await m.waitForSelector(".talk");
  await shot(m, "phone-chat");
  await m.goto(`${B}/admin/login`);
  await m.fill("#password", PASSWORD);
  await m.click("button:has-text('ورود')");
  await m.waitForSelector("h1:has-text('نمای کلی')");
  for (const u of ["/admin", "/admin/content/word", "/admin/content/situation/sit-skip-pilot", "/admin/ai", "/admin/history"]) {
    await m.goto(B + u);
    if (!(await wide(m))) bad.push(u);
  }
  await shot(m, "phone-admin");

  // Someone else guesses, with a new made-up address each time.
  const x = await open();
  await x.goto(`${B}/admin/login`);
  const answers = [];
  for (let i = 0; i < 6; i++) {
    await x.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${i}` });
    await x.fill("#password", `guess ${i}`);
    await x.click("button:has-text('ورود')");
    // The form empties the field together with showing its answer, so an older message is never read.
    // Not response.finished(): Next cancels the stream once it has the answer, and then that never settles.
    await x.waitForFunction(() => !document.querySelector("#password").value && !document.querySelector("form button").disabled);
    answers.push(await x.locator("[role=alert].error").innerText());
  }
  ok("a made-up address gives no extra tries", answers.slice(0, 5).every((t) => t.includes("درست نیست")) && answers[5].includes("تلاش‌ها زیاد شد"));
  await m.goto(`${B}/admin`);
  await m.click("text=خروج");
  await m.waitForURL(/login/);
  await m.fill("#password", PASSWORD);
  await m.click("button:has-text('ورود')");
  await m.waitForSelector("h1:has-text('نمای کلی')");
  ok("a browser that signed in before still gets in", true);
  ok(`no sideways scroll on a phone ${bad.join(" ")}`, bad.length === 0);
  ok(`no page errors ${errs.join(" | ")}`, errs.length === 0);
  ok("server log is clean", !/error|warn/i.test(log()) || (console.log(log().slice(-1500)), false));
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
