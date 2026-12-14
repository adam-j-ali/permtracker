/**
 * An F-1 student's Optional Practical Training (Form I-765, category (c)(3)(B) after the studies, (c)(3)(C) the STEM
 * extension): the unemployment days its rule allows and the day it ends, as the road, the case page, the home and the
 * Monday email say them. The switch that keeps an OPT road closed until its Privacy Policy line is live is OPT_ROAD
 * (./roadSwitches.ts).
 *
 * The count is the one rule the public cap-gap and OPT days calculator uses (./perm/calculators/f1Dates.ts
 * optUnemploymentFromJobs), never a copy. Its sources, read again on Monday, December 14 2026:
 *  - 8 CFR 214.2(f)(10)(ii)(E), through the eCFR's own API (title 8 current to December 10 2026): "Students may not
 *    accrue an aggregate of more than 90 days of unemployment during any post-completion OPT period described in 8 CFR
 *    274a.12(c)(3)(i)(B). Students granted a 24-month OPT extension under paragraph (f)(10)(ii)(C)(2) of this section may
 *    not accrue an aggregate of more than 150 days of unemployment during a total OPT period, including any
 *    post-completion OPT period described in 8 CFR 274a.12(c)(3)(i)(B) and any subsequent 24-month extension period."
 *  - ICE's Study in the States, SEVIS Help Hub, "Unemployment Counter" (last updated July 27 2026): "Post-completion OPT:
 *    90 days. STEM OPT: 150 days, which includes any days accrued while on post-completion OPT", and SEVIS counts them by
 *    looking "back to the Actual OPT Start Date for that period of OPT" and counting "each day without employer
 *    information".
 *  - 8 CFR 214.2(f)(10)(ii)(A) and (f)(11)(i)(D): a student "may not begin optional practical training until the date
 *    indicated on his or her employment authorization document, Form I-766", so the count starts at the card's first
 *    day and a job can't start before it.
 *  - 8 CFR 214.2(f)(11)(iii)(A): a STEM extension "begins on the day after the expiration of the initial post-completion
 *    OPT employment authorization and ends 24 months thereafter". A STEM case counted from its own card adds the days
 *    used on the first OPT (optUnemploymentDaysBefore); until they're added, what's left is said as "at most".
 *
 * The cap-gap, 8 CFR 214.2(f)(5)(vii)(A), read the same day: the status and OPT of a student named in a timely filed,
 * nonfrivolous H-1B cap petition asking for a change of status "will be automatically extended until April 1 of the
 * fiscal year for which such H-1B status is being requested or until the validity start date of the approved petition,
 * whichever is earlier". The road says the rule and links the calculator; it never works out the day, since whether a
 * petition qualifies is a finding.
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page, the home and the Monday email read the same rules.
 */
import { optUnemploymentFromJobs, type OptJobDaysResult } from "./perm/calculators/f1Dates";
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { dayNumber } from "./time";

/** The site's pages the OPT road links: the cap-gap and OPT days calculator, and the H-1B lottery's odds. */
export const CAP_GAP_PAGE = "/tools/cap-gap-calculator";
export const H1B_LOTTERY_PAGE = "/h1b-lottery-odds";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its OPT facts: any object, its other fields ignored. */
type OptFacts = object;
const get = (c: OptFacts, field: string): unknown => (c as Record<string, unknown>)[field];
const dayOf = (v: unknown): string | null => (typeof v === "string" && DAY.test(v) ? v : null);

/** The STEM extension, (c)(3)(C): 150 days in all. Anything else counts as post-completion OPT's 90. */
export function isStemOpt(c: OptFacts): boolean {
  return get(c, "optCategory") === "c3c";
}

/** The days counted earlier, as typed: a whole number, or null when none is typed. */
export function optDaysBefore(c: OptFacts): number | null {
  const v = get(c, "optUnemploymentDaysBefore");
  return typeof v === "string" && /^\d{1,3}$/.test(v.trim()) ? Number(v.trim()) : null;
}

export interface OptClock extends OptJobDaysResult {
  start: string;
  end: string | null;
  stem: boolean;
  /** On a STEM extension, the days used on the first OPT aren't added yet: what's left is at most `left`. */
  partial: boolean;
}

