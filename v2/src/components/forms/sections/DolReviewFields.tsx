"use client";

import {
  PWD_REVIEW_FIELDS,
  PWD_REVIEW_OUTCOME_LABELS,
  PWD_REVIEW_STEPS,
  SUPERVISED_FIELDS,
  SUPERVISED_LABELS,
  type DolReviewFacts,
  type PwdReviewStep,
  type SupervisedField,
} from "@convex/lib/dolReviewSteps";
import { SUPERVISED_ANSWER_DAYS } from "@convex/lib/perm/deadlines/dolReviewDeadlines";
import { PWD_RFI_FIELDS, PWD_RFI_LABELS, type PwdRfiFacts, type PwdRfiField } from "@convex/lib/perm/deadlines/pwdRfi";
import { easternDay } from "@convex/lib/time";
import { DateInput } from "@/components/forms/DateInput";
import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import type { CaseSide } from "@/lib/forms/caseSide";
import { cn } from "@/lib/utils";
import { SELECT_CLASS } from "./caseFieldRenderers";

function Day<F extends string>({
  field,
  label,
  hint,
  min,
  ahead = false,
  values,
  errors,
  onChange,
}: {
  field: F;
  label: string;
  hint?: string;
  /** The day it can't come before. */
  min?: string | null;
  /** A day that may still be to come. */
  ahead?: boolean;
  values: Partial<Record<F, string | null>>;
  errors?: Record<string, string>;
  onChange: (field: F, value: string | undefined) => void;
}) {
  return (
    <FormField label={label} name={field} error={errors?.[field]} hint={hint}>
      <DateInput
        id={field}
        name={field}
        value={values[field] || ""}
        onChange={(e) => onChange(field, e.target.value || undefined)}
        minDate={min ?? undefined}
        maxDate={ahead ? undefined : easternDay()}
        error={!!errors?.[field]}
      />
    </FormField>
  );
}

/** DOL's request for more information on the wage request, in a case manager's words and in the person's own. */
const RFI_WORDS: Record<CaseSide, Record<PwdRfiField, { label: string; hint: string }>> = {
  firm: {
    pwdRfiReceivedDate: { label: PWD_RFI_LABELS.pwdRfiReceivedDate, hint: "If DOL asked for more information" },
    pwdRfiDueDate: { label: PWD_RFI_LABELS.pwdRfiDueDate, hint: "The day printed on DOL's notice. We'll remind you before then" },
    pwdRfiSubmittedDate: { label: PWD_RFI_LABELS.pwdRfiSubmittedDate, hint: "Stops the reminders" },
  },
  own: {
    pwdRfiReceivedDate: { label: "DOL asked", hint: "The day DOL's question came. DOL writes to your employer or the law firm." },
    pwdRfiDueDate: { label: "Answer due", hint: "The day printed on DOL's notice. We'll remind you before then." },
    pwdRfiSubmittedDate: { label: "Answered", hint: "The day the answer went to DOL. That stops the reminders." },
  },
};

/** Whether the case can hold DOL's question: once the request is in and no wage is back, or while it holds a day of one. */
export const takesPwdRfi = (c: PwdRfiFacts & { pwdFilingDate?: string; pwdDeterminationDate?: string }): boolean =>
  PWD_RFI_FIELDS.some((f) => c[f]) || (!!c.pwdFilingDate && !c.pwdDeterminationDate);

export function PwdRfiFields() {
  const { side, formData, errors, onChange } = useFormSectionContext();
  if (!takesPwdRfi(formData)) return null;
  return PWD_RFI_FIELDS.map((field) => (
    <Day
      key={field}
      field={field}
      {...RFI_WORDS[side][field]}
      min={field === "pwdRfiReceivedDate" ? formData.pwdFilingDate : formData.pwdRfiReceivedDate}
      ahead={field === "pwdRfiDueDate"}
      values={formData}
      errors={errors}
      onChange={onChange}
    />
  ));
}

/** Whether the case can hold a wage review: once DOL has set the wage and it may keep one, or while it holds any of one. */
export const takesPwdReview = (c: DolReviewFacts & { pwdDeterminationDate?: string }, open: boolean): boolean =>
  PWD_REVIEW_FIELDS.some((f) => c[f]) || (open && !!c.pwdDeterminationDate);

const OWN_REVIEWS: Record<PwdReviewStep["key"], string> = {
  redetermination: "First, DOL looks at the wage again. DOL calls this a redetermination.",
  director: "Then the director of DOL's wage center can look at the wage.",
  balca: "Last comes BALCA, DOL's board of appeals.",
};

interface ReviewWords {
  heading: string | null;
  asked: string;
  askedHint?: string;
  answered: string;
  answeredHint: string;
  outcome: string;
}

/** One look at a disputed wage, in a case manager's words and in the person's own. */
const REVIEW_WORDS: Record<CaseSide, (step: PwdReviewStep) => ReviewWords> = {
  firm: ({ key, name }) => ({
    heading: null,
    asked: `${name} requested`,
    askedHint: key === "redetermination" ? "The day the employer asked DOL to look at the wage again" : undefined,
    answered: `${name} answered`,
    answeredHint: key === "balca" ? "The date on BALCA's decision" : "The date on DOL's answer. We'll remind you before the last day to ask for the next review",
    outcome: `${name} outcome`,
  }),
  own: ({ key }) => ({
    heading: OWN_REVIEWS[key],
    asked: "Asked",
    askedHint: "The day your employer asked.",
    answered: "Answered",
    answeredHint: key === "balca" ? "The date on BALCA's decision." : "The date on DOL's answer. We'll remind you before the last day to ask for the next look.",
    outcome: "The answer",
  }),
};

