// Backup and restore of the content database. A restore always goes into a new database, never over the present one.
// Uses the Compose database, or the server in DATABASE_URL when that is set. Needs Docker, not PostgreSQL tools.
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HELP = `node scripts/db.mjs backup                  save a file in ~/lingos-backups (or LINGOS_BACKUP_DIR)
node scripts/db.mjs show [database]         rows and a fingerprint of each table
node scripts/db.mjs restore <file> <new>    put a file into a new database
node scripts/db.mjs swap <new>              make that database the live one, keep the old one under a new name`;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

/** Local ports of this computer have another name inside a container. */
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
function target() {
  if (!process.env.DATABASE_URL) return { name: "Compose", live: "lingos" };
  let u;
  try {
    u = new URL(process.env.DATABASE_URL);
  } catch {
    stop("DATABASE_URL is not a valid address.");
  }
  const live = decodeURIComponent(u.pathname.slice(1));
  if (!u.hostname || !live) stop("DATABASE_URL needs a host and a database name.");
  const env = {
    PGHOST: LOCAL.has(u.hostname) ? "host.docker.internal" : u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username) || "postgres",
    PGPASSWORD: decodeURIComponent(u.password),
    PGSSLMODE: u.searchParams.get("sslmode") ?? "prefer",
    PGCONNECT_TIMEOUT: "15",
  };
  return { name: `${u.hostname}:${env.PGPORT}`, live, env };
}
const server = target();
let image = "postgres:17-alpine";

/** Runs one PostgreSQL tool. The password goes through the environment, so it is not in the process list. */
function run(db, cmd, { stdin = "ignore", stdout = "pipe", input } = {}) {
  const args = server.env
    ? ["run", "--rm", "-i", "--add-host", "host.docker.internal:host-gateway", ...Object.keys(server.env).flatMap((k) => ["-e", k]), "-e", "PGDATABASE", image, ...cmd]
    : ["compose", "exec", "-T", "-e", "PGUSER=postgres", "-e", `PGDATABASE=${db}`, "db", ...cmd];
  const r = spawnSync("docker", args, {
    cwd: root,
    env: { ...process.env, ...server.env, PGDATABASE: db },
    stdio: [input === undefined ? stdin : "pipe", stdout, "inherit"],
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd[0]} failed.`);
  return r.stdout?.toString().trim() ?? "";
}
const sql = (db, query) => run(db, ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: query });
/** Names and values in SQL. Your own database can have any name, such as "My-LingOS". */
const id = (name) => `"${name.replaceAll('"', '""')}"`;
const text = (value) => `'${value.replaceAll("'", "''")}'`;

/** A newer server refuses an older pg_dump, so the tools take the server's own version. */
function matchVersion() {
  if (server.env) image = `postgres:${Math.floor(Number(sql(server.live, "show server_version_num")) / 10000)}-alpine`;
}

function show(db) {
  const tables = sql(db, "select tablename from pg_tables where schemaname = 'public' order by 1").split("\n").filter(Boolean);
  if (!tables.length) stop(`${db} has no tables.`);
  console.log(sql(db, tables.map((t) =>
    `select rpad(${text(t)}, 16) || lpad(count(*)::text, 7) || '  ' || coalesce(md5(string_agg(t::text, '' order by t::text)), 'empty') from ${id(t)} t;`).join("\n")));
}

function backup() {
  matchVersion();
  const dir = process.env.LINGOS_BACKUP_DIR || path.join(homedir(), "lingos-backups");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${server.live.replace(/[^\w-]/g, "_")}-${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}.dump`);
  const part = `${file}.part`;
  try {
    const out = openSync(part, "wx", 0o600);
    run(server.live, ["pg_dump", "-Fc", "--no-owner", "--no-acl"], { stdout: out });
    closeSync(out);
    const from = openSync(part, "r");
    const list = run(server.live, ["pg_restore", "--list"], { stdin: from });
    closeSync(from);
    if (!/TABLE DATA public content /.test(list)) throw new Error("The file has no content table.");
    renameSync(part, file);
  } catch (e) {
    rmSync(part, { force: true });
    throw e;
  }
  console.log(`Saved: ${file}`);
}

const NAME = /^[a-z][a-z0-9_]{0,40}$/;
const exists = (db) => sql("postgres", `select 1 from pg_database where not datistemplate and datname = ${text(db)}`) === "1";

function restore(file, db) {
  if (!file || !existsSync(file)) stop(`No such file.\n\n${HELP}`);
  if (!NAME.test(db ?? "")) stop(`Give a new database name with small letters, numbers and _.\n\n${HELP}`);
  matchVersion();
  if (exists(db)) stop(`${db} is there already. Nothing was changed.`);
  sql("postgres", `create database ${id(db)}`);
  const from = openSync(file, "r");
  try {
    run(db, ["pg_restore", "--single-transaction", "--exit-on-error", "--no-owner", "--no-acl", "-d", db], { stdin: from });
  } catch (e) {
    sql("postgres", `drop database ${id(db)}`);
    throw e;
  } finally {
    closeSync(from);
  }
  show(db);
  console.log(`Restored into ${db}. The live database was not changed.`);
}

/** PostgreSQL cuts names after 63 bytes, and a cut name could not be found again. */
function oldName(live) {
  const end = `_before_${new Date().toISOString().slice(0, 19).replace(/\D/g, "")}`;
  let start = live;
  while (Buffer.byteLength(start + end) > 63) start = [...start].slice(0, -1).join("");
  return start + end;
}

function swap(db) {
  const { live } = server;
  if (!db) stop(HELP);
  if (db === live || db === "postgres") stop(`${db} cannot be swapped in.`);
  if (!exists(db)) stop(`There is no database ${db}.`);
  if (sql(db, "select 1 from settings where key = 'seeded'") !== "1") stop(`${db} is not a complete LingOS database. Nothing was changed.`);
  const old = oldName(live);
  // Both names change in one transaction, so a stop at any moment leaves everything as before or everything done.
  // A running server can connect again just before it. Then PostgreSQL refuses, and the next try follows.
  for (let i = 1; !exists(old); i++) {
    if (i > 5) throw new Error("The database is busy. Nothing was changed. Stop the server first: docker compose stop web");
    try {
      sql("postgres", `select pg_terminate_backend(pid) from pg_stat_activity where datname in (${text(live)}, ${text(db)});
        begin;
        alter database ${id(live)} rename to ${id(old)};
        alter database ${id(db)} rename to ${id(live)};
        commit;`);
    } catch {
      console.error("Trying again.");
    }
  }
  console.log(`${live} is now the restored database. The old one is kept as ${old}.\nRestart the server now, so it applies any newer schema change.`);
}

const [command, a, b] = process.argv.slice(2);
const commands = { backup, show: () => show(a ?? server.live), restore: () => restore(a, b), swap: () => swap(a) };
if (!Object.hasOwn(commands, command ?? "")) stop(HELP);
console.error(`Database server: ${server.name}`);
try {
  commands[command]();
} catch (e) {
  stop(e instanceof Error ? e.message : "Failed.");
}
