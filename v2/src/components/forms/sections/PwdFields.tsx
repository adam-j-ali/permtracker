"use client";

import { useRef, useState, type ReactNode } from "react";

import { DolNumberFinder } from "@/components/forms/DolNumberFinder";
import { DolRecordRow, useDolRecordFill, type FillField } from "@/components/forms/DolRecordFill";
import { FormField } from "@/components/forms/FormField";
import { useNotYetAValue } from "@/components/forms/notYetAValue";
import { SelectInput } from "@/components/forms/SelectInput";
import { useFormSectionContext, type FormSectionContextValue } from "@/components/forms/useCaseFormSection";
import { CharLimit } from "@/components/ui/char-limit";
import { Input } from "@/components/ui/input";
import { WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { numberOf, NUMBER_LOOKS } from "@/lib/flagCaseNumber";
import { pwdExpirationDoubt } from "@/lib/perm";
import { eta9089Filed, type FiledInput } from "@convex/lib/perm/filed";
import { shortDate } from "@convex/lib/months";
import { offeredWageWarning } from "@convex/lib/offeredWage";
import { easternDay } from "@convex/lib/time";

import { SectionDateField } from "./SectionDateField";

const NUMBER_MAX = 50;
const CENTS = 100;

/** The same boxes in a case manager's words, and in plain ones for the person whose case it is. */
const WORDS = {
  firm: {
    filed: "Filing date",
    determined: "Determination date",
    expires: "Expiration date",
    number: "PWD case number",
    numberHint: "DOL case number (optional)",
    wage: "Wage amount",
    wageHint: "Annual wage in USD (optional)",
    offered: "Offered wage",
    offeredHint: "What the employer offers, a year in USD (optional)",
    level: "Wage level",
    levelHint: "DOL wage level (optional)",
    pickLevel: "Select wage level",
  },
  own: {
    filed: "Filed",
    determined: "Determined",
    expires: "Valid until",
    number: "Wage request number",
    numberHint: "It starts with P. Your employer or its law firm has it.",
    wage: "DOL's prevailing wage",
    wageHint: "What DOL says the job has to pay, in dollars a year.",
    offered: "The wage you're offered",
    offeredHint: "In dollars a year.",
    level: "Wage level",
    levelHint: "On DOL's wage determination.",
    pickLevel: "Choose one",
  },
} as const satisfies Record<FormSectionContextValue["side"], Record<string, string>>;

/** What to look at again in the last day the wage holds, said to the person who can type it. */
function validityWarning(values: CaseFormData): string | undefined {
  if (!values.pwdExpirationDate) return undefined;
  const { ruleGives, over } = pwdExpirationDoubt(values.pwdDeterminationDate, values.pwdExpirationDate, easternDay());
  if (ruleGives) return `By DOL's rule it's ${shortDate(ruleGives)}. Keep another day only if DOL's letter says it.`;
  return over && !eta9089Filed(values as FiledInput) ? "That day has gone by." : undefined;
}

/** The day the wage request went in, the day DOL set the wage, and the last day that wage holds. */
export function PwdDays() {
  const { side, formData } = useFormSectionContext();
  const words = WORDS[side];
  return (
    <>
      <SectionDateField field="pwdFilingDate" label={words.filed} fallbackHint="Date PWD application was filed" ownHint="The day your employer sent it to DOL." />
      <SectionDateField
        field="pwdDeterminationDate"
        label={words.determined}
        fallbackHint="Determination date triggers expiration calculation"
        ownHint="The day DOL set the wage."
      />
      <SectionDateField
        field="pwdExpirationDate"
        label={words.expires}
        hint="Auto-calculated based on determination date"
        ownHint="The last day this wage holds, worked out from the day DOL set it."
        warning={side === "own" ? validityWarning(formData) : undefined}
        workedOut={side === "firm"}
      />
    </>
  );
}

/** The wage request's own number, with the ways to find it and to fill the rest from DOL's record under it. */
export function PwdNumberField() {
  const { side, formData, errors, onChange } = useFormSectionContext();
  const words = WORDS[side];
  const typed = formData.pwdCaseNumber ?? "";
  // A number the case already held stays as it is.
  const [opened] = useState(typed);
  const [left, setLeft] = useState(false);
  const wrong = side === "own" && typed && typed !== opened && !numberOf("pwd", typed) ? NUMBER_LOOKS.pwd : null;
  const box = useRef<HTMLInputElement>(null);
  useNotYetAValue(box, wrong);
  const reading = useDolRecordFill(formData as unknown as Record<string, unknown>, onChange as FillField);
  // A person's own number fills their wage request in at once, as it does everywhere else on their case.
  const change = (next: string) => {
    const whole = side === "own" ? numberOf("pwd", next) : null;
    onChange("pwdCaseNumber", whole || next || undefined);
    if (whole && whole !== typed) void reading.fill(whole);
  };
  return (
    <div className="min-w-0 space-y-2">
      <FormField label={words.number} name="pwdCaseNumber" error={(left && wrong) || errors.pwdCaseNumber} hint={words.numberHint}>
        <CharLimit max={NUMBER_MAX}>
          <Input
            ref={box}
            id="pwdCaseNumber"
            name="pwdCaseNumber"
            type="text"
            value={typed}
            onChange={(event) => change(event.target.value)}
            onBlur={() => setLeft(true)}
            onInvalid={() => setLeft(true)}
            aria-invalid={!!errors.pwdCaseNumber || (left && !!wrong)}
            data-private
            placeholder="e.g., P-100-26045-123456"
          />
        </CharLimit>
      </FormField>
      {typed ? (
        <DolRecordRow number={typed} reading={reading} />
      ) : (
        <DolNumberFinder program="pwd" day={formData.pwdFilingDate} onPick={change} />
      )}
    </div>
  );
}

function WageField({ field, label, hint, placeholder }: { field: "pwdWageAmount" | "offeredWageAmount"; label: string; hint: ReactNode; placeholder: string }) {
  const { formData, errors, onChange } = useFormSectionContext();
  const [miss, setMiss] = useState(false);
  const set = (typed: string, round = false) => {
    const amount = Number(typed);
    setMiss(false);
    onChange(field, (typed === "" ? undefined : round ? Math.round(amount * CENTS) / CENTS : amount) as CaseFormData[typeof field]);
  };
  return (
    <FormField label={label} name={field} error={miss ? "Type the wage in digits, like 85000." : errors[field]} hint={hint}>
      <Input
        id={field}
        name={field}
        type="number"
        value={formData[field] ?? ""}
        onChange={(event) => set(event.target.value)}
        onBlur={(event) => (Number(event.target.value) > 0 ? set(event.target.value, true) : undefined)}
        // The case manager's form leaves this to the browser's own bubble.
        onInvalid={(event) => setMiss(event.currentTarget.validity.badInput && !!event.currentTarget.form?.noValidate)}
        aria-invalid={miss || !!errors[field]}
        placeholder={placeholder}
        min="0"
        step="0.01"
      />
    </FormField>
  );
}

/** The wage DOL set, the one the employer offers beside it once a case may keep it, and DOL's level for the job. */
export function PwdWageFields({ offeredWageOpen }: { offeredWageOpen: boolean }) {
  const { side, formData, errors, onChange } = useFormSectionContext();
  const words = WORDS[side];
  const under = offeredWageWarning(formData);
  return (
    <>
      <WageField field="pwdWageAmount" label={words.wage} hint={words.wageHint} placeholder="e.g., 85000.00" />
      {offeredWageOpen || formData.offeredWageAmount !== undefined ? (
        <WageField
          field="offeredWageAmount"
          label={words.offered}
          hint={under ? <span role="status" className="font-semibold text-data-bad-ink">{under}</span> : words.offeredHint}
          placeholder="e.g., 90000.00"
        />
      ) : null}
      <FormField label={words.level} name="pwdWageLevel" error={errors.pwdWageLevel} hint={words.levelHint}>
        <SelectInput
          id="pwdWageLevel"
          name="pwdWageLevel"
          value={formData.pwdWageLevel || ""}
          onChange={(event) => onChange("pwdWageLevel", event.target.value || undefined)}
          aria-invalid={!!errors.pwdWageLevel}
          options={[...WAGE_LEVEL_CHOICES]}
          placeholder={words.pickLevel}
        />
      </FormField>
    </>
  );
}
