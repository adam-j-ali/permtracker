"use client";

import { Fragment } from "react";

import { SplitBar } from "@/components/data/FigureVisual";
import { SpanBoxes } from "@/components/ui/time-frame";
import { useStoredFrame } from "@/components/community/useStoredFrame";
import { formatInt } from "@/lib/format";
import type { Frames, InterviewShare } from "@/lib/reportedSummary";
import { STANDING_FRAME, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";

/** One group's count, or none yet; `group` is how a sentence names it, "employment-based". */
export interface InterviewGroup {
  group: string;
  share: InterviewShare | null | undefined;
  /** `share` over the other time frames a reader can pick. */
  frames?: Frames<InterviewShare | null>;
}

/** "Of 788 reported employment-based green cards approved in the last 12 months, 312 came without an interview." */
export function interviewShareLine(group: string, { answered, waived }: InterviewShare, at?: string, time: TimeFrame = STANDING_FRAME): string {
  const without = waived === 0 ? "none" : waived === answered ? "every one" : formatInt(waived);
  return `Of ${formatInt(answered)} reported ${group} green cards approved ${at ? `at ${at} ` : ""}${timeFrameWords(time)}, ${without} came without an interview.`;
}

/**
 * How many green cards of a time frame (the last year until another is picked) came without an interview, a sentence and
 * its bar for each group, counted over the reports that say (scripts/lib_reported_summary.py interview_share). `at` names
 * one field office. Draws nothing until a group has a figure in some frame.
 */
export function InterviewShares({ groups, at, className }: { groups: readonly InterviewGroup[]; at?: string; className?: string }) {
  const frame = useStoredFrame();
  const held = groups.filter((g) => [g.share, ...Object.values(g.frames ?? {})].some(Boolean));
  if (held.length === 0) return null;
  const known = held.flatMap(({ group, share, frames }) => {
    const got = frame.of(share, frames);
    return got ? [{ share: got, line: interviewShareLine(group, got, at, frame.time) }] : [];
  });
  return (
    <div className={className}>
      {held.some((g) => g.frames) ? <SpanBoxes value={frame.time} onChange={frame.setTime} /> : null}{" "}
      {known.length === 0 ? <p className="mt-4 text-base text-muted-foreground">{"Too few reports in that time for a figure."}</p> : null}{" "}
      {known.map(({ share, line }) => (
        <Fragment key={line}>
          {" "}
          <div className="mt-4 max-w-3xl">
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
