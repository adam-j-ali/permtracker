import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

/**
 * The task walk: every question a visitor asks reaches the one page that answers it in a few taps from the homepage,
 * through the real header, menus and page, at phone and desktop widths (the owner's rule, Nov 24 2026). The questions
 * and their pages are scripts/data/question_map.json. A top task is 2 taps away on a phone (Menu, the page) and 1 on a
 * desktop; any other 3 on a phone (Menu, the step's fold, the page: the lists stay folded, his call) and 2 on a
 * desktop (Menu, the page).
 *
 * Read-only: it opens menus and reads links, and never follows one.
 */

type Row = { question: string; page: string; top?: boolean };
const ROWS: Row[] = (
  JSON.parse(readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "scripts", "data", "question_map.json"), "utf8")) as { questions: Row[] }
).questions;

/** The paths of the links a person can see now (a link in a closed menu or a hidden bar has no box). */
async function visiblePaths(page: Page, scope = "body"): Promise<string[]> {
  const origin = new URL(page.url()).origin;
  const hrefs = await page.$$eval(`${scope} a[href]`, (links) =>
    links
      .filter((a) => {
        // A link inside a shut fold still reports a box in Chromium (Dec 1 2026: 358x44 for a closed <details>'s link),
        // so a fold that isn't open hides its links here by rule, its own summary aside.
        const shut = a.closest("details:not([open])");
        if (shut && !a.closest("summary")) return false;
        const box = a.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(a).visibility !== "hidden";
      })
      .map((a) => (a as HTMLAnchorElement).href),
  );
  return hrefs
    .map((h) => new URL(h))
    .filter((u) => u.origin === origin)
    .map((u) => u.pathname.replace(/\/+$/, "") || "/");
}

function record(taps: Map<string, number>, paths: string[], n: number) {
  for (const p of paths) if ((taps.get(p) ?? Infinity) > n) taps.set(p, n);
}

/** A section of a page ("/perm-queue#today") is reached when its page is. */
const pageOf = (page: string) => page.split("#")[0]!;

function judge(taps: Map<string, number>, budget: (r: Row) => number): string[] {
  return ROWS.filter((r) => (taps.get(pageOf(r.page)) ?? Infinity) > budget(r)).map(
    (r) =>
      `${r.question} -> ${r.page}: ${taps.has(pageOf(r.page)) ? `${taps.get(pageOf(r.page))} taps` : "no menu or page reaches it"}, at most ${budget(r)}`,
  );
}

test("the question map names one page per question", () => {
  expect(ROWS.length).toBeGreaterThan(20);
  const asked = ROWS.map((r) => r.question.toLowerCase());
  expect(asked.filter((q, i) => asked.indexOf(q) !== i)).toEqual([]);
  const pages = ROWS.map((r) => r.page);
  expect(pages.filter((p, i) => pages.indexOf(p) !== i)).toEqual([]);
});

test("on a phone, every question's page is a few taps from the homepage", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/");
  const taps = new Map<string, number>();
  record(taps, await visiblePaths(page), 1);
  await page.locator('header button[aria-controls="site-menu"]').click();
  const menu = 'nav[aria-label="Menu"]';
  await expect(page.locator(menu)).toBeVisible();
  record(taps, await visiblePaths(page, menu), 2);
  // Each fold is one tap from the open menu: a step of the road, a group beside it, or Learn.
  const folds = page.locator(`${menu} summary`);
  const count = await folds.count();
  expect(count).toBeGreaterThan(8);
  for (let i = 0; i < count; i++) {
    const fold = folds.nth(i);
    if (!(await fold.evaluate((el) => (el.parentElement as HTMLDetailsElement).open))) await fold.click();
    record(taps, await visiblePaths(page, menu), 3);
  }
  // A walk that opened nothing is broken, not clean: the open menus hold scores of pages.
  expect(taps.size).toBeGreaterThan(60);
  expect(judge(taps, (r) => (r.top ? 2 : 3))).toEqual([]);
  await context.close();
});

test("on a desktop, every question's page is a click or two from the homepage", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto("/");
  const taps = new Map<string, number>();
  record(taps, await visiblePaths(page), 1);
  // One menu holds every page in the road's order, Learn with it.
  await page.locator('header button[aria-controls="site-menu"]').click();
  record(taps, await visiblePaths(page), 2);
  await page.keyboard.press("Escape");
  expect(taps.size).toBeGreaterThan(60);
  expect(judge(taps, (r) => (r.top ? 1 : 2))).toEqual([]);
  await context.close();
});
