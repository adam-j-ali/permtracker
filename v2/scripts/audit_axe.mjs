/**
 * axe-core over rendered pages, in both themes, to WCAG 2.2 AA.
 *
 *   node scripts/audit_axe.mjs <base-url> <path>... [--json out.json] [--workers N]
 *
 * --workers N checks N pages at once in the one browser (default 1). Only for a local copy of the site (the deploy
 * build, Nov 24 2026: 420 s one page at a time); never against production, which takes them one by one.
 *
 * One browser, one page at a time. Each page is checked in light and dark at
 * 1440 and at 390, since a phone layout can hide or crowd what a desktop one
 * doesn't. Prints each rule broken with how many elements and an example, and
 * exits 1 when anything is serious or critical, or a page didn't load (a page answered
 * with the front door's busy page, 429 or 503, didn't load). Run it against a dev server
 * on production data, or against production for a short list of pages (scripts/page_checks.py, each
 * morning); never against production in bulk.
 *
 * axe can't judge everything: it skips contrast over images and gradients,
 * and says nothing about whether a label makes sense. A clean run is the
 * floor, not the verdict.
 */
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { writeFileSync } from "node:fs";
import { sendAuditKeyOnCheckedRoutes } from "./lib_audit_routes.mjs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const VIEWS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
/** The statuses nginx answers with its own refusal pages (scripts/oracle/nginx/errors). */
const REFUSED = new Set([429, 503]);

const args = process.argv.slice(2);
const jsonAt = args.indexOf("--json");
const jsonOut = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null;
const workersAt = args.indexOf("--workers");
const WORKERS = workersAt >= 0 ? Math.max(1, Number(args.splice(workersAt, 2)[1]) || 1) : 1;
const [base, ...paths] = args;
if (!base || paths.length === 0) throw new Error("usage: audit_axe.mjs <base-url> <path>... [--json out.json]");

const results = [];
let serious = 0;
// The Mac's own Chrome here; installed Chrome by its channel anywhere else (GitHub's runners carry it),
// or Playwright's own Chromium where no Chrome is built (the deploy's ARM runner: PT_BROWSER=chromium).
const browser = await chromium.launch(
  process.platform === "darwin"
    ? { executablePath: CHROME, headless: true }
    : process.env.PT_BROWSER === "chromium"
      ? { headless: true }
      : { channel: "chrome", headless: true },
);
async function checkPage(path) {
    for (const scheme of ["light", "dark"]) {
      for (const v of VIEWS) {
        const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, colorScheme: scheme, reducedMotion: "reduce" });
        // The data routes behind Cloudflare's browser check get the audit key, so a page's tables load as a person sees them.
        await sendAuditKeyOnCheckedRoutes(ctx, base);
        const page = await ctx.newPage();
        const where = `${path} ${scheme} ${v.w}`;
        try {
          const response = await page.goto(base + path, { waitUntil: "load", timeout: 300_000 });
          // A refusal (the front door's busy or slow-down page) isn't the page: checking it would pin the busy
          // page's findings on this page, or pass this page unread. It counts as not checked.
          const status = response?.status() ?? 0;
          if (REFUSED.has(status)) throw new Error(`answered ${status}, the site's busy page: not checked`);
          if (response?.headers()["cf-mitigated"] === "challenge") throw new Error("Cloudflare answered with its browser check: not checked");
          await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
          await page.waitForTimeout(1500);
          const r = await new AxeBuilder({ page }).withTags(TAGS).exclude("nextjs-portal").analyze();
          for (const x of r.violations) {
            if (x.impact === "serious" || x.impact === "critical") serious += 1;
            results.push({ where, rule: x.id, impact: x.impact, count: x.nodes.length, help: x.help, example: x.nodes[0]?.target?.join(" ") ?? "", why: x.nodes[0]?.failureSummary?.split("\n").slice(0, 2).join(" ") ?? "" });
          }
          console.log(`${r.violations.length === 0 ? "clean" : `${r.violations.length} rule(s)`}  ${where}`);
        } catch (e) {
          console.log(`FAIL  ${where}  ${String(e).slice(0, 100)}`);
          // A page that didn't load wasn't checked, so it can't pass.
          serious += 1;
          results.push({ where, rule: "load-failed", impact: "unknown", count: 0, help: String(e).slice(0, 200), example: "", why: "" });
        } finally {
          await ctx.close();
        }
      }
    }
}

try {
  // WORKERS pages at once, each taking the next path in order; one page's four views stay in sequence.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(WORKERS, paths.length) }, async () => {
    while (next < paths.length) await checkPage(paths[next++]);
  }));
} finally {
  await browser.close();
}

const byRule = new Map();
for (const r of results) {
  const k = `${r.impact} ${r.rule}`;
  const e = byRule.get(k) ?? { ...r, pages: [] };
  e.pages.push(`${r.where} (${r.count})`);
  byRule.set(k, e);
}
console.log(`\n${results.length} finding(s) over ${paths.length} page(s), ${serious} serious or critical`);
for (const [k, e] of [...byRule].sort()) {
  console.log(`\n${k}: ${e.help}`);
  console.log(`  e.g. ${e.example}  ${e.why}`);
  for (const p of e.pages.slice(0, 8)) console.log(`  ${p}`);
  if (e.pages.length > 8) console.log(`  and ${e.pages.length - 8} more`);
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(results, null, 1));
process.exit(serious > 0 ? 1 : 0);
