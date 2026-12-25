/**
 * Four things a person notices that no other check reads, on rendered pages at a computer's and a phone's width.
 *
 *   node scripts/audit_controls.mjs <base-url> <path>... [--workers N]
 *
 * - zero: a big figure that reads 0, or a table with headings and no rows, where the page expects data.
 * - dead: a link that leads nowhere (no address, "#", or "#id" naming nothing on the page).
 * - long: a table or list past 30 rows with no pager, "show more" or rows-per-page choice near it.
 * - short: a page far shorter at 1280 than at 390, which usually means the phone reading is far too long (or the
 *   wide one is missing something). The line is SHORT_RATIO.
 *
 * WARNS ONLY: it always exits 0 when every page loaded, and prints one "warn:" line per finding. A page that didn't
 * load exits 1, since a check that didn't run never reads as a pass. A warning is something to read, never a verdict.
 */
import { chromium } from "playwright-core";
import { sendAuditKeyOnCheckedRoutes } from "./lib_audit_routes.mjs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const VIEWS = [
  [1280, 900],
  [390, 844],
];
const SHORT_RATIO = 4;
const LONG_ROWS = 30;

const args = process.argv.slice(2);
const workersAt = args.indexOf("--workers");
const WORKERS = workersAt >= 0 ? Math.max(1, Number(args.splice(workersAt, 2)[1]) || 1) : 1;
const [base, ...paths] = args;
if (!base || paths.length === 0) throw new Error("usage: audit_controls.mjs <base-url> <path>... [--workers N]");

const browser = await chromium.launch(
  process.platform === "darwin"
    ? { executablePath: CHROME, headless: true }
    : process.env.PT_BROWSER === "chromium"
      ? { headless: true }
      : { channel: "chrome", headless: true },
);

/** Runs in the page. */
function read(longRows) {
  // A table kept for screen readers (a chart's figures) is drawn 1px wide: nobody scrolls it.
  const seen = (el) => (el.checkVisibility?.({ checkVisibilityCSS: true }) ?? true) && !el.closest(".sr-only");
  const words = (el) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const main = document.querySelector("main") ?? document.body;
  const found = [];

  for (const el of main.querySelectorAll("p, span, dd, div, strong, b, td")) {
    if (el.childElementCount || !/^0%?$/.test(words(el)) || !seen(el)) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 28) continue;
    found.push(["zero", `a figure reads ${words(el)}: "${words(el.parentElement).slice(0, 80)}"`]);
  }
  for (const t of main.querySelectorAll("table")) {
    if (seen(t) && t.querySelector("thead th") && !t.querySelector("tbody tr")) {
      found.push(["zero", `a table with no rows: "${words(t.querySelector("thead")).slice(0, 80)}"`]);
    }
  }

  for (const a of document.querySelectorAll("a")) {
    if (!seen(a)) continue;
    const href = a.getAttribute("href");
    const id = href?.startsWith("#") ? decodeURIComponent(href.slice(1)) : null;
    if (href === null || href === "" || href === "#" || (/^(javascript|data|vbscript):/.test(href.trim().toLowerCase()) && !a.hasAttribute("download")) || (id && !document.getElementById(id))) {
      found.push(["dead", `a link leads nowhere (href ${JSON.stringify(href)}): "${words(a).slice(0, 60)}"`]);
    }
  }

  const PAGER = /^(next|previous|show (more|all)|load more|more)\b|rows per page|on one page$|page \d+ of/i;
  for (const list of main.querySelectorAll("tbody, ul, ol")) {
    if (!seen(list) || list.closest("nav, footer, header, [role=menu], [role=listbox]")) continue;
    const rows = [...list.children].filter((c) => (c.tagName === "TR" || c.tagName === "LI") && seen(c));
    if (rows.length <= longRows) continue;
    const near = list.closest("section, article") ?? main;
    const paged =
      near.querySelector('[aria-label*="agination" i], [data-pager]') ||
      [...near.querySelectorAll("button, a, label, p, span")].some((el) => PAGER.test(words(el)) && seen(el));
    if (!paged) found.push(["long", `${rows.length} rows with no pager, from "${words(rows[0]).slice(0, 60)}"`]);
  }
  return { found, height: document.documentElement.scrollHeight };
}

const results = new Map();
let unloaded = 0;

async function checkPage(path) {
  const lines = new Set();
  const heights = {};
  // One load, read wide and then narrowed: half the page loads, and the layout is CSS's to redraw.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await sendAuditKeyOnCheckedRoutes(ctx, base);
  const page = await ctx.newPage();
  try {
    const res = await page.goto(base + path, { waitUntil: "load", timeout: 90_000 });
    if (!res || res.status() >= 400) throw new Error(`answered ${res?.status()}`);
    for (const [width, height] of VIEWS) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(1000);
      const got = await page.evaluate(read, LONG_ROWS);
      heights[width] = got.height;
      for (const [kind, said] of got.found) lines.add(`warn: ${kind} ${path} ${said}`);
    }
  } catch (e) {
    unloaded += 1;
    console.log(`${path}: not loaded, ${String(e.message ?? e).split("\n")[0]}`);
  } finally {
    await ctx.close();
  }
  const [wide, phone] = [heights[1280], heights[390]];
  if (wide && phone && phone / wide > SHORT_RATIO) {
    lines.add(`warn: short ${path} is ${(phone / wide).toFixed(1)} times longer on a phone (${phone} px against ${wide} px at 1280)`);
  }
  results.set(path, { lines, ratio: wide && phone ? phone / wide : null });
}

const queue = [...paths];
await Promise.all(
  Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
    for (let path = queue.shift(); path; path = queue.shift()) await checkPage(path);
  }),
);
await browser.close();

let warnings = 0;
for (const path of paths) {
  const r = results.get(path);
  for (const line of r.lines) console.log(line);
  warnings += r.lines.size;
  if (r.ratio) console.log(`${path}: phone/wide height ${r.ratio.toFixed(1)}`);
}
console.log(`${warnings} warning(s) over ${paths.length} page(s), ${unloaded} load(s) failed`);
process.exit(unloaded ? 1 : 0);
