#!/usr/bin/env node
/**
 * Measure pages at phone widths: does anything run past the screen's edge, and which
 * element; text under 14px; standalone tap targets under 43px; text a highlight
 * covers (lib_covered_text.mjs); and a program name split across two lines ("CW-"
 * then "1", lib_phone_checks.mjs), at the phone widths and, resized in place, at
 * tablet and desktop widths too (covered text and split names).
 *
 * One headless Chrome, pages loaded one after another, closed in `finally`
 * (never run two headless browsers at once on this Mac). For when the site's
 * own frame headers (X-Frame-Options: DENY, even on `pnpm dev`) rule out the
 * same-origin iframe sweep.
 *
 *   node scripts/phone_sweep.mjs http://localhost:3010 /visa-issuances /perm-cities/appleton-wi
 *   SHOTS=/tmp/shots node scripts/phone_sweep.mjs https://permtracker.app /    # screenshots too
 *
 * PT_BROWSER=webkit (Safari's engine) or PT_BROWSER=firefox sweeps in that browser, by hand: Playwright's own copies,
 * which CI doesn't carry. There the page's width is read at the wide sizes too, and a script error on the page is
 * printed and fails the run. It's the engine, not the phone: an iPhone's toolbars, notch and keyboard need the phone.
 *
 *   PT_BROWSER=webkit SHOTS=/tmp/shots node scripts/phone_sweep.mjs http://localhost:3010 / /perm-queue
 *
 * PT_BROWSER_PATH names the browser's program, for an installed copy older than the one this Playwright asks for.
 *
 * At the first width in Chrome it then scrolls the page to its end and counts the other pages the site's links
 * pre-loaded (Next's background requests), which only a production build makes: a dev server reads 0. More than
 * PRELOAD_LIMIT is a named "warn:" finding, and fails the run with PT_PRELOAD_BLOCKS=1. A link nobody is likely to
 * press next is an IntentLink (src/components/ui/intent-link.tsx).
 *
 * Read the first run as mostly a test of this script (it was, Oct 5 2026):
 * - The phone menu drawer sits off-screen on purpose; anything inside a fixed
 *   nav is skipped.
 * - body has overflow-x: clip (globals.css, since Oct 17 2026), which keeps a wide part from moving the
 *   page and kept it out of the page's scroll width too: from then until Nov 23 2026 this sweep read
 *   overflow=0 whatever spilled out of a card. `overflow` is now read with body's clip lifted for the
 *   measurement, and `past` names each element in <main> past the edge that no box scrolls or clips.
 * - A link inside a truncated (overflow: hidden) row, or a table in its scroller, reaches past the edge
 *   and is held, not overflowing: anything inside a box whose overflow-x is auto, scroll, hidden or clip
 *   is skipped, and so is anything hidden from readers.
 * - When the page does overflow, `culprit` hides elements of <main> in turn, descends into each one whose
 *   removal ends (or else shrinks) the spill, and names the innermost element that does.
 * - A lookup's answer is a layout of its own, and a list of addresses can't name one without naming a person's
 *   case: a sweep of /perm-case-status also sweeps the answer to the first case /perm-decision-activity links to,
 *   as "?case=first". Where Cloudflare's check stands in front of the answer, it measures the embedded lookup.
 * - An inline link inside a sentence is exempt from the tap size (WCAG 2.5.8), a checkbox counts by
 *   its label, and a button out of the tab order inside a full-size field is a shortcut, not a target.
 * - A split name is reported, and fails the run only with PT_SPLIT_BLOCKS=1. It's fixed where it's printed:
 *   KeepWhole (src/components/ui/keep-whole.tsx) around typed copy (scripts/keep_whole_codemod.mjs writes
 *   it), keepWhole() in a shared part that prints a label or a title from data; the articles' MDX does it
 *   on its own.
 * - Each rule has a probe: serve scripts/fixtures/phone_sweep_probe.html as /index.html and sweep it.
 *   At 390 and at 320 it prints overflow above 0px, past=1 (the chip with a 60-character label, its li
 *   named), taps=5 (the four links alone on a line and the name over a count, never the link in a
 *   sentence, the link through a <b>, the source line or the link that is a cell's whole content, and
 *   never the 44px chip or the name stretched over its card), and split=1 at 320 and split=4 at 390, whose line counts the three wide widths
 *   too (the CW-1 in the narrow box, never the one in a no-wrap span); the sweep exits 1. With
 *   At 390 it also prints preload=9 and a warn line, and PT_PRELOAD_BLOCKS=1 makes that fail the run. With
 *   PT_SPLIT_BLOCKS=1 the counts are the same, and the split alone fails it: strip the probe to its two
 *   split lines to see the exit go from 0 to 1. A change to a rule that prints any
 *   other count changed the rule.
 */
