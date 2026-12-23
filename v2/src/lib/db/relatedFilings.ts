import "server-only";

import { mergePermCases } from "@/lib/employerWageRequests";
import { nearestFilings, RELATED_SHOWN, relatedWindow, type RelatedFilings } from "@/lib/relatedFilings";

import { rows } from "./client";
import { employerMatch, pageForSpelling } from "./employerSlugs";

/** The page stands without this list, so its reads give up early. */
const DEADLINE_MS = 1_500;

/**
 * The employer's PERM cases and PERM wage requests for an LCA's job title, filed within the window around the LCA
 * (lib/relatedFilings.ts says what they are and aren't). Each program is read from DOL's live record and its published
 * file, on their (employer_slug, day) indexes, nearest first. Null when the LCA has no employer, title or day to go on,
 * or nothing was found; a failed read throws, and the page drops the section.
 */
export async function getFilingsNearLca(lca: { employerSlug: string | null; jobTitle: string | null; filed: string | null }): Promise<RelatedFilings | null> {
  const title = (lca.jobTitle ?? "").trim();
  const filed = lca.filed?.slice(0, 10) ?? null;
  const window = relatedWindow(filed);
  if (!lca.employerSlug || !title || !filed || !window) return null;
  const page = (await pageForSpelling(lca.employerSlug))?.page ?? lca.employerSlug;
  const match = await employerMatch(page);
  if (!match) return null;

  /** One table's nearest: one more than is shown from each, so "more" is known after the two are merged. */
  const near = (table: string, number: string, status: string, day: string, decided: string, extra = "") =>
    rows<Record<string, unknown>>(
      `SELECT case_number, ${status} AS status, ${day} AS filed, ${decided} AS decided FROM ${table}
        WHERE ${match.where} AND ${day} >= ? AND ${day} <= ?${extra}
          AND upper(trim(job_title)) = upper(?) AND ${number}
        ORDER BY abs(julianday(${day}) - julianday(?)), case_number LIMIT ?`,
      [...match.args, window.from, window.to, title, filed, RELATED_SHOWN * 2 + 1],
      { deadlineMs: DEADLINE_MS },
    );
  const wage = "case_number LIKE 'P-100-%'";
  const [livePerm, filePerm, liveWage, fileWage] = await Promise.all([
    near("perm_live_recent", "1 = 1", "status", "filing_date", "NULL"),
    // Decided after it was filed, so the decision day bounds the index too.
    near("perm_cases", "1 = 1", "status", "received_date", "decision_date", ` AND decision_date >= '${window.from}'`),
    near("pwd_case_status", wage, "current_status", "filing_date", "NULL"),
    near("pwd_cases", wage, "case_status", "received_date", "decision_date"),
  ]);
  const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
  const read = (r: Record<string, unknown>) => ({
    caseNumber: String(r.case_number),
    status: text(r.status),
    filed: text(r.filed),
    decided: text(r.decided),
  });
  const merge = (live: Record<string, unknown>[], file: Record<string, unknown>[]) =>
    nearestFilings(mergePermCases(live.map(read), file.map(read), Infinity).rows, filed);
  const perms = merge(livePerm, filePerm);
  const wageRequests = merge(liveWage, fileWage);
  if (perms.rows.length === 0 && wageRequests.rows.length === 0) return null;
  return { perms: perms.rows, morePerms: perms.more, wageRequests: wageRequests.rows, moreWageRequests: wageRequests.more };
}
