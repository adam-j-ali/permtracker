// Uses each page the way a finger does, where the other sweeps only look at it standing still. On every size it opens
// every fold, scrolls every sideways box to its middle and end, taps the first, middle, last and tallest mark of every
// chart, and says what a reader would see go wrong:
//   off-screen     a pop-up that isn't whole on the screen, or sits under the header
//   no-pop-up      a tapped mark that shows nothing, or another mark's words
//   jumped         a line chart that shows one point while the finger is down and another once it lifts
//   slow           over 300 ms from the finger landing to the pop-up (Chromium only)
//   see-through    a pinned table cell the columns behind it show through
//   chart-scrolls  a chart that needs a sideways scroll on a phone
//   page-scrolls   a page wider than its screen
//   overlap        two pieces of text printed over each other
//
// Use: node scripts/touch_sweep.mjs <base> <file of paths> [--engine chromium|webkit|firefox] [--sizes 390x780,...]
//        [--state <signed-in state file>] [--shots <folder>] [--quick]
// One page load goes through every size, as a turned phone does. Exit 1 when anything is found.
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import * as pw from "playwright-core";

const args = process.argv.slice(2);
const flag = (name, otherwise) => (args.includes(name) ? args[args.indexOf(name) + 1] : otherwise);
const [base, list] = args;
const engine = flag("--engine", "chromium");
const shots = flag("--shots", null);
const quick = args.includes("--quick");
const sizes = flag("--sizes", quick ? "320x640,390x780" : "320x640,390x780,430x930,780x390,768x1024,1024x768,1280x800")
  .split(",").map((s) => s.split("x").map(Number));
const paths = readFileSync(list, "utf8").split("\n").map((p) => p.trim()).filter(Boolean);
if (!paths.length) { console.error("no pages in the list"); process.exit(2); }
if (shots) mkdirSync(shots, { recursive: true });
const SLOW_MS = 300;

const browser = await pw[engine].launch({ executablePath: process.env.TOUCH_BROWSER || undefined });
const context = await browser.newContext({
  viewport: { width: sizes[0][0], height: sizes[0][1] },
  hasTouch: true,
  ...(engine === "firefox" ? {} : { isMobile: true }),
  deviceScaleFactor: 2,
  storageState: flag("--state", undefined),
});

