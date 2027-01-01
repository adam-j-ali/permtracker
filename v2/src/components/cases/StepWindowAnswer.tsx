import type { ReactNode } from "react";

import { ExpectedSign } from "@/components/data/ExpectedSign";
import { WindowBar } from "@/components/data/WindowBar";
import { KeepWhole } from "@/components/ui/keep-whole";
import { visaPetitionStep, windowSourceWords, type RoadWindow } from "@/lib/caseRoadView";
import { stepWindow, windowAnswer } from "@/lib/greenCard/answer";
import { shortDate } from "@convex/lib/months";

/** What kind of day this is: USCIS's posted time with the day it was posted, premium's clock, or our estimate. */
function windowNote(w: RoadWindow): string {
  if (w.basis === "premium") return "Premium processing's clock: the day USCIS must act by, unless USCIS asks for evidence";
  if (w.basis === "nvc") return "An estimate at this week's pace, not a set day";
  if (w.basis === "office-line") return "Our estimate from USCIS's own counts for your field office: half of those who filed when you did are decided by then. Never a promise";
  const posted = windowSourceWords(w, (d) => shortDate(d) ?? d);
  return posted ? `${posted}: a time for most cases, not a set day` : "An estimate, not a set day";
}

/**
 * When the step a case is at should end, in the home's own words (windowAnswer), with its bar against today and what
 * kind of day it is. A card on the calendar and a case's card on the cases page both print this.
 */
export function StepWindowAnswer({
  c,
  step,
  w,
  today,
}: {
  c: object;
  step: { name: string; started?: string | null };
  w: RoadWindow;
  today: string;
}): ReactNode {
  const { label, figure, range } = windowAnswer(c, w, step.name, today);
  return (
    <div>
      <p className="text-base font-semibold text-muted-foreground">
        <KeepWhole>{label}</KeepWhole>
      </p>{" "}
      <p className="mt-1 font-heading text-2xl font-bold leading-tight">
        <KeepWhole>{figure}</KeepWhole>
      </p>{" "}
      <ExpectedSign w={w} today={today} className="mt-2" />{" "}
      {range ? <p className="mt-1 text-base">{range}</p> : null}{" "}
      <WindowBar w={stepWindow(w, step.started ?? null)} today={today} className="mt-3 max-w-xl" />{" "}
      <p className="mt-2 text-sm text-muted-foreground">
        <KeepWhole>{windowNote(w)}</KeepWhole>
      </p>
    </div>
  );
}

/** That answer on a work visa's own card: when its petition is likely decided. Nothing without a day. */
export function VisaPetitionAnswer({ c, w, today }: { c: object; w: RoadWindow | null; today: string }): ReactNode {
  return w ? (
    <div className="mt-5">
      <StepWindowAnswer c={c} step={visaPetitionStep(c)} w={w} today={today} />
    </div>
  ) : null;
}
