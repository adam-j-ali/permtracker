import "server-only";

import { cache } from "react";

import { rows } from "@/lib/db/client";
import { textOrNull, blankAsZero } from "@convex/lib/readValues";

/**
 * OSHA inspections joined to a PERM sponsor's page (scripts/ingest_osha.py writes `osha_inspections`).
 *
 * Every figure is OSHA's, inspection by inspection, counted its way: a violation deleted by settlement or a court
 * doesn't count, grouped violations count once, and the penalty is the amount currently assessed (it can be less
 * than the initial one after a settlement). An open inspection can still change.
 */

export interface OshaInspection {
  activityNr: string;
  name: string;
  city: string | null;
  state: string | null;
  /** OSHA's inspection type code (A to N). */
  type: string | null;
  /** OSHA's SAFETY_HLTH: a safety inspection ("S") or a health one ("H"), as words, or null. */
  scope: "safety" | "health" | null;
  openDate: string;
  closeDate: string | null;
  violations: number;
  serious: number;
  willful: number;
  repeat: number;
  penalty: number;
}

export interface OshaSummary {
  inspections: number;
  /** Inspections that cited at least one violation. */
  withViolations: number;
  violations: number;
  serious: number;
  willful: number;
  repeat: number;
  /** Penalties as currently assessed, and as first assessed. */
  penalty: number;
  initialPenalty: number;
  /** Inspections with no close date yet. */
  open: number;
  /** Inspections after a death or catastrophe (type M) or an accident (type A). */
  afterHarm: number;
  firstOpen: string | null;
  lastOpen: string | null;
  /** The newest inspections, at most `limit`. */
  newest: OshaInspection[];
}

type Row = Record<string, string | number | null>;

function hydrate(r: Row): OshaInspection {
  return {
    activityNr: String(r.activity_nr),
    name: String(r.estab_name ?? ""),
    city: textOrNull(r.city),
    state: textOrNull(r.state),
    type: textOrNull(r.insp_type),
    scope: r.safety_health === "S" ? "safety" : r.safety_health === "H" ? "health" : null,
    openDate: String(r.open_date),
    closeDate: textOrNull(r.close_date),
    violations: blankAsZero(r.violations),
    serious: blankAsZero(r.serious),
    willful: blankAsZero(r.willful),
    repeat: blankAsZero(r.repeat),
    penalty: blankAsZero(r.current_penalty),
  };
}

/**
 * One sponsor page's inspections: totals over every inspection, and the newest few. Null before the table's first
 * load (no such table) and for a sponsor with none; any other failed read throws, so the page keeps its last good
 * render rather than storing a month of "no inspections".
 */
export const oshaForSlug = cache(async (slug: string, limit = 10): Promise<OshaSummary | null> => {
  try {
    const [totals, newest] = await Promise.all([
      rows<Row>(
        "SELECT COUNT(*) AS inspections, SUM(CASE WHEN violations > 0 THEN 1 ELSE 0 END) AS with_v, " +
          "SUM(violations) AS v, SUM(serious) AS serious, SUM(willful) AS willful, SUM(repeat) AS repeat, " +
          "SUM(current_penalty) AS pen, SUM(initial_penalty) AS init_pen, " +
          "SUM(CASE WHEN close_date IS NULL THEN 1 ELSE 0 END) AS open_n, " +
          "SUM(CASE WHEN insp_type IN ('A', 'M') THEN 1 ELSE 0 END) AS harm, " +
          "MIN(open_date) AS first_open, MAX(open_date) AS last_open FROM osha_inspections WHERE employer_slug = ?",
        [slug],
      ),
      rows<Row>(
        "SELECT activity_nr, estab_name, city, state, insp_type, safety_health, open_date, close_date, violations, serious, willful, " +
          "repeat, current_penalty FROM osha_inspections WHERE employer_slug = ? ORDER BY open_date DESC, activity_nr DESC LIMIT ?",
        [slug, limit],
      ),
    ]);
    const t = totals[0];
    if (!t || blankAsZero(t.inspections) === 0) return null;
    return {
      inspections: blankAsZero(t.inspections),
      withViolations: blankAsZero(t.with_v),
      violations: blankAsZero(t.v),
      serious: blankAsZero(t.serious),
      willful: blankAsZero(t.willful),
      repeat: blankAsZero(t.repeat),
      penalty: blankAsZero(t.pen),
      initialPenalty: blankAsZero(t.init_pen),
      open: blankAsZero(t.open_n),
      afterHarm: blankAsZero(t.harm),
      firstOpen: textOrNull(t.first_open),
      lastOpen: textOrNull(t.last_open),
      newest: newest.map(hydrate),
    };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});
