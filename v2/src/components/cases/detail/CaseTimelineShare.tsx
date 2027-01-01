"use client";

/**
 * "Share your timeline" on a case's green card tab: the public timeline form (ShareTimeline, the one the timelines
 * pages use) with this case's own answers filled in (src/lib/caseTimelinePrefill.ts). The form opens on a tap, and
 * nothing leaves until the person presses Save; a shared timeline is checked like any other. "Make a picture"
 * draws the case's own dates as a picture per form at once, with nothing shared (Nov 29 2026). The form shows only the
 * case's own road (timelineRoadOf): its path's boxes and its basis's categories. Nothing shows for a case with no
 * date past PERM, or a road the green card timelines don't hold.
 */

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "convex/react";
import { ImageSquareIcon, UsersThreeIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { AccountEvent } from "@convex/lib/communityTimeline";
import { LazyShareTimeline } from "@/components/community/ShareTimelineOnTap";
import { Button } from "@/components/ui/button";
import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { timelineFromCase, timelineRoadOf, typedForTimeline, type CaseForTimeline } from "@/lib/caseTimelinePrefill";
import { easternDay } from "@/lib/time";
import type { LaborDates } from "@/lib/timelineTogether";

// Loaded only when asked for, like the share form's own picture, so the tab doesn't carry the picture code.
const TimelinePicturePanel = dynamic(
  () => import("@/components/community/TimelinePicturePanel").then((m) => m.TimelinePicturePanel),
  { ssr: false, loading: () => <p className="text-base">Drawing your timeline&hellip;</p> },
);

type FormProps = Pick<React.ComponentProps<typeof LazyShareTimeline>, "prefill" | "road">;
const Form = (props: FormProps & { accountUpdates?: readonly AccountEvent[] }) => (
  <LazyShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" {...props} />
);

/** The form for the person's own case, with the updates they typed in on it filled in and what our extension saved for it to offer; read once the form is asked for. */
function OwnForm({ caseId, caseData, prefill, ...props }: FormProps & { caseId: Id<"cases">; caseData: CaseForTimeline }) {
  const updates = useQuery(api.uscisAccountReads.forTimeline, { caseId });
  const { receipts } = useAccountUpdates();
  const filled = useMemo(() => {
    const typed = typedForTimeline(caseData as Record<string, unknown>, receipts);
    return typed.length > 0 ? { ...prefill, accountEvents: typed } : prefill;
  }, [caseData, prefill, receipts]);
  return <Form {...props} prefill={filled} accountUpdates={updates as AccountEvent[] | undefined} />;
}

/**
 * `own`: the person's own road (the waiting side's case page), said to them; otherwise a case they manage. `caseId` goes
 * with `own`: only their own case offers what their own USCIS account showed.
 */
export function CaseTimelineShare({ caseData, own = false, caseId }: { caseData: CaseForTimeline; own?: boolean; caseId?: Id<"cases"> }) {
  const prefill = useMemo(() => timelineFromCase(caseData, easternDay()), [caseData]);
  const road = timelineRoadOf(caseData);
  const [open, setOpen] = useState(false);
  const [picture, setPicture] = useState(false);
  const dated = Object.keys(prefill).some((k) => k.endsWith("On"));
  if (!dated || !road) return null;
  return (
    <section aria-labelledby="case-share-timeline-title" className="detail-card">
      <div className="detail-card-head">
        <h2 id="case-share-timeline-title" className="flex items-center gap-1.5">
          <UsersThreeIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Share your timeline
        </h2>
      </div>
      <div className="space-y-3 p-4 text-base">
        <p>
          {own
            ? "Add your road's dates to the green card timelines people compare their waits with. We've filled them in from your case."
            : "Add this case's steps to the green card timelines people compare their waits with. We've filled in the dates."}{" "}
          Nothing is sent until you press Save, and your timeline shows once our checks are done.
        </p>{" "}
        {picture ? <TimelinePicturePanel form={prefill} labor={caseData as LaborDates} /> : null}{" "}
        {open ? (
          own && caseId ? <OwnForm caseId={caseId} caseData={caseData} prefill={prefill} road={road} /> : <Form prefill={prefill} road={road} />
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
              {own ? "Share my timeline" : "Share this case\u2019s timeline"}
            </Button>{" "}
            {picture ? null : (
              <Button variant="outline" className="min-h-11" onClick={() => setPicture(true)}>
                <ImageSquareIcon size={18} weight="bold" aria-hidden="true" /> Make a picture
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
