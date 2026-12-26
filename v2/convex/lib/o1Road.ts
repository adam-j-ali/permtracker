/**
 * The person's own O-1 (Form I-129, the O classification for extraordinary ability): the period its approval notice
 * gives, and what the road, the case page and the Monday email say about it. The switch that keeps an O-1 road closed
 * until its Privacy Policy line is live is O1_ROAD (./roadSwitches.ts).
 *
 * 8 CFR 214.2(o), read Monday, December 14 2026 through the eCFR's own API (title 8 current to December 10 2026):
 *  - (o)(6)(i): the approval notice "shall include the alien beneficiary name, the classification, and the petition's
 *    period of validity". The road keeps that period as the notice prints it and never works one out.
 *  - (o)(6)(iii)(A): an approved O-1 petition "shall be valid for a period of time determined by the Director to be
 *    necessary to accomplish the event or activity, not to exceed 3 years". A period typed longer than that is named
 *    as one to check against the notice, never refused: the notice is the person's, and a typo is likelier than a rule.
 *  - (o)(10): "A beneficiary may be admitted to the United States for the validity period of the petition, plus a
 *    period of up to 10 days before the validity period begins and 10 days after the validity period ends. The
 *    beneficiary may only engage in employment during the validity period of the petition."
 *  - (o)(11): "A petition extension generally may be filed only if the validity of the original petition has not
 *    expired." So an extension counts for the road only when it was filed on or before the period's last day.
 *  - (o)(12)(ii): "An extension of stay may be authorized in increments of up to 1 year for an O-1 or O-2 beneficiary to
 *    continue or complete the same event or activity for which he or she was admitted plus an additional 10 days".
 *  - (o)(13): the filing of a preference petition is not a basis for denying an O-1, and "The alien may legitimately
 *    come to the United States for a temporary period as an O-1 nonimmigrant and depart voluntarily at the end of his or
 *    her authorized stay and, at the same time, lawfully seek to become a permanent resident of the United States."
 *
 * And 8 CFR 204.5(h), read the same day: "(1) An alien, or any person on behalf of the alien, may file an I-140 visa
 * petition for classification under section 203(b)(1)(A) of the Act as an alien of extraordinary ability", and "(5)
 * ... Neither an offer for employment in the United States nor a labor certification is required for this
 * classification". The road links the site's EB-1A page for that next step and builds no EB-1 road of its own.
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page and the Monday email read the same rules.
 */
import { requestsLeft, rfeEnded } from "./perm/openRequests";
import { rfeEntriesOn } from "./perm/rfeForms";
import { format, isValid, parseISO } from "date-fns";

import { anniversary } from "./perm/calculators/naturalization";
import { dayNumber } from "./time";

/** (o)(6)(iii)(A): the longest an O-1 petition is approved for. */
export const O1_MAX_YEARS = 3;
/** (o)(12)(ii): the longest each extension is authorized for. */
export const O1_EXTENSION_MAX_YEARS = 1;
/** (o)(10): the days of admission allowed before and after the period, with no work in them. */
export const O1_ADMISSION_GRACE_DAYS = 10;

/**
 * The Monday email names the period's end only this many days ahead: about six months, the app's choice, since the
 * petitioner prepares and files the extension, and (o)(2)(i) lets a petition be filed up to a year before it's needed.
 */
export const O1_EXTENSION_NOTE_DAYS = 180;

/** The site's page for the green cards a person files for themselves, EB-1A among them. */
export const EB1A_PAGE = "/self-petition";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its O-1 facts: any object, its other fields ignored. */
type O1Facts = object;
const get = (c: O1Facts, field: string): unknown => (c as Record<string, unknown>)[field];
const dayOf = (v: unknown): string | null => {
  if (typeof v !== "string" || !DAY.test(v)) return null;
  const d = parseISO(v);
  return isValid(d) && format(d, "yyyy-MM-dd") === v ? v : null;
};

/** The period the approval notice gives: its last day, and its first when it's typed. Null without the last day. */
export function o1Period(c: O1Facts): { from: string | null; until: string } | null {
  const until = dayOf(get(c, "o1ValidUntilDate"));
  return until ? { from: dayOf(get(c, "o1ValidFromDate")), until } : null;
}

/** The period has begun by `today`: its first day has come, or only its last day is typed, which the notice gives with a first. */
export function o1PeriodBegun(c: O1Facts, today: string): boolean {
  const p = o1Period(c);
  const from = p ? p.from : dayOf(get(c, "o1ValidFromDate"));
  return from ? from <= today : p !== null;
}

/**
 * A period typed longer than (o)(6)(iii)(A) allows: past the day O1_MAX_YEARS on from its first day (a February 29
 * counted on March 1, the later day, so a real three-year period is never named). False without both days.
 */
