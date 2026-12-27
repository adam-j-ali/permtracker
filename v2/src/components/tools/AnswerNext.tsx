import type { ComponentProps, ReactNode } from "react";

import { Gauge } from "@/components/data/Gauge";
import { ExpectedSign, stageFill } from "@/components/data/ExpectedSign";
import { RingFigure } from "@/components/data/RingChart";
import { WatchThisNumber } from "@/components/tools/WatchThisNumber";
import type { EstimateProgress } from "@/lib/estimateProgress";
import type { FlagProgram } from "@/lib/flagCaseNumber";
import { formatInt } from "@/lib/format";
import { expectedStage } from "@convex/lib/expectedStage";

/** Where a pending result's email box is, for a link that lands on it. */
export const WATCH_ANCHOR = "watch";

/**
 * When a pending case could be decided, as its answer's opening line (AnswerPanel's `lead`): the day, how far along the
 * case is, how near the day is, and where to see how it's worked out. Every program's result opens with it when a day
 * can be given, or when DOL's line has passed the case and there's only how long it has waited.
 */
export function AnswerDate({
  label = "Likely decided around",
  date,
  progress = null,
  note,
  near,
}: {
  label?: string;
  /** "October 26, 2026". */
  date: ReactNode;
  /**
   * How far along the case is by that date (`estimateProgress`): the days left and the share of the estimated wait
   * already behind it, drawn as a gauge with the days passed inside.
   */
  progress?: EstimateProgress | null;
  /** Under the date: how it's worked out. */
  note?: ReactNode;
  /** The date's window and the page's day, for how near it is. */
  near?: ComponentProps<typeof ExpectedSign>;
}) {
  const stage = near ? (near.stage ?? expectedStage(near.w, near.today)) : null;
  return (
    <>
      <p className="text-sm text-soft">{label}</p>{" "}
      <p className="mt-1 font-heading text-[1.75rem] font-bold leading-tight sm:text-3xl">{date}</p>{" "}
      {near ? <ExpectedSign className="mt-2" {...near} /> : null}{" "}
      {progress ? (
        <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3 sm:gap-x-5">
          {/* Green is the wait behind the case; the wait still ahead takes its stage's colour, yellow while it's far. */}
          <Gauge
            className="max-w-40 shrink-0"
            share={progress.daysPassed / progress.totalDays}
            color="var(--chart-green)"
            rest={stageFill(stage)}
            label={`${progress.daysPassed} of an estimated ${progress.totalDays} days have passed`}
            tip={`${progress.passedPct}% of the estimated wait\n${progress.daysPassed} of ${progress.totalDays} days passed`}
          >
            <RingFigure figure={formatInt(progress.daysPassed)} words={`of ${formatInt(progress.totalDays)} days`} />
          </Gauge>{" "}
          <p className="min-w-0 flex-1 basis-28 pb-0.5 leading-snug">
            {progress.daysLeft === 0 ? (
              <b className="font-heading text-xl font-bold">Estimated for today.</b>
            ) : (
              <>
                <b className="block font-heading text-xl font-bold">{`About ${formatInt(progress.daysLeft)} ${progress.daysLeft === 1 ? "day" : "days"} left`}</b>{" "}
                <span className="text-base text-soft">{`${progress.passedPct}% of the estimated wait has passed`}</span>
              </>
            )}
          </p>
        </div>
      ) : null}{" "}
      {note ? <div className="mt-1 text-sm">{note}</div> : null}
    </>
  );
}

/**
 * The end of a pending case's answer: an email when it moves, and why there's no date when there's none. Every
 * program's result ends its answer with this, so the alert sits in the same place whatever the number.
 */
export function AnswerNext({
  note,
  caseNumber,
  program,
}: {
  /** Why no date can be given. */
  note?: ReactNode;
  caseNumber: string;
  program: FlagProgram;
}) {
  return (
    <div className="mt-6">
      {note ? <div className="mb-6 text-base leading-relaxed text-soft">{note}</div> : null}{" "}
      {/* The ask stands out as the one thing to do here: a tinted band with the action's lime at its edge. On a
          phone it runs the panel's full width. */}
      <div id={WATCH_ANCHOR} className="-mx-5 scroll-mt-24 border-l-4 border-primary bg-tint px-5 py-5 sm:mx-0">
        <WatchThisNumber caseNumber={caseNumber} program={program} variant="inline" />
      </div>
    </div>
  );
}
