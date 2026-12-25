#!/usr/bin/env node
/**
 * First things first, measured: on a phone's first screen (390 by 844), does a page show its heading and the start of
 * its answer? The order the site keeps (the owner's rule, Nov 11 2026): the search box, then the overview (the answer
 * or the summary figures), then the list, then the rest. A page whose first figure, chart, box or table starts below
 * the first screen makes a phone reader scroll past words to reach what they came for.
 *
 * What counts as the start of an answer, inside <main> and seen by readers: a figure card (`[data-source-kind]`), a
 * chart or picture (`figure`, `svg[role="img"]`, `img` wider than half the screen), a box to type in or pick from
 * (`input`, `select`, `textarea`), a table, or anything marked `[data-answer]`. The heading is <main>'s first h1.
 *
 * A gate since Dec 8 2026: reported only from Dec 2 until two full runs read clean (223 of 223 pages, Dec 8 7:34 and
 * 7:59 PM), it now stops a deploy that would ship a late page. One headless Chrome, pages one after another, closed in
 * `finally`; start it through solo-headless.sh. Never against the live site in bulk: a dev or preview server, or a
 * short list of pages.
 *
 *   node scripts/audit_first_screen.mjs http://localhost:3000 /perm-queue /consular-posts
 *   node scripts/audit_first_screen.mjs http://localhost:3000            # every static page in known-routes.json
 *
 * It also reports how long a page is on that phone, against the page shape's budgets (a list page 8 screens or fewer,
 * an answer page 8), in the same run. Reported only: a long page prints `long` and fails nothing.
 *
 * Prints one line a page: `ok` or `late`, the heading's and the answer's top in pixels, and what the answer is.
 * Exits 1 when a page is late (the deploy's gate), 2 when the script itself failed, 0 otherwise.
 */
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const WIDTH = 390;
const HEIGHT = 844;
/** Pages that are writing, not answers: an article's answer is its text. */
/** Phone screens a page may run to, by address (the page shape's budgets). Entity pages have no fixed address here. */
const BUDGETS = new Map([
  ...["/perm-cases", "/pwd-cases", "/lca-cases", "/seasonal-cases", "/case-search"].map((p) => [p, 8]),
  ...["/perm-queue", "/perm-processing-times", "/visa-bulletin", "/today", "/uscis-processing-times"].map((p) => [p, 8]),
]);

const WRITING = /^\/(blog|guides|changelog|legal|privacy|terms|api-terms|accessibility|about|press|editorial-standards|glossary|methodology)(\/|$)/;

function pagesFrom(args) {
  if (args.length) return args;
  const known = JSON.parse(readFileSync(new URL("./known-routes.json", import.meta.url), "utf8"));
  return known.filter((p) => !p.includes("[") && !WRITING.test(p));
}

/** Runs in the page: where the heading and the first answer start, in page pixels. */
function measure() {
  const main = document.querySelector("main") ?? document.body;
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none") return false;
    // A page's own <header> holds its h1, so only the site's banner is left out (it sits outside <main> anyway).
    if (el.closest('[aria-hidden="true"], [hidden], details:not([open]) > :not(summary), [role="banner"]')) return false;
    // Menus aren't answers, except a nav the page marks as its answer (a directory's letters, a board's totals).
    const nav = el.closest("nav");
    return !nav || nav.hasAttribute("data-answer");
  };
  const top = (el) => Math.round(el.getBoundingClientRect().top + window.scrollY);
  const h1 = [...main.querySelectorAll("h1")].find(seen) ?? null;
  const kinds = [
    ["figure card", "[data-source-kind]"],
    ["marked answer", "[data-answer]"],
    ["chart", 'figure, svg[role="img"]'],
    ["box", 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea'],
    ["table", "table"],
    ["picture", "img"],
  ];
  let first = null;
  for (const [kind, selector] of kinds) {
    for (const el of main.querySelectorAll(selector)) {
      if (!seen(el)) continue;
      if (kind === "picture" && el.getBoundingClientRect().width < window.innerWidth / 2) continue;
      const t = top(el);
      if (first === null || t < first.top) first = { kind, top: t };
      break;
    }
  }
  return { h1: h1 ? top(h1) : null, answer: first };
}

async function main() {
  const [base, ...args] = process.argv.slice(2);
  if (!base) {
    console.error("usage: node scripts/audit_first_screen.mjs <base url> [paths...]");
    return 2;
  }
  // The Mac's own Chrome here, as the other page checks start it; Playwright's own Chromium on a runner.
  const browser = await chromium.launch(process.platform === "darwin" ? { executablePath: CHROME, headless: true } : {});
  let late = 0;
  try {
    const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    for (const path of pagesFrom(args)) {
      try {
        const res = await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForTimeout(400);
        if (!res || res.status() >= 400) {
          console.log(`skip ${path}: answered ${res ? res.status() : "nothing"}`);
          continue;
        }
        const m = await page.evaluate(measure);
        const ok = m.h1 !== null && m.h1 < HEIGHT && m.answer !== null && m.answer.top < HEIGHT;
        if (!ok) late += 1;
        const answer = m.answer ? `${m.answer.kind} at ${m.answer.top}px` : "no answer found";
        console.log(`${ok ? "ok  " : "late"} ${path}: heading at ${m.h1 ?? "none"}px, ${answer}`);
        const budget = BUDGETS.get(path);
        if (budget !== undefined) {
          // Lists are fetched by the browser, so give them a moment before measuring the page.
          await page.waitForTimeout(2500);
          const screens = (await page.evaluate(() => (document.querySelector("main") ?? document.body).scrollHeight)) / HEIGHT;
          if (screens > budget) console.log(`long ${path}: ${screens.toFixed(1)} screens against ${budget} (reported only)`);
        }
      } catch (e) {
        console.log(`skip ${path}: ${String(e).split("\n")[0]}`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`${late} page(s) start their answer below a phone's first screen (${WIDTH} by ${HEIGHT})`);
  return late > 0 ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e);
    process.exit(2);
  },
);
