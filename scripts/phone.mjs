#!/usr/bin/env node
/**
 * npm run phone            a QR code that the phone's camera opens in its browser. Nothing to install.
 * npm run phone -- 3000    for a server on another port than the one in .env
 * npm run mobile           starts Expo (scripts/phone.mjs --expo), with the Wi-Fi address of this computer.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { toQR } from "toqr";

const root = path.join(import.meta.dirname, "..");
const args = process.argv.slice(2);

/** The home network address. VPN tunnels and Docker or virtual machine networks cannot be reached by a phone. */
function lanAddress() {
  const virtual = /^(utun|tun|tap|ppp|wg|docker|br-|bridge|veth|vmnet|vboxnet|tailscale|llw|awdl|lo)/i;
  const found = Object.entries(networkInterfaces())
    .filter(([name]) => !virtual.test(name) && !name.includes("vEthernet"))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address))
    .map((a) => a.address);
  return found.find((a) => a.startsWith("192.168.")) ?? found[0];
}

/** Black on white whatever the terminal's colours are, with the empty border a camera needs. */
function printQr(text) {
  const data = toQR(text);
  const size = Math.sqrt(data.length);
  const dark = (x, y) => x >= 0 && y >= 0 && x < size && y < size && data[y * size + x] === 1;
  for (let y = -4; y < size + 4; y += 2) {
    let line = "";
    for (let x = -4; x < size + 4; x++) line += [" ", "▄", "▀", "█"][(dark(x, y) ? 2 : 0) + (dark(x, y + 1) ? 1 : 0)];
    console.log(`  \x1b[38;2;0;0;0;48;2;255;255;255m${line}\x1b[0m`);
  }
}

const host = lanAddress();
if (!host) {
  console.error("No Wi-Fi or cable network found. Connect this computer to the same Wi-Fi as the phone.");
  process.exit(1);
}

if (args[0] === "--expo") {
  console.log("This code opens only in the Expo Go app, and Expo Go must support SDK 58.");
  console.log("With no app to install: npm run phone\n");
  const expo = spawn("npx", ["expo", "start", ...args.slice(1)], {
    cwd: path.join(root, "apps/mobile"), stdio: "inherit", shell: process.platform === "win32",
    env: { REACT_NATIVE_PACKAGER_HOSTNAME: host, ...process.env },
  });
  expo.on("exit", (code) => process.exit(code ?? 0));
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => expo.kill(s));
} else {
  const env = path.join(root, ".env");
  const text = existsSync(env) ? readFileSync(env, "utf8") : "";
  const saved = /^LINGOS_PORT=(\d+)/m.exec(text)?.[1];
  const bind = process.env.LINGOS_BIND ?? /^LINGOS_BIND=(\S+)/m.exec(text)?.[1];
  const url = `http://${host}:${args[0] ?? process.env.LINGOS_PORT ?? saved ?? 3000}`;
  const up = await fetch(`${url}/api/content`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
  if (!up) {
    console.error(bind?.startsWith("127.")
      ? "LINGOS_BIND in .env keeps LingOS on this computer. Remove that line, then: docker compose up -d"
      : `LingOS does not answer at ${url}. Start it first: docker compose up -d`);
    process.exit(1);
  }
  console.log("Scan with the phone's camera. The phone must be on the same Wi-Fi.\n");
  printQr(url);
  console.log(`\n  ${url}\n`);
}
