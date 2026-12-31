/**
 * The new uses of facts an account already saved, each allowed or refused by itself.
 *
 * The Privacy Policy (section 19) promises that a new use of information already given doesn't apply until the person
 * agrees to it. An account that signed up under the text naming these uses agreed to them there, so they're on for it.
 * An account from before is asked once, in one short question inside the feature the use serves, and a no is kept for
 * good. Either kind changes its answer in Settings. Accepting some other policy change never counts as a yes here:
 * its text doesn't name these uses.
 */
import { v, type Infer } from "convex/values";

import { ACCOUNT_UPDATES_VERSION, ASYLUM_FEE_VERSION, ASYLUM_USES_VERSION, ASYLUM_WAIT_VERSION, CASE_USES_VERSION, FILING_DAY_VERSION, INTERVIEWS_AGAIN_VERSION, NVC_SEASONAL_VERSION, PERM_REVIEWS_VERSION, ROAD_DAYS_VERSION, SAVED_FACTS_VERSION, TODO_REMINDERS_VERSION, TRAVEL_BAN_VERSION, VISA_ISSUED_VERSION } from "./policyConsent";
import { SEASONAL_MATCHES_OPEN } from "../../src/lib/alertChannels";

/** An OPT case's days and the first day to file the N-400, in reminders and on outside calendars; a pending step's
 * receipt date, for the inquiry reminder; on shared cases, the firm's name and the visa number's answer; and a DACA, TPS
 * or asylum case's days, in reminders and the Monday email. Then: people's reported times at a case's own consulate;
 * State's visa count for its country; the last day to file an I-730, from the grant day; an asylum case's appointments and
 * an I-130 interview on a connected calendar; the priority date in Telegram and the Chrome extension; when a step may be
 * decided on a case kept for someone else; in the Monday email, the week of the employers followed or on those cases; the filing day of an asylum case, for a
 * reminder before its annual fee falls due; the last day to file the I-140, in Telegram; the day an immigrant
 * visa was issued, for reminders of the fee and the travel after it; the country of citizenship or birth, for the notice
 * that a travel proclamation adds or removes it; the consulate, for the notice that people report interviews there again; the
 * day NVC received the case or its DS-260 went in, for the notice that NVC has reached it; and a seasonal wage request's or
 * job order's number, for the notice that an application may follow it; and the days a PERM's audit was answered and its
 * reconsideration or appeal asked for and answered, in the public figures (countedFacts.ts); and the days since an I-589 was
 * filed, beside the shared asylum waits on that case's own page; and a to-do's words and day, in reminders and the Monday
 * email (todos.ts); and the updates of a USCIS account saved to a case, in the public figures (caseFigures.ts). */
export const SAVED_FACT_USES = ["opt", "n400", "inquiry", "firmName", "sharedVisa", "roadDays", "consulateTimes", "visaCount", "relativeWindow", "appointments", "priorityOutside", "clientEstimates", "employerWeek", "asylumFee", "filingDayOutside", "visaIssued", "travelBan", "interviewsAgain", "nvcDay", "seasonalNext", "permReviews", "asylumWait", "todoReminders", "accountUpdates"] as const;
export type SavedFactUse = (typeof SAVED_FACT_USES)[number];
/** The uses that are the public figures' own: asked and allowed only on an account whose cases count at all. */
export const COUNTED_USES = ["permReviews", "asylumWait", "accountUpdates"] as const satisfies readonly SavedFactUse[];

export const savedFactUseValidator = v.union(
  v.literal("opt"),
  v.literal("n400"),
  v.literal("inquiry"),
  v.literal("firmName"),
  v.literal("sharedVisa"),
  v.literal("roadDays"),
  v.literal("consulateTimes"),
  v.literal("visaCount"),
  v.literal("relativeWindow"),
  v.literal("appointments"),
  v.literal("priorityOutside"),
  v.literal("clientEstimates"),
  v.literal("employerWeek"),
  v.literal("asylumFee"),
  v.literal("filingDayOutside"),
  v.literal("visaIssued"),
  v.literal("travelBan"),
  v.literal("interviewsAgain"),
  v.literal("nvcDay"),
  v.literal("seasonalNext"),
  v.literal("permReviews"),
  v.literal("asylumWait"),
  v.literal("todoReminders"),
  v.literal("accountUpdates"),
);

/** One answer: what it was, when, and the policy version that named the use. */
const answerValidator = v.object({ yes: v.boolean(), at: v.number(), version: v.string() });

export const savedFactAnswersValidator = v.object({
  opt: v.optional(answerValidator),
  n400: v.optional(answerValidator),
  inquiry: v.optional(answerValidator),
  firmName: v.optional(answerValidator),
  sharedVisa: v.optional(answerValidator),
  roadDays: v.optional(answerValidator),
  consulateTimes: v.optional(answerValidator),
  visaCount: v.optional(answerValidator),
  relativeWindow: v.optional(answerValidator),
  appointments: v.optional(answerValidator),
  priorityOutside: v.optional(answerValidator),
  clientEstimates: v.optional(answerValidator),
  employerWeek: v.optional(answerValidator),
  asylumFee: v.optional(answerValidator),
  filingDayOutside: v.optional(answerValidator),
  visaIssued: v.optional(answerValidator),
  travelBan: v.optional(answerValidator),
  interviewsAgain: v.optional(answerValidator),
  nvcDay: v.optional(answerValidator),
  seasonalNext: v.optional(answerValidator),
  permReviews: v.optional(answerValidator),
  asylumWait: v.optional(answerValidator),
  todoReminders: v.optional(answerValidator),
  accountUpdates: v.optional(answerValidator),
});

