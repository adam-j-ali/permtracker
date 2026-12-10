/**
 * Which of an account's cases is the person's own road (convex/myRoad.ts): one saved case per person, which every
 * number they add lands on. Pure, so the mutations that add to it and the app's "Getting started" list
 * (src/lib/onboarding/waitingChecklist.ts) read the same one.
 */

/** The parts of a live case that say whose it is. */
export interface OwnRoadCandidate {
  _creationTime: number;
  isSample?: boolean;
  householdRole?: unknown;
  ownVisa?: boolean;
  caseType?: string | null;
  duplicateOf?: unknown;
  ownRoad?: true;
}

/**
 * The person's own road, among their live cases that aren't the sample, a family member's or a duplicate: the one
 * marked as their road (the oldest, should two be), or else their only such case. Several unmarked cases are what an
 * account that also keeps cases for other people holds (a case manager who switched sides), and none of them is
 * guessed at.
 */
export function pickOwnRoad<T extends OwnRoadCandidate>(cases: readonly T[]): T | null {
  const mine = cases
    // The person's own H-1B, and any H-1B or H-2 case, is never the green card road.
    .filter((c) => c.isSample !== true && c.householdRole === undefined && c.duplicateOf === undefined && c.ownVisa !== true && (c.caseType ?? "green-card") === "green-card")
    .sort((a, b) => a._creationTime - b._creationTime);
  const marked = mine.find((c) => c.ownRoad === true);
  if (marked) return marked;
  return mine.length === 1 ? mine[0]! : null;
}
