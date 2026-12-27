import { Fragment } from "react";

import { SplitBar } from "@/components/data/FigureVisual";
import { formatInt } from "@/lib/format";
import type { InterviewShare } from "@/lib/reportedSummary";

/** One group's count, or none yet; `group` is how a sentence names it, "employment-based". */
export interface InterviewGroup {
  group: string;
  share: InterviewShare | null | undefined;
}

/** "Of 788 reported employment-based green cards approved in the last 12 months, 312 came without an interview." */
export function interviewShareLine(group: string, { answered, waived }: InterviewShare, at?: string): string {
  const without = waived === 0 ? "none" : waived === answered ? "every one" : formatInt(waived);
  return `Of ${formatInt(answered)} reported ${group} green cards approved ${at ? `at ${at} ` : ""}in the last 12 months, ${without} came without an interview.`;
}

/**
 * How many of the last year's green cards came without an interview, a sentence and its bar for each group, counted over the
 * reports that say (scripts/lib_reported_summary.py interview_share). `at` names one field office. Draws nothing until a group has a figure.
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
        Only the reports that say how the interview went. People may be likelier to post about a waived interview than about one that was held.
      </p>
    </div>
  );
}
