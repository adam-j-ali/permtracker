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

/** A live case that can be a green card road at all: never the sample, a duplicate, the person's own H-1B or any H-1B
 * or H-2 case. */
function isGreenCardRoad(c: OwnRoadCandidate): boolean {
  return c.isSample !== true && !c.duplicateOf && c.ownVisa !== true && (c.caseType ?? "green-card") === "green-card";
}

/** The person's live green card cases that could be their road, oldest first: never a family member's, nor any case
 * that can't be a green card road. */
export function ownRoadCandidates<T extends OwnRoadCandidate>(cases: readonly T[]): T[] {
  return cases.filter((c) => isGreenCardRoad(c) && !c.householdRole).sort((a, b) => a._creationTime - b._creationTime);
}

/** The person's own roads in the weekly email's order: the road their pages show (roadShownOf) first, then the others
 * oldest first. */
export function ownRoadsInOrder<T extends OwnRoadCandidate>(cases: readonly T[]): T[] {
  const shown = roadShownOf(cases);
  return shown ? [shown, ...ownRoadCandidates(cases).filter((c) => c !== shown)] : [];
}

/** The roads an account keeps for its household (convex/households.ts): a spouse's first, then each child's, oldest
 * first, by the same rule for what can be a road. */
export function familyRoads<T extends OwnRoadCandidate>(cases: readonly T[]): T[] {
  const rank = (c: T) => (c.householdRole === "spouse" ? 0 : 1);
  return cases
    .filter((c) => isGreenCardRoad(c) && !!c.householdRole)
    .sort((a, b) => rank(a) - rank(b) || a._creationTime - b._creationTime);
}

/**
 * The case the person's own pages show as their road: pickOwnRoad's choice when it makes one, else the oldest
 * candidate. One rule for the home, its map, the timeline, the calendar and the server, so they never show different
 * cases (Dec 12 2026: the home took the case furthest along, which could be a spouse's).
 */
export function roadShownOf<T extends OwnRoadCandidate>(cases: readonly T[]): T | null {
  return pickOwnRoad(cases) ?? ownRoadCandidates(cases)[0] ?? null;
}
