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
 * INTERVIEWS AGAIN. When people report immigrant visa interviews at the case's consulate again, for a case still waiting
 * for its own, once a pause and only while the record says interviews are paused. What "again" means is the build's one
 * rule (scripts/lib_reported_summary.py interviews_again: five people, three days, 45 days, after 30 days of none).
 *
 * BEHIND A SWITCH. Each is a new use of saved facts (./savedFactUses.ts): its own switch, then the account's own answer.
 */
import { v } from "convex/values";
import { addMonths, format, parseISO } from "date-fns";

import { afterVisa } from "../../src/lib/afterVisa";
import { parseSincePause } from "../../src/lib/reportedSummary";
import { pauseActive } from "../../src/lib/consular/facts";
import { awaitsInterview, finishesAbroad } from "../../src/lib/nvcOwnDay";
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
  interviewsAgain: boolean;
}
export const noticeUsesFor = (user: SavedFactAccount | null | undefined): NoticeUses => ({
  visaIssued: savedFactUseFor(user, "visaIssued"),
  travelBan: savedFactUseFor(user, "travelBan"),
  interviewsAgain: savedFactUseFor(user, "interviewsAgain"),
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

/** The consulates where people report interviews again, and the first day of the pause they stopped for. */
export const interviewsAgainValidator = v.object({ since: v.string(), posts: v.array(v.string()) });
export type InterviewsAgain = typeof interviewsAgainValidator.type;

/** Days the stored list may be behind before it isn't told from: the build makes it every hour. */
const LIST_DAYS = 2;

/**
 * What the stored "since-pause" list says today; undefined once the record says the pause is over. A list that's missing,
 * broken or old throws: that's a failed read, never "no consulate has".
 */
export function interviewsAgainOf(body: string | null | undefined, today: string): InterviewsAgain | undefined {
  if (!pauseActive()) return undefined;
  const list = parseSincePause(body);
  if (!list || daysBetween(list.today, today) > LIST_DAYS) throw new Error("the interviews people report since the pause are missing or old");
  return { since: list.since, posts: list.posts.filter((p) => p.again).map((p) => p.post) };
}

/** The notice for a case waiting on one of those consulates, or null. */
export function interviewsAgainNotice(caseData: object, again: InterviewsAgain | undefined, today: string): CaseNotice | null {
  const c = caseData as Facts;
  const post = c.consularPost;
  if (!again || typeof post !== "string" || !again.posts.includes(post) || !awaitsInterview(c, today)) return null;
  return { type: "interviews_again", key: `interviews:${again.since.slice(0, 7)}:${post}` };
}

/** Whether a case still calls for the notice a key names. */
export function noticeStands(caseData: object, key: string, today: string): boolean {
  const c = caseData as Facts;
  if (key.startsWith("interviews:")) return key.endsWith(`:${String(c.consularPost)}`) && awaitsInterview(c, today);
  return visaIssuedNotice(caseData, today) === key || travelBanNotice(caseData, today)?.key === key;
}

/** Every notice due on a case today and not told yet. `today` is the person's own day; `again` is as the run read it. */
export function caseNoticesDue(caseData: object, uses: NoticeUses, waitingSide: boolean, today: string, again?: InterviewsAgain): CaseNotice[] {
  if (!ownCaseAlone(caseData, waitingSide)) return [];
  const told = new Set((caseData as { noticesTold?: string[] }).noticesTold ?? []);
  const out: CaseNotice[] = [];
  const visa = uses.visaIssued ? visaIssuedNotice(caseData, today) : null;
  if (visa) out.push({ type: "visa_issued_next", key: visa });
  const ban = uses.travelBan ? travelBanNotice(caseData, today) : null;
  if (ban) out.push(ban);
  const interviews = uses.interviewsAgain ? interviewsAgainNotice(caseData, again, today) : null;
  if (interviews) out.push(interviews);
  return out.filter((n) => !told.has(n.key));
}