/**
 * A wage determination DOL is asked to look at again, one step at a time: the next step's days show once DOL has answered
 * the one before it, and a step the case holds anything of always shows.
 */
export function PwdReviewFields({ open }: { open: boolean }) {
  const { side, formData: values, errors, onChange } = useFormSectionContext();
  if (!takesPwdReview(values, open)) return null;
  const shown = PWD_REVIEW_STEPS.filter((s, i) => values[s.asked] || values[s.answered] || values[s.outcome] || i === 0 || values[PWD_REVIEW_STEPS[i - 1]!.answered]);
  const day = { values, errors, onChange };
  return (
    <div className="space-y-3 pt-2">
      {side === "firm" ? <h3 className="text-sm font-semibold text-muted-foreground">If the employer disputes the wage</h3> : null}
      {shown.map((s) => {
        const words = REVIEW_WORDS[side](s);
        return (
          <div key={s.key} role={words.heading ? "group" : undefined} aria-label={words.heading ?? undefined}>
            {words.heading ? <p className="mb-2 text-base">{words.heading}</p> : null}
            <div className={cn("grid grid-cols-1 gap-4 @2xl:grid-cols-3 [&>*]:min-w-0", side === "own" && "@md:grid-cols-2")}>
              <Day {...day} field={s.asked} label={words.asked} hint={words.askedHint} />
              <Day {...day} field={s.answered} label={words.answered} hint={words.answeredHint} />
              <FormField label={words.outcome} name={s.outcome} error={errors[s.outcome]}>
                <select
                  id={s.outcome}
                  name={s.outcome}
                  value={values[s.outcome] || ""}
                  onChange={(e) => onChange(s.outcome, e.target.value || undefined)}
                  className={cn(SELECT_CLASS, errors[s.outcome] && "border-destructive")}
                  aria-invalid={!!errors[s.outcome]}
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
          </div>
        );
      })}
    </div>
  );
}

/** Supervised recruitment's days, in a case manager's words and in the person's own. */
const SUPERVISED_WORDS: Record<CaseSide, Record<SupervisedField, { label: string; hint: string }>> = {
  firm: {
    supervisedNoticeDate: { label: SUPERVISED_LABELS.supervisedNoticeDate, hint: "The date on DOL's letter requiring this, if DOL sent one" },
    supervisedAdDueDate: { label: SUPERVISED_LABELS.supervisedAdDueDate, hint: "If the letter or an extension names a day. Otherwise the due date is 30 days from the letter" },
    supervisedAdSentDate: { label: SUPERVISED_LABELS.supervisedAdSentDate, hint: "Stops the reminders" },
    supervisedReportAskedDate: { label: SUPERVISED_LABELS.supervisedReportAskedDate, hint: "The date on DOL's request for the recruitment report" },
    supervisedReportDueDate: { label: SUPERVISED_LABELS.supervisedReportDueDate, hint: "If the request or an extension names a day. Otherwise the due date is 30 days from the request" },
    supervisedReportSentDate: { label: SUPERVISED_LABELS.supervisedReportSentDate, hint: "Stops the reminders" },
  },
  own: {
    supervisedNoticeDate: { label: "DOL's letter", hint: "The date on the letter. DOL then checks each ad before your employer runs the ad." },
    supervisedAdDueDate: { label: "Draft ad due", hint: `Leave this empty for ${SUPERVISED_ANSWER_DAYS} days from the letter. Add a day only if the letter names another.` },
    supervisedAdSentDate: { label: "Draft ad sent", hint: "The day the draft ad went to DOL. That stops the reminders." },
    supervisedReportAskedDate: { label: "Report asked for", hint: "The day DOL asked your employer how the recruitment went." },
    supervisedReportDueDate: { label: "Report due", hint: `Leave this empty for ${SUPERVISED_ANSWER_DAYS} days from the day DOL asked.` },
    supervisedReportSentDate: { label: "Report sent", hint: "The day the report went to DOL. That stops the reminders." },
  },
};

/** Whether the case can hold supervised recruitment: once the PERM is filed and it may keep it, or while it holds any of it. */
export const takesSupervised = (c: DolReviewFacts & { eta9089FilingDate?: string }, open: boolean): boolean =>
  SUPERVISED_FIELDS.some((f) => c[f]) || (open && !!c.eta9089FilingDate);

/** Supervised recruitment on a filed ETA 9089: DOL's letter first, and the rest once the case holds any of it. */
export function SupervisedRecruitmentFields({ open }: { open: boolean }) {
  const { side, formData: values, errors, onChange } = useFormSectionContext();
  if (!takesSupervised(values, open)) return null;
  const begun = SUPERVISED_FIELDS.some((f) => values[f]);
  // The report's own days come once DOL has asked for it: on a person's own case they wait until then.
  const early = (f: SupervisedField) => side === "own" && !values[f] && !values.supervisedReportAskedDate && (f === "supervisedReportDueDate" || f === "supervisedReportSentDate");
  return (
    <div className="space-y-3 pt-2">
      {side === "firm" ? <h3 className="text-sm font-semibold text-muted-foreground">Supervised recruitment</h3> : null}
      <div className={cn("grid grid-cols-1 gap-4 @2xl:grid-cols-3 [&>*]:min-w-0", side === "own" && "@md:grid-cols-2")}>
        {SUPERVISED_FIELDS.filter((f) => (begun ? !early(f) : f === "supervisedNoticeDate")).map((f) => (
          <Day key={f} values={values} errors={errors} onChange={onChange} field={f} {...SUPERVISED_WORDS[side][f]} ahead={f.endsWith("DueDate")} />
        ))}
      </div>
    </div>
  );
}
