/**
 * The reminder before an asylum case's annual fee falls due. USCIS's own words (uscis.gov/i-589, read Dec 24 2026): the
 * law "requires the principal alien with a pending Form I-589 to pay an Annual Asylum Fee (AAF) for each year that the
 * application is pending", and "Once USCIS sends a notice, you should pay the AAF within 30 days". Its fee schedule
 * (Form G-1055, edition 11/30/26, read the same day) prints the amount src/lib/asylumClock.ts ANNUAL_FEE holds. The day
 * is annualFeeDue's, there too, from the rule that set it (91 FR 22952).
 *
 * Only a filed, undecided case at USCIS: a court counts its own fee, by its own notice. On the days the person picked and
 * never on the day itself, which is what the Privacy Policy names. Closed until it does: ASYLUM_FEE_REMINDER_OPEN and the
 * account's own answer (./savedFactUses.ts). It's a reminder alone: no calendar, no timeline and no Monday email.
 */
import { annualFeeDue } from "../../src/lib/asylumClock";
import { annualFeeBy } from "./caseOutcomes";
import { ASYLUM_FEE_REMINDER_TYPE } from "./roadDayWords";
import { savedFactUseFor, type SavedFactAccount } from "./savedFactUses";
import { dayNumber, daysBetween } from "./time";

/** Whether this account's asylum fee may be reminded of. */
export const asylumFeeRemindersFor = (user: SavedFactAccount | null | undefined): boolean => savedFactUseFor(user, "asylumFee");

/** The day the fee next falls due, `today` included, or null when USCIS isn't counting one. */
export function asylumFeeDueOn(c: object, today: string): string | null {
  const { caseBasis, i589FilingDate: filed } = c as { caseBasis?: unknown; i589FilingDate?: unknown };
  if (caseBasis !== "asylum" || typeof filed !== "string" || Number.isNaN(dayNumber(filed)) || filed > today) return null;
  return annualFeeBy(c) === "uscis" ? annualFeeDue(filed, today) : null;
}

/** The reminder due today, when today is one of the person's reminder days before it. */
export function asylumFeeReminder(c: object, today: string, reminderDays: readonly number[]): { type: typeof ASYLUM_FEE_REMINDER_TYPE; date: string; daysUntil: number }[] {
  const date = asylumFeeDueOn(c, today);
  const daysUntil = date ? daysBetween(today, date) : 0;
  return date && daysUntil > 0 && reminderDays.includes(daysUntil) ? [{ type: ASYLUM_FEE_REMINDER_TYPE, date, daysUntil }] : [];
}
