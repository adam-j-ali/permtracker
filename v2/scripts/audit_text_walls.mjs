#!/usr/bin/env node
/**
 * Rank pages by how much they read as one block of text on a phone (390 by 844).
 *
 *   ~/.claude/skills/site-forge/scripts/solo-headless.sh node scripts/audit_text_walls.mjs <base> [path ...]
 *   SHOTS=/tmp/walls TOP=25 REPORT=/tmp/walls.md node scripts/audit_text_walls.mjs <base>
 *
 * With no paths it reads scripts/data/page_kinds.json: one address for each kind of public page, and every tool.
 * One headless Chrome, one page at a time. It measures the page's <main> as a reader first sees it (folds left shut).
 *
 * A "visual" is a picture, video, canvas or drawing at least 56px tall (and wide), an article's drawn figure, a chart
 * (role="img", a box with a tooltip layer, or three or more bars sized in percent), a table with two or more rows still
 * drawn as rows, or a field the reader answers with. Icons, buttons and links don't count.
 *
 * For each page: its height in screens; the longest stretch with no visual, in screens; the share of its height that's
 * text; the largest group of like cards that hold only text (how many, and their height); the longest paragraph.
 *
 * THE SCORE, highest first:
 *   longest stretch (screens)
 * + the like text cards' height (screens)
 * + half of the text's height (screens)
 * + one for every 50 words the longest paragraph runs past 60
 *
 * It ranks pages for a person to look at. It passes and fails nothing.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

import { chromium } from "playwright-core";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [base, ...given] = process.argv.slice(2);
if (!base) {
  console.error("usage: node scripts/audit_text_walls.mjs <base-url> [path ...]");
  process.exit(2);
}
const paths = given.length ? given : JSON.parse(readFileSync(new URL("./data/page_kinds.json", import.meta.url), "utf8"));
const { SHOTS, REPORT } = process.env;
const TOP = Number(process.env.TOP || 25);
const H = 844;

function measure(screen) {
  const main = document.querySelector("main") || document.body;
  const top0 = main.getBoundingClientRect().top + scrollY;
  const height = main.getBoundingClientRect().height;
  const seen = (e) => e.checkVisibility({ checkVisibilityCSS: true, opacityProperty: true }) && !e.closest(".sr-only, nav");
  const box = (e) => {
    const r = e.getBoundingClientRect();
    return { a: r.top + scrollY, b: r.bottom + scrollY, w: r.width, h: r.height };
  };

  const visuals = new Set();
  const add = (e, min) => {
    if (!seen(e)) return;
    const r = box(e);
    if (r.h >= min && r.w >= min) visuals.add(e);
  };
  // [data-drawn] is an article's figure drawn in boxes and lines (src/components/content/ArticleFigure.tsx).
  main.querySelectorAll('img, picture, video, canvas, svg, [role="img"], .chart-tips, [data-drawn]').forEach((e) => add(e, 56));
  // A table a phone redraws as a stack of cards isn't one to the eye: its rows must still be drawn as rows.
  main.querySelectorAll("table").forEach((t) => {
    if (t.rows.length >= 2 && getComputedStyle(t.rows[t.rows.length - 1]).display === "table-row") add(t, 24);
  });
  main.querySelectorAll('input:not([type="hidden"]), select, textarea, [role="radiogroup"], [role="combobox"]').forEach((e) => add(e, 16));
  // Bars drawn as boxes: three or more sized in percent under one parent of theirs. An article's figure counts already,
  // and the bars of two of them would make their article one.
  const bars = new Map();
  main.querySelectorAll('[style*="width:"], [style*="height:"]').forEach((e) => {
    if (!/(^|;)\s*(width|height):\s*[\d.]+%/.test(e.getAttribute("style")) || !seen(e) || e.closest("[data-drawn]")) return;
    for (let p = e.parentElement, i = 0; p && p !== main && i < 4; p = p.parentElement, i++) {
      const n = (bars.get(p) || 0) + 1;
      bars.set(p, n);
      if (n === 3) {
        add(p, 56);
        break;
      }
    }
  });

  // The longest run of the page with none of them.
  const spans = [...visuals].map(box).sort((x, y) => x.a - y.a);
  let at = top0;
  let gap = 0;
  let gapAt = 0;
  for (const s of spans) {
    if (s.a - at > gap) {
      gap = s.a - at;
      gapAt = at - top0;
    }
    at = Math.max(at, s.b);
  }
  if (top0 + height - at > gap) {
    gap = top0 + height - at;
    gapAt = at - top0;
  }

  // Lines of text outside every visual, joined across ordinary spacing.
  const inVisual = (n) => {
    for (let e = n; e && e !== main; e = e.parentElement) if (visuals.has(e)) return true;
    return false;
  };
  const lines = [];
  const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement;
    if (!n.textContent.trim() || !e || !seen(e) || inVisual(e) || e.closest("button, summary, option")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 2 && r.height > 2) lines.push([r.top + scrollY, r.bottom + scrollY]);
  }
  lines.sort((x, y) => x[0] - y[0]);
  let text = 0;
  let run = null;
  for (const [a, b] of lines) {
    if (run && a <= run[1] + 16) run[1] = Math.max(run[1], b);
    else {
      if (run) text += run[1] - run[0];
      run = [a, b];
    }
  }
  if (run) text += run[1] - run[0];

  // Sibling cards built the same way that hold only words.
  const card = (e) => {
    const s = getComputedStyle(e);
    return (
      parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 || s.boxShadow !== "none" || s.backgroundColor !== "rgba(0, 0, 0, 0)"
    );
  };
  const shape = (e) => [e.tagName, ...[...e.children].map((c) => c.tagName).filter((t, i, all) => t !== all[i - 1])].join(" ");
  const plain = (e) =>
    !visuals.has(e) && ![...visuals].some((v) => e.contains(v)) && !e.querySelector("table, input, select, textarea") && e.textContent.trim().length > 20;
  let alike = { n: 0, h: 0 };
  main.querySelectorAll("*").forEach((parent) => {
    if (parent.children.length < 3) return;
    const groups = new Map();
    for (const child of parent.children) {
      if (!seen(child) || box(child).h < 40) continue;
      const framed = card(child) || [...child.children].some((c) => card(c) && box(c).h >= box(child).h - 8);
      if (!framed || !plain(child)) continue;
      const k = shape(child);
      const g = groups.get(k) || { n: 0, h: 0 };
      g.n++;
      g.h += box(child).h;
      groups.set(k, g);
    }
    for (const g of groups.values()) if (g.n >= 3 && g.h > alike.h) alike = g;
  });

  let words = 0;
  main.querySelectorAll("p, li, dd").forEach((e) => {
    if (!seen(e) || e.querySelector("p, li, div, ul, ol, table")) return;
    words = Math.max(words, e.innerText.trim().split(/\s+/).length);
  });

  return {
    screens: height / screen,
    stretch: gap / screen,
    stretchAt: gapAt / screen,
    share: height ? Math.min(1, text / height) : 0,
    text: text / screen,
    boxes: alike.n,
    boxScreens: alike.h / screen,
    words,
    visuals: visuals.size,
  };
}

const score = (m) => m.stretch + m.boxScreens + m.text / 2 + Math.max(0, m.words - 60) / 50;
const name = (p) => p.replace(/^\/|\/$/g, "").replace(/[^\w-]+/g, "_") || "home";

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const rows = [];
try {
  const context = await browser.newContext({ viewport: { width: 390, height: H }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const open = async (path) => {
    const page = await context.newPage();
    const res = await page.goto(/^https?:/.test(path) ? path : base + path, { waitUntil: "load", timeout: 180000 });
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.waitForTimeout(1500);
    // Once down the page and back, so what loads on sight is there to be measured.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 800) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      scrollTo(0, 0);
    });
    await page.waitForTimeout(500);
    return { page, status: res?.status() };
  };
  for (const path of paths) {
    let page;
    try {
      const got = await open(path);
      page = got.page;
      const m = await page.evaluate(measure, H);
      rows.push({ path, status: got.status, ...m, score: score(m) });
      console.log(
        `${path} score=${score(m).toFixed(1)} screens=${m.screens.toFixed(1)} stretch=${m.stretch.toFixed(1)}@${m.stretchAt.toFixed(1)} ` +
          `text=${Math.round(m.share * 100)}% boxes=${m.boxes}/${m.boxScreens.toFixed(1)} words=${m.words} visuals=${m.visuals}` +
          (got.status === 200 ? "" : ` status=${got.status}`),
      );
    } catch (e) {
      console.log(`${path} NOT MEASURED ${String(e).split("\n")[0].slice(0, 140)}`);
    } finally {
      await page?.close();
    }
  }
  rows.sort((a, b) => b.score - a.score);
  if (REPORT) {
    writeFileSync(
      REPORT,
      [
        "# Walls of text on a phone, worst first",
        "",
        `${rows.length} of ${paths.length} pages measured at 390 by 844. Score: longest stretch with no visual + like text cards' height`,
        "+ half the text's height (all in screens) + one for every 50 words the longest paragraph runs past 60.",
        "",
        "| # | page | score | screens | longest stretch | starts at | text | like cards | their screens | longest paragraph |",
        "|---|---|---|---|---|---|---|---|---|---|",
        ...rows.map(
          (r, i) =>
            `| ${i + 1} | ${r.path}${r.status === 200 ? "" : ` (${r.status})`} | ${r.score.toFixed(1)} | ${r.screens.toFixed(1)} | ${r.stretch.toFixed(1)} | ${r.stretchAt.toFixed(1)} | ` +
            `${Math.round(r.share * 100)}% | ${r.boxes} | ${r.boxScreens.toFixed(1)} | ${r.words} |`,
        ),
        "",
      ].join("\n"),
    );
  }
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    for (const [i, r] of rows.slice(0, TOP).entries()) {
      const { page } = await open(r.path);
      await page.screenshot({ path: `${SHOTS}/${String(i + 1).padStart(2, "0")}-${name(r.path)}.png`, fullPage: true, scale: "css" });
      await page.close();
    }
  }
} finally {
  await browser.close();
}
