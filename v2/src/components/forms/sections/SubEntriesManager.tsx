"use client";

import { FormField } from "@/components/forms/FormField";
import { DateInput } from "@/components/forms/DateInput";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PlusIcon, TrashIcon as Trash2 } from "@phosphor-icons/react";
import type { SubEntry } from "@/lib/shared/types";
import { mapFieldToInputName } from "@/components/forms/case-form.helpers";
import { AIRING_DESCRIPTION_MAX } from "@/lib/forms/case-form-schema";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { CharLimit } from "@/components/ui/char-limit";

/** The most airings one method holds. */
const MAX_AIRINGS = 10;

interface SubEntriesManagerProps {
  entries: SubEntry[];
  onChange: (entries: SubEntry[]) => void;
  dateConstraint?: DateConstraint;
  /** Said once, above the days. */
  hint?: string;
  /** "Radio ad", as the picker names it. */
  methodLabel: string;
  required?: boolean;
  /** What's wrong, by field path. */
  errors: Record<string, string>;
  /** Which of the case's methods this is: its boxes' names and its errors' paths. */
  methodIndex: number;
}

export function SubEntriesManager({
  entries,
  onChange,
  dateConstraint,
  hint,
  methodLabel,
  required,
  errors,
  methodIndex,
}: SubEntriesManagerProps) {
  const addEntry = () => {
    if (entries.length < MAX_AIRINGS) {
      onChange([...entries, { date: '', description: '' }]);
    }
  };

  const removeEntry = (index: number) => {
    onChange(entries.filter((_, i) => i !== index));
  };

  const updateEntry = (index: number, field: keyof SubEntry, value: string) => {
    onChange(entries.map((e, i) => i === index ? { ...e, [field]: value } : e));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">
          {methodLabel} Entries ({entries.length})
        </span>
      </div>

      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}

      {entries.map((entry, index) => {
        const dateField = `additionalRecruitmentMethods.${methodIndex}.subEntries.${index}.date`;
        const dateError = errors[dateField];
        const dateName = mapFieldToInputName(dateField);
        const descriptionName = mapFieldToInputName(`additionalRecruitmentMethods.${methodIndex}.subEntries.${index}.description`);

        return (
        <div key={index} className="flex items-start gap-2">
          <div className="flex-1 grid [&>*]:min-w-0 grid-cols-1 gap-2 @2xl:grid-cols-2">
            <FormField
              label={`Date ${index + 1}`}
              name={dateName}
              required={required}
              error={dateError}
            >
              <DateInput
                id={dateName}
                name={dateName}
                value={entry.date || ''}
                onChange={(e) => updateEntry(index, 'date', e.target.value)}
                minDate={dateConstraint?.min}
                maxDate={dateConstraint?.max}
                error={!!dateError}
              />
            </FormField>
            <FormField
              label={`Description ${index + 1}`}
              name={descriptionName}
              hint="e.g., station name, time slot"
            >
              <CharLimit max={AIRING_DESCRIPTION_MAX}>
                <Input
                  id={descriptionName}
                  value={entry.description || ''}
                  onChange={(e) => updateEntry(index, 'description', e.target.value)}
                  placeholder="e.g., WABC morning show"
                />
              </CharLimit>
            </FormField>
          </div>
          {entries.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => removeEntry(index)}
              aria-label={`Remove entry ${index + 1}`}
              className="mt-6 text-destructive hover:text-destructive-text"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
        );
      })}

      {entries.length < MAX_AIRINGS && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addEntry}
          className="w-full"
        >
          <PlusIcon className="h-4 w-4 mr-2" />
          Add entry
        </Button>
      )}
      {entries.length >= MAX_AIRINGS && (
        <p className="text-sm text-muted-foreground" role="status">
          {MAX_AIRINGS} entries is the most one method holds. Remove one to add another.
        </p>
      )}
    </div>
  );
}
