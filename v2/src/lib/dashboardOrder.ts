import type { Audience } from "@/lib/audience";

/** The dashboard's parts after its notices, in the order they show. */
export type DashboardPart = "deadlines" | "countAsk" | "receipts" | "watches" | "shared" | "onboarding" | "summary" | "activity";

const MANAGING: readonly DashboardPart[] = ["deadlines", "countAsk", "receipts", "watches", "shared", "onboarding", "summary", "activity"];
const WAITING: readonly DashboardPart[] = ["receipts", "watches", "countAsk", "deadlines", "shared", "onboarding", "summary", "activity"];

/**
 * Someone waiting on their own green card comes for where their receipts stand and what they follow; someone managing
 * cases comes for the deadlines. Both see every part, in the order that suits them.
 */
export function dashboardOrder(audience: Audience): readonly DashboardPart[] {
  return audience === "own-case" ? WAITING : MANAGING;
}
