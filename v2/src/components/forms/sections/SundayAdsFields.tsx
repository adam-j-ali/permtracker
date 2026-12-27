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
import { JOURNAL_AD_RULE, SECOND_AD_QUICK_PICK_DAYS, secondAdInJournal, SUNDAY_ADS_MIN_GAP_DAYS } from "@/lib/perm";
import { daysBetween } from "@/lib/time";

import { SectionDateField } from "./SectionDateField";

/** "A Sunday, 14 days after the first ad", once both days hold; otherwise the field says its rule. */
function gapSaid({ sundayAdFirstDate: first, sundayAdSecondDate: second }: CaseFormData): string | undefined {
  if (!first || !second || !isSunday(first) || !isSunday(second)) return undefined;
  const gap = daysBetween(first, second);
  return gap >= SUNDAY_ADS_MIN_GAP_DAYS ? `A Sunday, ${gap} days after the first ad` : undefined;
}

/** The two ads' days, with one-tap picks for the second once the first is a Sunday. */
export function SundayAdDates() {
  const { formData, onChange, onDateChange } = useFormSectionContext();
  const journal = secondAdInJournal(formData);
  const first = formData.sundayAdFirstDate;

  const pickSecond = (days: number) => {
    if (!first) return;
    const day = addDaysToISO(first, days);
    onChange("sundayAdSecondDate", day);
    onDateChange("sundayAdSecondDate", day);
  };

  return (
    <>
      <SectionDateField field="sundayAdFirstDate" label="First Sunday ad" fallbackHint="Must be a Sunday" ownHint="The Sunday it ran." sundayOnly />
      <div className="space-y-2">
        <SectionDateField
          field="sundayAdSecondDate"
          label={journal ? "Professional journal ad" : "Second Sunday ad"}
          hint={journal ? undefined : gapSaid(formData)}
          fallbackHint={journal ? undefined : "Must be a Sunday, after first ad"}
          ownHint={journal ? "The day it ran in the journal." : (gapSaid(formData) ?? "A later Sunday than the first.")}
          sundayOnly={!journal}
        />
        {!journal && first && isSunday(first) ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Quick select:</span>
            {SECOND_AD_QUICK_PICK_DAYS.map((days) => (
              <Button
                key={days}
                type="button"
                variant="outline"
                onClick={() => pickSecond(days)}
                aria-label={`Set second Sunday ad to ${days} days after first ad`}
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
  return <PublicationName field="sundayAdNewspaper" label="Newspaper" hint="Publication name (optional)" placeholder="e.g., New York Times" />;
}

/** A journal ad in place of the second Sunday ad: asked of a professional occupation, never assumed. */
export function JournalAdFields() {
  const { formData, onChange } = useFormSectionContext();
  if (!formData.isProfessionalOccupation) return null;
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 @2xl:grid-cols-3">
      <div className="flex items-start gap-3 @2xl:col-span-2">
        <Checkbox
          id="sundayAdSecondInJournal"
          checked={formData.sundayAdSecondInJournal || false}
          onCheckedChange={(checked) => onChange("sundayAdSecondInJournal", checked === true)}
          aria-describedby="sundayAdSecondInJournal-rule"
          className="mt-0.5"
        />
        <div className="space-y-1">
          <Label htmlFor="sundayAdSecondInJournal" className="cursor-pointer leading-snug font-semibold">
            Use a professional journal ad in place of the second Sunday ad
          </Label>
          <p id="sundayAdSecondInJournal-rule" className="text-sm text-muted-foreground">
            {JOURNAL_AD_RULE}
          </p>
        </div>
      </div>
      {secondAdInJournal(formData) ? <PublicationName field="sundayAdJournalName" label="Journal" hint="Journal name (optional)" /> : null}
    </div>
  );
}
