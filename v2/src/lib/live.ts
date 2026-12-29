/**
 * Which pages print figures that refresh by themselves through the day, and how long after a read they still count as
 * live. The tag (src/components/data/LiveTag.tsx) sits beside the time those figures were read, never alone, and a page
 * from a monthly or quarterly file never carries it.
 *
 * A plain module: the breadcrumb bar is a client component and reads it too.
 */

/** What reads itself again every day, most of them several times: each has its own finish time (getDateSources). */
export type LiveSource =
  /** DOL's record of PERM cases, asked every 15 minutes on working days and in full through the day. */
  | "perm"
  /** DOL's record of wage requests, asked hourly on working days. */
  | "pwd"
  /** DOL's record of H-1B LCAs. */
  | "lca"
  /** DOL's record of H-2A, H-2B and CW-1 cases. */
  | "seasonal"
  /** The USCIS receipt numbers our sample checks. */
  | "uscis"
  /** The timelines people report, summed through the day. */
  | "reported";

/** When each was last read, epoch ms. */
export type LiveTimes = { readonly [K in LiveSource]?: number | null };

/** A read older than this isn't live: each source is read at least once a day. */
export const LIVE_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * A stored check stamp as epoch ms. One with its zone is an instant; one that kept only its day counts from that
 * morning, 7 AM Eastern, so its tag goes early rather than late.
 */
export function checkStamp(stamp: string | null | undefined): number | null {
  if (!stamp) return null;
  const ms = Date.parse(/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(stamp) ? stamp : `${stamp.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function isLive(at: number | null | undefined, now: number): at is number {
  return typeof at === "number" && Number.isFinite(at) && now - at < LIVE_FOR_MS;
}

/** The read behind each route's figures. A route left out prints none that refresh by themselves. */
export const LIVE_SOURCE: Readonly<Record<string, LiveSource>> = {
  "/": "perm",
  "/about": "perm",
  "/badges": "perm",
  "/case-search": "perm",
  "/for-employers": "perm",
  "/perm-by-the-numbers": "perm",
  "/perm-case-status": "perm",
  "/perm-case-statuses": "perm",
  "/perm-cases": "perm",
  "/perm-decision-activity": "perm",
  "/perm-denial-risk": "perm",
  "/perm-employers/compare": "perm",
  "/perm-employers/under-review": "perm",
  "/perm-employers/[slug]": "perm",
  "/perm-queue": "perm",
  "/perm-queue/[month]": "perm",
  "/perm-queue/[month]/[day]": "perm",
  "/perm-rfi-audit": "perm",
  "/perm-rfi-audit/[stage]": "perm",
  "/press": "perm",
  "/status": "perm",
  "/today": "perm",
  "/tools/perm-timeline-calculator": "perm",

  "/pwd-cases": "pwd",
  "/pwd-cases/[month]": "pwd",
  "/tools/pwd-calculator": "pwd",
  "/lca-cases": "lca",
  "/seasonal-cases": "seasonal",

  "/uscis-case-status": "uscis",
  "/uscis-case-status/[form]": "uscis",
  "/uscis-case-statuses": "uscis",
  "/uscis-case-statuses/[status]": "uscis",
  "/uscis-decisions": "uscis",
  "/uscis-first-in-first-out": "uscis",
  "/uscis-decisions/[form]": "uscis",
  "/uscis-processing-times": "uscis",
  "/uscis-processing-times/[form]": "uscis",
  "/uscis-processing-times/[form]/[month]": "uscis",
  "/uscis-receipt-blocks": "uscis",
  "/uscis-receipt-blocks/[block]": "uscis",
  "/uscis-receipt-blocks/[block]/numbers": "uscis",
  "/uscis-rfe-rates": "uscis",

  "/green-card-timelines": "reported",
  "/eb-1-green-card": "reported",
  "/h-4-visa": "reported",
  "/immigration-by-state/[state]": "uscis",
  "/n400-by-field-office": "uscis",
  "/n400-by-field-office/[office]": "uscis",
  "/i485-by-field-office": "reported",
  "/i485-by-field-office/[office]": "reported",
  "/niw-processing-time": "reported",
  "/opt-tracker": "uscis",
};
