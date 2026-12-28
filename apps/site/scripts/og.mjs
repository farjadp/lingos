// Draws public/og.png, the picture shown with a shared link. Run by hand after changing the headline: node scripts/og.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const { resolve } = createRequire(import.meta.url);
const data = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
const font = (family, file) => `@font-face{font-family:${family};font-weight:100 900;src:url(${data(resolve(file), "font/woff2")})}`;
const site = path.join(import.meta.dirname, "..");

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<html lang="fa" dir="rtl"><style>
${font("Fa", "@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2")}
${font("En", "@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2")}
body{margin:0;height:630px;box-sizing:border-box;padding:64px 72px;display:flex;flex-direction:column;justify-content:space-between;background:#f6f5f2;color:#080808;font-family:Fa,En}
img{width:232px;align-self:flex-start}h1{margin:0;font-size:78px;line-height:1.45;font-weight:800}p{margin:0;direction:ltr;font:700 46px/1.2 En;letter-spacing:-.02em}
</style><img src="${data(path.join(site, "public/logo.svg"), "image/svg+xml")}"><h1>جلسه تمام شد.<br>جمله تازه یادت آمد.</h1><p>Is a September launch still viable?</p></html>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(site, "public/og.png") });
await browser.close();
