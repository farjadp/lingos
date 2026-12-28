// End-to-end check in a real browser, on a real server with a fake AI service.
// Run `npm run build` first. Usage: npm run e2e [-- --shots=folder]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { CLAUDE_KEY, KEY, PASSWORD, startServer } from "./server.mjs";

const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const { base: B, ai, tmp, stop, log } = await startServer(Number(process.env.E2E_PORT ?? 4180));

let failed = 0;
const ok = (name, cond) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) failed++;
};
const errs = [];
let br;
try {
  br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const open = async (opts = {}) => {
    const ctx = await br.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true, ...opts });
    ctx.setDefaultTimeout(8000);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(`${p.url()} ${e.message}`));
    p.on("dialog", (d) => d.accept());
    return p;
  };
  const shot = (p, name) => shots && p.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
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
  await a.waitForSelector("text=۴ مدل پیدا شد");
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
  await p.waitForSelector(".question");
  ok("today shows the first exercise", (await p.textContent(".question")).includes("September"));
  ok("cards from the server are due", (await p.textContent(".stat b")) === "۴");
  await shot(p, "web-today");
  await p.click("text=یک پاسخ تمرین کن");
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
  await p.fill("#phrase", "Could we aim for October 14 instead?");
  await p.fill("#errTitle", "فعل سوم شخص");
  await shot(p, "web-practice");
  await p.click("text=پایان تمرین");
  await p.waitForSelector("text=ثبت شد");
  await p.goto(`${B}/practice`);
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
  ok("transfer result 1 of 1", (await p.textContent(".stat b")) === "۱ از ۱");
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
  await p.waitForSelector(".question");
  await p.locator("section.card", { hasText: "smaller budget" }).getByText("حذف", { exact: true }).click();
  await p.waitForFunction(() => document.querySelectorAll("section.card").length === 2);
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
  ok("deleted situation does not come back", (await p.locator("section.card").count()) === 2);
  ok("review was not reset by the sync", (await count("reviews")) === 1);
  await p.goto(`${B}/insights`);
  await p.waitForSelector("text=Is a September launch still viable?");
  ok("history keeps the old wording", true);

  await p.goto(`${B}/words`);
  await p.fill("#q", "كتري");
  await p.waitForSelector("h2:has-text('kettle')");
  await p.click("text=افزودن به مرور");
  await p.waitForSelector("text=به دستهٔ «واژه‌ها» اضافه شد");
  await p.click("text=افزودن به مرور");
  await p.waitForSelector("text=قبلاً در مرور بود");
  ok("dictionary works with Arabic letters, saves once", true);
  await p.click("summary");
  await p.getByLabel("آنچه شنیدی").fill("ketle");
  await p.click("text=بررسی");
  await p.waitForSelector("text=این‌طور نوشته می‌شود");
  ok("spelling practice", true);
  await shot(p, "web-words");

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
  await p.waitForSelector(".tile");
  ok("12 partners and one of your own", (await p.locator(".tile").count()) === 13);
  await shot(p, "web-partners");
  await p.click("text=ساختن هم‌صحبت");
  await p.fill("#name", "Dana");
  await p.fill("#role", "مدیر خرید");
  await p.click("form >> text=ذخیره");
  await p.waitForSelector("h2:has-text('Dana')");
  await p.locator(".tile", { hasText: "Aisha" }).getByText("شروع گفت‌وگو").click();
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
  const back = path.join(tmp, "backup.json");
  await bk.saveAs(back);
  const text = readFileSync(back, "utf8");
  const d = JSON.parse(text);
  ok("backup has chats and no access key", d.version === 2 && d.data.messages.length === 3 && !text.includes(KEY));
  await p.click("text=پاک کردن دادهٔ این مرورگر");
  await p.waitForSelector("text=همه چیز از این مرورگر پاک شد");
  await p.reload();
  await p.waitForSelector("text=۰ کارت");
  ok("wipe stays empty after a reload", true);
  await p.setInputFiles("input[type=file]", back);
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
  await m.waitForSelector(".question");
  ok("content is there even without the server", true);
  await shot(m, "phone-today");
  await m.unroute("**/api/content");
  const bad = [];
  for (const u of ["/", "/practice", "/capture", "/review", "/words", "/translate", "/photo", "/talk", "/talk/run?partner=p-maya", "/more", "/decks", "/errors", "/insights", "/settings"]) {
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