/** What's wrong with the page as it stands, folds open and every box at its start, middle and end. */
function standing() {
  const found = [];
  const W = document.documentElement.clientWidth;
  const wide = document.scrollingElement.scrollWidth - W;
  if (wide > 1) found.push(["page-scrolls", `${wide}px wider than the screen`]);
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const alpha = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[,/ ]+/).filter(Boolean); return p.length > 3 ? Number(p[3]) : 1; } const s = c.match(/\/\s*([\d.]+)\s*\)/); return s ? Number(s[1]) : c === "transparent" ? 0 : 1; };
  const boxes = [...document.querySelectorAll("*")].filter((el) => {
    if (el.scrollWidth <= el.clientWidth + 2 || el.clientWidth < 40) return false;
    return /auto|scroll/.test(getComputedStyle(el).overflowX) && shown(el);
  });
  for (const box of boxes) {
    const chart = box.matches(".chart-tips, .chart-tips *") || box.querySelector(".chart-tips [data-tip], [role=slider]");
    if (chart && !box.querySelector("table") && W < 640) found.push(["chart-scrolls", name(box)]);
    for (const at of [0.5, 1]) {
      box.scrollTo({ left: (box.scrollWidth - box.clientWidth) * at, behavior: "instant" });
      for (const cell of box.querySelectorAll("th, td")) {
        const s = getComputedStyle(cell);
        if (s.position !== "sticky" || !cell.textContent.trim() || !shown(cell)) continue;
        if (alpha(s.backgroundColor) < 1) { found.push(["see-through", `${name(box)}: "${cell.textContent.trim().slice(0, 30)}"`]); break; }
      }
    }
    box.scrollTo({ left: 0, behavior: "instant" });
  }
  // Text over text: each run's own box, cut to what its scrolling or clipping parents let through.
  const runs = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode() && runs.length < 9000) {
    const node = walk.currentNode;
    const el = node.parentElement;
    if (!node.data.trim() || !el || el.closest("script, style, noscript, .sr-only, [aria-hidden=true] svg, option, select") || !shown(el)) continue;
    const pinned = el.closest("header, nav") || /fixed|sticky/.test(getComputedStyle(el.closest("th, td, div") ?? el).position);
    if (pinned) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      let [l, t, rt, b] = [r.left, r.top, r.right, r.bottom];
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX !== "visible" || s.overflowY !== "visible") { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); rt = Math.min(rt, q.right); t = Math.max(t, q.top); b = Math.min(b, q.bottom); }
        if (s.clipPath !== "none" || s.clip !== "auto") { l = rt; break; }
      }
      if (rt - l > 3 && b - t > 6) runs.push({ l, t: t + 2, r: rt, b: b - 2, el, text: node.data.trim().slice(0, 28) });
    }
  }
  runs.sort((a, b) => a.t - b.t);
  const seen = new Set();
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length && runs[j].t < runs[i].b; j++) {
    const [a, b] = [runs[i], runs[j]];
    if (a.el === b.el) continue;
    const over = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const down = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (over < 4 || down < 5) continue;
    const key = `"${a.text}" over "${b.text}"`;
    if (!seen.has(key) && seen.size < 6) { seen.add(key); found.push(["overlap", key]); }
  }
  function name(el) { const n = el.closest("[id]"); return `${el.tagName.toLowerCase()}${n ? ` in #${n.id}` : ""} ${el.getAttribute("aria-label") ?? ""}`.trim(); }
  return found;
}

/** Every chart's marks to tap, tagged so each can be found again after the page scrolls. */
function targets(most) {
  let n = 0;
  const out = [];
  for (const el of document.querySelectorAll("[data-touch]")) el.removeAttribute("data-touch");
  const add = (el, kind, at, chart) => { el.setAttribute("data-touch", String(n)); out.push({ id: n++, kind, at, chart, tip: el.dataset.tip?.split("\n")[0] ?? null }); };
  const charts = [...document.querySelectorAll(".chart-tips")].filter((c) => c.checkVisibility() && c.querySelector("[data-tip]"));
  for (const c of charts.slice(0, most)) {
    const marks = [...c.querySelectorAll("[data-tip]")].filter((m) => { const r = m.getBoundingClientRect(); return m.checkVisibility() && r.width > 0 && r.height > 0 && m.closest(".chart-tips") === c; });
    if (!marks.length) continue;
    const tallest = marks.reduce((a, b) => (b.getBoundingClientRect().height > a.getBoundingClientRect().height ? b : a));
    for (const m of new Set([marks[0], marks[marks.length >> 1], marks.at(-1), tallest])) add(m, "mark", 0.5, c.getAttribute("aria-label") ?? "a chart");
  }
  for (const s of [...document.querySelectorAll("[role=slider]")].filter((x) => x.closest(".chart-hover, svg") && x.checkVisibility()).slice(0, most)) add(s, "line", 0.5, s.getAttribute("aria-label") ?? "a line chart");
  return out;
}

