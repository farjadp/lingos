import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

/** First bytes of woff2, woff, OpenType, font collections and TrueType, so a renamed font is found too. */
const FONT = /^(774f4632|774f4646|4f54544f|74746366|00010000|74727565)/;
const NAME = /\.(woff2?|ttf|otf|ttc|eot)$|fontlicense/i;
/** Zip and tar keep the names of their files readable. */
const NAME_INSIDE = /\.(woff2?|ttf|otf|ttc|eot)|fontlicense/i;
/** 000000 is the made-up code of the tests. */
const CODE = /licen[cs]e:?\s*\((?!000000)[0-9a-z]{6}\)|KALAMEH_LICENCE["']?\s*[:=]\s*["'`]?(?!000000)[0-9a-z]{6}(?![0-9a-z])/i;

const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
const start = (bytes: Buffer) => bytes.subarray(0, 4).toString("hex");

/** What must not be public in this file, or null. */
function leak(name: string, bytes: Buffer, secrets: { code?: string; text?: string[] } = {}): string | null {
  if (NAME.test(name) || FONT.test(start(bytes))) return "font";
  if (start(bytes) === "504b0304" && NAME_INSIDE.test(bytes.toString("latin1"))) return "archive";
  if (start(bytes).startsWith("1f8b")) {
    const inside = gunzipSync(bytes);
    if (FONT.test(start(inside)) || NAME_INSIDE.test(inside.toString("latin1"))) return "archive";
  }
  const text = bytes.toString("utf8");
  if (CODE.test(text) || (secrets.code && text.includes(secrets.code))) return "code";
  if (secrets.text?.length && secrets.text.some((part) => flat(text).includes(part))) return "licence text";
  return null;
}

describe("the bought font stays out of this public repository", () => {
  it("recognises the likely accidents", () => {
    const font = Buffer.from("wOF2 and more");
    const zip = (name: string) => Buffer.concat([Buffer.from("504b0304", "hex"), Buffer.from(`....${name}PK`)]);
    expect(leak("a.woff2", Buffer.from(""))).toBe("font");
    expect(leak("FontLicense.txt", Buffer.from(""))).toBe("font");
    expect(leak("a.bin", font)).toBe("font");
    expect(leak("a.zip", zip("Any-Bold.woff2"))).toBe("archive");
    expect(leak("a.zip", zip("notes.txt"))).toBeNull();
    expect(leak("a.gz", gzipSync(font))).toBe("archive");
    expect(leak("a.tgz", gzipSync("fonts/Any-Bold.ttf\0\0"))).toBe("archive");
    expect(leak("a.gz", gzipSync("notes"))).toBeNull();

    // Put together here, so that this file does not hold a code itself.
    const code = ["12ab", "34"].join("");
    for (const line of [`KALAMEH_LICENCE=${code}`, `KALAMEH_LICENCE="${code}" npm run site`, `KALAMEH_LICENCE: '${code}'`, `"KALAMEH_LICENCE": "${code}"`, `under the license: (${code})`])
      expect(leak("ci.yml", Buffer.from(line)), line).toBe("code");
    for (const line of ["KALAMEH_LICENCE=", "KALAMEH_LICENCE: ${{ secrets.KALAMEH_LICENCE }}", 'KALAMEH_LICENCE: ""'])
      expect(leak("ci.yml", Buffer.from(line)), line).toBeNull();
    expect(leak("a.md", Buffer.from(`Ours is ${code}.`), { code })).toBe("code");
    expect(leak("a.md", Buffer.from("One  line\nof the text"), { text: ["one line of the text"] })).toBe("licence text");
  });

  it("finds none in the index of Git, in changed files or in new ones", () => {
    const git = (args: string[], input?: string) => execFileSync("git", args, { cwd: import.meta.dirname, input, maxBuffer: 1024 ** 3 });
    const list = (...args: string[]) => git(args).toString().split("\0").filter(Boolean);
    const root = git(["rev-parse", "--show-toplevel"]).toString().trim();
    const files: [string, Buffer][] = [];

    // What is tracked or staged, as Git has it. The file itself may be gone from the folder.
    const index = list("ls-files", "-zs", "--full-name", root).map((line) => line.match(/^(\d+) (\w+) \d\t([^]*)$/)!).filter(([, mode]) => mode !== "160000");
    const all = git(["cat-file", "--batch"], index.map(([, , id]) => `${id}\n`).join(""));
    let at = 0;
    for (const [, , , name] of index) {
      const line = all.indexOf(10, at);
      const size = Number(all.toString("utf8", at, line).split(" ")[2]);
      files.push([name, all.subarray(line + 1, line + 1 + size)]);
      at = line + 2 + size;
    }
    // Changes that are not staged, and new files that no ignore rule covers.
    for (const name of new Set(list("ls-files", "-zmo", "--exclude-standard", "--full-name", root))) {
      const file = path.join(root, name);
      if (existsSync(file) && statSync(file).isFile()) files.push([name, readFileSync(file)]);
    }
    expect(files.map(([name]) => name)).toContain("apps/site/private-font/README.md");

    const site = path.join(root, "apps/site");
    const read = (file: string) => (existsSync(path.join(site, file)) ? readFileSync(path.join(site, file), "utf8") : "");
    const code = read(".env.local").match(/^KALAMEH_LICENCE=["']?([0-9a-z]{6})\b/im)?.[1];
    // A line with a code in place of the dots is the same line. Short ones, such as the seller's address, may be named.
    const text = read("private-font/FontLicense.txt").split(/\r?\n/).flatMap((line) => flat(line).split("(.....)"))
      .map((part) => part.trim()).filter((part) => part.length > 20 && /\p{L}/u.test(part));

    expect(files.map(([name, bytes]) => [name, leak(name, bytes, { code, text })]).filter(([, found]) => found)).toEqual([]);
  });
});
