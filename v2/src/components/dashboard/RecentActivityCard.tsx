"use client";

import { safeFormatDistanceToNow } from "@/lib/utils/date";
import { STAGE_VISUALS, caseStageVisual } from "@/components/status/stage-visuals";
import type { RecentActivityItem } from "@convex/lib/dashboardTypes";
import { WidgetRow } from "./widget-primitives";
import { caseTitle } from "@convex/lib/caseLabel";
import { keepWhole } from "@/components/ui/keep-whole";

/** The word the server sends when it can't say what changed: under "Recent changes" it says nothing, on every row. */
const GENERIC_ACTION = "Updated";

/**
 * One recent change: the case, what changed when that's known (on its own line, in ink: it's the news), then its job,
 * its stage and DOL's word, and when.
 */
export default function RecentActivityCard({ activity }: { activity: RecentActivityItem }) {
  const stage = STAGE_VISUALS[activity.caseStatus] ? caseStageVisual(activity).label : undefined;
  const dol = activity.liveStatus ? `DOL: ${activity.liveStatus}` : null;
  const what = activity.action === GENERIC_ACTION ? null : activity.action;
  return (
    <WidgetRow
      href={`/cases/${activity.id}`}
      title={caseTitle(activity)}
      detail={
        <>
          {what ? <span className="block text-foreground">{keepWhole(what)}</span> : null}{" "}
          <span className="block">{keepWhole([activity.positionTitle, stage, dol].filter(Boolean).join(", "))}</span>
        </>
      }
      asideDetail={
        <time dateTime={new Date(activity.timestamp).toISOString()} data-testid="activity-timestamp">
          {safeFormatDistanceToNow(activity.timestamp)}
        </time>
      }
    />
  );
}
