import type { ReactNode } from "react";
import { longDate, weekdayName } from "@convex/lib/months";
import { URGENCY_COLOR } from "@/components/cases/DeadlineCountdown";
import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { dayCount } from "@/lib/myCase/roadGlance";
import { getUrgencyLevel } from "@/lib/status/urgency";
import type { WindowUse } from "./case-detail-utils";

/**
 * A filing window as a half ring: the days used of the days given, today among them, with what's left and the last day in
 * words beside it. The used part takes the colour the deadline has everywhere else.
 */
export function WindowGauge({ use, to, className }: { use: WindowUse; /** What the days are for: "to file the I-140". */ to: string; className?: string }): ReactNode {
  const { used, total, left, closes } = use;
  const lastDay = `${weekdayName(closes)}, ${longDate(closes)}`;
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Gauge
          className="w-40 shrink-0"
          share={used / total}
          color={URGENCY_COLOR[getUrgencyLevel(left)]}
          label={`Day ${used} of the ${total} ${to}`}
          tip={`Day ${used} of ${total}\n${left === 0 ? "The last day" : `${dayCount(left)} left`}`}
        >
          <RingFigure figure={String(used)} words={`of ${dayCount(total)}`} />
        </Gauge>{" "}
        <div className="min-w-0 flex-1 basis-28 leading-snug">
          <b className="block font-heading text-xl font-bold">{left === 0 ? "Today is the last day" : `${dayCount(left)} left`}</b>{" "}
          <KeepWhole>{to}</KeepWhole>
        </div>
      </div>{" "}
      <div className="mt-2 text-sm">{left === 0 ? lastDay : `The last day is ${lastDay}`}</div>
    </div>
  );
}
