/** A worker's own H-2A, H-2B or CW-1 case in its two steps, for the journey map's lane and the case's card. */
import { shortDate } from "@convex/lib/months";
import { isCaseType } from "@convex/lib/perm/workVisa";

import type { H1bStepState } from "./h1bSteps";

export interface SeasonalStep {
  key: "certification" | "petition";
  name: string;
  state: H1bStepState;
  note: string;
  started: string | null;
}

const day = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** The person's own H-2 or CW-1 case, never a client's or the H-1B beside the road. */
export function isOwnSeasonal(c: Record<string, unknown>): boolean {
  return c.ownCase === true && isCaseType(c.caseType) && c.caseType !== "green-card" && c.caseType !== "h1b";
}

export function seasonalSteps(c: Record<string, unknown>): SeasonalStep[] {
  const filed = day(c.h2ApplicationDate);
  const certified = day(c.h2CertificationDate);
  const petition = day(c.h2PetitionFilingDate);
  const approved = day(c.h2PetitionApprovalDate);
  const denied = day(c.h2DenialDate);
  const past = !!(certified || petition || approved || day(c.h2ReceiptNumber));
  return [
    {
      key: "certification",
      name: "Labor certification",
      state: past ? "done" : "now",
      started: filed,
      note: certified ? `Certified ${shortDate(certified)}` : denied && !past ? `Denied ${shortDate(denied)}` : filed ? `Filed ${shortDate(filed)}` : "With DOL",
    },
    {
      key: "petition",
      name: "Petition",
      state: approved ? "done" : past ? "now" : "ahead",
      started: petition,
      note: approved ? `Approved ${shortDate(approved)}` : petition ? `Filed ${shortDate(petition)}` : past ? "Your employer files it with USCIS" : "After the certification",
    },
  ];
}
