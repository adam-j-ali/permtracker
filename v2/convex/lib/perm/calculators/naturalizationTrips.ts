import { addDays, addYears, format, parseISO } from 'date-fns';
import { daysBetween } from '../../time';
import { NATURALIZATION_RESIDENCE_YEARS, type NaturalizationPath } from './naturalization';

/**
 * A green card holder's trips abroad held against the N-400's residence and presence rules, from the USCIS Policy
 * Manual, Volume 12 (current as of Dec 9 2026):
 *
 *  - The statutory period is the five years (INA 316(a)) or three (INA 319(a)) immediately before the filing day.
 *  - "USCIS will count the day that an applicant departs from the United States and the day he or she returns as days
 *    of physical presence" (Part D, Chapter 4): a trip's days abroad are the days strictly between leaving and coming
 *    back.
 *  - Physical presence: at least 30 months, "at least 913 days", of the five years (Part D, Chapter 4), or 18 months,
 *    548 days, of the three (Part G, Chapter 3).
 *  - Continuous residence (Part D, Chapter 3): an absence of "more than 6 months (more than 180 days) but less than 1
 *    year (less than 365 days)" during the period is presumed to break it, a presumption the applicant can overcome
 *    with evidence; "1 year or more (365 days or more)" breaks it, unless an approved Form N-470 preserved it.
 *
 * Arithmetic only: whether a presumption is overcome, or a residence was abandoned, is USCIS's finding.
 */

export interface Trip {
  /** The day the person left the US. */
  left: string;
  /** The day they came back. */
  returned: string;
}

/** What one trip does: nothing, raises the presumption of a break, breaks residence, or falls outside the period. */
export type TripVerdict = 'fine' | 'presumed' | 'breaks' | 'outside';

export interface TripResult extends Trip {
  /** The whole trip's days abroad. */
  daysAbroad: number;
  /** Its days abroad inside the statutory period. */
  inPeriod: number;
  verdict: TripVerdict;
}

export interface TripsCheck {
  /** The first day of the statutory period; it runs to the day before the filing day. */
  periodStart: string;
  periodDays: number;
  /** Days abroad inside the period, every trip together. */
  daysAbroad: number;
  presentDays: number;
  needDays: number;
  presenceMet: boolean;
  trips: TripResult[];
}

/** The days the person must have been in the US, by path. */
export const N400_PRESENCE_DAYS: Readonly<Record<NaturalizationPath, number>> = { five: 913, three: 548 };

/** More than this many days abroad on one trip raise the presumption of a break. */
export const PRESUMED_BREAK_AFTER_DAYS = 180;
/** This many days abroad on one trip break continuous residence. */
export const BREAK_AT_DAYS = 365;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);
const nextDay = (day: string) => iso(addDays(parseISO(day), 1));

function realDay(name: string, v: string): string {
  if (!DAY_RE.test(v) || Number.isNaN(daysBetween(v, v))) throw new Error(`${name}: expected a real date as YYYY-MM-DD, got ${JSON.stringify(v)}`);
  return v;
}

export function n400TripsCheck(input: { path: NaturalizationPath; filingOn: string; trips: readonly Trip[] }): TripsCheck {
  const filingOn = realDay('filingOn', input.filingOn);
  const periodStart = iso(addYears(parseISO(filingOn), -NATURALIZATION_RESIDENCE_YEARS[input.path]));
  const periodDays = daysBetween(periodStart, filingOn);
  const trips = input.trips.map((t, i): TripResult => {
    const left = realDay(`trips[${i}].left`, t.left);
    const returned = realDay(`trips[${i}].returned`, t.returned);
    if (returned < left) throw new Error(`trips[${i}]: came back (${returned}) before leaving (${left})`);
    const daysAbroad = Math.max(0, daysBetween(left, returned) - 1);
    // Days abroad are [left + 1, returned); the period is [periodStart, filingOn).
    const inPeriod = Math.max(0, daysBetween(later(nextDay(left), periodStart), earlier(returned, filingOn)));
    const verdict: TripVerdict =
      inPeriod === 0 ? 'outside' : daysAbroad >= BREAK_AT_DAYS ? 'breaks' : daysAbroad > PRESUMED_BREAK_AFTER_DAYS ? 'presumed' : 'fine';
    return { left, returned, daysAbroad, inPeriod, verdict };
  });
  const daysAbroad = trips.reduce((n, t) => n + t.inPeriod, 0);
  const presentDays = periodDays - daysAbroad;
  const needDays = N400_PRESENCE_DAYS[input.path];
  return { periodStart, periodDays, daysAbroad, presentDays, needDays, presenceMet: presentDays >= needDays, trips };
}
