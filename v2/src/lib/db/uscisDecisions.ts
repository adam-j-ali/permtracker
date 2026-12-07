import "server-only";

import { cache } from "react";

import { easternDay, MS_PER_DAY } from "@convex/lib/time";
import { ListCache } from "@/lib/lists/listCache";
import { DECISION_GROUPS, isDecisionMove, type DecisionRow } from "@/lib/uscisDecisions";

import { rows } from "./client";

/**
 * The reads behind /uscis-decisions: the days decisions fall on, and one day's decisions, from the sample's moves
 * (uscis_sample_events, written by scripts/ingest_uscis_sample.py, indexed by decided day and group). A decision's day is
 * the one USCIS's own notice gives ("On December 4, 2026, we approved ..."), or the day the sample saw the move when the
 * notice has none (decided_on): the sample checks a case about every two days, so the day it sees a move trails the
 * decision, and a day's count grows for about two days after it. A day's rows are read
 * once and kept in this copy of the site for half an hour, so paging and filtering cost no more reads. Joining each
 * move to its case for the receipt month took 15 s for one day on the live database (Dec 7 2026); the month comes from
 * the block's received days instead (getBlockReceivedSpans), already cached.
 */

/** The newest days listed. */
export const DECISION_DAYS = 7;

export const getDecisionDays = cache(async (): Promise<string[]> => {
  const since = easternDay(Date.now() - 21 * MS_PER_DAY);
  const got = await rows<{ decided_on: string }>(
    "SELECT decided_on FROM uscis_sample_events WHERE decided_on >= ? GROUP BY decided_on ORDER BY decided_on DESC LIMIT ?",
    [since, DECISION_DAYS],
  );
  return got.map((r) => String(r.decided_on));
});

const DAYS = new ListCache<DecisionRow[]>(30 * 60_000, 4);

export function getDayDecisions(day: string): Promise<DecisionRow[]> {
  const marks = DECISION_GROUPS.map(() => "?").join(", ");
  return DAYS.get(day, async () =>
    (
      await rows<{ receipt: string; from_grp: string | null; grp: string; status: string; form: string | null }>(
        `SELECT receipt, from_grp, to_grp AS grp, to_status AS status, form FROM uscis_sample_events WHERE decided_on = ? AND to_grp IN (${marks})`,
        [day, ...DECISION_GROUPS],
      )
    )
      .filter((r) => isDecisionMove(r.from_grp ? String(r.from_grp) : null, String(r.grp)))
      .map((r) => ({ receipt: String(r.receipt), grp: String(r.grp), status: String(r.status), form: r.form ? String(r.form) : null })),
  );
}
