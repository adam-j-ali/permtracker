/**
 * The notice that the National Visa Center has reached a saved case's own day (src/lib/nvcOwnDay.ts nvcNewlyReached
 * says when): one in the app and one row of that morning's reminder email, once a step a case. It rides the daily
 * reminder run (scheduledJobs.ts getCasesNeedingReminders, deadlineDigest.ts), and convex/nvcDayNotices.ts keeps the
 * once.
 *
 * BEHIND A SWITCH. Convex's `NVC_DAY_NOTICE_OPEN` must be "on", and stays off until the Privacy Policy's line on it is
 * live: it's a new use of days people had already saved.
 */
import { v } from "convex/values";

import type { NvcOwnStep } from "../../src/lib/nvcOwnDay";

export function nvcDayNoticeOpen(): boolean {
  return process.env.NVC_DAY_NOTICE_OPEN === "on";
}

/** Each step's reminder, by the name the daily run keeps it under. */
export const NVC_DAY_TYPES = { cases: "nvc_reached_case", documents: "nvc_reached_documents" } as const satisfies Record<NvcOwnStep, string>;
export type NvcDayType = (typeof NVC_DAY_TYPES)[NvcOwnStep];

export const NVC_DAY_LABELS: Record<NvcDayType, string> = {
  nvc_reached_case: "NVC is opening cases from this case's day",
  nvc_reached_documents: "NVC is reviewing documents from this case's day",
};
/** The same, after "For <the case>,". */
export const NVC_DAY_NEWS: Record<NvcDayType, string> = {
  nvc_reached_case: "NVC is now opening cases it received the same day",
  nvc_reached_documents: "NVC is now reviewing documents from the day the DS-260 went in",
};
export const NVC_DAY_NOTES: Record<NvcDayType, string> = {
  nvc_reached_case: "Its welcome letter has the case number. If the letter hasn't come, ask with State's Public Inquiry Form.",
  nvc_reached_documents: "Check CEAC, where NVC posts its answer: documentarily complete, or what it still needs.",
};

export const isNvcDayType = (t: string | undefined): t is NvcDayType => (Object.values(NVC_DAY_TYPES) as (string | undefined)[]).includes(t);
/** The step a reminder's type is about. */
export const nvcStepOfType = (t: NvcDayType): NvcOwnStep => (t === NVC_DAY_TYPES.cases ? "cases" : "documents");

export const nvcStepValidator = v.union(v.literal("cases"), v.literal("documents"));

/** What the notice reads of one weekly reading (perm_docs['nvc_timeframes']). */
export const nvcReadingValidator = v.object({
  asOf: v.string(),
  createdThrough: v.string(),
  reviewedThrough: v.string(),
  creationLagDays: v.number(),
  reviewLagDays: v.number(),
});
export type NvcNoticeReading = typeof nvcReadingValidator.type;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The stored document's readings, newest first, each whole or left out; none when it isn't what the reader writes. */
export function nvcReadingsOf(json: unknown): NvcNoticeReading[] {
  if (typeof json !== "string") return [];
  const kept = (JSON.parse(json) as { readings?: unknown } | null)?.readings;
  if (!Array.isArray(kept)) return [];
  return (kept as Partial<NvcNoticeReading>[])
    .flatMap((r) => {
      const { asOf, createdThrough, reviewedThrough, creationLagDays, reviewLagDays } = r ?? {};
      const days = [asOf, createdThrough, reviewedThrough].every((d) => typeof d === "string" && ISO.test(d));
      return days && Number.isFinite(creationLagDays) && Number.isFinite(reviewLagDays)
        ? [{ asOf, createdThrough, reviewedThrough, creationLagDays, reviewLagDays } as NvcNoticeReading]
        : [];
    })
    .sort((a, b) => (a.asOf < b.asOf ? 1 : -1));
}
