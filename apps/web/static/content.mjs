// Makes static/content.json from the file that the admin panel exports. Only published items go in.
//   node static/content.mjs lingos-content-2026-12-28.json
// Without content.json, the build uses the starter content of packages/core.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const from = process.argv[2];
if (!from) throw new Error("Give the exported file.");
const dump = JSON.parse(readFileSync(from, "utf8"));
if (dump.format !== "lingos-content" || !Array.isArray(dump.items)) throw new Error("This is not a LingOS content export.");
const out = { situation: [], deck: [], word: [], intent: [], partner: [] };
for (const i of dump.items) if (i.status === "published") out[i.kind].push({ id: i.id, ...i.data });
writeFileSync(path.join(import.meta.dirname, "content.json"), `${JSON.stringify(out)}\n`);
console.log(Object.entries(out).map(([k, v]) => `${v.length} ${k}`).join(", "), `of ${dump.items.length} items.`);
