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

/** Versions that started and were healthy, newest last. Inside .git, so each copy has its own list. */
const list = path.resolve(root, git("rev-parse", "--git-path", "lingos-versions"));
const versions = () => (existsSync(list) ? readFileSync(list, "utf8").split("\n").filter(Boolean) : []);
const save = (all) => writeFileSync(list, all.map((v) => `${v}\n`).join(""));

/**
 * The first update: this script did not start the running version, and the code may be newer than it.
 * Git remembers which version was here when the running image was built.
 */
function running() {
  const [id, health] = run("docker", ["compose", "ps", "web", "--format", "{{.ID}} {{.Health}}"], true).out.split(" ");
  if (health !== "healthy") return [];
  const image = run("docker", ["inspect", "--format", "{{.Image}}", id], true).out;
  const built = Date.parse(run("docker", ["image", "inspect", "--format", "{{.Created}}", image], true).out);
  const v = built && git("rev-parse", "--verify", `HEAD@{${new Date(built).toISOString()}}`);
  return v ? [v] : [];
}

const command = process.argv[2] ?? "update";
if (!["update", "back"].includes(command)) stop(HELP);
if (git("status", "--porcelain", "--untracked-files=no")) stop("You changed files of LingOS. Save or undo your changes first: git status");
const now = git("rev-parse", "HEAD");

if (command === "update") {
  if (!versions().length) save(running());
  must(process.execPath, [path.join(root, "scripts/db.mjs"), "backup"], "No backup, so no update. Is the database running? docker compose up -d");
  must("git", ["fetch", "-q", "origin", "main"], "Could not get the newest version. Nothing was changed.");
  const place = git("branch", "--show-current") || now;
  if (!run("git", ["checkout", "-q", "main"]).ok || !run("git", ["merge", "-q", "--ff-only", "origin/main"]).ok) {
    run("git", ["checkout", "-q", place]);
    stop("Your copy of LingOS has its own commits, so it cannot be updated. Nothing was changed.");
  }
  if (!start()) stop("\nThe new version does not work. Your data is as it was.\nGo back: node scripts/update.mjs back\nReason:  docker compose logs --tail 50 web");
  const v = git("rev-parse", "HEAD");
  save([...versions().filter((x) => x !== v), v]);
} else {
  const all = versions().filter((v) => v !== now);
  const to = all.at(-1);
  if (!to) stop("No earlier version is known.");
  save(all);
  must("git", ["checkout", "-q", to], "Could not change to the earlier version.");
  if (!start()) stop("\nThis version does not start now. Reason: docker compose logs --tail 50 web\nTry it again: docker compose up -d --build --wait");
  if (!existsSync(fileURLToPath(import.meta.url)))
    console.log("\nThis version is older than this script. It ignores LINGOS_BIND, so your home network can reach it.\nTo update again: git checkout main && node scripts/update.mjs");
}
console.log(`\nLingOS runs version ${git("rev-parse", "--short", "HEAD")}.`);
