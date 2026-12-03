import { expect, test } from "./fixtures";

/**
 * The header bar's parts never overlap, at every desktop width. Dec 3 2026: from 1536px the search field had a 17rem
 * floor while the bar had stopped growing at 1440px, so the field ran 75px into "Case status" on a 1728px MacBook
 * screen. Each width measures the field, the bar's links and the Menu button, and the bar fits the screen.
 *
 *   BASE_URL=http://localhost:3000 npx playwright test tests/e2e/header-fits.spec.ts
 */

const WIDTHS = [1024, 1280, 1366, 1440, 1536, 1728, 1920];

for (const width of WIDTHS) {
  test(`the header's parts sit side by side at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(process.env.HEADER_PAGE ?? "/");
    const parts = await page.evaluate(() => {
      const header = document.querySelector("header");
      const box = (e: Element | null | undefined) => {
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? { left: r.left, right: r.right } : null;
      };
      const input = header?.querySelector("input");
      const field = box(input?.closest("form") ?? input?.parentElement);
      const links = [...(header?.querySelectorAll('nav[aria-label="Main"] a') ?? [])].map(box).filter(Boolean);
      const menu = box([...(header?.querySelectorAll("button") ?? [])].find((b) => /Menu/.test(b.textContent ?? "")));
      return { field, links, menu, vw: window.innerWidth };
    });
    const firstLink = parts.links[0];
    if (parts.field && firstLink) expect(parts.field.right, "the search field ends before the first link").toBeLessThanOrEqual(firstLink.left);
    for (let i = 1; i < parts.links.length; i++) {
      expect(parts.links[i]!.left, `link ${i + 1} starts after link ${i}`).toBeGreaterThanOrEqual(parts.links[i - 1]!.right - 1);
    }
    expect(parts.menu, "the Menu button shows").toBeTruthy();
    expect(parts.menu!.right, "the Menu button fits the screen").toBeLessThanOrEqual(parts.vw);
  });
}

/**
 * The data pages' left rail keeps the current page's tab inside its own border (Dec 3 2026: the tab reached 12px past
 * it, Overview 20px, and on a wide screen it ran into the page's "On this page" strip).
 */
for (const width of [1280, 1536, 1728]) {
  test(`the rail's current tab stays inside the rail at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(process.env.RAIL_PAGE ?? "/uscis-receipt-blocks");
    const got = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Data sections"]');
      const rail = nav?.parentElement?.getBoundingClientRect();
      const tab = nav?.querySelector('[aria-current="page"]')?.getBoundingClientRect();
      return rail && tab && tab.width > 0 ? { railRight: rail.right, tabRight: tab.right } : null;
    });
    expect(got, "the rail and its current tab show").toBeTruthy();
    expect(got!.tabRight, "the current tab ends at the rail's edge").toBeLessThanOrEqual(got!.railRight + 0.5);
  });
}
