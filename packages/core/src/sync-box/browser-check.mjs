/**
 * Runs the fixed values in real browsers. By hand, from the repository root:
 *   node packages/core/src/sync-box/browser-check.mjs [chromium firefox webkit]
 * Uses the browsers that Playwright has installed, or one other program named in BROWSER_PATH.
 */
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import * as playwright from "playwright";
import { rolldown } from "rolldown";

const bundle = await rolldown({ input: fileURLToPath(new URL("index.ts", import.meta.url)) });
const { code } = (await bundle.generate({ format: "esm" })).output[0];
const server = createServer((req, res) => {
  const js = req.url === "/box.js";
  res.setHeader("content-type", js ? "text/javascript" : "text/html").end(js ? code : "<!doctype html>");
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const { port } = server.address();

let bad = 0;
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ["chromium"]) {
  const browser = await playwright[name].launch({ executablePath: process.env.BROWSER_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    const failed = await page.evaluate(async () => {
      const box = await import("/box.js");
      return box.checkVectors(box.webCrypto());
    });
    console.log(name, browser.version(), failed.length ? `FAILED: ${failed.join(", ")}` : "all fixed values pass");
    bad += failed.length;
  } finally {
    await browser.close();
  }
}
server.close();
process.exitCode = bad ? 1 : 0;
