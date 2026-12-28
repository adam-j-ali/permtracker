/**
 * Daily deadline-digest helpers.
 *
 * Consolidation: the daily reminder cron used to send ONE email per (case,
 * deadline) that hit a reminder interval — so a user with N due deadlines got N
 * separate emails (an attorney with many cases could blow Resend's daily cap in
 * one run). These helpers group a user's triggered reminders into a single
 * per-user digest and map each to a display row.
 *
 * The trigger/dedup logic (which deadlines fire today) is UNCHANGED and lives in
 * `scheduledJobs.getCasesNeedingReminders`; this module only reshapes the email
 * output from per-deadline to per-user. The per-(case, deadline) in-app
 * notifications are still created individually — only the emails are batched.
 *
 * @module
 */

import type { Id } from "../_generated/dataModel";
import {
  getDeadlineUrgency,
  deadlineRowName,
  type DigestDeadline,
} from "./digestHelpers";
import { deadlineReminderNote } from "./notificationHelpers";
import { i140LastDayNote } from "./perm/deadlines/i140LastDay";
import { givenNameOf } from "./caseLabel";
import { ownCaseReminder } from "./perm/deadlines/ownCaseWords";

/** One deadline row in a user's daily digest. */
export interface DeadlineDigestItem {
  caseId: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** Human-readable deadline type (e.g. "PWD Expiration"). */
  deadlineType: string;
  /** ISO date string (YYYY-MM-DD). */
  deadlineDate: string;
  daysUntil: number;
  urgency: DigestDeadline["urgency"];
  /** The one plain line some kinds carry (an I-94's end, a visa stamp's): deadlineReminderNote. */
  note?: string;
  /** To the person waiting on the case, what the subject says and who does the step (perm/deadlines/ownCaseWords.ts). */
  title?: string;
  close?: string;
  /** The person's own to-do, not a legal deadline (lib/todos.ts). */
  todo?: boolean;
}

/** A single user's consolidated daily digest. */
export interface UserDeadlineDigest {
  userId: Id<"users">;
  to: string;
  userName: string;
  items: DeadlineDigestItem[];
}

/**
 * Minimal reminder shape needed to build a digest — a subset of the cron's
 * `DeadlineReminder`. Kept narrow so the grouping logic is trivially testable.
 */
export interface DigestReminderInput {
  userId: Id<"users">;
  to: string;
  /** Recipient's display name, for the digest greeting. */
  userName: string;
  caseId: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  /** Raw deadline type (formatted on the way into the item). */
  deadlineType: string;
  /** The form a request for evidence is on, when it isn't the petition's (perm/rfeForms.ts). */
  requestForm?: string;
  /** It's a notice of intent to deny or revoke instead (perm/rfeForms.ts). */
  requestNotice?: string;
  /** The second ad due is a professional journal's (perm/recruitment/journalAd.ts). */
  journalAd?: boolean;
  /** A passport's or an I-94's earlier reminder, which says what to do now (perm/deadlines/personalDocDeadlines.ts). */
  early?: boolean;
  /** It goes to the person waiting on the case, in their own words (perm/deadlines/ownCaseWords.ts). */
  ownWords?: boolean;
  /** A to-do's own words. */
  todo?: string;
  deadlineDate: string;
  daysUntil: number;
}

/** Map a triggered reminder to a display row (formats type, derives urgency). */
export function reminderToDigestItem(r: DigestReminderInput): DeadlineDigestItem {
  const own = r.ownWords ? ownCaseReminder(r.deadlineType, r.daysUntil, r.journalAd) : null;
  const lastDay = r.deadlineType === "i140_filing_deadline" ? i140LastDayNote(r.deadlineDate, r.daysUntil) : null;
  const note = [own?.note ?? deadlineReminderNote(r.deadlineType, r.early), lastDay].filter(Boolean).join(" ");
  return {
    caseId: r.caseId,
    employerName: r.employerName,
    beneficiaryIdentifier: r.beneficiaryIdentifier,
    ...givenNameOf(r),
    deadlineType: deadlineRowName(r),
    deadlineDate: r.deadlineDate,
    daysUntil: r.daysUntil,
    urgency: getDeadlineUrgency(r.daysUntil),
    ...(note ? { note } : {}),
    ...(own ? { title: own.title, close: own.close } : {}),
    ...(r.todo !== undefined ? { todo: true } : {}),
  };
}

/**
 * Group triggered reminders into one digest per user.
 *
 * Preserves first-seen user order. Within each user, items are sorted
 * overdue-first (most negative `daysUntil`) then by soonest date, so the most
 * urgent deadline leads the email.
 */
export function groupRemindersByUser(
  reminders: DigestReminderInput[]
): UserDeadlineDigest[] {
  const byUser = new Map<string, UserDeadlineDigest>();

  for (const r of reminders) {
    const key = r.userId as unknown as string;
    let bucket = byUser.get(key);
    if (!bucket) {
      bucket = { userId: r.userId, to: r.to, userName: r.userName, items: [] };
      byUser.set(key, bucket);
    }
    bucket.items.push(reminderToDigestItem(r));
  }

  for (const bucket of byUser.values()) {
    bucket.items.sort(
      (a, b) =>
        a.daysUntil - b.daysUntil || a.deadlineDate.localeCompare(b.deadlineDate)
    );
  }

  return Array.from(byUser.values());
}
