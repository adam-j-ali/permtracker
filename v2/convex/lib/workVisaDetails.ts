/**
 * The H-1B and H-2 facts the Privacy Policy's H-1B and H-2 line doesn't name yet: the last day at the job, which the
 * grace period counts from (perm/calculators/h1b.ts gracePeriodEnd), and DOL's notice of deficiency on an H-2 application
 * with the day it was answered (perm/calculators/h2.ts h2DeficiencyResponseDue).
 *
 * Closed until the policy names them. The switch is the Convex env var WORK_VISA_DETAILS_OPEN, set with
 * `npx convex env set WORK_VISA_DETAILS_OPEN on`; anything but "on" is off. While off, every save refuses them
 * (convex/cases.ts), the pages ask myRoad.workVisaDetailsOpen before offering them, and no reminder or outside calendar
 * names a day worked out from one. They're personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never read by the
 * assistant, a firm's client view, a second reminder recipient or a public figure.
 *
 * DOL's decision against an H-2 application and the day it was appealed (h2.ts h2AppealDue) are held the same way, by
 * their own switch, H2_APPEAL_OPEN, since they have their own policy line.
 *
 * @module
 */
import type { WorkVisaDeadlineType } from "./perm/deadlines/workVisaDeadlines";

export const WORK_VISA_DETAIL_FIELDS = ["h1bJobEndedDate", "h2JobEndedDate", "h2DeficiencyDate", "h2DeficiencyResponseDate"] as const;
export const H2_APPEAL_FIELDS = ["h2DenialDate", "h2ReviewRequestDate"] as const;
export type WorkVisaDetailField = (typeof WORK_VISA_DETAIL_FIELDS)[number] | (typeof H2_APPEAL_FIELDS)[number];

/** The days ahead worked out from them. */
const DETAIL_DEADLINES: ReadonlySet<string> = new Set<WorkVisaDeadlineType>(["work_visa_grace_ends", "h2_deficiency_response_due", "h2_appeal_due"]);

/** What a save that sends one is told while the switch is off. */
export const WORK_VISA_DETAILS_CLOSED = "The last day at the job and DOL's notice of deficiency can't be kept yet.";

/** The same for DOL's decision and its appeal (H2_APPEAL_OPEN). */
export const H2_APPEAL_CLOSED = "DOL's decision against an H-2 application and its appeal can't be kept yet.";

/** Whether this deployment keeps DOL's decision and its appeal: only "on" opens it. */
export function h2AppealOpen(): boolean {
  return process.env.H2_APPEAL_OPEN === "on";
}

/** Whether this deployment keeps the rest: only "on" opens it. Read from its env var, server side. */
export function workVisaDetailsOpen(): boolean {
  return process.env.WORK_VISA_DETAILS_OPEN === "on";
}

type Sent = Partial<Record<WorkVisaDetailField, unknown>>;

/** Why a save can't keep what it sends, or null: a clear, an absent field or the day the case already holds is taken. */
export function workVisaDetailsRefused(
  sent: Sent,
  open: boolean,
  kept: Partial<Record<WorkVisaDetailField, string | undefined>> = {},
  appealOpen: boolean = h2AppealOpen(),
): string | null {
  const newIn = (fields: readonly WorkVisaDetailField[]) => fields.some((f) => typeof sent[f] === "string" && sent[f] !== "" && sent[f] !== kept[f]);
  if (!open && newIn(WORK_VISA_DETAIL_FIELDS)) return WORK_VISA_DETAILS_CLOSED;
  return !appealOpen && newIn(H2_APPEAL_FIELDS) ? H2_APPEAL_CLOSED : null;
}

/** Whether a deadline is worked out from one of them. */
export function isWorkVisaDetailDeadline(type: string): boolean {
  return DETAIL_DEADLINES.has(type);
}
