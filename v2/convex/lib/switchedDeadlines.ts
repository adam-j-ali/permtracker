/**
 * The deadlines a reminder, the Monday email, the day-7 email or an outside calendar may name: the central list without
 * the kinds whose switch is off, since the Privacy Policy doesn't say yet that their days leave the app. The app's own
 * pages list them either way.
 */
import { dolReviewStepsOpen } from "./dolReviewSteps";
import { i539Open } from "./i539";
import { n400RemindersFor, whileN400RemindersOpen } from "./naturalization";
import { optRemindersFor, whileOptRemindersOpen } from "./optRoad";
import { isDolReviewDeadlineType } from "./perm/deadlines/dolReviewDeadlines";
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
}

export interface SavedFactSwitches {
  n400: boolean;
  opt: boolean;
}

/** The two switches that also wait for the account itself: its OPT days, and its first day to file the N-400. */
export function savedFactSwitches(user: SavedFactAccount | null | undefined): SavedFactSwitches {
  return { n400: n400RemindersFor(user), opt: optRemindersFor(user) };
}

/** An account's calendar choices: those two kinds, and an asylum or I-130 appointment, only while they may leave the app for it. */
export function savedFactCalendars<T extends { calendarSyncN400?: boolean; calendarSyncOpt?: boolean; uscisAppointments?: boolean }>(prefs: T, user: SavedFactAccount | null | undefined): T {
  const { n400, opt } = savedFactSwitches(user);
  return { ...prefs, calendarSyncN400: prefs.calendarSyncN400 !== false && n400, calendarSyncOpt: prefs.calendarSyncOpt !== false && opt, uscisAppointments: savedFactUseFor(user, "appointments") };
}

/** Those deadlines, each switch read from this deployment unless it's given. */
export function whileSwitchesOpen<T extends { type: string }>(deadlines: readonly T[], { n400, opt, workVisaDetails = workVisaDetailsOpen(), h2Appeal = h2AppealOpen(), i539 = i539Open(), dolReview = dolReviewStepsOpen() }: DeadlineSwitches = {}): T[] {
  return whileOptRemindersOpen(whileN400RemindersOpen(deadlines, n400), opt).filter(
    (d) => (d.type === "h2_appeal_due" ? h2Appeal : workVisaDetails || !isWorkVisaDetailDeadline(d.type)) && (i539 || d.type !== "i539_rfe_due") && (dolReview || !isDolReviewDeadlineType(d.type)),
  );
}
