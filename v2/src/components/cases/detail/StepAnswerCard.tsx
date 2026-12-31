"use client";

import type { ReactNode } from "react";

import { FoldCaret } from "@/components/data/Fold";
import { ExpectedSign } from "@/components/data/ExpectedSign";
import { WindowBar } from "@/components/data/WindowBar";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Skeleton } from "@/components/ui/skeleton";
import { datedByEstimate, roadStepLines, type RoadWindow, type WindowStepId } from "@/lib/caseRoadView";
import { longDate } from "@convex/lib/months";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { waitingSince, type MyRoadStep } from "@/lib/myCase/road";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { stepAnswer, stepWindow } from "@/lib/greenCard/answer";
import { cn } from "@/lib/utils";
import { RoadStepEstimate } from "./RoadStepEstimate";
import { StepEstimatesCard } from "./StepEstimatesCard";

/**
 * When the step a person's own case is at should end, first on its page, in the home's own words and figure
 * (stepAnswer): the days, their bar against today, then the person's days beside people's reports. DOL's steps have
 * their own card (CaseEstimateSection); this is every step USCIS decides. The step's box keeps what the person saved.
 */
/** The card's place while its figures load, about its own height, so the road under it doesn't move when they land. */
export function StepAnswerRoom(): ReactNode {
  return <Skeleton variant="block" className="h-[26rem] sm:h-96" aria-hidden="true" />;
}

/**
 * The road step the estimate dates and what its card says, or null when no step under way has one. `key` is the road's
 * own step. DOL's steps (PERM, the wage request) have their own card.
 */
export function datedAnswer(
  caseData: Record<string, unknown>,
  steps: readonly MyRoadStep[],
  w: RoadWindow | null,
  figures: StepFiguresPayload | null,
  today: string,
) {
  if (!w || w.step === "perm" || w.step === "pwd") return null;
  const at = steps.find((s) => s.state === "now" && s.key === WINDOW_STEP[w.step]);
  const line = at ? roadStepLines(figures, caseData, (d) => longDate(d) ?? d, today)[w.step] : undefined;
  if (!at || !line) return null;
  return { key: at.key, card: { step: { id: w.step, name: datedByEstimate(caseData, w.step) ?? at.title }, window: w, line, started: waitingSince([...steps], w.step) } };
}

export function StepAnswerCard({
  opening = false,
  caseData,
  step,
  window: w,
  line,
  started,
  today,
}: {
  /** In a page's first drawing, the fold under an I-485's answer is only its room. */
  opening?: boolean;
  caseData: Record<string, unknown>;
  step: { id: WindowStepId; name: string };
  window: RoadWindow;
  /** The estimate in a sentence (roadStepLines). */
  line: string;
  started: string | null;
  today: string;
}): ReactNode {
  const nowWindow = stepWindow(w, started);
  const a = stepAnswer({ nowLine: line, nowWindow: { ...nowWindow, today }, nvc: null }, step);
  if (!a) return null;
  return (
    <section aria-labelledby="step-answer" className="object p-4 sm:p-6">
      {/* The answer, then people's reports: side by side where there's room, and the answer alone with none to show. */}
      <div className="flex flex-wrap gap-x-12 gap-y-6 [&>*]:min-w-0">
        <div className="flex-1 basis-full lg:basis-0">
          <h3 id="step-answer" className="text-base font-semibold text-muted-foreground">
            <KeepWhole>{a.label ?? step.name}</KeepWhole>
          </h3>{" "}
          <p className={cn("mt-1 font-heading font-bold", a.label ? "text-3xl leading-tight sm:text-4xl" : "text-xl leading-snug sm:text-2xl")}>
            <KeepWhole>{a.figure}</KeepWhole>
          </p>{" "}
          <ExpectedSign w={nowWindow} today={today} className="mt-2" />{" "}
          {a.note ? (
            <p className="mt-2 max-w-3xl text-base">
              <KeepWhole>{a.note}</KeepWhole>
            </p>
          ) : null}{" "}
          <WindowBar w={nowWindow} today={today} className="mt-5 max-w-3xl" />
        </div>{" "}
        <RoadStepEstimate caseData={caseData} step={step.id} answered className="flex-1 basis-full lg:basis-0" />
      </div>{" "}
      {step.id !== "i485" ? null : opening ? (
        <div className="mt-3 min-h-11" aria-hidden="true" />
      ) : (
        <details className="group/fold mt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
            <FoldCaret className="size-4" /> Where this comes from
          </summary>
          <div className="pt-2">
            <StepEstimatesCard caseData={caseData as never} />
          </div>
        </details>
      )}
    </section>
  );
}
