// Updates your own server, or goes back to the last version that worked. For the Compose setup.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HELP = `node scripts/update.mjs         back up, get the newest version, start it
node scripts/update.mjs back    start the version before it again`;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
function run(cmd, args, quiet = false) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: ["ignore", quiet ? "pipe" : "inherit", "inherit"] });
  if (r.error) stop(`${cmd} could not start: ${r.error.message}`);
  return { ok: r.status === 0, out: r.stdout?.toString().trim() ?? "" };
}
const must = (cmd, args, message) => run(cmd, args).ok || stop(message);
const git = (...args) => run("git", args, true).out;
const start = () => run("docker", ["compose", "up", "-d", "--build", "--wait"]).ok;

/** Versions that were healthy when an update replaced them, oldest first. Inside .git, so each copy has its own list. */
const list = path.resolve(root, git("rev-parse", "--git-path", "lingos-versions"));
const versions = () => (existsSync(list) ? readFileSync(list, "utf8").split("\n").filter(Boolean) : []);
const save = (all) => writeFileSync(list, all.map((v) => `${v}\n`).join(""));

const command = process.argv[2] ?? "update";
if (!["update", "back"].includes(command)) stop(HELP);
if (git("status", "--porcelain", "--untracked-files=no")) stop("You changed files of LingOS. Save or undo your changes first: git status");
const now = git("rev-parse", "HEAD");

if (command === "update") {
  const healthy = run("docker", ["compose", "ps", "web", "--format", "{{.Health}}"], true).out === "healthy";
  must(process.execPath, [path.join(root, "scripts/db.mjs"), "backup"], "No backup, so no update. Is the database running? docker compose up -d");
  must("git", ["checkout", "-q", "main"], "Could not change to the main branch.");
  must("git", ["pull", "-q", "--ff-only"], "Could not get the newest version.");
  // A broken version is never remembered, so a second update after a bad one keeps the good one.
  // A second update with nothing new changes nothing here either.
  if (git("rev-parse", "HEAD") !== now && (healthy || !versions().length)) save([...versions().filter((v) => v !== now), now]);
  if (!start()) stop("\nThe new version does not work. Your data is as it was.\nGo back: node scripts/update.mjs back\nReason:  docker compose logs --tail 50 web");
} else {
  const all = versions().filter((v) => v !== now);
  const to = all.at(-1);
  if (!to) stop("No earlier version is known.");
  must("git", ["checkout", "-q", to], "Could not change to the earlier version.");
  if (!start()) stop("\nThis version does not start either. Reason: docker compose logs --tail 50 web");
  save(all);
}
console.log(`\nLingOS runs version ${git("rev-parse", "--short", "HEAD")}.`);
