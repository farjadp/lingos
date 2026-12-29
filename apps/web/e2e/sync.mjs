// Two browser profiles with the static build, and the learner's own server in Cloudflare's runtime on this computer.
// Run `npm run build` first. Usage: node e2e/sync.mjs [--shots=folder]
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare, Response as FileResponse } from "miniflare";
import { chromium } from "playwright";
import { startHost } from "./static-host.mjs";
import { watch } from "./watch.mjs";

const here = (...p) => path.join(import.meta.dirname, ...p);
const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const tmp = mkdtempSync(path.join(tmpdir(), "lingos-sync-"));
const port = Number(process.env.E2E_PORT ?? 4187);
let failed = 0;
const seen = watch(() => rmSync(tmp, { recursive: true, force: true }));
const ok = (name, cond, more = "") => {
  seen(name);
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : ` ${more}`}`);
  if (!cond) failed++;
};
const until = async (f, seconds = 25) => {
  for (let i = 0; i < seconds * 5; i++) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};

const bundle = async (entry, external = []) =>
  (await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", target: "es2022", external })).outputFiles[0].text;
writeFileSync(path.join(tmp, "core.mjs"), await bundle(here("../../../packages/core/src/index.ts")));
const { newCode, newFsrsState, SYNC_TEXT: T, webCrypto } = await import(pathToFileURL(path.join(tmp, "core.mjs")).href);
const setup = newCode(webCrypto(), "setup").text;

const files = await startHost(here("../build/out"), port + 1);
const mf = new Miniflare({
  ...convertV4MiniflareOptions({
    modules: true, script: await bundle(here("../../server/src/index.ts"), ["cloudflare:workers"]), compatibilityDate: "2026-12-01", host: "127.0.0.1", port,
    bindings: { SETUP_CODE: setup }, durableObjects: { VAULT: { className: "Vault", useSQLite: true } },
    serviceBindings: { ASSETS: async (req) => {
      const at = new URL(req.url), r = await fetch(files.base + at.pathname + at.search);
      return new FileResponse(await r.arrayBuffer(), { status: r.status, headers: Object.fromEntries(r.headers) });
    } },
  }),
  resourcePersistencePath: path.join(tmp, "server"),
});
await mf.ready;
const B = `http://localhost:${port}`;
const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

