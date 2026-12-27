/**
 * Weekly Digest Helpers
 *
 * Types and transformation functions for building weekly digest email content.
 * Used by the weekly digest cron job to aggregate user data into structured
 * email content.
 *
 * @module
 */

import { UNDER_AUDIT } from "./perm/deadlines/auditAnswer";
import { requestDueLabel } from "./perm/rfeForms";
import type { Id } from "../_generated/dataModel";
import { givenNameOf } from "./caseLabel";
import { formatCaseStatus } from "./notificationHelpers";
import { DEADLINE_LABELS, JOURNAL_AD_DEADLINE_LABEL, type DeadlineType } from "./perm/deadlines/types";
import { ownCaseDeadlineLabel } from "./perm/deadlines/ownCaseWords";
import { digestItemWords } from "./deadlineDigestWords";
import { HEARING_REMINDER_LABEL, HEARING_REMINDER_TYPE } from "./courtHearings";
import { ASYLUM_INTERVIEW_LABEL, ASYLUM_INTERVIEW_REMINDER_TYPE } from "./asylumInterview";
import { ROAD_DAY_LABELS, isRoadDayType } from "./roadDayWords";
import { CASE_NOTICE_WORDS, isCaseNoticeType } from "./caseNoticeWords";
import { NVC_DAY_LABELS, isNvcDayType } from "./nvcDayNotice";
import { VISA_LOOK_REMINDER_LABEL, VISA_LOOK_REMINDER_TYPE } from "./visaLooks";

// ============================================================================
// TYPES
// ============================================================================

/**
 * A deadline item in the digest, with urgency categorization.
 */
export interface DigestDeadline {
  caseId: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  deadlineType: string;
  deadlineDate: string; // ISO date string
  daysUntil: number;
  urgency: "overdue" | "urgent" | "upcoming" | "later";
}

/**
 * A case that was recently updated.
 */
export interface DigestCaseUpdate {
  caseId: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  caseStatus: string;
  updatedAt: number; // timestamp
  changeDescription: string;
}

/**
 * Stats summary for the digest header.
 */
export interface DigestStats {
  totalActiveCases: number;
  overdueCount: number;
  urgentCount: number; // Next 7 days
  unreadNotificationCount: number;
}

/**
 * The Monday email names a day still to come (a DACA renewal window opening, a first day to file the N-400) only this
 * many days ahead: about a month's notice, the app's choice.
 */
export const WEEK_NOTE_LEAD_DAYS = 28;

/** A road's steps in order, each done, under way or ahead, and the name of the first one ahead. */
export interface DigestRoadTrack {
  states: ("done" | "now" | "ahead")[];
  next?: string;
}

/**
 * One road on the weekly email of someone waiting on their own green card (convex/lib/digestRoads.ts): what it's
 * called, the step it's on, what moved on it this week, and its page.
 */
export interface DigestRoad {
  /** "Your green card", named by kind when the person keeps more than one, or by whose it is for a family member's. */
  title: string;
  /** The road's step now, as the case header says it (nowStepLabel): "Now: I-140", or null when it has none. */
  step: string | null;
  /** How far along it is, drawn as one bar; left out for a road that isn't on a step now, or that stopped on one. */
  track?: DigestRoadTrack;
  /** Who shares it, for a case a firm keeps for the reader and shared with them ("Shared by Dana Lee."). */
  from?: string;
  /** This week's moves on the road, each one plain sentence, oldest first. */
  moves: string[];
  /** The road's own page, "/cases/<id>". */
  href: string;
  /** What DOL did this week with the cases of the road's employer, one sentence each (digestRoads.ts
   *  employerWeekLines); left out when the employer had no move. */
  employer?: string[];
  /** First, for a road waiting on DOL, when it was filed beside the month DOL is deciding (convex/lib/dolPlace.ts), or
   *  when the road's pending USCIS step is likely decided, in the sentence the case page shows under it
   *  (convex/lib/digestRoads.ts roadDecisionLine). Then a TPS road's country this week (its re-registration window or
   *  its end, convex/lib/tps.ts tpsWeekLines), a DACA road's renewal window (convex/lib/daca.ts dacaWeekLines), an
   *  N-400 road's first day to file (convex/lib/naturalization.ts n400WeekLines), an O-1 road's period end
   *  (convex/lib/o1Road.ts o1WeekLines), an OPT road's unemployment days and end (convex/lib/optRoad.ts optWeekLines)
   *  or an I-751 road's 90 days to file (convex/lib/i751Road.ts i751WeekLines), the ask-now note and the week's notices, when there's one to say; left out otherwise. */
  notes?: string[];
}

