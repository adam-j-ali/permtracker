/**
 * Which data a public page prints, read from everything its render reaches: the page file, and every function and
 * component it uses from the modules it imports (components, the app folder's own parts and the `lib` readers they
 * call), followed name by name; for an article, the MDX parts it uses (`<DolNow />`), each followed the same way.
 *
 * Why the refresh lists need it: a page that prints a figure through a shared part (StepBothSources, a board, an
 * article's live part) names no reader in its own file, so a test that reads only `page.tsx` can't see it, and the
 * page serves a stale figure for its whole window after the data moves. Every `revalidate-*` route test that
 * derives its list derives it through this one walk.
 *
 * NAME BY NAME, NOT FILE BY FILE. `lib/db/publicData.ts` holds dozens of readers. A page that imports one of them
 * reaches that one, and what it calls, never the rest: a file-level walk named 141 pages as bulletin readers.
 * The walk reads a module's top-level declarations (a function, a `const`, a class), and from the one a caller
 * imports, follows the names its body uses: another declaration of the same module, or an import.
 *
 * What it follows and what it doesn't:
 * - `@/...` and relative imports of `.ts`, `.tsx`, `.js` and `.mjs` files, static, re-exported and `import()`;
 * - not `import type` (a type prints nothing), not packages, not `@convex/...` (a Convex function runs on Convex:
 *   a test that cares names the `api.x.y` call in our own files, `source()`);
 * - not `src/lib/content/mdx-components.tsx`: it imports every article part, so following it would make every
 *   article template read everything. Articles are walked one by one from the parts they use.
 * A name the reader can't place (a destructured export) takes the whole module: the walk errs toward a page too
 * many, which costs one extra render, never toward one too few.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const APP = join(SRC, "app");
const CONTENT = join(ROOT, "content");
const MDX_MAP = join(SRC, "lib", "content", "mdx-components.tsx");
const ARTICLE_TYPES = ["blog", "guides", "changelog"] as const;
const SERVES = new Set(["page.tsx", "page.ts", "route.ts", "route.tsx"]);
const CODE = [".ts", ".tsx", ".js", ".mjs"];
/** The whole module: a page file, a namespace import, an `import()`. */
const ALL = "*";

export interface PublicPage {
  /** The file that serves it: a `page.tsx` or `route.ts`, or an article's `.mdx`. */
  file: string;
  /** Its address, route groups dropped: `/visa-bulletin/[month]`, `/blog/eb2-vs-eb3-by-the-numbers`. */
  route: string;
  /** Its folder under src/app, route groups kept: what `revalidatePath(family, "page")` takes. Null for an article. */
  family: string | null;
  kind: "page" | "route" | "article";
}

/** The repository-relative path, `src/lib/db/bulletin.ts`: what a test's predicate sees. */
export const rel = (file: string) => relative(ROOT, file).split("\\").join("/");

const sourceMemo = new Map<string, string>();
function read(file: string): string {
  let src = sourceMemo.get(file);
  if (src === undefined) {
    src = readFileSync(file, "utf8");
    sourceMemo.set(file, src);
  }
  return src;
}

/** An address from a folder under src/app: route groups dropped. */
export const urlOf = (family: string) =>
  ("/" + family.replace(/\([^)]*\)\/?/g, "").replace(/^\/+|\/+$/g, "")).replace(/\/+/g, "/");

let pagesMemo: PublicPage[] | null = null;

/** Every page and route under src/app, private folders (`_x`, `@slot`) left out. */
export function appPages(): PublicPage[] {
  if (pagesMemo) return pagesMemo;
  const out: PublicPage[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name.startsWith("_") || name.startsWith("@")) continue;
        walk(full);
      } else if (SERVES.has(name)) {
        const family = "/" + relative(APP, dirname(full)).split("\\").join("/");
        out.push({ file: full, route: urlOf(family), family, kind: name.startsWith("page") ? "page" : "route" });
      }
    }
  };
  walk(APP);
  pagesMemo = out;
  return out;
}

