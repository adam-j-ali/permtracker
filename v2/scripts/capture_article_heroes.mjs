#!/usr/bin/env node
/**
 * Capture live pages as article pictures: the page itself at 4:3, with the
 * site's top bar (the one fixed element; a page's own <header> stays, since
 * many pages keep their H1 in one), breadcrumb bar, a data page's section
 * list and floating buttons hidden, so the picture shows what the article is
 * about rather than the frame around it.
 *
 *   node scripts/capture_article_heroes.mjs <base-url> <out-dir> [slug ...]
 *
 * Reads the `capture` entries of scripts/article-heroes.json and of
 * scripts/article-figures.json (the pictures inside an article's text), or of the file CAPTURE_SPEC names. One headless
 * Chrome, pages one after another.
 * scripts/make_article_heroes.py turns the PNGs into the 1600x1200 WebPs.
 *
 * PHONE=1 takes the pictures inside an article's text again as a phone shows them: the same part of the same page, 390
 * wide, so its words can be read there (a computer-wide picture on a phone prints them about 6px tall). A figure's
 * `phone` entry in article-figures.json changes any part of its `capture` for the phone, and `"phone": false` leaves
 * the wide picture on both. `make_article_heroes.py --phone` turns these into the `-phone.webp` files.
 */
import { TOUR_NOW } from "./lib_tour_day.mjs";
import { chromium } from "playwright-core";
import fs from "node:fs";
import { execSync } from "node:child_process";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [base, out, ...only] = process.argv.slice(2);
if (!base || !out) {
  console.error("usage: node scripts/capture_article_heroes.mjs <base-url> <out-dir> [slug ...]");
  process.exit(2);
}
// CAPTURE_SPEC names another file of the same shape (scripts/page-pictures.json: pictures a page shows of the
// site's own tools), read in place of the two article files.
const spec = process.env.CAPTURE_SPEC
  ? JSON.parse(fs.readFileSync(process.env.CAPTURE_SPEC, "utf8"))
  : {
      ...JSON.parse(fs.readFileSync("scripts/article-heroes.json", "utf8")),
      ...JSON.parse(fs.readFileSync("scripts/article-figures.json", "utf8")),
    };
const PHONE = Boolean(process.env.PHONE);
const figures = JSON.parse(fs.readFileSync("scripts/article-figures.json", "utf8"));
// The older pictures (scripts/shoot.mjs takes the wide ones) name their phone copy the same way, under "phone".
const shots = ["article-shots", "section-shots"]
  .flatMap((f) => JSON.parse(fs.readFileSync(`scripts/${f}.json`, "utf8")))
  .filter((s) => s.phone)
  .map((s) => [`shots/${s.name}`, { capture: { url: s.url.replace("https://permtracker.app", "") }, phone: s.phone }]);
const jobs = (PHONE ? [...Object.entries(figures), ...shots] : Object.entries(spec))
  .filter(([slug, s]) => s.capture && (only.length === 0 || only.includes(slug)))
  .filter(([, s]) => !PHONE || (s.phone !== false && !s.capture.url.startsWith("http")))
  .map(([slug, s]) => [slug, PHONE ? { ...s, capture: { ...s.capture, width: 390, height: 844, maxHeight: 700, ...s.phone } } : s]);
fs.mkdirSync(out, { recursive: true });

const HIDE = `
  nav[aria-label="Breadcrumb"], div:has(> nav.print\\:hidden) > nav.print\\:hidden,
  nextjs-portal, [data-nextjs-toast], button[aria-label="Back to top"], .fixed,
  section[aria-label="DOL notice on FLAG"] { display: none !important; }
  /* A data page's "In this section" column goes, and its page takes the width. */
  div:has(> nav.print\\:hidden) { display: block !important; }
  /* The data rail (DataRail.tsx): its column, the phone panel and the panel's handle. */
  div:has(> nav[aria-label="Data sections"]), #data-rail-panel, [aria-controls="data-rail-panel"] { display: none !important; }
  main { padding-top: 0 !important; }
  html { scroll-behavior: auto !important; }
`;

