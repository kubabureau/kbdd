/* A plane's module does nothing when it is imported.
 *
 *     node tests/purity.test.ts
 *
 * A module that finds its elements and hangs its listeners when the bundle
 * loads, and keeps its state in live module variables, breaks a second mount —
 * it finds the first one's nodes — and makes the order of imports a rule
 * nobody wrote down. Read statically, because a module that reaches for the
 * DOM at load cannot be imported outside a browser to find out: at the top of
 * a plane's module stand imports, types, functions and constants of inert
 * values — nothing that runs, nothing that changes. */
import "./machine-guard.ts";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import * as esbuild from "esbuild";

import { ok, report, ROOT, temporary } from "./harness.ts";

const DIR = join(ROOT, "templates/planes");
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const at = join(dir, name);
  return statSync(at).isDirectory() ? files(at) : /\.tsx?$/.test(name) ? [at] : [];
});

const K = ts.SyntaxKind;
/* What may stand on the right of a top-level `const`: values that neither run
   anything nor hold anything that changes. A `new Map()` is state; a call is a
   deed; an arrow function is neither until it is called. A name is inert only
   when the module itself declares or imports it: `location.protocol` and
   `document.body` are reads of the page, made at load, and a check that let any
   name through would let them through. */
/* `ts.Node` is not a union the compiler narrows by `kind`, so each case says
   which node it holds. */
const inertIn = (own: Set<string>) => function inert(e: ts.Node | undefined): boolean {
  if (!e) return false;
  switch (e.kind){
    case K.Identifier: return own.has((e as ts.Identifier).text);
    case K.NumericLiteral: case K.StringLiteral: case K.NoSubstitutionTemplateLiteral:
    case K.TrueKeyword: case K.FalseKeyword: case K.NullKeyword:
    case K.ArrowFunction: case K.FunctionExpression:
      return true;
    case K.PrefixUnaryExpression: return inert((e as ts.PrefixUnaryExpression).operand);
    case K.BinaryExpression: return inert((e as ts.BinaryExpression).left) && inert((e as ts.BinaryExpression).right);
    case K.ParenthesizedExpression: case K.AsExpression: case K.SatisfiesExpression:
      return inert((e as ts.ParenthesizedExpression | ts.AsExpression | ts.SatisfiesExpression).expression);
    case K.PropertyAccessExpression: return inert((e as ts.PropertyAccessExpression).expression);
    case K.ArrayLiteralExpression: return (e as ts.ArrayLiteralExpression).elements.every((el) => inert(el));
    case K.ObjectLiteralExpression:
      return (e as ts.ObjectLiteralExpression).properties.every((p) => p.kind === K.MethodDeclaration
        || p.kind === K.GetAccessor || (ts.isPropertyAssignment(p) && inert(p.initializer)));
    default: return false;
  }
};

const QUIET = new Set([K.ImportDeclaration, K.ExportDeclaration, K.InterfaceDeclaration,
                       K.TypeAliasDeclaration, K.FunctionDeclaration]);

/* The names a module brings in or declares at its top. */
function declared(sf: ts.SourceFile): Set<string> {
  const own = new Set<string>();
  for (const st of sf.statements){
    const clause = ts.isImportDeclaration(st) ? st.importClause : undefined;
    if (clause?.name) own.add(clause.name.text);
    const bound = clause?.namedBindings;
    if (bound && ts.isNamespaceImport(bound)) own.add(bound.name.text);
    if (bound && ts.isNamedImports(bound)) for (const el of bound.elements) own.add(el.name.text);
    if (ts.isFunctionDeclaration(st) && st.name) own.add(st.name.text);
    if (ts.isVariableStatement(st))
      for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) own.add(d.name.text);
  }
  return own;
}

/* What at the top of a module runs or holds state, one line each. */
function loudIn(text: string, file = "module.ts"): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const inert = inertIn(declared(sf));
  const loud: string[] = [];
  for (const st of sf.statements){
    if (QUIET.has(st.kind)) continue;
    if (ts.isVariableStatement(st)
        && (st.declarationList.flags & ts.NodeFlags.Const)
        && st.declarationList.declarations.every((d) => inert(d.initializer))) continue;
    const { line } = sf.getLineAndCharacterOfPosition(st.getStart());
    loud.push(`${relative(ROOT, file)}:${line + 1}: ${st.getText().split("\n")[0].slice(0, 70)}`);
  }
  return loud;
}

/* The checker, asked of itself: each form of the rule on its own. */
ok("a read of the page at load is loud", loudIn("const SERVED = location.protocol !== 'file:';").length === 1);
ok("so is a read through document", loudIn("const b = document.body;").length === 1);
ok("module state is loud", loudIn("const at = new Map();").length === 1 && loudIn("let n = 0;").length === 1);
ok("a deed is loud", loudIn("window.addEventListener('resize', () => {});").length === 1);
ok("a constant of the module's own is quiet",
   loudIn("import { f } from './f.ts';\nconst PAD = 90;\nconst x = { go: f, pad: PAD, run(){ return 1; } };").length === 0);

const loud = files(DIR).flatMap((file) => loudIn(readFileSync(file, "utf8"), file));
ok("nothing at the top of a plane's module runs or holds state", !loud.length, loud.join("\n"));
ok("and there is something to read", files(DIR).length >= 10, String(files(DIR).length));

/* And imported for real, in node, where there is no page: a module the plane
   pulls in — a service of the page included — must not reach for it at load
   either. The static reading sees one file; this sees what the import drags
   along. A service that read `location` and the payload when the bundle loaded
   would make every plane module that saves a file unloadable without a page. */
/* Node strips types but has no JSX, so a TSX module goes through the bundler
   first — what it imports with it, React included, so what is imported is what
   the plane drags along. */
const BUNDLED = temporary("kbdd-purity-");
const load = async (file: string) => {
  if (!file.endsWith(".tsx")) return import(pathToFileURL(file).href);
  const out = join(BUNDLED, relative(ROOT, file).replaceAll("/", "_") + ".mjs");
  await esbuild.build({ entryPoints: [file], bundle: true, platform: "node", format: "esm",
                        jsx: "automatic", outfile: out, logLevel: "silent",
                        define: { "process.env.NODE_ENV": '"production"' } });
  return import(pathToFileURL(out).href);
};
const refused: string[] = [];
for (const file of files(DIR)){
  try { await load(file); }
  catch (err){ refused.push(`${relative(ROOT, file)}: ${String((err as Error).message || err).split("\n")[0]}`); }
}
ok("every plane module imports in node, with no page around it", !refused.length, refused.join("\n"));

report();
