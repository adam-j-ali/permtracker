"use client";

import { safeFormatDistanceToNow } from "@/lib/utils/date";
import { STAGE_VISUALS, caseStageVisual } from "@/components/status/stage-visuals";
import type { RecentActivityItem } from "@convex/lib/dashboardTypes";
import { WidgetRow } from "./widget-primitives";
import { CaseWho, hasWho } from "@/components/cases/CaseWho";
import { caseTitle } from "@convex/lib/caseLabel";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One recent change: the case and whose it is, what changed when that's known (on its own line, in ink: it's the news),
 * then its stage and DOL's word, and when.
 */
export default function RecentActivityCard({ activity }: { activity: RecentActivityItem }) {
  const stage = STAGE_VISUALS[activity.caseStatus] ? caseStageVisual(activity).label : undefined;
  const dol = activity.liveStatus ? `DOL: ${activity.liveStatus}` : null;
  return (
    <WidgetRow
      href={`/cases/${activity.id}`}
      title={activity.ownTitle ?? caseTitle(activity)}
      sub={hasWho(activity) ? <CaseWho c={activity} /> : null}
      detail={
        <>
          {activity.action ? <span className="block text-foreground">{keepWhole(activity.action)}</span> : null}{" "}
          <span className="block">{keepWhole([stage, dol].filter(Boolean).join(", "))}</span>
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
