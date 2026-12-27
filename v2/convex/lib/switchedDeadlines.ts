/**
 * The deadlines a reminder, the Monday email, the day-7 email or an outside calendar may name: the central list without
 * the kinds whose switch is off, since the Privacy Policy doesn't say yet that their days leave the app. The app's own
 * pages list them either way.
 */
import { audienceOf, type SideProfile } from "./audience";
import { dolReviewStepsOpen } from "./dolReviewSteps";
import { i539Open } from "./i539";
import { n400RemindersFor, whileN400RemindersOpen } from "./naturalization";
import { optRemindersFor, whileOptRemindersOpen } from "./optRoad";
import { isDolReviewDeadlineType } from "./perm/deadlines/dolReviewDeadlines";
import type { DeadlineType } from "./perm/deadlines/types";
import { savedFactUseFor, type SavedFactAccount } from "./savedFactUses";
import { h2AppealOpen, isWorkVisaDetailDeadline, workVisaDetailsOpen } from "./workVisaDetails";

export interface DeadlineSwitches {
  /** A naturalization case's first day to file (naturalization.ts n400RemindersOpen). */
  n400?: boolean;
  /** An OPT case's days (optRoad.ts optRemindersOpen). */
  opt?: boolean;
  /** An H-1B or H-2 case's days worked out from a switched fact (workVisaDetails.ts). */
  workVisaDetails?: boolean;
  /** The day to appeal DOL's decision on an H-2 application, its own switch in the same file. */
  h2Appeal?: boolean;
  /** An answer due on the person's own I-539 (i539.ts). */
  i539?: boolean;
  /** A PERM's next wage review and supervised recruitment (dolReviewSteps.ts). */
  dolReview?: boolean;
  /** The days worked out from a case's recruitment (permRemindersFor). */
  recruitment?: boolean;
}

/** Every deadline that exists only once a case has a recruitment day. */
const RECRUITMENT_DEADLINES: ReadonlySet<string> = new Set<DeadlineType>([
  "job_order_start_deadline",
  "notice_of_filing_start_deadline",
  "first_sunday_ad_deadline",
  "second_sunday_ad_deadline",
  "recruitment_window_closes",
  "filing_window_opens",
  "filing_window_closes",
]);

/** Whether a person's own case is emailed about its recruitment yet: the Convex env var OWN_RECRUITMENT_REMINDERS_OPEN, "on" or off. */
export const ownRecruitmentRemindersOpen = (): boolean => process.env.OWN_RECRUITMENT_REMINDERS_OPEN === "on";

/**
 * How an account's reminders treat its PERM's days. A person who said the case is their own, whose employer runs it, is
 * emailed about recruitment only once ownRecruitmentRemindersOpen, and from then in their own words
 * (perm/deadlines/ownCaseWords.ts). Everyone else always, in the words of the one who does the steps: an account that
 * gave no role, or "Other", may be the one who has to act on the day.
 */
function permRemindersFor(profile: Pick<SideProfile, "jobTitle"> | null | undefined): { recruitment: boolean; ownWords: boolean } {
  const ownCase = audienceOf(profile?.jobTitle) === "own-case";
  const open = ownRecruitmentRemindersOpen();
  return { recruitment: !ownCase || open, ownWords: ownCase && open };
}

interface SavedFactSwitches {
  n400: boolean;
  opt: boolean;
}

/** What an account's emails may name: those two, and its recruitment. `ownWords` says a PERM's days as the person waiting on it reads them. */
export interface EmailedDeadlineSwitches extends SavedFactSwitches {
  recruitment: boolean;
  ownWords: boolean;
}

export function emailedDeadlineSwitches(user: SavedFactAccount | null | undefined, profile: Pick<SideProfile, "jobTitle"> | null | undefined): EmailedDeadlineSwitches {
  return { ...savedFactSwitches(user), ...permRemindersFor(profile) };
}

/** The two switches that also wait for the account itself: its OPT days, and its first day to file the N-400. */
function savedFactSwitches(user: SavedFactAccount | null | undefined): SavedFactSwitches {
  return { n400: n400RemindersFor(user), opt: optRemindersFor(user) };
}

/** An account's calendar choices: those two kinds, and an asylum or I-130 appointment, only while they may leave the app for it. */
export function savedFactCalendars<T extends { calendarSyncN400?: boolean; calendarSyncOpt?: boolean; uscisAppointments?: boolean }>(prefs: T, user: SavedFactAccount | null | undefined): T {
  const { n400, opt } = savedFactSwitches(user);
  return { ...prefs, calendarSyncN400: prefs.calendarSyncN400 !== false && n400, calendarSyncOpt: prefs.calendarSyncOpt !== false && opt, uscisAppointments: savedFactUseFor(user, "appointments") };
}

/** Those deadlines, each switch read from this deployment unless it's given. */
export function whileSwitchesOpen<T extends { type: string }>(deadlines: readonly T[], { n400, opt, workVisaDetails = workVisaDetailsOpen(), h2Appeal = h2AppealOpen(), i539 = i539Open(), dolReview = dolReviewStepsOpen(), recruitment = true }: DeadlineSwitches = {}): T[] {
  return whileOptRemindersOpen(whileN400RemindersOpen(deadlines, n400), opt).filter(
    (d) => (d.type === "h2_appeal_due" ? h2Appeal : workVisaDetails || !isWorkVisaDetailDeadline(d.type)) && (i539 || d.type !== "i539_rfe_due") && (dolReview || !isDolReviewDeadlineType(d.type)) && (recruitment || !RECRUITMENT_DEADLINES.has(d.type)),
  );
}
