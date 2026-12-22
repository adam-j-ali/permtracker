/**
 * The pages that print USCIS's employment-based I-485 pending inventory, expired after a load that changed it
 * (`permtracker-uscis i485`). In its own module because a `route.ts` may export handlers only.
 *
 * Derived by following every reader of `i485_inventory` (`getI485*` in `lib/db/publicData`, `getLineSnapshot`,
 * `getLineCounts`) to its page; `route.test.ts` re-derives it from the app tree and the articles, so a page added
 * later can't keep printing last month's inventory (Dec 2 2026: the queue position page showed the October release
 * for hours after the November one was stored, because only the visa bulletin's refresh named it).
 */
export const I485_PAGES = [
  "/tools/i485-queue-position",
  "/tools/eb2-vs-eb3",
  "/visa-bulletin",
  // The guide whose release table and first line are read from the inventory.
  "/guides/i485-inventory-month-by-month",
  // The embeds other sites carry that frame the place-in-line page (every one of them renders the whole page).
  "/embed/i485-position",
  "/embed/priority-date",
  "/embed/visa-bulletin",
] as const;

export const I485_PAGE_FAMILIES = ["/(site)/(public)/visa-bulletin/categories/[line]"] as const;
