import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { guardProblems } from "./test-guards";

const src = path.join(import.meta.dirname, "..");
const files = readdirSync(src, { recursive: true, encoding: "utf8" })
  .map((f) => f.split(path.sep).join("/"))
  .filter((f) => /\.[cm]?[jt]sx?$/.test(f) && !/\.(test|d)\.ts$/.test(f));

const IMPORT = 'import { requireAdmin } from "@/server/auth";\n';
const PAGE = "app/admin/(panel)/x/page.tsx";
const ROUTE = "app/admin/x/route.ts";
const goodPage = `${IMPORT}export const metadata = { title: "x" };\nexport default async function Page() {\n  const db = await requireAdmin();\n  return db;\n}\n`;
const goodAction = `"use server";\n${IMPORT}export async function good() {\n  await requireAdmin();\n}\n`;
const goodRoute = `${IMPORT}export async function GET() {\n  // First.\n  const db = await requireAdmin();\n  return db;\n}\n`;

describe("admin guards", () => {
  it("every admin page and route, and every action, begins with requireAdmin", () => {
    expect(files.filter((f) => f.startsWith("app/admin/")).length).toBeGreaterThan(9);
    expect(files.flatMap((f) => guardProblems(f, readFileSync(path.join(src, f), "utf8")))).toEqual([]);
  });
  it("would notice if any real guard were taken away", () => {
    let removed = 0;
    for (const f of files.filter((x) => x.startsWith("app/admin/"))) {
      const code = readFileSync(path.join(src, f), "utf8");
      for (const m of code.matchAll(/await requireAdmin\(\)/g)) {
        removed++;
        expect([f, guardProblems(f, `${code.slice(0, m.index)}await getDb()${code.slice(m.index + m[0].length)}`).length]).toEqual([f, 1]);
      }
    }
    expect(removed).toBeGreaterThan(17);
  });
  it("accepts the plain forms", () => {
    expect([guardProblems(PAGE, goodPage), guardProblems("app/admin/any.ts", goodAction), guardProblems(ROUTE, goodRoute)]).toEqual([[], [], []]);
    expect(guardProblems("app/admin/any.ts", `${goodAction}export type A = 1;\nexport interface B { a: A }\nasync function helper() {}\n`)).toEqual([]);
    expect(guardProblems("app/(learner)/page.tsx", "export default function Page() { return null; }")).toEqual([]);
  });
  it.each<[string, string, string]>([
    ["an exported const action", "app/admin/actions.ts", `${goodAction}export const evil = async () => {};`],
    ["an export list", "app/admin/actions.ts", `${goodAction}async function evil() {}\nexport { evil };`],
    ["a re-export", "app/admin/actions.ts", `${goodAction}export * from "./evil";`],
    ["a default action", "app/admin/actions.ts", `${goodAction}export default async function () { await requireAdmin(); }`],
    ["an action file with another name", "app/admin/tools.ts", '"use server";\nexport async function evil() {}'],
    ["an action file outside admin", "app/(learner)/save.ts", '"use server";\nexport async function evil() {}'],
    ["an action file outside app", "components/save.ts", "'use server';\nexport async function evil() {}"],
    ["loginAction in another file", "app/admin/tools.ts", '"use server";\nexport async function loginAction() {}'],
    ["an inline action in a guarded page", PAGE, goodPage.replace("return db;", 'async function evil() { "use server"; }\n  return evil;')],
    ["an inline arrow action", PAGE, goodPage.replace("return db;", 'return async () => { "use server"; await 1; };')],
    ["an inline action on the login page", "app/admin/login/page.tsx", 'export default function P() { async function evil() { "use server"; } return evil; }'],
    ["a second handler in a route", ROUTE, `${goodRoute}export async function POST() { return 1; }`],
    ["a const handler", ROUTE, `${goodRoute}export const POST = async () => 1;`],
    ["a handler from elsewhere", ROUTE, `${goodRoute}export { POST } from "./evil";`],
    ["the guard only in a comment", PAGE, `${IMPORT}export default async function Page() {\n  // await requireAdmin()\n  /* await requireAdmin(); */\n  return 1;\n}`],
    ["the guard only in a string", PAGE, `${IMPORT}export default async function Page() {\n  return "await requireAdmin()";\n}`],
    ["the guard without await", PAGE, `${IMPORT}export default async function Page() {\n  requireAdmin();\n}`],
    ["the guard after other work", PAGE, `${IMPORT}export default async function Page() {\n  await read();\n  await requireAdmin();\n}`],
    ["the guard behind a condition", PAGE, `${IMPORT}export default async function Page() {\n  if (x) await requireAdmin();\n}`],
    ["a guard with the same name from elsewhere", PAGE, goodPage.replace("@/server/auth", "./fake")],
    ["a folder that starts with login", "app/admin/login-history/page.tsx", "export default function Page() { return 1; }"],
    ["a page below login", "app/admin/login/all/page.tsx", "export default function Page() { return 1; }"],
    ["an admin page elsewhere", "app/(learner)/admin/page.tsx", "export default function Page() { return 1; }"],
    ["an admin route elsewhere", "app/api/admin/words/route.ts", "export async function GET() { return 1; }"],
    ["a page that is a const", PAGE, `${IMPORT}const Page = async () => { await requireAdmin(); };\nexport default Page;`],
    ["page data read outside the page", PAGE, `${goodPage}export async function generateMetadata() { return read(); }`],
  ])("notices %s", (_, file, code) => {
    expect(guardProblems(file, code)).not.toEqual([]);
  });
});
