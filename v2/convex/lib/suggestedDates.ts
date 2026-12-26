/**
 * The dates a client may suggest on a case their law firm shares with them (convex/suggestedDates.ts): which steps,
 * only while the case has no date for them, and what a typed day must be. The firm adds it or doesn't.
 */
import { greenCardPathOf, isCaseBasis, isFamilyBased, CONSULAR_DATE_FIELDS, CONSULAR_DETAILS_OPEN, PERSONAL_ONLY_BASES } from "./perm/greenCard";
import { caseTypeOf } from "./perm/workVisa";
import type { Doc } from "../_generated/dataModel";
import { isValidISODate } from "./dateValidation";
import { ADJUSTMENT, CARD, I130, type SuggestedDateField } from "./suggestedDateFields";

/** Off until the Privacy Policy describes it: the Convex env var CLIENT_SUGGESTS_OPEN; anything but "on" is off. */
export const clientSuggestsOpen = (): boolean => process.env.CLIENT_SUGGESTS_OPEN === "on";

/** An appointment, or the last day printed on a card: the only ones that can still be ahead. */
const MAY_BE_AHEAD: ReadonlySet<SuggestedDateField> = new Set<SuggestedDateField>([
  "i485BiometricsDate",
  "i485InterviewDate",
  "consularInterviewDate",
  "eadExpirationDate",
  "apExpirationDate",
]);

/** The steps a client may suggest a date for now: on this case's road, with no date on the case. */
export function datesMissing(c: Doc<"cases">): SuggestedDateField[] {
  if (c.caseStatus === "closed" || caseTypeOf(c) !== "green-card" || (isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis))) return [];
  const path = greenCardPathOf(c);
  const consular = CONSULAR_DATE_FIELDS.filter((f) => CONSULAR_DETAILS_OPEN || (f !== "visaIssuedDate" && f !== "usEntryDate"));
  const road: SuggestedDateField[] = [
    ...(isFamilyBased(c) ? I130 : []),
    ...(path === "consular" ? [] : ADJUSTMENT),
    ...(path === "adjustment" ? [] : consular),
    ...CARD,
  ];
  return road.filter((f) => !c[f]);
}

/** Why a typed day can't be suggested for a step, or null. The case's own rules run when the firm adds it. */
export function suggestedDateProblem(field: SuggestedDateField, date: string, today: string): string | null {
  if (!isValidISODate(date)) return "Pick the full date: month, day and year.";
  if (date > today && !MAY_BE_AHEAD.has(field)) return "That day hasn't come yet. You can suggest it once it has.";
  const year = Number(date.slice(0, 4));
  if (year < 1990 || year > Number(today.slice(0, 4)) + 10) return "Check the year.";
  return null;
}

export type SuggestedDate = NonNullable<Doc<"clientCaseLinks">["suggestedDates"]>[number];

/** A link's suggestions the firm hasn't answered, for steps the case still has no date for. */
export function suggestionsWaiting(c: Doc<"cases">, row: Pick<Doc<"clientCaseLinks">, "suggestedDates">): SuggestedDate[] {
  const missing = new Set<string>(datesMissing(c));
  return (row.suggestedDates ?? []).filter((s) => s.refusedAt === undefined && missing.has(s.field));
}