export function o1PeriodTooLong(c: O1Facts): boolean {
  const p = o1Period(c);
  if (!p?.from) return false;
  const limit = format(anniversary(parseISO(p.from), O1_MAX_YEARS).at, "yyyy-MM-dd");
  return p.until > limit;
}

/**
 * The extension's filing day, when it counts for the road: filed on or before the period's last day ((o)(11)), or with
 * no last day typed to hold it against. Null otherwise.
 */
export function o1ExtensionInTime(c: O1Facts): string | null {
  const filed = dayOf(get(c, "o1ExtensionFilingDate"));
  if (!filed) return null;
  const p = o1Period(c);
  return !p || filed <= p.until ? filed : null;
}

interface Request {
  form?: string | null;
  receivedDate?: string | null;
  responseSubmittedDate?: string | null;
}

/**
 * A request for evidence after the filing with no answer sent and no decision since (perm/openRequests.ts): its day. Null otherwise. Read from the case's request
 * entries, then from the two days kept from before a request on an O-1 was an entry.
 */
export function o1RfeWaiting(c: O1Facts): string | null {
  const entries = get(c, "rfeEntries");
  const open = Array.isArray(entries) ? requestsLeft(c, rfeEntriesOn(entries as Request[], "I-129")).find((e) => dayOf(e.receivedDate) && !e.responseSubmittedDate) : undefined;
  if (open) return dayOf(open.receivedDate);
  const asked = dayOf(get(c, "o1RfeIssuedDate"));
  if (!asked || rfeEnded(c, { form: "I-129", receivedDate: asked })) return null;
  const answered = dayOf(get(c, "o1RfeResponseDate"));
  return answered && answered >= asked ? null : asked;
}

/** Those two days beside the decision step (an entry's are caseRoadView.ts noticeEvents'), never a stage of it: its day and the answer's. */
export function o1RfeEvents(c: O1Facts): { label: string; date: string }[] {
  const asked = dayOf(get(c, "o1RfeIssuedDate"));
  const answered = dayOf(get(c, "o1RfeResponseDate"));
  return [...(asked ? [{ label: "Evidence requested", date: asked }] : []), ...(answered ? [{ label: "Evidence sent", date: answered }] : [])];
}

/**
 * What an O-1 case's page says under its period step, in sentences: where the period stands on `today`, that work stops
 * at its last day, when an extension has to be filed by, and a period longer than the rule allows. Empty without the
 * last day. `day` writes a date the way the page does; `client` words the same days for the person managing the case.
 */
export function o1PeriodLines(c: O1Facts, today: string, day: (iso: string) => string, client = false): string[] {
  const p = o1Period(c);
  if (!p || !DAY.test(today)) return [];
  const extended = o1ExtensionInTime(c);
  const period = client ? "The client's O-1 period" : "Your O-1 period";
  const canWork = client ? "The client can work" : "You can work";
  const notice = client ? "the approval notice" : "your approval notice";
  const out: string[] = [];
  if (p.from && today < p.from) out.push(`${period} runs from ${day(p.from)} through ${day(p.until)}. ${canWork} on it only within those days.`);
  else if (today <= p.until) out.push(`${canWork} on ${client ? "the" : "your"} O-1 through ${day(p.until)}, the last day of the period on ${notice}.`);
  else out.push(`${period} ended ${day(p.until)}.`);
  if (extended) {
    out.push(`${client ? "The" : "Your"} extension was filed ${day(extended)}, before the period ended.`);
  } else if (today <= p.until) {
    out.push(
      `USCIS generally takes an extension only while the petition is still valid, so it has to be filed by ${day(p.until)}. Each extension is for up to ${O1_EXTENSION_MAX_YEARS} year.`,
    );
  }
  if (today <= p.until) {
    out.push(`The rule allows admission for up to ${O1_ADMISSION_GRACE_DAYS} days after the period, with no work in them. The date on ${client ? "the client's" : "your"} I-94 is the one that counts.`);
  }
  if (o1PeriodTooLong(c)) out.push(`That's longer than the ${O1_MAX_YEARS} years an O-1 petition can be approved for. Check the dates against ${notice}.`);
  return out;
}

/**
 * What an O-1 road says this week, for the Monday email: the period's last day while it's O1_EXTENSION_NOTE_DAYS off or
 * nearer and no extension was filed in time. Nothing otherwise. `day` writes a date the way the email does.
 */
export function o1WeekLines(c: O1Facts, today: string, day: (iso: string) => string): string[] {
  const p = o1Period(c);
  if (!p || !DAY.test(today) || o1ExtensionInTime(c)) return [];
  const ahead = dayNumber(p.until) - dayNumber(today);
  return ahead >= 0 && ahead <= O1_EXTENSION_NOTE_DAYS ? [`Your O-1 period ends ${day(p.until)}. An extension has to be filed by then.`] : [];
}
