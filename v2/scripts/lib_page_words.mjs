/**
 * What a reader gets from one source file: its words, the figures typed among them, its links and its structured data,
 * as a list of words. A page's date moves when this list changes (page_dates.mjs), so everything a reader never sees is
 * left out: class names, layout, imports, comments, ids, types, error messages, queries and code.
 *
 * Words, not sentences: wrapping two words in a tag, splitting a line, re-punctuating or changing a capital is the same
 * text to a reader, and moving a sentence to another file leaves the page's words as they were.
 */
import ts from "typescript";

const WORD = /[\p{L}\p{N}]+/gu;
/** Names whose value is never read by a person, as an attribute or an object's key. */
const NEVER =
  /^(?:class|className|\w*Class(?:Name)?|classNames|style|styles|id|key|d|viewBox|transform|points|fill|stroke|type|role|variant|size|sizes|tone|color|colour|accent|icon|target|rel|src|srcSet|layout|align|as|side|kind|slug|lang|dir|method|locale|timeZone|event|testId|dataset|sql|query|cacheKey|tag|tags|aria-(?:controls|labelledby|describedby|live|current|hidden)|data-.*)$/;
/** Names whose value is always copy, however short. */
const COPY =
  /^(?:label|title|heading|headline|note|text|body|copy|description|summary|question|answer|q|a|caption|alt|placeholder|aria-label|value|lead|intro|detail|hint|eyebrow|cta|source|unit|suffix|prefix)$/;
const LINK = /^(?:href|url|to|link|canonical|sameAs|currentHref)$|Href$|Url$/;
/** Calls whose arguments a reader never sees. */
const SILENT = /^(?:cn|clsx|cva|twMerge|require|softFail|fetch|queryStatic|rows|track|capture|captureException|revalidatePath|revalidateTag|unstable_cache|dynamic|RegExp|Error|\w*Error|Set)$/;
const SILENT_CONST = /(?:class|classes|style|styles|cls|css|sql|query|regex|_re|key)$/i;
/** A Tailwind list with no attribute to name it: lower case, with at least one utility in it. */
const UTILITY = /^-?!?(?:[mp][trblxyse]?|[wh]|min-[wh]|max-[wh]|gap|grid|flex|text|bg|border|rounded|items|justify|font|leading|tracking|inset|top|left|right|bottom|size|space|shadow|opacity|z|col|row|overflow|transition|duration|ring|fill|stroke|translate|scale|rotate|sr|self|shrink|grow|decoration|underline|outline|cursor|divide|order|object|scroll|snap|whitespace)-[a-z0-9[]/;
const VARIANT = /^(?:sm|md|lg|xl|2xl|dark|print|hover|focus|focus-visible|active|group-\S+|motion-\S+):/;
const SQL = /^\s*(?:SELECT|INSERT|UPDATE|DELETE|WITH|CREATE|PRAGMA|FROM|WHERE|AND|OR|ORDER BY|GROUP BY|JOIN|LEFT JOIN|LIMIT)\s/;
const ENTITIES = { "&apos;": "'", "&rsquo;": "'", "&lsquo;": "'", "&quot;": '"', "&ldquo;": '"', "&rdquo;": '"', "&amp;": " ", "&nbsp;": " ", "&middot;": " " };

const wordsIn = (text) => text.replace(/&[a-z]+;/g, (e) => ENTITIES[e] ?? " ").normalize("NFKC").toLowerCase().match(WORD) ?? [];

function isProse(text) {
  if (SQL.test(text) || text.startsWith("url(")) return false;
  const parts = text.trim().split(/\s+/);
  if (parts.length === 1) return /^\p{Lu}[\p{L}\p{N}'’.-]*\p{Ll}|^\p{Lu}-\d|^[$€]?\d[\d,.]*[%+]?$/u.test(parts[0]);
  if (parts.some((p) => VARIANT.test(p)) || (!/\p{Lu}/u.test(text) && parts.some((p) => UTILITY.test(p)))) return false;
  return /\p{L}{2}/u.test(text);
}

const nameOf = (n) => (n && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n)) ? n.text : n?.getText?.() ?? "");

function calleeName(node) {
  const e = node.expression;
  if (ts.isPropertyAccessExpression(e)) return ts.isIdentifier(e.expression) && e.expression.text === "console" ? "Error" : e.name.text;
  return ts.isIdentifier(e) ? e.text : "";
}

const COMPARES = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.InKeyword,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

/**
 * A record kept by page: a top-level `const X = { "perm-cases": [...], "uscis-case-status": [...] }`, its entries'
 * names being pages' own addresses. Each page is drawn from its own entry, so one page's new answer dates that page.
 */
