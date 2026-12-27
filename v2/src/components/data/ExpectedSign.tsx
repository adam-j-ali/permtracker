import type { Icon } from "@phosphor-icons/react";
import { BellRingingIcon, CalendarDotsIcon, ClockClockwiseIcon } from "@phosphor-icons/react/ssr";

import { expectedStage, STAGE_WORDS, stageDetail, type ExpectedStage, type ExpectedWindow } from "@convex/lib/expectedStage";
import { cn } from "@/lib/utils";

const LOOK: Record<ExpectedStage, { Icon: Icon; paint: string }> = {
  soon: { Icon: CalendarDotsIcon, paint: "border-data-warn-ink bg-[var(--chart-waiting)] text-foreground" },
  "any-day": { Icon: BellRingingIcon, paint: "border-foreground bg-primary text-primary-foreground" },
  late: { Icon: ClockClockwiseIcon, paint: "border-data-warn-ink bg-card text-data-warn-ink" },
};

/** The wait's own colour on a bar, a line or a ring, by how near its end is: it deepens, turns lime, then the warning colour. */
const STAGE_FILL: Record<ExpectedStage | "far", string> = {
  far: "var(--chart-waiting)",
  soon: "var(--chart-yellow)",
  "any-day": "var(--primary)",
  late: "var(--data-warn)",
};
export const stageFill = (stage: ExpectedStage | null): string => STAGE_FILL[stage ?? "far"];

/** The stage's words with their picture and colour. `words` are the page's own where the day isn't one case's. */
export function StageTag({ stage, words = STAGE_WORDS[stage], className }: { stage: ExpectedStage; words?: string; className?: string }) {
  const { Icon, paint } = LOOK[stage];
  return (
    <span data-expected={stage} className={cn("inline-flex w-fit items-center gap-1.5 border-2 px-2 py-0.5 text-base font-semibold leading-snug text-balance", paint, className)}>
      <Icon weight="fill" aria-hidden="true" className="size-5 shrink-0" />
      {words}
    </span>
  );
}

/**
 * How near a case is to its likely day (convex/lib/expectedStage.ts), beside that day wherever one is shown: the tag,
 * and how many days off it is. Nothing while the day is far, or when there's none.
 */
export function ExpectedSign({ w, today, stage = expectedStage(w, today), className }: {
  /** The likely days; null with none to name. */
  w: ExpectedWindow | null;
  today: string;
  /** The stage where there's no window to read it from: a case DOL's line has passed. */
  stage?: ExpectedStage | null;
  className?: string;
}) {
  if (!stage) return null;
  const detail = w ? stageDetail(w, today) : null;
  return (
    <span className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base", className)}>
      <StageTag stage={stage} /> {detail ? <span>{detail}</span> : null}
    </span>
  );
}
