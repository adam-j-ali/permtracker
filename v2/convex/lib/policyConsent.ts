/**
 * Active consent to a policy change: the one home of its versions and rules.
 *
 * USCIS's Developer Portal affidavit checklist asks for active consent "when changes are made to privacy policies
 * and terms of service". The Privacy Policy (section 19) and the Terms promise it: a change that affects how
 * information already given is used doesn't apply to that person until they accept it, at sign-in with an account,
 * through an emailed link for alerts without one.
 *
 * Zero friction until a real change: everyone holds the baseline, and an absent acceptance means the baseline, so
 * nobody sees anything until POLICY_CONSENT_VERSION moves past it. Move it ONLY for a change that affects how
 * information already given is used (a new use, a new recipient), never for wording, a new section or a new kind
 * of information collected from then on. Versions are ISO days, so they compare as strings.
 */
import { MS_PER_HOUR } from "./time";

/** The version every account and subscriber holds without doing anything: the policy as of Nov 18 2026. */
export const POLICY_BASELINE_VERSION = "2026-11-18";

/**
 * The version that first used a watched receipt's changes beyond its email: its news in the app's notifications
 * (convex/lib/receiptNotifications.ts reads it, so an account sees that news only once it has accepted) and each
 * status kept while it's watched (convex/lib/uscisReceiptHistory.ts).
 */
export const RECEIPT_NEWS_VERSION = "2026-11-29";

/**
 * The version that first counts a saved case's steps after the I-140 (the I-485, the work permit, the travel document,
 * the consulate's interview, the card) in the public figures, for an account that counts its cases and accepted it
 * (convex/lib/countedCaseDates.ts). The Privacy Policy dated December 2, 2026 names them.
 */
export const LATER_DATES_VERSION = "2026-12-02";

/**
 * The version that first names five new uses of facts already saved: an OPT case's days and the first day to file the
 * N-400 in emails and on calendars, a pending step's receipt date for the inquiry reminder, and, on a shared case, the
 * firm's name from its claim and whether a visa number is available, worked out from the country of birth. It never
 * becomes POLICY_CONSENT_VERSION: each use is asked about by itself, inside its feature (lib/savedFactUses.ts).
 */
export const SAVED_FACTS_VERSION = "2026-12-22";

/**
 * The version that first names one more: a DACA, TPS or asylum case's days in emails (lib/roadDays.ts). An account that
 * signed up under the version before it is asked, like any other from before.
 */
export const ROAD_DAYS_VERSION = "2026-12-23";

/**
 * The version that first names three more: people's reported times at a case's own consulate, State's visa count for the
 * case's country, and the priority date in Telegram and the Chrome extension.
 */
export const CASE_USES_VERSION = "2026-12-24";

/**
 * The version that first names four: on an asylum or family case, the last day to file an I-730, from the grant day, and
 * the USCIS appointments on a connected calendar; when a step may be decided on a case kept for someone else; and the
 * week of someone's employers in the Monday email.
 */
export const ASYLUM_USES_VERSION = "2026-12-25";

/** The version that first names one more: a reminder before the annual asylum fee falls due (lib/asylumFee.ts). */
export const ASYLUM_FEE_VERSION = "2026-12-26";

/**
 * The version whose "Your Cases in the Public Figures" names every fact on a saved case that counts, for every kind of
 * case (lib/countedFacts.ts). An account from before it is asked once, by itself.
 */
export const PUBLIC_FIGURES_VERSION = "2026-12-27";

/** The version that first names one more: the last day to file the I-140 in Telegram (lib/savedFilingDay.ts). */
export const FILING_DAY_VERSION = "2026-12-28";

/** The version that first names one more: the reminders after an immigrant visa is issued (lib/caseNotices.ts). */
export const VISA_ISSUED_VERSION = "2026-12-29";

/** The version that first names one more: the notice that a travel proclamation adds or removes a case's country (lib/caseNotices.ts). */
export const TRAVEL_BAN_VERSION = "2026-12-30";

/** The version that first names one more: the notice that people report interviews at a case's consulate again (lib/caseNotices.ts). */
export const INTERVIEWS_AGAIN_VERSION = "2026-12-31";

/**
 * The version that first names two more: the notice that the National Visa Center has reached a case's own day
 * (lib/nvcDayNotice.ts), and the one that an application may follow a saved seasonal wage request or job order
 * (savedCaseMatches.ts).
 */
export const NVC_SEASONAL_VERSION = "2027-01-01";

/**
 * The version whose "Your Cases in the Public Figures" first names the days of a PERM's audit answer, reconsideration and
 * appeal (lib/countedFacts.ts PERM_REVIEW_FIELDS).
 */
export const PERM_REVIEWS_VERSION = "2027-01-02";

/**
 * The version whose "Your Cases in the Public Figures" first names showing the days since a person's own I-589 was filed
 * beside the waits from shared asylum timelines.
 */
export const ASYLUM_WAIT_VERSION = "2027-01-03";

/** The version that first names a to-do's words and day in reminders and the Monday email (lib/todos.ts). */
export const TODO_REMINDERS_VERSION = "2027-01-04";

/**
 * The version whose "Your Cases in the Public Figures" first names the updates of a person's USCIS account saved to a case:
 * the day, form and code of each.
 */
export const ACCOUNT_UPDATES_VERSION = "2027-01-05";

/** The newest version that needs active consent. Equal to the baseline until a change affects information given. */
export const POLICY_CONSENT_VERSION = LATER_DATES_VERSION;

/**
 * The text a new account agrees to when it signs up. SAVED_FACTS_TEXT_LIVE is set only once /privacy carries the text
 * naming the new uses, and each later one once /privacy carries its text too, so nobody is recorded as agreeing to words
 * the site doesn't show yet. They're read in order: a later text counts only with every one before it.
 */
