import ts from "typescript";

/**
 * Used only by tests. Reads the code, not the text, so a comment is never a guard. Everything that Next.js can call
 * must begin with `await requireAdmin()`: admin pages, layouts and route handlers, and every server action.
 * Only the plain form `export async function` is accepted, so that nothing can hide behind another form.
 */

/** The only two places that work before sign-in. */
const LOGIN_PAGE = "app/admin/login/page.tsx";
const OPEN_ACTIONS = ["app/admin/actions.ts loginAction", "app/admin/actions.ts logoutAction"];
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

const has = (n: ts.Node, k: ts.SyntaxKind) => ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === k);
const exported = (n: ts.Node) => has(n, ts.SyntaxKind.ExportKeyword);

const usesServer = (list: readonly ts.Statement[]) => {
  for (const s of list) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) return false;
    if (s.expression.text === "use server") return true;
  }
  return false;
};
const isTypeOnly = (s: ts.Statement) =>
  ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || (ts.isExportDeclaration(s) && s.isTypeOnly);

const isGuard = (e: ts.Expression | undefined) =>
  !!e && ts.isAwaitExpression(e) && ts.isCallExpression(e.expression) &&
  ts.isIdentifier(e.expression.expression) && e.expression.expression.text === "requireAdmin";

/** The first thing the function does, after "use server", is the guard. */
function guarded(body: ts.Node | undefined) {
  if (!body || !ts.isBlock(body)) return false;
  const first = body.statements.find((s) => !(ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression)));
  if (!first) return false;
  if (ts.isExpressionStatement(first)) return isGuard(first.expression);
  return ts.isVariableStatement(first) && isGuard(first.declarationList.declarations[0].initializer);
}

/** `file` is the path inside `src`, with `/`. Returns what is wrong, or nothing. */
export function guardProblems(file: string, code: string): string[] {
  const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const problems: string[] = [];
  const bad = (what: string) => problems.push(`${file}: ${what}`);
  let guards = 0;
  const check = (name: string, body: ts.Node | undefined) => {
    if (guarded(body)) guards++;
    else bad(`${name} does not begin with await requireAdmin()`);
  };

  const actions = usesServer(src.statements);
  const kind = /^app\/(?:.*\/)?(page|layout|template|default|route)\.[cm]?[jt]sx?$/.exec(file)?.[1];
  const admin = !!kind && /admin/i.test(file) && file !== LOGIN_PAGE;

  for (const s of src.statements) {
    if (isTypeOnly(s)) continue;
    const isExport = exported(s) || ts.isExportDeclaration(s) || ts.isExportAssignment(s);
    if (!isExport || !(actions || admin)) continue;
    if (ts.isFunctionDeclaration(s)) {
      const isDefault = has(s, ts.SyntaxKind.DefaultKeyword);
      const name = s.name?.text ?? "default";
      if (actions && isDefault) bad(`${name}: an action must be a plain "export async function"`);
      if (!OPEN_ACTIONS.includes(`${file} ${name}`)) check(name, s.body);
    } else if (!actions && ts.isVariableStatement(s)) {
      // Settings such as `metadata` are fine. A handler, or anything that is a function, is not.
      for (const d of s.declarationList.declarations) {
        const value = d.initializer;
        const plain = value && (ts.isObjectLiteralExpression(value) || ts.isStringLiteral(value) || ts.isNumericLiteral(value) ||
          value.kind === ts.SyntaxKind.TrueKeyword || value.kind === ts.SyntaxKind.FalseKeyword);
        if (!plain || !ts.isIdentifier(d.name) || METHODS.includes(d.name.text)) bad(`${d.name.getText()} must be an "export async function"`);
      }
    } else bad(`only "export async function" is allowed here, not: ${s.getText().slice(0, 60)}`);
  }
  if (admin && !guards && !problems.length) bad("nothing here is guarded");

  // Actions written inside another function or component.
  const visit = (n: ts.Node) => {
    const body = ts.isFunctionLike(n) && "body" in n ? (n.body as ts.Node | undefined) : undefined;
    if (body && ts.isBlock(body) && usesServer(body.statements)) check("an inline action", body);
    ts.forEachChild(n, visit);
  };
  visit(src);

  // The guard must be the real one, not something else with its name.
  const real = src.statements.some((s) =>
    ts.isImportDeclaration(s) && (s.moduleSpecifier as ts.StringLiteral).text === "@/server/auth" &&
    !!s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings) &&
    s.importClause.namedBindings.elements.some((e) => e.name.text === "requireAdmin" && !e.propertyName));
  if (guards && !real) bad('requireAdmin must come from "@/server/auth"');
  return problems;
}
