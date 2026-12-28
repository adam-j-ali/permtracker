/**
 * Two forms' decisions side by side, over the days both were counted and a time frame the reader picks. Each figure
 * keeps the count it came from: our daily one, or USCIS's monthly report where it covers both forms.
 */
import { approvedShareOfDecisions } from "@convex/lib/approval";
import { dayFromNumber, dayNumber } from "@convex/lib/time";
import { decisionsOver, type FormDays, type FormDecisions } from "@/lib/decisionsOverTime";
import { marginPoints, meetsFloor } from "@/lib/floors";
import type { TimeFrame } from "@/lib/timeFrame";
import { settledThrough } from "@/lib/uscisMonthPace";

export interface BesideCount {
  approved: number;
  denied: number;
  /** Null under the site's floor for a share. */
  approvedShare: number | null;
}

export interface Beside {
  from: string;
  to: string;
  a: BesideCount;
  b: BesideCount;
}

const count = (approved: number, denied: number): BesideCount => ({
  approved,
  denied,
  approvedShare: meetsFloor("share", approved + denied) ? approvedShareOfDecisions(approved, denied) : null,
});

/** Both forms over the pick, by each count that has them both. Our daily count stops at the last day it has finished. */
export function besideFigures(a: FormDecisions, b: FormDecisions, pick: TimeFrame): { daily: Beside | null; monthly: Beside | null } {
  const x = decisionsOver(a, pick);
  const y = decisionsOver(b, pick);
  let daily: Beside | null = null;
  if (a.days && b.days && x?.daily && y?.daily) {
    const from = x.daily.from > y.daily.from ? x.daily.from : y.daily.from;
    const to = [x.daily.to, y.daily.to, settledThrough(a.days), settledThrough(b.days)].reduce((m, d) => (d < m ? d : m));
    if (from <= to) daily = { from, to, a: count(...sumDays(a.days, from, to)), b: count(...sumDays(b.days, from, to)) };
  }
  const same = x?.monthly && y?.monthly && x.monthly.from === y.monthly.from && x.monthly.to === y.monthly.to && x.monthly.months === y.monthly.months;
  return {
    daily,
    monthly: same ? { from: x.monthly!.from, to: x.monthly!.to, a: count(x.monthly!.approved, x.monthly!.denied), b: count(y.monthly!.approved, y.monthly!.denied) } : null,
  };
}

function sumDays(d: FormDays, from: string, to: string): [number, number] {
  const at = dayNumber(from) - dayNumber(d.from);
  let approved = 0;
  let denied = 0;
  for (const [ok, no] of d.days.slice(Math.max(0, at), at + dayNumber(to) - dayNumber(from) + 1)) {
    approved += ok;
    denied += no;
  }
  return [approved, denied];
}

/** The wider of the two forms' margins on their approved shares, in points; null when a share isn't given. */
export function besideMargin({ a, b }: Pick<Beside, "a" | "b">): number | null {
  const margins = [a, b].map((c) => (c.approvedShare === null ? null : marginPoints(c.approved, c.approved + c.denied)));
  return margins.every((m) => m !== null) ? Math.max(...(margins as number[])) : null;
}

/** Seven days at a time, so a weekend with few decisions doesn't swing the line. */
export const RUN_DAYS = 7;

/** For each day from the seventh one on: the approved share of the seven days to it, in percent, for both forms. */
export function runningShares(a: FormDays, b: FormDays, from: string, to: string): { day: string; a: number | null; b: number | null }[] {
  const out: { day: string; a: number | null; b: number | null }[] = [];
  for (let n = dayNumber(from) + RUN_DAYS - 1; n <= dayNumber(to); n++) {
    const day = dayFromNumber(n);
    const first = dayFromNumber(n - RUN_DAYS + 1);
    const share = (d: FormDays) => {
      const got = count(...sumDays(d, first, day)).approvedShare;
      return got === null ? null : Math.round(got * 1000) / 10;
    };
    out.push({ day, a: share(a), b: share(b) });
  }
  return out;
}
