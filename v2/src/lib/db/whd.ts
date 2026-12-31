import "server-only";

import { cache } from "react";

import { rows } from "@/lib/db/client";
import { textOrNull, blankAsZero } from "@convex/lib/readValues";

/**
 * DOL Wage and Hour Division cases joined to an employer's page (scripts/ingest_whd.py writes `whd_cases`).
 *
 * Every figure is DOL's, case by case: violations found, the back wages the employer agreed to pay and to how many
 * workers, the civil money penalties assessed, and the same for H-1B, H-2A and H-2B. DOL's own cautions travel with
 * them: the findings dates aren't when the case opened or closed, "agreed to pay" isn't paid, and a case with no
 * violations is a case, not a finding.
 */

export interface WhdProgramTotals {
  /** Cases with a violation or back wages under this program. */
  cases: number;
  violations: number;
  backWages: number;
  workers: number;
  /** Civil penalties assessed under the program (DOL prints none for H-2B). */
  penalties: number;
}

export interface WhdCase {
  caseId: string;
  name: string;
  city: string | null;
  state: string | null;
  findingsStart: string | null;
  findingsEnd: string | null;
  violations: number;
  backWages: number;
  workersOwed: number;
  penalties: number;
  /** H-1B, H-2A and H-2B, where the case found anything under them. */
  visa: Array<{ program: "H-1B" | "H-2A" | "H-2B"; violations: number; backWages: number; workers: number; penalties: number }>;
  /** DOL's finding that the violations were repeated, willful or both (FLSA_REPEAT_VIOLATOR), or null. */
  repeat: "repeated" | "willful" | "repeated and willful" | null;
}

export interface WhdSummary {
  cases: number;
  withViolations: number;
  backWages: number;
  workersOwed: number;
  penalties: number;
  /** Cases DOL marked as repeated or willful violations. */
  repeatCases: number;
  h1b: WhdProgramTotals;
  h2a: WhdProgramTotals;
  h2b: WhdProgramTotals;
  firstStart: string | null;
  lastEnd: string | null;
  /** The newest cases by findings end, at most `limit`. */
  newest: WhdCase[];
}

type Row = Record<string, string | number | null>;

const PROGRAMS = [
  ["h1b", "H-1B"],
  ["h2a", "H-2A"],
  ["h2b", "H-2B"],
] as const;

/** The programs DOL's file prints a civil penalty for: H-2B has no such column. */
const WITH_PENALTIES = new Set(["h1b", "h2a"]);

function program(row: Row, p: string): WhdProgramTotals {
  return {
    cases: blankAsZero(row[`${p}_cases`]),
    violations: blankAsZero(row[`${p}_v`]),
    backWages: blankAsZero(row[`${p}_bw`]),
    workers: blankAsZero(row[`${p}_w`]),
    penalties: blankAsZero(row[`${p}_pen`]),
  };
}

const REPEAT: Record<string, WhdCase["repeat"]> = { R: "repeated", W: "willful", RW: "repeated and willful", WR: "repeated and willful" };

function hydrate(r: Row): WhdCase {
  return {
    caseId: String(r.case_id),
    name: String(r.legal_name || r.trade_name || ""),
    city: textOrNull(r.city),
    state: textOrNull(r.state),
    findingsStart: textOrNull(r.findings_start),
    findingsEnd: textOrNull(r.findings_end),
    violations: blankAsZero(r.violations),
    backWages: blankAsZero(r.back_wages),
    workersOwed: blankAsZero(r.workers_owed),
    penalties: blankAsZero(r.penalties),
    visa: PROGRAMS.map(([p, label]) => ({
      program: label,
      violations: blankAsZero(r[`${p}_violations`]),
      backWages: blankAsZero(r[`${p}_back_wages`]),
      workers: blankAsZero(r[`${p}_workers`]),
      penalties: WITH_PENALTIES.has(p) ? blankAsZero(r[`${p}_penalties`]) : 0,
    })).filter((v) => v.violations > 0 || v.backWages > 0 || v.penalties > 0),
    repeat: REPEAT[String(r.flsa_repeat ?? "").trim().toUpperCase()] ?? null,
  };
}

const programSums = PROGRAMS.map(
  ([p]) =>
    `SUM(CASE WHEN ${p}_violations > 0 OR ${p}_back_wages > 0 THEN 1 ELSE 0 END) AS ${p}_cases, ` +
    `SUM(${p}_violations) AS ${p}_v, SUM(${p}_back_wages) AS ${p}_bw, SUM(${p}_workers) AS ${p}_w, ` +
    (WITH_PENALTIES.has(p) ? `SUM(${p}_penalties) AS ${p}_pen` : `0 AS ${p}_pen`),
).join(", ");

/**
 * One employer page's cases: the totals over every case, and the newest few. Null before the table's first load
 * (no such table); any other failed read throws, so the page keeps its last good render rather than storing a month
 * of "no cases".
 */
