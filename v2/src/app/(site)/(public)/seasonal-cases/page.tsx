import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";

import { BoardCaseList } from "@/components/board/BoardCaseList";
import { SeasonalBoard } from "@/components/board/seasonal/SeasonalBoard";
import { getSocNames } from "@/lib/db/socNames";
import { searchOn } from "@/lib/search/switch";
import { openGraphBase } from "@/lib/openGraphBase";
import { SEASONAL_CASES } from "@/lib/search/presets";

/**
 * The seasonal and CNMI work board (/seasonal-cases): H-2A, H-2B and CW-1 on one page, with a picker for one program
 * or all three. Where DOL is in the wage request line, what it decided on its newest working day, every filing month,
 * each day, the wait, each form and what DOL decides, and every filing, findable by employer as DOL confirms them.
 *
 * FLAG serves these forms from the same counter as PERM, PWD and LCA: H-2A applications (`H-300-`, ETA-9142A) and job
 * orders (`JO-A-300-`), H-2B applications (`H-400-`, ETA-9142B) and the prevailing wage requests filed for H-2B jobs
 * (`P-400-`), and the CW-1 application (`C-500-`) and wage request (`P-500-`), the Northern Mariana Islands' program.
 * The list is the one case search preset to the three programs (Dec 9 2026, src/lib/search/presets.ts), the board's
 * slot (src/components/board/seasonal/SeasonalBoard.tsx): its box comes first, the board's picker, figures and
 * pictures between it and its pages of filings. The picker's `?program=` is the board's own, and a search keeps it.
 */

const TITLE = "H-2A, H-2B and CW-1 Case Search";
const DESCRIPTION =
  "Where DOL is with H-2A, H-2B and CW-1 filings: its newest day's decisions, every filing month, the wait, and any filing by employer with DOL's status.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/seasonal-cases" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/seasonal-cases",
  },
}, "seasonal-cases");

// An hour: the board carries DOL's newest day, and every pass of our check expires it through /api/revalidate-sweep,
// so the hour only bounds the night. The list itself is fetched by the browser.
export const revalidate = 3600;

export default async function SeasonalCasesPage() {
  const socNames = await getSocNames("seasonal-cases.socNames");
  return (
    <SeasonalBoard
      cases={(body) => (
        <BoardCaseList
          preset={SEASONAL_CASES}
          path="/seasonal-cases"
          noun="H-2A, H-2B or CW-1 filing"
          nouns="H-2A, H-2B and CW-1 filings"
          between={body}
          socNames={socNames}
          paused={!searchOn()}
        />
      )}
    />
  );
}
