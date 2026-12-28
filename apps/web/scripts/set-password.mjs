// Sets the admin password. Writes only a hash to apps/web/.env.local, which git ignores.
import { randomBytes, scryptSync } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env.local");

function ask(label) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    let value = "";
    // Stop showing typed letters before asking.
    stdin.setRawMode?.(true);
    process.stdout.write(label);
    stdin.setEncoding("utf8");
    stdin.resume();
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === "\u0003") process.exit(1);
        if (c === "\r" || c === "\n") {
          stdin.off("data", onData);
          stdin.setRawMode?.(false);
          stdin.pause();
          process.stdout.write("\n");
          return resolve(value);
        }
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

const password = process.env.NEW_ADMIN_PASSWORD ?? (await ask("New admin password (10+ characters): "));
if (password.length < 10) {
  console.error("Too short. Use 10 characters or more. Nothing was changed.");
  process.exit(1);
}
if (!process.env.NEW_ADMIN_PASSWORD && (await ask("Again: ")) !== password) {
  console.error("The two passwords are different. Nothing was changed.");
  process.exit(1);
}

const salt = randomBytes(16);
const key = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
let env = existsSync(file) ? readFileSync(file, "utf8") : "";
const set = (name, value) => {
  const line = `${name}=${value}`;
  const re = new RegExp(`^${name}=.*$`, "m");
  env = re.test(env) ? env.replace(re, line) : `${env}${env && !env.endsWith("\n") ? "\n" : ""}${line}\n`;
};
set("ADMIN_PASSWORD_HASH", `scrypt:${salt.toString("hex")}:${key.toString("hex")}`);
if (!/^LINGOS_ACCESS_KEY=.+/m.test(env)) set("LINGOS_ACCESS_KEY", randomBytes(24).toString("base64url"));
writeFileSync(file, env, { mode: 0o600 });
chmodSync(file, 0o600);
console.log("Saved to apps/web/.env.local. Restart the server, then open /admin.");
