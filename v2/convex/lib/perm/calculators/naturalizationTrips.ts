import { addDays, addYears, format, parseISO } from 'date-fns';
import { daysBetween } from '../../time';
import { anniversary, NATURALIZATION_RESIDENCE_YEARS, type NaturalizationPath } from './naturalization';

/**
 * A green card holder's trips abroad held against the N-400's residence and presence rules, from the USCIS Policy
 * Manual, Volume 12 (current as of Dec 18 2026, read Dec 29 2026) and 8 CFR 316.5:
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
 *  - Both are judged by the days of the absence that fall inside the period: an applicant who left on January 1, 2010
 *    and returned on January 2, 2011 is, filing on January 3, 2015, "absent from the United States for less than 1
 *    year during the statutory period", and filing on July 6, 2015 for "a period that is not more than 6 months"
 *    (Part D, Chapter 3).
 *  - After a break, an applicant may file "four years and one day following the date of the applicant's return"
 *    (two years and one day on the three-year path), 8 CFR 316.5(c)(1)(ii).
 *
 * Arithmetic only: whether a presumption is overcome, or a residence was abandoned, is USCIS's finding.
 */

export interface Trip {
  /** The day the person left the US. */
  left: string;
  /** The day they came back. */
  returned: string;
}

/** What one trip does: nothing, raises the presumption of a break, breaks residence, or falls outside the period.
 *  Judged by the days of it inside the period. */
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

/** What two February 29ths moving in or out of the period can add to a skip. */
const LEAP_SLACK_DAYS = 3;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);
const nextDay = (day: string) => iso(addDays(parseISO(day), 1));

function realDay(name: string, v: string): string {
  if (!DAY_RE.test(v) || Number.isNaN(daysBetween(v, v))) throw new Error(`${name}: expected a real date as YYYY-MM-DD, got ${JSON.stringify(v)}`);
  return v;
}

/**
 * The first two trips whose days abroad share a day, as their positions in the list, or null. Two trips can meet on
 * one day (back and gone again): that day counts as a day in the US for both.
 */
export function overlappingTrips(trips: readonly Trip[]): [number, number] | null {
  const away = trips.map((t, i) => ({ ...t, i })).filter((t) => daysBetween(t.left, t.returned) > 1);
  away.sort((a, b) => (a.left < b.left ? -1 : a.left > b.left ? 1 : 0));
  let last = away[0];
  for (const t of away.slice(1)) {
    if (last && t.left < last.returned) return [Math.min(last.i, t.i), Math.max(last.i, t.i)];
    if (!last || t.returned > last.returned) last = t;
  }
  return null;
}

export function n400TripsCheck(input: { path: NaturalizationPath; filingOn: string; trips: readonly Trip[] }): TripsCheck {
  const filingOn = realDay('filingOn', input.filingOn);
  const periodStart = iso(addYears(parseISO(filingOn), -NATURALIZATION_RESIDENCE_YEARS[input.path]));
  const periodDays = daysBetween(periodStart, filingOn);
  const clash = overlappingTrips(input.trips);
  if (clash) throw new Error(`trips[${clash[0]}] and trips[${clash[1]}] overlap`);
  const trips = input.trips.map((t, i): TripResult => {
    const left = realDay(`trips[${i}].left`, t.left);
    const returned = realDay(`trips[${i}].returned`, t.returned);
    if (returned < left) throw new Error(`trips[${i}]: came back (${returned}) before leaving (${left})`);
    const daysAbroad = Math.max(0, daysBetween(left, returned) - 1);
    // Days abroad are [left + 1, returned); the period is [periodStart, filingOn).
    const inPeriod = Math.max(0, daysBetween(later(nextDay(left), periodStart), earlier(returned, filingOn)));
    const verdict: TripVerdict =
      inPeriod === 0 ? 'outside' : inPeriod >= BREAK_AT_DAYS ? 'breaks' : inPeriod > PRESUMED_BREAK_AFTER_DAYS ? 'presumed' : 'fine';
    return { left, returned, daysAbroad, inPeriod, verdict };
  });
  const daysAbroad = trips.reduce((n, t) => n + t.inPeriod, 0);
  const presentDays = periodDays - daysAbroad;
  const needDays = N400_PRESENCE_DAYS[input.path];
  return { periodStart, periodDays, daysAbroad, presentDays, needDays, presenceMet: presentDays >= needDays, trips };
}

/**
 * The first filing day from `from` on, with no trips but the ones listed, on which the count is met: enough days in the
 * US and no trip that breaks residence. `unpresumed` asks also that no trip is left raising the presumption. Each day
 * tried is put to n400TripsCheck itself. Past the last return plus the whole period nothing listed counts, so a day
 * exists. A day later, at most one more day is in the US and a trip has at most one day less inside the period, so after
 * a day that fails, the days still short (or a trip's days over its limit) can be skipped, less a slack for leap days.
 */
export function n400FirstFilingDay(input: { path: NaturalizationPath; from: string; trips: readonly Trip[]; unpresumed?: boolean }): string {
  let day = realDay('from', input.from);
  const clear = (v: TripVerdict) => v !== 'breaks' && (!input.unpresumed || v !== 'presumed');
  /** The most days of one trip that can stay inside the period. */
  const limit = input.unpresumed ? PRESUMED_BREAK_AFTER_DAYS : BREAK_AT_DAYS - 1;
  for (;;) {
    const r = n400TripsCheck({ path: input.path, filingOn: day, trips: input.trips });
    if (r.presenceMet && r.trips.every((t) => clear(t.verdict))) return day;
    const short = Math.max(r.needDays - r.presentDays, ...r.trips.map((t) => (clear(t.verdict) ? 0 : t.inPeriod - limit)));
    day = iso(addDays(parseISO(day), Math.max(1, short - LEAP_SLACK_DAYS)));
  }
}

/**
 * The first day to file again after a trip that broke residence: four years and one day after the return, two years and
 * one day on the three-year path (8 CFR 316.5(c)(1)(ii)). A leap year inside the last year of it can leave 365 days of
 * the trip in the period on that day, which the Policy Manual still counts as a break, so the later day is given.
 * The loop starts with at most 365 days of the trip in the period, so it steps once at most and needs no skip.
 */
export function n400RefileDay(path: NaturalizationPath, trip: Trip): string {
  let day = nextDay(iso(anniversary(parseISO(trip.returned), NATURALIZATION_RESIDENCE_YEARS[path] - 1).at));
  while (n400TripsCheck({ path, filingOn: day, trips: [trip] }).trips[0]!.verdict === 'breaks') day = nextDay(day);
  return day;
}
