"use client";

import { addDaysToISO } from "@convex/lib/dateValidation";
import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { Button } from "@/components/ui/button";
import { CharLimit } from "@/components/ui/char-limit";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSunday, PUBLICATION_NAME_MAX, type CaseFormData } from "@/lib/forms/case-form-schema";
import {
  adName,
  adOnSunday,
  adWords,
  JOURNAL_AD_RULE,
  NO_SUNDAY_PAPER_LABEL,
  NO_SUNDAY_PAPER_RULE,
  SECOND_AD_QUICK_PICK_DAYS,
  secondAdInJournal,
  secondAdMinGapDays,
} from "@/lib/perm";
import { daysBetween } from "@/lib/time";

import { SectionDateField } from "./SectionDateField";

/** "A Sunday, 14 days after the first ad", once both days hold; otherwise the field says its rule. */
function gapSaid(c: CaseFormData): string | undefined {
  const { sundayAdFirstDate: first, sundayAdSecondDate: second } = c;
  if (!first || !second) return undefined;
  if ([first, second].some((day, i) => adOnSunday(i ? "second" : "first", c) && !isSunday(day))) return undefined;
  const gap = daysBetween(first, second);
  if (gap < secondAdMinGapDays(c)) return undefined;
  return `${c.noSundayPaper ? "" : "A Sunday, "}${gap} ${gap === 1 ? "day" : "days"} after the first ad`;
}

/** The two ads' days, with one-tap picks for the second once the first is a Sunday. */
export function SundayAdDates() {
  const { formData, onChange, onDateChange } = useFormSectionContext();
  const journal = secondAdInJournal(formData);
  const first = formData.sundayAdFirstDate;
  const firstOnSunday = adOnSunday("first", formData);
  const secondOnSunday = adOnSunday("second", formData);

  const pickSecond = (days: number) => {
    if (!first) return;
    const day = addDaysToISO(first, days);
    onChange("sundayAdSecondDate", day);
    onDateChange("sundayAdSecondDate", day);
  };

  return (
    <>
      <SectionDateField
        field="sundayAdFirstDate"
        label={adName("first", formData)}
        fallbackHint={firstOnSunday ? "Must be a Sunday" : undefined}
        ownHint={firstOnSunday ? "The Sunday the ad ran." : "The day the ad ran."}
        sundayOnly={firstOnSunday}
      />
      <div className="space-y-2">
        <SectionDateField
          field="sundayAdSecondDate"
          label={adName("second", formData)}
          hint={journal ? undefined : gapSaid(formData)}
          fallbackHint={journal ? undefined : secondOnSunday ? "Must be a Sunday, after first ad" : "After the first ad"}
          ownHint={journal ? "The day the ad ran in the journal." : (gapSaid(formData) ?? (secondOnSunday ? "A later Sunday than the first." : "A later day than the first."))}
          sundayOnly={secondOnSunday}
        />
        {!journal && first && (!firstOnSunday || isSunday(first)) ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Quick select:</span>
            {SECOND_AD_QUICK_PICK_DAYS.map((days) => (
              <Button
                key={days}
                type="button"
                variant="outline"
                onClick={() => pickSecond(days)}
                aria-label={`Set ${adWords("second Sunday ad", formData)} to ${days} days after first ad`}
              >
                +{days} days
              </Button>
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}

function PublicationName({
  field,
  label,
  hint,
  placeholder,
}: {
  field: "sundayAdNewspaper" | "sundayAdJournalName";
  label: string;
  hint: string;
  placeholder?: string;
}) {
  const { formData, errors, onChange } = useFormSectionContext();
  return (
    <FormField label={label} name={field} error={errors[field]} hint={hint}>
      <CharLimit max={PUBLICATION_NAME_MAX}>
        <Input
          id={field}
          name={field}
          type="text"
          value={formData[field] || ""}
          onChange={(event) => onChange(field, event.target.value || undefined)}
          aria-invalid={!!errors[field]}
          placeholder={placeholder}
        />
      </CharLimit>
    </FormField>
  );
}

export function NewspaperField() {
  return <PublicationName field="sundayAdNewspaper" label="Newspaper" hint="Publication name" placeholder="e.g., New York Times" />;
}

/** One of the ads' choices: a box to tick, with the rule it's allowed under beneath it. */
function AdChoice({ field, label, rule }: { field: "noSundayPaper" | "sundayAdSecondInJournal"; label: string; rule: string }) {
  const { formData, onChange } = useFormSectionContext();
  return (
    <div className="flex items-start gap-3 @2xl:col-span-2">
      <Checkbox
        id={field}
        checked={formData[field] || false}
        onCheckedChange={(checked) => onChange(field, checked === true)}
        aria-describedby={`${field}-rule`}
        className="mt-0.5"
      />
      <div className="space-y-1">
        <Label htmlFor={field} className="cursor-pointer leading-snug font-semibold">
          {label}
        </Label>
        <p id={`${field}-rule`} className="text-sm text-muted-foreground">
          {rule}
        </p>
      </div>
    </div>
  );
}

/**
 * The ads' choices, each the person's own and never assumed: a rural area with no Sunday paper, and, for a professional
 * occupation, a journal ad in place of the second.
 */
export function AdChoiceFields() {
  const { formData } = useFormSectionContext();
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 @2xl:grid-cols-3">
      <AdChoice field="noSundayPaper" label={NO_SUNDAY_PAPER_LABEL} rule={NO_SUNDAY_PAPER_RULE} />
      {formData.isProfessionalOccupation ? (
        <>
          <AdChoice
            field="sundayAdSecondInJournal"
            label={adWords("Use a professional journal ad in place of the second Sunday ad", formData)}
            rule={JOURNAL_AD_RULE}
          />
          {secondAdInJournal(formData) ? <PublicationName field="sundayAdJournalName" label="Journal" hint="Journal name" /> : null}
        </>
      ) : null}
    </div>
  );
}
