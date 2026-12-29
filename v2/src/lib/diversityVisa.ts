/**
 * The diversity visa program's standing, each line from the State Department's or USCIS's own page, and the fiscal-year
 * window of its issued-visa figures. Read the pages again before changing a status.
 */

import { longDate, shiftMonth } from "@convex/lib/months";

export const DV_READ_DAY = "2026-12-29";
export const DV_READ = longDate(DV_READ_DAY)!;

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

/** Where the program stands, in the page's first sentence. */
export const DV_ANSWER = "No new registration is open. State paused all diversity visa issuances on August 31, 2026, and DV-2026 ended September 30, 2026.";

/** The page's questions. */
export const DV_FAQS = [
  {
    q: "Is the diversity visa lottery paused?",
    a: "Visa issuance is. State's update of August 31, 2026 says it has paused all visa issuances to diversity immigrant visa applicants, with no exceptions. Applicants may still submit applications and attend interviews, but no diversity visas will be issued. Visas already issued aren't revoked.",
  },
  {
    q: "Is DV-2027 registration open?",
    a: `State's instructions page still lists DV-2026 as the newest program, read ${DV_READ}. It lists no DV-2027 registration and no instructions for one.`,
  },
  {
    q: "When does DV-2028 registration open?",
    a: `State has announced no DV-2028 registration (its instructions page, read ${DV_READ}).`,
  },
  {
    q: "Is my DV number current?",
    a: `No diversity visas are being issued, and the January 2027 visa bulletin has no diversity section, so there is no cutoff to check (read ${DV_READ}).`,
  },
  {
    q: "Is DV-2026 over?",
    a: "Yes. Its visas had to be issued by September 30, 2026.",
  },
  {
    q: "Can I still adjust status with a diversity visa inside the United States?",
    a: "USCIS says the court in Medani v. Trump temporarily set aside its hold on diversity adjustment applications on August 28, 2026. The DV-2026 year ended September 30, 2026 and visas can't be carried over to the next.",
  },
];

/** The newest federal fiscal year (October to September) with all twelve months at or before `newest`, "2026-02". */
export function lastFullFiscalYear(newest: string): { fy: number; from: string; to: string } {
  const year = Number(newest.slice(0, 4));
  const fy = Number(newest.slice(5, 7)) >= 9 ? year : year - 1;
  const to = `${fy}-09`;
  return { fy, from: shiftMonth(to, -11), to };
}