/**
 * Complete digest content ready for email template.
 */
export interface DigestContent {
  userName: string;
  userEmail: string;
  weekStartDate: string; // ISO date string (Monday of this week)
  weekEndDate: string; // ISO date string (Sunday of this week)
  stats: DigestStats;
  overdueDeadlines: DigestDeadline[];
  next7DaysDeadlines: DigestDeadline[];
  next14DaysDeadlines: DigestDeadline[]; // Days 8-14
  recentCaseUpdates: DigestCaseUpdate[];
  /**
   * Every update this week, before the list above was cut to 10. Counting
   * "+N more" from the CUT list would make 30 updates read as "+5 more".
   * Optional: digests built before it render as before.
   */
  recentCaseUpdateTotal?: number;
  isEmpty: boolean;
  /**
   * No longer written: a quiet week's email says nothing about being quiet. Optional so a summary scheduled before
   * that still validates.
   */
  emptyMessage?: string;
  /**
   * Set only for someone waiting on their own green card who keeps at least one road: the email leads with these and
   * drops the case manager's tiles. Absent, the email is the case manager's, exactly as before.
   */
  roads?: DigestRoad[];
  /**
   * The cases a firm shared with someone managing cases of their own, under their summary. Someone waiting has them
   * among their `roads`.
   */
  shared?: DigestRoad[];
  /** What DOL did this week with the employers the person follows or manages cases for (employerWeek.ts); left out when none moved. */
  employers?: string[];
  /** A manager's cases waiting on the National Visa Center (nvcDayNotice.ts nvcWeekLine); left out when none are. */
  nvc?: string;
}

/**
 * Raw deadline data from the database query.
 */
export interface RawDeadlineData {
  caseId: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  deadlineType: string;
  /** The form a request for evidence is on, when it isn't the petition's (perm/rfeForms.ts). */
  requestForm?: string;
  /** It's a notice of intent to deny or revoke instead (perm/rfeForms.ts). */
  requestNotice?: string;
  /** The second ad due is a professional journal's (perm/recruitment/journalAd.ts). */
  journalAd?: boolean;
  /** It goes to the person waiting on the case, in their own words (perm/deadlines/ownCaseWords.ts). */
  ownWords?: boolean;
  deadlineDate: string;
  daysUntil: number;
}

/**
 * Raw case update data from the database query.
 */
