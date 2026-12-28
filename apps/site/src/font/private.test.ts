import { execFileSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/** First bytes of woff2, woff, OpenType, font collections and TrueType, so a renamed font is found too. */
const FONT = /^(774f4632|774f4646|4f54544f|74746366|00010000|74727565)/;

function firstBytes(file: string) {
  const bytes = Buffer.alloc(4);
  const fd = openSync(file, "r");
  readSync(fd, bytes, 0, 4, 0);
  closeSync(fd);
  return bytes.toString("hex");
}

it("no font file or font licence code is in the repository, or about to be added", () => {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" });
  const root = git("rev-parse", "--show-toplevel").trim();
  // Tracked files, and new ones that no ignore rule covers.
  const files = git("ls-files", "-zco", "--exclude-standard", "--full-name", root).split("\0").filter(Boolean)
    .filter((file) => existsSync(path.join(root, file)) && statSync(path.join(root, file)).isFile());
  expect(files).toContain("apps/site/private-font/README.md");

  expect(files.filter((file) => /\.(woff2?|ttf|otf|ttc|eot)$|fontlicense/i.test(file) || FONT.test(firstBytes(path.join(root, file))))).toEqual([]);
  expect(files.filter((file) => file.startsWith("apps/site/"))
    .filter((file) => /licen[cs]e:?\s*\([0-9a-z]{6}\)|KALAMEH_LICENCE=[0-9a-z]/i.test(readFileSync(path.join(root, file), "utf8")))).toEqual([]);

  // Where the bought font is, none of its licence text may be repeated either. Spaces and line breaks do not hide a line.
  const licence = path.join(root, "apps/site/private-font/FontLicense.txt");
  if (!existsSync(licence)) return;
  const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
  const lines = readFileSync(licence, "utf8").split(/\r?\n/).map(flat).filter((line) => line.length > 20 && /\p{L}/u.test(line));
  // A line with a code in place of the dots is the same line.
  const parts = lines.flatMap((line) => line.split("(.....)")).map((part) => part.trim()).filter((part) => part.length > 20);
  expect(parts.length).toBeGreaterThan(3);
  expect(files.filter((file) => {
    const text = flat(readFileSync(path.join(root, file), "utf8"));
    return parts.some((part) => text.includes(part));
  })).toEqual([]);
});
