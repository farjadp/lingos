// Adds the privacy and support pages to the built site, so apps/site/out is complete and ready for a static host.
// Their text lives in apps/web and is saved by `npm run pages`. Nothing is copied by hand and nothing is published.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { builtFor } from "./serve.mjs";

const out = path.join(import.meta.dirname, "../out");
const pages = path.join(import.meta.dirname, "../../web/out");
const ALTERNATES = { privacy: ["privacy", "privacy/en"], support: ["support", "support/en"] };

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const files = (dir) => readdirSync(dir, { recursive: true }).filter((f) => statSync(path.join(dir, f)).isFile());

if (!existsSync(path.join(out, "index.html"))) fail("Build the site first: npm run build -w apps/site");
if (!existsSync(path.join(pages, "privacy/index.html"))) fail("Save the public pages first: LINGOS_CONTACT_EMAIL=... npm run pages");

// The built home page decides, so these pages always follow the settings the site was built with.
const home = readFileSync(path.join(out, "index.html"), "utf8");
const { site, base } = builtFor();
const hidden = /<meta name="robots" content="[^"]*noindex/.test(home);

for (const file of files(pages)) {
  // Its first page is a copy of support. The site has its own.
  if (file === "index.html") continue;
  const from = path.join(pages, file);
  const to = path.join(out, file);
  mkdirSync(path.dirname(to), { recursive: true });
  if (file.endsWith("/index.html")) {
    const page = path.dirname(file);
    let html = readFileSync(from, "utf8");
    const tags = [];
    if (hidden && !/<meta name="robots"/.test(html)) tags.push('<meta name="robots" content="noindex"/>');
    if (site) {
      const [fa, en] = ALTERNATES[page.split("/")[0]];
      tags.push(
        `<link rel="canonical" href="${site}/${page}/"/>`,
        `<link rel="alternate" hrefLang="fa" href="${site}/${fa}/"/>`,
        `<link rel="alternate" hrefLang="en" href="${site}/${en}/"/>`,
      );
    }
    if (!html.includes("</head>")) fail(`${file} has no head. Did the output of npm run pages change?`);
    html = html.replace("</head>", `${tags.join("")}</head>`);
    writeFileSync(to, html);
  } else {
    if (existsSync(to) && !readFileSync(to).equals(readFileSync(from))) fail(`${file} is different in apps/web and apps/site. One would replace the other.`);
    copyFileSync(from, to);
  }
}

// The bought font's licence asks for its text file, with the code, beside the fonts. The page has the code when there is one.
if (home.includes('data-font="kalameh"')) {
  const code = home.match(/\((\w{6})\)\s*\*\/@font-face/)?.[1];
  if (site && !code) fail("This site has a public address and contains Kalameh without its licence code. See private-font/README.md.");
  const text = readFileSync(path.join(import.meta.dirname, "../private-font/FontLicense.txt"), "utf8");
  writeFileSync(path.join(out, "_next/static/media/FontLicense.txt"), code ? text.replace(/\(\.{5}\)(?=\s*$)/gm, `(${code})`) : text);
}

// No link may lead to something that does not exist.
const broken = [];
for (const file of files(out).filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(path.join(out, file), "utf8");
  // A preconnect hint names a host, not a page.
  for (const [, link] of html.replace(/<link rel="preconnect"[^>]*>/g, "").matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const url = new URL(link, `http://site${base}/${file}`);
    if (url.host !== "site") continue;
    if (!url.pathname.startsWith(`${base}/`)) {
      broken.push(`${file}: ${link}`);
      continue;
    }
    const target = path.join(out, decodeURIComponent(url.pathname.slice(base.length)), url.pathname.endsWith("/") ? "index.html" : "");
    if (!existsSync(target)) broken.push(`${file}: ${link}`);
    else if (url.hash && target === path.join(out, file) && !html.includes(`id="${url.hash.slice(1)}"`)) broken.push(`${file}: ${link}`);
  }
}
if (broken.length) fail(`Broken links:\n${broken.join("\n")}`);
console.log(`The site is ready in ${path.relative(process.cwd(), out) || out}. ${hidden ? "Search engines are asked to stay away." : `Address: ${site}.`} Nothing was published.`);