const place = (id) => {
  const el = document.querySelector(`[data-touch="${id}"]`);
  if (!el) return null;
  el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

const tipNow = () => {
  const tip = document.querySelector(".chart-tip");
  if (!tip || !tip.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
  const r = tip.getBoundingClientRect();
  const top = [...document.querySelectorAll("header")].filter((h) => /fixed|sticky/.test(getComputedStyle(h).position)).reduce((m, h) => Math.max(m, h.getBoundingClientRect().bottom), 0);
  return { text: tip.innerText.trim(), off: r.left < 0 || r.right > document.documentElement.clientWidth + 1 || r.bottom > innerHeight + 1 || r.top < 0, under: r.top < top - 1 && r.bottom > 0 && top < innerHeight / 2 };
};

let total = 0;
for (const path of paths) {
  const page = await context.newPage();
  const cdp = engine === "chromium" ? await context.newCDPSession(page) : null;
  const faults = new Map();
  let tapped = 0;
  const note = (size, kind, what) => { const key = `${kind} | ${what}`; faults.set(key, [...(faults.get(key) ?? []), size]); };
  try {
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
    const res = await page.goto(base + path, { waitUntil: "load", timeout: 120_000 });
    if (!res || res.status() >= 400) throw new Error(`answered ${res?.status()}`);
    // A chart answers once React holds it; a page with none is ready when it has loaded.
    await page.waitForFunction(() => { const c = document.querySelector(".chart-tips, .chart-hover"); return !c || Object.keys(c).some((k) => k.startsWith("__reactProps")); }, null, { timeout: 30_000 }).catch(() => note("load", "no-pop-up", "the charts never woke up"));
    await page.waitForTimeout(600);
    for (const [w, h] of sizes) {
      const size = `${w}x${h}`;
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(350);
      await page.evaluate(() => { for (const d of document.querySelectorAll("main details:not([open])")) d.open = true; });
      await page.waitForTimeout(250);
      for (const [kind, what] of await page.evaluate(standing)) note(size, kind, what);
      const marks = await page.evaluate(targets, quick ? 6 : 14);
      for (const m of marks) {
        for (const at of m.kind === "line" ? [0.2, 0.85] : [0.5]) {
          const box = await page.evaluate(place, m.id);
          if (!box) continue;
          await page.waitForTimeout(80);
          const now = await page.evaluate(place, m.id);
          const [x, y] = [now.x + now.w * at, now.y + now.h / 2];
          if (y < 0 || y > h || x < 0 || x > w) { note(size, "off-screen", `${m.chart}: the mark itself can't be reached`); continue; }
          tapped += 1;
          // The last pop-up is put away first, so what's read next is this mark's own.
          await page.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
          await page.waitForTimeout(40);
          let down = null;
          if (cdp) {
            const t0 = Date.now();
            await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
            for (let i = 0; i < 12 && !down; i++) { down = await page.evaluate(tipNow); if (!down) await page.waitForTimeout(25); }
            if (down && Date.now() - t0 > SLOW_MS) note(size, "slow", `${m.chart}: ${Date.now() - t0} ms`);
            await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          } else await page.touchscreen.tap(x, y);
          await page.waitForTimeout(140);
          const up = await page.evaluate(tipNow);
          const where = `${m.chart}${m.tip ? ` (${m.tip})` : ` at ${at * 100}%`}`;
          if (!up) note(size, "no-pop-up", where);
          else {
            if (up.off || up.under) { note(size, "off-screen", where); if (shots) await page.screenshot({ path: join(shots, `${path.replace(/\W+/g, "-")}-${size}-${m.id}.png`) }); }
            if (cdp && down && down.text.split("\n")[0] !== up.text.split("\n")[0]) note(size, "jumped", `${where}: "${down.text.split("\n")[0]}" became "${up.text.split("\n")[0]}"`);
            if (m.tip && !up.text.startsWith(m.tip.trim())) note(size, "no-pop-up", `${where}: shows "${up.text.split("\n")[0]}"`);
          }
        }
      }
    }
  } catch (e) { note("load", "failed", String(e.message).split("\n")[0].slice(0, 160)); }
  await page.close();
  total += faults.size;
  console.log(`${faults.size ? "BAD " : "ok  "}${path}  ${tapped} taps`);
  for (const [key, at] of faults) console.log(`      ${key}  [${[...new Set(at)].join(" ")}]`);
}
await browser.close();
console.log(`${paths.length} pages on ${engine}, ${sizes.length} sizes, ${total} faults`);
process.exit(total ? 1 : 0);
