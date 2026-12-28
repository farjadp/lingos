// Shows the saved site (apps/site/out) the way a static host does. For previews and tests on this computer only.
import { createReadStream, statSync } from "node:fs";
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

export function serve(port) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    let file = path.join(out, path.normalize(decodeURIComponent(url.pathname)));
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
  await serve(port);
  console.log(`http://localhost:${port}`);
}
