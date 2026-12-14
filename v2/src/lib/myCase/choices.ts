import { ASYLUM_OFFICES, asylumOfficeLabel } from "@/lib/asylumOffices";
import { TPS_COUNTRY_CHOICES } from "@convex/lib/tps";
import { SERVICE_CENTER_CHOICES, WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";

/** The choices of each `choice` field on the person's own case page, from the lists the case form uses. */
export const MY_CASE_CHOICES: Record<string, readonly { value: string; label: string }[]> = {
  i140ServiceCenter: SERVICE_CENTER_CHOICES,
  pwdWageLevel: WAGE_LEVEL_CHOICES,
  asylumOffice: ASYLUM_OFFICES.map((o) => ({ value: o.id, label: asylumOfficeLabel(o) })),
  // The countries with a TPS designation since 2025, by the Federal Register's names (convex/lib/tps.ts).
  tpsCountry: TPS_COUNTRY_CHOICES,
};

/** What a person's own road rests on, picked while it's still empty. */
export const BASIS_CHOICES = [
  { value: "employment", label: "Employment-based" },
  { value: "family", label: "Through family" },
  { value: "asylum", label: "Asylum" },
  // Offered only while TPS_ROAD is on (useTpsRoadOpen).
  { value: "tps", label: "Temporary Protected Status" },
] as const;

/** A choice field's saved value as it reads. */
export function choiceLabel(field: string, value: string): string {
  return MY_CASE_CHOICES[field]?.find((c) => c.value === value)?.label ?? value;
}
