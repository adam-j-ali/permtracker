import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Public copy says what a figure is, whose it is, its date and its limit. It never says how often we read a source or
 * with what: no sweep, nothing nightly, no "times a day", no "every N minutes", no scraper, no scripts, and our USCIS
 * sample is "a large sample of USCIS receipts", never where a status was read. Read here:
 * every sentence a component, a page, a library or an email can print (strings and JSX text, never comments or
 * one-word identifiers), the articles and the API reference.
 */
const SCHEDULE = /\bsweeps?\b|\bnightly\b|\btimes a day\b|\bevery (\d+|a few|few|five|ten|fifteen) minutes\b|\b(every|each) (night|morning)\b|\bcheck of every\b|\bread in full by\b|\b(daily|weekly|hourly) (check|read)(s|ing|ings)?\b|\b(refreshed|updated|re-measured) (daily|every (day|night|morning))\b|\bwe (check|look for changes) (every|once|twice)\b|\bscrapers?\b|\bscrap(e|ed|es|ing)\b|\bscripts?\b|\bcorpus\b|\bbackfill\w*|\blive half\b|\brecords the answer\b|\bsample\b[^.]{0,60}\bcase status page/i;

/** Whole pages that may use those words, and why. */
const EXCEPTIONS: Record<string, string> = {
  "src/app/(site)/(public)/privacy/page.tsx": "the Privacy Policy: what happens to a person's own data is said in full",
  "src/app/(site)/(public)/terms/page.tsx": "the Terms: what a visitor may not run against the site",
  "src/app/(site)/(public)/api-terms/page.tsx": "the API terms: what a developer may not run against the API",
  "src/lib/compare/rivals.ts": "what other trackers' own pages say, quoted",
  "src/lib/typedMeasurements.ts": "the register of typed figures: notes for whoever rechecks one, never printed",
  "src/app/api/cron/dispatch/jobs.ts": "the names of the server's own jobs, in its logs",
};

/** Single sentences that may, each found by the words given: none of them says how a source is read. */
const ALLOWED: Record<string, readonly string[]> = {
  // How often we check our own site says nothing about how a source is read.
  "src/components/status/UptimeHistory.tsx": ["Checked from outside every 5 minutes"],
  "src/app/(site)/(public)/editorial-standards/page.tsx": ["Every morning the live pages are checked as a browser renders them"],
  "src/app/(site)/(public)/developers/page.tsx": ["Give a script only what it needs"],
  "src/app/(site)/(public)/security/page.tsx": ["content-security-policy", "where scripts, styles and connections", "An automated script sent sign-up requests"],
  "src/app/(site)/(public)/extension/page.tsx": ["to read the case information your own account page receives", "Wakes the extension every six hours"],
  "src/components/settings/ApiKeysSection.tsx": ["My script", "From a script"],
  "src/components/home/Preloader.tsx": ["(function(){"],
  "src/app/api/google/window/route.ts": ["<!doctype html>"],
  "src/app/api/revalidate-sweep/route.ts": ["[revalidate-sweep]"],
  "src/lib/caseIndex/statusGroupsDocument.ts": ["scripts/test_status_groups.py"],
  "src/lib/db/predictions.ts": ["nightly PERM backtest", "nightly wage-request backtest"],
  "src/lib/scorecard/alarms.ts": ["The grading or the sweep behind it may have stopped", "every night"],
  "src/lib/scorecard/verdict.ts": ["Counting each morning's decisions once"],
  "src/lib/seo/jsonLdCheck.ts": ["schema_org_properties.json"],
  "src/lib/sitemap/build.ts": ["the nightly table is empty"],
  "content/changelog/a-page-for-every-uscis-office.mdx": ["so a script gets the same rows you see"],
  "content/changelog/case-lists-start-with-the-search.mdx": ["The Privacy Policy now covers"],
  "content/changelog/corrections.mdx": ["whenever a script is added or removed"],
  // When our own estimates are written down, so nobody can say they came after the answer.
  "src/app/(site)/(public)/estimate-scorecard/page.tsx": ["A fresh sample, every morning", "Recomputed every night"],
  "content/guides/how-accurate-are-perm-estimates.mdx": ["recorded every morning before DOL decides"],
  "content/guides/track-a-prevailing-wage-request.mdx": ["written down each morning before DOL decides"],
  // DOL's decisions of one morning, and a person's own deadlines.
  "src/components/board/lca/WaitSection.tsx": ["the LCAs it certified each morning"],
  "src/components/settings/DeadlineEnforcementToggle.tsx": ["Cases are checked each morning"],
  "content/guides/how-to-find-your-soc-code.mdx": ["The code's tasks show the words"],
  "content/guides/perm-experience-gained-with-employer.mdx": ["small scripts"],
  "content/guides/uscis-processing-times-median-vs-80-percent.mdx": ["USCIS's own explanation page"],
  "docs/API.md": ["every 5 minutes while the app is open", "scripts/data/alert_routes.json", "by_deletedAt_caseNumber"],
};

