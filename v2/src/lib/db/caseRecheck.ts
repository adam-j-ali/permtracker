import "server-only";

import { canRecheck, type RecheckAnswer } from "@/lib/dolRecheck";
import { askDol, PERM_PREFIX_RE, underDailyBudget } from "./caseDiscovery";
import { one } from "./client";

/**
 * One PERM case at reconsideration or BALCA, asked of DOL again now.
 *
 * Anyone can call this, and it reaches a federal service, so the order matters: the number's shape is checked by the
 * caller for free, then this feature's own daily count and the site's shared one are charged, and only then is our
 * record read and DOL asked. A case that isn't at an appeal in our record is never passed on, so this can't be used
 * to look up other numbers. Nothing is written: the daily check records a move, with its event and its alerts.
 */
export const RECHECKS_PER_DAY = 2_000;
export const RECHECK_BUDGET = "recheck_budget_";

export async function recheckCase(caseNumber: string, f: typeof fetch = fetch, now: Date = new Date()): Promise<RecheckAnswer> {
  if (!PERM_PREFIX_RE.test(caseNumber)) return { ok: false, reason: "not-eligible" };
  if (!(await underDailyBudget(now, RECHECK_BUDGET, RECHECKS_PER_DAY)) || !(await underDailyBudget(now))) {
    return { ok: false, reason: "budget" };
  }
  const held = await one<{ current_status: string }>(`SELECT current_status FROM perm_case_status WHERE case_number = ?`, [caseNumber]);
  if (!held || !canRecheck(held.current_status)) return { ok: false, reason: "not-eligible" };

  const answer = await askDol(caseNumber, f);
  if (answer.kind !== "found") return { ok: false, reason: answer.kind };
  const status = answer.rec.caseStatus.trim();
  return { ok: true, status, moved: status.toUpperCase() !== held.current_status.trim().toUpperCase(), checkedAt: now.getTime() };
}
