import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";

import { BoardCaseList } from "@/components/board/BoardCaseList";
import { LcaBoard } from "@/components/board/lca/LcaBoard";
import { getSocNames } from "@/lib/db/socNames";
import { searchOn } from "@/lib/search/switch";
import { openGraphBase } from "@/lib/openGraphBase";
import { LCA_CASES } from "@/lib/search/presets";

/**
 * The H-1B LCA board (/lca-cases): where DOL is in the LCA line, today's decisions, every filing month, each day, the
 * wait, and every labor condition application, findable by employer as DOL confirms them.
 *
 * An LCA is the H-1B (and H-1B1, E-3) wage attestation the employer files with DOL before the USCIS petition; DOL has
 * seven working days to certify one. The number is on the certified LCA the employer must give the worker, but plenty
 * never see it, and nothing public lists them. The list is the one case search preset to LCAs (Dec 9 2026,
 * src/lib/search/presets.ts), the board's slot (src/components/board/lca/LcaBoard.tsx): its box comes first, the
 * board's figures and pictures between it and its pages of LCAs.
 */

const TITLE = "LCA Case Search and Status Tracking";
const DESCRIPTION =
  "Where DOL is in the H-1B LCA line, today's certifications, every filing month, and any LCA (ETA-9035) by employer, with its status and the wage offered.";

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
// /api/revalidate-sweep, so the hour only bounds the night. The list itself is fetched by the browser.
export const revalidate = 3600;

export default async function LcaCasesPage() {
  const socNames = await getSocNames("lca-cases.socNames");
  return (
    <LcaBoard
      cases={(body, { disclosure }) => (
        <BoardCaseList
          preset={LCA_CASES}
          path="/lca-cases"
          noun="LCA"
          nouns="LCAs"
          between={body}
          fileThrough={disclosure?.latestDecision}
          socNames={socNames}
          paused={!searchOn()}
        />
      )}
    />
  );
}
