import "server-only";

import { MONTH_MOVE_DAYS } from "@/lib/dolTrends";
import { permLineFrom, type PermLine } from "@/lib/permLine";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { getLatestCensusDayBefore } from "./backlog";
import { rows } from "./client";
import { getLiveCensus } from "./liveCensus";

/**
 * Where DOL is in the PERM line by our own check (lib/permLine.ts), from the census every page already reads
 * (React-cached, so this costs no extra read). Null when the census is missing or too old to trust: the
 * caller then names DOL's own month, with DOL's own date.
 */
export async function getPermLine(): Promise<PermLine | null> {
  const census = await getLiveCensus();
  return census ? permLineFrom(census.matrix, census.asOf) : null;
}

/**
 * DOL's line as our check read it on the newest replayed day at least `days` before `asOf`, by the same rule
 * (permLineFrom): what "moved since" is counted against. Null while the replay holds no day that old.
 */
export async function getPermLineBefore(asOf: string, days = MONTH_MOVE_DAYS): Promise<PermLine | null> {
  const day = await getLatestCensusDayBefore(addDaysToISO(asOf, 1 - days));
  if (!day) return null;
  const cells = await rows<{ month: string; status: string; is_final: number | string; n: number | string }>(
    "SELECT month, status, is_final, n FROM perm_census_days WHERE day = ?",
    [day],
  );
  return permLineFrom(cells.map((c) => ({ ...c, is_final: Number(c.is_final), n: Number(c.n) })), day);
}