// At most six headless browsers on this machine: wait up to 3 minutes for a place. A browser's own child processes
// (--type=) and a shell whose command merely mentions the flag aren't browsers.
for (let i = 0; ; i++) {
  let busy = false;
  try {
    const list = execSync('pgrep -fl -- "--headless"', { stdio: ["ignore", "pipe", "ignore"] }).toString().split("\n");
    busy = list.filter((l) => /^\d+ \S.*(Google Chrome|chrome-headless-shell)\s--/.test(l) && !l.includes("--type=")).length >= 6;
  } catch {
    busy = false;
  }
  if (!busy) break;
  if (i >= 180) {
    console.error("six headless browsers are still running after 3 minutes; not starting");
    process.exit(3);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
let failed = 0;
try {
  const ctx = await browser.newContext({
    viewport: PHONE ? { width: 390, height: 844 } : { width: 1200, height: 900 },
    deviceScaleFactor: 2,
    ...(PHONE ? { isMobile: true, hasTouch: true } : {}),
    reducedMotion: "reduce",
    // CAPTURE_DARK=1 takes the dark theme (a page that shows the site in both themes needs both).
    colorScheme: process.env.CAPTURE_DARK ? "dark" : "light",
  });
  const page = await ctx.newPage();
  for (const [slug, s] of jobs) {
    const { url, scroll, wait, clip, width, height, maxHeight, open, fill, click, steps, css, clock, ready, settle } = s.capture;
    try {
      await page.setViewportSize({ width: width ?? 1200, height: height ?? 900 });
      // A Storybook capture of the app runs on the day its sample firm was
      // recorded, so "due in 12 days" says what it said then.
      if (clock) await page.clock.setFixedTime(clock === "tour" ? TOUR_NOW : new Date(clock));
      const res = await page.goto(url.startsWith("http") ? url : base + url, { waitUntil: "load", timeout: 180000 });
      if (ready) await page.waitForSelector(ready, { timeout: 240000 });
      if (!res || res.status() !== 200) throw new Error(`status ${res?.status()}`);
      await page.addStyleTag({ content: HIDE + (css ?? "") });
      await page.waitForTimeout(wait ?? 1500);
      // "open": buttons to press before typing (a panel that holds the boxes
      // to type into, closed until asked for).
      for (const sel of open ? [open].flat() : []) {
        await page.locator(sel).first().click();
        await page.waitForTimeout(600);
      }
      // "steps": in order, for a tool that answers in stages (pick a state, then
      // its area, press the button, then type into what the answer opens). Each
      // names its control the way a reader does: { select: "Label", option: "Text
      // in the option" }, { fill: "Label", text }, { click: "Button name" } or
      // { waitFor: "Exact text on the page" }.
      for (const st of steps ?? []) {
        if (st.select) {
          const box = page.getByLabel(st.select, { exact: true });
          const option = box.locator("option", { hasText: st.option }).first();
          await option.waitFor({ state: "attached", timeout: 60000 });
          await box.selectOption((await option.getAttribute("value")) ?? st.option);
        } else if (st.fill) {
          await page.getByLabel(st.fill, { exact: true }).fill(st.text);
        } else if (st.click) {
          await page.getByRole("button", { name: st.click, exact: true }).click();
        } else if (st.waitFor) {
          await page.getByText(st.waitFor, { exact: true }).last().waitFor({ timeout: 90000 });
        } else {
          throw new Error(`a step must select, fill, click or waitFor: ${JSON.stringify(st)}`);
        }
        await page.waitForTimeout(600);
      }
      if (steps?.length) await page.waitForTimeout(1500);
      // Type into boxes on the page (a list's own search, a calculator's
      // dates), then let it answer.
      for (const f of fill ? [fill].flat() : []) {
        const box = page.locator(f.sel).first();
        await box.fill(f.text);
        // "press": a key to send to the box (Enter submits a search form);
        // without one the box just loses focus, which is how a date box commits.
        if (f.press) await box.press(f.press);
        else await box.blur();
        await page.waitForTimeout(f.wait ?? 600);
      }
      // "click": buttons to press after typing (a search that has no form to submit).
      for (const sel of click ? [click].flat() : []) {
        await page.locator(sel).first().click();
        await page.waitForTimeout(600);
      }
      if (fill || click) await page.waitForTimeout(3000);
      if (scroll) {
        await page.evaluate((sel) => {
          // "text:Case number" scrolls to the element whose own text is exactly that.
          const el = sel.startsWith("text:")
            ? [...document.querySelectorAll("main p, main h2, main h3")].find((e) => e.textContent?.trim() === sel.slice(5))?.parentElement
            : document.querySelector(sel);
          if (!el) throw new Error(`no element ${sel}`);
          window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 24);
        }, scroll);
        await page.waitForTimeout(600);
      }
      fs.mkdirSync(`${out}/${slug}`.replace(/\/[^/]+$/, ""), { recursive: true });
      if (clip) {
        // "h:Heading" clips to the section that heading opens (its nearest
        // <section>, else its parent); "hp:Heading" to the heading's parent;
        // "fold:Title" opens a folded section and clips to it;
        // "from:Heading" from the heading down; "cap:Caption" to a table by its
        // caption and the table after it; "sel:css" to that element. A tall
        // section is cut at maxHeight so a figure stays one screen of reading.
        const box = await page.evaluate((c) => {
          let el;
          if (c.startsWith("cap:")) {
            // A table found by its caption, down through the table after it:
            // for an agency page that marks its sections with captions only.
            const t = [...document.querySelectorAll("table")].find((e) => e.caption?.textContent?.trim().startsWith(c.slice(4)));
            if (!t) throw new Error(`no element ${c}`);
            let next = t.nextElementSibling;
            while (next && next.tagName !== "TABLE") next = next.nextElementSibling;
            t.scrollIntoView({ block: "start" });
            const a = t.getBoundingClientRect();
            const b = (next ?? t).getBoundingClientRect();
            // Clipped from the screen, not the full page: an agency page can
            // reflow when the screenshot stretches it to its full height.
            return { x: a.left, y: a.top, width: a.width, height: b.bottom - a.top, onScreen: true };
          }
          if (c.startsWith("from:") || c.startsWith("fromm:")) {
            // From a heading down, as wide as its container ("fromm:" as wide as
            // the page's <main>): for a section that isn't wrapped in an
            // element of its own.
            const want = c.slice(c.indexOf(":") + 1);
            const h = [...document.querySelectorAll("main h1, main h2, main h3")].find((e) => e.textContent?.trim().startsWith(want));
            if (!h) throw new Error(`no element ${c}`);
            h.scrollIntoView({ block: "start" });
            const r = h.getBoundingClientRect();
            const p = (c.startsWith("fromm:") ? h.closest("main") ?? h.parentElement : h.parentElement).getBoundingClientRect();
            return { x: p.left + window.scrollX, y: r.top + window.scrollY - 28, width: p.width, height: 4000 };
          }
          if (c.startsWith("fold:")) {
            // A folded section (a <details> whose summary carries the title),
            // opened, so the picture shows what the fold holds.
            const want = c.slice(5);
            const h =
              [...document.querySelectorAll("main summary h2, main summary h3")].find((e) => e.textContent?.trim().startsWith(want)) ??
              [...document.querySelectorAll("main summary")].find((e) => e.textContent?.trim().startsWith(want));
            el = h?.closest("details") ?? null;
            if (el) el.open = true;
          } else if (c.startsWith("h:") || c.startsWith("hp:")) {
            // "hp:" takes the heading's own block (its parent) where a section
            // holds two side by side.
            const want = c.slice(c.indexOf(":") + 1);
            const h = [...document.querySelectorAll("main h1, main h2, main h3")].find((e) => e.textContent?.trim().startsWith(want));
            el = h ? (c.startsWith("hp:") ? h.parentElement : h.closest("section") ?? h.parentElement) : null;
          } else {
            el = document.querySelector(c.slice(4));
          }
          if (!el) throw new Error(`no element ${c}`);
          // On a phone a part of a page can sit shut in a fold, or be one: the picture shows what it holds.
          for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
          el.querySelector(":scope > details")?.setAttribute("open", "");
          el.scrollIntoView({ block: "start" });
          const r = el.getBoundingClientRect();
          return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
        }, clip);
        // A section that mounts its contents when scrolled into view needs a moment.
        await page.waitForTimeout(settle ?? 800);
        // A phone's open part keeps its title bar at the top of the screen: in a cut picture that bar would cover a line.
        if (PHONE) {
          await page.evaluate(() => {
            for (const e of document.querySelectorAll("main summary")) e.style.setProperty("position", "static", "important");
          });
        }
        const pad = PHONE ? 8 : 16;
        await page.screenshot({
          path: `${out}/${slug}.png`,
          fullPage: !box.onScreen,
          clip: {
            x: Math.max(0, box.x - pad),
            y: Math.max(0, box.y - pad),
            width: Math.min(box.width + 2 * pad, (width ?? 1200) - Math.max(0, box.x - pad)),
            height: Math.min(box.height + 2 * pad, maxHeight ?? 1000),
          },
        });
      } else {
        await page.screenshot({ path: `${out}/${slug}.png` });
      }
      console.log(`ok ${slug} ${url}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${slug} ${url} ${String(e).slice(0, 120)}`);
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