/** Every article under content/, at `/<type>/<slug>`. */
export function articlePages(): PublicPage[] {
  const out: PublicPage[] = [];
  for (const type of ARTICLE_TYPES) {
    const dir = join(CONTENT, type);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (name.endsWith(".mdx")) out.push({ file: join(dir, name), route: `/${type}/${name.slice(0, -4)}`, family: null, kind: "article" });
    }
  }
  return out;
}

/** The file a specifier names, or null for a package, a Convex module or a file that isn't code. */
export function resolveImport(spec: string, from: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith("./") || spec.startsWith("../")) base = join(dirname(from), spec);
  else return null;
  for (const t of [base, ...CODE.map((e) => base + e), ...CODE.map((e) => join(base, "index" + e))]) {
    if (CODE.some((e) => t.endsWith(e)) && existsSync(t) && statSync(t).isFile()) return t;
  }
  return null;
}

interface Binding {
  spec: string;
  /** The name it has in the module it comes from: `default`, a named export, or `*`. */
  name: string;
}

interface Module {
  /** Each top-level declaration's text, by name; `default` for the default export. */
  decls: Map<string, string>;
  /** Local name -> where it comes from. */
  imports: Map<string, Binding>;
  /** Exported name -> where it comes from (`export { a as b } from "x"`). */
  reexports: Map<string, Binding>;
  /** `export * from "x"`. */
  stars: string[];
  /** Exported name -> local name (`export { a as b }`). */
  aliases: Map<string, string>;
}