import { chromium, firefox, webkit } from "playwright-core";

import { coveredText } from "./lib_covered_text.mjs";
import { PROGRAM_NAME_SOURCE, pastTheEdge, sentenceInPieces, splitNames } from "./lib_phone_checks.mjs";
import { sendAuditKeyOnCheckedRoutes } from "./lib_audit_routes.mjs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// A program name split across two lines is reported; it fails the run only with PT_SPLIT_BLOCKS=1. The keep-whole
// pass (Nov 23 2026) kept the names the pages type, and the source gate (program-names-kept-whole.test.ts) holds
// them, but names in text drawn from data lists still split on pages each build happened to check (/calculators,
// /glossary, /for-attorneys on Nov 23), one page per build. Blocking returns once a sweep of every page comes back
// clean.
const SPLIT_BLOCKS = process.env.PT_SPLIT_BLOCKS === "1";
// --workers N sweeps N pages at once per width, each in its own tab (default 1). Only for a local copy of the site (the
// deploy build: 289 s one page at a time, Nov 24 2026); never against production, which takes them one by one.
const argv = process.argv.slice(2);
const workersAt = argv.indexOf("--workers");
const WORKERS = workersAt >= 0 ? Math.max(1, Number(argv.splice(workersAt, 2)[1]) || 1) : 1;
const [base, ...paths] = argv;
if (!base || !paths.length) {
  console.error("usage: node scripts/phone_sweep.mjs <base-url> <path> [path ...]");
  process.exit(2);
}
const WIDTHS = [390, 320];
// Other pages one page may pre-load between loading and the end of a full scroll.
const PRELOAD_LIMIT = 8;
const PRELOAD_BLOCKS = process.env.PT_PRELOAD_BLOCKS === "1";
// Covered text depends on where lines break, so it's checked wider too: the 390 page is resized in place.
const WIDE = [768, 1024, 1440];
// The build's Linux draws the same font about 4% wider than a Mac: a button that just fitted 320 here ran 11px past it
// there, and the release was refused (Dec 27 2026). So on a Mac the narrowest width is measured once more like that.
const BUILD_TEXT = process.platform === "darwin" ? "body, body * { letter-spacing: 0.02em !important }" : null;
// Safari's or Firefox's engine when asked for; otherwise null, and Chrome as below.
const ENGINE = { webkit, firefox }[process.env.PT_BROWSER] ?? null;
// Not the page's own errors: WebKit's words for one of our own requests cancelled as the page is left (a request to the
// same site can't fail an access check), and Cloudflare's check reaching for the frame around it.
const HOST = new URL(base).host;
const hostsIn = (text) => (text.match(/https?:\/\/[^\s'"]+/g) ?? []).filter((u) => URL.canParse(u)).map((u) => new URL(u).host);
const notOurs = (text) =>
  (text.includes("due to access control checks") && text.includes(HOST)) || hostsIn(text).some((host) => host === "challenges.cloudflare.com");

function measure() {
  const doc = document.documentElement;
  const label = (el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} "${(el.textContent || "").trim().slice(0, 30)}"`;
  // body's overflow-x: clip keeps a spill out of the page's scroll width, so it's lifted while the width is
  // read, then put back. A clip makes no box of its own, so lifting it moves nothing on the page.
  const clip = document.body.style.overflowX;
  document.body.style.overflowX = "visible";
  let overflow = 0;
  const culprit = [];
  try {
    overflow = doc.scrollWidth - doc.clientWidth;
    if (overflow > 0) {
      const spill = () => doc.scrollWidth - doc.clientWidth;
      const spillWithout = (el) => {
        const prev = el.style.display;
        el.style.display = "none";
        const left = spill();
        el.style.display = prev;
        return left;
      };
      // The elements holding the spill: those whose removal ends it, or else each one whose removal shrinks it (two
      // wide things at once). Something merely pushed past the edge by a wide neighbour shrinks it without ending it.
      const holders = (els) => {
        const before = spill();
        const tried = els.map((el) => [el, spillWithout(el)]);
        const ending = tried.filter(([, left]) => left <= 0);
        return (ending.length ? ending : tried.filter(([, left]) => left < before)).map(([el]) => el);
      };
      // Go on into a holder's children until none of them holds the spill.
      const innermost = (el) => {
        const inner = holders([...el.children]);
        return inner.length ? inner.flatMap(innermost) : [el];
      };
      const main = document.querySelector("main");
      if (main) culprit.push(...holders([...main.children]).flatMap(innermost).map(label));
    }
  } finally {
    document.body.style.overflowX = clip;
  }
  const small = [];
  for (const el of document.querySelectorAll("main p, main li, main td, main th, main dd, main dt, main span, main a, main button, main label, main summary")) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    // A drawing's own text (a drawn window's address) is hidden from readers and drawn to scale.
    if (el.closest('svg, [aria-hidden="true"], [inert]') || el.getBoundingClientRect().width === 0) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 14) small.push(`${el.tagName.toLowerCase()} ${fs}px "${el.textContent.trim().slice(0, 30)}"`);
  }
  const taps = [];
  for (const el of document.querySelectorAll("main a, main button, main summary, main select, main input")) {
    // A field's target is the label around it, which a tap anywhere focuses (a search box drawn
    // as a 44px labelled box holds a 42px input); a checkbox's is its label, wrapped or by id. A
    // button out of the tab order inside a field whose own control is full size is a shortcut
    // (WCAG 2.5.8's equivalent-control exception).
    const label = el.matches("input[type=checkbox], input[type=radio]")
      ? el.closest("label") ?? (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null)
      : el.matches("input, select, textarea")
        ? el.closest("label")
        : null;
    // Nothing a person can reach (a form's hidden honeypot, an inert copy) is a tap target.
    if (el.closest('[aria-hidden="true"], [inert]')) continue;
    const b = (label ?? el).getBoundingClientRect();
    // WCAG 2.5.8's inline exception: a link set in a sentence. The sentence is judged in the link's own
    // block (its nearest ancestor that isn't inline): a paragraph, a list item or a cell holds running
    // text by its nature, and any other block counts when words that aren't a control sit on the link's
    // own line (a FinePrint note's source line). Words in a block of their own under the link (a bar, a
    // count on the next line) don't make it a sentence. Any link under a cell used to pass, so a firm's
    // name alone on its own line of a phone row read as "in a sentence" and its 20px target shipped
    // (Nov 12 2026: the deploy's axe check caught it, this sweep had said taps=0).
    const blockOf = (e) => {
      let b = e.parentElement;
      while (b && getComputedStyle(b).display.startsWith("inline")) b = b.parentElement;
      return b;
    };
    const wordsOnItsLine = (b, e) => {
      let n = 0;
      const walk = (node) => {
        for (const c of node.childNodes) {
          if (c === e) continue;
          if (c.nodeType === 3) n += c.textContent.replace(/\s+/g, " ").trim().length;
          else if (c.nodeType === 1 && !c.matches("a, button, summary, select, input, label, svg") && getComputedStyle(c).display.startsWith("inline")) walk(c);
        }
      };
      walk(b);
      return n > 1;
    };
    const sentence = (e) => {
      const b = blockOf(e);
      return Boolean(b) && (b.matches("p, li, dd, td") || wordsOnItsLine(b, e));
    };
    const inline = getComputedStyle(el).display === "inline" && sentence(el);
    const shortcut = el.tabIndex === -1 && [...(el.parentElement?.querySelectorAll("input") ?? [])].some((i) => i.getBoundingClientRect().height >= 43);
    // A card's name stretched over the whole card (an absolute ::after) takes a tap anywhere on it.
    const over = getComputedStyle(el, "::after");
    const height = over.content !== "none" && over.position === "absolute" ? Math.max(b.height, parseFloat(over.height) || 0) : b.height;
    if (b.width > 0 && b.height > 0 && height < 43 && !inline && !shortcut) taps.push(`${el.tagName.toLowerCase()} ${Math.round(b.height)}px "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}"`);
  }
  return { overflow, culprit, small: [...new Set(small)].slice(0, 5), smallN: small.length, taps: [...new Set(taps)].slice(0, 5), tapsN: taps.length };
}

const LOOKUP = "/perm-case-status";
const ANSWER = `${LOOKUP}?case=first`;
const swept = paths.includes(LOOKUP) ? [...paths, ANSWER] : paths;
let firstCase = null;

/** The address of the answer to the first case the decision activity page links to; asked for once. */
function firstCaseAddress(page) {
  firstCase ??= page
    .goto(`${base}/perm-decision-activity`, { waitUntil: "load", timeout: LOAD_MS })
    .then(() => page.locator(`a[href^="${LOOKUP}?case="]`).first().getAttribute("href", { timeout: LOAD_MS }))
    .catch(() => null);
  return firstCase;
}

/** Scrolls the page to its end at a reader's pace, so each link gets its chance to pre-load, then back to the top. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const pause = () => new Promise((done) => setTimeout(done, 100));
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await pause();
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await pause();
  });
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
}

let bad = 0;
// How long one page may take to load. PT_LOAD_TIMEOUT_MS shortens it for a probe of this script.
const LOAD_MS = Number(process.env.PT_LOAD_TIMEOUT_MS) || 90000;

/** The requests a page hadn't finished, as host and path (no query string: one can carry a token). Five at most. */
function stillOpen(open) {
  const seen = new Set();
  for (const url of open.values()) {
    try {
      const u = new URL(url);
      seen.add(u.origin === new URL(base).origin ? u.pathname : u.host + u.pathname);
    } catch {
      seen.add(String(url).slice(0, 60));
    }
  }
  return [...seen].slice(0, 5).map((x) => x.slice(0, 90)).join(", ");
}
// The Mac's own Chrome here; installed Chrome by its channel anywhere else (GitHub's runners carry it),
// or Playwright's own Chromium where no Chrome is built (the deploy's ARM runner: PT_BROWSER=chromium).
const browser = ENGINE
  ? await ENGINE.launch({ headless: true, executablePath: process.env.PT_BROWSER_PATH || undefined })
  : await chromium.launch(
      process.platform === "darwin"
        ? { executablePath: CHROME, headless: true }
        : process.env.PT_BROWSER === "chromium"
          ? { headless: true }
          : { channel: "chrome", headless: true },
    );
async function sweepOne(page, open, errors, preloaded, width, entry) {
  let p = entry;
  let address = entry;
  if (entry === ANSWER) {
    address = await firstCaseAddress(page);
    if (!address) {
      console.log(`${width} ${p} load failed: /perm-decision-activity linked to no case`);
      bad++;
      return;
    }
  }
  // Load, then up to 8 s for the network to go quiet. Waiting for quiet alone cost 2 minutes a width on a
  // page that keeps a request open, and the deploy's sweep ran out of its 10 minutes (Nov 1 2026).
  const t0 = Date.now();
  // A second try before a page counts as down: one stalled load on a busy runner stopped a whole release (Dec 30 2026).
  const load = async (tries = 2) => {
    open.clear();
    errors.length = 0;
    preloaded.clear();
    const failed = await page.goto(base + address, { waitUntil: "load", timeout: LOAD_MS }).then(() => null, String);
    if (!failed) return true;
    console.log(`${width} ${p} load failed${tries > 1 ? ", trying again" : ""}: ${failed.split("\n")[0].slice(0, 80)}`);
    console.log(`${width} ${p} was still waiting on: ${stillOpen(open) || "nothing it had asked for"}`);
    if (tries === 1) return false;
    // The stalled load is still running in the tab: a second one to the same address is cancelled unless it's cleared.
    await page.goto("about:blank").catch(() => {});
    return load(tries - 1);
  };
  let ok = await load();
  if (ok && entry === ANSWER && (await page.getByRole("heading", { name: "Performing security verification" }).isVisible())) {
    p = `/embed/case-status?case=first`;
    address = address.replace(LOOKUP, "/embed/case-status");
    ok = await load();
  }
  if (!ok) {
    bad++;
    return;
  }
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const r = await page.evaluate(measure);
  const past = await page.evaluate(pastTheEdge, width);
  const covered = (await page.evaluate(coveredText)).map((c) => `${width}: ${c}`);
  const split = (await page.evaluate(splitNames, PROGRAM_NAME_SOURCE)).map((s) => `${width}: ${s}`);
  const pieces = await page.evaluate(sentenceInPieces, PROGRAM_NAME_SOURCE);
  // Other pages the links asked for, up to the end of a scroll; before the wide sizes, which draw more on screen.
  let preloads = null;
  if (width === WIDTHS[0] && !ENGINE) {
    await scrollThrough(page);
    preloaded.delete(new URL(page.url()).pathname);
    preloads = preloaded.size;
    if (preloads > PRELOAD_LIMIT) {
      console.log(`warn: ${p}: pre-loads ${preloads} other pages (limit ${PRELOAD_LIMIT}): ${[...preloaded].slice(0, 4).join(", ")}`);
      if (PRELOAD_BLOCKS) bad++;
    }
  }
  const spills = []; // at the wide sizes in Safari's and Firefox's engines, and with the build's text widths
  if (width === WIDTHS[0]) {
    for (const wide of WIDE) {
      await page.setViewportSize({ width: wide, height: 900 });
      covered.push(...(await page.evaluate(coveredText)).map((c) => `${wide}: ${c}`));
      split.push(...(await page.evaluate(splitNames, PROGRAM_NAME_SOURCE)).map((s) => `${wide}: ${s}`));
      if (ENGINE) {
        const over = (await page.evaluate(measure)).overflow;
        if (over > 0) spills.push(`${wide}: the page runs ${over}px past the edge`);
        spills.push(...(await page.evaluate(pastTheEdge, wide)).map((s) => `${wide}: ${s}`));
      }
    }
    await page.setViewportSize({ width, height: 844 });
  }
  if (BUILD_TEXT && width === WIDTHS.at(-1) && r.overflow === 0) {
    const wider = await page.addStyleTag({ content: BUILD_TEXT });
    const over = (await page.evaluate(measure)).overflow;
    if (over > 0) spills.push(`${width}, text as wide as the build draws it: the page runs ${over}px past the edge`);
    if (over > 0) spills.push(...(await page.evaluate(pastTheEdge, width)).map((s) => `${width}: ${s}`));
    await wider.evaluate((el) => el.remove());
  }
  // Words that differ between the server's page and the browser's first draw: React throws the page away and draws it
  // again. Extensions cause it on people's own browsers, so the error tracker leaves it out; here nothing else can.
  const twice = errors.filter((x) => /error #4(18|23|25)\b|Hydration failed/.test(x)).length;
  if (twice || r.overflow > 0 || past.length || r.smallN || r.tapsN || covered.length || pieces.length || (SPLIT_BLOCKS && split.length) || spills.length || (ENGINE && errors.length)) bad++;
  console.log(
    `${width} ${p}  overflow=${r.overflow}px  past=${past.length}  small=${r.smallN}  taps=${r.tapsN}  covered=${covered.length}  split=${split.length}  pieces=${pieces.length}${preloads === null ? "" : `  preload=${preloads}`}${ENGINE ? `  wide=${spills.length}  errors=${errors.length}` : ""}  (${secs} s)`,
  );
  for (const c of r.culprit.slice(-3)) console.log(`    wide: ${c}`);
  for (const e of past.slice(0, 4)) console.log(`    past: ${e}`);
  for (const s of r.small) console.log(`    small: ${s}`);
  for (const t of r.taps) console.log(`    tap: ${t}`);
  for (const c of covered.slice(0, 6)) console.log(`    covered: ${c}`);
  for (const s of split.slice(0, 6)) console.log(`    split: ${s}`);
  for (const s of pieces.slice(0, 6)) console.log(`    in pieces: ${s}`);
  for (const s of spills.slice(0, 6)) console.log(`    past the edge at ${s}`);
  if (twice) console.log("    drawn twice: the browser's first words differ from the server's (React #418)");
  if (ENGINE) for (const x of errors.slice(0, 4)) console.log(`    script error: ${x}`);
  if (process.env.SHOTS && width === 390) await page.screenshot({ path: `${process.env.SHOTS}/${p.replace(/\W+/g, "_") || "home"}-${width}.png` });
}

try {
  for (const width of WIDTHS) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(WORKERS, swept.length) }, async () => {
      // The browser's own clock is India's, where many readers are and the day is often another one than the server's: a page
      // that draws from the reader's clock before React has the server's words is drawn twice, and named below.
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: "Asia/Kolkata", deviceScaleFactor: 2, hasTouch: true, ...(ENGINE === firefox ? {} : { isMobile: true }) }); // Firefox has no isMobile
      // The data routes behind Cloudflare's browser check get the audit key, so a page's tables load as a person sees them.
      await sendAuditKeyOnCheckedRoutes(ctx, base);
      const page = await ctx.newPage();
      // What the page is still waiting on when a load runs out of time. A load that hangs on someone else's script
      // reads the same as one that hangs on our own page until the open requests are named (Nov 11 2026: about
      // seven 90 s timeouts in one deploy's sweep, with nothing in the site's own log).
      const open = new Map();
      const errors = [];
      const preloaded = new Set();
      page.on("request", (r) => {
        const u = new URL(r.url());
        if (u.host === HOST && u.searchParams.has("_rsc")) preloaded.add(u.pathname);
      });
      page.on("pageerror", (x) => {
        const text = String(x.message ?? x).split("\n")[0];
        if (!notOurs(text)) errors.push(text.slice(0, 160));
      });
      page.on("request", (r) => open.set(r, r.url()));
      for (const ended of ["requestfinished", "requestfailed"]) page.on(ended, (r) => open.delete(r));
      try {
        while (next < swept.length) await sweepOne(page, open, errors, preloaded, width, swept[next++]);
      } finally {
        await ctx.close();
      }
    }));
  }
} finally {
  await browser.close();
}
process.exit(bad ? 1 : 0);