export interface SavedFactAccount {
  signupPolicyVersion?: string;
  savedFactUses?: Infer<typeof savedFactAnswersValidator>;
}

/** Each use's switch, off until the Privacy Policy names it on the live site: a Convex setting, or a constant of the code. */
const SWITCH: Readonly<Record<SavedFactUse, string | (() => boolean)>> = {
  opt: "OPT_REMINDERS_OPEN",
  n400: "N400_REMINDERS_OPEN",
  inquiry: "INQUIRY_REMINDER_EMAIL",
  firmName: "CLIENT_FIRM_NAME_OPEN",
  sharedVisa: "SHARED_VISA_STEP_OPEN",
  roadDays: "ROAD_DAYS_REMINDERS_OPEN",
  consulateTimes: "CASE_CONSULATE_STEPS_OPEN",
  visaCount: "PAUSE_COUNT_OPEN",
  relativeWindow: "ASYLEE_RELATIVE_OPEN",
  appointments: "STEP_DETAILS_OPEN",
  priorityOutside: "PRIORITY_DATE_OUTSIDE_OPEN",
  clientEstimates: "FIRM_ROAD_ESTIMATES_OPEN",
  employerWeek: "EMPLOYER_WEEK_OPEN",
  asylumFee: "ASYLUM_FEE_REMINDER_OPEN",
  filingDayOutside: "FILING_DAY_OUTSIDE_OPEN",
  visaIssued: "VISA_ISSUED_REMINDER_OPEN",
  travelBan: "TRAVEL_BAN_NOTICE_OPEN",
  interviewsAgain: "INTERVIEWS_AGAIN_NOTICE_OPEN",
  nvcDay: "NVC_DAY_NOTICE_OPEN",
  seasonalNext: () => SEASONAL_MATCHES_OPEN,
  permReviews: "PERM_REVIEW_FIGURES_OPEN",
  asylumWait: "ASYLUM_WAIT_BESIDE_OPEN",
  todoReminders: "TODO_REMINDERS_OPEN",
  accountUpdates: "ACCOUNT_UPDATES_COUNTED_OPEN",
};

/** The policy version whose text first names each use: an account that signed up under it, or a later one, agreed there. */
const NAMED_IN: Readonly<Record<SavedFactUse, string>> = {
  opt: SAVED_FACTS_VERSION,
  n400: SAVED_FACTS_VERSION,
  inquiry: SAVED_FACTS_VERSION,
  firmName: SAVED_FACTS_VERSION,
  sharedVisa: SAVED_FACTS_VERSION,
  roadDays: ROAD_DAYS_VERSION,
  consulateTimes: CASE_USES_VERSION,
  visaCount: CASE_USES_VERSION,
  priorityOutside: CASE_USES_VERSION,
  relativeWindow: ASYLUM_USES_VERSION,
  appointments: ASYLUM_USES_VERSION,
  clientEstimates: ASYLUM_USES_VERSION,
  employerWeek: ASYLUM_USES_VERSION,
  asylumFee: ASYLUM_FEE_VERSION,
  filingDayOutside: FILING_DAY_VERSION,
  visaIssued: VISA_ISSUED_VERSION,
  travelBan: TRAVEL_BAN_VERSION,
  interviewsAgain: INTERVIEWS_AGAIN_VERSION,
  nvcDay: NVC_SEASONAL_VERSION,
  seasonalNext: NVC_SEASONAL_VERSION,
  permReviews: PERM_REVIEWS_VERSION,
  asylumWait: ASYLUM_WAIT_VERSION,
  todoReminders: TODO_REMINDERS_VERSION,
  accountUpdates: ACCOUNT_UPDATES_VERSION,
};

export function namedIn(use: SavedFactUse): string {
  return NAMED_IN[use];
}

export function savedFactUseOpen(use: SavedFactUse): boolean {
  const held = SWITCH[use];
  return typeof held === "string" ? process.env[held] === "on" : held();
}

/**
 * The appointments `appointments` covers: the case they're on, the calendar switch they follow, and what ends each. Their
 * events are sent by lib/calendarEventExtractor.ts.
 */
export const USCIS_APPOINTMENTS = [
  { slot: "asylum_biometrics", basis: "asylum", field: "asylumBiometricsDate", preference: "calendarSyncBiometrics", decided: ["asylumDecisionDate"] },
  { slot: "asylum_interview", basis: "asylum", field: "asylumInterviewDate", preference: "calendarSyncInterviews", decided: ["asylumDecisionDate"] },
  { slot: "i130_interview", basis: "family", field: "i130InterviewDate", preference: "calendarSyncInterviews", decided: ["i130ApprovalDate", "i130DenialDate"] },
] as const;

/** Whether this account allows the use: its own answer, else whether it signed up under the policy naming it. */
export function allowsUse(user: SavedFactAccount | null | undefined, use: SavedFactUse): boolean {
  if (!user) return false;
  const answer = user.savedFactUses?.[use];
  return answer ? answer.yes : (user.signupPolicyVersion ?? "") >= namedIn(use);
}

/** A use whose switch is on and which this account allows: what a feature reads before it uses the fact. */
export function savedFactUseFor(user: SavedFactAccount | null | undefined, use: SavedFactUse): boolean {
  return savedFactUseOpen(use) && allowsUse(user, use);
}

/** Whether the question may still be put to this account: no answer yet, and not agreed to at sign-up. */
export function asksUse(user: SavedFactAccount, use: SavedFactUse): boolean {
  return user.savedFactUses?.[use] === undefined && !allowsUse(user, use);
}