export interface RawCaseUpdateData {
  caseId: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  caseStatus: string;
  progressStatus?: string;
  /** An audit letter still waits for its answer (shownProgress). */
  underAudit?: boolean;
  /** The petition's own form (petitionFormOf), which names the petition stage. */
  petitionForm?: string;
  updatedAt: number;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the Monday of the current week.
 */
export function getWeekStartDate(today: Date = new Date()): string {
  const day = today.getUTCDay();
  const diff = today.getUTCDate() - day + (day === 0 ? -6 : 1); // Adjust for Sunday
  const monday = new Date(today);
  monday.setUTCDate(diff);
  monday.setUTCHours(0, 0, 0, 0);
  return monday.toISOString().split("T")[0]!;
}

/**
 * Get the Sunday of the current week.
 */
export function getWeekEndDate(today: Date = new Date()): string {
  const day = today.getUTCDay();
  const diff = today.getUTCDate() - day + (day === 0 ? 0 : 7); // Sunday
  const sunday = new Date(today);
  sunday.setUTCDate(diff);
  sunday.setUTCHours(23, 59, 59, 999);
  return sunday.toISOString().split("T")[0]!;
}

/**
 * Determine the urgency level of a deadline based on days until.
 */
export function getDeadlineUrgency(
  daysUntil: number
): "overdue" | "urgent" | "upcoming" | "later" {
  if (daysUntil < 0) return "overdue";
  if (daysUntil <= 7) return "urgent";
  if (daysUntil <= 14) return "upcoming";
  return "later";
}

/**
 * Format deadline type for human-readable display (a central type key). A request for evidence on another form than the
 * petition's carries that form ("I-485 RFE response due"), and a notice of intent its own name, as the dashboard's label does.
 */
export function formatDeadlineType(deadlineType: string, requestForm?: string, journalAd?: boolean, requestNotice?: string): string {
  if (requestNotice) return requestDueLabel(requestNotice, requestForm);
  if (journalAd) return JOURNAL_AD_DEADLINE_LABEL;
  // A court hearing isn't a PERM deadline: it has its own name (lib/courtHearings.ts).
  if (deadlineType === HEARING_REMINDER_TYPE) return HEARING_REMINDER_LABEL;
  if (deadlineType === ASYLUM_INTERVIEW_REMINDER_TYPE) return ASYLUM_INTERVIEW_LABEL;
  if (deadlineType === VISA_LOOK_REMINDER_TYPE) return VISA_LOOK_REMINDER_LABEL;
  if (isNvcDayType(deadlineType)) return NVC_DAY_LABELS[deadlineType];
  if (isCaseNoticeType(deadlineType)) return CASE_NOTICE_WORDS[deadlineType].label;
  if (isRoadDayType(deadlineType)) return ROAD_DAY_LABELS[deadlineType];
  // The central labels, so a digest row reads exactly like the dashboard.
  const label = DEADLINE_LABELS[deadlineType as DeadlineType] ?? deadlineType;
  return requestForm ? `${requestForm} ${label}` : label;
}

/** A deadline's name on an email's row: the usual one, or the waiting person's own (perm/deadlines/ownCaseWords.ts). */
export function deadlineRowName(d: Pick<RawDeadlineData, "deadlineType" | "requestForm" | "journalAd" | "requestNotice" | "ownWords">): string {
  const usual = formatDeadlineType(d.deadlineType, d.requestForm, d.journalAd, d.requestNotice);
  return d.ownWords ? ownCaseDeadlineLabel(d.deadlineType, usual) : usual;
}

/**
 * Format a case status change for display.
 */
export function formatCaseStatusChange(
  caseStatus: string,
  progressStatus?: string,
  petitionForm?: string,
  underAudit?: boolean,
): string {
  // The real status keys (convex/lib/perm/statusTypes.ts) and the words the
  // app's badges use. The old map keyed "eta_9089" and six progress states
  // that do not exist, so a digest printed "eta9089" and never the progress.
  const progressDisplay: Record<string, string> = {
    working: "Working on it",
    waiting_intake: "Waiting for intake",
    waiting_period: "Waiting period",
    filed: "Filed",
    approved: "Approved",
    under_review: "Under review",
    rfi_rfe: "RFI/RFE",
  };

  const statusText = caseStatus === "closed" || caseStatus === "complete" ? formatCaseStatus(caseStatus) : `${formatCaseStatus(caseStatus, petitionForm)} stage`;
  if (underAudit) return `${statusText}: ${UNDER_AUDIT}`;
  if (progressStatus && progressDisplay[progressStatus]) {
    return `${statusText}: ${progressDisplay[progressStatus]}`;
  }
  return statusText;
}

/**
 * Format a date for display in the email (e.g., "January 15, 2025").
 */
export function formatDateForDisplay(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00Z");
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Format relative days for display (e.g., "2 days ago", "in 3 days").
 */
export function formatRelativeDays(daysUntil: number): string {
  if (daysUntil === 0) return "Today";
  if (daysUntil === 1) return "Tomorrow";
  if (daysUntil === -1) return "Yesterday";
  if (daysUntil < 0) return `${Math.abs(daysUntil)} days overdue`;
  return `in ${daysUntil} days`;
}

/**
 * The weekly summary's first line: the week's most urgent thing in one sentence, above the tiles (overdue first, then
 * the next seven days, then the seven after). Null when nothing falls in the two weeks: nothing to say, say nothing,
 * since the tiles already show the zeros.
 */
export function digestStatusLine(n: { overdue: number; thisWeek: number; nextWeek: number }): string | null {
  const deadlines = (k: number) => `${k} deadline${k === 1 ? "" : "s"}`;
  const fall = (k: number) => (k === 1 ? "falls" : "fall");
  if (n.overdue > 0) {
    const lead = `${deadlines(n.overdue)} ${n.overdue === 1 ? "is" : "are"} overdue`;
    return n.thisWeek > 0 ? `${lead}, and ${n.thisWeek} ${fall(n.thisWeek)} this week.` : `${lead}.`;
  }
  if (n.thisWeek > 0) return `${deadlines(n.thisWeek)} ${fall(n.thisWeek)} this week.`;
  if (n.nextWeek > 0) return `${deadlines(n.nextWeek)} ${fall(n.nextWeek)} next week.`;
  return null;
}

// ============================================================================
// DIGEST BUILDER
// ============================================================================

/**
 * Transform raw deadline data into DigestDeadline with urgency.
 */
export function transformDeadline(raw: RawDeadlineData): DigestDeadline {
  return {
    caseId: raw.caseId,
    employerName: raw.employerName,
    beneficiaryIdentifier: raw.beneficiaryIdentifier,
    ...givenNameOf(raw),
    deadlineType: deadlineRowName(raw),
    deadlineDate: raw.deadlineDate,
    daysUntil: raw.daysUntil,
    urgency: getDeadlineUrgency(raw.daysUntil),
  };
}

/**
 * Transform raw case update data into DigestCaseUpdate.
 */
export function transformCaseUpdate(raw: RawCaseUpdateData): DigestCaseUpdate {
  return {
    caseId: raw.caseId,
    employerName: raw.employerName,
    beneficiaryIdentifier: raw.beneficiaryIdentifier,
    ...givenNameOf(raw),
    caseStatus: raw.caseStatus,
    updatedAt: raw.updatedAt,
    changeDescription: formatCaseStatusChange(raw.caseStatus, raw.progressStatus, raw.petitionForm, raw.underAudit),
  };
}

/**
 * Categorize deadlines by urgency for the digest sections.
 */
export function categorizeDeadlines(deadlines: DigestDeadline[]): {
  overdue: DigestDeadline[];
  next7Days: DigestDeadline[];
  next14Days: DigestDeadline[];
} {
  const overdue: DigestDeadline[] = [];
  const next7Days: DigestDeadline[] = [];
  const next14Days: DigestDeadline[] = [];

  for (const deadline of deadlines) {
    if (deadline.daysUntil < 0) {
      overdue.push(deadline);
    } else if (deadline.daysUntil <= 7) {
      next7Days.push(deadline);
    } else if (deadline.daysUntil <= 14) {
      next14Days.push(deadline);
    }
  }

  // Sort each category by date
  overdue.sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));
  next7Days.sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));
  next14Days.sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));

  return { overdue, next7Days, next14Days };
}

