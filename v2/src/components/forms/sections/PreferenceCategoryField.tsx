"use client";

import { FormField } from "@/components/forms/FormField";
import { EB_CATEGORIES, EB_CATEGORY_LABELS, i140CategoryFor, isEbCategory } from "@/lib/perm";
import { cn } from "@/lib/utils";

/**
 * The preference category the select shows: the subclass when the case has one, otherwise the older I-140 category
 * where it names one subclass alone (EB-2, the national interest waiver). An older EB-1 or EB-3 doesn't say which
 * kind, so the select keeps it on show as itself until one is picked.
 */
function categoryShown(values: { ebCategory?: string; i140Category?: string }): string {
  if (values.ebCategory) return values.ebCategory;
  if (values.i140Category === "EB-2" || values.i140Category === "EB-2-NIW") return values.i140Category;
  if (values.i140Category === "EB-1" || values.i140Category === "EB-3") return `older-${values.i140Category}`;
  return "";
}

export interface PreferenceCategoryFieldProps {
  values: { ebCategory?: string; i140Category?: string };
  errors?: Record<string, string>;
  onChange: (field: "ebCategory" | "i140Category", value: string | undefined) => void;
  className?: string;
}

/**
 * An employment case's preference category, with its subclass. The older I-140 category follows it
 * (lib/perm/greenCard.ts). It's asked with the case's basic information because it decides the case's road: EB-2 and
 * EB-3 need a PERM first, the other categories start at their petition (needsLaborCertification).
 */
export function PreferenceCategoryField({ values, errors, onChange, className }: PreferenceCategoryFieldProps) {
  const shownCategory = categoryShown(values);
  const error = errors?.ebCategory || errors?.i140Category;
  return (
    <FormField
      label="Preference category"
      name="ebCategory"
      error={error}
      className={className}
      hint="The employment-based category and its kind. It names the visa bulletin line, and says whether a PERM comes first."
    >
      <select
        id="ebCategory"
        name="ebCategory"
        value={shownCategory}
        onChange={(event) => {
          const picked = event.target.value;
          if (!isEbCategory(picked)) {
            onChange("ebCategory", undefined);
            onChange("i140Category", undefined);
            return;
          }
          onChange("ebCategory", picked);
          onChange("i140Category", i140CategoryFor(picked));
        }}
        className={cn(
          // 16px on a phone (iOS zooms into anything smaller) and 44px tall to tap.
          "flex min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 py-2 text-base md:text-sm",
          "ring-offset-background placeholder:text-muted-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "disabled:cursor-not-allowed disabled:text-muted-foreground",
          "transition-colors shadow-hard-sm",
          error && "border-destructive"
        )}
        aria-invalid={!!error}
      >
        <option value="">Select category (optional)</option>
        {shownCategory.startsWith("older-") ? (
          <option value={shownCategory} disabled>
            {`${values.i140Category}, kind not picked yet`}
          </option>
        ) : null}
        {EB_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {EB_CATEGORY_LABELS[c]}
          </option>
        ))}
      </select>
    </FormField>
  );
}
