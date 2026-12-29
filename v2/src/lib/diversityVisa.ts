/**
 * The diversity visa program's standing, each line from the State Department's or USCIS's own page, and the fiscal-year
 * window of its issued-visa figures. Read the pages again before changing a status.
 */

import { shiftMonth } from "@convex/lib/months";

export const DV_READ = "December 29, 2026";

const STATE = "https://travel.state.gov";

export const DV_SOURCES = {
  pause: {
    label: "State's diversity visa update, August 31, 2026",
    href: `${STATE}/en/newsroom/visas/2025/diversity-visa-issuance-updated-guidance.html`,
  },
  instructions: {
    label: "State's diversity visa instructions page",
    href: `${STATE}/content/travel/en/us-visas/immigrate/diversity-visa-program-entry/diversity-visa-instructions.html`,
  },
  bulletin: { label: "State's visa bulletin", href: `${STATE}/content/travel/en/legal/visa-law0/visa-bulletin.html` },
  uscis: {
    label: "USCIS alert, September 4, 2026",
    href: "https://www.uscis.gov/newsroom/alerts/court-order-on-diversity-immigrant-visa-program-hold-policy",
  },
} as const;

/** The newest federal fiscal year (October to September) with all twelve months at or before `newest`, "2026-02". */
export function lastFullFiscalYear(newest: string): { fy: number; from: string; to: string } {
  const year = Number(newest.slice(0, 4));
  const fy = Number(newest.slice(5, 7)) >= 9 ? year : year - 1;
  const to = `${fy}-09`;
  return { fy, from: shiftMonth(to, -11), to };
}
