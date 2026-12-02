import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";

import { LcaBoard } from "@/components/board/lca/LcaBoard";
import { FlagCaseBrowser, LCA_PROGRAM } from "@/components/tools/FlagCaseBrowser";
import { openGraphBase } from "@/lib/openGraphBase";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";

/**
 * The H-1B LCA board (/lca-cases): where DOL is in the LCA line, today's decisions, every filing month, each day, the
 * wait, and every labor condition application, findable by employer as DOL confirms them.
 *
 * Same source and same machinery as the wage-request search. An LCA is the H-1B (and H-1B1, E-3) wage attestation the
 * employer files with DOL before the USCIS petition; DOL has seven working days to certify one. The number is on the
 * certified LCA the employer must give the worker, but plenty never see it, and nothing public lists them. The list
 * is the board's slot (src/components/board/lca/LcaBoard.tsx): its search comes first, the board's figures and
 * pictures between it and its pages of LCAs.
 */

const TITLE = "LCA Case Search and Status Tracking";
const DESCRIPTION =
  "Where DOL is in the H-1B LCA line, today's certifications, every filing month, and any labor condition application (ETA-9035) by employer, with its status and the wage offered.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/lca-cases" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/lca-cases",
  },
}, "lca-cases");

// An hour: the board carries today's certifications, and every pass of our check expires it through
// /api/revalidate-sweep, so the hour only bounds the night. The lists themselves are fetched by the browser.
export const revalidate = 3600;

export default async function LcaCasesPage() {
  return (
    <LcaBoard
      cases={(body, { summary, disclosure }) => (
        <SearchParamsBoundary>
          <FlagCaseBrowser summary={summary} disclosure={disclosure} program={LCA_PROGRAM} between={body} />
        </SearchParamsBoundary>
      )}
    />
  );
}
