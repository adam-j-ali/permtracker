"use client";

import { GraduationCapIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { Button } from "@/components/ui/button";
import { CharLimit } from "@/components/ui/char-limit";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELD_BOX } from "@/lib/fieldBox";
import { METHOD_DESCRIPTION_MAX, type CaseFormData } from "@/lib/forms/case-form-schema";
import { getMethodDateConstraints, type DateConstraint } from "@/lib/forms/date-constraints";
import { ADDITIONAL_STEPS_REQUIRED, additionalStepOf, additionalStepsNamed, getMethodCategory, secondAdInJournal } from "@/lib/perm";

import { ETHNIC_NEWSPAPER_HINT, RECRUITMENT_METHODS } from "./recruitment-section.constants";
import { SubEntriesManager } from "./SubEntriesManager";

type ExtraStep = CaseFormData["additionalRecruitmentMethods"][number];

const EMPTY_AIRING = { date: "", description: "" };
const EMPTY_STEP: ExtraStep = { method: "", date: "", description: "" };

/** The step under another method: a day that means nothing to the new one is cleared (one day, two days, or airings). */
function withMethod(step: ExtraStep, method: string): ExtraStep {
  const kind = getMethodCategory(method);
  if (kind === getMethodCategory(step.method)) return { ...step, method };
  if (kind === "single-date") return { ...step, method, startDate: undefined, endDate: undefined, subEntries: undefined };
  if (kind === "date-range") return { ...step, method, date: "", subEntries: undefined };
  return { ...step, method, date: "", startDate: undefined, endDate: undefined, subEntries: [EMPTY_AIRING] };
}

/** The case's additional steps, and the ways to change them. */
function useExtraSteps() {
  const { formData, onChange } = useFormSectionContext();
  const steps = formData.additionalRecruitmentMethods || [];
  const save = (next: ExtraStep[]) => onChange("additionalRecruitmentMethods", next);
  const replace = (index: number, step: ExtraStep) => save(steps.map((s, i) => (i === index ? step : s)));
  return {
    steps,
    add: () => save([...steps, EMPTY_STEP]),
    remove: (index: number) => save(steps.filter((_, i) => i !== index)),
    change: (index: number, changes: Partial<ExtraStep>) => replace(index, { ...steps[index]!, ...changes }),
    changeMethod: (index: number, method: string) => replace(index, withMethod(steps[index]!, method)),
  };
}

/** Whether the job needs a degree, which is what asks for the extra steps. The first empty one opens with a yes. */
export function ProfessionalQuestion() {
  const { formData, onChange } = useFormSectionContext();
  const { steps, add } = useExtraSteps();
  const professional = formData.isProfessionalOccupation || false;
  return (
    <>
      <div className="flex items-center gap-3 mb-4">
        <Checkbox
          id="isProfessionalOccupation"
          checked={professional}
          onCheckedChange={(checked) => {
            onChange("isProfessionalOccupation", checked === true);
            if (checked === true && steps.length === 0) add();
          }}
        />
        <div className="flex items-center gap-2">
          <GraduationCapIcon className="h-5 w-5 text-muted-foreground" />
          <Label htmlFor="isProfessionalOccupation" className="font-semibold cursor-pointer">
            Professional occupation
          </Label>
        </div>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Check if the position requires a Bachelor&apos;s degree or higher.{" "}
        Professional occupations require {ADDITIONAL_STEPS_REQUIRED} additional recruitment methods.
        {professional && !secondAdInJournal(formData) && (
          <>{" "}A professional journal ad can sometimes take the place of the second Sunday ad: see the box under the Sunday ads.</>
        )}
      </p>
    </>
  );
}

/** How many of the additional steps are still to choose, until there are enough different ones. */
function StepsStillNeeded({ steps }: { steps: readonly ExtraStep[] }) {
  const named = additionalStepsNamed(steps);
  if (named >= ADDITIONAL_STEPS_REQUIRED) return null;
  return (
    <div className="border-2 border-data-warn p-3 text-sm text-data-warn-ink">
      <p className="font-semibold">
        {named}/{ADDITIONAL_STEPS_REQUIRED} required methods selected
      </p>{" "}
      <p className="text-sm mt-1">
        Professional occupations require {ADDITIONAL_STEPS_REQUIRED} additional recruitment methods per 20 CFR § 656.17(e)
      </p>
      {steps.filter((s) => s.method).length > named && (
        <p className="text-sm mt-1">
          Radio and television ads count as one method, so choose another in place of one of them.
        </p>
      )}
    </div>
  );
}

/** The method picker. One already on another row is greyed and says why; radio and television are one step in the rule. */
function MethodPicker({ step, index, steps, onPick }: { step: ExtraStep; index: number; steps: readonly ExtraStep[]; onPick: (method: string) => void }) {
  const { errors } = useFormSectionContext();
  const others = steps.filter((s, i) => i !== index && s.method).map((s) => s.method);
  return (
    <FormField
      label="Method"
      name={`method-${index}`}
      error={errors[`additionalRecruitmentMethods.${index}.method`]}
      hint={step.method === "local_newspaper" ? ETHNIC_NEWSPAPER_HINT : undefined}
    >
      <select
        id={`method-${index}`}
        value={step.method}
        onChange={(event) => onPick(event.target.value)}
        className={`w-full shadow-hard-sm disabled:cursor-not-allowed disabled:text-muted-foreground ${FIELD_BOX}`}
      >
        <option value="">Select method</option>
        {RECRUITMENT_METHODS.map((opt) => {
          const own = step.method === opt.value;
          const taken = !own && others.includes(opt.value);
          const sameStep = !own && !taken && others.some((m) => additionalStepOf(m) === additionalStepOf(opt.value));
          return (
            <option key={opt.value} value={opt.value} disabled={taken || sameStep}>
              {taken ? `${opt.label} (already added)` : sameStep ? `${opt.label} (radio and TV count as one)` : opt.label}
            </option>
          );
        })}
      </select>
    </FormField>
  );
}

