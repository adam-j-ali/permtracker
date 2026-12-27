import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

/**
 * One home per rule: each rule below has its module in each language, and nothing else in src/, convex/ or scripts/
 * computes it again. A second copy drifts (the Wilson interval was typed four times, the day difference over forty),
 * so each rule is a pattern that finds a copy, a probe that proves the pattern finds the shape that shipped, and a
 * scan of the tree that must come back empty.
 */

const ROOTS = ["src", "convex", "scripts"];
const SKIP_DIRS = new Set(["node_modules", "_generated", ".next", "__pycache__"]);
const THIS_FILE = "src/lib/__tests__/one-home-per-rule.test.ts";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return SKIP_DIRS.has(name) ? [] : files(p);
    return /\.(ts|tsx|mjs|py)$/.test(name) ? [p] : [];
  });
}

interface Rule {
  name: string;
  /** The module(s) that hold the rule. */
  homes: readonly string[];
  /** Lines that compute the rule again. */
  copy: RegExp;
  /** Code shaped like a copy that shipped, which the pattern must find once. */
  probe: string;
  /** A line that only looks similar, which the pattern must pass. */
  spare: string;
}

const RULES: readonly Rule[] = [
  {
    name: "the Wilson interval",
    homes: ["convex/lib/wilson.ts", "scripts/lib_wilson.py"],
    // The interval's square root over p(1 - p), in either language, and any function named for it. A plain
    // plus-or-minus has the same root, so a hand-made margin is caught too.
    copy: /sqrt\(.*\b1 - p\b|\b(?:function|def)\s+wilson|\bconst\s+wilson\w*\s*=\s*\(|1\.959963/i,
    probe: "  const half = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / denom;",
    spare: "  const share = certified / decided; // 1.96M rows read",
  },
  {
    name: "the day difference",
    homes: ["convex/lib/time.ts", "scripts/lib_days.py"],
    // Two parsed days subtracted (on one line or split over several), a parsed day divided by a day's milliseconds
    // (a day number), or a helper named for either. Elapsed time from an instant (Date.now() less a stamp) is a
    // different measure and isn't matched.
    copy: /(?:Date\.parse|Date\.UTC)\([^;]*?\)\s*\)?\s*-\s*(?:Date\.parse|Date\.UTC)\(|Date\.parse\([^;()]*\)\s*\/\s*\(?(?:MS_PER_DAY|86_?400_?000|DAY_MS)\b|\b(?:function|const)\s+(?:daysBetween|daysFrom|dayNum|dayNumber|dayIndex)\b|\bdef\s+days_between\b/,
    probe: `  const span = Math.round(
    (Date.parse(\`\${to}T12:00:00Z\`) -
      Date.parse(\`\${from}T12:00:00Z\`)) /
      MS_PER_DAY,
  );`,
    spare: "  const age = Math.floor((Date.now() - row.computedAt) / MS_PER_DAY);",
  },
  {
    name: "a new figure's floor words and margin words",
    homes: ["src/lib/floors.ts"],
    // The words live in scripts/data/floors.json; a margin or a "not enough yet" sentence put together in code is a
    // second copy of them.
    copy: /give or take (?:\$\{|\{)|f"give or take|Not enough [^"`\n]*yet to give/,
    probe: "  const said = `give or take ${margin.toFixed(1)} points`;",
    spare: "# Filed within two weeks of the quiet period's end: as soon as the rules allow, give or take.",
  },
  {
    name: "the approval and denial rate",
    homes: ["convex/lib/approval.ts", "scripts/lib_shares.py"],
    // A certified, approved or denied count divided by the decisions (a variable named for them, or certified plus
    // denied written out) or by every outcome (a total). Comment lines and an API field's description state the rule in
    // words and are passed.
    copy: /^(?![^\n]*\.describe\()(?![ \t]*(?:\/\*|\*|\/\/|#))[^\n]*?[\w.]*(?:[cC]ertified|[aA]pproved|[dD]enied)\w*[ \t]*\/[ \t]*\(?[ \t]*(?:\w*decided\w*\b|[\w.]*(?:[cC]ertified|[aA]pproved)\w*[ \t]*\+[ \t]*[\w.]*denied\b|[\w.]*(?:[tT]otal|[oO]utcomes)\b)/m,
    probe: "  return decided > 0 ? t.approved / decided : null;",
    spare: [
      "                  const width = (decided / maxDecided) * 100;",
      " * denied / (approved + denied). A rate over receipts drifts with the backlog",
      '  certifiedShare: z.number().nullable().describe("certified / (certified + denied), from 0 to 1."),',
      "  return { decided: moves, grantedShare: granted / moves };",
      "    /** certified / (certified + denied), or null under the floor. */",
    ].join("\n"),
  },
  {
    name: "a day on the reader's own calendar",
    // Nine calculators and the case import each typed this (Nov 25 2026); one more copy is how a fix reaches eight.
    homes: ["src/lib/readerToday.ts"],
    copy: /getFullYear\(\)\}-\$\{String\(\w+\.getMonth\(\) \+ 1\)/,
    probe: '  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;',
    spare: "  const year = d.getUTCFullYear(); // a UTC day, the server's count",
  },
  {
    name: "a PERM case's decision estimate, assembled",
    // Each assembler passes every input (stragglers, the measured range, the stage figures, the RFI clock); one that
    // left five out quoted employer pages a different range than the case page gave a case filed the same day
    // (Nov 25 2026). A new surface calls estimatePermCase (src/lib/db/permEstimate.ts) instead of a sixth assembler.
    homes: [
      "src/lib/caseEstimate.ts",
      "src/lib/db/permEstimate.ts",
      "src/components/tools/CaseStatusResult.tsx",
      "src/components/tools/CaseEstimate.tsx",
      "src/lib/appCaseEstimate.ts",
      "src/lib/__tests__/caseEstimate.test.ts",
    ],
    copy: /\bbuildCaseEstimate\(/,
    probe: "  const est = buildCaseEstimate({ filingDate: today, status: \"ANALYST REVIEW\", isFinal: false, estimator, today });",
    spare: 'import { buildCaseEstimate, type CaseEstimate } from "@/lib/caseEstimate";',
  },
  {
    name: "the road's steps, their names and their order (D2)",
    // The road (convex/lib/road/steps.ts, re-exported by src/lib/road.ts) names each step, its menu group and its
    // place; the site map, the step pages, the journey and the weekly email read it. A copied list of the menu's step
    // groups in a test missed the I-485 and the consulate for a week (Nov 25 to Dec 1 2026). The tests that pin the
    // names a reader sees (the planner's stages begin with the same words) are homes: they hold the words, not a list
    // anything reads.
    homes: [
      "convex/lib/road/steps.ts",
      "src/lib/road.ts",
      "src/lib/__tests__/road.test.ts",
      "src/lib/__tests__/journey.test.ts",
      "src/lib/myCase/__tests__/road.test.ts",
      "src/components/tools/planner/__tests__/GreenCardPlanner.test.tsx",
    ],
    copy: /"Wage request"[\s,|]*"Recruitment"|["']pwd["'],\s*["']recruitment["'],\s*["']perm["']|\bpwd:\s*["']The wage request["']/,
    probe: 'export type DataGroup =\n  | "Your case"\n  | "Wage request"\n  | "Recruitment"\n  | "PERM"\n  | "I-140"',
    spare: [
      '  s("pwd-cases", "Wage request", "Wage requests", "/pwd-cases"),',
      '      <StepBothSources here="/green-card-timelines" groups={["pwd", "perm", "i140", "i485", "consular"]} />',
      'const EMPLOYMENT_STAGES: readonly CaseStatus[] = ["pwd", "recruitment", "eta9089", "i140"];',
    ].join("\n"),
  },
  {
    name: "a wage request's estimated determination (D6)",
    // The day rule, with DOL's month table only when our count is missing or stale, is estimatePwdDetermination: the
    // calculator, a request's own page and the scorecard each composed it by hand until Dec 1 2026. A new caller asks
    // the one rule; the month table's own counts come back with it.
    homes: ["convex/lib/perm/calculators/pwdQueue.ts", "convex/lib/perm/calculators/pwdQueue.test.ts"],
    copy: /\bestimatePwdQueue\(/,
    probe: "    month && est && est.asOf && est.backlog.length > 0\n      ? estimatePwdQueue({\n          requestMonth: month,",
    spare: "  estimatePwdQueue,\n  monthInDolTable,\n  // the month table (estimatePwdQueue's month) stands in",
  },
  {
    name: "which rows a typed search keeps (D14)",
    // The site's one plain search is hasEveryWord (convex/lib/fuzzy.ts): every typed word, in any order, case, accents
    // and punctuation aside. Twelve lists each matched the typed text as one lower-cased run of letters until Dec 1
    // 2026, so "devops acme" or "sao paulo" found nothing in some and something in others. The API's name search is SQL
    // LIKE (src/lib/db/like.ts, a home too), and its sandbox answers by that rule's JS twin, likeMatches.
    homes: ["convex/lib/fuzzy.ts", "src/lib/fuzzy.ts", "src/lib/db/like.ts"],
    copy: /\.to(?:Lower|Upper)Case\(\)\.(?:includes|indexOf|startsWith)\(\s*(?:q|query|needle|search|searchQuery|term|typed)\s*\)/,
    probe: "      ? working.filter((r) => searchText(r).toLowerCase().includes(q))",
    spare: [
      '  const isMac = typeof navigator !== "undefined" && navigator.platform?.toLowerCase().includes("mac");',
      "  const found = tables.find((t) => t.caption.toLowerCase().includes(lower));",
    ].join("\n"),
  },
  {
    name: "one fuzzy matcher: its text fold, edit distance and letter index (D14)",
    // normalizeText, editDistance and the letter-triplet index live in convex/lib/fuzzy.ts; the picker's own accent
    // fold (comboboxFilter.ts's foldText) was a second one until Dec 1 2026. A fold for SQL needles that only trims and
    // upper-cases (caseSearchReads.ts) is a different job and passes.
    homes: ["convex/lib/fuzzy.ts", "src/lib/fuzzy.ts"],
    copy: /\bfunction\s+fold\w*\([^)]*\)[^{]*\{\s*return\s+\w+\s*\.normalize\(|\b(?:function|const)\s+(?:editDistance|[lL]evenshtein\w*|[dD]amerau\w*|trigrams)\b/,
    probe: 'export function foldText(s: string): string {\n  return s\n    .normalize("NFD")\n    .replace(/[\\u0300-\\u036f]/g, "")',
    spare: 'export function foldText(v: string): string {\n  return v.replace(/\\s+/g, " ").trim().toUpperCase();\n}',
  },
];

/** Where a file computes a rule outside its homes, as file:line (a copy may run over several lines). */
function copiesOf(rule: Rule, path: string, source: string): string[] {
  if (rule.homes.includes(path) || path === THIS_FILE) return [];
  const all = new RegExp(rule.copy.source, `${rule.copy.flags}g`);
  return [...source.matchAll(all)].map((m) => `${path}:${source.slice(0, m.index).split("\n").length}`);
}

describe("one home per rule", () => {
  const all = ROOTS.flatMap(files);
  // Read once for every rule: the tree is a few thousand files, and three reads of it ran past the default timeout.
  let sources: readonly (readonly [string, string])[] = [];
  beforeAll(() => {
    sources = all.map((f) => [f, readFileSync(f, "utf8")] as const);
  }, 60_000);

  it("reads the whole tree", () => {
    expect(all.length).toBeGreaterThan(2000);
    expect(sources).toHaveLength(all.length);
  });

  describe.each(RULES)("$name", (rule) => {
    it("finds a copy shaped like one that shipped, and spares a line that only looks like one", () => {
      expect(copiesOf(rule, "x.ts", rule.probe)).toHaveLength(1);
      expect(copiesOf(rule, "x.ts", rule.spare)).toEqual([]);
    });

    it("has its homes", () => {
      for (const home of rule.homes) expect(statSync(home).isFile()).toBe(true);
    });

    it("is computed nowhere else", () => {
      const found = sources.flatMap(([f, source]) => copiesOf(rule, f, source));
      expect(found).toEqual([]);
    }, 30_000);
  });
});
