// A plain file host, like the free ones: exact files, /words for words.html, 404.html for the rest. No code, no database.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

/** `host.dir` can change while it runs, like a new deploy. `host.seen` has every request. `host.missing` breaks some files. */
export async function startHost(dir, port) {
  const host = { dir, seen: [], missing: null, base: `http://localhost:${port}` };
  const isFile = (f) => existsSync(f) && statSync(f).isFile();
  const listen = async () => {
    host.server = createServer((req, res) => {
      const at = new URL(req.url, host.base).pathname;
      host.seen.push({ method: req.method, url: req.url });
      const file = path.join(host.dir, path.normalize(at));
      const found = host.missing?.test(at) ? undefined : [file, `${file.replace(/\/$/, "")}.html`, path.join(file, "index.html")].find(isFile);
      const send = found ?? path.join(host.dir, "404.html");
      res.writeHead(found ? 200 : 404, { "content-type": at === "/api/content" ? "application/json" : (TYPE[path.extname(send)] ?? "application/octet-stream") });
      res.end(readFileSync(send));
    });
    await new Promise((r) => host.server.listen(port, r));
  };
  host.start = listen;
  host.stop = () => new Promise((r) => { host.server.close(r); host.server.closeAllConnections(); });
  await listen();
  return host;
}
