#!/usr/bin/env node
/**
 * One source for each thing: a top-level function written out in two or more files fails here, naming every place.
 *
 * Two bodies are the same when they differ only in what their parameters and locals are called. Imported names are
 * compared as written, so two functions calling `format` from different modules read as one: check both before
 * merging. Bodies under MIN_TOKENS (a one-line getter, a constant arrow) are left alone.
 *
 * Fix a hit by moving one copy where both can import it (`convex/lib/*` for what `src` and `convex` share, never a
 * "use client" file for what a server page calls). Two bodies that match but mean different things go in KEPT with
 * why, and an entry that no longer matches anything fails too.
 *
 *   node scripts/audit_copies.mjs
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FOLDERS = ["src", "convex", "packages", "extension"];
const SKIPPED = /__tests__|\.test\.|\.stories\.|_generated|node_modules|\.d\.ts$|(^|\/)dist\//;
const MIN_TOKENS = 12;

/** Copies kept on purpose: the places (`file#name`) and why. */
const KEPT = [];

const sources = () =>
  FOLDERS.filter((folder) => existsSync(join(ROOT, folder))).flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true })
      .map((file) => join(folder, file))
      .filter((file) => /\.tsx?$/.test(file) && !SKIPPED.test(file)),
  );

/** The top-level functions of a file, however they're written. */
function functionsOf(source) {
  return source.statements.flatMap((statement) => {
    if (ts.isFunctionDeclaration(statement) && statement.body && statement.name) return [[statement.name.text, statement]];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations
      .filter((d) => d.initializer && ts.isIdentifier(d.name) && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)))
      .map((d) => [d.name.text, d.initializer]);
  });
}

/** `{ return x; }` and `=> x` are one body. */
const valueOf = (body) =>
  ts.isBlock(body) && body.statements.length === 1 && ts.isReturnStatement(body.statements[0]) && body.statements[0].expression
    ? body.statements[0].expression
    : body;

/** A function's body as text with parameters and locals renamed by order of appearance, and how many tokens it holds. */
function shapeOf(node) {
  const names = new Map();
  const params = new Set(node.parameters.flatMap((p) => (ts.isIdentifier(p.name) ? [p.name.text] : [])));
  let tokens = 0;
  const renamed = (text) => {
    if (!names.has(text)) names.set(text, `v${names.size}`);
    return names.get(text);
  };
  const walk = (x) => {
    if (ts.isTypeNode(x)) return "";
    if (ts.isIdentifier(x)) {
      tokens++;
      if (x.parent && ts.isPropertyAccessExpression(x.parent) && x.parent.name === x) return `.${x.text}`;
      const declares = x.parent && ts.isVariableDeclaration(x.parent) && x.parent.name === x;
      return declares || params.has(x.text) || names.has(x.text) ? renamed(x.text) : x.text;
    }
    const children = [];
    ts.forEachChild(x, (child) => {
      children.push(walk(child));
    });
    if (!children.length) {
      tokens++;
      return ts.SyntaxKind[x.kind] + (x.text ?? "");
    }
    const operator = x.operatorToken?.kind ?? x.operator;
    return `${x.kind}(${children.join(",")})${operator ? ts.SyntaxKind[operator] : ""}`;
  };
  const text = `${node.parameters.map(walk).join()}=>${walk(valueOf(node.body))}`;
  return { text, tokens };
}

const byShape = new Map();
for (const file of sources()) {
  const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true, kind);
  for (const [name, node] of functionsOf(source)) {
    const { text, tokens } = shapeOf(node);
    if (tokens < MIN_TOKENS) continue;
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    byShape.set(text, [...(byShape.get(text) ?? []), { file, name, line }]);
  }
}

const groups = [...byShape.values()].filter((group) => new Set(group.map((c) => c.file)).size > 1);
const keyOf = (places) => [...places].sort().join(" ");
const found = new Set(groups.map((group) => keyOf(group.map((c) => `${c.file}#${c.name}`))));
const kept = new Set(KEPT.map(({ places }) => keyOf(places)));
const copies = groups.filter((group) => !kept.has(keyOf(group.map((c) => `${c.file}#${c.name}`))));
const stale = KEPT.filter(({ places }) => !found.has(keyOf(places)));

for (const group of copies) console.log(`copy: ${group.map((c) => `${c.name} at ${c.file}:${c.line}`).join(" = ")}`);
for (const { places } of stale) console.log(`KEPT lists a pair that no longer matches: ${places.join(" = ")}`);
if (copies.length || stale.length) {
  console.log(`${copies.length} functions written in more than one file, ${stale.length} stale entries`);
  process.exit(1);
}
console.log("no function is written in two files");
