import "server-only";

import { cache } from "react";

import { dolDayBounds, dolDayOf } from "@/lib/dolDay";
import { parsePwdQueueDoc } from "@/lib/pwdNow";
import { lastWholePwdDay, tallyPwdDay, type PwdTodaySoFar } from "@/lib/pwdToday";

import { PERM_WAGE, PWD_RANGE } from "./board";
import { rows } from "./client";

/**
 * Today's PERM wage requests out of DOL's line so far, and the last whole working day, read once per render for the
 * wage request board (src/lib/pwdToday.ts counts them). Today is one grouped read of pwd_case_events bounded to the
 * DOL day on its indexed timestamp (pwd_events_recent, then each case's row by its key: measured Dec 2 2026, about 1,000
 * events a day); the time of the read is when our check's newest pass wrote the day chart (perm_docs['pwd_day_queue'],
 * rewritten by every pass, the hourly daytime one included); and the last whole day is that chart's own day, so the
 * figure and the chart can't disagree. A failed read throws, so a page keeps its last good render.
 */
export const getPwdTodaySoFar = cache(async (now: number = Date.now()): Promise<PwdTodaySoFar> => {
  const day = dolDayOf(now);
  const bounds = dolDayBounds(day);
  const [doc, moved] = await Promise.all([
    rows<{ json: string; computed_at: number }>("SELECT json, computed_at FROM perm_docs WHERE key = 'pwd_day_queue'"),
    bounds
      ? rows<{ t: string; n: number }>(
          // INDEXED BY: the timestamp bounds the read to the day, never the case-number range (board.ts says why).
          `SELECT e.to_status AS t, COUNT(DISTINCT e.case_number) AS n FROM pwd_case_events e INDEXED BY pwd_events_recent
             JOIN pwd_case_status s ON s.case_number = e.case_number
            WHERE e.changed_at >= ? AND e.changed_at < ? AND e.case_number >= ? AND e.case_number < ?
              AND e.to_final = 1 AND e.from_status = 'IN PROCESS' AND ${PERM_WAGE} GROUP BY e.to_status`,
          [bounds.lo, bounds.hi, ...PWD_RANGE],
        )
      : Promise.resolve([]),
  ]);
  const asOf = Number(doc[0]?.computed_at) || null;
  const chart = parsePwdQueueDoc(doc[0]?.json ?? null);
  // A pass from before the day began holds none of it: say nothing for today rather than print a zero.
  const readToday = asOf !== null && bounds !== null && asOf >= bounds.lo;
  return {
    now,
    day,
    asOf,
    today: readToday ? tallyPwdDay(day, moved.map((r) => ({ to: String(r.t ?? ""), n: Number(r.n) || 0 }))) : null,
    last: chart ? lastWholePwdDay(chart.days, day) : null,
  };
});
