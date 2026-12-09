import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";

import { BoardCaseList } from "@/components/board/BoardCaseList";
import { PwdBoard } from "@/components/board/pwd/PwdBoard";
import { getSocNames } from "@/lib/db/socNames";
import { searchOn } from "@/lib/search/switch";
import { openGraphBase } from "@/lib/openGraphBase";
import { PWD_CASES } from "@/lib/search/presets";

/**
 * The wage request board (/pwd-cases): where DOL is in the PERM wage request line, today's determinations so far,
 * every filing month, each day, the wait, and every request, findable by employer before the PERM exists.
 *
 * WHY THE LIST. Nothing public lists PWD case numbers. The lawyer files the ETA-9141, the applicant hears "the wage
 * request is in", and months later asks how to find the number so they can check it. The same trick that answers that
 * for PERM (employer, title, filing month) works here, because DOL's case-status endpoint serves these and its serial
 * counter puts PWD filings in the windows the nightly prober already walks.
 *
 * ONE SEARCH (Dec 9 2026). The list is the one case search, preset to PERM wage requests (src/lib/search/presets.ts):
 * DOL's daily check (status, pending included, wage never) and DOL's quarterly file (every decided request, with the
 * wage DOL set) as one row per case. It's the board's slot (src/components/board/pwd/PwdBoard.tsx): its box comes
 * first, the board's figures and pictures between it and its pages of requests.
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
// through /api/revalidate-sweep, so the hour only bounds the night. The list itself is fetched by the browser.
export const revalidate = 3600;

export default async function PwdCasesPage() {
  const socNames = await getSocNames("pwd-cases.socNames");
  return (
    <PwdBoard
      cases={(body, { disclosure }) => (
        <BoardCaseList
          preset={PWD_CASES}
          path="/pwd-cases"
          noun="wage request"
          nouns="wage requests"
          between={body}
          fileThrough={disclosure?.latestDecision}
          socNames={socNames}
          paused={!searchOn()}
        />
      )}
    />
  );
}
