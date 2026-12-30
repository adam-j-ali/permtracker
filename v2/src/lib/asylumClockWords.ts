/**
 * What the asylum work permit clock says: the calculator (/tools/asylum-clock), a case's own note and the API
 * (src/lib/api/checkCalculations.ts) read the same sentences, so none can answer differently. The counting is
 * src/lib/asylumClock.ts and asylumCourtClock.ts.
 */
import { longDate, weekdayName } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

import {
  ANNUAL_FEE,
  ASYLUM_RULES,
  FEE_PENALTIES_ON_HOLD,
  clockDays,
  type AsylumClockResult,
} from "./asylumClock";
import type { CourtClock } from "./asylumCourtClock";
import { formatDays } from "./format";

export const datedDay = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;

export type ClockPlace = "uscis" | "court";

/** What restarts a stopped clock, in each office's own words (the USCIS notice of 8/2026; EOIR OPPM 25-01). */
export const RESTARTS: Record<ClockPlace, string> = {
  uscis:
    "A clock USCIS stopped for a delay you caused restarts when you go to the appointment it was waiting for: the rescheduled " +
    "fingerprint visit or interview, or the interview at your new asylum office. A missed decision pick-up stays stopped until " +
    "your first immigration court hearing.",
  court:
    "A court clock stopped at a hearing restarts at your next hearing, if the reason the judge records for that hearing is one " +
    "that runs the clock. A delay caused by the government or the court runs it; asking for more time to prepare, or to find a " +
    "lawyer, stops it.",
};

export const USCIS_CLOCK =
  "USCIS's Case Status Online, with your I-589 receipt number, says whether the clock is stopped, and the days on it when it stopped.";

/** Day 150 and day 180. Once passed, the day is known only where nothing ever stopped the clock since the filing day. */
export function clockMarks(filedOn: string, clock: AsylumClockResult, today: string): { applyOn: string | null; cardOn: string | null } {
  const neverStopped = clock.running && clock.days === daysBetween(filedOn, today);
  const reached = clock.running && (neverStopped || clock.daysToCard > 0) ? clockDays(clock, today) : null;
  if (!reached) return { applyOn: null, cardOn: null };
  const applyOn = reached.applyOn >= today && clock.canApplyNow ? today : neverStopped || reached.applyOn > today ? reached.applyOn : null;
  return { applyOn, cardOn: reached.cardOn };
}

/** A sentence with a day in it, which the page sets in bold. */
export interface DayLine {
  lead: string;
  day?: string;
  tail?: string;
}

export const lineText = (l: DayLine) => `${l.lead}${l.day ? datedDay(l.day) : ""}${l.tail ?? ""}`;

/** A running clock: when the I-765 can be filed, then when a card can be issued. */
export function runningLines(clock: AsylumClockResult, today: string): [DayLine[], DayLine] {
  const count: DayLine = { lead: `Your clock is at ${clock.days} days. ` };
  const apply: DayLine = clock.canApplyNow
    ? { lead: "You can file Form I-765 for a work permit now." }
    : { lead: "You can file Form I-765 from ", day: clock.applyOn ?? today, tail: `, in ${clock.daysToApply} days.` };
  const card: DayLine =
    clock.daysToCard === 0
      ? { lead: `The 180 days have run, so USCIS can issue the card, and has ${ASYLUM_RULES.decideWithinDays} days to decide once the I-765 is filed.` }
      : { lead: "USCIS can issue the card from ", day: clock.cardOn ?? today, tail: `, if the clock keeps running: ${clock.daysToCard} days from today.` };
  return [[count, apply], card];
}

export function stoppedWords(clock: AsylumClockResult): string {
  return clock.daysToCard === 0
    ? `Your clock stopped at ${clock.days} days, past the 180. USCIS can issue the card once it decides the I-765.`
    : `Your clock is stopped at ${clock.days} days. Once it restarts, ` +
        (clock.daysToApply === 0
          ? `you can file Form I-765 at once, and a card can be issued ${clock.daysToCard} days later.`
          : `it's ${clock.daysToApply} days to filing Form I-765 and ${clock.daysToCard} to a card.`);
}

export const ANNUAL_FEE_DUE_LEAD = "The annual asylum fee next falls due on ";

export const ANNUAL_FEE_DUE_TAIL =
  `, if the application is still pending: $${ANNUAL_FEE.dollars} in fiscal year ${ANNUAL_FEE.fiscalYear}, paid by the principal applicant ` +
  `only. USCIS sends a notice, and you have ${ASYLUM_RULES.feeNoticeDays} days from its date to pay. ${FEE_PENALTIES_ON_HOLD}`;

/** A work permit's end date: what to do about renewing it. `renewFrom` is asylumClock.renewFrom of it. */
export function renewalWords(cardEnds: string, renewFromDay: string, today: string): { head: string | null; body: string } {
  if (cardEnds < today) {
    return {
      head: null,
      body: `This card ended on ${datedDay(cardEnds)}. A renewal doesn't extend it, so working again waits for the new card, unless your status itself lets you work.`,
    };
  }
  const now = renewFromDay <= today;
  return {
    head: now ? "You can file the renewal now." : `USCIS suggests filing the renewal from ${datedDay(renewFromDay)}.`,
    body: `${now ? `USCIS suggests filing up to ${ASYLUM_RULES.renewWithinDays} days before the card ends.` : `That's ${ASYLUM_RULES.renewWithinDays} days before the card ends.`} A renewal doesn't extend the card, so it's good through ${datedDay(cardEnds)}.`,
  };
}