const errs = [], devices = [];
/** A device: one browser profile with one window. */
async function device(name) {
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  ctx.setDefaultTimeout(30_000);
  // The save window does not open without a screen. Then the app uses a download.
  await ctx.addInitScript(() => { delete window.showSaveFilePicker; });
  const d = { name, ctx, asked: [], logs: [] };
  devices.push(d);
  ctx.on("request", (r) => { if (r.url().includes("/api/sync/")) d.asked.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  ctx.on("console", (m) => { d.logs.push(m.text()); if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`${name} ${m.text()}`); });
  ctx.on("weberror", (e) => errs.push(`${name} ${e.error().message}`));
  d.p = await ctx.newPage();
  d.open = async (at = "/settings/sync") => { await d.p.goto(B + at); await d.p.locator("main h1, main h2, main button").first().waitFor(); };
  d.press = (label) => d.p.getByRole("button", { name: label, exact: true }).click();
  d.yes = () => d.p.locator("dialog .btn").nth(1).click();
  /** Every table of a database, or with `put` some rows more. */
  d.db = (db = "lingos", put) => d.p.evaluate(([db, put]) => new Promise((done, fail) => {
    const q = indexedDB.open(db);
    q.onerror = fail;
    q.onsuccess = () => {
      const names = put ? Object.keys(put) : [...q.result.objectStoreNames], out = {}, t = q.result.transaction(names, "readwrite");
      for (const n of names) {
        if (put) put[n].forEach((r) => t.objectStore(n).put(r));
        else t.objectStore(n).getAll().onsuccess = (e) => { out[n] = e.target.result; };
      }
      t.onerror = fail;
      t.oncomplete = () => { q.result.close(); done(out); };
    };
  }), [db, put]);
  d.fits = () => d.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  d.shot = async (n) => { if (shots) await d.p.screenshot({ path: path.join(shots, `${n}.png`), fullPage: true }); };
  d.sync = async () => {
    const before = (await d.db()).sync[0]?.value.lastSynced;
    await d.press(T.sync.now);
    return until(async () => (await d.db()).sync[0]?.value.lastSynced !== before);
  };
  await d.open("/");
  await until(async () => (await d.db()).cards.length > 0);
  return d;
}
const connect = async (d, way, code, name) => {
  await d.open();
  if (way) await d.press(way);
  await d.p.fill("#sync-code", code);
  await d.p.fill("#sync-name", name);
  await d.press(T.connect.submit);
};

const at = "2026-12-01T10:00:00.000Z";
const card = (id, front) => ({ id, deckId: "d1", front, back: `${front} back`, source: "manual", createdAt: at, due: at, fsrs: newFsrsState(new Date(at)) });
const PICTURE = "00000000-0000-4000-9000-000000000001";
const DATA = `data:image/png;base64,${readFileSync(here("../static/icons/icon-192.png")).toString("base64")}`;

try {
  const a = await device("a"), b = await device("b");
  await a.open();
  await a.p.waitForTimeout(1000);
  ok("nothing goes to the server before the learner connects", !a.asked.length && !b.asked.length, a.asked.join());
  await a.shot("connect");

  await connect(a, T.connect.first, setup.replace(/^./, (c) => (c === "A" ? "B" : "A")), "مک");
  ok("a typing error is named before anything is sent", await a.p.getByText("گروه ۱ کد").waitFor().then(() => true, () => false) && !a.asked.length);
  await a.p.fill("#sync-code", setup);
  await a.press(T.connect.submit);
  const question = await a.p.locator("#ask-text").innerText();
  ok("the question names the address and what goes there", question.includes(B) && question.includes("پاسخ‌ها") && !a.asked.length);
  await a.yes();
  const paper = await a.p.getByRole("group", { name: T.recovery.title }).innerText();
  ok("the first device gets a recovery code", /^([0-9A-Z]{6}-){4}[0-9A-Z]{6}$/.test(paper));
  ok("the screen fits a phone", await a.fits());
  await a.shot("recovery");
  await a.press(T.recovery.written);
  await a.yes();
  ok("the code is gone once it is written down", await a.p.getByText(paper).waitFor({ state: "detached" }).then(() => true, () => false));

  // A card with a picture, and a review.
  await a.db("lingos", { decks: [{ id: "d1", name: "کارت‌های آزمون", createdAt: at }], cards: [{ ...card("00000000-0000-4000-8000-000000000001", "deadline"), media: [{ id: PICTURE, side: "front" }] }, card("00000000-0000-4000-8000-000000000002", "workaround")], media: [{ id: PICTURE, data: DATA }] });
  await a.open("/review");
  await a.press("پاسخ را نشان بده");
  await a.p.locator(".grade").nth(2).click();
  await until(async () => (await a.db()).reviews.length === 1);
  await a.open();
  await a.sync();

  await a.press(T.devices.add);
  const code = await a.p.getByRole("group", { name: T.connect.code }).innerText();
  ok("a code and its picture for another device", !!code && (await a.p.getByRole("img", { name: T.devices.qrLabel }).isVisible()) && (await a.fits()));
  await a.shot("invite");
  await connect(b, "", `lingos://connect?to=${encodeURIComponent("https://example.com")}&code=${code}`, "گوشی");
  ok("a link of another server is refused here, and nothing is sent", await b.p.getByText("example.com").waitFor().then(() => true, () => false) && !b.asked.length);
  await b.p.fill("#sync-code", `lingos://connect?to=${encodeURIComponent(B)}&code=${code}`);
  await b.press(T.connect.submit);
  await b.yes();
  const got = async (d, f) => until(async () => f(await d.db()));
  ok("the other device gets the card, the review and the picture", await got(b, (x) => x.cards.some((c) => c.front === "deadline") && x.reviews.length === 1 && x.media[0]?.data === DATA));

  await b.db("lingos", { cards: [card("00000000-0000-4000-8000-000000000003", "from b")] });
  await b.open("/decks");
  await b.p.locator(".fold-head", { hasText: "کارت‌های آزمون" }).click();
  await b.press("حذف کارت workaround back");
  await b.yes();
  await until(async () => !(await b.db()).cards.some((c) => c.front === "workaround"));
  await b.open();
  await b.sync();
  await a.open();
  ok("a card and a delete come back the other way, by opening the app", await got(a, (x) => x.cards.some((c) => c.front === "from b") && !x.cards.some((c) => c.front === "workaround")));
  ok("and the ready-made cards are still there on both", (await a.db()).cards.filter((c) => c.source === "sample").length === 3 && (await a.db()).cards.length === (await b.db()).cards.length, `${(await a.db()).cards.length} ${(await b.db()).cards.length}`);

  // Without a button.
  await a.open("/settings");
  await a.p.locator(".chip[aria-pressed=false]").first().click();
  const want = (await a.db()).meta.find((m) => m.key === "newPerDay").value;
  const before = a.asked.length;
  await a.p.waitForTimeout(3000);
  const early = a.asked.length !== before;
  ok("a change waits a short time and then goes by itself", !early && await until(async () => a.asked.slice(before).some((r) => r.startsWith("PUT /api/sync/v1/packages")), 45));
  await b.sync();
  ok("and arrives", await got(b, (x) => x.meta.find((m) => m.key === "newPerDay")?.value === want));

  // Offline and back.
  await b.ctx.setOffline(true);
  await b.db("lingos", { cards: [card("00000000-0000-4000-8000-000000000004", "offline")] });
  await b.press(T.sync.now);
  ok("without a connection it says so and the work stays", await b.p.getByText("به سرور نرسید").waitFor().then(() => true, () => false) && (await b.db()).cards.some((c) => c.front === "offline"));
  await b.shot("offline");
  await b.ctx.setOffline(false);
  await until(async () => !(await b.p.getByText("به سرور نرسید").count()));
  await a.open();
  ok("with a connection it goes on by itself", await got(a, (x) => x.cards.some((c) => c.front === "offline")));

  // The backup file has no secret in it. The same search finds each one where it is kept.
  await a.press(T.recovery.makeNew);
  await a.yes();
  await a.p.getByRole("group", { name: T.recovery.title }).waitFor();
  const kept = (await a.db("lingos-sync")).secret[0].text, secret = JSON.parse(kept);
  const forms = (text, bytes = Buffer.from(text, "base64url")) => [text, bytes.toString("base64").replace(/=+$/, ""), bytes.toString("base64url"), bytes.toString("hex"), bytes.toString("hex").toUpperCase(), [...bytes].join()];
  const names = { key: forms(secret.on.key), token: forms(secret.on.token), code: [...forms(secret.code, Buffer.from(secret.code)), secret.code.replaceAll("-", "")] };
  const find = (text) => Object.keys(names).filter((n) => names[n].some((f) => text.includes(f) || text.replace(/\s/g, "").includes(f)));
  await a.open("/settings");
  const down = a.p.waitForEvent("download");
  await a.p.getByRole("button", { name: "گرفتن فایل پشتیبان" }).click();
  const file = await (await down).path(), backup = readFileSync(file, "utf8");
  await a.yes();
  ok("a backup has the cards, and no key, token or recovery code", backup.includes("deadline") && !find(backup).length && !backup.includes('"sync"'), find(backup).join());
  ok("the same search finds all three where they are kept", find(kept).length === 3, find(kept).join());
  const rest = JSON.stringify([await a.db(), await a.p.evaluate(() => [{ ...localStorage }, { ...sessionStorage }, location.href])]) + a.logs.join();
  ok("and in no table, storage, address or log", !find(rest).length, find(rest).join());

  // A file while connected is joined, not put in the place of everything.
  const older = JSON.parse(backup);
  older.data.cards = [card("00000000-0000-4000-8000-000000000005", "from a file")];
  older.data.reviews = [];
  writeFileSync(path.join(tmp, "older.json"), JSON.stringify(older));
  await a.p.setInputFiles("input[type=file]", path.join(tmp, "older.json"));
  await a.yes();
  ok("a backup file is joined while connected", await a.p.getByText(T.backup.done).waitFor().then(() => true, () => false)
    && (await a.db()).cards.some((c) => c.front === "from a file") && (await a.db()).cards.some((c) => c.front === "deadline"));

  // A removed device keeps its data.
  await a.open();
  await a.press(`${T.devices.remove} گوشی`);
  await a.yes();
  await a.p.getByText(T.devices.removed).waitFor();
  await b.press(T.sync.now);
  ok("a removed device says so and keeps everything", await b.p.getByText(T.disconnect.removedTitle).waitFor().then(() => true, () => false)
    && (await b.db()).cards.some((c) => c.front === "deadline") && !(await b.db("lingos-sync")).secret.length);
  await b.shot("removed");

  // "Delete everything" leaves first, so nothing is deleted anywhere else.
  await a.press(T.devices.add);
  const again = await a.p.getByRole("group", { name: T.connect.code }).innerText();
  await connect(b, "", again, "گوشی");
  await b.yes();
  await b.p.getByRole("button", { name: T.sync.now, exact: true }).waitFor();
  await until(async () => (await b.db()).sync[0]?.value.lastSynced);
  await b.open("/settings");
  await b.p.getByRole("button", { name: "پاک کردن دادهٔ این مرورگر" }).click();
  await b.yes();
  await b.p.getByText("همه چیز از این مرورگر پاک شد.").waitFor();
  const empty = await b.db();
  ok("deleting everything also deletes what sync kept", !empty.cards.length && !empty.sync.length && !(await b.db("lingos-sync")).secret.length);
  await a.open();
  await a.sync();
  ok("and deletes nothing on the other device", (await a.db()).cards.some((c) => c.front === "deadline") && await a.p.getByText(T.devices.current).waitFor().then(() => true, () => false) && !(await a.p.getByText("گوشی", { exact: true }).count()));
  await a.shot("connected");
  ok("no errors on the way", !errs.length, [...new Set(errs)].join("\n"));
} catch (e) {
  console.error(e);
  // What each device showed. Only test data is in here.
  for (const d of devices) console.error(`--- ${d.name}: ${await d.p.locator("main").innerText({ timeout: 2000 }).catch(() => "")}\n${d.asked.slice(-5).join("\n")}`);
  failed++;
} finally {
  await br.close();
  await mf.dispose();
  await files.stop();
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) { console.error(`${failed} failed.`); console.error([...new Set(errs)].slice(0, 10).join("\n")); }
process.exit(failed ? 1 : 0);
