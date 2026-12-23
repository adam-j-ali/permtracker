/**
 * One fact of a case changed where it's shown (src/components/cases/detail/Fact.tsx), by the case form's own rules: the
 * same dates worked out from it or cleared by it (cascadeFieldChange), the same order between fields and earliest and
 * latest days (useDateFieldValidation), and the same check of the whole case (validateCaseForm). Only what changed is
 * sent, so a tab left open never writes back an older value of another field.
 */
import { initializeFormData } from "@/components/forms/case-form.helpers";
import { cascadeFieldChange } from "@/hooks/useFormCalculations";
import { checkFieldDisabled, validateDateField } from "@/hooks/useDateFieldValidation";
import { getFieldLabel, stripIncompleteRecruitmentEntries, validateCaseForm, type CaseFormData } from "@/lib/forms/case-form-schema";
import { formatDateForDisplay, getAllDateConstraints } from "@/lib/forms/date-constraints";
import { prepareUpdatePayload } from "@/lib/forms/prepareUpdatePayload";

export type FactField = keyof CaseFormData;
export type FactValue = string | number | boolean | undefined;

const none = (v: unknown) => v === undefined || v === null || v === "";
const same = (a: unknown, b: unknown) => a === b || (none(a) && none(b));

export interface FactPlan {
  /** What to send to `cases.update`; empty when nothing changed. */
  payload: Record<string, unknown>;
  /** What else the change does, in a sentence each, said before it's saved. */
  also: string[];
  /** What the form would say under the box without stopping the save, or null. */
  doubt: string | null;
  /** Why it can't be saved, or null. */
  problem: string | null;
}

/** What saving `value` in `field` would do to the case. */
export function planFactEdit(caseData: Record<string, unknown>, field: FactField, value: FactValue): FactPlan {
  const before = initializeFormData("edit", caseData);
  const next = none(value) ? undefined : value;
  if (same(before[field], next)) return { payload: {}, also: [], doubt: null, problem: null };

  const typed = { ...before, [field]: next } as CaseFormData;
  const { updates } = cascadeFieldChange(before, typed, field);
  const after = { ...typed, ...updates } as CaseFormData;

  const others = (Object.keys(updates) as FactField[]).filter((f) => f !== field && !same(before[f], after[f]));
  const payload = prepareUpdatePayload(Object.fromEntries([field, ...others].map((f) => [f, none(after[f]) ? undefined : after[f]])));
  const also = others.map((f) =>
    none(after[f]) ? `${getFieldLabel(f)} will be cleared.` : `${getFieldLabel(f)} will be ${formatDateForDisplay(String(after[f]))}.`,
  );

  // Its place among the other dates, in the words the form says under the box: a field that waits for another can't be
  // filled, and a day outside the usual range is said and still saved, as the form does.
  const waits = none(next) ? undefined : checkFieldDisabled(field, before);
  const doubt = typeof next === "string" && field.endsWith("Date") ? (validateDateField(field, next, getAllDateConstraints(typed)[field], typed).error ?? null) : null;
  if (waits?.disabled) return { payload, also, doubt: null, problem: `${waits.reason}.` };

  const errors = validateCaseForm(stripIncompleteRecruitmentEntries(after)).errors;
  // The edited date's own trouble comes first: its own error, then its place among the other dates, then what it upsets.
  const own = errors.find((e) => e.field === field);
  const first = errors[0];
  const problem = own ? own.message : first ? (doubt ?? `${getFieldLabel(first.field, after)}: ${first.message}`) : null;
  return { payload, also, doubt: problem ? null : doubt, problem };
}
