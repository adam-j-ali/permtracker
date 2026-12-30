"use client";

import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";

import { StepFigures } from "@/components/community/StepFigures";
import { keepWhole } from "@/components/ui/keep-whole";
import { TimeFrameBoxes } from "@/components/ui/time-frame";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt } from "@/lib/format";
import type { StepFigure } from "@/lib/reportedSummary";
import { EARLIEST, heldChoices, type HeldFrames, type StepRowName, type StepTimes } from "@/lib/stepTimes";
import { timeFrameKey, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";

const Frame = createContext<TimeFrame | null>(null);

/**
 * One time frame box for the lists of steps under it: "Recent" (the standing figures) until a reader picks another.
 * `held` is the picks with a figure under any of those lists.
 */
export function StepFrame({ today, held, children }: { today: string; held?: HeldFrames; children: ReactNode }) {
  const [time, setTime] = useState<TimeFrame | null>(null);
  return (
    <Frame.Provider value={time}>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <TimeFrameBoxes<TimeFrame | null> value={time} onChange={setTime} today={today} earliest={EARLIEST} usual="Recent" {...heldChoices(held)} />
      </div>{" "}
      {children}
    </Frame.Provider>
  );
}

type Drawn = ComponentProps<typeof StepFigures>;

/**
 * A list of steps that follows the StepFrame above it. With nothing picked it shows the page's own standing list
 * (`children`); a picked frame counts the listed cases that finished each step in it, over one kind of case
 * (`basis`) or one place's (`place`, a consulate, "post:mumbai"), and names each step with too few.
 */
export function FramedSteps({
  steps,
  from,
  children,
  ...drawn
}: {
  steps: readonly StepRowName[];
  from: { basis: "employment" | "family" } | { place: string };
  children: ReactNode;
} & Omit<Drawn, "steps" | "when" | "scaleFrom">) {
  const time = useContext(Frame);
  const url = !time
    ? "skip"
    : "place" in from
      ? `/api/place-steps?${new URLSearchParams({ place: from.place, time: timeFrameKey(time) })}`
      : `/api/reported-step?${new URLSearchParams({ steps: steps.map((s) => s.id).join(","), basis: from.basis, time: timeFrameKey(time) })}`;
  const got = usePublicQuery<Record<string, StepTimes>>(url);
  if (!time) return children;
  if (got.failed) return <RequestFailed what="That time frame's figures" failure={got.failure} onRetry={got.retry} />;
  if (!got.data) return <p className="min-h-40 text-base text-muted-foreground" role="status">{`Counting ${timeFrameWords(time)}.`}</p>;
  const counted = steps.map((s) => ({ step: s, got: got.data![s.id] }));
  const timed = counted.flatMap(({ step, got: g }) =>
    g && g.median !== null ? [{ ...step, ...g, windowDays: null, before: null, bins: null, mostAt: null } as unknown as StepFigure] : [],
  );
  const thin = counted.filter(({ got: g }) => !g || g.median === null);
  return (
    <div aria-live="polite">
      <StepFigures {...drawn} steps={timed} when={timeFrameWords(time)} />{" "}
      {thin.length > 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {keepWhole(`Too few to time ${timeFrameWords(time)}: ${thin.map(({ step, got: g }) => `${step.label} (${formatInt(g?.n ?? 0)})`).join("; ")}.`)}
        </p>
      ) : null}{" "}
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{"A picked time frame counts the listed cases that finished a step in it."}</p>
    </div>
  );
}
