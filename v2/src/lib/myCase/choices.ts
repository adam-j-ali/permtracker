import { ASYLUM_OFFICES, asylumOfficeLabel } from "@/lib/asylumOffices";
import { OFFICE_OUTCOMES } from "@convex/lib/caseOutcomes";
import { VISA_REFUSAL_GROUNDS } from "@convex/lib/visaRefusal";
import { petitionKindChoices } from "@convex/lib/petitionKind";
import { TPS_COUNTRY_CHOICES } from "@convex/lib/tps";
import { OTHER_FORMS, otherClassesOf } from "@convex/lib/otherForm";
import { FAMILY_CATEGORIES, FAMILY_CATEGORY_LABELS } from "@convex/lib/perm/greenCard";
import { SERVICE_CENTER_CHOICES, WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";

/** The choices of each `choice` field on the person's own case page, from the lists the case form uses. */
export const MY_CASE_CHOICES: Record<string, readonly { value: string; label: string }[]> = {
  i140ServiceCenter: SERVICE_CENTER_CHOICES,
  pwdWageLevel: WAGE_LEVEL_CHOICES,
  asylumOffice: ASYLUM_OFFICES.map((o) => ({ value: o.id, label: asylumOfficeLabel(o) })),
  // What the asylum office decided (convex/lib/caseOutcomes.ts).
  asylumOfficeOutcome: OFFICE_OUTCOMES,
  // The ground an immigrant visa was refused on (convex/lib/visaRefusal.ts).
  visaRefusalGround: VISA_REFUSAL_GROUNDS,
  // Which kind of special immigrant petition it is (convex/lib/petitionKind.ts). An H-1B case has its own page.
  petitionKind: petitionKindChoices("eb4"),
  // The countries with a TPS designation since 2025, by the Federal Register's names (convex/lib/tps.ts).
  tpsCountry: TPS_COUNTRY_CHOICES,
  // Which other form a case is on, and the visa class an I-129 or an I-539 names (convex/lib/otherForm.ts). The case page
  // offers only the form's own classes (MyCaseField.choices); these name a saved one.
  otherForm: OTHER_FORMS.map((f) => ({ value: f.id, label: `${f.form}: ${f.what}` })),
  otherClass: [...(otherClassesOf("i129") ?? []), ...(otherClassesOf("i539") ?? [])].map((o) => ({ value: o.id, label: o.label })),
  // A family case's line in the visa bulletin, as the case form names it (convex/lib/perm/greenCard.ts).
  familyCategory: FAMILY_CATEGORIES.map((value) => ({ value, label: FAMILY_CATEGORY_LABELS[value] })),
  // The two kinds of I-821D, as its Part 1 asks (convex/lib/perm/greenCard.ts DACA_REQUEST_TYPES).
  dacaRequestType: [
    { value: "initial", label: "My first request" },
    { value: "renewal", label: "A renewal" },
  ],
  // The two rules an N-400 is filed under (convex/lib/perm/greenCard.ts NATURALIZATION_PATHS).
  naturalizationPath: [
    { value: "five", label: "Five years as a permanent resident" },
    { value: "three", label: "Three years married to a U.S. citizen" },
  ],
  // An O-1's petition and how its status is taken up (convex/lib/perm/greenCard.ts YES_NO_TEXT, O1_STATUS_PATHS).
  o1Premium: [
    { value: "yes", label: "Yes, premium processing" },
    { value: "no", label: "No" },
  ],
  o1StatusPath: [
    { value: "consular", label: "A visa stamped at a consulate" },
    { value: "change", label: "A change of status in the United States" },
  ],
  // The two OPT categories of Form I-765 (convex/lib/perm/greenCard.ts OPT_CATEGORIES).
  optCategory: [
    { value: "c3b", label: "After my studies, (c)(3)(B)" },
    { value: "c3c", label: "The STEM extension, (c)(3)(C)" },
  ],
  // The two ways an H-4 spouse qualifies (convex/lib/perm/greenCard.ts H4_BASES).
  h4Basis: [
    { value: "i140", label: "The H-1B worker's approved I-140" },
    { value: "ac21", label: "The H-1B worker's status past six years" },
  ],
};

/** What a person's own road rests on, picked while it's still empty. */
export const BASIS_CHOICES = [
  { value: "employment", label: "Employment-based" },
  { value: "family", label: "Through family" },
  { value: "asylum", label: "Asylum" },
  // Each offered only while its switch is on (useOpenRoads: TPS_ROAD, DACA_ROAD, N400_ROAD, O1_ROAD, OPT_ROAD, H4_ROAD, K1_ROAD, I751_ROAD).
  { value: "tps", label: "Temporary Protected Status" },
  { value: "daca", label: "DACA" },
  { value: "n400", label: "Naturalization" },
  { value: "o1", label: "O-1" },
  { value: "opt", label: "OPT" },
  { value: "h4", label: "H-4 work permit" },
  { value: "k1", label: "K-1 fiancé(e) visa" },
  { value: "i751", label: "Removing conditions (I-751)" },
  { value: "other", label: "Another USCIS form" },
] as const;

/** A choice field's saved value as it reads. */
export function choiceLabel(field: string, value: string): string {
  return MY_CASE_CHOICES[field]?.find((c) => c.value === value)?.label ?? value;
}
