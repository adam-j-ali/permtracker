import type { ReactNode } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { stepAt, type RoadStepState, type RoadViewStep } from "@/lib/caseRoadView";
import { stepPicture } from "@/lib/dayPictures";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";

/**
 * A saved case's whole road as one picture (Wave 1 item 7, "my road"): every step from the wage request, the I-140
 * or the I-130 to the card, in the site's one status code (done green, where the case is now yellow, a denial red,
 * the steps ahead outlined), each with the dates entered for it. Across on a wide screen, down on a phone. The steps
 * come from src/lib/caseRoadView.ts; `extra` puts a page's own line under a step (an estimate, people's reports).
 */

const MARK: Record<RoadStepState, string> = {
  done: "bg-chart-green",
  now: "bg-chart-yellow",
  stopped: "bg-chart-red",
  ahead: "bg-background",
};

const WORD: Record<RoadStepState, string> = {
  done: "Done",
  now: "Where your case is",
  stopped: "Stopped here",
  ahead: "Ahead",
};

export function CaseRoadView({
  steps,
  extra = {},
  className,
  sample = false,
  client = false,
  notesBelow = false,
}: {
  steps: readonly RoadViewStep[];
  extra?: Partial<Record<string, ReactNode>>;
  className?: string;
  /** The road is the onboarding sample case's, never the reader's: its words say so. */
  sample?: boolean;
  /** The road is a case the reader keeps for someone else (the case manager's page): "the case", never "your case". */
  client?: boolean;
  /** Where the road runs sideways: the current step's notes sit in one block under the whole track, not in its column. */
  notesBelow?: boolean;
}) {
  // Several steps can be under way at once (an I-140 filed with the I-485): the one the road is at (stepAt) is where
  // the case is, the others are in progress.
  const at = stepAt(steps);
  const word = (s: RoadViewStep) =>
    s.state !== "now" ? WORD[s.state] : s !== at ? "In progress" : sample ? "Where the sample case is" : client ? "Where the case is" : WORD[s.state];
  const below = notesBelow && at && extra[at.id] ? at : undefined;
  const track = (
    <ol
      aria-label={sample ? "The sample case, step by step" : client ? "The case, step by step" : "Your case, step by step"}
      className={cn("grid grid-cols-1 gap-3 md:grid-flow-col md:auto-cols-fr md:gap-0", className)}
    >
      {steps.map((s, i) => (
        <li
          key={s.id}
          aria-current={s === at ? "step" : undefined}
          className="relative flex min-w-0 gap-3 md:flex-col md:gap-0"
        >
          <div className="flex shrink-0 flex-col items-center md:flex-row">
            {/* One slot size for every mark, so the larger "now" mark never shifts its step's words. */}
            <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center">
              <span className={cn("size-5 border-2 border-foreground", MARK[s.state], s.state === "now" && "size-6 shadow-hard")} />
            </span>
            {i < steps.length - 1 ? (
              <span aria-hidden="true" className={cn("w-0.5 flex-1 md:h-0.5 md:w-auto", s.state === "done" ? "bg-foreground" : "bg-border")} />
            ) : null}
          </div>{" "}
          <div className="min-w-0 flex-1 pb-4 md:pr-4 md:pt-3">
            {/* Each step as a picture of what it is: in colour once the case has reached it. */}
            <BoldPicture
              name={stepPicture({ key: s.id, name: s.name })}
              framed
              className={cn("float-right mb-1 ml-3 w-14 p-0.5 md:float-none md:mb-2 md:ml-0 md:block md:w-20 md:p-1", s.state === "ahead" && "opacity-50 grayscale")}
            />{" "}
            <p className="font-heading text-base font-bold leading-tight">
              <KeepWhole>{s.name}</KeepWhole>{" "}
            </p>{" "}
            <p className={cn("mt-0.5 text-sm font-semibold", s.state === "ahead" ? "text-muted-foreground" : "text-foreground")}>{word(s)}{" "}</p>{" "}
            {s.events.length ? (
              <ul className="mt-1.5 space-y-0.5 text-sm text-muted-foreground">
                {s.events.map((e) => (
                  <li key={`${e.label}-${e.date}`}>
                    {/* The date stays on one line: in a narrow step "Jul 6, 2026" broke after "Jul". */}
                    <KeepWhole>{`${e.label},`}</KeepWhole>{" "}<span className="whitespace-nowrap">{shortDate(e.date)}</span>{" "}
                  </li>
                ))}
              </ul>
            ) : null}{" "}
            {extra[s.id] && s !== below ? <div className="mt-2 text-sm">{extra[s.id]}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
  if (!below) return track;
  return (
    <>
      {track}{" "}
      <div className="border-t-2 border-border pt-3">
        <h3 className="font-heading text-base font-bold">
          <KeepWhole>{below.name}</KeepWhole>
        </h3>{" "}
        <div className="mt-2 max-w-3xl text-sm">{extra[below.id]}</div>
      </div>
    </>
  );
}
