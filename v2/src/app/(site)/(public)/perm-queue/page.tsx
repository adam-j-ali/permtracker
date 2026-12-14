import { CitedBy } from "@/components/press/CitedBy";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { CaseNextStep } from "@/components/tools/CaseNextStep";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { MIRROR_COMPLETE } from "@/lib/liveQueueGate";
import { PermBoard } from "@/components/board/perm/PermBoard";
import { SectionNext } from "@/components/board/perm/BoardParts";
import { DecisionsSection } from "@/components/board/perm/DecisionsSection";
import { FilingsSection } from "@/components/board/perm/FilingsSection";

// NOT "PERM Queue, Live": these are the statuses the last sweep saw rather
// than a live reading, and the title is the loudest place the page could
// claim otherwise.
// The one name (PERM backlog) and the search people make most for this answer (PERM processing times).
const TITLE = "PERM Backlog and Processing Times";
const DESCRIPTION =
  "Where DOL is in the PERM backlog, today's decisions so far, every filing month, decisions and filings by day, and how long PERM takes, from DOL's records.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-queue" },
  ...(MIRROR_COMPLETE ? {} : { robots: { index: false, follow: true } }),
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-queue",
  },
}, "perm-queue");

// An hour, the window the daily page had: the board carries today's decisions, and every pass of DOL's record
// (each quarter hour in the daytime) expires it through /api/revalidate-sweep, so the hour only bounds the night.
export const revalidate = 3600;

export default async function PermQueuePage() {
  return (
    <PermBoard
      caseBox={<UniversalCaseBox className="max-w-2xl" source="perm-queue" flatFinder />}
      end={
        <>
          {/* The stories that used these figures sit just under the board's sources. */}
          <CitedBy path="/perm-queue" />{" "}
          <CaseNextStep question="Where's your own case in this queue?" source="perm-queue-end" className="mt-12 max-w-2xl" />
        </>
      }
      decisions={
        <>
          {/* Every decision, day by day and over the years (once /perm-decision-activity). */}
          <DecisionsSection />{" "}
          <SectionNext
            label="Next steps for the decisions"
            steps={[
              { href: "/perm-case-alerts", label: "Email me the day my case is decided" },
              { href: "#month-alert", label: "Email me when DOL reaches my month" },
            ]}
          />{" "}
        </>
      }
      filings={
        <>
          {/* How many were filed each day, every program (once /filings-by-day). */}
          <FilingsSection />{" "}
          <SectionNext
            label="Next steps for the filings"
            steps={[
              { href: "/perm-case-alerts", label: "Follow a case you've filed" },
              { href: "/pwd-cases", label: "Wage requests waiting at DOL" },
            ]}
          />{" "}
        </>
      }
    />
  );
}
