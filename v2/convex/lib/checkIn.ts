/**
 * The check-in note's rules: about every 60 days, one short note to each active account (waiting and case managers),
 * written around its own cases by the day-7 note's builder (convex/lib/daySeven.ts), asking what's working and what the
 * person would change. convex/checkInEmail.ts sends it; a reply goes to the support inbox, where a person reads it.
 *
 * - **Due** 60 days after the latest of the last check-in, the day-7 note, the what's-new email, and the account's
 *   seventh day. So the first
 *   one comes about two months after the day-7 note, and an account that note never reached (made before it existed,
 *   or with email off that week) waits as long.
 * - **Active**: signed in within the last 60 days (`lastActiveAt`, the signed-in app's heartbeat, or `lastLoginAt`), or
 *   a case alert in that time: a `status_change` notification, which the app writes when DOL or USCIS moves one of the
 *   account's own cases. Those two say someone is using the account; a quiet account gets the re-engagement note
 *   (convex/reengagement.ts) instead, never this one.
 * - **Tuesday to Thursday** only: never on the Monday summary's day, and never at the end of a week.
 * - Never in a week the Monday summary carried news for the person (`userProfiles.mondayNewsWeekOf`): it waits for the
 *   next week instead.
 *
 * Pure, so the sender and its tests share it.
 */
import { DAY_SEVEN_AFTER_DAYS } from "./daySeven";
import { dayFromNumber, dayNumber, MS_PER_DAY } from "./time";

/** Days between notes, and after the day-7 note before the first one. */
export const CHECK_IN_EVERY_DAYS = 60;

/** How recently an account was used, by a sign-in or a case alert, to count as active. */
export const ACTIVE_WITHIN_DAYS = 60;

/** Notes a day at most, whatever the pool's limit grows to on a paid email plan. */
export const CHECK_IN_PER_DAY = 40;

/** The profile fields the rules read. */
export interface CheckInProfile {
  lastCheckInAt?: number;
  daySevenEmailSentAt?: number;
  whatsNewSentAt?: number;
  lastActiveAt?: number;
  lastLoginAt?: number;
  mondayNewsWeekOf?: string;
}

/** The instant an account is next owed a check-in. */
export function checkInDueAt(p: CheckInProfile, madeAt: number): number {
  const seventhDay = madeAt + DAY_SEVEN_AFTER_DAYS * MS_PER_DAY;
  return Math.max(p.lastCheckInAt ?? 0, p.daySevenEmailSentAt ?? 0, p.whatsNewSentAt ?? 0, seventhDay) + CHECK_IN_EVERY_DAYS * MS_PER_DAY;
}

/** Whether the account signed in within the active window ending at `now`. */
export function signedInRecently(p: CheckInProfile, now: number): boolean {
  const since = now - ACTIVE_WITHIN_DAYS * MS_PER_DAY;
  return Math.max(p.lastActiveAt ?? 0, p.lastLoginAt ?? 0) >= since;
}

/** 0 is Sunday, as `Date.getUTCDay` counts. */
function weekdayOf(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

/** Whether `today` (Eastern) is a day the notes go: Tuesday, Wednesday or Thursday. */
export function isCheckInDay(today: string): boolean {
  const w = weekdayOf(today);
  return w >= 2 && w <= 4;
}

/** The Monday of the week `day` falls in, "YYYY-MM-DD". */
export function mondayOf(day: string): string {
  return dayFromNumber(dayNumber(day) - ((weekdayOf(day) + 6) % 7));
}

/** Whether this week's Monday summary carried news for the person, so the note waits a week. */
export function mondayCarriedNews(p: CheckInProfile, today: string): boolean {
  return p.mondayNewsWeekOf === mondayOf(today);
}
