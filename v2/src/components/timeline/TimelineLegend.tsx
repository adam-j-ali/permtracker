/**
 * TimelineLegend Component
 * Color-coded legend for timeline stages.
 *
 * Stage colors (from FRONTEND_DESIGN_SKILL.md and globals.css):
 * - PWD: #0066FF (Blue)
 * - Recruitment: #9333ea (Purple)
 * - ETA 9089: #ea580c (Orange)
 * - I-140: #16a34a (Green)
 *
 * Features:
 * - Horizontal flex layout (wraps to 2x2 grid on mobile)
 * - Flat stage swatches, framed like the timeline markers
 * - Fixed/sticky footer positioning
 */

"use client";

import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { STAGE_COLORS as SHARED_STAGE_COLORS, WORK_VISA_STAGE_NAME, type Stage } from "@/lib/timeline/types";

interface StageColor {
  name: string;
  /** Stage colour (from the shared map) */
  primary: string;
}

/** Each step's name in the legend. */
const STAGE_NAMES: Partial<Record<Stage, string>> = {
  pwd: "PWD",
  recruitment: "Recruitment",
  eta9089: "ETA 9089",
  i130: "I-130",
  i140: "I-140",
  i485: "I-485",
  consular: "Consular processing",
  workVisa: WORK_VISA_STAGE_NAME,
  other: "Other cases",
};

/** PERM's four, the legend a page names when it doesn't say which steps it draws. */
const PERM_STAGES: readonly Stage[] = ["pwd", "recruitment", "eta9089", "i140"];

const colorsFor = (stages: readonly Stage[], petition?: string): StageColor[] =>
  stages.flatMap((s) => (STAGE_NAMES[s] ? [{ name: s === "i140" && petition ? petition : STAGE_NAMES[s]!, primary: SHARED_STAGE_COLORS[s] }] : []));

interface TimelineLegendProps {
  /** Additional className for the container */
  className?: string;
  /** Whether the legend is sticky at the bottom */
  sticky?: boolean;
  /** The steps the timeline draws, in its order; PERM's four when left out. */
  stages?: readonly Stage[];
  /** The petition's own form where it isn't the I-140: an EB-4's I-360, an EB-5's I-526. */
  petition?: string;
}

export function TimelineLegend({ className = "", sticky = false, stages = PERM_STAGES, petition }: TimelineLegendProps) {
  return (
    <div
      className={`
        ${sticky ? "sticky bottom-0 z-10" : ""} bg-card border-t border-t-border px-4 py-3 ${className}
      `.trim()}
    >
      {/* Legend items container - 2x2 grid on mobile, flex row on sm+ */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-6 md:gap-x-8">
        {colorsFor(stages, petition).map((stage) => (
          <div
            key={stage.name}
            className="flex items-center gap-2 min-h-[36px]"
          >
            {/* A flat swatch in the stage colour, framed like the markers */}
            <div
              className="size-4 shrink-0 border-foreground border"
              style={{ backgroundColor: stage.primary }}
              role="presentation"
              aria-hidden="true"
              data-legend-swatch
            />
            {/* Stage label */}
            <span className="min-w-0 text-sm font-semibold leading-tight text-foreground sm:whitespace-nowrap">
              {stage.name}
            </span>
          </div>
        ))}
        {/* What the two other shapes mean: a band is a date range, a dashed
            marker a date computed from the others (not entered). */}
        <div className="flex items-center gap-2 min-h-[36px]">
          <StepSwatch />
        </div>
        <div className="flex items-center gap-2 min-h-[36px]">
          <StageBandSwatch fill={30} />{" "}
          <span className="text-sm font-semibold text-foreground whitespace-nowrap">Date range</span>
        </div>
        <div className="flex items-center gap-2 min-h-[36px]">
          <div className="size-4 shrink-0 border-dashed border-foreground border" aria-hidden="true" />
          <span className="text-sm font-semibold text-foreground whitespace-nowrap">Calculated</span>
        </div>
        <div className="flex items-center gap-2 min-h-[36px]">
          <GroupSwatch />
          <span className="min-w-0 text-sm font-semibold leading-tight text-foreground sm:whitespace-nowrap">Dates close together</span>
        </div>
      </div>
    </div>
  );
}

/** A band as the timelines draw one, in every stage's colour since the shape is any stage's. */
function StageBandSwatch({ fill }: { fill: 30 | 65 }) {
  return (
    <span aria-hidden="true" className="flex h-3 w-6 shrink-0 border border-foreground">
      {PERM_STAGES.map((s) => (
        <span key={s} className="flex-1" style={{ background: `color-mix(in srgb, ${SHARED_STAGE_COLORS[s]} ${fill}%, var(--card))` }} />
      ))}
    </span>
  );
}

/** The full band a step is drawn with (TimelineRangeBar's `solid`), and what it says. */
function StepSwatch() {
  return (
    <>
      <StageBandSwatch fill={65} />{" "}
      <span className="min-w-0 text-sm font-semibold leading-tight text-foreground sm:whitespace-nowrap">Filed to decided</span>
    </>
  );
}

/** A square holding several dates, as the timelines draw one (see groupMarkers). */
function GroupSwatch() {
  return (
    <span
      className="flex size-[22px] shrink-0 items-center justify-center border-foreground bg-background text-sm font-bold leading-none text-foreground border"
      aria-hidden="true"
    >
      3
    </span>
  );
}

/**
 * TimelineLegendCompact - A more compact version for inline use. A page that draws more stages than the four (the
 * calendar's H-1B and H-2 dates) names them in `extraStages`, after the four.
 */
export function TimelineLegendCompact({
  className = "",
  extraStages = [],
  stages = PERM_STAGES,
  mark = (
    <>
      <StepSwatch />
      <span className="ml-2.5 flex items-center gap-1.5">
        <GroupSwatch />{" "}
        <span className="text-sm font-semibold text-foreground">Dates close together</span>
      </span>
    </>
  ),
}: {
  className?: string;
  extraStages?: StageColor[];
  /** The page's own mark after the colours: the timeline's grouped dates unless it names another. */
  mark?: ReactNode;
  /** The steps the timeline draws; PERM's four when left out. */
  stages?: readonly Stage[];
}) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${className}`}>
      {[...colorsFor(stages), ...extraStages].map((stage) => (
        <div
          key={stage.name}
          className="flex items-center gap-1.5"
        >
          <div
            className="size-3 border-foreground border"
            style={{ backgroundColor: stage.primary }}
            aria-hidden="true"
          />
          <span className="text-sm font-semibold text-foreground">
            {keepWhole(stage.name)}
          </span>
        </div>
      ))}
      <div className="flex items-center gap-1.5">
        {mark}
      </div>
    </div>
  );
}