const IMPORT_RE = /(?:^|[;\n])[ \t]*(import|export)\s+([^;"'`]*?)\s*from\s*["']([^"']+)["'];?/g;
const DECL_RE = /^(export\s+)?(default\s+)?(declare\s+)?(async\s+)?(function\*?|const|let|var|class|type|interface|enum|abstract\s+class)\s+([A-Za-z_$][\w$]*)/;

/** Drop comment lines, so an import quoted in a JSDoc example is never followed. */
const uncommented = (src: string) =>
  src
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
    .join("\n");

function parseClause(clause: string, spec: string, into: (local: string, b: Binding) => void): void {
  let rest = clause.trim();
  if (/^type\b/.test(rest)) return;
  const braces = /\{([\s\S]*)\}/.exec(rest);
  if (braces) {
    for (const item of braces[1]!.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (/^type\b/.test(item)) continue;
      const [from, as] = item.split(/\s+as\s+/).map((s) => s.trim());
      into(as ?? from!, { spec, name: from! });
    }
    rest = rest.replace(braces[0], "");
  }
  const ns = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(rest);
  if (ns) {
    into(ns[1]!, { spec, name: ALL });
    rest = rest.replace(ns[0], "");
  }
  const def = /^([A-Za-z_$][\w$]*)/.exec(rest.replace(/^[\s,]+/, ""));
  if (def) into(def[1]!, { spec, name: "default" });
}

const moduleMemo = new Map<string, Module>();

export function parseModule(file: string): Module {
  const hit = moduleMemo.get(file);
  if (hit) return hit;
  const mod: Module = { decls: new Map(), imports: new Map(), reexports: new Map(), stars: [], aliases: new Map() };
  const code = uncommented(read(file)).replace(IMPORT_RE, (whole, kind: string, clause: string, spec: string) => {
    const nsExport = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(clause.trim());
    if (kind === "import") parseClause(clause, spec, (local, b) => mod.imports.set(local, b));
    else if (clause.trim() === "*") mod.stars.push(spec);
    else if (nsExport) mod.reexports.set(nsExport[1]!, { spec, name: ALL });
    else parseClause(clause, spec, (local, b) => mod.reexports.set(local, b));
    return whole.startsWith("\n") || whole.startsWith(";") ? whole[0]! : "";
  });
  // Bare `import "x"` runs the module for its effects; nothing it exports is used.
  let name: string | null = null;
  let isType = false;
  let body: string[] = [];
  const close = () => {
    if (name !== null && !isType) mod.decls.set(name, (mod.decls.get(name) ?? "") + body.join("\n"));
    body = [];
  };
  for (const line of code.split("\n")) {
    const decl = DECL_RE.exec(line);
    const local = /^export\s*\{([^}]*)\}\s*;?\s*$/.exec(line);
    const bareDefault = /^export\s+default\s+(?!async\b|function\b|class\b)/.test(line);
    if (local) {
      close();
      name = null;
      for (const item of local[1]!.split(",").map((s) => s.trim()).filter(Boolean)) {
        if (/^type\b/.test(item)) continue;
        const [from, as] = item.split(/\s+as\s+/).map((s) => s.trim());
        mod.aliases.set(as ?? from!, from!);
      }
      continue;
    }
    if (decl) {
      close();
      isType = /^(type|interface)$/.test(decl[5]!) && !decl[2];
      name = decl[6]!;
      if (decl[2]) mod.aliases.set("default", name);
    } else if (bareDefault) {
      close();
      isType = false;
      name = "default";
    } else if (/^export\s+default\s+(async\s+)?function\s*\(/.test(line)) {
      close();
      isType = false;
      name = "default";
    }
    body.push(line);
  }
  close();
  moduleMemo.set(file, mod);
  return mod;
}

/** A place in the code: a module's declaration, or the whole module. */
export interface Node {
  file: string;
  name: string;
}

const key = (n: Node) => `${n.file}#${n.name}`;

/** The text a node stands for: one declaration, or every declaration of the module. */
function textOf(n: Node): string {
  const mod = parseModule(n.file);
  return n.name === ALL ? [...mod.decls.values()].join("\n") : (mod.decls.get(n.name) ?? "");
}

/**
 * The names a piece of code uses. Not a string's words, a property after a dot (`x.h1b`), or an object's key
 * (`{ h1b: ... }`): a key named like a function of the same module isn't a call to it (the step headlines' table of
 * medians has an `h1b` key beside an `h1b` reader).
 */
function references(text: string): Set<string> {
  const code = text.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
  const out = new Set<string>();
  for (const m of code.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const before = code.slice(Math.max(0, m.index - 3), m.index);
    const after = code.charAt(m.index + m[0].length);
    if (before.endsWith(".") && !before.endsWith("...")) continue;
    if (after === ":" && code.charAt(m.index + m[0].length + 1) !== ":") continue;
    out.add(m[0]);
  }
  return out;
}

/** The nodes a node's text uses: the same module's declarations, its imports, and anything it `import()`s. */
function edges(n: Node): Node[] {
  if (n.file === MDX_MAP) return [];
  const mod = parseModule(n.file);
  const to = (b: Binding): Node | null => {
    const f = resolveImport(b.spec, n.file);
    return f ? { file: f, name: b.name } : null;
  };
  // A name this module doesn't declare: an alias, a re-export, or `export *`.
  if (n.name !== ALL && !mod.decls.has(n.name)) {
    const alias = mod.aliases.get(n.name);
    if (alias && alias !== n.name) return [{ file: n.file, name: alias }];
    const re = mod.reexports.get(n.name) ?? mod.imports.get(n.name);
    if (re) return [to(re)].filter((x): x is Node => x !== null);
    const stars = mod.stars.map((s) => resolveImport(s, n.file)).filter((f): f is string => f !== null);
    if (stars.length > 0) return stars.map((file) => ({ file, name: n.name }));
    return [{ file: n.file, name: ALL }];
  }
  const text = textOf(n);
  const out: Node[] = [];
  if (n.name === ALL) {
    for (const [exported, b] of mod.reexports) {
      void exported;
      const x = to(b);
      if (x) out.push(x);
    }
    for (const s of mod.stars) {
      const f = resolveImport(s, n.file);
      if (f) out.push({ file: f, name: ALL });
    }
  }
  for (const tok of references(text)) {
    if (tok !== n.name && mod.decls.has(tok)) out.push({ file: n.file, name: tok });
    const b = mod.imports.get(tok);
    if (b) {
      const x = to(b);
      if (x) out.push(x);
    }
  }
  for (const m of text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
    const f = resolveImport(m[1]!, n.file);
    if (f) out.push({ file: f, name: ALL });
  }
  return out;
}

const closureMemo = new Map<string, Node[]>();

/**
 * Modules a walk doesn't enter, by repository-relative path: a module that serves many callers by an argument (the
 * step headlines, `getOfficialHeadlines(groups)`, read a different table per group) is followed by the caller's own
 * rule instead.
 */
export type Skip = readonly string[];

/** Every node a node reaches, itself included. */
export function closure(start: Node, skip: Skip = []): Node[] {
  const k = `${key(start)}|${skip.join(",")}`;
  const hit = closureMemo.get(k);
  if (hit) return hit;
  const skipped = new Set(skip);
  const seen = new Map<string, Node>();
  const queue = [start];
  while (queue.length > 0) {
    const n = queue.pop()!;
    if (seen.has(key(n))) continue;
    seen.set(key(n), n);
    if (skipped.has(rel(n.file)) && n !== start) continue;
    for (const e of edges(n)) if (!seen.has(key(e))) queue.push(e);
  }
  const out = [...seen.values()];
  closureMemo.set(k, out);
  return out;
}

let partsMemo: Map<string, Node> | null = null;

/** Where each MDX part comes from, as `mdx-components.tsx` imports it: `DolNow` -> its module and export. */
export function articleParts(): Map<string, Node> {
  if (partsMemo) return partsMemo;
  const map = new Map<string, Node>();
  const mod = parseModule(MDX_MAP);
  for (const [local, b] of mod.imports) {
    const f = resolveImport(b.spec, MDX_MAP);
    if (f) map.set(local, { file: f, name: b.name });
  }
  for (const m of uncommented(read(MDX_MAP)).matchAll(/const\s+([A-Z]\w*)\s*=\s*dynamic\(\s*\(\)\s*=>\s*import\(\s*["']([^"']+)["']\s*\)/g)) {
    const f = resolveImport(m[2]!, MDX_MAP);
    if (f) map.set(m[1]!, { file: f, name: "default" });
  }
  partsMemo = map;
  return map;
}

/** The MDX parts an article opens (`<DolNow`), as the part map names them. */
export function partsUsed(mdx: string): string[] {
  const parts = articleParts();
  const used = new Set<string>();
  for (const m of mdx.matchAll(/<([A-Z]\w*)\b/g)) if (parts.has(m[1]!)) used.add(m[1]!);
  return [...used].sort();
}

/** Every node a public page's render reaches. */
export function reach(page: PublicPage, skip: Skip = []): Node[] {
  const starts: Node[] =
    page.kind === "article"
      ? partsUsed(read(page.file)).map((part) => articleParts().get(part)!)
      : [{ file: page.file, name: ALL }];
  const out = new Map<string, Node>();
  for (const start of starts) for (const n of routed(start, skip)) out.set(key(n), n);
  return [...out.values()];
}

/**
 * The step headlines (`getOfficialHeadlines(groups)`, src/lib/db/officialHeadlines.ts) read one table per group: the
 * PERM line for "perm", USCIS's medians for "i140", State's consulates for "consular". Followed as a module they would
 * make every "both sources" block read every group's table, so the walk leaves that module out, reads the groups the
 * page's own blocks pass (`<StepBothSources groups={["perm"]} />`), and follows each group's reader alone. A block
 * whose groups aren't written out takes every group.
 */
export const HEADLINES = "src/lib/db/officialHeadlines.ts";

function routed(start: Node, skip: Skip): Node[] {
  const base = closure(start, [...skip, HEADLINES]);
  const groups = stepGroupsIn(base.map((n) => textOf(n)).join("\n"));
  if (groups.length === 0 || skip.includes(HEADLINES)) return base;
  const file = join(ROOT, HEADLINES);
  const readers = headlineReaders();
  const extra = groups.flatMap((g) => (g === "*" ? [...readers.values()] : [readers.get(g) ?? []]).flat());
  return [...base, ...extra.flatMap((name) => closure({ file, name }, skip))];
}

/** The groups the "both sources" blocks in this code pass; `*` for a block whose groups aren't written out. */
export function stepGroupsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/<StepBothSources\b[^>]*?\bgroups=\{([^}]*)\}/g)) {
    const list = /^\s*\[([^\]]*)\]\s*$/.exec(m[1]!);
    if (!list) out.add("*");
    else for (const g of list[1]!.matchAll(/["']([\w-]+)["']/g)) out.add(g[1]!);
  }
  return [...out].sort();
}

/** Each group's reader in the headlines module, read from its own table (`const READERS = { h1b, i140: () => ... }`). */
function headlineReaders(): Map<string, string[]> {
  const file = join(ROOT, HEADLINES);
  const mod = parseModule(file);
  const table = mod.decls.get("READERS") ?? "";
  const body = /=\s*\{([\s\S]*)\}/.exec(table)?.[1] ?? "";
  const out = new Map<string, string[]>();
  for (const entry of body.split(/,\s*\n/)) {
    const m = /^\s*([\w-]+)\s*(?::\s*([\s\S]*))?$/.exec(entry.trim().replace(/,$/, ""));
    if (!m) continue;
    const expr = m[2] ?? m[1]!;
    out.set(m[1]!, [...new Set(expr.match(/[A-Za-z_$][\w$]*/g) ?? [])].filter((t) => mod.decls.has(t)));
  }
  return out;
}

/**
 * How a page reaches what a test names: the chain of `file#name` from the page to the first place that passes, for a
 * failure message a person can follow. Null when it doesn't.
 */
export function trace(page: PublicPage, test: CodeTest): string[] | null {
  const starts: Node[] =
    page.kind === "article"
      ? partsUsed(read(page.file)).map((part) => articleParts().get(part)!)
      : [{ file: page.file, name: ALL }];
  const readers = headlineReaders();
  const headlines = join(ROOT, HEADLINES);
  const prev = new Map<string, string | null>();
  // The headlines module is entered only through a group's reader, as in routed().
  const routedIn = new Set<string>();
  const queue: Node[] = [];
  for (const s of starts) {
    prev.set(key(s), null);
    queue.push(s);
  }
  const show = (k: string) => {
    const [file, name] = k.split("#");
    return `${rel(file!)}#${name}`;
  };
  while (queue.length > 0) {
    const n = queue.shift()!;
    if (test(rel(n.file), textOf(n))) {
      const out: string[] = [];
      for (let k: string | null = key(n); k; k = prev.get(k) ?? null) out.unshift(show(k));
      return out;
    }
    const inside = rel(n.file) === HEADLINES;
    const groups = stepGroupsIn(textOf(n)).flatMap((g) =>
      (g === "*" ? [...readers.values()].flat() : (readers.get(g) ?? [])).map((name) => ({ file: headlines, name })),
    );
    for (const g of groups) routedIn.add(key(g));
    const next = inside && !routedIn.has(key(n)) ? [] : [...edges(n), ...groups];
    for (const e of next) {
      if (inside && rel(e.file) === HEADLINES) routedIn.add(key(e));
      if (!prev.has(key(e))) {
        prev.set(key(e), key(n));
        queue.push(e);
      }
    }
  }
  return null;
}

/** The text of everything a page's render reaches, joined. */
export function reachedText(page: PublicPage, skip: Skip = []): string {
  return reach(page, skip)
    .map((n) => textOf(n))
    .join("\n");
}

/** A test of one reached place: its module's repository-relative path and the text of what was reached. */
export type CodeTest = (path: string, text: string) => boolean;

/** Whether anything the page's render reaches passes the test. */
export function pageReads(page: PublicPage, test: CodeTest, skip: Skip = []): boolean {
  return reach(page, skip).some((n) => !skip.includes(rel(n.file)) && test(rel(n.file), textOf(n)));
}

/** Passes for anything used from these modules, named from src/ without the extension: `lib/db/bulletin`. */
export function modules(...names: string[]): CodeTest {
  const wanted = new Set(names.map((n) => `src/${n}`));
  return (path) => wanted.has(path.replace(/\.(tsx?|m?js)$/, "").replace(/\/index$/, ""));
}

/** Passes for reached code whose text matches: a reader's name, a Convex call. */
export function source(re: RegExp): CodeTest {
  return (_path, text) => re.test(text);
}

/** Either test. */
export const either =
  (...tests: CodeTest[]): CodeTest =>
  (path, text) =>
    tests.some((t) => t(path, text));

/** The MDX parts whose render reaches what the test names. */
export function partsReading(test: CodeTest, skip: Skip = []): string[] {
  const out: string[] = [];
  for (const [name, node] of articleParts()) {
    if (routed(node, skip).some((n) => !skip.includes(rel(n.file)) && test(rel(n.file), textOf(n)))) out.push(name);
  }
  return out.sort();
}

/**
 * Whether a page keeps a copy that a refresh has to expire: it declares a window (`revalidate`), or it's built once
 * and kept (`force-static`, or a page that reads nothing from the request). A page that reads `searchParams`,
 * cookies or headers, or says `force-dynamic`, renders on every request and holds nothing to expire. A route
 * handler is dynamic unless it declares a window or `force-static`. An article is cached with its template.
 */
export function isCached(page: PublicPage): boolean {
  if (page.kind === "article") return true;
  // The signed-in app renders for one person on every request.
  if (page.family?.includes("/(authenticated)")) return false;
  const src = read(page.file);
  if (/export const revalidate\s*=\s*0\s*;/.test(src)) return false;
  if (/export const revalidate\s*=/.test(src)) return true;
  if (/export const dynamic\s*=\s*["']force-static["']/.test(src)) return true;
  if (/export const dynamic\s*=\s*["']force-dynamic["']/.test(src)) return false;
  if (page.kind === "route") return false;
  return !/\bsearchParams\b|\bcookies\(\)|\bheaders\(\)|\bconnection\(\)/.test(src);
}

/** Whether a literal path is one a route serves: a bracketed segment takes one non-empty segment. */
export function servedBy(route: string, path: string): boolean {
  const rs = route.split("/");
  const ps = path.split("/");
  return rs.length === ps.length && rs.every((seg, i) => (seg.startsWith("[") ? (ps[i] ?? "") !== "" : seg === ps[i]));
}

/** Whether a literal path is served by some page, route or article. */
export function isServed(path: string): boolean {
  const routes = [...appPages(), ...articlePages()].map((p) => p.route);
  return routes.some((r) => r === path || servedBy(r, path));
}

/** The cached pages and articles whose render reaches what the test names. */
export function readersOf(test: CodeTest, skip: Skip = []): PublicPage[] {
  return [...appPages(), ...articlePages()].filter((p) => isCached(p) && pageReads(p, test, skip));
}


/**
 * What a refresh list misses: the readers neither listed by address, nor in a listed family, nor (for an article)
 * using a listed part, nor excused. Sorted, so a failure prints a stable list.
 */
export function missingFrom(
  readers: PublicPage[],
  list: { pages: readonly string[]; families?: readonly string[]; parts?: readonly string[]; excused?: Record<string, string> },
): string[] {
  const families = new Set((list.families ?? []).map(urlOf));
  const parts = new Set(list.parts ?? []);
  return readers
    .filter((p) => !list.pages.includes(p.route) && !families.has(p.route) && !(p.route in (list.excused ?? {})))
    .filter((p) => p.kind !== "article" || !partsUsed(read(p.file)).some((t) => parts.has(t)))
    .map((p) => p.route)
    .sort();
}

/**
 * Pages no refresh list names, each for a reason that holds whatever the data. A route's own test adds its own
 * reasons beside these.
 */
export const SHARED_EXCUSES: Record<string, string> = {
  "/perm-employers/[slug]":
    "about 550,000 employer pages on a 30-day window: the ones whose records moved are expired one by one (/api/revalidate-live-employers)",
  "/perm-attorneys/[slug]":
    "the law firm pages on a 30-day window: a firm's page is expired by name when its profile, or a debarment naming it, moves",
  "/perm-wages/[slug]":
    "a tail of job pages on a 30-day window, built from the quarterly files: expiring it whole costs more than the lag (revalidate-disclosure/paths.ts)",
  "/soc-codes/[title]":
    "a tail of occupation pages on a week's window, built from the quarterly files: expiring it whole costs more than the lag",
  "/badge/[kind]": "a dynamic segment can't be handed to revalidatePath: a list that needs the badges names each canonical address",
  "/badge/firm/[file]": "a firm's badge is expired with its profile (/api/revalidate-firm)",
  "/sitemap.xml": "an hour's window: it dates each page for crawlers and is rebuilt within the hour",
  "/sitemaps/[name]":
    "the child sitemaps date each page for crawlers on a day's window, a date for a crawler and no figure a reader sees (the bulletin's refresh names /sitemaps/pages.xml, whose list of months changes)",
  "/sitemap-audit.xml": "the site audit's own list of pages, read by the server's audit, never by a reader",
};

/** Each missing page with the way it reaches the data, for a failure a person can follow. */
export function explain(routes: string[], test: CodeTest): string {
  const all = [...appPages(), ...articlePages()];
  return routes
    .map((r) => {
      const p = all.find((x) => x.route === r);
      return `${r}  <-  ${p ? (trace(p, test) ?? []).join(" -> ") : "?"}`;
    })
    .join("\n");
}

/**
 * Listed literal paths that no page reading the data serves: a page renamed, deleted, or that stopped printing it.
 * A page that renders on every request still counts as a reader here: listing it costs nothing.
 */
export function notReaders(paths: readonly string[], test: CodeTest): string[] {
  const readers = [...appPages(), ...articlePages()].filter((p) => pageReads(p, test));
  return paths.filter((p) => !readers.some((r) => r.route === p || servedBy(r.route, p))).sort();
}

/** A page's declared window in seconds, or null when it declares none. */
export function windowOf(page: PublicPage): number | null {
  if (page.kind === "article") return null;
  const m = /export const revalidate\s*=\s*([\d_]+)/.exec(read(page.file));
  return m ? Number(m[1]!.replace(/_/g, "")) : null;
}

/**
 * The pages that show people's reports beside official figures (StepBothSources), by the steps each asks for. One reader
 * serves every step (src/lib/db/stepMarks.ts), so the walk above sees each page reach every figure; a page is excused
 * from a list whose figure belongs to a step it doesn't show. A page that starts asking for a step leaves its excuse here.
 */
const STEPS_SHOWN: Record<string, readonly string[]> = {
  "/embed/i140-queue": ["i140"],
  "/embed/i140-trends": ["i140"],
  "/embed/i485-by-field-office": ["i485"],
  "/embed/i485-position": ["i485"],
  "/embed/perm-timeline": ["perm"],
  "/embed/priority-date": ["i485"],
  "/embed/pwd-queue": ["pwd"],
  "/embed/visa-bulletin": ["i485"],
  "/h1b-lottery-odds": ["h1b"],
  "/i140-awaiting-visa": ["i140"],
  "/i485-by-field-office": ["i485"],
  "/lca-cases": ["h1b"],
  "/nvc-waiting-list": ["consular"],
  "/perm-cases": ["perm"],
  "/perm-decision-activity": ["perm"],
  "/perm-recruitment": ["pwd", "perm"],
  "/perm-rfi-audit": ["perm"],
  "/pwd-cases": ["pwd"],
  "/tools/eb2-vs-eb3": ["i485"],
  "/tools/i140-calculator": ["i140"],
  "/tools/i140-trends": ["i140"],
  "/tools/i485-queue-position": ["i485"],
  "/tools/perm-timeline-calculator": ["perm"],
  "/tools/pwd-calculator": ["pwd"],
  "/tools/uscis-case-inquiry": ["i140", "i485"],
  "/uscis-processing-times": ["i140", "i485"],
  "/uscis-processing-times/[form]": ["i140", "i485", "consular", "h1b"],
  "/uscis-processing-times/[form]/[month]": ["i140", "i485", "consular", "h1b"],
  "/uscis-rfe-rates": ["i140"],
  "/visa-bulletin": ["i485", "consular"],
  "/visa-issuances": ["consular"],
};

/** Every page above that shows none of `steps`, with the reason. */
export function excusedFromSteps(...steps: string[]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(STEPS_SHOWN)
      .filter(([, shown]) => !shown.some((s) => steps.includes(s)))
      .map(([route, shown]) => [route, `its step figures are for ${shown.join(" and ")} only`]),
  );
}