/**
 * Build the complete digest content from raw data.
 */
/**
 * Whether the week brought a change worth a summary: a case updated in the
 * last 7 days, or a deadline that passed in them. A deadline merely coming up
 * isn't one; the daily reminders already announce those.
 */
export function weekHadChange(rawCaseUpdates: RawCaseUpdateData[], rawDeadlines: RawDeadlineData[]): boolean {
  return rawCaseUpdates.length > 0 || rawDeadlines.some((d) => d.daysUntil < 0 && d.daysUntil >= -7);
}

/**
 * Whether this week's summary goes (convex/lib/emailAllowance.ts). While email
 * is scarce, only in a week something changed. With enough of it, every week
 * to anyone with an active case, quiet weeks included.
 */
export function summaryWorthSending(args: { savingEmail: boolean; changed: boolean; totalActiveCases: number }): boolean {
  return args.savingEmail ? args.changed : args.totalActiveCases > 0;
}

export function buildDigestContent(params: {
  userName: string;
  userEmail: string;
  totalActiveCases: number;
  unreadNotificationCount: number;
  rawDeadlines: RawDeadlineData[];
  rawCaseUpdates: RawCaseUpdateData[];
  today?: Date;
}): DigestContent {
  const {
    userName,
    userEmail,
    totalActiveCases,
    unreadNotificationCount,
    rawDeadlines,
    rawCaseUpdates,
    today = new Date(),
  } = params;

  // Transform deadlines
  const deadlines = rawDeadlines.map(transformDeadline);
  const { overdue, next7Days, next14Days } = categorizeDeadlines(deadlines);

  // Transform case updates and sort by most recent
  const caseUpdates = rawCaseUpdates
    .map(transformCaseUpdate)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  // Build stats
  const stats: DigestStats = {
    totalActiveCases,
    overdueCount: overdue.length,
    urgentCount: next7Days.length,
    unreadNotificationCount,
  };

  // Determine if digest is empty
  const isEmpty =
    overdue.length === 0 &&
    next7Days.length === 0 &&
    next14Days.length === 0 &&
    caseUpdates.length === 0;

  return {
    userName,
    userEmail,
    weekStartDate: getWeekStartDate(today),
    weekEndDate: getWeekEndDate(today),
    stats,
    overdueDeadlines: overdue,
    next7DaysDeadlines: next7Days,
    next14DaysDeadlines: next14Days,
    recentCaseUpdates: caseUpdates.slice(0, 10), // Limit to 10 most recent
    recentCaseUpdateTotal: caseUpdates.length,
    isEmpty,
  };
}

