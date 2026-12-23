"use client";

import {
  PWD_REVIEW_FIELDS,
  PWD_REVIEW_OUTCOME_LABELS,
  PWD_REVIEW_STEPS,
  SUPERVISED_FIELDS,
  SUPERVISED_LABELS,
  type DolReviewFacts,
  type DolReviewField,
  type SupervisedField,
} from "@convex/lib/dolReviewSteps";
import { easternDay } from "@convex/lib/time";
import { DateInput } from "@/components/forms/DateInput";
import { FormField } from "@/components/forms/FormField";
import { cn } from "@/lib/utils";
import { SELECT_CLASS } from "./caseFieldRenderers";

interface DolReviewFieldsProps {
  /** Whether a case may keep a new one yet (DOL_REVIEW_STEPS_OPEN); one already held always shows. */
  open: boolean;
  values: DolReviewFacts;
  errors?: Record<string, string>;
  onChange: (field: DolReviewField, value: string | undefined) => void;
}

function Day({ field, label, hint, ahead = false, values, errors, onChange }: Omit<DolReviewFieldsProps, "open"> & { field: DolReviewField; label: string; hint?: string; ahead?: boolean }) {
  return (
    <FormField label={label} name={field} error={errors?.[field]} hint={hint}>
      <DateInput
        id={field}
        name={field}
        value={values[field] || ""}
        onChange={(e) => onChange(field, e.target.value || undefined)}
        maxDate={ahead ? undefined : easternDay()}
        error={!!errors?.[field]}
      />
    </FormField>
  );
}

/**
 * A wage determination DOL is asked to look at again, one step at a time: the next step's days show once DOL has answered
 * the one before it, and a step the case holds anything of always shows.
 */
export function PwdReviewFields({ open, determined, ...rest }: DolReviewFieldsProps & { determined: boolean }) {
  const { values, errors, onChange } = rest;
  if (!PWD_REVIEW_FIELDS.some((f) => values[f]) && !(open && determined)) return null;
  const shown = PWD_REVIEW_STEPS.filter((s, i) => values[s.asked] || values[s.answered] || values[s.outcome] || i === 0 || values[PWD_REVIEW_STEPS[i - 1]!.answered]);
  return (
    <div className="space-y-3 pt-2">
      <h3 className="text-sm font-semibold text-muted-foreground">If the employer disputes the wage</h3>
      {shown.map((s) => (
        <div key={s.key} className="grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
          <Day {...rest} field={s.asked} label={`${s.name} requested`} hint={s.key === "redetermination" ? "The day the employer asked DOL to look at the wage again (optional)" : undefined} />
          <Day {...rest} field={s.answered} label={`${s.name} answered`} hint={s.key === "balca" ? "The date on BALCA's decision" : "The date on DOL's answer. We'll remind you before the last day to ask for the next review"} />
          <FormField label={`${s.name} outcome`} name={s.outcome} error={errors?.[s.outcome]}>
            <select
              id={s.outcome}
              name={s.outcome}
              value={values[s.outcome] || ""}
              onChange={(e) => onChange(s.outcome, e.target.value || undefined)}
              className={cn(SELECT_CLASS, errors?.[s.outcome] && "border-destructive")}
              aria-invalid={!!errors?.[s.outcome]}
            >
              <option value="">Not set</option>
              {s.outcomes.map((o) => (
                <option key={o} value={o}>
                  {PWD_REVIEW_OUTCOME_LABELS[o]}
                </option>
              ))}
            </select>
          </FormField>
        </div>
      ))}
    </div>
  );
}

const SUPERVISED_HINTS: Record<SupervisedField, string> = {
  supervisedNoticeDate: "The date on DOL's letter requiring it, if it sent one (optional)",
  supervisedAdDueDate: "If the letter or an extension names a day. Otherwise it's 30 days from the letter",
  supervisedAdSentDate: "Stops the reminders",
  supervisedReportAskedDate: "The date on DOL's request for the recruitment report",
  supervisedReportDueDate: "If the request or an extension names a day. Otherwise it's 30 days from the request",
  supervisedReportSentDate: "Stops the reminders",
};

/** Supervised recruitment on a filed ETA 9089: DOL's letter first, and the rest once the case holds any of it. */
export function SupervisedRecruitmentFields({ open, filed, ...rest }: DolReviewFieldsProps & { filed: boolean }) {
  const begun = SUPERVISED_FIELDS.some((f) => rest.values[f]);
  if (!begun && !(open && filed)) return null;
  return (
    <div className="space-y-3 pt-2">
      <h3 className="text-sm font-semibold text-muted-foreground">Supervised recruitment</h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
        {(begun ? SUPERVISED_FIELDS : (["supervisedNoticeDate"] as const)).map((f) => (
          <Day key={f} {...rest} field={f} label={SUPERVISED_LABELS[f]} hint={SUPERVISED_HINTS[f]} ahead={f.endsWith("DueDate")} />
        ))}
      </div>
    </div>
  );
}
