// Saves the public pages (privacy and support) as plain files in apps/web/out, for a static host.
// No server, database, admin panel or key goes with them. Build first, then:
//   LINGOS_CONTACT_EMAIL=... npm run pages
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const web = path.join(import.meta.dirname, "..");
const out = path.join(web, "out");
const PORT = Number(process.env.PAGES_PORT ?? 4182);
const BASE = `http://127.0.0.1:${PORT}`;
const PAGES = ["privacy", "privacy/en", "support", "support/en"];
const email = process.env.LINGOS_CONTACT_EMAIL?.trim() ?? "";

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!email) fail("Set LINGOS_CONTACT_EMAIL first. It will be public on the pages.");
if (!existsSync(path.join(web, ".next/BUILD_ID"))) fail("Run npm run build:server first.");
if (await fetch(BASE).then(() => true, () => false)) fail(`Port ${PORT} is in use. Set PAGES_PORT.`);

const tmp = mkdtempSync(path.join(tmpdir(), "lingos-pages-"));
const server = spawn(process.execPath, [new URL(import.meta.resolve("next/dist/bin/next")).pathname, "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  cwd: web,
  // These pages need no database. If something opens one, it is a temporary one.
  env: { ...process.env, NODE_ENV: "production", DATABASE_URL: "", LINGOS_DATA_DIR: path.join(tmp, "db"), LINGOS_OPERATOR_NAME: process.env.LINGOS_OPERATOR_NAME ?? "" },
  stdio: "ignore",
});

/** Makes one page work with no scripts and under any path, such as /lingos/ on GitHub Pages. */
function plain(html, page) {
  const up = "../".repeat(page ? page.split("/").length : 0);
  if (page.endsWith("/en")) html = html.replace('<html lang="fa" dir="rtl"', '<html lang="en" dir="ltr"');
  return html
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace(/<link\b[^>]*>/g, (tag) => (/rel="(stylesheet|icon|apple-touch-icon)"/.test(tag) ? tag : ""))
    .replace(/(href|src)="\/(?!\/)([^"]*)"/g, (_, name, to) => `${name}="${up}${PAGES.includes(to) ? `${to}/` : to.split("?")[0]}"`);
}

try {
  for (let i = 0; !(await fetch(`${BASE}/privacy`).then((r) => r.ok, () => false)); i++) {
    if (i > 100 || server.exitCode !== null) throw new Error("The server did not start.");
    await new Promise((r) => setTimeout(r, 200));
  }
  rmSync(out, { recursive: true, force: true });
  const save = (file, body) => {
    mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    writeFileSync(path.join(out, file), body);
  };
  const assets = new Set();
  for (const page of PAGES) {
    const response = await fetch(`${BASE}/${page}`);
    const raw = await response.text();
    if (!response.ok || !raw.includes(`mailto:${email}`)) throw new Error(`/${page} has no contact address. Is LINGOS_CONTACT_EMAIL correct?`);
    const html = plain(raw, page);
    save(`${page}/index.html`, html);
    for (const [, to] of html.matchAll(/(?:href|src)="(?:\.\.\/)+([^"]+\.[a-z0-9]+)"/g)) assets.add(to);
    // The address with no path shows support too, not an error.
    if (page === "support/en") save("index.html", html.replaceAll('="../../', '="'));
  }
  for (const file of assets) {
    const response = await fetch(`${BASE}/${file}`);
    if (!response.ok) throw new Error(`${file} is missing.`);
    save(file, Buffer.from(await response.arrayBuffer()));
    if (!file.endsWith(".css")) continue;
    for (const [, to] of readFileSync(path.join(out, file), "utf8").matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      if (to.startsWith("data:")) continue;
      const from = new URL(to, `${BASE}/${file}`).pathname.slice(1);
      // Relative, so it also works under a path.
      if (to.startsWith("/")) throw new Error(`${file} uses a full path: ${to}`);
      mkdirSync(path.dirname(path.join(out, from)), { recursive: true });
      copyFileSync(path.join(web, from.replace(/^_next/, ".next")), path.join(out, from));
    }
  }
  save(".nojekyll", ""); // GitHub Pages leaves out folders such as _next without this file.
  console.log(`Saved ${PAGES.length} pages in ${path.relative(process.cwd(), out) || out}. Nothing was published.`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