/**
 * The unemployment clock on `today`: the days from the card's first day without a job, the first job and, between jobs,
 * the newest job's last day, plus the days counted earlier, against 90 or 150. Null without the card's first day, or
 * with a day that isn't real.
 */
export function optClock(c: OptFacts, today: string): OptClock | null {
  const start = dayOf(get(c, "optStartDate"));
  if (!start || !DAY.test(today)) return null;
  const end = dayOf(get(c, "optEndDate"));
  const jobStart = dayOf(get(c, "optEmploymentStartDate"));
  const jobEnd = dayOf(get(c, "optEmploymentEndDate"));
  const stem = isStemOpt(c);
  const before = optDaysBefore(c);
  try {
    const r = optUnemploymentFromJobs({
      optStart: start,
      ...(end ? { optEnd: end } : {}),
      stem,
      jobs: jobStart ? [{ start: jobStart, ...(jobEnd && jobEnd >= jobStart ? { end: jobEnd } : {}) }] : [],
      today,
      usedBefore: before ?? 0,
    });
    return { ...r, start, end, stem, partial: stem && before === null };
  } catch {
    // A saved day that isn't a real calendar day counts nothing.
    return null;
  }
}

/** "1 day", "12 days". */
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * What the clock says, in sentences, for the case page and the home: how many unemployment days are used and left, the
 * day the limit comes without a job, and the day the OPT ends. Empty without the card's first day. `day` writes a date
 * the way the page does.
 */
export function optClockLines(c: OptFacts, today: string, day: (iso: string) => string): string[] {
  const k = optClock(c, today);
  if (!k) return [];
  const out: string[] = [];
  const ended = !!k.end && k.end < today;
  if (today < k.start) {
    out.push(`Your OPT starts ${day(k.start)}. From then, every day without a job counts: ${k.limit} are allowed${k.stem ? " in all" : ""}.`);
  } else if (k.over) {
    out.push(`You've used ${days(k.used)} without a job, past the ${k.limit} the rule allows. Talk to your designated school official (DSO) now.`);
  } else if (ended) {
    out.push(k.partial ? `You used ${days(k.used)} without a job on your STEM extension.` : `You used ${k.used} of your ${k.limit} unemployment days.`);
  } else if (k.partial) {
    out.push(`You've used ${days(k.used)} without a job on your STEM extension, so at most ${days(k.left)} are left of the 150.`);
    out.push("Add the days you used on post-completion OPT: they count toward the 150.");
  } else {
    out.push(`You've used ${k.used} of your ${k.limit} unemployment days, so ${days(k.left)} ${k.left === 1 ? "is" : "are"} left.`);
  }
  if (!ended && k.lastDay && !k.partial) out.push(`Without a job from today, you reach ${k.limit} on ${day(k.lastDay)}.`);
  if (k.end) out.push(ended ? `Your OPT ended ${day(k.end)}.` : `Your OPT ends ${day(k.end)}.`);
  return out;
}

/**
 * What an OPT road says this week, for the Monday email: while the OPT runs, the days used and left and the day it ends;
 * a start WEEK_NOTE_LEAD_DAYS off or nearer. Nothing before that or once it has ended. `day` writes a date the way the
 * email does.
 */
export function optWeekLines(c: OptFacts, today: string, day: (iso: string) => string): string[] {
  const k = optClock(c, today);
  if (!k || (k.end && k.end < today)) return [];
  if (today < k.start) {
    const ahead = dayNumber(k.start) - dayNumber(today);
    return ahead <= WEEK_NOTE_LEAD_DAYS ? [`Your OPT starts ${day(k.start)}.`] : [];
  }
  const used = k.partial ? `${days(k.used)} without a job on your STEM extension, at most ${days(k.left)} left` : `${k.used} of your ${k.limit} unemployment days used, ${days(k.left)} left`;
  return [`${used.charAt(0).toUpperCase()}${used.slice(1)}.${k.end ? ` Your OPT ends ${day(k.end)}.` : ""}`];
}
