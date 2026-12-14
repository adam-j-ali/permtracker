"use client";

/**
 * Under the green card step once the I-485 is approved and the card hasn't come: how long the card took to arrive for
 * the people who shared their dates (the hourly build's "gc-card" step, in the step figures every case screen reads).
 * Nothing when too few people have reported it.
 */
import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { formatInt } from "@/lib/format";
import { windowText } from "@/lib/reportedSummary";
import { cn } from "@/lib/utils";

export function CardMailNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const { figures } = useStepFigures(true, null, caseData.caseBasis ?? null);
  const mail = figures?.cardMail;
  if (!mail || mail.median === null) return null;
  const middle = mail.p25 !== null && mail.p75 !== null ? `, most between ${formatInt(mail.p25)} and ${formatInt(mail.p75)}` : "";
  return (
    <p className={cn("text-base", className)}>
      <KeepWhole>
        {`The card came a median of ${formatInt(mail.median)} days after approval${middle}, for ${formatInt(mail.n)} people who shared their dates in ${windowText(mail.windowDays)}.`}
      </KeepWhole>
    </p>
  );
}
