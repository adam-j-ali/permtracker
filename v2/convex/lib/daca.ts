/**
 * DACA (Deferred Action for Childhood Arrivals, Form I-821D): when USCIS recommends filing the renewal, and what USCIS
 * says about first requests today. The switch that keeps a DACA road closed until its Privacy Policy line is live is
 * DACA_ROAD (./roadSwitches.ts).
 *
 * Every rule is USCIS's own words, read on Monday, December 14 2026, on its DACA page (https://www.uscis.gov/DACA,
 * "Last Reviewed/Updated: 01/24/2025"), and the renewal sentence again on the I-821D's own page
 * (https://www.uscis.gov/i-821d, "Last Reviewed/Updated: 06/01/2026"):
 *
 *  - "As USCIS has long recommended, we strongly encourage DACA recipients to submit your DACA renewal request to us
 *    between 120 and 150 days (4 to 5 months) before the expiration date located on your current Form I-797 DACA
 *    approval notice."
 *  - "Please note that filing earlier than 150 days before your current DACA expiration date will not result in a
 *    faster decision."
 *  - "USCIS will continue to accept initial requests but will not process initial DACA requests at this time."
 *
 * The window is USCIS's recommendation, never a deadline: the app says "USCIS recommends", and a renewal filed outside
 * it still counts. Its first day (150 days before the end) and its last (120 days before) are both in it. Nothing here
 * says how long DACA lasts or what follows its end: neither page says it, so the app doesn't either.
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page and the Monday email read the same rules.
 */
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { dayFromNumber, dayNumber } from "./time";
import { isoDayOrNull } from "./dateValidation";

/** "between 120 and 150 days (4 to 5 months) before the expiration date": the window's first and last day. */
export const RENEWAL_EARLIEST_DAYS = 150;
export const RENEWAL_LATEST_DAYS = 120;

/** The page every rule here is read from, and the day USCIS last updated it. */
export const DACA_PAGE = { url: "https://www.uscis.gov/DACA", updated: "2025-01-24" } as const;

/** USCIS's own sentence on first requests, quoted where a first request is waiting. */
export const INITIAL_REQUESTS_WORDS = "USCIS will continue to accept initial requests but will not process initial DACA requests at this time.";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its DACA facts: any object, its other fields ignored. */
type DacaFacts = object;
const factsOf = (c: DacaFacts) =>
  c as { dacaExpirationDate?: unknown; dacaRenewalFilingDate?: unknown; i821dFilingDate?: unknown; i821dReceiptNumber?: unknown; i821dApprovalDate?: unknown; dacaRequestType?: unknown; i821dDenialDate?: unknown };
const minusDays = (day: string, n: number) => dayFromNumber(dayNumber(day) - n);

export type RenewalState = "upcoming" | "open" | "passed" | "ended";

export interface RenewalWindow {
  /** Before the window, in it, after it with the DACA still in force, or after the DACA's last day. */
  state: RenewalState;
  /** 150 days before the end: the first day USCIS recommends filing. */
  opens: string;
  /** 120 days before the end: the last day USCIS recommends filing. */
  closes: string;
  /** The day the deferred action ends, as the person's approval notice prints it. */
  ends: string;
}

/**
 * Where the renewal window USCIS recommends stands on `today` (an Eastern day), counted back from the end date the
 * person saved from their approval notice. Null with no end date saved.
 */
export function dacaRenewalWindow(c: DacaFacts, today: string): RenewalWindow | null {
  const ends = isoDayOrNull(factsOf(c).dacaExpirationDate);
  if (!ends || !DAY.test(today)) return null;
  const opens = minusDays(ends, RENEWAL_EARLIEST_DAYS);
  const closes = minusDays(ends, RENEWAL_LATEST_DAYS);
  const state: RenewalState = today < opens ? "upcoming" : today <= closes ? "open" : today <= ends ? "passed" : "ended";
  return { state, opens, closes, ends };
}

/**
 * Whether the person filed to renew the deferred action in force: a renewal day saved on or after the day it was
 * approved. A renewal filed for an earlier period doesn't count once a newer approval is saved. With no approval day
 * saved, any renewal day counts: the app can't say it's for an older period.
 */
export function dacaRenewalFiled(c: DacaFacts): boolean {
  const filed = isoDayOrNull(factsOf(c).dacaRenewalFilingDate);
  if (!filed) return false;
  const approved = isoDayOrNull(factsOf(c).i821dApprovalDate);
  return approved ? filed >= approved : true;
}

