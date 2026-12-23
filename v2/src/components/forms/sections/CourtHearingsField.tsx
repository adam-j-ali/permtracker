"use client";

import * as React from "react";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";

import { AdjournmentCodeSelect } from "@/components/forms/AdjournmentCodeSelect";
import { FormField } from "@/components/forms/FormField";
import { DateInput } from "@/components/forms/DateInput";
import { Button } from "@/components/ui/button";
import type { CourtHearingEntry } from "@/lib/forms/case-form-schema";
import { useCourts } from "@/lib/courtList";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { ASYLUM_COURT_LABELS, type AsylumCourtField } from "@convex/lib/asylumCourt";
import { CASE_OUTCOME_LABELS, JUDGE_OUTCOMES } from "@convex/lib/caseOutcomes";
import { HEARINGS_MAX, HEARING_KINDS, HEARING_KIND_LABELS } from "@convex/lib/courtHearings";
import { newEntryId } from "@convex/lib/ids";

import { SELECT_CLASS } from "./caseFieldRenderers";

export interface CourtHearingsFieldProps {
  /** The court page's address segment. */
  court: string | undefined;
  hearings: CourtHearingEntry[];
  errors?: Record<string, string>;
  onCourtChange: (court: string | undefined) => void;
  onHearingsChange: (hearings: CourtHearingEntry[]) => void;
  /**
   * What the work permit clock counts from, on an asylum case once it may keep them (convex/lib/asylumCourt.ts): how
   * each hearing already held ended, the judge's decision and a remand. Absent, the block asks for none of it.
   */
  clock?: {
    today: string;
    decided: string | undefined;
    remanded: string | undefined;
    onDayChange: (field: AsylumCourtField, day: string | undefined) => void;
  };
  /**
   * The date on the Notice to Appear and what the judge decided, once a case may keep them (convex/lib/caseOutcomes.ts).
   * Absent, the block asks for neither.
   */
  outcome?: {
    today: string;
    notice: string | undefined;
    decided: string | undefined;
    judged: string | undefined;
    onChange: (field: "noticeToAppearDate" | "asylumJudgeDecisionDate" | "judgeOutcome", value: string | undefined) => void;
  };
  /** Open from the start: the person already asked to add a court. */
  startOpen?: boolean;
}

/** What the judge's decision and the remand mean, under their boxes. */
const CLOCK_HINTS: Record<AsylumCourtField, string> = {
  asylumJudgeDecisionDate: "Granted or denied (optional). The work permit clock stops on this day",
  asylumRemandDate: "The date on the order, if the case was appealed and sent back (optional)",
};

/**
 * An immigration court case's court and hearings (convex/lib/courtHearings.ts): the court picked from the courts the
 * site's /immigration-courts pages list, and each hearing's day and kind. Nothing here is typed text, so no box
 * invites an A-number. A court the list no longer holds stays on show as the case keeps it, and a failed read says so.
 *
 * Most cases are never in court, so the block opens on the person's word (or on a case that already has a court or a
 * hearing), and only then reads the list of courts.
 */
