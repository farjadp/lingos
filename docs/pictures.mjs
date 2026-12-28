// Makes the pictures of README.md again: real screens of this code, with the made-up content of the repository.
// It starts its own server with a temporary database and a fake AI service, and changes only docs/images.
// Run `npm run build` and `npm run bundle -w apps/mobile` first. Usage: node docs/pictures.mjs
// With another installed Chromium: CHROME_PATH=<file> node docs/pictures.mjs
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { KEY, PASSWORD, startServer } from "../apps/web/e2e/server.mjs";

const root = path.join(import.meta.dirname, "..");
const out = path.join(import.meta.dirname, "images");
const dist = path.join(root, "apps/mobile/dist");
if (!existsSync(path.join(dist, "index.html"))) throw new Error("Run `npm run bundle -w apps/mobile` first.");
mkdirSync(out, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), "lingos-pictures-"));

const TYPES = { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon" };
const phoneSite = createServer((req, res) => {
  const file = path.join(dist, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const f = file.startsWith(dist) && path.extname(file) && existsSync(file) ? file : path.join(dist, "index.html");
  res.setHeader("content-type", TYPES[path.extname(f)] ?? "application/octet-stream");
  res.end(readFileSync(f));
});

const PORT = Number(process.env.PICTURES_PORT ?? 4390);
const { base: B, stop } = await startServer(PORT);
let br;
try {
  await new Promise((r) => phoneSite.listen(0, "127.0.0.1", r));
  const M = `http://127.0.0.1:${phoneSite.address().port}`;
  br = await chromium.launch({ args: ["--mute-audio"], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const open = async (width, height) => {
    const ctx = await br.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    await ctx.addInitScript(() => { SpeechSynthesis.prototype.speak = () => {}; });
    ctx.setDefaultTimeout(10000);
    const p = await ctx.newPage();
    p.on("dialog", (d) => d.accept());
    return p;
  };
  /** One screen as it is, without a focus ring or a mouse over a button. */
  const screen = async (p, name) => {
    await p.mouse.move(0, 0);
    await p.evaluate(() => document.activeElement?.blur?.());
    await p.waitForTimeout(800);
    await p.screenshot({ path: path.join(work, `${name}.png`) });
  };

  // ---------- Admin: the ready-made work pack, published ----------
  const a = await open(1100, 800);
  await a.goto(`${B}/admin/login`);
  await a.fill("#password", PASSWORD);
  await a.click("button:has-text('ورود')");
  await a.waitForSelector("h1:has-text('نمای کلی')");
  await a.goto(`${B}/admin/transfer`);
  await a.setInputFiles("input[type=file]", path.join(root, "content/work-pack.json"));
  await a.click("button:has-text('وارد کردن')");
  await a.waitForSelector("text=وارد شد.");
  for (const kind of ["word", "situation"]) {
    // Two pages of words stay drafts, so the admin picture shows both states.
    for (let i = 0; i < (kind === "word" ? 3 : 1); i++) {
      await a.goto(`${B}/admin/content/${kind}?status=draft`);
      await a.getByLabel("انتخاب همهٔ این صفحه").check();
      await a.locator(".savebar").getByText("انتشار", { exact: true }).click();
      await a.locator(".savebar").waitFor({ state: "detached" });
    }
  }
  await a.goto(`${B}/admin/ai`);
  await a.click("text=گرفتن فهرست مدل‌ها");
  for (const k of ["chat", "analysis", "vision"]) await a.selectOption(`select#${k}-m`, "test-model");
  await a.check("input[type=checkbox]");
  await a.click(".savebar button");
  await a.waitForSelector("text=ذخیره شد");
  await a.goto(`${B}/admin`);
  await screen(a, "admin");

  // ---------- Learner, web ----------
  const p = await open(1100, 800);
  await p.goto(`${B}/`);
  await p.waitForSelector(".steps");
  await screen(p, "today");

  await p.goto(`${B}/words`);
  await p.fill("#q", "viable");
  await p.locator(".fold-body").first().waitFor();
  await screen(p, "words");

  await p.goto(`${B}/practice/run?id=${await firstExercise(p)}`);
  await p.fill("#answer", "September is hard because test need more time.");
  await p.click("text=ثبت پاسخ");
  await p.waitForSelector("#rewrite");
  await p.click("text=نمونه را نشان بده");
  await p.waitForSelector("text=October 14");
  await p.fill("#rewrite", "September is tight. Could we aim for October 14 instead?");
  await p.evaluate(() => scrollTo(0, 0));
  await screen(p, "practice");

  await p.goto(`${B}/review`);
  await p.click("text=پاسخ را نشان بده");
  await p.waitForSelector(".grade");
  await screen(p, "review");

  // ---------- Phone ----------
  const m = await open(390, 844);
  const btn = (t) => m.getByRole("button", { name: t, exact: true }).filter({ visible: true }).first();
  const see = (t) => m.getByText(t).filter({ visible: true }).first().waitFor();
  const box = (l) => m.getByLabel(l, { exact: true }).filter({ visible: true }).locator("visible=true").first();
  await m.goto(`${M}/`);
  await see("هفت روز پیش رو");
  await screen(m, "phone-today");
  await m.goto(`${M}/practice`);
  await btn("شروع").click();
  await box("پاسخ تو").fill("September is hard because test need more time.");
  await screen(m, "phone-practice");
  await m.goto(`${M}/review`);
  await btn("پاسخ را نشان بده").waitFor();
  await m.waitForTimeout(500); // A new button ignores a very quick tap on purpose.
  await btn("پاسخ را نشان بده").click();
  await m.getByRole("button", { name: /خوب/ }).waitFor();
  await screen(m, "phone-review");
  await m.goto(`${M}/settings`);
  await box("نشانی سرور").fill(`localhost:${PORT}`);
  await box("کلید دسترسی").fill(KEY);
  await btn("ذخیره و وصل شدن").click();
  await see("وصل شد و محتوای تازه آمد.");
  await m.goto(`${M}/chat?partner=p-aisha`);
  await box("جواب تو").fill("We need more one week.");
  await btn("ارسال").click();
  await see("Got it. What changed?");
  await screen(m, "phone-chat");

  // ---------- Frames ----------
  const modules = path.join(root, "node_modules/@fontsource-variable");
  const font = (pkg, file) => pathToFileURL(path.join(modules, pkg, "files", file)).href;
  copyFileSync(path.join(root, "apps/web/public/logo.svg"), path.join(work, "logo.svg"));
  const CSS = `
    @font-face { font-family: Inter; font-weight: 100 900; src: url(${font("inter", "inter-latin-wght-normal.woff2")}); }
    @font-face { font-family: Vazirmatn; font-weight: 100 900; src: url(${font("vazirmatn", "vazirmatn-arabic-wght-normal.woff2")}); }
    * { box-sizing: border-box; margin: 0; }
    body { background: transparent; font-family: Inter, Vazirmatn, sans-serif; color: #080808; }
    #pic { position: relative; overflow: hidden; }
    .window { border-radius: 16px; overflow: hidden; border: 2px solid #8f8c85; background: #fff; }
    .bar { height: 36px; background: #e2dfd8; display: flex; gap: 8px; align-items: center; padding: 0 16px; }
    .bar i { width: 11px; height: 11px; border-radius: 50%; background: #aaa69d; }
    .window img, .phone img { display: block; width: 100%; }
    .phone { border-radius: 60px; padding: 12px; background: #080808; border: 2px solid #8f8c85; }
    .phone img { border-radius: 46px; }`;
  const windowOf = (name, style = "") => `<div class="window" style="${style}"><div class="bar"><i></i><i></i><i></i></div><img src="${name}.png"></div>`;
  const phoneOf = (name, style = "") => `<div class="phone" style="${style}"><img src="${name}.png"></div>`;

  const f = await (await br.newContext({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 1 })).newPage();
  const picture = async (html, css = "") => {
    writeFileSync(path.join(work, "frame.html"), `<!doctype html><meta charset="utf-8"><style>${CSS}${css}</style><div id="pic">${html}</div>`);
    await f.goto(pathToFileURL(path.join(work, "frame.html")).href);
    await f.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });
    return f.locator("#pic").screenshot({ omitBackground: true });
  };
  /** The browser makes the small WebP file, so no image package is needed. */
  const webp = async (png, name, quality = 0.86) => {
    const data = await f.evaluate(async ([b64, q]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/webp", q).split(",")[1];
    }, [png.toString("base64"), quality]);
    const file = Buffer.from(data, "base64");
    writeFileSync(path.join(out, name), file);
    console.log(`${name} ${Math.round(file.length / 1024)} KB`);
  };

  for (const n of ["today", "practice", "review", "words", "admin"]) await webp(await picture(windowOf(n), "#pic { width: 1280px; }"), `web-${n}.webp`);
  for (const n of ["today", "practice", "review", "chat"]) await webp(await picture(phoneOf(`phone-${n}`), "#pic { width: 520px; }"), `phone-${n}.webp`);

  const hero = (bg) => [
    windowOf("today", "position:absolute;left:72px;top:72px;width:1130px") + phoneOf("phone-chat", "position:absolute;right:72px;top:132px;width:372px"),
    `#pic { width: 1600px; height: 1000px; background: ${bg}; border-radius: 32px; }`,
  ];
  await webp(await picture(...hero("#e9e6df")), "hero-light.webp");
  await webp(await picture(...hero("#1b1a18")), "hero-dark.webp");

  // The mark, and the same mark with white letters for dark pages.
  const logo = readFileSync(path.join(root, "apps/web/public/logo.svg"), "utf8");
  writeFileSync(path.join(out, "logo-light.svg"), logo);
  writeFileSync(path.join(out, "logo-dark.svg"), logo.replaceAll("#080808", "#F6F5F2"));

  // The picture that GitHub shows when someone shares the link: 1280 × 640, PNG.
  const social = await picture(`
    <img src="logo.svg" style="position:absolute;left:80px;top:96px;width:400px">
    <p style="position:absolute;left:80px;top:248px;width:600px;font-size:46px;line-height:1.25;font-weight:700;letter-spacing:-.02em;text-wrap:balance">English practice from real work moments, for Persian speakers</p>
    <p dir="rtl" lang="fa" style="position:absolute;left:80px;top:452px;width:600px;text-align:left;font-size:32px;line-height:1.7;color:#5f5d58">تمرین انگلیسی از لحظه‌های واقعی کار</p>
    ${phoneOf("phone-chat", "position:absolute;left:940px;top:140px;width:300px;border-radius:50px;padding:10px")}
    ${phoneOf("phone-today", "position:absolute;left:730px;top:72px;width:300px;border-radius:50px;padding:10px")}`,
  "#pic { width: 1280px; height: 640px; background: #f6f5f2; } .phone img { border-radius: 38px; }");
  writeFileSync(path.join(out, "social-preview.png"), social);
  console.log(`social-preview.png ${Math.round(social.length / 1024)} KB`);
} finally {
  await br?.close();
  phoneSite.close();
  stop();
  rmSync(work, { recursive: true, force: true });
}

/** The exercise of the ready-made situation about the launch date, from the data in this browser. */
async function firstExercise(p) {
  const id = await p.evaluate(() => new Promise((r) => {
    const q = indexedDB.open("lingos");
    q.onsuccess = () => {
      const all = q.result.transaction("exercises").objectStore("exercises").getAll();
      all.onsuccess = () => { q.result.close(); r(all.result.find((e) => e.kind === "base" && e.question.includes("September launch"))?.id); };
    };
  }));
  if (!id) throw new Error("The launch date exercise is missing.");
  return id;
}