export const ASYLUM_CLOCK_NOTES = [
  `8 CFR 208.7(a)(1)(i): Form I-765 may be filed no earlier than ${ASYLUM_RULES.applyAfterDays} days after a complete asylum application is received. An application rejected as incomplete never starts the clock.`,
  `8 CFR 208.7(a)(1)(v): USCIS has ${ASYLUM_RULES.decideWithinDays} days to decide the I-765, and no card is issued before ${ASYLUM_RULES.cardAfterDays} days after the asylum application was filed.`,
  "8 CFR 208.7(a)(2): any delay you ask for or cause isn't counted, a missed fingerprint appointment without good cause included. A missed interview or hearing can bar a work permit unless you show exceptional circumstances (8 CFR 208.7(a)(4)).",
  "The clock counts calendar days. Neither the regulation nor USCIS says calendar or business days in so many words.",
  "A 365-day wait was proposed on Feb 23, 2026 (91 FR 8616). It isn't final, so the 150 and 180 days still apply.",
  `The annual asylum fee: 91 FR 22952 (Apr 29, 2026) and 8 CFR 208.3(c)(6). The $${ANNUAL_FEE.dollars} is USCIS's figure for fiscal year ${ANNUAL_FEE.fiscalYear} (91 FR 62540, ${longDate(ANNUAL_FEE.setOn)}). The penalties for not paying are on hold: Venezuelan Association of Massachusetts v. USCIS, 1:26-cv-13038 (D. Mass. Aug 5, 2026).`,
] as const;

/** Where a person sees their codes: EOIR's questions and answers on the asylum clock (read December 7 2026). */
const CODE_SOURCE = "The immigration court's online portal for respondents lists your codes, or your attorney can look them up.";

/** A court count: the answer first, then what it was counted from. */
export function courtClockWords(c: CourtClock): { answer: string; detail: string; rest?: string[] } {
  if (c.state === "missing") {
    const list = c.days.map((d) => longDate(d) ?? d);
    const named = list.length > 3 ? `${list.slice(0, 3).join("; ")} and ${list.length - 3} more` : list.length > 1 ? `${list.slice(0, -1).join("; ")} and ${list.at(-1)}` : list[0];
    return {
      answer: "We can't count your work permit days yet.",
      detail: `Add the adjournment code for the ${list.length === 1 ? "hearing" : "hearings"} on ${named}. ${CODE_SOURCE}`,
      rest: list.slice(3),
    };
  }
  if (c.state === "decided") {
    return {
      answer: `Your work permit clock stopped at ${formatDays(c.days)}, when the judge decided the case on ${longDate(c.on) ?? c.on}.`,
      detail: "It doesn't run during an appeal. If a higher court sends the case back, USCIS adds the days on appeal.",
    };
  }
  const { clock } = c;
  const appeal = c.appealDays > 0 ? `That includes ${formatDays(c.appealDays)} on appeal: send USCIS the remand order with your I-765.` : "";
  if (clock.canApplyNow) {
    const card =
      clock.daysToCard === 0
        ? `The ${ASYLUM_RULES.cardAfterDays} days a card needs have run too.`
        : clock.running && clock.cardOn
          ? `A card can be issued from ${datedDay(clock.cardOn)}, if nothing stops the clock.`
          : `The clock is stopped, and a card needs ${formatDays(clock.daysToCard)} more.`;
    return { answer: `By our count your clock is at ${formatDays(clock.days)}, so you can file Form I-765 for a work permit.`, detail: [card, appeal].filter(Boolean).join(" ") };
  }
  if (!clock.running) {
    return {
      answer: `By our count your clock stopped at ${formatDays(clock.days)}${c.stoppedOn ? `, at the hearing on ${longDate(c.stoppedOn) ?? c.stoppedOn}` : ""}.`,
      detail: [`Once a hearing's code runs it again, it's ${formatDays(clock.daysToApply)} to filing Form I-765 and ${formatDays(clock.daysToCard)} to a card.`, appeal].filter(Boolean).join(" "),
    };
  }
  return {
    answer: `By our count your clock is at ${formatDays(clock.days)}. You can file Form I-765 from ${datedDay(clock.applyOn!)}.`,
    detail: [`A card can be issued from ${datedDay(clock.cardOn!)}. A hearing whose code stops the clock moves both days.`, appeal].filter(Boolean).join(" "),
  };
}

export const COURT_CLOCK_LIMITS = "Counted from the day you filed. It can't see a delay while USCIS had the case, or a continuance granted between hearings.";
export const COURT_CLOCK_APPEAL =
  "If a US Court of Appeals sent the case back, USCIS's notice counts from the Board's decision, so check the days with an attorney.";

/** EOIR's own page on correcting its clock (dated April 9 2025, read December 22 2026). */
export const COURT_CORRECTIONS_URL = "https://www.justice.gov/eoir/asylum-ead-clock-requests";
export const COURT_COUNT_LINK = "ask in writing to have it corrected";
export const COURT_COUNT_AFTER = ". A written request gets an answer within 25 business days.";

/** Whose count matters for a case in court, ending before the link to EOIR's page. */
export function courtCountWords(remanded: boolean): string {
  return (
    "The count here is ours. The court keeps its own and sends it to USCIS, which decides the work permit. " +
    (remanded
      ? ""
      : "The court's line, 800-898-7180 (TDD 800-828-1120), gives its days, and USCIS says you can rely on them unless you lodged your " +
        "application at the court or your case came back from the Board of Immigration Appeals. ") +
    "If the court's count looks wrong, ask the judge at a hearing, or "
  );
}
