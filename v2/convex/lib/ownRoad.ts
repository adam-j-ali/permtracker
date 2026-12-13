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
  const mine = ownRoadCandidates(cases);
  const marked = mine.find((c) => c.ownRoad === true);
  if (marked) return marked;
  return mine.length === 1 ? mine[0]! : null;
}

/** The person's live green card cases that could be their road, oldest first: never the sample, a family member's, a
 * duplicate, their own H-1B or any H-1B or H-2 case. */
export function ownRoadCandidates<T extends OwnRoadCandidate>(cases: readonly T[]): T[] {
  return cases
    .filter((c) => c.isSample !== true && !c.householdRole && !c.duplicateOf && c.ownVisa !== true && (c.caseType ?? "green-card") === "green-card")
    .sort((a, b) => a._creationTime - b._creationTime);
}

/**
 * The case the person's own pages show as their road: pickOwnRoad's choice when it makes one, else the oldest
 * candidate. One rule for the home, its map, the timeline, the calendar and the server, so they never show different
 * cases (Dec 12 2026: the home took the case furthest along, which could be a spouse's).
 */
export function roadShownOf<T extends OwnRoadCandidate>(cases: readonly T[]): T | null {
  return pickOwnRoad(cases) ?? ownRoadCandidates(cases)[0] ?? null;
}
