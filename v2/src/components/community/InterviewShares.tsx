import { Fragment } from "react";

import { SplitBar } from "@/components/data/FigureVisual";
import { formatInt } from "@/lib/format";
import type { InterviewShare } from "@/lib/reportedSummary";

/** One group's count, or none yet; `group` is how a sentence names it, "employment-based". */
export interface InterviewGroup {
  group: string;
  share: InterviewShare | null | undefined;
}

/** "Of the 788 employment-based green cards whose reports say how the interview went, 312 came without one." */
export function interviewShareLine(group: string, { answered, waived }: InterviewShare, at?: string): string {
  const without = waived === 0 ? "none" : waived === answered ? "every one" : formatInt(waived);
  return `Of the ${formatInt(answered)} ${group} green cards ${at ? `at ${at} ` : ""}whose reports say how the interview went, ${without} came without one.`;
}

/**
 * How many green cards came without an interview, a sentence and its bar for each group, counted over every report that
 * says (scripts/lib_reported_summary.py interview_share). `at` names one field office. Draws nothing until a group has a figure.
 */
export function InterviewShares({ groups, at, className }: { groups: readonly InterviewGroup[]; at?: string; className?: string }) {
  const known = groups.flatMap(({ group, share }) => (share ? [{ share, line: interviewShareLine(group, share, at) }] : []));
  if (known.length === 0) return null;
  return (
    <div className={className}>
      {known.map(({ share, line }) => (
        <Fragment key={line}>
          {" "}
          <div className="mt-4 max-w-3xl first:mt-0">
            <p className="text-base leading-relaxed">{line}</p>{" "}
            <SplitBar
              parts={[
                { value: share.waived, tone: "info" },
                { value: share.answered - share.waived, tone: "none" },
              ]}
              label={`${formatInt(share.waived)} of ${formatInt(share.answered)} without an interview`}
              className="mt-2 max-w-md"
            />
          </div>
        </Fragment>
      ))}{" "}
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Self-reported. People may be likelier to post about a waived interview than about one that was held.
      </p>
    </div>
  );
}
