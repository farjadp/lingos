// Checks the mobile app in a phone-sized browser, against the real server with a fake AI service.
// This finds mistakes in screens and rules. It does not replace a test on a real phone.
// Run `npm run build:server` in the root and `npm run bundle` here first. Usage: npm run e2e [-- --shots=folder]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { KEY, PASSWORD, startServer } from "../../web/e2e/server.mjs";
import { watch } from "../../web/e2e/watch.mjs";

const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const dist = path.join(import.meta.dirname, "../dist");
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon" };
const site = createServer((req, res) => {
  const file = path.join(dist, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const f = file.startsWith(dist) && path.extname(file) && existsSync(file) ? file : path.join(dist, "index.html");
  res.setHeader("content-type", TYPES[path.extname(f)] ?? "application/octet-stream");
  res.end(readFileSync(f));
});
const SERVER_PORT = Number(process.env.E2E_PORT ?? 4181);
const { base: SERVER, ai, tmp, stop, log } = await startServer(SERVER_PORT);
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const M = `http://127.0.0.1:${site.address().port}`;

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
  // The tests make no sound. The browser flag does not cover the computer's own reading voice.
  const open = br.newContext.bind(br);
  br.newContext = async (o) => {
    const c = await open(o);
    await c.addInitScript(() => { SpeechSynthesis.prototype.speak = () => {}; });
    return c;
  };
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`${p.url()} ${e.message}`));
  /** Questions the app asked, and the next answer. */
  const asked = [];
  let answer = true;
  p.on("dialog", (d) => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  const shot = (name) => shots && p.waitForTimeout(400).then(() => p.screenshot({ path: path.join(shots, `m-${name}.png`) }));
  const btn = (t) => p.getByRole("button", { name: t, exact: true }).filter({ visible: true }).first();
  const see = (t) => p.getByText(t).filter({ visible: true }).first().waitFor();
  const gone = async (t) => (await p.getByText(t).filter({ visible: true }).count()) === 0;
  const box = (l) => p.getByLabel(l, { exact: true }).filter({ visible: true }).locator("visible=true").first();
  const go = (u) => p.goto(M + u);
  const db = () => p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("lingos-mobile") ?? "{}");
    return Object.fromEntries(Object.entries(d).map(([t, rows]) => [t, Object.values(rows).map((r) => JSON.parse(r))]));
  });

  // One short tone, so the sound tests need no file in the repository.
  const wav = () => {
    const b = Buffer.alloc(44 + 8000);
    b.write("RIFF"); b.writeUInt32LE(36 + 8000, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(8000, 40);
    for (let i = 0; i < 8000; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i / 3));
    return b;
  };
  /** Select a part of a rich field, as a finger does. */
  const chooseIn = async (label, part) => {
    await box(label).evaluate((el, part) => {
      el.focus();
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.data.indexOf(part);
        if (i >= 0) return getSelection().setBaseAndExtent(n, i, n, i + part.length);
      }
      throw new Error(`no ${part}`);
    }, part);
    await p.waitForTimeout(100);
  };
  /** Longer than the short time in which a new button ignores taps. */
  const settle = () => p.waitForTimeout(450);

  // ---------- First start, no server ----------
  await go("/");
  await see("برنامهٔ اولیهٔ تو");
  await see("هفت روز پیش رو");
  ok("the first screen is a plan for seven days", !(await gone("فردا")) && !(await gone("بیشتر کجا انگلیسی لازم داری؟")));
  await btn("شروع: مرور کارت‌ها").waitFor();
  await shot("today");
  ok("opens with content and no server", (await db()).situations.length > 0);

  // ---------- Practice ----------
  await go("/practice");
  await shot("practice");
  await btn("شروع").click();
  await box("پاسخ تو").waitFor();
  const sample = (await db()).exercises.find((e) => e.kind === "base" && e.sample).sample;
  ok("sample is hidden before the first answer", await gone(sample) && await gone("نمونه را نشان بده"));
  await box("پاسخ تو").fill("We need more one week.");
  await shot("answer");
  // A small window is what is left when the keyboard is open.
  await p.setViewportSize({ width: 390, height: 420 });
  const main = await btn("ثبت پاسخ").boundingBox();
  ok("main button is in reach above the keyboard", main.y >= 0 && main.y + main.height <= 420);
  await p.setViewportSize({ width: 390, height: 844 });
  await btn("ثبت پاسخ").dblclick();
  await box("بازنویسی").waitFor();
  ok("a double tap saves one answer", (await db()).attempts.length === 1);
  await btn("نمونه را نشان بده").click();
  await see(sample);
  await btn("یک نکته بگو").click();
  await see("هنوز کلید هوش مصنوعی نداری");
  ok("AI without a key or a server: clear message, nothing sent", ai.seen.length === 0);
  await box("بازنویسی").fill("We need one more week.");
  await btn("برای بعد نگه دار (اختیاری)").click();
  await box("عبارتی که می‌خواهی یادت بماند (اختیاری)").fill("one more week");
  await box("خطایی که تکرار می‌کنی (اختیاری)").fill("ترتیب عدد");
  await shot("rewrite");
  await settle();
  await btn("ثبت و پایان").click();
  await see("ثبت شد");
  const firstRun = p.url();
  await btn("تمرین بعدی").click();
  await btn("ثبت پاسخ").waitFor();
  ok("the next exercise opens at once and starts empty", p.url() !== firstRun && (await box("پاسخ تو").inputValue()) === "");
  await go("/insights");
  await p.getByRole("button", { expanded: false }).first().click();
  await see("We need more one week.");
  await shot("insights");
  let d = await db();
  ok("first answer, rewrite, card and error are saved", d.attempts[0].firstAnswer === "We need more one week." && d.attempts[0].rewrite === "We need one more week."
    && d.attempts[0].usedSample && d.cards.some((c) => c.back === "one more week") && d.occurrences.length === 1);

  // The new-situation test
  const test = d.exercises.find((e) => e.kind === "transfer" && e.situationId === d.attempts[0].situationId);
  await go(`/run?id=${test.id}`);
  await see("فردا این آزمون را بده");
  await box("پاسخ تو").fill("Could we move it to Monday?");
  await btn("ثبت پاسخ").click();
  await see("به پاسخت امتیاز بده");
  await settle();
  ok("the learner must give a score first", await btn("ثبت و پایان").isDisabled());
  await p.getByRole("radio", { name: /۱/ }).click();
  await btn("ثبت و پایان").click();
  await see("ثبت شد");
  ok("score is saved", (await db()).attempts[1].transferScore === 1);

  // ---------- Review ----------
  await go("/review");
  await btn("پاسخ را نشان بده").waitFor();
  await shot("review");
  await settle();
  await btn("پاسخ را نشان بده").dblclick();
  await p.getByRole("button", { name: /خوب/ }).waitFor();
  ok("a double tap on show does not grade the card", !(await db()).reviews?.length);
  await settle();
  await shot("review-open");
  await p.getByRole("button", { name: /خوب/ }).dblclick();
  await btn("پاسخ را نشان بده").waitFor();
  d = await db();
  ok("two quick taps save one review and keep the next answer hidden", d.reviews.length === 1);
  await settle();

  // ---------- No network ----------
  await ctx.setOffline(true);
  await btn("پاسخ را نشان بده").click();
  await settle();
  await p.getByRole("button", { name: /سخت/ }).click();
  await btn("پاسخ را نشان بده").waitFor();
  ok("review works with no network", (await db()).reviews.length === 2);
  await ctx.setOffline(false);
  const before = JSON.stringify(await db());
  await p.reload();
  await btn("پاسخ را نشان بده").waitFor();
  ok("data stays after closing the app", JSON.stringify(await db()) === before);

  // ---------- Words ----------
  await go("/words");
  await box("فارسی یا انگلیسی").fill("viable");
  await see("فرقش با کلمه‌های نزدیک");
  await shot("word");
  await btn("افزودن به مرور").click();
  await see("به دستهٔ «واژه‌ها» اضافه شد.");
  await btn("املایش را تمرین کن").click();
  await box("آنچه شنیدی").fill("vaible");
  await btn("بررسی").click();
  await see("این‌طور نوشته می‌شود");
  ok("word saved and spelling checked", true);
  await go("/new-words");
  await see("واژهٔ ۱ از");
  await shot("new-word");
  await settle();
  await btn("بلدم").dblclick();
  await see("واژهٔ ۲ از");
  await settle();
  const c0 = (await db()).cards.length;
  await btn("یاد می‌گیرم").click();
  await see("واژهٔ ۳ از");
  d = await db();
  ok("new words come one by one; a double tap decides once", d.cards.length === c0 + 1 && d.meta.find((m) => m.key === "knownWords").value.length === 1);

  // ---------- One sentence is enough ----------
  await go("/capture");
  await box("چه چیزی را نتوانستی بگویی؟").fill("زمان کم بود.");
  await btn("فعلاً همین را نگه دار").click();
  await see("نگه داشتم");
  await go("/practice");
  await btn("زمان کم بود.").click();
  await btn("کاملش کن").click();
  ok("a short note waits to be finished", (await box("چه چیزی را نتوانستی بگویی؟").inputValue()) === "زمان کم بود.");

  // ---------- Chat without a server ----------
  await go("/chat?partner=p-maya");
  await box("جواب تو").fill("We need more one week.");
  await btn("ارسال").click();
  await see("هنوز کلید هوش مصنوعی نداری");
  ok("chat without a server: message shown, text kept", (await box("جواب تو").inputValue()) === "We need more one week." && !(await db()).chats?.length);

  // ---------- Server ----------
  await go("/settings");
  await box("نشانی سرور").fill("http://example.com");
  await btn("ذخیره و وصل شدن").click();
  await see("فقط https قبول است");
  await box("نشانی سرور").fill(`localhost:${SERVER_PORT}`);
  await box("کلید دسترسی").fill(KEY);
  await btn("ذخیره و وصل شدن").click();
  await see("وصل شد و محتوای تازه آمد.");
  await shot("settings");
  ok("connects to the server; plain http only at home", (await p.evaluate(() => localStorage.getItem("lingos-connection"))).includes(SERVER));

  // Turn AI on in the admin panel, as the owner would.
  const a0 = await (await br.newContext()).newPage();
  a0.setDefaultTimeout(8000);
  await a0.goto(`${SERVER}/admin/login`);
  await a0.fill("#password", PASSWORD);
  await a0.click("button:has-text('ورود')");
  await a0.waitForSelector("h1:has-text('نمای کلی')");
  await a0.goto(`${SERVER}/admin/ai`);
  for (const k of ["chat", "analysis", "vision"]) await a0.selectOption(`select#${k}-m`, "test-model");
  await a0.check("input[type=checkbox]");
  await a0.click(".savebar button");
  await a0.waitForSelector("text=ذخیره شد");

  // ---------- Consent before the first AI request ----------
  const about = () => asked.filter((t) => t.includes("OpenAI")).length;
  answer = false;
  const none = ai.seen.length + ai.voice.length;
  await go("/capture");
  await btn("با صدا بگو، فارسی").click();
  await see("چیزی فرستاده نشد");
  ok("a no before speaking starts no recording", await gone("پایان ضبط") && about() === 1);
  await go("/chat?partner=p-maya");
  await box("جواب تو").fill("We need more one week.");
  await btn("ارسال").click();
  await see("چیزی فرستاده نشد");
  ok("a no sends nothing and keeps the text", about() === 2 && ai.seen.length + ai.voice.length === none && (await box("جواب تو").inputValue()) === "We need more one week.");
  answer = true;
  await btn("ارسال").click();
  await see("Got it. What changed?");
  ok("the question names the service and the server", about() === 3 && asked.at(-1).includes(SERVER));
  await see("بگو: We need one more week.");
  await btn("نکتهٔ مربی").click();
  await see("عدد قبل از more می‌آید.");
  await shot("chat");
  d = await db();
  ok("chat turn is saved", d.chats.length === 1 && d.messages.length === 3);
  ai.down = true;
  await box("جواب تو").fill("Second try.");
  await btn("ارسال").click();
  await p.waitForFunction(() => document.querySelector("[aria-live=polite]"));
  await btn("ارسال").waitFor();
  ok("a failed turn keeps the text and saves nothing", (await box("جواب تو").inputValue()) === "Second try." && (await db()).messages.length === 3);
  ai.down = false;

  // ---------- The learner's own words ----------
  await go("/add-word");
  await box("واژه یا عبارت انگلیسی").fill("workaround");
  await box("معنی فارسی، با ویرگول جدا کن").fill("راه‌حل موقت");
  await chooseIn("معنی فارسی، با ویرگول جدا کن", "راه‌حل");
  await btn("هایلایت").click();
  await btn("زرد").click();
  await box("برچسب‌ها (اختیاری)").fill("کار");
  await shot("add-word");
  await btn("افزودن واژه").click();
  await see("«workaround» اضافه شد");
  ok("a new word gets its card at once, with marks and tags", (await db()).cards.some((c) => c.front === "==راه‌حل== موقت" && c.back === "workaround" && c.tags[0] === "کار" && c.sourceId.startsWith("my-")));
  await btn("نوع: واژه").click();
  await p.waitForTimeout(400);
  await shot("kinds");
  await p.getByRole("radio", { name: "چند واژه با هم" }).click();
  await box("هر واژه در یک خط، بعد معنی‌اش").fill("scope: دامنهٔ کار\nfollow up: پیگیری کردن\nnothing");
  await see("خط ۳");
  await shot("add-words");
  await btn("افزودن ۲ واژه").click();
  await see("۲ واژه اضافه شد");
  await go("/words");
  await box("فارسی یا انگلیسی").fill("scope");
  await see("دامنهٔ کار");
  await shot("my-word");
  await btn("حذف").click();
  await p.waitForFunction(() => JSON.parse(JSON.parse(localStorage.getItem("lingos-mobile")).meta.myWords).value.length === 2);
  ok("own words are added and deleted on the phone", true);

  // ---------- Speaking in place of typing ----------
  await go("/capture");
  const heard = ai.voice.length;
  await btn("با صدا بگو، فارسی").click();
  await btn("پایان ضبط").waitFor();
  await p.waitForTimeout(900);
  await shot("voice");
  ok("nothing is sent while recording", ai.voice.length === heard);
  await btn("پایان ضبط").click();
  await p.waitForFunction(() => [...document.querySelectorAll("textarea,input")].some((x) => x.value === "We need more one week."));
  ok("a recording becomes text in the box", ai.voice.length === heard + 1 && ai.voice.at(-1).lang === "fa");

  // ---------- Translate ----------
  const n1 = ai.seen.length;
  await go("/translate");
  await box("متن").fill("می‌خواهم پاستا بخورم");
  await see("چیزی فرستاده نشد");
  ok("ready-made audiences need no AI", ai.seen.length === n1);
  await shot("audiences");
  await btn("ترجمه با هوش مصنوعی").click();
  await see("Could we meet tomorrow?");
  ok("AI translation works", ai.seen.length === n1 + 1);

  ok("the learner is asked once for a service, not every time", about() === 3);
  await go("/settings");
  await box("کلید دسترسی").fill(KEY);
  await btn("ذخیره و وصل شدن").click();
  await see("وصل شد و محتوای تازه آمد.");
  await shot("consent");
  await btn("پس گرفتن اجازه").click();
  await see("اجازه پس گرفته شد");

  // ---------- Photo ----------
  const pick = async () => {
    const chooser = p.waitForEvent("filechooser");
    await btn("انتخاب از گالری").click();
    await (await chooser).setFiles(path.join(import.meta.dirname, "../assets/icon.png"));
    await btn("ارسال عکس").waitFor();
  };
  await go("/photo");
  const n2 = ai.seen.length;
  const cards = (await db()).cards.length;
  await pick();
  ok("photo waits for a click", ai.seen.length === n2);
  await btn("ارسال عکس").click();
  await see("یک کتری روی اجاق.");
  ok("after taking it back, the app asks again", about() === 4);
  ok("photo is sent as a small JPEG", ai.seen.at(-1).includes("data:image/jpeg;base64,"));
  await shot("photo");
  await btn("فعلاً نه").click();
  ok("saying no saves nothing", (await db()).cards.length === cards);
  await pick();
  await btn("ارسال عکس").click();
  await see("یک کتری روی اجاق.");
  await p.getByRole("checkbox").first().click();
  await btn("افزودن انتخاب‌ها به مرور").click();
  await see("به دستهٔ «از عکس‌ها» رفت");
  ok("only the chosen word is saved", (await db()).cards.length === cards + 1);

  // ---------- Own partner ----------
  await go("/talk");
  await btn("ساختن هم‌صحبت").waitFor();
  await shot("talk");
  await btn("ساختن هم‌صحبت").click();
  await box("نام").fill("Sam");
  await box("نقش").fill("مدیر خرید");
  await btn("ذخیره").click();
  await see("مدیر خرید");
  ok("own partner is saved", (await db()).meta.some((m) => m.key === "customPartner" && m.value.name === "Sam"));

  // ---------- Decks and errors ----------
  await go("/decks");
  await btn("دستهٔ تازه").click();
  await box("نام دسته").fill("گزارش");
  await btn("ساختن دسته").click();
  await btn("گزارش").waitFor();
  await btn("گزارش").click();
  await btn("کارت تازه در گزارش").click();
  const chosen = async (label, text, part) => {
    await box(label).fill(text);
    await chooseIn(label, part);
  };
  await box("روی کارت").fill("سلام");
  await chosen("پشت کارت", "Hello there", "Hello");
  await btn("پررنگ").click();
  await btn("تصویر، صدا و بیشتر").click();
  const picture = p.waitForEvent("filechooser");
  await btn("افزودن تصویر").click();
  await (await picture).setFiles(path.join(import.meta.dirname, "../assets/icon.png"));
  await btn("برداشتن تصویر").waitFor();
  await box("برچسب‌ها (اختیاری)").fill("سلام و احوال");
  await shot("card");
  await btn("افزودن کارت").click();
  await see("کارت اضافه شد");
  d = await db();
  let hello = d.cards.find((c) => c.back === "**Hello** there");
  ok("a card with a mark, a picture and a tag", hello?.media.length === 1 && hello.media[0].side === "back" && d.media.length === 1 && hello.tags[0] === "سلام و احوال");
  await btn("نوع: ساده").click();
  await p.getByRole("radio", { name: "جای خالی" }).click();
  await chosen("جمله", "We need to iron out the details.", "iron out");
  await btn("جای خالی").click();
  await see("We need to […] the details.");
  await shot("cloze");
  await btn("افزودن کارت").click();
  await p.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem("lingos-mobile")).cards).some((c) => JSON.parse(c).front.includes("[…]")));
  await go(`/card?id=${hello.id}`);
  await box("پشت کارت").fill("Hey");
  await btn("ذخیرهٔ تغییر").click();
  await p.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem("lingos-mobile")).cards).some((c) => JSON.parse(c).back === "**Hey**"));
  await go("/decks");
  d = await db();
  ok("card goes to the new deck", d.cards.find((c) => c.back === "**Hey**").deckId === d.decks.find((x) => x.name === "گزارش").id);
  await shot("decks");
  await btn("گزارش").click();
  await btn("حذف دسته").click();
  await p.waitForFunction((n) => Object.keys(JSON.parse(localStorage.getItem("lingos-mobile")).decks).length === n - 1, d.decks.length);
  ok("deleting a deck removes its cards and pictures", (await db()).cards.length < d.cards.length && !(await db()).media?.length);

  // The full editor: colours, lists, raised text, a sound file and a recording.
  await go("/card");
  await chosen("روی کارت", "قید زمان", "زمان");
  await btn("رنگ متن").click();
  await btn("قرمز").click();
  await box("پشت کارت").click();
  await p.keyboard.type("Say:");
  await p.keyboard.press("Enter");
  await btn("فهرست نقطه‌ای").click();
  await p.keyboard.type("by Friday");
  await p.keyboard.press("Enter");
  await p.keyboard.type("on the 2nd");
  await chooseIn("پشت کارت", "Friday");
  await btn("هایلایت").click();
  await shot("card-colours");
  await btn("سبز").click();
  await chooseIn("پشت کارت", "nd");
  await btn("تصویر، صدا و بیشتر").click();
  await btn("بالانویس").click();
  const audio = p.waitForEvent("filechooser");
  await btn("افزودن فایل صدا").click();
  await (await audio).setFiles({ name: "a.wav", mimeType: "audio/wav", buffer: wav() });
  await btn("پخش صدا").waitFor();
  const sent = ai.voice.length;
  await btn("ضبط صدا برای کارت").click();
  await btn("پایان ضبط").waitFor();
  await p.waitForTimeout(900);
  await btn("پایان ضبط").click();
  await p.waitForFunction(() => [...document.querySelectorAll("[role=button]")].filter((x) => x.textContent === "پخش صدا").length === 2);
  await shot("card-full");
  const fits = await box("پشت کارت").evaluate((el) => el.getBoundingClientRect().bottom <= el.parentElement.parentElement.getBoundingClientRect().bottom);
  ok("the field grows with its text", fits);
  ok("the phone field shows formatting, never the signs", !(await box("پشت کارت").innerText()).includes("%") && (await box("پشت کارت").locator("li").count()) === 2);
  await btn("افزودن کارت").click();
  await see("کارت اضافه شد");
  d = await db();
  const full = d.cards.find((c) => c.back.startsWith("Say:"));
  ok("colour, list, raised text and highlight are saved", full?.front === "قید %r%زمان%r%" && full.back === "Say:\n• by %G%Friday%G%\n• on the 2%^%nd%^%");
  ok("a sound file and a recording stay on the phone", full.media.length === 2 && full.media.every((m) => m.kind === "audio" && m.side === "back") && d.media.length === 2 && d.media.every((m) => m.data.startsWith("data:audio/")) && ai.voice.length === sent);
  ok("the fields are empty for the next card", (await box("پشت کارت").innerText()).trim() === "" && (await box("روی کارت").innerText()).trim() === "");
  await go(`/card?id=${full.id}`);
  await box("پشت کارت").locator("li").first().waitFor();
  await btn("ذخیرهٔ تغییر").click();
  await p.waitForFunction(() => !location.search);
  const kept = (await db()).cards.find((c) => c.id === full.id);
  ok("opening and saving changes nothing", kept.front === full.front && kept.back === full.back && kept.due === full.due && JSON.stringify(kept.fsrs) === JSON.stringify(full.fsrs) && JSON.stringify(kept.media) === JSON.stringify(full.media));
  // For a moment this is the only card, so the review opens on it.
  await p.evaluate((id) => {
    const all = JSON.parse(localStorage.getItem("lingos-mobile"));
    for (const k of Object.keys(all.cards)) if (k !== id) delete all.cards[k];
    window.name = localStorage.getItem("lingos-mobile");
    localStorage.setItem("lingos-mobile", JSON.stringify(all));
  }, full.id);
  await go("/review");
  await btn("پاسخ را نشان بده").waitFor();
  await settle();
  await btn("پاسخ را نشان بده").click();
  await btn("پخش صدا").waitFor();
  await settle();
  await shot("review-full");
  await btn("پخش صدا").click();
  await btn("توقف صدا").waitFor();
  await btn("توقف صدا").waitFor({ state: "detached" });
  ok("the sound plays in review to its end", await gone("این صدا روی این گوشی پخش نشد."));
  await p.evaluate(() => localStorage.setItem("lingos-mobile", window.name));
  await go("/errors");
  await btn("ترتیب عدد").click();
  await btn("ویرایش").click();
  await box("صورت اصلاح‌شده").fill("We need one more week, please.");
  await btn("ذخیرهٔ اصلاح").click();
  await see("We need one more week, please.");
  await btn("دوباره تمرین کن").click();
  await see("به دستهٔ «خطاهای من» اضافه شد.");
  await shot("errors");
  ok("error can be edited and practised", true);

  // ---------- Backup: phone to web and back ----------
  await go("/settings");
  const dl = p.waitForEvent("download");
  await btn("گرفتن فایل پشتیبان").click();
  const file = path.join(tmp, "phone.json");
  await (await dl).saveAs(file);
  await see("فایل پشتیبان ساخته شد");
  const text = readFileSync(file, "utf8");
  // The key and address that are saved at this moment, not only a part of them: a card id can hold the digits of the port.
  const home = JSON.parse(await p.evaluate(() => localStorage.getItem("lingos-connection")));
  ok("backup has no key and no address", home.key === KEY && home.address === SERVER && !text.includes(KEY) && !text.includes(new URL(SERVER).host));
  const w = await (await br.newContext({ acceptDownloads: true })).newPage();
  w.setDefaultTimeout(8000);
  // Without the save window, the browser downloads the file.
  await w.addInitScript(() => { delete window.showSaveFilePicker; });
  await w.goto(`${SERVER}/settings`);
  await w.setInputFiles("input[type=file]", file);
  await w.getByRole("alertdialog").getByRole("button", { name: "جایگزین کن", exact: true }).click();
  await w.waitForSelector("text=بازیابی انجام شد");
  await w.goto(`${SERVER}/insights`);
  await w.waitForSelector(".fold-head");
  await w.locator(".fold-head").last().click();
  await w.waitForSelector("text=We need more one week.");
  ok("phone backup opens in the web app", true);
  await w.goto(`${SERVER}/settings`);
  const wd = w.waitForEvent("download");
  await w.getByRole("button", { name: /پشتیبان/ }).first().click();
  const webFile = path.join(tmp, "web.json");
  await (await wd).saveAs(webFile);

  await btn("پاک کردن دادهٔ این گوشی").click();
  await see("همه چیز از این گوشی پاک شد.");
  ok("wipe leaves nothing", !(await db()).cards.length && !(await db()).messages.length
    && await p.evaluate(() => localStorage.getItem("lingos-connection") === null) && (await box("نشانی سرور").inputValue()) === "");
  const restore = async (f) => {
    const ch = p.waitForEvent("filechooser");
    await btn("بازیابی از فایل").click();
    await (await ch).setFiles(f);
  };
  const badFile = path.join(tmp, "bad.json");
  writeFileSync(badFile, '{"format":"lingos-backup","version":2,"data":{"cards":[{"id":1}]}}');
  await restore(badFile);
  await p.waitForFunction(() => document.querySelector("[aria-live=polite]"));
  ok("a broken file changes nothing", !(await db()).cards.length);
  await restore(webFile);
  await see("بازیابی انجام شد.");
  const a = JSON.parse(text).data;
  const b = await db();
  const ids = (l) => (l ?? []).map((x) => x.id).sort().join();
  ok("web backup opens in the phone app with the same data", ["cards", "reviews", "attempts", "occurrences", "messages", "chats"].every((t) => ids(a[t]) === ids(b[t]))
    && a.cards.every((c) => JSON.stringify(b.cards.find((x) => x.id === c.id).fsrs) === JSON.stringify(c.fsrs)));

  // ---------- Every screen at a narrow width ----------
  await p.setViewportSize({ width: 360, height: 740 });
  const bad = [];
  for (const u of ["/", "/practice", "/review", "/words", "/new-words", "/add-word", "/talk", "/capture", "/translate", "/photo", "/chat?partner=p-maya", "/partner", "/more", "/decks", "/card", "/errors", "/insights", "/settings"]) {
    await go(u);
    await p.locator("[role=button]").first().waitFor();
    await p.waitForTimeout(150);
    const wide = await p.evaluate(() => [...document.querySelectorAll("#root *")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && e.checkVisibility() && (r.left < -1 || r.right > innerWidth + 1);
    }).map((e) => `${e.tagName} ${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)} ${e.placeholder ?? e.textContent.slice(0, 20)}`));
    if (wide.length) bad.push(`${u}(${wide})`);
  }
  ok(`nothing is cut at the sides ${bad.join(" ")}`, bad.length === 0);

  // ---------- An update of the app, then a clock that is corrected ----------
  {
    const cx = await br.newContext({ viewport: { width: 390, height: 844 } });
    cx.setDefaultTimeout(8000);
    const u = await cx.newPage();
    u.on("pageerror", (e) => errs.push(`${u.url()} ${e.message}`));
    const button = (t) => u.getByRole("button", { name: t }).filter({ visible: true }).first();
    const rows = () => u.evaluate(() => Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem("lingos-mobile")))
      .map(([t, l]) => [t, Object.values(l).map((r) => JSON.parse(r))])));
    await u.goto(`${M}/review`);
    await button("پاسخ را نشان بده").waitFor();
    const fresh = await rows();
    // The phone as an older version left it: one text was different, one situation did not exist, one is hidden by the learner.
    const [changed, added, hidden] = fresh.situations.map((x) => x.id);
    await u.evaluate(({ changed, added, hidden }) => {
      const all = JSON.parse(localStorage.getItem("lingos-mobile"));
      const edit = (t, id, fn) => { const r = JSON.parse(all[t][id]); fn(r); all[t][id] = JSON.stringify(r); };
      edit("cache", "content", (c) => {
        c.value.situation = c.value.situation.filter((x) => x.id !== added);
        c.value.situation.find((x) => x.id === changed).text = "متن قدیمی";
      });
      edit("situations", changed, (x) => { x.text = "متن قدیمی"; });
      for (const id of [added, hidden]) delete all.situations[id];
      all.meta = { ...all.meta, hidden: JSON.stringify({ key: "hidden", value: [hidden] }) };
      localStorage.setItem("lingos-mobile", JSON.stringify(all));
    }, { changed, added, hidden });
    await u.reload();
    await button("پاسخ را نشان بده").waitFor();
    await u.waitForTimeout(300);
    const after = await rows();
    ok("an update of the app brings its newer content, with no server", after.situations.find((x) => x.id === changed).text === fresh.situations[0].text
      && after.situations.some((x) => x.id === added));
    ok("the update does not bring back what the learner removed", !after.situations.some((x) => x.id === hidden));

    // The clock is three days early. A card is forgotten, comes back after two minutes and is open when the clock is corrected.
    const right = Date.now();
    const early = right + 3 * 86_400_000;
    // Only the date moves. Buttons ignore taps until some time has passed, so the clock must keep going.
    const clock = (at) => u.evaluate((ms) => {
      const Real = (window.RealDate ??= Date);
      const shift = ms - Real.now();
      window.Date = class extends Real {
        constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); }
        static now() { return Real.now() + shift; }
      };
    }, at);
    // Leaving the tab and coming back reads the clock again, as on a phone.
    const reopen = async () => {
      await u.getByRole("tab", { name: /امروز/ }).click();
      await u.getByRole("tab", { name: /مرور/ }).click();
      await button("پاسخ را نشان بده").waitFor();
      await u.waitForTimeout(450);
    };
    await clock(early);
    await reopen();
    await button("پاسخ را نشان بده").click();
    await u.waitForTimeout(450);
    await button(/یادم نبود/).click();
    await u.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("lingos-mobile")).reviews ?? {}).length === 1);
    await clock(early + 120_000);
    await reopen();
    await button("پاسخ را نشان بده").click();
    await u.waitForTimeout(450);
    await clock(right);
    await button(/خوب بود/).click();
    await u.waitForTimeout(1000);
    const { reviews, cards } = await rows();
    const [first, last] = reviews.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
    ok("a card that is open when the clock is corrected can still be graded", reviews.length === 2 && last.cardId === first.cardId
      && last.reviewedAt < new Date(right + 60_000).toISOString() && cards.find((c) => c.id === last.cardId).due > last.reviewedAt);
    await button("پاسخ را نشان بده").click();
    await button(/خوب بود/).waitFor();
    ok("the review goes on after that", true);
    await cx.close();
  }

  // ---------- Another type while writing: each side keeps its own text, pictures and sounds ----------
  {
    const cx = await br.newContext({ viewport: { width: 390, height: 844 } });
    cx.setDefaultTimeout(8000);
    const t = await cx.newPage();
    t.on("pageerror", (e) => errs.push(`${t.url()} ${e.message}`));
    const [EN, FA, FRONT, BACK] = ["واژه یا عبارت انگلیسی", "معنی فارسی، با ویرگول جدا کن", "روی کارت", "پشت کارت"];
    const field = (l) => t.getByLabel(l, { exact: true }).filter({ visible: true }).first();
    const tap = (name) => t.getByRole("button", { name, exact: true }).filter({ visible: true }).first().click();
    const shows = async (l) => (await field(l).innerText()).trim();
    const type = async (to) => {
      await tap(/^نوع: /);
      await t.getByRole("radio", { name: to, exact: true }).click();
      await t.getByRole("radio").first().waitFor({ state: "detached" });
    };
    const add = async (l, text) => { await field(l).click(); await t.keyboard.press("End"); await t.keyboard.type(text); };
    const attach = async (l) => {
      await field(l).click();
      for (const [name, file] of [["افزودن تصویر", path.join(import.meta.dirname, "../assets/icon.png")], ["افزودن فایل صدا", { name: "a.wav", mimeType: "audio/wav", buffer: wav() }]]) {
        const n = await t.getByRole("button", { name: /^برداشتن/ }).count();
        const pick = t.waitForEvent("filechooser");
        await tap(name);
        await (await pick).setFiles(file);
        await t.waitForFunction((n) => document.querySelectorAll("[aria-label^='برداشتن']").length > n, n);
      }
    };
    const cards = () => t.evaluate(() => Object.values(JSON.parse(localStorage.getItem("lingos-mobile")).cards).map((c) => JSON.parse(c)));
    const saved = async (back) => {
      await t.waitForFunction((b) => Object.values(JSON.parse(localStorage.getItem("lingos-mobile")).cards).some((c) => JSON.parse(c).back === b), back);
      return (await cards()).find((c) => c.back === back);
    };
    const sides = (c) => c.media.map((m) => `${m.side} ${m.kind ?? "picture"}`).sort().join();
    const BOTH = "back audio,back picture,front audio,front picture";

    await t.goto(`${M}/add-word`);
    await field(EN).fill("workaround");
    await field(FA).fill("راه‌حل موقت");
    await tap("تصویر، صدا و بیشتر");
    await attach(EN);
    await attach(FA);
    await type("ساده");
    ok("word to plain card: each side shows its own text", (await shows(FRONT)) === "راه‌حل موقت" && (await shows(BACK)) === "workaround");
    await type("جای خالی");
    ok("the sentence with a blank shows the front", (await shows("جمله")) === "راه‌حل موقت");
    await type("ساده");
    await add(BACK, "s");
    await tap("افزودن کارت");
    const plain = await saved("workarounds");
    ok("word to plain card: nothing is swapped or lost", plain.front === "راه‌حل موقت" && sides(plain) === BOTH);

    await field(FRONT).fill("مهلت");
    await field(BACK).fill("deadline");
    await attach(FRONT);
    await attach(BACK);
    await type("واژه");
    ok("plain card to word: each side shows its own text", (await shows(EN)) === "deadline" && (await shows(FA)) === "مهلت");
    await add(FA, "ها");
    await tap("افزودن واژه");
    const word = await saved("deadline");
    ok("plain card to word: nothing is swapped or lost", word.front === "مهلتها" && word.source === "word" && sides(word) === BOTH);

    await t.goto(`${M}/card?id=${plain.id}`);
    await add(BACK, "!");
    await tap("ذخیرهٔ تغییر");
    const edited = await saved("workarounds!");
    ok("editing a card keeps both sides", edited.id === plain.id && edited.front === plain.front && sides(edited) === BOTH);
    await cx.close();
  }

  // ---------- The learner's own AI key, with no server ----------
  {
    const OWN = "sk-own-key-0123456789";
    const cx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
    const k = await cx.newPage();
    k.setDefaultTimeout(8000);
    k.on("pageerror", (e) => errs.push(`own key ${e.message}`));
    const said = [];
    let yes = false;
    k.on("dialog", (x) => { said.push(x.message()); return yes ? x.accept() : x.dismiss(); });
    /** Everything that leaves the phone. */
    const out = [];
    await cx.route((u) => u.origin !== M, async (r) => {
      const q = r.request();
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization" };
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      out.push({ url: q.url(), auth: q.headers().authorization, body: q.postDataBuffer()?.toString("latin1") ?? "" });
      const json = (status, body) => r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
      if (q.headers().authorization !== `Bearer ${OWN}`) return json(401, {});
      if (q.url().endsWith("/models")) return json(200, { data: ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-transcribe"].map((id) => ({ id })) });
      if (q.url().includes("anthropic.com")) return json(200, { data: [{ id: "claude-opus-5-6" }, { id: "claude-sonnet-5-6" }] });
      if (q.url().endsWith("/audio/transcriptions")) return json(200, { text: "We need more one week." });
      return json(200, { choices: [{ message: { content: JSON.stringify({ reply: "Got it. What changed?", correction: null }) } }] });
    });
    const tap = (t) => k.getByRole("button", { name: t, exact: true }).filter({ visible: true }).first().click();
    const sees = (t) => k.getByText(t).filter({ visible: true }).first().waitFor();
    const field = (l) => k.getByLabel(l, { exact: true }).filter({ visible: true }).locator("visible=true").first();
    const stored = () => k.evaluate(() => JSON.parse(localStorage.getItem("lingos-ai")));
    const pic = (name) => shots && k.waitForTimeout(400).then(() => k.screenshot({ path: path.join(shots, `m-${name}.png`) }));

    await k.goto(`${M}/talk`);
    await sees("کلید هوش مصنوعی خودت لازم است");
    await pic("own-none");
    await tap("وارد کردن کلید");
    await field("کلید API").fill("sk-wrong-key-0123456789");
    await tap("بررسی و ذخیره");
    await sees("کلید پذیرفته نشد");
    ok("a wrong key is not saved", (await stored()) === null);
    await field("کلید API").fill(OWN);
    await tap("بررسی و ذخیره");
    await sees("کلید درست بود و ذخیره شد.");
    ok("a good key is saved and never shown again", (await stored()).key === OWN && (await field("کلید API").inputValue()) === "" && !(await k.content()).includes(OWN));
    ok("checking a key sends only the key", out.length === 2 && out.every((x) => x.url === "https://api.openai.com/v1/models" && !x.body));
    await pic("own-key");

    await k.goto(`${M}/chat?partner=p-maya`);
    await field("جواب تو").fill("We need more one week.");
    await tap("ارسال");
    await sees("چیزی فرستاده نشد");
    ok("own key: a no sends nothing", out.length === 2 && said.length === 1 && said[0].includes("مستقیم") && !said[0].includes("سرور"));
    yes = true;
    await tap("ارسال");
    await sees("Got it. What changed?");
    ok("own key: the chat goes straight to the service", out.length === 3 && out[2].url === "https://api.openai.com/v1/chat/completions" && out[2].body.includes("gpt-6.2-sol"));
    await pic("own-chat");
    await k.goto(`${M}/capture`);
    await tap("با صدا بگو، فارسی");
    await k.waitForTimeout(1200);
    await tap("پایان ضبط");
    await k.waitForFunction(() => [...document.querySelectorAll("textarea,input")].some((x) => x.value === "We need more one week."));
    ok("own key: speech becomes text, asked once in all", out.length === 4 && out[3].body.includes('filename="voice.') && said.length === 2);

    await k.goto(`${M}/settings`);
    const saving = k.waitForEvent("download");
    await tap("گرفتن فایل پشتیبان");
    const f = path.join(tmp, "own.json");
    await (await saving).saveAs(f);
    ok("the key is not in the backup", !readFileSync(f, "utf8").includes(OWN));
    await tap("پس گرفتن اجازه");
    await sees("اجازه پس گرفته شد");
    ok("the yes can be taken back", (await stored()).agreed === false);
    await k.getByRole("radio", { name: /Claude/ }).click();
    await field("کلید API").fill(OWN);
    await tap("بررسی و ذخیره");
    await sees("کلید درست بود و ذخیره شد.");
    await k.setViewportSize({ width: 360, height: 740 });
    ok("the key card fits a narrow phone", await k.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await pic("own-claude");
    await k.goto(`${M}/capture`);
    const asks = said.length;
    await tap("با صدا بگو، فارسی");
    await sees("Claude صدا نمی‌گیرد");
    ok("Claude: the microphone says why and asks nothing", said.length === asks && out.every((x) => !x.url.includes("anthropic") || !x.body));
    await k.goto(`${M}/settings`);
    await tap("پاک کردن دادهٔ این گوشی");
    await sees("همه چیز از این گوشی پاک شد.");
    ok("wipe removes the key too", (await stored()) === null);
    ok("nothing else left the phone", out.every((x) => /^https:\/\/api\.(openai|anthropic)\.com\//.test(x.url)));
    await cx.close();
  }

  // ---------- A thousand words from a server that is out of reach now ----------
  const L = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  L.setDefaultTimeout(8000);
  await L.goto(M);
  await L.getByText("برنامهٔ اولیهٔ تو").waitFor();
  await L.evaluate(() => {
    const all = JSON.parse(localStorage.getItem("lingos-mobile"));
    const row = JSON.parse(all.cache.content);
    row.value.word = Array.from({ length: 1000 }, (_, i) => ({ ...row.value.word[0], id: `big-${i}`, headword: `big${i}`, fa: ["زیاد"] }));
    row.from = "server";
    all.cache.content = JSON.stringify(row);
    localStorage.setItem("lingos-mobile", JSON.stringify(all));
  });
  await L.goto(`${M}/words`);
  await L.getByText("۱۰ واژهٔ تازه برای امروز").filter({ visible: true }).waitFor();
  await L.getByText("۲۰ از ۱۰۰۰").filter({ visible: true }).waitFor();
  ok("1000 words: 20 rows, 10 to learn today", (await L.getByRole("button", { name: /^big\d+$/ }).filter({ visible: true }).count()) === 20);
  if (shots) await L.screenshot({ path: path.join(shots, "m-words-1000.png") });
  ok(`no page errors ${errs.join(" | ")}`, errs.length === 0);
} catch (e) {
  failed++;
  console.log("STOPPED", e.message.split("\n").slice(0, 8).join("\n"), e.stack.match(/run\.mjs:\d+/)?.[0]);
  const page = br?.contexts()[0]?.pages()[0];
  if (page) {
    console.log("at", page.url(), (await page.innerText("body").catch(() => "")).slice(0, 700));
    if (shots) await page.screenshot({ path: path.join(shots, "m-stopped.png") });
  }
  console.log(log().slice(-1000));
} finally {
  await br?.close();
  site.close();
  stop();
}
process.exit(failed ? 1 : 0);
