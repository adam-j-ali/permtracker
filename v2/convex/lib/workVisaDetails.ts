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
 * @module
 */
import type { WorkVisaDeadlineType } from "./perm/deadlines/workVisaDeadlines";

export const WORK_VISA_DETAIL_FIELDS = ["h1bJobEndedDate", "h2JobEndedDate", "h2DeficiencyDate", "h2DeficiencyResponseDate"] as const;
export type WorkVisaDetailField = (typeof WORK_VISA_DETAIL_FIELDS)[number];

/** The days ahead worked out from them. */
const DETAIL_DEADLINES: ReadonlySet<string> = new Set<WorkVisaDeadlineType>(["work_visa_grace_ends", "h2_deficiency_response_due"]);

/** What a save that sends one is told while the switch is off. */
export const WORK_VISA_DETAILS_CLOSED = "The last day at the job and DOL's notice of deficiency can't be kept yet.";

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function workVisaDetailsOpen(): boolean {
  return process.env.WORK_VISA_DETAILS_OPEN === "on";
}

type Sent = Partial<Record<WorkVisaDetailField, unknown>>;

/** Why a save can't keep what it sends, or null: a clear, an absent field or the day the case already holds is taken. */
export function workVisaDetailsRefused(sent: Sent, open: boolean, kept: Partial<Record<WorkVisaDetailField, string | undefined>> = {}): string | null {
  if (open) return null;
  return WORK_VISA_DETAIL_FIELDS.some((f) => typeof sent[f] === "string" && sent[f] !== "" && sent[f] !== kept[f]) ? WORK_VISA_DETAILS_CLOSED : null;
}

/** Whether a deadline is worked out from one of them. */
export function isWorkVisaDetailDeadline(type: string): boolean {
  return DETAIL_DEADLINES.has(type);
}
