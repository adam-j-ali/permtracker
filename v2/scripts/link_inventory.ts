/**
 * Every data page's outbound internal links and the box it ends with, grouped by the site map's step (N27 B.1, Nov 29
 * 2026): what a reader on each page can reach next, from the page's own source and the parts it draws, plus the
 * closing box and the step's road that DataShell adds (src/lib/stageLinks.ts). Read from the source, so it needs no
 * server and never loads the live site.
 *
 * It flags two gaps: a page past PERM whose own body links a PERM page (the Nov 26 rule), and a page whose body links
 * neither the step before nor the next one (the road at its foot still does; the flag says the body doesn't).
 *
 * Build and run (prints a report; --json for the raw rows):
 *   node_modules/.bin/esbuild scripts/link_inventory.ts --bundle --platform=node --format=esm \
 *     --tsconfig=tsconfig.json --outfile=node_modules/.cache/link-inventory/run.mjs
 *   node node_modules/.cache/link-inventory/run.mjs [--json]
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { GROUPS, OVERVIEW, SECTIONS, type DataGroup } from "../src/lib/siteMap";
import { PAST_PERM, STAGE_LINKS, closingBoxFor, linksFor, stageForPath } from "../src/lib/stageLinks";

const V2 = process.cwd();
const PUBLIC = join(V2, "src/app/(site)/(public)");
/** How many imports deep a page's own parts are read: the page, the parts it draws, and theirs. */
const DEPTH = 2;
const HREF = [/href=["'](\/[^"'#?]*)/g, /href:\s*["'](\/[^"'#?]*)/g, /href=\{["'`](\/[^"'`$#?{]*)/g];
const IMPORT = /from\s+["']((?:@\/|\.{1,2}\/)[^"']+)["']/g;
const PERM_SIDE = /^\/(perm-|pwd-|case-search|tools\/(perm-|pwd-))/;

function pageFile(href: string): string | null {
  const direct = join(PUBLIC, href, "page.tsx");
  if (existsSync(direct)) return direct;
  const parent = join(PUBLIC, href.split("/").slice(0, -1).join("/"));
  if (!existsSync(parent)) return null;
  const dyn = readdirSync(parent).find((d) => d.startsWith("[") && existsSync(join(parent, d, "page.tsx")));
  return dyn ? join(parent, dyn, "page.tsx") : null;
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(V2, "src", spec.slice(2)) : resolve(dirname(from), spec);
  for (const f of [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")]) if (existsSync(f)) return f;
  return null;
}

/**
 * Files that hold every page's entries in one map, each page drawing only its own (`<PageBasics page="key">`): read
 * whole, every page would seem to link every other page's answers. Only the page's own entry is read.
 */
const KEYED = join(V2, "src/components/data/PageBasics.tsx");

function keyedLinks(text: string, out: Set<string>) {
  const basics = readFileSync(KEYED, "utf8");
  for (const m of text.matchAll(/<PageBasics[^>]*\bpage="([\w-]+)"/g)) {
    const start = basics.indexOf(`\n  "${m[1]}": [`);
    if (start < 0) continue;
    const rest = basics.slice(start + 1);
    const end = rest.slice(1).search(/\n {2}(?:"[\w-]+": \[|\};)/);
    const block = end > 0 ? rest.slice(0, end + 1) : rest;
    for (const re of HREF) for (const h of block.matchAll(re)) out.add(h[1]!.replace(/\/+$/, "") || "/");
  }
}

/** The internal addresses a file and its parts (to DEPTH) link, each once. */
function linksIn(file: string): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  const walk = (f: string, depth: number) => {
    if (seen.has(f)) return;
    seen.add(f);
    const text = readFileSync(f, "utf8");
    for (const re of HREF) for (const m of text.matchAll(re)) out.add(m[1]!.replace(/\/+$/, "") || "/");
    keyedLinks(text, out);
    if (depth === 0) return;
    for (const m of text.matchAll(IMPORT)) {
      const next = resolveImport(f, m[1]!);
      // Only the parts that draw links (components and pages): a list in src/lib names pages for menus and maps, and
      // read here it would seem to be linked from every page that imports it.
      if (next && next !== KEYED && (next.includes("/src/components/") || next.includes("/src/app/")) && !next.includes("__tests__")) walk(next, depth - 1);
    }
  };
  walk(file, DEPTH);
  return out;
}

interface Row {
  group: DataGroup | "Calculators" | "Data";
  name: string;
  href: string;
  stage: string | null;
  box: string;
  road: { before: string | null; next: string[]; tool: string | null; also: string[] };
  body: string[];
  flags: string[];
}

const rows: Row[] = [OVERVIEW, ...SECTIONS].map((p) => {
  const stage = stageForPath(p.href);
  const file = pageFile(p.href);
  const body = file ? [...linksIn(file)].filter((h) => h !== p.href).sort() : [];
  const road = stage ? linksFor(stage, p.href) : { before: null, next: [], tool: null, also: [] };
  const flags: string[] = [];
  if (!file) flags.push("no page file found");
  if (stage && PAST_PERM.has(stage)) for (const h of body) if (PERM_SIDE.test(h)) flags.push(`past PERM, its body links ${h}`);
  if (stage) {
    const steps = [STAGE_LINKS[stage].before?.href, ...STAGE_LINKS[stage].next.map((n) => n.href)].filter(Boolean) as string[];
    if (steps.length && !steps.some((h) => body.includes(h))) flags.push("its body links neither the step before nor the next (the road at its foot does)");
  }
  return {
    group: "group" in p ? p.group : "Data",
    name: p.name,
    href: p.href,
    stage,
    box: closingBoxFor(p.href),
    road: { before: road.before?.href ?? null, next: road.next.map((n) => n.href), tool: road.tool?.href ?? null, also: road.also.map((n) => n.href) },
    body,
    flags,
  };
});

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(rows, null, 1));
} else {
  const order: string[] = ["Data", ...GROUPS, "Calculators"];
  for (const group of order) {
    const inGroup = rows.filter((r) => r.group === group);
    if (inGroup.length === 0) continue;
    console.log(`\n## ${group}`);
    for (const r of inGroup) {
      console.log(`- ${r.name} (${r.href}): step ${r.stage ?? "none"}, ends with the ${r.box} box, ${r.body.length} links in its body`);
      console.log(`    road: before ${r.road.before ?? "none"}; next ${r.road.next.join(", ") || "none"}; tool ${r.road.tool ?? "none"}; also ${r.road.also.join(", ") || "none"}`);
      for (const f of r.flags) console.log(`    GAP: ${f}`);
    }
  }
  const gaps = rows.flatMap((r) => r.flags.map((f) => `${r.href}: ${f}`));
  console.log(`\n${rows.length} pages, ${gaps.length} gaps flagged (${gaps.filter((g) => g.includes("past PERM")).length} past PERM linking back).`);
}
