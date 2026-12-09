import { SERVICE_CENTER_CHOICES, WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";

/** The choices of each `choice` field on the person's own case page, from the lists the case form uses. */
export const MY_CASE_CHOICES: Record<string, readonly { value: string; label: string }[]> = {
  i140ServiceCenter: SERVICE_CENTER_CHOICES,
  pwdWageLevel: WAGE_LEVEL_CHOICES,
};

/** A choice field's saved value as it reads. */
export function choiceLabel(field: string, value: string): string {
  return MY_CASE_CHOICES[field]?.find((c) => c.value === value)?.label ?? value;
}
