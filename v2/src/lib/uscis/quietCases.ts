/**
 * A firm's cases that have gone longer without a USCIS update than usual: past the time within which three in four of
 * the gaps people noted fell, for the closest group with enough people (its office or category first). Only cases with a
 * saved or shown account, and a filing still waiting. Pure.
 */
import { nearestQuery, type NearestUpdates, type UpdatesGroup } from "@/lib/updateFigures";
import { updatesPoint } from "@/lib/uscis/updatesPoint";
import { daysBetween } from "@convex/lib/time";

export interface Waiting {
  caseId: string;
  /** The `/api/updates` words for its group. */
  query: string;
  /** Days since its last update. */
  days: number;
}

/** Each case that can be judged: an account with a newest update, and a filing USCIS still holds. */
export function waitingSince(cases: readonly (Record<string, unknown> & { _id: string })[], last: readonly { caseId: string; lastOn: string | null }[], today: string): Waiting[] {
  const byId = new Map(cases.map((c) => [c._id, c] as const));
  return last.flatMap(({ caseId, lastOn }) => {
    const c = byId.get(caseId);
    const point = c && lastOn ? updatesPoint(c, {}, today) : null;
    return point && lastOn ? [{ caseId, query: nearestQuery(point.at), days: daysBetween(lastOn, today) }] : [];
  });
}

export interface Quiet {
  caseId: string;
  days: number;
  /** Three in four of the gaps were this many days or fewer. */
  usual: number;
  group: UpdatesGroup;
}

/** The ones past their group's usual gap, the longest first. */
export function quietCases(waiting: readonly Waiting[], found: ReadonlyMap<string, NearestUpdates>): Quiet[] {
  return waiting
    .flatMap(({ caseId, query, days }) => {
      const near = found.get(query);
      const gap = near?.figures.gap;
      return near && gap && days > gap.p75 ? [{ caseId, days, usual: gap.p75, group: near.group }] : [];
    })
    .sort((a, b) => b.days - a.days);
}
