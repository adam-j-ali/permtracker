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
  ownCase?: boolean;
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

/** The facts that put a road under way: any of them saved and its kind can no longer change (convex/myRoad.ts). */
export const UNDER_WAY = [
  "caseNumber", "pwdCaseNumber", "i130ReceiptNumber", "i140ReceiptNumber", "i485ReceiptNumber", "i485jReceiptNumber", "i589ReceiptNumber", "i821ReceiptNumber",
  "i821dReceiptNumber", "n400ReceiptNumber", "o1ReceiptNumber", "optReceiptNumber", "i751ReceiptNumber", "h4ReceiptNumber", "k1ReceiptNumber", "otherReceiptNumber", "pwdFilingDate", "eta9089FilingDate",
  "i130FilingDate", "i140FilingDate", "i485FilingDate", "i589FilingDate", "i821FilingDate", "i821dFilingDate", "n400FilingDate", "o1FilingDate",
  "optFilingDate", "i751FilingDate", "otherFilingDate", "h4FilingDate", "k1FilingDate", "k1ApprovalDate", "k1EntryDate", "nvcReceivedDate",
] as const;

/**
 * Whether a road holds any of UNDER_WAY. "Start from your dates" on a road under way asks whose case the dates are for
 * (a new case of the person's own, a spouse's or a child's), so it never sends them back to the road they already have.
 */
export function roadUnderWay(c: object): boolean {
  const row = c as Record<string, unknown>;
  return UNDER_WAY.some((f) => typeof row[f] === "string" && (row[f] as string).length > 0);
}

/** Why a road under way keeps its kind. */
export const ROAD_KIND_FIXED = "This case already has a step filled in, so its kind can't change. Remove those numbers and dates first.";

/** The person's answer to "Is this the case you're waiting on?", kept on their profile (userProfiles.roadAsk). */
export interface RoadAskAnswer {
  answer: "chosen" | "later" | "none";
  at: number;
}

/** How long "Not now" holds before the question comes back. */
export const ROAD_ASK_LATER_DAYS = 7;

export type RoadAsk<T> = { kind: "none" } | { kind: "one"; cases: T[] } | { kind: "pick"; cases: T[] };

/**
 * Whether to ask which case is the person's own, for accounts whose cases carry no mark saying so (made before the
 * waiting side, or added from the case form): one unmarked case is asked about as itself, several are listed to pick
 * from. Never once a case is marked as the road or as their own, never after an answer of chosen or none, and not
 * again until a while after "Not now". Nothing is marked until the person answers (myRoad.chooseRoad).
 */
export function roadAskOf<T extends OwnRoadCandidate>(cases: readonly T[], asked: RoadAskAnswer | undefined, nowMs: number): RoadAsk<T> {
  // Their own H-2 or CW-1 case says nothing about which green card case is theirs.
  if (cases.some((c) => c.ownRoad === true || (c.ownCase === true && (c.caseType ?? "green-card") === "green-card"))) return { kind: "none" };
  if (asked && (asked.answer !== "later" || nowMs - asked.at < ROAD_ASK_LATER_DAYS * 86_400_000)) return { kind: "none" };
  const mine = ownRoadCandidates(cases);
  if (mine.length === 0) return { kind: "none" };
  return mine.length === 1 ? { kind: "one", cases: mine } : { kind: "pick", cases: mine };
}