const TEXTS = [
  ["SAVED_FACTS_TEXT_LIVE", SAVED_FACTS_VERSION],
  ["ROAD_DAYS_TEXT_LIVE", ROAD_DAYS_VERSION],
  ["CASE_USES_TEXT_LIVE", CASE_USES_VERSION],
  ["ASYLUM_USES_TEXT_LIVE", ASYLUM_USES_VERSION],
  ["ASYLUM_FEE_TEXT_LIVE", ASYLUM_FEE_VERSION],
  ["PUBLIC_FIGURES_TEXT_LIVE", PUBLIC_FIGURES_VERSION],
  ["FILING_DAY_TEXT_LIVE", FILING_DAY_VERSION],
  ["VISA_ISSUED_TEXT_LIVE", VISA_ISSUED_VERSION],
  ["TRAVEL_BAN_TEXT_LIVE", TRAVEL_BAN_VERSION],
  ["INTERVIEWS_AGAIN_TEXT_LIVE", INTERVIEWS_AGAIN_VERSION],
  ["NVC_SEASONAL_TEXT_LIVE", NVC_SEASONAL_VERSION],
  ["PERM_REVIEWS_TEXT_LIVE", PERM_REVIEWS_VERSION],
  ["ASYLUM_WAIT_TEXT_LIVE", ASYLUM_WAIT_VERSION],
  ["TODO_REMINDERS_TEXT_LIVE", TODO_REMINDERS_VERSION],
  ["ACCOUNT_UPDATES_TEXT_LIVE", ACCOUNT_UPDATES_VERSION],
] as const;

export function signupPolicyVersion(): string {
  let version: string = POLICY_CONSENT_VERSION;
  for (const [live, named] of TEXTS) {
    if (process.env[live] !== "on") break;
    version = named;
  }
  return version;
}

/**
 * What each version above the baseline changes, in one plain sentence. The banner, the accept page and the change
 * email all print it, so a person accepts something they were told. A test fails any version above the baseline
 * that has none. The baseline needs none: nobody is asked to accept it.
 */
export const POLICY_CHANGE_SUMMARIES: Readonly<Record<string, string>> = {
  [RECEIPT_NEWS_VERSION]:
    "Changes to the USCIS receipts you watch and news about the receipt blocks you follow now also show in your account's notifications, and we keep each status a watched receipt has shown.",
  [LATER_DATES_VERSION]:
    "If you count your cases in the public figures, their dates after the I-140 (the I-485, the work permit, the travel document, the consulate's interview and the card) count too, once you accept this change.",
};

/**
 * Every change someone who last accepted `accepted` hasn't seen, oldest first, as one text: accepting the current
 * version accepts each of them, so each is shown. Null when there's nothing to accept.
 */
export function changesSince(
  accepted: string | null | undefined,
  current: string = POLICY_CONSENT_VERSION,
  summaries: Readonly<Record<string, string>> = POLICY_CHANGE_SUMMARIES,
): string | null {
  const from = accepted ?? POLICY_BASELINE_VERSION;
  const said = Object.keys(summaries)
    .filter((v) => v > from && v <= current)
    .sort()
    .map((v) => summaries[v]);
  return said.length > 0 ? said.join(" ") : null;
}

const VERSION_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

/** A version as the routes take it: an ISO day, nothing longer. */
export function isPolicyVersion(v: unknown): v is string {
  return typeof v === "string" && v.length === 10 && VERSION_SHAPE.test(v);
}

/** Whether someone who last accepted `accepted` (absent: the baseline) must accept `current` before it applies. */
export function needsConsent(accepted: string | null | undefined, current: string = POLICY_CONSENT_VERSION): boolean {
  return (accepted ?? POLICY_BASELINE_VERSION) < current;
}

/**
 * The token purpose for one version's accept link. The version is inside the signed message, so a link mailed
 * for one version never accepts another.
 */
export function policyAcceptPurpose(version: string): `policy-accept:${string}` {
  return `policy-accept:${version}`;
}

/** Accept requests from one caller: enough for a household sharing an address, not a script's burst. */
export const POLICY_ACCEPT_IP_LIMIT = { limit: 20, windowMs: MS_PER_HOUR };

/**
 * The lists whose confirmed, live subscribers get a change email when they hold no account: the four alert kinds
 * and the weekly digest signed up for on its own (`newsletterSubscribers`), each with the ref prefix its rows carry
 * in queued mail, so an opt-out drops a queued copy (convex/lib/alertOutboxStore.ts).
 */
export const NOTICE_TABLES = ["caseStatusAlerts", "dolQueueAlerts", "bulletinAlerts", "employerAlerts", "newsletterSubscribers"] as const;
export type NoticeTable = (typeof NOTICE_TABLES)[number];
export const NOTICE_REF: Readonly<Record<NoticeTable, string>> = {
  caseStatusAlerts: "case",
  dolQueueAlerts: "queue",
  bulletinAlerts: "bulletin",
  employerAlerts: "employer",
  newsletterSubscribers: "digest",
};

/**
 * A row still in use: not unsubscribed, and for the kinds that finish, not finished (a queue alert sent its one
 * email, a case alert's case closed). An address whose only rows are finished has nothing running to consent for.
 */
export function liveRow(table: NoticeTable, row: { unsubscribedAt?: number; notifiedAt?: number; caseClosedAt?: number }): boolean {
  if (row.unsubscribedAt !== undefined) return false;
  if (table === "dolQueueAlerts") return row.notifiedAt === undefined;
  if (table === "caseStatusAlerts") return row.caseClosedAt === undefined;
  return true;
}

/** Rows read per sweep step: small enough for one mutation, many steps a minute. */
export const NOTICE_PAGE = 50;
