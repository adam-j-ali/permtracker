#!/usr/bin/env node
/**
 * Use every page the way a finger does: tap each chart, scroll each sideways box, open each fold, menu and picker, and
 * say what a still picture can't show. Run each morning on the live site (scripts/page_checks.py, --quick) and by hand on a dev server;
 * phone_sweep.mjs measures the page at rest.
 *
 *   node scripts/touch_walk.mjs http://localhost:3223 /perm-queue /visa-bulletin
 *   node scripts/touch_walk.mjs --quick http://localhost:3223 /perm-queue    # 390 wide only, no menus or pickers
 *   PT_BROWSER=webkit OUT=/tmp/touch node scripts/touch_walk.mjs http://localhost:3223 --pages-file pages.txt
 *
 * What fails:
 * - tip: a tap shows no pop-up, or one that's off the screen, cut by a box around it, under something, or narrower than
 *   its own words;
 * - lift: the pop-up says one thing while the finger is down and another once it lifts (Chromium holds a real touch; the
 *   other engines can only tap, so there the point read is set against where the finger was);
 * - chart-scrolls: a chart that has to be scrolled sideways, with the words its edge cuts;
 * - see-through: a pinned cell with no solid background of its own;
 * - overlap: two texts printed over each other, at rest, after a sideways scroll, and in whatever opens;
 * - layer: a menu, dialog or list that runs off the screen; past: something in the page past its edge.
 * What it only notes: picks (a chart whose first tap opens something in place of reading it), covers (the pop-up over a
 * control), slow (over 100 ms from the finger to the frame that shows it, with the processor slowed 4 times), table (a table that scrolls, with its columns whole, cut and hidden at first),
 * mark (a mark no finger can land on) and skipped (what a limit left out, so a quiet page is never a skipped one).
 *
 * OUT: a folder for findings.jsonl and a picture of each kind of fault. PT_STATE: a saved sign-in (Playwright's
 * storageState); signed in, a picker is never pressed, since there it can save a setting. PT_PLAYWRIGHT and
 * PT_BROWSER_PATH name another copy of Playwright and its browser. SIZES=390x780,320x640 narrows the sizes.
 * Probe: serve scripts/fixtures/touch_walk_probe.html and sweep it; each fault's box names the one kind it must raise.
 */
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { pastTheEdge } from "./lib_phone_checks.mjs";
import { sendAuditKeyOnCheckedRoutes } from "./lib_audit_routes.mjs";
import { install } from "./lib_touch_checks.mjs";

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name) && Boolean(argv.splice(argv.indexOf(name), 1));
const QUICK = flag("--quick");
const fileAt = argv.indexOf("--pages-file");
const listed = fileAt >= 0 ? readFileSync(argv.splice(fileAt, 2)[1], "utf8").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("/")) : [];
const workersAt = argv.indexOf("--workers");
// Pages at once, each in its own tab of the one browser. A tap is timed only with one, where nothing else is running.
const WORKERS = workersAt >= 0 ? Math.max(1, Number(argv.splice(workersAt, 2)[1]) || 1) : 1;
const [base, ...named] = argv;
const paths = [...named, ...listed];
if (!base || !paths.length) {
  console.error("usage: node scripts/touch_walk.mjs [--quick] <base-url> <path> [path ...] [--pages-file <file>]");
  process.exit(2);
}
const ENGINE = process.env.PT_BROWSER ?? "chromium";
const found = await import(process.env.PT_PLAYWRIGHT ?? "playwright-core");
const pw = found.default ?? found;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.OUT;
if (OUT) mkdirSync(join(OUT, "shots"), { recursive: true });

