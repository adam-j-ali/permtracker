import { roadShownOf, type OwnRoadCandidate } from "@convex/lib/ownRoad";

/**
 * Which saved case is the person's green card road on their own pages (the timeline, the calendar): the one marked as
 * their road, else their oldest green card case. Never their H-1B (ownVisa), a family member's, a duplicate or a sample.
 */
type Row = Record<string, unknown> & { _creationTime: number };

export function roadCaseOf<T extends Row>(cases: readonly T[]): T | null {
  return roadShownOf(cases as unknown as readonly (T & OwnRoadCandidate)[]);
}

/** The person's own H-1B, kept beside the road (myRoad.ensureVisa). */
export function visaCaseOf<T extends Row>(cases: readonly T[]): T | null {
  return cases.find((c) => c.ownVisa === true && c.isSample !== true) ?? null;
}
