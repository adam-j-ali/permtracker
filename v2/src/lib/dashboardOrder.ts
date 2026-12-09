import type { Side } from "@/lib/audience";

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
// The box to add a receipt shows only to someone waiting on their own case (AddYourReceipt).
const WAITING: readonly DashboardPart[] = ["home", "addReceipt", "receipts", "watches", "countAsk", "deadlines", "shared", "onboarding", "summary", "activity"];

/**
 * Someone waiting on their own green card comes for "Your green card", their receipts and what they follow; someone
 * managing cases comes for the deadlines. Both see every part, in the order that suits them. The side comes from the
 * account (sideOf, convex/lib/audience.ts).
 */
export function dashboardOrder(side: Side): readonly DashboardPart[] {
  return side === "waiting" ? WAITING : MANAGING;
}