function entriesByPage(node, pages) {
  if (!ts.isVariableDeclaration(node) || !node.initializer || !ts.isSourceFile(node.parent.parent.parent)) return null;
  let value = node.initializer;
  while (ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) value = value.expression;
  if (!ts.isObjectLiteralExpression(value)) return null;
  const entries = value.properties.filter(ts.isPropertyAssignment);
  if (entries.length < 3 || entries.length !== value.properties.length) return null;
  const known = entries.filter((e) => pages.has(nameOf(e.name).replace(/^\//, ""))).length;
  return known * 2 > entries.length ? entries : null;
}

/**
 * The words of a TypeScript or TSX file: every page's, and each page's own from a record kept by page. `figures` also
 * counts a number kept in a named constant (lib/constants).
 */
function sourceWords(file, source, figures, pages) {
  let out = [];
  const own = new Map();
  const say = (text, how) => {
    if (how === "link") {
      if (/^(?:\/|https?:|mailto:|#)/.test(text)) out.push(`link:${text}`);
    } else if (how === "copy" || isProse(text)) out.push(...wordsIn(text));
  };
  const visit = (node, how) => {
    if (ts.isTypeNode(node) || ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isInterfaceDeclaration(node)) return;
    if (ts.isTypeAliasDeclaration(node) || ts.isThrowStatement(node)) return;
    if (ts.isJsxText(node)) return void out.push(...wordsIn(node.text));
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return say(node.text, how);
    if (ts.isTemplateExpression(node)) {
      const spans = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
      if (how === "link") say(spans.join("*"), how);
      else if (how === "copy" || isProse(spans.join(" "))) out.push(...wordsIn(spans.join(" ")));
      for (const s of node.templateSpans) visit(s.expression, how === "link" ? "code" : undefined);
      return;
    }
    if (ts.isNumericLiteral(node)) return void (how === "copy" && out.push(node.text));
    if (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) {
      const name = nameOf(node.name);
      if (NEVER.test(name) || !node.initializer) return;
      const value = LINK.test(name) ? "link" : COPY.test(name) ? "copy" : undefined;
      if (figures && ts.isNumericLiteral(node.initializer)) return void out.push(node.initializer.text);
      return visit(node.initializer, value);
    }
    // An expression between tags prints: {"Yes"}, {open ? "Yes" : "No"}, {42}.
    if (ts.isJsxExpression(node)) {
      if (node.expression) visit(node.expression, ts.isJsxAttribute(node.parent) ? how : "copy");
      return;
    }
    if (ts.isConditionalExpression(node)) {
      visit(node.condition);
      visit(node.whenTrue, how);
      return visit(node.whenFalse, how);
    }
    if (ts.isBinaryExpression(node)) {
      if (COMPARES.has(node.operatorToken.kind)) return;
      if (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) visit(node.left);
      else visit(node.left, how === "copy" ? undefined : how);
      const passes = [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind);
      return visit(node.right, passes ? how : undefined);
    }
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) {
      return visit(node.expression, how);
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.forEach((e) => visit(e, how));
    if (ts.isCaseClause(node)) return node.statements.forEach((s) => visit(s));
    if (ts.isElementAccessExpression(node)) return visit(node.expression);
    const byPage = entriesByPage(node, pages);
    if (byPage) {
      const all = out;
      for (const entry of byPage) {
        out = [];
        visit(entry.initializer);
        own.set(nameOf(entry.name).replace(/^\//, ""), out);
      }
      out = all;
      return;
    }
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const name = nameOf(node.name);
      if (SILENT_CONST.test(name)) return;
      if (figures && ts.isNumericLiteral(node.initializer)) return void out.push(node.initializer.text);
    }
    if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && SILENT.test(calleeName(node))) return;
    // "use client" and its like.
    if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression)) return;
    ts.forEachChild(node, (c) => visit(c));
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return { all: out, own };
}

function jsonWords(value) {
  if (Array.isArray(value)) return value.flatMap(jsonWords);
  if (value && typeof value === "object") return Object.values(value).flatMap(jsonWords);
  if (typeof value === "string") return wordsIn(value);
  return typeof value === "number" ? [String(value)] : [];
}

const NO_PAGES = new Set();

/**
 * @param {Set<string>} [pages] every page's address without its first slash, to know a record kept by page
 * @returns {{ all: string[], own: Map<string, string[]> }} the words for every page that renders the file, and those only
 * the named page gets
 */
export function readerWords(file, source, pages = NO_PAGES) {
  const plain = (all) => ({ all, own: new Map() });
  if (file.endsWith(".json")) {
    try {
      return plain(jsonWords(JSON.parse(source)));
    } catch {
      return plain(wordsIn(source));
    }
  }
  if (file.endsWith(".mdx")) return plain(wordsIn(source.replace(/^(?:import|export)\s.*$/gm, "")));
  return sourceWords(file, source, file.startsWith("src/lib/constants/"), pages);
}
