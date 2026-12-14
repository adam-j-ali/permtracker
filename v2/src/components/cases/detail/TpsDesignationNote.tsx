"use client";

import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { tpsCountryNote } from "@convex/lib/tps";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { useStepFigures } from "@/hooks/useStepFigures";
import { roadStepLines, tpsStepPending } from "@/lib/caseRoadView";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/**
 * Under a TPS road's re-registration step: where the country's window stands today (or its last window, or the day its
 * TPS ends), USCIS's own words where its page says more than the notice, and the Federal Register notice it comes from.
 * Nothing until a country is picked.
 */
export function TpsDesignationNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const note = tpsCountryNote(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (!note) return null;
  const published = longDate(note.notice.published) ?? note.notice.published;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {note.lines.map((line) => (
        <p key={line} className="font-semibold">
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      {note.uscis ? (
        <p>
          <KeepWhole>{`USCIS, ${longDate(note.uscis.updated) ?? note.uscis.updated}: “${note.uscis.words}”`}</KeepWhole>{" "}
          <NewTabLink href={note.uscis.url} className="min-h-11 font-semibold">
            USCIS&apos;s page
          </NewTabLink>
        </p>
      ) : null}{" "}
      <p>
        <NewTabLink href={note.notice.url} className="min-h-11 font-semibold">
          {`The Federal Register notice, ${note.notice.citation}, ${published}`}
        </NewTabLink>
      </p>
    </div>
  );
}

/**
 * Under a TPS road's pending work permit or I-821 decision: USCIS's posted time for the case's country, counted from
 * the step's own filing (roadStepLines, the one rule the cards and the timeline read). The figures are fetched only
 * while one of them is pending, and no case data leaves the page.
 */
export function TpsStepEstimate({
  caseData,
  step,
  className,
}: {
  caseData: Record<string, unknown>;
  step: "tpsWorkPermit" | "tpsDecision";
  className?: string;
}): ReactNode {
  const { figures } = useStepFigures(tpsStepPending(caseData));
  const line = roadStepLines(figures, caseData, (d) => longDate(d) ?? d)[step];
  if (!line) return null;
  return (
    <p className={cn("text-base", className)}>
      <KeepWhole>{line}</KeepWhole>
    </p>
  );
}
