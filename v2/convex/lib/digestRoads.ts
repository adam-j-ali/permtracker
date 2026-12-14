/**
 * The weekly email's roads for someone waiting on their own green card (convex/scheduledJobs.ts sendWeeklyDigest): one
 * per green card road the account keeps, the person's own first and then their household's (convex/lib/ownRoad.ts),
 * each with the step it's on as its page's header says it (nowStepLabel), what moved on it this week, and its page.
 * Pure, so the cron and its test share it.
 */
import type { DigestRoad } from "./digestHelpers";
import { familyRoads, ownRoadsInOrder, type OwnRoadCandidate } from "./ownRoad";
import { caseRoadView, greenCardKindName, nowStepLabel, type RoadCase } from "./road/caseRoadView";
import { daysBetween, formatWeekdayDay } from "./time";

/** The week a Monday email covers: today and the six days before, so each week's email starts where the last ended. */
const WEEK_DAYS = 7;

/** A road whose case was updated this week with no new date on it (a number added, a field corrected). */
export const UPDATED_LINE = "This case was updated this week.";

/** The parts of a saved case the email reads. */
export type DigestRoadCase = OwnRoadCandidate & RoadCase & { _id: string; beneficiaryIdentifier?: string | null };

/** The road's own dates (its steps' events, the agency's notices included) from this week, oldest first, one sentence each. */
export function roadMovesThisWeek(c: RoadCase, today: string): string[] {
  return caseRoadView(c)
    .flatMap((s) => s.events)
    .filter((e) => {
      const ago = daysBetween(e.date, today);
      return ago >= 0 && ago < WEEK_DAYS;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => `${e.label} on ${formatWeekdayDay(e.date) ?? e.date}.`);
}

/**
 * Every road on the email, in the order the person's pages show them. A road's moves are read only for a case among
 * this week's updates (the ones the case manager's summary lists too), and a closed case is no road.
 */
export function digestRoadsOf<T extends DigestRoadCase>(cases: readonly T[], updated: ReadonlySet<string>, today: string): DigestRoad[] {
  const live = cases.filter((c) => c.caseStatus !== "closed");
  const own = ownRoadsInOrder(live);
  const titled = [
    ...own.map((c) => ({ c, title: own.length > 1 ? `Your ${lowerFirst(greenCardKindName(c.caseBasis))}` : "Your green card" })),
    ...familyRoads(live).map((c) => ({ c, title: c.householdRole === "spouse" ? "Your spouse's green card" : "Your child's green card" })),
  ];
  const uses = new Map<string, number>();
  for (const { title } of titled) uses.set(title, (uses.get(title) || 0) + 1);
  return titled.map(({ c, title }) => {
    const who = typeof c.beneficiaryIdentifier === "string" ? c.beneficiaryIdentifier.trim() : "";
    const wasUpdated = updated.has(String(c._id));
    const moves = wasUpdated ? roadMovesThisWeek(c, today) : [];
    return {
      // Two roads with one name (two children's) are told apart by the name each case keeps.
      title: (uses.get(title) || 0) > 1 && who ? `${title} (${who})` : title,
      step: nowStepLabel(c),
      moves: wasUpdated && moves.length === 0 ? [UPDATED_LINE] : moves,
      href: `/cases/${c._id}`,
    };
  });
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