/** Every move on every road this week: what the waiting side's subject counts. */
export function roadMoveCount(roads: readonly DigestRoad[]): number {
  return roads.reduce((n, r) => n + r.moves.length, 0);
}

/**
 * The weekly email's subject. Someone waiting on their own green card gets their journey, with the week's moves
 * counted; a case manager gets the deadline summary's words. A quiet week's subject names the summary and nothing
 * else, never "all clear". A Monday whose email also carries the day's reminders (convex/deadlineDigest.ts) says them
 * first, in the words their own email would have used.
 */
export function digestSubject(content: DigestContent, reminders: Parameters<typeof digestItemWords>[0] = []): string {
  if (reminders.length > 0) {
    return `${digestItemWords(reminders).subject}, and your ${content.roads ? "journey this week" : "weekly case summary"}`;
  }
  if (content.roads) {
    const n = roadMoveCount(content.roads);
    return n > 0 ? `Your journey: ${n} update${n === 1 ? "" : "s"} this week` : "Your journey this week";
  }
  const { stats } = content;
  if (stats.overdueCount > 0) return `Weekly case summary: ${stats.overdueCount} overdue, ${stats.urgentCount} due this week`;
  if (stats.urgentCount > 0) return `Weekly case summary: ${stats.urgentCount} deadline${stats.urgentCount !== 1 ? "s" : ""} this week`;
  return "Your weekly case summary";
}

/**
 * Get urgency color for email styling.
 */
export function getUrgencyColor(urgency: DigestDeadline["urgency"]): string {
  switch (urgency) {
    case "overdue":
      return "#991B1B"; // Deep red
    case "urgent":
      return "#DC2626"; // Red
    case "upcoming":
      return "#C2410C"; // Orange
    case "later":
      return "#2563EB"; // Blue
  }
}

