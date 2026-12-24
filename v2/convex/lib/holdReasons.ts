/**
 * Why a consulate put a visa on hold under 221(g), as the officer put it, for any kind of visa: a consulate report
 * (./consularReport.ts) and a shared timeline (./communityTimeline.ts) both ask from this one list. Its own module because
 * the first reads a floor from the second.
 */
export const HOLD_REASONS = [
  { id: "documents", label: "Asked for documents" },
  { id: "admin", label: "Administrative processing" },
  { id: "public-charge", label: "Public charge or I-864" },
  { id: "not-told", label: "Not told why" },
] as const;
export type HoldReasonId = (typeof HOLD_REASONS)[number]["id"];