const TOUCH = ["390x780", "320x640", "430x930", "780x390", "932x430", "768x1024", "1024x768"];
const MOUSE = ["1280x800"];
const asked = process.env.SIZES?.split(",");
const pick = (sizes) => sizes.filter((s) => (asked ? asked.includes(s) : !QUICK || s === "390x780"));
const size = (s) => ({ width: Number(s.split("x")[0]), height: Number(s.split("x")[1]) });
const SIGNED_IN = process.env.PT_STATE;
const LIMIT = { charts: 14, folds: 60, pickers: 24, menus: 14 };
const SLOW_MS = 100;
/** How long to wait before asking again for a page Cloudflare's browser check answered for. */
const ASK_AGAIN_MS = 30_000;
const NOTES = new Set(["picks", "covers", "slow", "table", "mark", "skipped"]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const all = new Map();
const missed = [];
const pictured = new Map();
const opened = new Set();

/** One tab, and everything done in it. */
function walker(page, cdp) {
  let route = "";
  let at = "";
  async function report(kind, what, where, box) {
    const key = `${route}|${kind}|${where}|${what.replace(/[\d,.]+/g, "#")}`;
    const had = all.get(key);
    if (had) {
      had.sizes.add(at);
      return;
    }
    const one = { route, kind, what, where, sizes: new Set([at]), engine: ENGINE };
    all.set(key, one);
    const shots = pictured.get(kind) ?? 0;
    if (OUT && !["skipped", "table", "slow"].includes(kind) && shots < (NOTES.has(kind) ? 12 : 60)) {
      pictured.set(kind, shots + 1);
      if (box) await page.evaluate((b) => window.scrollTo({ top: Math.max(0, (b.top + b.bottom) / 2 - innerHeight / 2), behavior: "instant" }), box);
      one.shot = `${kind}-${shots + 1}-${ENGINE}-${at}.png`;
      await page.screenshot({ path: join(OUT, "shots", one.shot) }).catch(() => (one.shot = undefined));
    }
  }

  const escape = (h) => h.evaluate((el) => (el.closest(".chart-tips") ?? el).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

  /** A finger (or, on a computer, the pointer) on a point: what shows while it's there and once it's gone. */
  async function press(cdp, touch, spot, read) {
    if (!touch) {
      await page.mouse.move(spot.x - 1, spot.y);
      await page.mouse.move(spot.x, spot.y);
      await wait(120);
      const there = await read();
      return { down: there, up: there };
    }
    if (!cdp) {
      await page.touchscreen.tap(spot.x, spot.y);
      await wait(350);
      const up = await read();
      // These engines leave a mouse where the tap was: the next mark scrolled under it would already be showing.
      await page.mouse.move(0, 0);
      return { down: null, up };
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: spot.x, y: spot.y }] });
    await wait(170);
    const down = await read();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await wait(350);
    return { down, up: await read() };
  }

  async function tellTip(state, name, where) {
    for (const f of state.faults) await report(f.startsWith("it covers") ? "covers" : "tip", `${f}${state.text ? ` (${state.text.slice(0, 60)})` : ""}`, `${where}, ${name} mark`);
  }

  /** One box of marks: its first, middle, last and tallest, then one at each end of its own scroll. */
  async function chartBox(box, cdp, touch, full) {
    const where = await box.evaluate((el) => window.__touch.where(el));
    const count = await box.evaluate((el) => {
      const marks = window.__touch.marksOf(el);
      window.__touch.held.marks = marks;
      return marks.length;
    });
    if (!count) return;
    const tallest = await page.evaluate(() => {
      const heights = window.__touch.held.marks.map((m) => m.getBoundingClientRect().height);
      return heights.indexOf(Math.max(...heights));
    });
    const wanted = full ? [["first", 0], ["middle", Math.floor(count / 2)], ["last", count - 1], ["tallest", tallest]] : [["first", 0], ["last", count - 1]];
    const tried = new Set();
    const tap = async (name, i) => {
      if (tried.has(i)) return;
      tried.add(i);
      const spot = await page.evaluate(async (n) => {
        const mark = window.__touch.held.marks[n];
        if (!mark?.isConnected) return null;
        // A row that prints its own words and links to its page: a finger means the link, and there's nothing more to show.
        if (mark.querySelector("a[href]")) return { control: true };
        // Twice: a part drawn as it comes near moves what's under it.
        for (let k = 0; k < 2; k++) {
          mark.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
          await new Promise((r) => setTimeout(r, 70));
        }
        window.__touch.clicked.link = "";
        window.__touch.clicked.inTip = false;
        return window.__touch.spotOn(mark);
      }, i);
      if (!spot || spot.control) return;
      if (!spot.own) return void (await report("mark", `nothing to land on: ${spot.over} is over it`, `${where}, ${name} mark`));
      const from = page.url();
      const read = () => box.evaluate((el, n) => window.__touch.tipFaults(null, el, window.__touch.held.marks[n]), i);
      const { down, up } = await press(cdp, touch, spot, read);
      // A picker writes its choice into the address a moment later: only another page is a tap that left.
      if (new URL(page.url()).pathname !== new URL(from).pathname) throw new Error(`a tap on the ${name} mark of ${where} went to ${page.url().slice(base.length)} from ${from.slice(base.length)}`);
      const click = await page.evaluate((n) => ({ ...window.__touch.clicked, kept: window.__touch.held.marks[n].isConnected }), i);
      if (click.inTip) return void (await report("tip", `the tap that shows it also presses its link ("${click.link}")`, `${where}, ${name} mark`), await escape(box));
      if (!click.kept) return void (await report("picks", `the first tap changes the chart (${(down?.text ?? "").slice(0, 60)})`, where));
      await tellTip(up, name, where);
      if (down && down.text && up.text !== down.text) await report("lift", `"${down.text.slice(0, 50)}" while down, "${(up.text ?? "nothing").slice(0, 50)}" once lifted`, where);
      await escape(box);
    };
    for (const [name, i] of wanted) await tap(name, i);
    if (!full) return;
    if (touch) await sameTap(box, cdp, tallest, where);
    // The chart's own scroll box, inside it or around it, at each end.
    for (const end of ["start", "end"]) {
      const i = await box.evaluate((el, end) => {
        const t = window.__touch;
        const holder = t.scrollers(el)[0] ?? (() => { for (let up = el; up && up !== document.body; up = up.parentElement) if (up.scrollWidth > up.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(up).overflowX)) return up; return null; })();
        if (!holder) return -1;
        holder.scrollLeft = end === "start" ? 0 : holder.scrollWidth;
        const r = holder.getBoundingClientRect();
        const inside = t.held.marks.map((m, n) => [m.getBoundingClientRect(), n]).filter(([m]) => m.left >= r.left && m.right <= r.right);
        return inside.length ? inside[Math.floor(inside.length / 2)][1] : -1;
      }, end);
      if (i >= 0) await tap(`scrolled to its ${end}, middle`, i);
    }
  }

  /**
   * A tall mark near the top of the screen has no room over it, so its pop-up comes up over the mark: a finger that lands
   * where the pop-up's link will be must read the mark, never open its page.
   */
  async function sameTap(box, cdp, i, where) {
    const bring = () =>
      page.evaluate(async (n) => {
        const t = window.__touch;
        const mark = t.held.marks[n];
        if (!mark?.isConnected || !mark.getAttribute("data-href") || mark.getBoundingClientRect().height < 90) return null;
        for (let k = 0; k < 2; k++) {
          window.scrollBy({ top: mark.getBoundingClientRect().top - 90, behavior: "instant" });
          await new Promise((r) => setTimeout(r, 70));
        }
        t.clicked.link = "";
        t.clicked.inTip = false;
        const r = mark.getBoundingClientRect();
        return { x: (r.left + r.right) / 2, y: r.bottom - 3, top: r.top, bottom: r.bottom };
      }, i);
    const low = await bring();
    if (!low || low.bottom > page.viewportSize().height) return;
    await press(cdp, true, low, async () => ({}));
    const link = await page.evaluate(() => {
      const r = document.querySelector(".chart-tip a")?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, y: (r.top + r.bottom) / 2 } : null;
    });
    await escape(box);
    if (!link || link.y < low.top || link.y > low.bottom || low.x < link.left || low.x > link.right) return;
    const again = await bring();
    if (!again) return;
    await press(cdp, true, { x: again.x, y: link.y }, async () => ({}));
    const click = await page.evaluate(() => ({ ...window.__touch.clicked }));
    if (click.inTip) await report("tip", `the tap that shows it also presses its link ("${click.link}")`, `${where}, a tall mark near the top of the screen`);
    await escape(box);
  }

  /** A line chart's plot: a finger at a quarter, the middle and most of the way across. */
  async function plot(el, cdp, touch) {
    const where = await el.evaluate((n) => window.__touch.where(n.closest("svg")));
    for (const share of [0.25, 0.7]) {
      const spot = await el.evaluate((n, share) => {
        n.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        const r = n.getBoundingClientRect();
        const left = Math.max(0, r.left);
        return { x: left + (Math.min(innerWidth, r.right) - left) * share, y: (r.top + r.bottom) / 2, share: (left + (Math.min(innerWidth, r.right) - left) * share - r.left) / r.width };
      }, share);
      const read = () => el.evaluate((n) => ({ ...window.__touch.tipFaults(n, n), now: Number(n.getAttribute("aria-valuenow")), most: Number(n.getAttribute("aria-valuemax")) }));
      const { down, up } = await press(cdp, touch, spot, read);
      await tellTip(up, `${Math.round(share * 100)}% across`, where);
      if (down?.text && up.text !== down.text) await report("lift", `"${down.text.slice(0, 50)}" while down, "${(up.text ?? "nothing").slice(0, 50)}" once lifted`, where);
      else if (up.text && up.most > 6 && up.now === 0) await report("lift", `a finger ${Math.round(spot.share * 100)}% of the way across reads the first point`, where);
      await escape(el);
    }
  }

  /** Every chart in `root`, up to the limit; each part looked at once a size. */
  async function chartsIn(root, cdp, touch, full, most = LIMIT.charts) {
    await page.evaluate(() => (window.__touch.clicked.held = true));
    try {
      await chartsHeld(root, cdp, touch, full, most);
    } finally {
      await page.evaluate(() => (window.__touch.clicked.held = false)).catch(() => {});
    }
  }
  async function chartsHeld(root, cdp, touch, full, most) {
    const boxes = await root.$$(".chart-tips");
    const plots = await root.$$("svg [role=slider]");
    let left = most;
    for (const [list, run] of [[boxes, (b) => chartBox(b, cdp, touch, full)], [plots, (p) => plot(p, cdp, touch)]]) {
      for (const h of list) {
        const seen = await h.evaluate((el) => window.__touch.shown(el) && el.getBoundingClientRect().width > 20).catch(() => false);
        if (!seen) continue;
        if (left-- <= 0 && !full) return;
        if (left < 0) {
          await report("skipped", `more than ${most} charts; the rest weren't tapped at this size`, "the page");
          return;
        }
        await run(h);
      }
    }
  }

  /** Each sideways box in `root`: at first sight, at its middle and at its end. */
  async function sideways(root) {
    const handles = await root.evaluateHandle((el) => window.__touch.scrollers(el === document.body ? document.body : el));
    const n = await handles.evaluate((a) => a.length);
    for (let i = 0; i < n; i++) {
      const got = await handles.evaluate(async (list, i) => {
        const t = window.__touch;
        const el = list[i];
        const kind = t.kindOf(el);
        const from = el.scrollLeft;
        const r = el.getBoundingClientRect();
        const box = { top: r.top + scrollY, bottom: r.bottom + scrollY };
        const seen = kind === "table" ? t.firstSight(el) : "";
        const cut = kind === "chart" ? t.cutText(el) : [];
        const over = [];
        const more = el.scrollWidth - el.clientWidth;
        for (const to of [more / 2, more]) {
          el.scrollTo({ left: to, behavior: "instant" });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          over.push(...t.overlaps(el, 3));
        }
        const thin = t.seeThrough(el);
        return { kind, seen, cut, over, thin, more, box, where: t.where(el), from };
      }, i);
      const back = () => handles.evaluate((list, [i, to]) => (list[i].scrollLeft = to), [i, got.from]);
      // Pictures are taken with the box still scrolled, where the fault shows.
      for (const o of got.over) await report("overlap", `${o.text}, once scrolled sideways`, o.at, o.box);
      if (got.thin.length) await report("see-through", `${got.thin.length} pinned: ${got.thin.slice(0, 3).join("; ")}`, got.where, got.box);
      await back();
      if (got.kind === "chart") await report("chart-scrolls", `${Math.round(got.more)} px more than fits${got.cut.length ? `; cut at first sight: ${got.cut.slice(0, 5).join(" | ")}` : ""}`, got.where, got.box);
      if (got.kind === "table") await report("table", got.seen, got.where);
    }
    await handles.dispose();
  }

  async function atRest(root) {
    const over = await root.evaluate((el) => window.__touch.overlaps(el));
    for (const o of over) await report("overlap", o.text, o.at, o.box);
  }

  async function openFolds() {
    const n = await page.evaluate((most) => {
      const folds = [...document.querySelectorAll("main details:not([open]) > summary")];
      folds.slice(0, most).forEach((s) => s.click());
      return folds.length;
    }, LIMIT.folds);
    if (n > LIMIT.folds) await report("skipped", `${n} folds; the first ${LIMIT.folds} were opened`, "the page");
    if (n) await wait(500);
  }

  /**
   * Press each choice of each picker, and look again at the part of the page it changes. A picker is put back to the choice
   * it opened with before the next one is pressed, so "A year" is read by day and never by the month pressed before it.
   */
  async function pickers(cdp, touch) {
    const total = await page.evaluate(() => {
      const t = window.__touch;
      const groups = [...document.querySelectorAll("main [role=group], main [role=tablist], main [role=radiogroup], main fieldset")];
      const on = (o) => [o.getAttribute("aria-pressed"), o.getAttribute("aria-selected"), o.getAttribute("aria-checked")].includes("true");
      t.held.home = new Map();
      t.held.picks = groups.flatMap((g) => {
        const options = [...g.querySelectorAll("button[aria-pressed], [role=tab], [role=radio]")].filter((o) => t.shown(o) && !o.disabled && !o.closest("a, form") && o.closest("[role=group], [role=tablist], [role=radiogroup], fieldset") === g);
        for (const o of options) t.held.home.set(o, options.find(on));
        return options.length > 1 ? options.slice(0, 6) : [];
      });
      return t.held.picks.length;
    });
    if (total > LIMIT.pickers) await report("skipped", `${total} choices; the first ${LIMIT.pickers} were pressed`, "the page");
    for (let i = 0; i < Math.min(total, LIMIT.pickers); i++) {
      const from = page.url();
      const part = await page.evaluateHandle((n) => {
        const o = window.__touch.held.picks[n];
        if (!o?.isConnected || [o.getAttribute("aria-pressed"), o.getAttribute("aria-selected"), o.getAttribute("aria-checked")].includes("true")) return null;
        o.scrollIntoView({ block: "center", behavior: "instant" });
        const part = o.closest("section, article, figure, [class*=shadow-hard]") ?? o.closest("main");
        o.click();
        return part;
      }, i);
      const el = part.asElement();
      if (!el) continue;
      await wait(450);
      if (new URL(page.url()).pathname !== new URL(from).pathname) {
        await open(from);
        return;
      }
      if (!(await el.evaluate((n) => n.isConnected))) continue;
      const label = await page.evaluate((n) => window.__touch.words(window.__touch.held.picks[n]?.textContent).slice(0, 30), i);
      const was = at;
      at = `${was} with "${label}"`;
      await atRest(el);
      await sideways(el);
      await chartsIn(el, cdp, touch, false, 3);
      at = was;
      await page.evaluate((n) => {
        const t = window.__touch;
        const home = t.held.home.get(t.held.picks[n]);
        if (home?.isConnected) home.click();
      }, i);
      await wait(200);
    }
  }

  /** Open each menu, list and dialog, and look at what opened. */
  async function menus() {
    const read = () =>
      page.evaluate(() => {
        const t = window.__touch;
        t.held.menus = [...document.querySelectorAll("header button, main button, nav button, body > button, [class*=fixed] button")].filter(
          (b) => t.shown(b) && !b.disabled && (b.getAttribute("aria-expanded") === "false" || /menu|dialog|listbox/.test(b.getAttribute("aria-haspopup") ?? "")) && !b.closest("[data-tip], details"),
        );
        return t.held.menus.map((b) => t.words(b.getAttribute("aria-label") || b.textContent).slice(0, 40));
      });
    // The header and the rail are the same on every page: each of theirs is opened once a size.
    const names = [...new Set(await read())].filter((n) => !opened.has(`${at}|${n}`));
    for (const n of await page.evaluate(() => window.__touch.held.menus.filter((b) => !b.closest("main") || b.closest("nav, [class*=fixed]")).map((b) => window.__touch.words(b.getAttribute("aria-label") || b.textContent).slice(0, 40)))) opened.add(`${at}|${n}`);
    if (names.length > LIMIT.menus) await report("skipped", `${names.length} menus; the first ${LIMIT.menus} were opened`, "the page");
    for (const name of names.slice(0, LIMIT.menus)) {
      const i = (await read()).indexOf(name);
      if (i < 0) continue;
      const from = page.url();
      await page.evaluate((n) => {
        const t = window.__touch;
        t.held.before = new Set([...document.querySelectorAll("*")].filter((e) => t.shown(e)));
        t.held.menus[n].scrollIntoView({ block: "nearest", behavior: "instant" });
        t.held.menus[n].click();
      }, i);
      await wait(600);
      if (page.url() !== from) {
        await open(from);
        continue;
      }
      const layers = await page.evaluateHandle(() => {
        const t = window.__touch;
        const fresh = [...document.querySelectorAll("*")].filter((e) => t.shown(e) && !t.held.before.has(e) && e.getBoundingClientRect().width > 30);
        const set = new Set(fresh);
        return fresh.filter((e) => !set.has(e.parentElement)).slice(0, 6);
      });
      const n = await layers.evaluate((l) => l.length);
      const was = at;
      at = `${was} with "${name}" open`;
      for (let k = 0; k < n; k++) {
        const layer = (await layers.evaluateHandle((l, k) => l[k], k)).asElement();
        if (!layer || !(await layer.evaluate((e) => e.isConnected))) continue;
        const look = () => layer.evaluate((e) => ({ faults: window.__touch.layerFaults(e), where: window.__touch.where(e) }));
        let bad = await look();
        // A layer is placed a frame or more after it opens: only one still out of place is a fault.
        if (bad.faults.length) {
          await wait(900);
          bad = await look();
        }
        for (const f of bad.faults) await report("layer", f, bad.where);
        await atRest(layer);
      }
      at = was;
      await page.keyboard.press("Escape");
      await wait(250);
      // One that Escape leaves open is closed by its own button.
      await page.evaluate((n) => {
        const b = window.__touch.held.menus[n];
        if (b?.isConnected && b.getAttribute("aria-expanded") === "true") b.click();
      }, i);
      await wait(150);
    }
  }

  /** One tap on the first chart with the processor slowed four times. */
  async function timed(cdp) {
    const spot = await page.evaluate(() => {
      const t = window.__touch;
      const { boxes, plots } = t.charts();
      for (const box of boxes) {
        const mark = t.marksOf(box).find((m) => !m.closest("a, button"));
        if (!mark) continue;
        mark.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        const at = t.spotOn(mark);
        if (at?.own) { t.clock.plot = null; return { ...at, where: t.where(box) }; }
      }
      if (!plots[0]) return null;
      plots[0].scrollIntoView({ block: "center", behavior: "instant" });
      const r = plots[0].getBoundingClientRect();
      t.clock.plot = plots[0];
      return { x: r.left + r.width * 0.4, y: r.top + r.height / 2, where: t.where(plots[0]) };
    });
    if (!spot) return null;
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.touchscreen.tap(spot.x, spot.y);
    await wait(900);
    const ms = await page.evaluate(() => (window.__touch.clock.shown ? Math.round(window.__touch.clock.shown - window.__touch.clock.down) : null));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.evaluate(() => document.querySelectorAll(".chart-tips, svg [role=slider]").forEach((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))));
    if (ms !== null && ms > SLOW_MS) await report("slow", `${ms} ms`, spot.where);
    return ms;
  }

  async function open(url) {
    const go = () => page.goto(url, { waitUntil: "load", timeout: 120_000 });
    // Firefox drops a load when the page before it is still leaving: asked once more, it answers.
    const answer = await go().catch(async (e) => {
      if (!/NS_BINDING_ABORTED|interrupted by another navigation|frame was detached/.test(e.message)) throw e;
      await wait(1500);
      return go();
    });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await wait(1200);
    // Parts that draw as they come into view.
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
        window.scrollTo({ top: y, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    await wait(300);
    await page.evaluate(install);
    return answer;
  }

  /** Cloudflare's browser check in the page's place: the page itself wasn't read. */
  const challenged = (answer) => answer?.headers()["cf-mitigated"] === "challenge";

  async function walk(path, sizes) {
    route = path;
    at = sizes[0];
    const began = Date.now();
    let ms = null;
    let reached = false;
    try {
      await page.setViewportSize(size(at));
      let answer = await open(`${base}${path}`);
      if (challenged(answer)) {
        await wait(ASK_AGAIN_MS);
        answer = await open(`${base}${path}`);
      }
      if (challenged(answer)) throw new Error("Cloudflare answered with its browser check: not checked");
      reached = true;
      if (!answer || answer.status() >= 400) await report("load", `answered ${answer?.status() ?? "nothing"}`, "the page");
      else {
        if (cdp && WORKERS === 1) ms = await timed(cdp);
        await openFolds();
        for (const s of sizes) {
          at = s;
          const touch = !MOUSE.includes(s);
          await page.setViewportSize(size(s));
          await wait(350);
          for (const p of (await page.evaluate(pastTheEdge, size(s).width)).slice(0, 4)) await report("past", p.slice(0, 120), "main");
          await atRest(await page.$("body"));
          await sideways(await page.$("body"));
          await chartsIn(await page.$("body"), cdp, touch, s === sizes[0], s === sizes[0] ? LIMIT.charts : 5);
        }
        if (!QUICK) {
          for (const s of sizes.filter((x) => x === sizes[0] || x === "780x390" || MOUSE.includes(x))) {
            at = s;
            await page.setViewportSize(size(s));
            await wait(250);
            await menus();
          }
          at = sizes[0];
          await page.setViewportSize(size(at));
          await wait(250);
          if (!SIGNED_IN) await pickers(cdp, true);
        }
      }
      // A sign-in that ended mid-walk sends every page to the sign-in page, which is quiet and reads as a clean one.
      const landed = new URL(page.url()).pathname;
      if (SIGNED_IN && landed !== path.split(/[?#]/)[0]) {
        missed.push(path);
        await report("load", `ended at ${landed}`, "the page");
      }
    } catch (e) {
      if (!reached) missed.push(path);
      await report("load", `stopped: ${String(e.message).split("\n")[0].slice(0, 220)}`, "the page").catch(() => {});
    }
    const mine = [...all.values()].filter((f) => f.route === path);
    const faults = mine.filter((f) => !NOTES.has(f.kind));
    const lines = [`${ENGINE} ${path}  faults=${faults.length} notes=${mine.length - faults.length}${ms === null ? "" : ` tap=${ms}ms`} (${((Date.now() - began) / 1000).toFixed(1)} s)`];
    for (const f of faults) lines.push(`   ${f.kind}: ${f.what}  [${[...f.sizes].slice(0, 4).join(", ")}${f.sizes.size > 4 ? ` and ${f.sizes.size - 4} more` : ""}]  ${f.where}`);
    console.log(lines.join("\n"));
    if (OUT) for (const f of mine) appendFileSync(join(OUT, "findings.jsonl"), `${JSON.stringify({ ...f, sizes: [...f.sizes] })}\n`);
  }
  return walk;
}

const browser = await pw[ENGINE].launch(
  process.env.PT_BROWSER_PATH ? { executablePath: process.env.PT_BROWSER_PATH } : ENGINE === "chromium" && process.platform === "darwin" ? { executablePath: CHROME } : ENGINE === "chromium" ? { channel: "chrome" } : {},
);
try {
  const sizes = [...pick(TOUCH), ...pick(MOUSE)];
  if (!sizes.length) throw new Error("no size left to look at");
  const context = await browser.newContext({
    viewport: size(sizes[0]),
    reducedMotion: "reduce",
    hasTouch: true,
    ...(ENGINE === "firefox" ? {} : { isMobile: true, deviceScaleFactor: 2 }),
    ...(SIGNED_IN ? { storageState: SIGNED_IN } : {}),
    // One context opens every page, and from the second on the site's service worker answers in its place, past the route
    // that adds the audit key.
    serviceWorkers: "block",
  });
  // The pages and data routes behind Cloudflare's browser check get the audit key, so they're walked as a person sees them.
  await sendAuditKeyOnCheckedRoutes(context, base);
  const queue = [...paths];
  // The pages left when the browser or the server goes are named at the end, never counted as looked at.
  const stop = (why, path) => {
    console.log(`\nstopped: ${why}`);
    missed.push(path, ...queue.splice(0));
  };
  await Promise.all(
    Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
      const page = await context.newPage();
      const walk = walker(page, ENGINE === "chromium" ? await context.newCDPSession(page) : null);
      for (let path = queue.shift(); path; path = queue.shift()) {
        if (page.isClosed() || !browser.isConnected()) {
          stop("the browser closed", path);
          break;
        }
        // Without a server every page after it would fail in a blink and read as looked at.
        const up = await fetch(base, { method: "HEAD", signal: AbortSignal.timeout(120_000) }).then(() => true, () => false);
        if (!up) {
          stop(`${base} stopped answering`, path);
          break;
        }
        await walk(path, sizes);
      }
    }),
  );
} finally {
  await browser.close().catch(() => {});
}
if (missed.length) console.log(`\nnever reached (${missed.length}): ${missed.join(" ")}`);
const failed = [...all.values()].filter((f) => !NOTES.has(f.kind)).length;
console.log(failed ? `\n${failed} faults` : "\nno faults");
process.exit(failed || missed.length ? 1 : 0);