export const whdForSlug = cache(async (slug: string, limit = 10): Promise<WhdSummary | null> => {
  try {
    const [totals, newest] = await Promise.all([
      rows<Row>(
        "SELECT COUNT(*) AS cases, SUM(CASE WHEN violations > 0 THEN 1 ELSE 0 END) AS with_v, SUM(back_wages) AS bw, " +
          `SUM(workers_owed) AS w, SUM(penalties) AS pen, SUM(CASE WHEN flsa_repeat IN ('R', 'W', 'RW', 'WR') THEN 1 ELSE 0 END) AS rep, ${programSums}, MIN(findings_start) AS first_start, ` +
          "MAX(findings_end) AS last_end FROM whd_cases WHERE employer_slug = ?",
        [slug],
      ),
      rows<Row>(
        "SELECT * FROM whd_cases WHERE employer_slug = ? ORDER BY findings_end IS NULL, findings_end DESC, case_id DESC LIMIT ?",
        [slug, limit],
      ),
    ]);
    const t = totals[0];
    if (!t || blankAsZero(t.cases) === 0) return null;
    return {
      cases: blankAsZero(t.cases),
      withViolations: blankAsZero(t.with_v),
      backWages: blankAsZero(t.bw),
      workersOwed: blankAsZero(t.w),
      penalties: blankAsZero(t.pen),
      repeatCases: blankAsZero(t.rep),
      h1b: program(t, "h1b"),
      h2a: program(t, "h2a"),
      h2b: program(t, "h2b"),
      firstStart: textOrNull(t.first_start),
      lastEnd: textOrNull(t.last_end),
      newest: newest.map(hydrate),
    };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});

export type VisaProgram = "H-1B" | "H-2A" | "H-2B";

export interface WhdBoardRow {
  caseId: string;
  name: string;
  city: string | null;
  state: string | null;
  findingsEnd: string | null;
  violations: number;
  backWages: number;
  workers: number;
  /** The employer page the case joined, or null where none could be named safely. */
  slug: string | null;
}

export interface WhdBoardProgram {
  program: VisaProgram;
  cases: number;
  violations: number;
  backWages: number;
  workers: number;
  /** Civil penalties assessed under the program; DOL prints none for H-2B. */
  penalties: number;
  /** Cases by the federal fiscal year their findings period ended in (October to September). */
  byYear: Array<{ fy: number; cases: number; backWages: number }>;
  /** The cases with the most back wages under this program. */
  top: WhdBoardRow[];
}

export interface WhdBoard {
  programs: WhdBoardProgram[];
  /** Cases whose findings ended in the newest fiscal year held, and the oldest. */
  firstFy: number | null;
  lastFy: number | null;
}

const BOARD_TOP = 15;
const FY_SQL = "CAST(substr(findings_end, 1, 4) AS INTEGER) + (CAST(substr(findings_end, 6, 2) AS INTEGER) >= 10)";

/** Every H-1B, H-2A and H-2B case in DOL's file: totals, by year, and the largest. A failed read throws. */
export const getWhdVisaBoard = cache(async (): Promise<WhdBoard | null> => {
  try {
    const programs = await Promise.all(
      PROGRAMS.map(async ([p, label]) => {
        // A case counts under a program when it found violations, back wages or (H-1B, H-2A) a penalty under it.
        const pen = WITH_PENALTIES.has(p);
        const found = `(${p}_violations > 0 OR ${p}_back_wages > 0${pen ? ` OR ${p}_penalties > 0` : ""})`;
        const [totals, years, top] = await Promise.all([
          rows<Row>(
            `SELECT COUNT(*) AS cases, SUM(${p}_violations) AS v, SUM(${p}_back_wages) AS bw, SUM(${p}_workers) AS w, ` +
              `${pen ? `SUM(${p}_penalties)` : "0"} AS pen FROM whd_cases WHERE ${found}`,
          ),
          rows<Row>(
            `SELECT ${FY_SQL} AS fy, COUNT(*) AS cases, SUM(${p}_back_wages) AS bw FROM whd_cases ` +
              `WHERE ${found} AND findings_end IS NOT NULL GROUP BY fy ORDER BY fy`,
          ),
          rows<Row>(
            `SELECT case_id, legal_name, trade_name, city, state, findings_end, ${p}_violations AS v, ${p}_back_wages AS bw, ` +
              `${p}_workers AS w, employer_slug FROM whd_cases WHERE ${found} ORDER BY ${p}_back_wages DESC, case_id LIMIT ?`,
            [BOARD_TOP],
          ),
        ]);
        const t = totals[0] ?? {};
        return {
          program: label,
          cases: blankAsZero(t.cases),
          violations: blankAsZero(t.v),
          backWages: blankAsZero(t.bw),
          workers: blankAsZero(t.w),
          penalties: blankAsZero(t.pen),
          byYear: years.map((y) => ({ fy: blankAsZero(y.fy), cases: blankAsZero(y.cases), backWages: blankAsZero(y.bw) })),
          top: top.map((r) => ({
            caseId: String(r.case_id),
            name: String(r.legal_name || r.trade_name || ""),
            city: textOrNull(r.city),
            state: textOrNull(r.state),
            findingsEnd: textOrNull(r.findings_end),
            violations: blankAsZero(r.v),
            backWages: blankAsZero(r.bw),
            workers: blankAsZero(r.w),
            slug: textOrNull(r.employer_slug),
          })),
        } satisfies WhdBoardProgram;
      }),
    );
    if (programs.every((p) => p.cases === 0)) return null;
    const fys = programs.flatMap((p) => p.byYear.map((y) => y.fy)).filter((fy) => fy > 0);
    return { programs, firstFy: fys.length ? Math.min(...fys) : null, lastFy: fys.length ? Math.max(...fys) : null };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});
