/**
 * Shared Status Types - Single Source of Truth
 *
 * This file defines the canonical CaseStatus and ProgressStatus types.
 * All other files should import from here to ensure consistency.
 *
 * Used by:
 * - src/lib/perm/ (frontend re-exports)
 * - convex/lib/dashboardTypes.ts
 * - convex/schema.ts (indirectly - schema uses v.literal() strings)
 */

// Case lifecycle stages. An employment-based case starts at the PWD and goes through PERM to the I-140; a
// family-based case starts at "i130", a relative's petition, and has none of those. After the petition the case takes
// one of two paths to the green card: "i485" (adjustment of status in the US) or "consular" (an immigrant visa
// abroad). "complete" means the green card arrived (lib/perm/greenCard.ts); "closed" is a case that ended without one.
export type CaseStatus =
  | "pwd"
  | "recruitment"
  | "eta9089"
  | "i130"
  | "i140"
  | "i485"
  | "consular"
  | "complete"
  | "closed";

// Progress within a stage. "waiting_period" is the 30 days after recruitment ends before the ETA 9089 may be filed
// (20 CFR 656.17(e); perm_flow.md: recruitment done "becomes Recruitment Waiting period").
export type ProgressStatus =
  | "working"
  | "waiting_intake"
  | "waiting_period"
  | "filed"
  | "approved"
  | "under_review"
  | "rfi_rfe";

// Runtime arrays for iteration and validation
export const CASE_STATUSES = [
  "pwd",
  "recruitment",
  "eta9089",
  "i130",
  "i140",
  "i485",
  "consular",
  "complete",
  "closed",
] as const satisfies readonly CaseStatus[];

export const PROGRESS_STATUSES = [
  "working",
  "waiting_intake",
  "waiting_period",
  "filed",
  "approved",
  "under_review",
  "rfi_rfe",
] as const satisfies readonly ProgressStatus[];

/** Each stage's place in the case's life, 1 for the PWD: sorts a list of cases by how far along they are. */
export const CASE_STATUS_ORDER = Object.fromEntries(CASE_STATUSES.map((s, i) => [s, i + 1])) as Record<CaseStatus, number>;

/**
 * Complete means the green card arrived. Before Nov 25 2026 an approved I-140 was called complete; it's now the
 * I-140 stage, approved, and the case goes on to the I-485 or the consulate.
 */
export function isCaseComplete(c: { caseStatus: string }): boolean {
  return c.caseStatus === "complete";
}

/** Still on its way to a green card: neither complete nor closed. */
export function isCaseOpen(c: { caseStatus: string }): boolean {
  return c.caseStatus !== "closed" && c.caseStatus !== "complete";
}

// Type guards for runtime validation
export function isCaseStatus(value: unknown): value is CaseStatus {
  return (
    typeof value === "string" &&
    (CASE_STATUSES as readonly string[]).includes(value)
  );
}

export function isProgressStatus(value: unknown): value is ProgressStatus {
  return (
    typeof value === "string" &&
    (PROGRESS_STATUSES as readonly string[]).includes(value)
  );
}
