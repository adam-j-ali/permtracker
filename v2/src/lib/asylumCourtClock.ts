/**
 * The asylum work permit clock for a case in immigration court, counted from what each hearing's adjournment code did
 * (convex/lib/asylumCourt.ts), the judge's decision and a remand. Pure. The same 150 and 180 days as every other count
 * (src/lib/asylumClock.ts); only the days on the clock are worked out here.
 *
 * The rules, read December 7 2026:
 *  - EOIR's policy memorandum 25-01 (December 19 2024): the clock starts "on the date the application is filed"; a code
 *    that stops it does so "on the date of the hearing", and one that runs it starts it "on the date of the hearing if
 *    it was previously stopped". It stops on the day the judge grants or denies asylum, and "does not run while an
 *    appeal ... is pending".
 *  - USCIS, "The 180-Day Asylum EAD Clock Notice" (revised 8/2026): when a higher court sends the case back, USCIS
 *    credits "the total number of days on appeal (e.g., the time between the immigration judge's decision and the date
 *    of the BIA's remand order ...)", and the person continues "to accumulate time ... after the remand order".
 *
 * It says nothing rather than guess: a past hearing with no code leaves the count unknown, and the page asks for it.
 */
import { ASYLUM_COURT_FIELDS, adjournmentCode } from "@convex/lib/asylumCourt";
import type { CourtHearing } from "@convex/lib/courtHearings";

import { asylumClock, type AsylumClockResult } from "./asylumClock";
import { daysBetween } from "@convex/lib/time";

export interface CourtClockInput {
  /** The day the complete I-589 was filed. */
  filedOn: string;
  today: string;
  hearings: readonly CourtHearing[];
  decidedOn?: string | null;
  remandedOn?: string | null;
}

export type CourtClock =
  /** Hearings already held whose code isn't known: the count can't be made. */
  | { state: "missing"; days: string[] }
  /** The judge decided and nothing sent the case back: the clock doesn't run. */
  | { state: "decided"; days: number; on: string }
  | { state: "counted"; clock: AsylumClockResult; appealDays: number; stoppedOn: string | null };

/** On one day with several entries, a stop is read last: the count is never longer than the entries allow. */
const ORDER = { runs: 0, neutral: 1, stops: 2 } as const;

export function asylumCourtClock({ filedOn, today, hearings, decidedOn, remandedOn }: CourtClockInput): CourtClock | null {
  const decided = decidedOn && decidedOn <= today ? decidedOn : null;
  const remanded = decided && remandedOn && remandedOn >= decided && remandedOn <= today ? remandedOn : null;
  if (Number.isNaN(daysBetween(filedOn, today)) || filedOn > today || (decided && decided < filedOn)) return null;

  const held = hearings.filter(
    (h) => h.date >= filedOn && h.date <= today && (!decided || h.date <= decided || (remanded !== null && h.date >= remanded)),
  );
  // Today's hearing may not have its code yet, and the decision stops the clock whatever that day's code is.
  const missing = held.filter((h) => !adjournmentCode(h.adjournment) && h.date !== today && h.date !== decided).map((h) => h.date);
  if (missing.length > 0) return { state: "missing", days: [...new Set(missing)].sort() };

  let days = 0;
  let from: string | null = filedOn;
  let stoppedOn: string | null = null;
  const stop = (on: string) => {
    if (from === null) return;
    days += daysBetween(from, on);
    from = null;
    stoppedOn = on;
  };
  const run = (on: string) => {
    from ??= on;
    stoppedOn = null;
  };
  const walk = (list: readonly CourtHearing[]) => {
    const coded = list.flatMap((h) => {
      const code = adjournmentCode(h.adjournment);
      return code ? [{ date: h.date, effect: code.effect }] : [];
    });
    for (const h of coded.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.effect] - ORDER[b.effect])) {
      if (h.effect === "stops") stop(h.date);
      else if (h.effect === "runs") run(h.date);
    }
  };

  walk(decided ? held.filter((h) => h.date <= decided && h.date !== remanded) : held);
  let appealDays = 0;
  if (decided) {
    stop(decided);
    if (!remanded) return { state: "decided", days, on: decided };
    appealDays = daysBetween(decided, remanded);
    days += appealDays;
    run(remanded);
    walk(held.filter((h) => h.date >= remanded));
  }
  if (from !== null) days += daysBetween(from, today);
  const clock = asylumClock({ filedOn, today, ...(from !== null ? { daysSoFar: days } : { stoppedAt: days }) });
  return clock.error ? null : { state: "counted", clock, appealDays, stoppedOn };
}

/** The count for a saved asylum case, or null when it has no filing day, or nothing from a court to count with. */
export function savedCourtClock(c: Record<string, unknown>, today: string): CourtClock | null {
  const text = (f: string) => (typeof c[f] === "string" && c[f] !== "" ? (c[f] as string) : null);
  const hearings = Array.isArray(c.courtHearings) ? (c.courtHearings as CourtHearing[]) : [];
  const [decidedOn, remandedOn] = ASYLUM_COURT_FIELDS.map(text);
  const filedOn = text("i589FilingDate");
  if (!filedOn || (!decidedOn && !hearings.some((h) => h.date >= filedOn && h.date < today))) return null;
  return asylumCourtClock({ filedOn, today, hearings, decidedOn, remandedOn });
}
