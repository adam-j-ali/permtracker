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
 * The cap-gap, 8 CFR 214.2(f)(5)(vi)(A), read the same day: the status and OPT of a student named in a timely filed,
 * nonfrivolous H-1B cap petition asking for a change of status "will be automatically extended until April 1 of the
 * fiscal year for which such H-1B status is being requested or until the validity start date of the approved petition,
 * whichever is earlier"; it ends at once when the petition is "rejected, denied, revoked, or withdrawn", (vi)(B). When
 * the person keeps their own H-1B beside the OPT, the day is worked out from its filing and start (capGapOf, the
 * calculator's rule); whether the petition asked for a change of status is the person's to know, so the sentence says
 * "if". Without that H-1B the road says the rule and links the calculator.
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page, the home and the Monday email read the same rules.
 */
import { allowsUse, type SavedFactAccount } from "./savedFactUses";
import { calculateCapGap, optUnemploymentFromJobs, STEM_OPT_UNEMPLOYMENT_DAYS, type OptJobDaysResult } from "./perm/calculators/f1Dates";
import { isOptDeadlineType, isStemOpt, optDaysBefore, optJobsOf, type OptFacts } from "./perm/deadlines/optDeadlines";
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { dayFromNumber, dayNumber } from "./time";
import { isoDayOrNull } from "./dateValidation";
import { plainCountWords } from "./format";

export { isStemOpt, optDaysBefore } from "./perm/deadlines/optDeadlines";

/** The site's pages the OPT road links: the cap-gap and OPT days calculator, and the H-1B lottery's odds. */
export const CAP_GAP_PAGE = "/tools/cap-gap-calculator";
export const H1B_LOTTERY_PAGE = "/h1b-lottery-odds";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const get = (c: OptFacts, field: string): unknown => (c as Record<string, unknown>)[field];

/**
 * Whether this deployment may remind about an OPT case's days ahead (perm/deadlines/optDeadlines.ts) and send them to a
 * calendar outside the app. Closed until the Privacy Policy says so: its OPT line names showing the steps, counting the
 * days and telling the person the day the OPT ends, and neither a reminder before a day nor an outside calendar. The
 * Convex env var OPT_REMINDERS_OPEN, set with `npx convex env set OPT_REMINDERS_OPEN on`; anything but "on" is off. The
 * app's own pages and calendar list the days either way.
 */
export function optRemindersOpen(): boolean {
  return process.env.OPT_REMINDERS_OPEN === "on";
}

/** The same for one account: the switch on, and the account allowing it (savedFactUses.ts). */
export function optRemindersFor(user: SavedFactAccount | null | undefined): boolean {
  return optRemindersOpen() && allowsUse(user, "opt");
}

/** The deadlines a reminder or an outside calendar may name: an OPT case's only while its switch is on. */
export function whileOptRemindersOpen<T extends { type: string }>(deadlines: readonly T[], open: boolean = optRemindersOpen()): T[] {
  return deadlines.filter((d) => open || !isOptDeadlineType(d.type));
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
  const start = isoDayOrNull(get(c, "optStartDate"));
  if (!start || !DAY.test(today)) return null;
  const end = isoDayOrNull(get(c, "optEndDate"));
  const stem = isStemOpt(c);
  const before = optDaysBefore(c);
  try {
    const r = optUnemploymentFromJobs({
      optStart: start,
      ...(end ? { optEnd: end } : {}),
      stem,
      jobs: optJobsOf(c),
      today,
      usedBefore: before ?? 0,
    });
    return { ...r, start, end, stem, partial: stem && before === null };
  } catch {
    // A saved day that isn't a real calendar day counts nothing.
    return null;
  }
}

/**
 * The days without a job the person used on their first OPT, from the post-completion OPT case they also keep (the same
 * person's: the caller passes one household member's cases): every day counted through its end, or through the day before
 * the STEM extension starts. Null when there's no such case, so the number is typed instead.
 */
export function firstOptDays<T extends OptFacts>(stem: OptFacts, others: readonly T[]): { used: number; from: T } | null {
  const starts = isoDayOrNull(get(stem, "optStartDate"));
  if (!isStemOpt(stem) || !starts) return null;
  const from = others.find((o) => get(o, "caseBasis") === "opt" && !isStemOpt(o) && !isoDayOrNull(get(o, "optDenialDate")) && (isoDayOrNull(get(o, "optStartDate")) ?? starts) < starts);
  const k = from ? optClock(from, dayFromNumber(dayNumber(starts) - 1)) : null;
  return from && k ? { used: Math.min(k.used, STEM_OPT_UNEMPLOYMENT_DAYS), from } : null;
}

export interface CapGap {
  /** The day the H-1B petition was filed, and the last day on the OPT card. */
  filed: string;
  optEnds: string;
  /** The day the OPT carries on to: April 1 of the H-1B's fiscal year, or its approved start date when that's first. */
  until: string;
  /** `until` is the approved H-1B's own start, not April 1. */
  approved: boolean;
}

/**
 * The cap-gap of a person who keeps both their OPT and their own H-1B: null unless the petition was filed by the OPT's
 * last day for a start after it, isn't denied, and the day it carries on to hasn't passed.
 */
export function capGapOf(opt: OptFacts, visa: OptFacts | null | undefined, today: string): CapGap | null {
  if (!visa || get(opt, "caseBasis") !== "opt" || isoDayOrNull(get(opt, "optDenialDate")) || isoDayOrNull(get(visa, "h1bDenialDate"))) return null;
  const optEnds = isoDayOrNull(get(opt, "optEndDate"));
  const filed = isoDayOrNull(get(visa, "h1bFilingDate"));
  const starts = isoDayOrNull(get(visa, "h1bStartDate"));
  if (!optEnds || !filed || !starts) return null;
  const approved = !!isoDayOrNull(get(visa, "h1bApprovalDate"));
  try {
    const r = calculateCapGap({ requestedStart: starts, ...(approved ? { approvedStart: starts } : {}), filed, optEnds });
    // April 1 already gone by when the OPT ends carries nothing on.
    return r.optValidAtFiling && r.gap && r.until > optEnds && r.until >= today ? { filed, optEnds, until: r.until, approved: r.byApproval } : null;
  } catch {
    return null;
  }
}

/** The cap-gap in sentences, for the case page and the home. `day` writes a date the way the page does. */
export function capGapLines(g: CapGap, day: (iso: string) => string): string[] {
  return g.approved
    ? [`Your H-1B is approved from ${day(g.until)}. If it asked to change your status, your OPT carries on from ${day(g.optEnds)} until then. That's the cap-gap.`]
    : [
        `Your H-1B petition was filed ${day(g.filed)}, before your OPT's last day. If it asked to change your status, your OPT carries on past ${day(g.optEnds)} to ${day(g.until)}, or to the day your H-1B starts if that's sooner. That's the cap-gap.`,
        "It ends at once if USCIS denies or rejects the petition, or your employer withdraws it.",
      ];
}

/** The same for the Monday email, in one sentence, from the OPT's first day. */
export function capGapWeekLines(opt: OptFacts, visa: OptFacts | null | undefined, today: string, day: (iso: string) => string): string[] {
  const g = capGapOf(opt, visa, today);
  const start = isoDayOrNull(get(opt, "optStartDate"));
  if (!g || (start && today < start)) return [];
  return [`If your H-1B petition asked to change your status, the cap-gap carries your OPT to ${day(g.until)}${g.approved ? ", the day your H-1B starts" : ", or to the day your H-1B starts if that's sooner"}.`];
}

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
    out.push(`You've used ${plainCountWords(k.used, "day")} without a job, past the ${k.limit} the rule allows. Talk to your designated school official (DSO) now.`);
  } else if (ended) {
    out.push(k.partial ? `You used ${plainCountWords(k.used, "day")} without a job on your STEM extension.` : `You used ${k.used} of your ${k.limit} unemployment days.`);
  } else if (k.partial) {
    out.push(`You've used ${plainCountWords(k.used, "day")} without a job on your STEM extension, so at most ${plainCountWords(k.left, "day")} are left of the 150.`);
    out.push("Add the days you used on post-completion OPT: they count toward the 150.");
  } else {
    out.push(`You've used ${k.used} of your ${k.limit} unemployment days, so ${plainCountWords(k.left, "day")} ${k.left === 1 ? "is" : "are"} left.`);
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
  const used = k.partial ? `${plainCountWords(k.used, "day")} without a job on your STEM extension, at most ${plainCountWords(k.left, "day")} left` : `${k.used} of your ${k.limit} unemployment days used, ${plainCountWords(k.left, "day")} left`;
  return [`${used.charAt(0).toUpperCase()}${used.slice(1)}.${k.end ? ` Your OPT ends ${day(k.end)}.` : ""}`];
}
