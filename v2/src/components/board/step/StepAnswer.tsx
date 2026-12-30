import { TrendChip } from "@/components/data/FigureRow";
import { Sparkline } from "@/components/data/Sparkline";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { OfficialHeadline } from "@/lib/db/officialHeadlines";
import { readTrend } from "@/lib/figureTrend";
import { answerOf } from "@/lib/stepAnswer";
import { cn } from "@/lib/utils";

/**
 * A step page's answer as a picture, under its lead: the figure large, what it counts, its recent history as a line
 * with the move in words, and its date and whose figure it is. The same answer the homepage's road gives for this step
 * (answerOf), from the same reader, so the two never differ. Nothing when the step's figure can't be read.
 */
export function StepAnswer({
  step,
  h,
  also,
  beside = false,
  children,
}: {
  step: string;
  h: OfficialHeadline | null | undefined;
  /** One more line under the date: the agency's own figure beside ours, where the page's title carries it. */
  also?: string | null;
  /** The card shares its row with something taller and stretches to it: the line stays under the figure and takes the room. */
  beside?: boolean;
  /** A line of the page's own, under the figures and inside their card. */
  children?: React.ReactNode;
}) {
  if (!h) return null;
  const answer = answerOf(step, h);
  const moved = answer.trend ? readTrend(answer.trend) : null;
  const whose = h.kind === "official" ? "the agency's figure" : "our count";
  return (
    // Laid out by its own width, not the screen's: in a half-width cell the line beside the figure broke the figure in two.
    <div className="object mt-6 flex max-w-xl flex-col @container">
      <div
        className={cn(
          "grid grow grid-cols-1 grid-rows-[auto_1fr] gap-4 p-5 [&>*]:min-w-0 @lg:p-6",
          !beside && "@lg:grid-cols-[minmax(0,1fr)_11rem] @lg:grid-rows-none @lg:items-end",
        )}
      >
      <div>
        <p className="font-mono text-4xl font-bold leading-none tabular-nums sm:text-5xl">{answer.value}</p>{" "}
        <p className="mt-2 text-base leading-snug">
          <KeepWhole>{answer.label}</KeepWhole>
        </p>{" "}
        <p className="mt-1 text-sm text-soft">
          <KeepWhole>{`${h.when}, ${whose}`}</KeepWhole>
        </p>{" "}
        {also ? (
          <p className="mt-1 text-sm text-soft">
            <KeepWhole>{also}</KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      {answer.trend && moved ? (
        <div className="flex flex-col">
          <div className="relative min-h-12 grow">
            <div className="absolute inset-0 [&>.chart-tips]:h-full">
              <Sparkline points={answer.trend.points} label={answer.label} tips={answer.trend.tips} tone={moved.tone} className="h-full" />
            </div>
          </div>{" "}
          <TrendChip trend={{ text: moved.text, dir: moved.dir, tone: moved.tone }} className="mt-2 self-start" />
        </div>
      ) : null}
      </div>
      {children}
    </div>
  );
}
