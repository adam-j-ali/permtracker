import { SplitBar } from "@/components/data/FigureVisual";
import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole } from "@/components/ui/keep-whole";
import { HOW_SURE, waitSentences, type WaitFigure } from "@/lib/stepTimes";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Who isn't in a step's figure, drawn and said: a bar of the finished against the still waiting, the sentence, and how
 * sure it is under a fold. Nothing where too few are waiting to count.
 */
export function StillWaiting({ s, span, className }: { s: WaitFigure; /** How a wait is said; in days unless the part around it says months. */ span?: (days: number) => string; className?: string }) {
  const { waiting } = waitSentences(s, span);
  if (!waiting || !s.open) return null;
  return (
    <div data-still-waiting="" className={cn("space-y-1.5", className)}>
      {s.median === null ? null : (
        <SplitBar
          parts={[
            { value: s.n, tone: "good" },
            { value: s.open, tone: "wait" },
          ]}
          label={`${formatInt(s.n)} finished, ${formatInt(s.open)} still waiting`}
        />
      )}{" "}
      <p>
        <KeepWhole>{waiting}</KeepWhole>
      </p>{" "}
      <FinePrint summary="How sure is this?">
        <p>
          <KeepWhole>{HOW_SURE}</KeepWhole>
        </p>
      </FinePrint>
    </div>
  );
}
