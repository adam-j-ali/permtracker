/**
 * The days on a DACA, TPS or asylum case a person may be reminded of, each from the one rule its case page reads:
 *  - DACA: the first day USCIS recommends filing the renewal and the day the DACA ends, until it's filed (./daca.ts).
 *  - TPS: the last day to re-register, while the window is ahead or open and the person hasn't (./tps.ts).
 *  - Asylum: the first day the (c)(8) work permit may be filed, day 150 on the clock (src/lib/asylumClock.ts), until
 *    it's filed or the case is decided. In court the count is made from how each hearing ended
 *    (src/lib/asylumCourtClock.ts); with a hearing held and its outcome unknown there is no day, never a guess.
 *
 * Closed until the Privacy Policy names the reminders: ROAD_DAYS_REMINDERS_OPEN, and each account's own answer
 * (./savedFactUses.ts). To the account alone, like the asylum interview (./asylumInterview.ts): never a second reminder
 * recipient, and never a calendar outside the app. The app's own calendar page shows them behind the same switch.
 */
import { asylumClock, ASYLUM_RULES, type AsylumClockResult } from "../../src/lib/asylumClock";
import { savedCourtClock } from "../../src/lib/asylumCourtClock";
import { asylumCourtClockOpen } from "./asylumCourt";
import { asylumStanding, heldInCourt } from "./caseOutcomes";
import { dacaRenewalIn, dacaRenewalWindow } from "./daca";
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import type { CalendarRoadDayType, CaseRoadDayType } from "./roadDayWords";
import { allowsUse, savedFactUseOpen, type SavedFactAccount } from "./savedFactUses";
import { dayFromNumber, dayNumber, daysBetween } from "./time";
import { reregisteredForCurrentPeriod, reregistrationWindow, tpsDesignationOf } from "./tps";

type Facts = object;
const get = (c: Facts, field: string): unknown => (c as Record<string, unknown>)[field];
const held = (c: Facts, field: string) => typeof get(c, field) === "string" && (get(c, field) as string).trim() !== "";

/** Whether this account's DACA, TPS and asylum days may be emailed. */
export function roadDaysFor(user: SavedFactAccount | null | undefined): boolean {
  return savedFactUseOpen("roadDays") && allowsUse(user, "roadDays");
}

/** The days a running clock reaches 150 and 180, the same day whichever day it's read on. */
function clockDays(clock: AsylumClockResult, today: string): { applyOn: string; cardOn: string } {
  const on = (n: number) => dayFromNumber(dayNumber(today) + n - clock.days);
  return { applyOn: on(ASYLUM_RULES.applyAfterDays), cardOn: on(ASYLUM_RULES.cardAfterDays) };
}

/**
 * Days on an asylum case's clock, and the days that follow from them; null when they can't be known or don't apply. A case
 * the asylum office referred to a judge is still undecided, and its clock still counts.
 */
export function asylumDays(c: Facts, today: string, courtOpen: boolean = asylumCourtClockOpen()): { applyOn: string; cardOn: string } | null {
  if (get(c, "caseBasis") !== "asylum" || !held(c, "i589FilingDate") || asylumStanding(c) !== "open") return null;
  if (heldInCourt(c)) {
    const court = courtOpen ? savedCourtClock(c as Record<string, unknown>, today) : null;
    return court?.state === "counted" && court.clock.running ? clockDays(court.clock, today) : null;
  }
  const clock = asylumClock({ filedOn: get(c, "i589FilingDate") as string, today });
  return clock.error ? null : clockDays(clock, today);
}

/** The work permit filed on a pending I-589: its receipt or its filing day is in. */
const workPermitFiled = (c: Facts) => held(c, "eadReceiptNumber") || held(c, "eadFilingDate") || held(c, "eadApprovalDate");

/** The day the (c)(8) work permit can be filed, as the case page and the home say it. */
export function permitFilingSentence(applyOn: string, today: string, day: (iso: string) => string): string {
  return applyOn <= today
    ? "You can apply for your work permit now, on Form I-765 under (c)(8)."
    : `You can apply for your work permit from ${day(applyOn)}, if nothing stops the clock.`;
}

/** That sentence for a saved asylum case: null once the work permit is filed, the claim is decided, or no day can be known. */
export function asylumPermitLine(c: Facts, today: string, day: (iso: string) => string, courtOpen?: boolean): string | null {
  const days = workPermitFiled(c) ? null : asylumDays(c, today, courtOpen);
  return days ? permitFilingSentence(days.applyOn, today, day) : null;
}

