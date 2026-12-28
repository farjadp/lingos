// Shows the saved site (apps/site/out) the way a static host does. For previews and tests on this computer only.
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const out = path.join(import.meta.dirname, "../out");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".svg": "image/svg+xml", ".png": "image/png",
  ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2",
};
const kind = (file) => statSync(file, { throwIfNoEntry: false });

/** Where the built site expects to live: its full address, or null, and the path of that address. The home page knows. */
export function builtFor() {
  const site = readFileSync(path.join(out, "index.html"), "utf8").match(/<link rel="canonical" href="(https:[^"]+?)\/?"/)?.[1] ?? null;
  return { site, base: site ? new URL(site).pathname.replace(/\/$/, "") : "" };
}

/** Under a path, everything outside it is missing, as on GitHub. */
export function serve(port, base = "") {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (base && url.pathname === base) return res.writeHead(308, { Location: `${base}/` }).end();
    if (!url.pathname.startsWith(`${base}/`)) return res.writeHead(404).end("This address is outside the site.");
    let file = path.join(out, path.normalize(decodeURIComponent(url.pathname.slice(base.length))));
    if (kind(file)?.isDirectory()) {
      if (!url.pathname.endsWith("/")) return res.writeHead(308, { Location: `${url.pathname}/` }).end();
      file = path.join(file, "index.html");
    }
    const found = file.startsWith(out) && kind(file)?.isFile();
    if (!found) file = path.join(out, "404.html");
    res.writeHead(found ? 200 : 404, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", () => resolve(server)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!kind(path.join(out, "index.html"))) {
    console.error("Build the site first. See apps/site/README.md.");
    process.exit(1);
  }
  const port = Number(process.env.PORT ?? 4190);
  const { base } = builtFor();
  await serve(port, base);
  console.log(`http://localhost:${port}${base}/`);
}
