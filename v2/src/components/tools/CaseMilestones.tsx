"use client";

import { Fragment, useEffect, useState } from "react";

import { PageSection } from "@/components/data/PageSection";
import { ShareTimeline } from "@/components/community/ShareTimeline";
import { canShare } from "@/components/community/timelineClient";
import { PERM_CASE } from "@/lib/communityTimeline";
import { convexSiteUrl } from "@/lib/convexSite";
import { keepWhole } from "@/components/ui/keep-whole";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";

/**
 * The case's timeline after PERM: what people report, and the share form (ShareTimeline, the one every timeline is
 * shared through) tied to this case. It also counts the reports made through the older one-milestone form.
 *
 * WHAT IS CHECKED AND WHAT IS NOT is said above the form, not under it: the
 * PERM dates come from DOL's record by case number and are never typed here;
 * everything after PERM has no public per-case source and is self-reported.
 *
 * The `#timeline` anchor is what the "certified" alert email links to, and it
 * opens the form.
 */

/** A PERM case's road: employment-based, its path not yet known, only the PERM categories. */
const PERM_ROAD: TimelineRoad = { route: null, basis: "employment", perm: true };

interface Summary {
  timelines: number;
  stops: { id: string; label: string; count: number }[];
  /** Fewer than three people have added dates; the server sent no counts. Absent from an older backend. */
  withheld?: boolean;
}
export function CaseMilestones({ caseNumber, className }: { caseNumber: string; className?: string }) {
  const valid = PERM_CASE.test(caseNumber);
  const [summary, setSummary] = useState<Summary | null>(null);

  const summaryUrl = valid ? convexSiteUrl(`/timeline/summary?case=${encodeURIComponent(caseNumber)}`) : null;

  const loadSummary = (fresh = false) => {
    if (!summaryUrl) return;
    fetch(summaryUrl, fresh ? { cache: "no-store" } : undefined)
      .then((r) => (r.ok ? r.json() : null))
      .then((s: Summary | null) => {
        if (s) setSummary(s);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!valid) return;
    loadSummary();
    // Runs once per case: the summary URL is derived from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseNumber, valid]);

  if (!valid) return null;
  if (!canShare()) return null;

  const stops = summary?.stops ?? [];

  const shown = stops.filter((st) => st.count > 0);

  return (
    <PageSection
      id="timeline"
      title="After PERM"
      className={className}
      lede="USCIS doesn't publish the I-140 or the I-485 case by case, so this part comes from the people waiting. Their dates are self-reported. The PERM dates come from DOL's own record."
    >
      {summary ? (
        <p className="text-base leading-relaxed text-soft">
          {shown.length > 0 ? (
            <>
              Reported for this case:{" "}
              {shown.map((st, i) => (
                <Fragment key={st.id}>
                  {i > 0 ? ", " : ""}
                  <b className="font-semibold text-foreground">{keepWhole(st.label)}</b> ({st.count})
                </Fragment>
              ))}
              .
            </>
          ) : summary.withheld ? (
            // One case is one person's filing, so a handful of reports would be their own progress.
            "Dates people add for this case show here once three have added them."
          ) : (
            "Nobody has added dates for this case yet."
          )}
        </p>
      ) : null}{" "}
      <ShareTimeline
        id="timeline-share"
        opensOn="timeline"
        caseNumber={caseNumber}
        road={PERM_ROAD}
        sharePath="/green-card-timelines"
        shareLabel="the green card timelines"
        onSaved={() => loadSummary(true)}
        className="mt-4"
      />
    </PageSection>
  );
}
