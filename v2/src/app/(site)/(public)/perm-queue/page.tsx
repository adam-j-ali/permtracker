import Link from "next/link";
import { CitedBy } from "@/components/press/CitedBy";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { CaseNextStep } from "@/components/tools/CaseNextStep";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import ShareButtons from "@/components/content/ShareButtons";
import { QUEUE_TITLE, dolNow, queuePageHead } from "@/lib/dolNow";
import { getPermLine } from "@/lib/db/permLine";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { softFail } from "@/lib/softRead";
import { openGraphBase } from "@/lib/openGraphBase";
import { MIRROR_COMPLETE } from "@/lib/liveQueueGate";
import { PermBoard } from "@/components/board/perm/PermBoard";
import { SectionNext } from "@/components/board/perm/BoardParts";
import { DecisionsSection } from "@/components/board/perm/DecisionsSection";
import { FilingsSection } from "@/components/board/perm/FilingsSection";
import { GuidesFor } from "@/components/content/GuidesFor";

// NOT "PERM Queue, Live": these are the statuses the last sweep saw rather
// than a live reading, and the title is the loudest place the page could
// claim otherwise.
// The one name (PERM backlog) and the search people make most for this answer (PERM processing times), with DOL's
// figure (queuePageHead): read with the page, so a sweep that refreshes the page refreshes it too.
export async function generateMetadata(): Promise<Metadata> {
  const now = dolNow(
    await getProcessingTimes().catch(softFail("perm-queue/page.metadata.getProcessingTimes", null)),
    await getPermLine().catch(softFail("perm-queue/page.metadata.getPermLine", null)),
  );
  const { title, description } = queuePageHead(now);
  return withSocialCard({
    title,
    description,
    alternates: { canonical: "/perm-queue" },
    ...(MIRROR_COMPLETE ? {} : { robots: { index: false, follow: true } }),
    // A shared link keeps the plain words: a platform's saved copy would show an old figure for weeks.
    openGraph: {
      ...openGraphBase,
      title: `${QUEUE_TITLE} | PERM Tracker`,
      description: queuePageHead(dolNow(null)).description,
      url: "/perm-queue",
    },
  }, "perm-queue");
}

// An hour, the window the daily page had: the board carries today's decisions, and every pass of DOL's record
// (each quarter hour in the daytime) expires it through /api/revalidate-sweep, so the hour only bounds the night.
export const revalidate = 3600;

export default async function PermQueuePage() {
  return (
    <PermBoard
      folded
      caseBox={<UniversalCaseBox className="max-w-2xl" source="perm-queue" flatFinder />}
      end={
        <>
          {/* The stories that used these figures sit just under the board's sources. */}
          <CitedBy path="/perm-queue" />{" "}
          <p className="mt-6">
            <Link
              href="/guides/reading-the-perm-data#how-much-is-still-waiting-and-how-fast-dol-is-clearing-it"
              className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4"
            >
              How to read the count of PERM cases still waiting
            </Link>
          </p>{" "}
          <div className="mt-8">
            <ShareButtons title="PERM backlog and processing times" url="/perm-queue" />
          </div>{" "}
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
          <GuidesFor page="/perm-queue" skip={["reading-the-perm-data"]} />{" "}
        </>
      }
    />
  );
}
