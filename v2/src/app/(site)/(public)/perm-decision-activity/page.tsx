/**
 * PERM decisions over time: the record behind the PERM board's decisions section (Dec 2026).
 *
 * The board (/perm-queue#decisions) carries the days, weeks, months and years against a year earlier, the pace, and
 * PERM beside wage determinations. This page is its drill-down, the way each filing month and each day has a page of
 * its own: every case DOL moved on any day or range, and the whole record since FY2008. It stays apart for its
 * weight: on the board it took the page past 1.5 MB of HTML (src/components/board/perm/DecisionsSection.tsx).
 */

import type { Metadata } from "next";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { IntentLink } from "@/components/ui/intent-link";

import { DecisionsSection } from "@/components/board/perm/DecisionsSection";
import { DECISIONS_DATASETS } from "@/components/board/perm/datasets";
import { StepBothSources } from "@/components/community/StepBothSources";
import { GuidesFor } from "@/components/content/GuidesFor";
import { DataProvenance } from "@/components/data/DataProvenance";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { GuideNext } from "@/components/content/GuideNext";
import { PagePicture } from "@/components/ui/page-picture";

const TITLE = "PERM Decisions Over Time";
const DESCRIPTION =
  "Every PERM case DOL moved on any day, and its decisions week by week since 2007: what happened to the cases and the busiest days.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/perm-decision-activity" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/perm-decision-activity" },
  },
  "perm-decision-activity",
);

// SIX HOURS: each pass of DOL's record expires the page (/api/revalidate-sweep), so the window is only the backstop.
export const revalidate = 21600;

export default function DecisionActivityPage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="bars" />{" "}
        <h1 className={PAGE_TITLE}>PERM decisions over time</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Every case DOL moved on any day, and every PERM decision since 2007, counted by week.
        </p>{" "}
        <p className="mt-3 text-base">
          <IntentLink href="/perm-queue#decisions" className="link inline-flex min-h-11 items-center font-semibold">
            Today&apos;s decisions, and each day, week, month and year against a year earlier
          </IntentLink>
        </p>
      </header>{" "}
      <DecisionsSection part="record" afterChart={<StageClosingBox stage="perm" source="perm-decision-activity" className="mt-8 max-w-5xl" />} />{" "}
      <StepBothSources here="/perm-decision-activity" groups={["perm"]} foldOnPhone />{" "}
      <GuideNext slug="dol-average-vs-your-wait">{"Why DOL's average wait isn't your wait"}</GuideNext>{" "}
      <GuidesFor page="/perm-decision-activity" />{" "}
      <DataProvenance
        datasets={DECISIONS_DATASETS}
        limits="A busy or quiet day doesn't say how fast your own case will move, and a day's mix of outcomes isn't your chance of certification."
      />
    </div>
  );
}
