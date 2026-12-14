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
  // The two kinds of I-821D, as its Part 1 asks (convex/lib/perm/greenCard.ts DACA_REQUEST_TYPES).
  dacaRequestType: [
    { value: "initial", label: "My first request" },
    { value: "renewal", label: "A renewal" },
  ],
};

/** What a person's own road rests on, picked while it's still empty. */
export const BASIS_CHOICES = [
  { value: "employment", label: "Employment-based" },
  { value: "family", label: "Through family" },
  { value: "asylum", label: "Asylum" },
  // Each offered only while its switch is on (useOpenRoads: TPS_ROAD, DACA_ROAD).
  { value: "tps", label: "Temporary Protected Status" },
  { value: "daca", label: "DACA" },
] as const;

/** A choice field's saved value as it reads. */
export function choiceLabel(field: string, value: string): string {
  return MY_CASE_CHOICES[field]?.find((c) => c.value === value)?.label ?? value;
}
