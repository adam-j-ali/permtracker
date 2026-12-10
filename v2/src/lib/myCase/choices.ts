import { ASYLUM_OFFICES, asylumOfficeLabel } from "@/lib/asylumOffices";
import { SERVICE_CENTER_CHOICES, WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";

/** The choices of each `choice` field on the person's own case page, from the lists the case form uses. */
export const MY_CASE_CHOICES: Record<string, readonly { value: string; label: string }[]> = {
  i140ServiceCenter: SERVICE_CENTER_CHOICES,
  pwdWageLevel: WAGE_LEVEL_CHOICES,
  asylumOffice: ASYLUM_OFFICES.map((o) => ({ value: o.id, label: asylumOfficeLabel(o) })),
};

/** What a person's own road rests on, picked while it's still empty. */
export const BASIS_CHOICES = [
  { value: "employment", label: "Employment-based" },
  { value: "family", label: "Through family" },
  { value: "asylum", label: "Asylum" },
] as const;

/** A choice field's saved value as it reads. */
export function choiceLabel(field: string, value: string): string {
  return MY_CASE_CHOICES[field]?.find((c) => c.value === value)?.label ?? value;
}