/** Not read by the public: the owner's own screens. */
const NOT_PUBLIC = /(^|\/)(admin|__tests__|__mocks__)(\/|$)|\.(test|stories)\.tsx?$/;

const ROOT = process.cwd();

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = `${dir}/${e.name}`;
    if (NOT_PUBLIC.test(path)) return [];
    if (e.isDirectory()) return files(path, ext);
    return ext.test(e.name) ? [path] : [];
  });
}

/** What a source file can print: each string, template and run of JSX text that holds more than one word. */
function sentences(path: string, source: string): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) out.push(node.text);
    else if (ts.isTemplateExpression(node)) out.push(node.head.text + node.templateSpans.map((s) => `0${s.literal.text}`).join(""));
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true));
  return out.map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.includes(" "));
}

function scheduleWords(path: string, source: string): string[] {
  const said = /\.(md|mdx)$/.test(path) ? source.replace(/\{\/\*[\s\S]*?\*\/\}|<!--[\s\S]*?-->/g, "").split("\n") : sentences(path, source);
  return said
    .filter((s) => !/^SELECT /.test(s) && !(ALLOWED[path] ?? []).some((ok) => s.includes(ok)))
    .filter((s) => SCHEDULE.test(s.replace(/scripts\/[\w./-]+/g, "")))
    .map((s) => `${path}: ${s.trim().slice(0, 160)}`);
}

const PUBLIC = [...files("src/app", /\.tsx?$/), ...files("src/components", /\.tsx?$/), ...files("src/lib", /\.tsx?$/), ...files("src/emails", /\.tsx?$/), ...files("content", /\.mdx?$/), "docs/API.md"];

describe("public copy never says how often or with what a source is read", () => {
  it("reads the pages, the components, the libraries, the emails and the articles", () => {
    expect(PUBLIC.length).toBeGreaterThan(1000);
    for (const file of [...Object.keys(EXCEPTIONS), ...Object.keys(ALLOWED)]) expect(PUBLIC, file).toContain(file);
  });

  it("says none of it outside the named files", () => {
    const found = PUBLIC.filter((f) => !(f in EXCEPTIONS)).flatMap((f) => scheduleWords(f, readFileSync(join(ROOT, f), "utf8")));
    expect(found).toEqual([]);
  }, 30_000);

  it("lets a share say its sample is random, which limits the figure, but not how often it's drawn", () => {
    expect(scheduleWords("x.mdx", "Each figure is estimated from a random sample, never a random draw of everything.")).toEqual([]);
    expect(scheduleWords("x.mdx", "A random sample is drawn every 15 minutes.")).toHaveLength(1);
  });

  it("catches a planted sentence each way the copy writes one, and leaves comments and identifiers alone", () => {
    const caught = (line: string) => scheduleWords("x.tsx", line).length;
    expect(caught('const a = "Our nightly check reads it.";')).toBe(1);
    expect(caught("const a = <p>Read every 15 minutes by day.</p>;")).toBe(1);
    expect(caught("const a = `The sweep ran ${n} times a day`;")).toBe(1);
    expect(caught('const a = "A scraper of ours reads the page.";')).toBe(1);
    expect(caught('const a = "From our check of every pending case.";')).toBe(1);
    expect(caught('const a = "Every waiting case read in full by 10:55 AM ET";')).toBe(1);
    expect(caught('const a = "Our daily check saw it.";')).toBe(1);
    expect(caught('const a = "We look for changes twice a day.";')).toBe(1);
    expect(scheduleWords("x.mdx", "DOL refuses scripts, so we copy it.")).toHaveLength(1);
    expect(caught('// the nightly sweep\nconst a = "sweep-observed";')).toBe(0);
    expect(caught('const a = "Updated today at 3:52 PM.";')).toBe(0);
  });
});