/**
 * Whether the request this case follows is itself the renewal, with USCIS and undecided: the period in force has its
 * renewal in, so nothing here asks for another. It ticks no step of the road, which waits on that request's decision.
 */
function renewalWithUscis(c: DacaFacts): boolean {
  const f = factsOf(c);
  const sent = !!isoDayOrNull(f.i821dFilingDate) || (typeof f.i821dReceiptNumber === "string" && f.i821dReceiptNumber.trim() !== "");
  return f.dacaRequestType === "renewal" && sent && !isoDayOrNull(f.i821dApprovalDate) && !isoDayOrNull(f.i821dDenialDate);
}

/** Whether the period in force needs no renewal request from the person: one was filed after it, or is with USCIS now. */
export const dacaRenewalIn = (c: DacaFacts): boolean => dacaRenewalFiled(c) || renewalWithUscis(c);

/** The window USCIS recommends, as two dated marks, while the person hasn't filed the renewal; none with no end date. */
export function dacaWindowEvents(c: DacaFacts): { label: string; date: string }[] {
  const ends = isoDayOrNull(factsOf(c).dacaExpirationDate);
  if (!ends || dacaRenewalIn(c)) return [];
  return [
    { label: "Recommended renewal window opens", date: minusDays(ends, RENEWAL_EARLIEST_DAYS) },
    { label: "Recommended renewal window ends", date: minusDays(ends, RENEWAL_LATEST_DAYS) },
  ];
}

/**
 * The dates the renewal puts on a DACA road's last step: the window USCIS recommends (dacaWindowEvents) and the day the
 * deferred action ends. Never a stage of the road: they show beside the step's own dates.
 */
export function dacaRenewalEvents(c: DacaFacts): { label: string; date: string }[] {
  const ends = isoDayOrNull(factsOf(c).dacaExpirationDate);
  return ends ? [...dacaWindowEvents(c), { label: "DACA ends", date: ends }] : [];
}

/**
 * What a DACA case's page says under its renewal step, in sentences: where the recommended window stands on `today`
 * while the renewal isn't filed. Empty once it's filed, or with no end date saved. `day` writes a date the way the page
 * does.
 */
export function dacaRenewalLines(c: DacaFacts, today: string, day: (iso: string) => string): string[] {
  const w = dacaRenewalWindow(c, today);
  if (!w || dacaRenewalIn(c)) return [];
  if (w.state === "upcoming") {
    return [
      `USCIS recommends filing your renewal between ${day(w.opens)} and ${day(w.closes)}, 120 to 150 days before your DACA ends on ${day(w.ends)}.`,
      "Filing earlier than 150 days before won't bring a faster decision, USCIS says.",
    ];
  }
  if (w.state === "open") return [`USCIS recommends filing your renewal by ${day(w.closes)}. Your DACA ends ${day(w.ends)}.`];
  if (w.state === "passed") return [`Your DACA ends ${day(w.ends)}. USCIS recommended filing the renewal by ${day(w.closes)}.`];
  return [`Your DACA ended ${day(w.ends)}.`];
}

/**
 * What a DACA road says this week, one sentence each, for the Monday email: the recommended window while it's open,
 * about to open (WEEK_NOTE_LEAD_DAYS) or past with the DACA still in force, and the renewal not filed. Nothing when
 * there's nothing to do. `day` writes a date the way the email does.
 */
export function dacaWeekLines(c: DacaFacts, today: string, day: (iso: string) => string): string[] {
  const w = dacaRenewalWindow(c, today);
  if (!w || dacaRenewalIn(c)) return [];
  if (w.state === "upcoming" && dayNumber(w.opens) - dayNumber(today) <= WEEK_NOTE_LEAD_DAYS) {
    return [`USCIS's recommended window for your DACA renewal opens ${day(w.opens)}.`];
  }
  if (w.state === "open") return [`USCIS recommends filing your DACA renewal by ${day(w.closes)}. Your DACA ends ${day(w.ends)}.`];
  if (w.state === "passed") return [`Your DACA ends ${day(w.ends)}. USCIS recommended filing the renewal by ${day(w.closes)}.`];
  return [];
}

/**
 * Whether a first request is waiting: the I-821D is an initial request with no decision saved. USCIS's own sentence on
 * initial requests (INITIAL_REQUESTS_WORDS) shows beside it, with its page and the day USCIS updated it.
 */
export function initialRequestWaiting(c: DacaFacts): boolean {
  const f = factsOf(c);
  return f.dacaRequestType === "initial" && !isoDayOrNull(f.i821dApprovalDate) && !isoDayOrNull(f.i821dDenialDate);
}
