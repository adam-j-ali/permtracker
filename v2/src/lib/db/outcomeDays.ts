/**
 * How long DOL's denied and withdrawn PERM cases took from filing to that answer: the middle half and the median, from
 * the decided cases in DOL's disclosure files. Nearest ranks, as `decided_month_percentiles` takes them.
 */
import "server-only";

import { rows } from "./client";

export interface OutcomeDays {
  status: "denied" | "withdrawn";
  cases: number;
  p25: number;
  p50: number;
  p75: number;
  /** Filing months covered, "2023-07". */
  filedFrom: string;
  filedTo: string;
  /** Decision days covered. */
  decidedFrom: string;
  decidedTo: string;
}

export async function getOutcomeDays(): Promise<OutcomeDays[]> {
  const got = await rows<{ status: OutcomeDays["status"]; days: number | string; n: number | string; a: string; b: string; c: string; d: string }>(
    `SELECT status, days, COUNT(*) AS n, MIN(substr(received_date, 1, 7)) AS a, MAX(substr(received_date, 1, 7)) AS b,
            MIN(decision_date) AS c, MAX(decision_date) AS d
       FROM perm_cases WHERE status IN ('denied', 'withdrawn') AND days IS NOT NULL GROUP BY status, days ORDER BY status, days`,
  );
  return (["denied", "withdrawn"] as const).flatMap((status) => {
    const mine = got.filter((r) => r.status === status);
    const cases = mine.reduce((sum, r) => sum + Number(r.n), 0);
    if (cases === 0) return [];
    const at = (rank: number) => {
      let run = 0;
      for (const r of mine) {
        run += Number(r.n);
        if (run >= rank) return Number(r.days);
      }
      return Number(mine.at(-1)!.days);
    };
    const edge = (pick: (r: (typeof mine)[number]) => string, last = false) => {
      const all = mine.map(pick).filter(Boolean).sort();
      return (last ? all.at(-1) : all[0]) ?? "";
    };
    return [{
      status,
      cases,
      p25: at(Math.max(1, Math.floor(cases / 4))),
      p50: at(Math.floor((cases + 1) / 2)),
      p75: at(Math.max(1, Math.floor((cases * 3) / 4))),
      filedFrom: edge((r) => r.a),
      filedTo: edge((r) => r.b, true),
      decidedFrom: edge((r) => r.c),
      decidedTo: edge((r) => r.d, true),
    }];
  });
}