interface StepPart {
  step: ExtraStep;
  index: number;
  onChange: (changes: Partial<ExtraStep>) => void;
}

function StepDay({
  index,
  field,
  name,
  label,
  step,
  onChange,
  rule,
  fallbackHint,
  required,
  disabled,
}: StepPart & {
  field: "date" | "startDate" | "endDate";
  name: string;
  label: string;
  rule: DateConstraint | undefined;
  fallbackHint?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const { errors } = useFormSectionContext();
  const error = errors[`additionalRecruitmentMethods.${index}.${field}`];
  return (
    <FormField label={label} name={name} required={required} error={error} hint={rule?.hint || fallbackHint}>
      <DateInput
        id={name}
        name={name}
        value={step[field] || ""}
        onChange={(event) => onChange({ [field]: event.target.value })}
        minDate={rule?.min}
        maxDate={rule?.max}
        error={!!error}
        disabled={disabled}
      />
    </FormField>
  );
}

function StepDescription({
  step,
  index,
  onChange,
  label = "Description",
  hint = "Optional details",
  placeholder,
}: StepPart & { label?: string; hint?: string; placeholder: string }) {
  return (
    <FormField label={label} name={`method-desc-${index}`} hint={hint}>
      <CharLimit max={METHOD_DESCRIPTION_MAX}>
        <Input
          id={`method-desc-${index}`}
          value={step.description || ""}
          onChange={(event) => onChange({ description: event.target.value })}
          placeholder={placeholder}
        />
      </CharLimit>
    </FormField>
  );
}

/** The days a method takes: a start and an end for a posting, each airing for radio and television, one day for the rest. */
function StepDays(part: StepPart) {
  const { formData, errors } = useFormSectionContext();
  const { step, index, onChange } = part;
  const kind = getMethodCategory(step.method);
  const rules: Partial<Record<"date" | "startDate" | "endDate" | "entryDate", DateConstraint>> = getMethodDateConstraints(formData, kind, step.startDate, index);
  const chosen = !!step.method;

  if (kind === "date-range") {
    return (
      <div className="grid [&>*]:min-w-0 grid-cols-1 gap-3 md:grid-cols-3">
        <StepDay {...part} field="startDate" name={`method-start-${index}`} label="Start date" rule={rules.startDate} required={chosen} />
        <StepDay {...part} field="endDate" name={`method-end-${index}`} label="End date" rule={rules.endDate} disabled={!step.startDate} />
        <StepDescription {...part} placeholder="e.g., posting details" />
      </div>
    );
  }
  if (kind === "sub-entries") {
    return (
      <div className="space-y-3">
        <SubEntriesManager
          entries={step.subEntries || [EMPTY_AIRING]}
          onChange={(subEntries) => onChange({ subEntries })}
          dateConstraint={rules.entryDate}
          methodLabel={RECRUITMENT_METHODS.find((m) => m.value === step.method)?.label || "Entry"}
          required={chosen}
          errors={errors}
          methodIndex={index}
        />
        <StepDescription {...part} label="Overall description" hint="Optional overall description (e.g., targeted metro area)" placeholder="e.g., Metro NYC area" />
      </div>
    );
  }
  return (
    <div className="grid [&>*]:min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
      <StepDay {...part} field="date" name={`method-date-${index}`} label="Date" rule={rules.date} fallbackHint="Date of recruitment activity" required={chosen} />
      <StepDescription {...part} placeholder="e.g., publication name" />
    </div>
  );
}

/** The additional steps themselves, for a job that needs a degree: up to as many as the rule asks for. */
export function ExtraSteps() {
  const { formData } = useFormSectionContext();
  const { steps, add, remove, change, changeMethod } = useExtraSteps();
  if (!formData.isProfessionalOccupation) return null;
  return (
    <div className="overflow-hidden">
      <div className="space-y-4 pt-2">
        <StepsStillNeeded steps={steps} />
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">Additional recruitment methods</h4>
          {steps.map((step, index) => (
            <div key={index} className="grid grid-cols-1 gap-3 bg-tint p-3 [&>*]:min-w-0 border-2 border-border">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-muted-foreground">Method {index + 1}</span>
                {steps.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => remove(index)}
                    aria-label={`Remove method ${index + 1}`}
                    className="h-6 w-6 p-0 text-destructive hover:text-destructive-text"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <MethodPicker step={step} index={index} steps={steps} onPick={(method) => changeMethod(index, method)} />
              <StepDays step={step} index={index} onChange={(changes) => change(index, changes)} />
            </div>
          ))}
          {steps.length < ADDITIONAL_STEPS_REQUIRED ? (
            <Button type="button" variant="outline" size="sm" onClick={add} className="w-full">
              <PlusIcon className="h-4 w-4 mr-2" />
              Add method ({steps.length} of {ADDITIONAL_STEPS_REQUIRED})
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">
              The rule asks for three additional methods (20 CFR § 656.17(e)), so the form holds three. To use a different
              one, change or remove one above.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
