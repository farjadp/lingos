// The real server with a temporary database and a fake AI service. Used by the web and mobile browser checks.
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

export const PASSWORD = "a long test password";
export const KEY = "e2e-access-key-0123456789";
/** The fake Claude service accepts only this key. */
export const CLAUDE_KEY = "sk-ant-e2e-0123456789-wxyz";

export async function startServer(port) {
  const tmp = mkdtempSync(path.join(tmpdir(), "lingos-e2e-"));
  const salt = randomBytes(16);
  const hash = `scrypt:${salt.toString("hex")}:${scryptSync(PASSWORD, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 1 << 26 }).toString("hex")}`;
  /** Requests that reached the AI service, and a switch to break it. */
  const ai = { down: false, seen: [], voice: [] };
  const mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url.startsWith("/claude/v1/models")) {
        if (req.headers.authorization !== `Bearer ${CLAUDE_KEY}`) { res.statusCode = 401; return res.end("{}"); }
        return res.end('{"data":[{"id":"claude-sonnet-5-6","type":"model"},{"id":"claude-opus-5-6","type":"model"},{"id":"claude-opus-5-5","type":"model"}],"has_more":false}');
      }
      if (req.url === "/models") return res.end('{"data":[{"id":"test-model"},{"id":"gpt-6.2-sol"},{"id":"gpt-6.3-astra"},{"id":"gpt-6-tts"},{"id":"gpt-transcribe"}]}');
      if (ai.down) { res.statusCode = 500; return res.end("{}"); }
      if (req.url === "/audio/transcriptions") {
        ai.voice.push({ type: req.headers["content-type"], size: body.length, model: /gpt-transcribe/.test(body), lang: /name="languages\[\]"\r\n\r\n(\w+)/.exec(body)?.[1] });
        return res.end('{"text":"We need more one week."}');
      }
      const system = JSON.parse(body).messages[0].content;
      ai.seen.push(body);
      const reply =
        system.includes("Play this character") ? { reply: "Got it. What changed?", correction: "بگو: We need one more week." }
        : system.includes("You are a coach") ? { idea: "گفتی زمان بیشتری لازم است.", rewrite: { original: "need more one week", better: "We need one more week.", why: "عدد قبل از more می‌آید." }, phrases: [{ en: "We need one more week.", fa: "یک هفتهٔ دیگر لازم داریم" }] }
        : system.includes("Translate between") ? { direction: "fa-en", translation: "Could we meet tomorrow?", note: "مؤدبانه است.", alternatives: [{ audience: "دوست صمیمی", en: "Up for meeting tomorrow?", fa: "فردا ببینیم همو؟", why: "خودمانی‌تر" }] }
        : system.includes("ONE point") ? { understood: "زمان کم است.", change: "تاریخ تازه را اضافه کن.", why: "شنونده باید بداند کی.", example: "Could we aim for October?", suggestedScore: system.includes("0 | 1 | 2") ? 1 : null }
        : system.includes("in the photo") ? { summaryFa: "یک کتری روی اجاق.", textEn: null, words: [{ en: "stove", fa: "اجاق", example: "The stove is on." }, { en: "kettle", fa: "کتری", example: null }] }
        : { ok: true };
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }));
    });
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r));

  const server = spawn(process.execPath, [new URL(import.meta.resolve("next/dist/bin/next")).pathname, "start", "-p", String(port)], {
    cwd: path.join(import.meta.dirname, ".."),
    env: {
      ...process.env, NODE_ENV: "production", ADMIN_PASSWORD_HASH: hash, LINGOS_ACCESS_KEY: KEY,
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "", LINGOS_DATA_DIR: path.join(tmp, "db"),
      OPENAI_API_KEY: "fake", GEMINI_API_KEY: "", ANTHROPIC_API_KEY: "",
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${mock.address().port}/claude`, OPENAI_BASE_URL: `http://127.0.0.1:${mock.address().port}`,
      LINGOS_PROXY_HOPS: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  const stop = () => {
    server.kill();
    mock.close();
    rmSync(tmp, { recursive: true, force: true });
  };
  const latest = Date.now() + 60_000;
  for (;;) {
    // The port was taken: whatever answers there is not ours, and must not be tested or changed.
    if (server.exitCode !== null) {
      stop();
      throw new Error(`server stopped\n${log}`);
    }
    if (log.includes("Ready") && await fetch(`http://localhost:${port}/api/content`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)) break;
    if (Date.now() > latest) {
      stop();
      throw new Error(`server did not start\n${log}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { base: `http://localhost:${port}`, ai, tmp, stop, log: () => log };
}
