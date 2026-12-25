/**
 * Where our own daily check of DOL's case status puts DOL's two lines, read from the documents the sweeps store: the
 * PERM filing month (perm_docs['live_census'], ./permLine.ts) and the wage request's filing day
 * (perm_docs['pwd_day_queue'], src/lib/pwdLine.ts). Neither is used once its check is CHECK_MAX_AGE_DAYS old. The PERM
 * month alerts (convex/queueAlerts.ts) and the line in a person's own emails (./dolPlace.ts) read them here.
 */
import { v, type Infer } from "convex/values";

import { sweepPwdLine } from "../../src/lib/pwdLine";
import { permLineFrom, type CensusCell, type PermLine } from "./permLine";
import { one } from "./publicMirror";
import { daysBetween } from "./time";

/** Our check's month is used only when the record it comes from is this fresh. */
export const CHECK_MAX_AGE_DAYS = 3;

const fresh = (asOf: string, today: string) => daysBetween(asOf, today) <= CHECK_MAX_AGE_DAYS;

/** The PERM line from the census document, or why there's none. */
export function checkedPermLine(json: string, today: string): { line: PermLine; reason: null } | { line: null; reason: string } {
  let doc: { asOf?: unknown; matrix?: unknown } | null;
  try {
    doc = JSON.parse(json) as { asOf?: unknown; matrix?: unknown } | null;
  } catch {
    return { line: null, reason: "census unreadable" };
  }
  const asOf = typeof doc?.asOf === "string" ? doc.asOf.slice(0, 10) : null;
  if (!asOf) return { line: null, reason: "census undated" };
  if (!fresh(asOf, today)) return { line: null, reason: "census too old" };
  // Each row keeps its status: the line counts DOL's own decisions, never a withdrawal.
  const matrix = Array.isArray(doc?.matrix) ? (doc.matrix as CensusCell[]).filter((r) => typeof r?.month === "string" && typeof r?.n === "number") : [];
  const line = permLineFrom(matrix, asOf);
  return line ? { line, reason: null } : { line: null, reason: "no line in the census" };
}

/** Where DOL is, as an email's run reads it once and hands it to each account's query. Null where a line can't be said. */
export const dolLinesValidator = v.object({
  perm: v.union(v.object({ month: v.string(), total: v.number(), decided: v.number(), asOf: v.string() }), v.null()),
  pwd: v.union(
    v.object({
      day: v.string(),
      filed: v.number(),
      decidedShare: v.number(),
      before: v.union(v.object({ day: v.string(), decidedShare: v.number() }), v.null()),
      asOf: v.string(),
      waitDays: v.number(),
    }),
    v.null(),
  ),
});
export type DolLines = Infer<typeof dolLinesValidator>;

/** Both lines. A read that fails leaves its line null, so an email goes out without it, and says so in the log. */
export async function readDolLines(today: string): Promise<DolLines> {
  const doc = async (key: string): Promise<string | null> => {
    try {
      const row = await one("SELECT json FROM perm_docs WHERE key = ?", [key]);
      return typeof row?.json === "string" ? row.json : null;
    } catch (error) {
      console.warn(`${key} unreadable; emails go without DOL's line`, error instanceof Error ? error.message : String(error));
      return null;
    }
  };
  const [census, queue] = await Promise.all([doc("live_census"), doc("pwd_day_queue")]);
  const pwd = sweepPwdLine(queue);
  return { perm: census ? checkedPermLine(census, today).line : null, pwd: pwd && fresh(pwd.asOf, today) ? pwd : null };
}