export function CourtHearingsField({ court, hearings, errors, onCourtChange, onHearingsChange, clock, outcome, startOpen = false }: CourtHearingsFieldProps) {
  const [asked, setAsked] = React.useState(startOpen);
  const open = asked || !!court || hearings.length > 0 || !!clock?.decided || !!outcome?.notice || !!outcome?.decided;
  const { list, failed, ready } = useCourts(open);
  const kept = court && !list.some((c) => c.slug === court) ? court : null;
  const courtHint = failed
    ? "The list of courts couldn't be read just now. Try again in a minute."
    : "The court that set the hearings (optional)";

  const change = (i: number, patch: Partial<CourtHearingEntry>) =>
    onHearingsChange(hearings.map((h, j) => (j === i ? { ...h, ...patch } : h)));
  const add = () => onHearingsChange([...hearings, { id: newEntryId("hearing"), date: "", kind: "master" }]);
  const remove = (i: number) => onHearingsChange(hearings.filter((_, j) => j !== i));
  const full = hearings.length >= HEARINGS_MAX;

  if (!open) {
    return (
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Immigration court</h3>{" "}
        <p className="text-sm text-soft">Only if the case is in immigration court.</p>{" "}
        <Button type="button" variant="outline" size="sm" className="min-h-11 gap-1.5" onClick={() => setAsked(true)}>
          <PlusIcon aria-hidden="true" className="size-4" />
          Add court and hearings
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold">Immigration court</h3>{" "}
      <p className="text-sm text-soft">
        Only if the case is in immigration court. We remind you before each hearing, and put it on your calendar if
        you turn on court hearings in Settings.
      </p>{" "}
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
        <FormField label="Immigration court" name="immigrationCourt" error={errors?.immigrationCourt} hint={courtHint}>
          <select
            id="immigrationCourt"
            name="immigrationCourt"
            value={court || ""}
            onChange={(e) => onCourtChange(e.target.value || undefined)}
            className={cn(SELECT_CLASS, errors?.immigrationCourt && "border-destructive")}
            aria-invalid={!!errors?.immigrationCourt}
            aria-busy={!ready && !failed}
          >
            <option value="">Not set</option>
            {kept ? <option value={kept}>{kept}</option> : null}
            {list.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </FormField>
        {outcome ? (
          <FormField
            label={CASE_OUTCOME_LABELS.noticeToAppearDate}
            name="noticeToAppearDate"
            error={errors?.noticeToAppearDate}
            hint={keepWhole("Form I-862, the paper that started the case (optional). We count how long the case has been open from it")}
          >
            <DateInput
              id="noticeToAppearDate"
              name="noticeToAppearDate"
              value={outcome.notice || ""}
              onChange={(e) => outcome.onChange("noticeToAppearDate", e.target.value || undefined)}
              maxDate={outcome.today}
              error={!!errors?.noticeToAppearDate}
            />
          </FormField>
        ) : null}
      </div>{" "}

      {hearings.map((h, i) => {
        const dateName = `courtHearings.${i}.date`;
        const kindName = `courtHearings.${i}.kind`;
        return (
          <fieldset key={h.id} className="space-y-3 border-2 border-border p-3">
            <legend className="px-1 text-sm font-semibold">{`Hearing ${i + 1}`}</legend>{" "}
            <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
              <FormField label="Day of the hearing" name={dateName} error={errors?.[dateName]}>
                <DateInput
                  id={dateName}
                  name={dateName}
                  value={h.date}
                  onChange={(e) => change(i, { date: e.target.value })}
                  error={!!errors?.[dateName]}
                />
              </FormField>
              <FormField label="Kind of hearing" name={kindName}>
                <select
                  id={kindName}
                  name={kindName}
                  value={h.kind}
                  onChange={(e) => change(i, { kind: e.target.value as CourtHearingEntry["kind"] })}
                  className={SELECT_CLASS}
                >
                  {HEARING_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {HEARING_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </FormField>
              {clock && (h.adjournment || (h.date !== "" && h.date <= clock.today)) ? (
                <FormField
                  label="Adjournment code"
                  name={`courtHearings.${i}.adjournment`}
                  error={errors?.[`courtHearings.${i}.adjournment`]}
                  hint={
                    <>
                      Why the hearing ended or moved. Your codes are on{" "}
                      <a href="https://www.justice.gov/eoir/respondentaccess" target="_blank" rel="noopener noreferrer" className="link">
                        the court&apos;s portal for respondents
                      </a>
                      , or your attorney can look them up
                    </>
                  }
                  className="md:col-span-2"
                >
                  <AdjournmentCodeSelect
                    id={`courtHearings.${i}.adjournment`}
                    value={h.adjournment}
                    onChange={(adjournment) => change(i, { adjournment })}
                    className={SELECT_CLASS}
                  />
                </FormField>
              ) : null}
            </div>{" "}
            <Button type="button" variant="outline" size="sm" className="min-h-11 gap-1.5" onClick={() => remove(i)}>
              <TrashIcon aria-hidden="true" className="size-4" />
              {`Remove hearing ${i + 1}`}
            </Button>{" "}
          </fieldset>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" className="min-h-11 gap-1.5" onClick={add} disabled={full}>
          <PlusIcon aria-hidden="true" className="size-4" />
          Add a hearing
        </Button>{" "}
        {full ? <span className="text-sm text-soft">{`A case keeps at most ${HEARINGS_MAX} hearings.`}</span> : null}
      </div>{" "}

      {clock ? (
        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          {(["asylumJudgeDecisionDate", "asylumRemandDate"] as const).map((field) => {
            const value = field === "asylumRemandDate" ? clock.remanded : clock.decided;
            // A remand follows a decision, so its box waits for one.
            if (field === "asylumRemandDate" && !clock.decided && !value) return null;
            return (
              <FormField key={field} label={ASYLUM_COURT_LABELS[field]} name={field} error={errors?.[field]} hint={keepWhole(CLOCK_HINTS[field])}>
                <DateInput
                  id={field}
                  name={field}
                  value={value || ""}
                  onChange={(e) => clock.onDayChange(field, e.target.value || undefined)}
                  maxDate={clock.today}
                  error={!!errors?.[field]}
                />
              </FormField>
            );
          })}
        </div>
      ) : null}{" "}

      {outcome ? (
        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          {/* An asylum case that counts its clock asks for this day above. */}
          {clock ? null : (
            <FormField
              label={ASYLUM_COURT_LABELS.asylumJudgeDecisionDate}
              name="asylumJudgeDecisionDate"
              error={errors?.asylumJudgeDecisionDate}
              hint="The date on the judge's order (optional)"
            >
              <DateInput
                id="asylumJudgeDecisionDate"
                name="asylumJudgeDecisionDate"
                value={outcome.decided || ""}
                onChange={(e) => outcome.onChange("asylumJudgeDecisionDate", e.target.value || undefined)}
                maxDate={outcome.today}
                error={!!errors?.asylumJudgeDecisionDate}
              />
            </FormField>
          )}
          {outcome.decided || outcome.judged ? (
            <FormField label={CASE_OUTCOME_LABELS.judgeOutcome} name="judgeOutcome" error={errors?.judgeOutcome}>
              <select
                id="judgeOutcome"
                name="judgeOutcome"
                value={outcome.judged || ""}
                onChange={(e) => outcome.onChange("judgeOutcome", e.target.value || undefined)}
                className={cn(SELECT_CLASS, errors?.judgeOutcome && "border-destructive")}
                aria-invalid={!!errors?.judgeOutcome}
              >
                <option value="">Not set</option>
                {JUDGE_OUTCOMES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </FormField>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
