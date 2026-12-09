import type { Audience } from "@/lib/audience";

/** The dashboard's parts after its notices, in the order they show. */
export type DashboardPart =
  | "home"
  | "addReceipt"
  | "deadlines"
  | "countAsk"
  | "receipts"
  | "watches"
  | "shared"
  | "onboarding"
  | "summary"
  | "activity";

const MANAGING: readonly DashboardPart[] = ["deadlines", "countAsk", "receipts", "watches", "shared", "onboarding", "summary", "activity"];
// The box to add a receipt shows only to someone waiting on their own case who has none yet (AddYourReceipt).
const WAITING: readonly DashboardPart[] = ["home", "addReceipt", "receipts", "watches", "countAsk", "deadlines", "shared", "onboarding", "summary", "activity"];

/**
 * Someone waiting on their own green card comes for where their receipts stand and what they follow; someone managing
 * cases comes for the deadlines. Both see every part, in the order that suits them. "Other" is the waiting side too:
 * the roles that file cases (attorney, paralegal, HR, employer) are the managing side, and everyone else is waiting.
 */
export function dashboardOrder(audience: Audience): readonly DashboardPart[] {
  return audience === "own-case" || audience === "other" ? WAITING : MANAGING;
}
