"use client";

import { safeFormatDistanceToNow } from "@/lib/utils/date";
import { caseStageVisual } from "@/components/status/caseStageVisual";
import { STAGE_VISUALS } from "@/components/status/stage-visuals";
import type { RecentActivityItem } from "@convex/lib/dashboardTypes";
import { WidgetRow } from "./widget-primitives";
import { CaseWho, hasWho } from "@/components/cases/CaseWho";
import { caseTitle } from "@convex/lib/caseLabel";
import { formatAsOfShort } from "@/lib/dolFormat";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One recent change: the case and whose it is, the last step its dates hold (on its own line, in ink: it's the news),
 * then its stage and DOL's word. On the right, when it changed, and that it was added while nothing on it has changed.
 */
export default function RecentActivityCard({ activity }: { activity: RecentActivityItem }) {
  const stage = STAGE_VISUALS[activity.caseStatus] ? caseStageVisual(activity).label : undefined;
  const dol = activity.liveStatus ? `DOL: ${activity.liveStatus}` : null;
  const last = activity.lastStep;
  return (
    <WidgetRow
      split
      href={`/cases/${activity.id}`}
      title={activity.ownTitle ?? caseTitle(activity)}
      sub={hasWho(activity) ? <CaseWho c={activity} /> : null}
      detail={
        <>
          {last ? <span className="block text-foreground">{keepWhole(`Last step: ${last.label}, ${formatAsOfShort(last.date) ?? last.date}`)}</span> : null}{" "}
          <span className="block">{keepWhole([stage, dol].filter(Boolean).join(", "))}</span>
        </>
      }
      aside={activity.action}
      asideDetail={
        <time dateTime={new Date(activity.timestamp).toISOString()} data-testid="activity-timestamp">
          {safeFormatDistanceToNow(activity.timestamp)}
        </time>
      }
    />
  );
}
