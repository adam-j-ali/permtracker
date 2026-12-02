import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";

import { PwdBoard } from "@/components/board/pwd/PwdBoard";
import { FlagCaseBrowser, PWD_PROGRAM } from "@/components/tools/FlagCaseBrowser";
import { openGraphBase } from "@/lib/openGraphBase";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";

/**
 * The wage request board (/pwd-cases): where DOL is in the PERM wage request line, today's determinations so far,
 * every filing month, each day, the wait, and every request, findable by employer before the PERM exists.
 *
 * WHY THE LIST. Nothing public lists PWD case numbers. The lawyer files the ETA-9141, the applicant hears "the wage
 * request is in", and months later asks how to find the number so they can check it. The same trick that answers that
 * for PERM (employer, title, filing month) works here, because DOL's case-status endpoint serves these and its serial
 * counter puts PWD filings in the windows the nightly prober already walks.
 *
 * TWO HALVES, ONE SEARCH. The live table (DOL's daily check) holds what the prober has confirmed: status, pending
 * included, wage never. DOL's quarterly disclosure file holds every decided request with the wage DOL set, through the
 * last published quarter. The list merges them, one row per case. It's the board's slot (src/components/board/pwd/
 * PwdBoard.tsx): its search comes first, the board's figures and pictures between it and its pages of requests.
 */

const TITLE = "PWD Case Search and Status Tracking";
const DESCRIPTION =
  "Where DOL is in the prevailing wage line, today's determinations, every filing month, and any wage request (ETA-9141) by employer, with the wage DOL set.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/pwd-cases" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/pwd-cases",
  },
}, "pwd-cases");

// An hour: the board carries today's determinations, and every pass of our check (hourly in the daytime) expires it
// through /api/revalidate-sweep, so the hour only bounds the night. The lists themselves are fetched by the browser.
export const revalidate = 3600;

export default async function PwdCasesPage() {
  return (
    <PwdBoard
      cases={(body, { summary, disclosure }) => (
        <SearchParamsBoundary>
          <FlagCaseBrowser summary={summary} disclosure={disclosure} program={PWD_PROGRAM} between={body} />
        </SearchParamsBoundary>
      )}
    />
  );
}
