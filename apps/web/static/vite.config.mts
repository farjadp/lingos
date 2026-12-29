import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { CONTENT_KINDS, parseBundle } from "../../../packages/core/src/content";
import { DEFAULT_CONTENT } from "../../../packages/core/src/default-content";

/** The learner app as plain files, for any https address of its own. See README.md here. */

const here = (...p: string[]) => path.join(import.meta.dirname, ...p);
/** A repair that cannot wait. See "Emergency" in README.md. */
const urgent = process.env.LINGOS_URGENT === "1";
const out = path.resolve(process.env.LINGOS_STATIC_OUT || here("../build/out"));
// The build empties this folder first. A wrong address must not cost anybody their files. Only a finished build has a
// version in sw.js: the source of this app has the same file, and may hold the owner's content.json.
if (process.env.LINGOS_STATIC_OUT && existsSync(out) && readdirSync(out).length) {
  const sw = path.join(out, "sw.js");
  if (!existsSync(sw) || !/^const VERSION = "[0-9a-f]{16}";$/m.test(readFileSync(sw, "utf8"))) throw new Error(`${out} is not empty and not an earlier build. Choose an empty folder in LINGOS_STATIC_OUT.`);
}

/** Nothing but this address and the three AI services. No inline script and no inline style sheet.
 * Do not loosen it: the learner's AI key can be in this browser. */
const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  // The one exception, for style="" on an element only, never for scripts or style sheets. The card editor colours text
  // with the browser's own command (packages/core/src/richbox.ts). It writes style attributes, and Chrome refuses them without this.
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:", "media-src 'self' data: blob:", "manifest-src 'self'", "worker-src 'self'",
  "connect-src 'self' https://api.openai.com https://generativelanguage.googleapis.com https://api.anthropic.com",
  "base-uri 'none'", "form-action 'none'",
].join("; ");

/** No long cache rule for /assets/: hosts put it on a "not found" too, and the browser would remember that. sw.js keeps the files. */
const HEADERS = `/*
  Content-Security-Policy: ${POLICY}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), microphone=(self), geolocation=()
/api/content
  Content-Type: application/json; charset=utf-8
  Access-Control-Allow-Origin: *
`;

const MANIFEST = {
  id: "/", name: "LingOS", short_name: "LingOS", lang: "fa", dir: "rtl", start_url: "/", scope: "/", display: "standalone",
  description: "تمرین انگلیسی برای موقعیت‌های واقعی کار.", background_color: "#F6F5F2", theme_color: "#F6F5F2",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/app-icon.svg", sizes: "any", type: "image/svg+xml" },
  ],
};

/** The same path and shape as the server's /api/content, so the phone app can read it too. */
function content(): string {
  const file = here("content.json");
  const raw = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : DEFAULT_CONTENT;
  const good = parseBundle(raw);
  for (const k of CONTENT_KINDS) if (good[k].length !== (raw[k]?.length ?? 0)) throw new Error(`content.json has a broken "${k}" item.`);
  if (!good.situation.length && !good.word.length) throw new Error("content.json is empty.");
  return JSON.stringify(good);
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

function plainFiles(): Plugin {
  let failed = false;
  return {
    name: "lingos-static",
    enforce: "pre",
    resolveId(id, from) {
      if (/^next(\/|$)/.test(id)) this.error(`${from} imports ${id}. Learner screens use @/lib/nav.`);
    },
    transformIndexHtml: () => [
      // First in the page, so it covers everything after it. It works on hosts that ignore _headers.
      { tag: "meta", attrs: { charset: "utf-8" }, injectTo: "head-prepend" },
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: POLICY }, injectTo: "head-prepend" },
      { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" },
      { tag: "link", attrs: { rel: "icon", href: "/app-icon.svg", type: "image/svg+xml" }, injectTo: "head" },
      { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-icon.png" }, injectTo: "head" },
    ],
    generateBundle() {
      const add = (fileName: string, source: string | Uint8Array) => this.emitFile({ type: "asset", fileName, source });
      add("api/content", content());
      add("_headers", HEADERS);
      add("manifest.webmanifest", JSON.stringify(MANIFEST));
      add("apple-icon.png", readFileSync(here("../src/app/apple-icon.png")));
      add("favicon.ico", readFileSync(here("../src/app/favicon.ico")));
      for (const n of [192, 512]) add(`icon-${n}.png`, readFileSync(here(`icons/icon-${n}.png`)));
    },
    buildEnd(e) { failed = !!e; },
    closeBundle() {
      if (failed) return;
      const html = readFileSync(path.join(out, "index.html"), "utf8");
      const main = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
      if (!main) throw new Error("No main file in index.html.");
      // The app is Persian and English. Other alphabets of the fonts still work with a connection.
      const files = walk(out).map((f) => `/${path.relative(out, f).split(path.sep).join("/")}`)
        .filter((f) => !/^\/(_headers|sw\.js|favicon\.ico|api\/.*)$|\.map$|(cyrillic|greek|vietnamese)/.test(f)).sort();
      const template = readFileSync(here("sw.js"), "utf8");
      const hash = createHash("sha256").update(template).update(String(urgent));
      for (const f of files) hash.update(f).update(readFileSync(path.join(out, f)));
      const sw = template.replace("__VERSION__", hash.digest("hex").slice(0, 16)).replace("__MAIN__", main).replace('"__URGENT__"', String(urgent))
        // Hosts send /index.html to /, and a redirected answer cannot open a page.
        .replace('["__FILES__"]', JSON.stringify(files.map((f) => (f === "/index.html" ? "/" : f))));
      writeFileSync(path.join(out, "sw.js"), sw);
      if (urgent) this.warn("Urgent build: open pages will load again, and text that is not saved is lost.");
      // One page for each address, for hosts that cannot send every address to index.html.
      for (const f of walk(here("../src/app/(learner)")).filter((f) => f.endsWith(`${path.sep}page.tsx`))) {
        const route = path.relative(here("../src/app/(learner)"), path.dirname(f));
        if (!route) continue;
        mkdirSync(path.dirname(path.join(out, route)), { recursive: true });
        writeFileSync(path.join(out, `${route}.html`), html);
      }
      for (const f of ["privacy.html", "404.html"]) writeFileSync(path.join(out, f), html);
    },
  };
}

export default defineConfig({
  root: here(),
  publicDir: here("../public"),
  plugins: [plainFiles()],
  resolve: {
    alias: [
      { find: "@/lib/nav", replacement: here("nav.tsx") },
      { find: "@/lib/ai", replacement: here("ai.ts") },
      { find: "@/components/AccessKey", replacement: here("OwnKey.tsx") },
      { find: "@/components/AboutLinks", replacement: here("AboutLinks.tsx") },
      { find: /^@\//, replacement: `${here("../src")}/` },
    ],
  },
  build: {
    outDir: out, emptyOutDir: true, target: "safari17", assetsInlineLimit: 0, modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    // "use client" means nothing outside Next.js.
    rolldownOptions: { onwarn: (w, next) => w.code !== "MODULE_LEVEL_DIRECTIVE" && next(w) },
  },
});
