import type { Side } from "@/lib/audience";

/** The dashboard's parts after its notices, in the order they show. */
export type DashboardPart =
  | "home"
  | "deadlines"
  | "countAsk"
  | "receipts"
  | "watches"
  | "shared"
  | "onboarding"
  | "summary"
  | "activity";

const MANAGING: readonly DashboardPart[] = ["deadlines", "countAsk", "shared", "onboarding", "summary", "activity", "receipts", "watches"];
// The case manager's stage-count tiles and recent activity are built for many cases; the green card home already says
// where the person is, what's next and their alerts, so the waiting side has neither. Its deadline list shows only
// when the road has a deadline (DeadlineHeroWidget's hideWhenEmpty).
// No Getting started list either: an empty home starts with the one thing to do, the box for a case number.
// The home already lists the person's numbers and alerts, so the receipts and follows widgets would say them twice.
const WAITING: readonly DashboardPart[] = ["home", "countAsk", "deadlines", "shared"];

/**
 * Someone waiting on their own green card comes for "Your green card", their receipts and what they follow; someone
 * managing cases comes for the deadlines, the stage counts and the recent activity, so those sit above the receipt and
 * follow lists, which grow long. The side comes from the account
 * (sideOf, convex/lib/audience.ts).
 */
export function dashboardOrder(side: Side): readonly DashboardPart[] {
  return side === "waiting" ? WAITING : MANAGING;
}
