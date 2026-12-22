"use client";

import { PlusIcon, TrashIcon } from "@phosphor-icons/react";

import { AdjournmentCodeSelect } from "@/components/forms/AdjournmentCodeSelect";
import { DateInput } from "@/components/forms/DateInput";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ASYLUM_COURT_LABELS } from "@convex/lib/asylumCourt";
import { HEARINGS_MAX, type CourtHearing } from "@convex/lib/courtHearings";
import { newEntryId } from "@convex/lib/ids";

/** What a person types about a case in court: each hearing's day and code, the judge's decision and a remand. */
export interface CourtDays {
  hearings: CourtHearing[];
  decidedOn: string;
  remandedOn: string;
}

export const blankHearing = (): CourtHearing => ({ id: newEntryId("hearing"), date: "", kind: "other" });

const SELECT =
  "mt-1.5 min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** The hearings, the decision and the remand the asylum clock counts from. Nothing typed here leaves the browser. */
export function CourtHearingsInput({ value, onChange, today, idBase }: { value: CourtDays; onChange: (v: CourtDays) => void; today: string; idBase: string }) {
  const { hearings, decidedOn, remandedOn } = value;
  const change = (i: number, patch: Partial<CourtHearing>) =>
    onChange({ ...value, hearings: hearings.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Add each hearing held since you filed, with the code the court gave it. Your codes are on{" "}
        <a href="https://www.justice.gov/eoir/respondentaccess" target="_blank" rel="noopener noreferrer" className="link">
          the court&apos;s portal for respondents
        </a>
        , your attorney can look them up, and without an attorney you can ask the court for a printout.
      </p>{" "}
      {hearings.map((h, i) => (
        <fieldset key={h.id} className="border-2 border-border p-3">
          <legend className="px-1 text-sm font-semibold">{`Hearing ${i + 1}`}</legend>{" "}
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
            <div>
              <Label htmlFor={`${idBase}-day-${i}`}>Day of the hearing</Label>{" "}
              <DateInput id={`${idBase}-day-${i}`} value={h.date} maxDate={today} onChange={(e) => change(i, { date: e.target.value })} className="mt-1.5" />
            </div>{" "}
            <div>
              <Label htmlFor={`${idBase}-code-${i}`}>Adjournment code</Label>{" "}
              <AdjournmentCodeSelect id={`${idBase}-code-${i}`} value={h.adjournment} onChange={(adjournment) => change(i, { adjournment })} className={SELECT} />
            </div>
          </div>{" "}
          {hearings.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3 min-h-11 gap-1.5"
              onClick={() => onChange({ ...value, hearings: hearings.filter((_, j) => j !== i) })}
            >
              <TrashIcon aria-hidden="true" className="size-4" />
              {`Remove hearing ${i + 1}`}
            </Button>
          ) : null}
        </fieldset>
      ))}{" "}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 gap-1.5"
        disabled={hearings.length >= HEARINGS_MAX}
        onClick={() => onChange({ ...value, hearings: [...hearings, blankHearing()] })}
      >
        <PlusIcon aria-hidden="true" className="size-4" />
        Add a hearing
      </Button>{" "}
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${idBase}-decided`}>{`${ASYLUM_COURT_LABELS.asylumJudgeDecisionDate} (if so)`}</Label>{" "}
          <DateInput
            id={`${idBase}-decided`}
            value={decidedOn}
            maxDate={today}
            onChange={(e) => onChange({ ...value, decidedOn: e.target.value, remandedOn: e.target.value ? remandedOn : "" })}
            className="mt-1.5"
          />
        </div>{" "}
        {/* A remand follows a decision, so its box waits for one. */}
        {decidedOn ? (
          <div>
            <Label htmlFor={`${idBase}-remanded`}>{`${ASYLUM_COURT_LABELS.asylumRemandDate} (if so)`}</Label>{" "}
            <DateInput id={`${idBase}-remanded`} value={remandedOn} maxDate={today} onChange={(e) => onChange({ ...value, remandedOn: e.target.value })} className="mt-1.5" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
