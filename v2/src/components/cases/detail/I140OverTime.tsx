"use client";

import { useState } from "react";

import { Answer } from "@/components/community/HowSoon";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { TimeFrameBoxes } from "@/components/ui/time-frame";
import { heldUrl, useHeldFrames } from "@/hooks/useHeldFrames";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { EARLIEST, heldChoices, type StepTimes } from "@/lib/stepTimes";
import { easternDay } from "@/lib/time";
import { timeFrameKey, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";

/** The reported I-140 steps that hold each category's own days: nobody's stored days split out EB-1. */
const STEPS: Record<string, { suffix: string; whose: string }> = {
  "EB-2": { suffix: "", whose: "PERM-based EB-2 and EB-3" },
  "EB-3": { suffix: "", whose: "PERM-based EB-2 and EB-3" },
  "EB-3 EW": { suffix: "", whose: "PERM-based EB-2 and EB-3" },
  "EB-2 NIW": { suffix: "-niw", whose: "NIW" },
};

/**
 * The same I-140s over a time frame the reader picks: the reported-step figures the public pages read
 * (/api/reported-step), for premium, regular or both as the case says. Nothing about the case is sent. Renders nothing
 * for a category whose days aren't stored apart.
 */
export function I140OverTime({ category, premium }: { category: string; premium: boolean | undefined }) {
  const [time, setTime] = useState<TimeFrame | null>(null);
  const step = STEPS[category];
  const kinds = premium === undefined ? (["premium", "regular"] as const) : premium ? (["premium"] as const) : (["regular"] as const);
  const ids = step ? kinds.map((kind) => `i140-${kind}${step.suffix}`) : [];
  const held = useHeldFrames(step ? heldUrl({ steps: ids, basis: "employment" }) : "skip");
  if (!step) return null;
  return (
    <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 [&>*]:min-w-0">
      <div className="flex flex-wrap items-end gap-3">
        <TimeFrameBoxes<TimeFrame | null> label="How soon, over" value={time} onChange={setTime} today={easternDay()} earliest={EARLIEST} usual="The figures above" {...heldChoices(held)} />
      </div>{" "}
      {time
        ? kinds.map((kind, i) => (
            <Frame
              key={kind}
              step={ids[i]!}
              label={`I-140 filed to decided, ${kind === "premium" ? "premium" : "regular"}, ${step.whose}`}
              time={time}
            />
          ))
        : null}
    </div>
  );
}

function Frame({ step, label, time }: { step: string; label: string; time: TimeFrame }) {
  const got = usePublicQuery<StepTimes>(`/api/reported-step?${new URLSearchParams({ step, basis: "employment", time: timeFrameKey(time), by: "finished" })}`);
  return (
    <div aria-live="polite">
      {got.data ? (
        <Answer figure={got.data} label={label} time={time} by="finished" />
      ) : got.failed ? (
        <RequestFailed what="That time frame's figure" failure={got.failure} onRetry={got.retry} />
      ) : (
        <p className="text-base text-muted-foreground" role="status">{`Counting ${timeFrameWords(time)}.`}</p>
      )}
    </div>
  );
}
