"use client";

/**
 * "Share your timeline" on a case's green card tab: the public timeline form (ShareTimeline, the one the timelines
 * pages use) with this case's own answers filled in (src/lib/caseTimelinePrefill.ts). The form opens on a tap, and
 * nothing leaves until the person presses Save; a shared timeline waits for review like any other. Nothing shows for a
 * case with no date past PERM.
 */

import { useMemo, useState } from "react";
import { UsersThreeIcon } from "@phosphor-icons/react";

import { ShareTimeline } from "@/components/community/ShareTimeline";
import { Button } from "@/components/ui/button";
import { timelineFromCase, type CaseForTimeline } from "@/lib/caseTimelinePrefill";
import { easternDay } from "@/lib/time";

export function CaseTimelineShare({ caseData }: { caseData: CaseForTimeline }) {
  const prefill = useMemo(() => timelineFromCase(caseData, easternDay()), [caseData]);
  const [open, setOpen] = useState(false);
  const dated = Object.keys(prefill).some((k) => k.endsWith("On"));
  if (!dated) return null;
  return (
    <section aria-labelledby="case-share-timeline-title" className="detail-card">
      <div className="detail-card-head ch-muted">
        <h2 id="case-share-timeline-title" className="flex items-center gap-1.5">
          <UsersThreeIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Share your timeline
        </h2>
      </div>
      <div className="space-y-3 p-4 text-base">
        <p>
          Add this case&rsquo;s steps to the green card timelines people compare their waits with. We&rsquo;ve filled
          in its dates. Nothing is sent until you press Save, and a person reads each timeline before it counts.
        </p>{" "}
        {open ? (
          <ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" prefill={prefill} />
        ) : (
          <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
            Share this case&rsquo;s timeline
          </Button>
        )}
      </div>
    </section>
  );
}
