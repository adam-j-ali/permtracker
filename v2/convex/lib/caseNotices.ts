/**
 * The notices a person gets about their own case in the morning's reminders (scheduledJobs.ts getCasesNeedingReminders,
 * deadlineDigest.ts): one in the app and one row of that day's reminder email, each told once. `noticesTold` on the case
 * keeps what was told, by a key that names the fact it rests on, so a corrected day or a second change is news again.
 *
 * WHOSE. Their own case alone: never a spouse's or a child's, never a client's, and never anyone else its reminders are
 * copied to (reminderRecipients.ts). That's what the Privacy Policy's lines name.
 *
 * THE IMMIGRANT VISA, ONCE ISSUED. USCIS's immigrant fee is paid before travel, and the visa lasts at most six months
 * from the day it was issued (22 CFR 42.72(a)), sometimes less, so no last day is worked out: the one printed on it is.
 * Told 3, 30, 90 and 150 days after the issue day until the entry or the card is saved, a refusal follows, or six months
 * pass. The early ones are the ones a visa cut short still leaves time for.
 *
 * THE TRAVEL PROCLAMATION. When one adds or removes the country on a case that ends at a consulate: the country of
 * citizenship, else of birth, as the caution on the case page reads it (src/lib/travelBan.ts travelBanCaution). It's
 * told from the day our own dated list takes the change (TRAVEL_BAN_CHANGES), for 30 days, and only the newest change
 * that names the country is. Nobody is told of the list as it already stood.
 *
 * BEHIND A SWITCH. Each is a new use of saved facts (./savedFactUses.ts): its own switch, then the account's own answer.
 */
import { addMonths, format, parseISO } from "date-fns";

import { afterVisa } from "../../src/lib/afterVisa";
import { finishesAbroad } from "../../src/lib/nvcOwnDay";
import { TRAVEL_BAN_CHANGES, type TravelBanChange } from "../../src/lib/travelBan";
import type { CaseNoticeType } from "./caseNoticeWords";
import { citizenshipOpen } from "./citizenship";
import { isOwnCaseMarked } from "./clientCaseLinks";
import { isValidISODate } from "./dateValidation";
import { savedFactUseFor, type SavedFactAccount } from "./savedFactUses";
import { daysBetween } from "./time";
import { standingVisaRefusal, type VisaRefusalFacts } from "./visaRefusal";

type Facts = Record<string, unknown>;

/** Days after the visa was issued that each reminder comes. */
export const VISA_ISSUED_DAYS = [3, 30, 90, 150] as const;
/** The longest an immigrant visa lasts, 22 CFR 42.72(a). */
export const VISA_MONTHS = 6;

/** Which notices this account may get: each one's switch, and its own answer. */
export interface NoticeUses {
  visaIssued: boolean;
  travelBan: boolean;
}
export const noticeUsesFor = (user: SavedFactAccount | null | undefined): NoticeUses => ({
  visaIssued: savedFactUseFor(user, "visaIssued"),
  travelBan: savedFactUseFor(user, "travelBan"),
});

/** Whether a case is the account holder's own: marked so, or on an account of someone waiting on a case. Never a relative's. */
export function ownCaseAlone(c: object, waitingSide: boolean): boolean {
  return !(c as Facts).householdRole && (waitingSide || isOwnCaseMarked(c));
}

/** The visa reminder a case has come to, by its key, or null when there's nothing left to say. */
export function visaIssuedNotice(caseData: object, today: string): string | null {
  const c = caseData as Facts;
  const issued = c.visaIssuedDate;
  if (typeof issued !== "string" || !isValidISODate(issued) || !finishesAbroad(c) || afterVisa(c)?.stage !== "enter" || standingVisaRefusal(c as VisaRefusalFacts)) return null;
  if (today > format(addMonths(parseISO(issued), VISA_MONTHS), "yyyy-MM-dd")) return null;
  const since = daysBetween(issued, today);
  const reached = VISA_ISSUED_DAYS.filter((n) => n <= since);
  return reached.length > 0 ? `visa:${issued}:${reached[reached.length - 1]}` : null;
}

export interface CaseNotice {
  type: CaseNoticeType;
  key: string;
}

/** Days a change to the proclamation's list stays news. */
export const BAN_NEWS_DAYS = 30;

const countryCode = (value: unknown): string => (typeof value === "string" ? value.trim().toUpperCase() : "");

/** The newest change that names the case's country, while it's news; null when none does. `citizenship`: a case may keep one. */
export function travelBanNotice(
  caseData: object,
  today: string,
  citizenship: boolean = citizenshipOpen(),
  changes: readonly TravelBanChange[] = TRAVEL_BAN_CHANGES,
): CaseNotice | null {
  const c = caseData as Facts;
  if (!finishesAbroad(c) || c.usEntryDate || c.cardProducedDate || c.cardReceivedDate) return null;
  const code = (citizenship ? countryCode(c.citizenshipCountry) : "") || countryCode(c.countryOfBirth);
  if (!code) return null;
  const naming = changes.filter((x) => x.recorded <= today && (x.added.includes(code) || x.removed.includes(code)));
  const [newest] = naming.sort((a, b) => b.published.localeCompare(a.published));
  if (!newest || daysBetween(newest.recorded, today) > BAN_NEWS_DAYS) return null;
  const way = newest.added.includes(code) ? "added" : "removed";
  return { type: `travel_ban_${way}`, key: `ban:${newest.published}:${way}:${code}` };
}

/** Whether a case still calls for the notice a key names. */
export function noticeStands(caseData: object, key: string, today: string): boolean {
  return visaIssuedNotice(caseData, today) === key || travelBanNotice(caseData, today)?.key === key;
}

/** Every notice due on a case today and not told yet. `today` is the person's own day. */
export function caseNoticesDue(caseData: object, uses: NoticeUses, waitingSide: boolean, today: string): CaseNotice[] {
  if (!ownCaseAlone(caseData, waitingSide)) return [];
  const told = new Set((caseData as { noticesTold?: string[] }).noticesTold ?? []);
  const out: CaseNotice[] = [];
  const visa = uses.visaIssued ? visaIssuedNotice(caseData, today) : null;
  if (visa) out.push({ type: "visa_issued_next", key: visa });
  const ban = uses.travelBan ? travelBanNotice(caseData, today) : null;
  if (ban) out.push(ban);
  return out.filter((n) => !told.has(n.key));
}