/** Every day ahead a reminder may name, `today` included. `today` is the person's own day. */
export function roadDays(c: Facts, today: string, courtOpen?: boolean): { type: CaseRoadDayType; date: string }[] {
  const out: { type: CaseRoadDayType; date: string }[] = [];
  const basis = get(c, "caseBasis");
  if (basis === "daca" && !held(c, "i821dDenialDate") && !dacaRenewalIn(c)) {
    const w = dacaRenewalWindow(c, today);
    if (w) out.push({ type: "daca_renewal_opens", date: w.opens }, { type: "daca_ends", date: w.ends });
  }
  if (basis === "tps" && !reregisteredForCurrentPeriod(c)) {
    const w = reregistrationWindow(get(c, "tpsCountry"), today);
    if (w) out.push({ type: "tps_reregistration_closes", date: w.closes });
  }
  if (basis === "asylum" && !workPermitFiled(c)) {
    const days = asylumDays(c, today, courtOpen);
    if (days) out.push({ type: "asylum_work_permit_opens", date: days.applyOn });
  }
  return out.filter((d) => d.date >= today);
}

/**
 * The days the calendar page shows on such a case: those a reminder may name, and a TPS case's window opening and its
 * country's last day of TPS. For the page inside the app alone; calendarSyncCase and the feed carry none of them.
 */
export function calendarRoadDays(c: Facts, today: string, courtOpen?: boolean): { type: CalendarRoadDayType; date: string }[] {
  const out: { type: CalendarRoadDayType; date: string }[] = [...roadDays(c, today, courtOpen)];
  if (get(c, "caseBasis") === "tps") {
    const country = get(c, "tpsCountry");
    const w = reregisteredForCurrentPeriod(c) ? null : reregistrationWindow(country, today);
    if (w) out.push({ type: "tps_reregistration_opens", date: w.opens });
    const d = tpsDesignationOf(country);
    if (d?.status === "terminated" && d.endsOn) out.push({ type: "tps_ends", date: d.endsOn });
  }
  return out.filter((d) => d.date >= today);
}

/** Those falling today or on one of the person's reminder days. */
export function roadDaysDue(c: Facts, today: string, reminderDays: readonly number[], courtOpen?: boolean): { type: CaseRoadDayType; date: string; daysUntil: number }[] {
  const on = new Set([0, ...reminderDays]);
  return roadDays(c, today, courtOpen).flatMap((d) => {
    const daysUntil = daysBetween(today, d.date);
    return on.has(daysUntil) ? [{ ...d, daysUntil }] : [];
  });
}

/** Days after day 150 its Monday line still goes: the two emails after the day, then it stops repeating itself. */
export const PAST_DAY_150_DAYS = 14;

/**
 * What an asylum road says this week, for the Monday email: day 150 while it's close or came within two weeks and the
 * work permit isn't filed; once it's filed and still undecided, day 180, before which USCIS can't issue the card. `day`
 * writes a date the way the email does.
 */
export function asylumWeekLines(c: Facts, today: string, day: (iso: string) => string, courtOpen?: boolean): string[] {
  const days = asylumDays(c, today, courtOpen);
  if (!days) return [];
  const soon = (date: string) => daysBetween(today, date) <= WEEK_NOTE_LEAD_DAYS;
  if (!workPermitFiled(c)) {
    if (days.applyOn > today) {
      return soon(days.applyOn) ? [`If nothing stops your asylum clock, you can apply for your work permit from ${day(days.applyOn)}, day ${ASYLUM_RULES.applyAfterDays}.`] : [];
    }
    if (daysBetween(days.applyOn, today) > PAST_DAY_150_DAYS) return [];
    return [`Your asylum clock is past day ${ASYLUM_RULES.applyAfterDays} if nothing stopped it. Check your day count before you apply for a work permit.`];
  }
  if (held(c, "eadApprovalDate") || held(c, "eadDenialDate") || days.cardOn <= today || !soon(days.cardOn)) return [];
  return [`If nothing stops your asylum clock, day ${ASYLUM_RULES.cardAfterDays} is ${day(days.cardOn)}. USCIS can't issue a first work permit before it.`];
}
