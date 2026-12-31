"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FormShares } from "./FormShares";
import { StepDaysTable } from "@/components/data/StepDaysTable";
import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { travelDocumentOnAsylum, workPermitOnAsylum } from "@convex/lib/perm/greenCard";
import { useStepFigures } from "@/hooks/useStepFigures";
import { estimateOfStep, formOfStep, needsStepFigures, roadStepFacts, roadStepLines, roadStepWindow, type WindowStepId } from "@/lib/caseRoadView";
import { ownStepFigures, stepDayRows, type EstimateStep, type EstimateCaseDates, type ReportedGroupStep } from "@/lib/caseStepEstimates";
import { PeerHistogramChart } from "@/components/greenCard/PeerHistogramChart";
import { formatInt } from "@/lib/format";
import { peerHistogram } from "@/lib/greenCard/pictures";
import { useReaderDay } from "@/components/app/FirstReads";
import { n400OfficeHref } from "@/lib/uscisOffices";
import { cn } from "@/lib/utils";

const REPORTED_AT: Partial<Record<WindowStepId, readonly ReportedGroupStep[]>> = { i130: ["i130"], i140: ["i140"], i485: ["i485", "ead", "ap"] };

/**
 * Under a pending step: a green card road's I-130, I-140 or I-485, or a road with no green card at its end (TPS's or
 * DACA's work permit or decision, or the naturalization step the person is at): when it's likely decided, counted from
 * the step's own filing (roadStepLines, the one rule the cards and the timeline read). The figures are fetched only
 * while such a step is pending, and no case data leaves the page.
 */
export function RoadStepEstimate({
  caseData,
  step,
  client = false,
  answered = false,
  className,
}: {
  caseData: Record<string, unknown>;
  step: WindowStepId;
  /** On a firm's page: the days are the client's, never "you". */
  client?: boolean;
  /** Under the page's answer (StepAnswerCard): the estimate's sentence stands above, and the step's reports are drawn. */
  answered?: boolean;
  className?: string;
}): ReactNode {
  // A naturalization road's posted time is its field office's (the I-485's own field, as on that road).
  const office = typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null;
  // Fetched while the case has a step the figures date: a pending I-140 or I-485, or a TPS, DACA, naturalization, O-1
  // or OPT step (needsStepFigures, the one rule).
  const today = useReaderDay();
  const { figures } = useStepFigures(needsStepFigures(caseData), office, caseData.caseBasis ?? null, caseData);
  const line = answered ? null : roadStepLines(figures, caseData, (d) => longDate(d) ?? d)[step];
  // Beside it, USCIS's quarterly counts for the step (a field office's N-400s, the I-821D's median): roadStepFacts.
  const fact = roadStepFacts(figures, caseData)[step];
  // The person's days so far beside people's, for a step people report: the I-485 brings its two permits.
  const theirs = client || Boolean(caseData.householdRole);
  // What people reported is for papers filed with an I-485, never an asylum case's that came before it.
  const reported = (REPORTED_AT[step] ?? []).filter((s) => !(s === "ead" && workPermitOnAsylum(caseData)) && !(s === "ap" && travelDocumentOnAsylum(caseData)));
  const rows = stepDayRows(reported, figures, caseData as EstimateCaseDates, today);
  // Our count of the step's own filing month, and reports where no table above holds them. The I-485 has its own card.
  const more = figures && step !== "i485" && step !== "visaPetition" ? ownStepFigures(estimateOfStep(caseData, step) as EstimateStep, figures, caseData as EstimateCaseDates, theirs).filter((m) => m.kind !== "community" || rows.length === 0) : [];
  // The N-400's line is the public office page's own, so that page is where to read the rest of it.
  const officePage = figures?.n400Line && step !== "visaPetition" && roadStepWindow(figures, caseData, step)?.basis === "office-line" ? figures.n400Line : null;
  const href = officePage ? n400OfficeHref(officePage.office) : null;
  const form = step === "visaPetition" ? null : formOfStep(caseData, step);
  if (!line && !fact && !href && rows.length === 0 && more.length === 0 && !form) return null;
  // The step's own reports as a picture, which says the share in its first line; the other steps keep theirs in words.
  const own = answered && !theirs ? rows.find((r) => r.step === step) : undefined;
  const chart = own ? peerHistogram(own.bins, own.days) : null;
  return (
    <div className={cn("space-y-2 text-base", className)}>
      {line ? (
        <p>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ) : null}{" "}
      {href && officePage ? (
        <p>
          <Link href={href} className="link">
            <KeepWhole>{`N-400 processing time at the ${officePage.name} field office`}</KeepWhole>
          </Link>
        </p>
      ) : null}{" "}
      {fact ? (
        <p>
          <KeepWhole>{fact}</KeepWhole>
        </p>
      ) : null}{" "}
      {rows.length > 0 ? (
        <>
          {chart && own ? <PeerHistogramChart h={chart} days={own.days} step={`the ${own.name}`} /> : null}{" "}
          <StepDaysTable rows={rows} whose={theirs ? "Theirs" : "You"} caption={`${theirs ? "Their" : "Your"} days beside people's reports, from filing`} className={chart ? "mt-6" : "mt-1"} />{" "}
          {rows.map((x) =>
            x.done && !(chart && x === own) ? (
              <p key={x.name}>
                <KeepWhole>{`At least ${x.done.percent}% of the ${formatInt(x.done.of)} finished ${x.who} people reported took fewer days than ${theirs ? "they've" : "you've"} waited so far${x.name.startsWith("Work") || x.name.startsWith("Travel") ? " since the I-485's filing" : ""}.`}</KeepWhole>{" "}
              </p>
            ) : null,
          )}{" "}
          <p className="text-sm text-muted-foreground">
            <KeepWhole>{rows.map((x) => `${formatInt(x.n)} people's ${x.who}`).join(", ")}</KeepWhole>.{" "}
            <Link href="/green-card-timelines" className="link">
              See the reports
            </Link>
          </p>
        </>
      ) : null}{" "}
      {more.length > 0 ? (
        <Fold name="step-figures" summary={more.some((m) => m.kind === "community") ? "Our count of the month, and people's reports" : "Our count of the month it was filed"}>
          <FigureRow>
            {more.map((m) => (
              <Figure key={m.kind} kind={m.kind} label={m.label} value={m.value} note={m.note} />
            ))}
          </FigureRow>
        </Fold>
      ) : null}{" "}
      {form ? <FormShares form={form} /> : null}
    </div>
  );
}
