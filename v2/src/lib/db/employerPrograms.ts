import "server-only";
import { seasonalApplicationSql } from "@/lib/wageRequestRanges";

import { cache } from "react";

import { NEWER_FROM_FY, medianOffset, type ProgramLine } from "../employerPrograms";
import { one } from "./client";
import { employerHeld } from "./employerHeld";
import { employerMatch, type EmployerMatch } from "./employerSlugs";
import { employerOlderFiles } from "./olderFiles";
import { getSeasonalTotals } from "./seasonalProfile";
import { ANNUAL_WAGE_SQL, YEARLY_BAND } from "@/lib/wageFormat";
import { PWD_VISA_CLASS } from "@/lib/changeProgram";
import { softFail } from "@/lib/softRead";

/**
 * One employer's wage-request and LCA record, as counts and a median.
 *
 * Every read is bounded by the employer's own spellings (`employerMatch`,
 * from the nightly `employer_page_map`): the published tables on their covering
 * wage indexes (`WAGE_INDEX`), the live ones on an index of their open cases
 * alone (`openIndex`). The cost is the employer's
 * rows and nothing else, read from the index: the largest H-1B filers hold
 * close to 100,000 LCAs, and the busiest pages regenerate every night.
 *
 * The published tables start at FY2024 (PERM) and FY2020 (LCAs); DOL's older
 * yearly files reach back to FY2008, beside the page's charts from FY2008. Their
 * share comes from two small tables counted when those files load
 * (`employerOlderFiles`, one read), never from the older tables themselves.
 */

const [MIN_ANNUAL, MAX_ANNUAL] = YEARLY_BAND.flag;

interface Tables {
  published: string;
  live: string;
  annual: string;
  visaType: string | null;
  /** `visa_class` on the published table, so the decided count is the same cases as the pending one. */
  visaClass: string | null;
}

const TABLES: Record<"perm" | "pwd" | "lca", Tables> = {
  // perm_cases stores the wage yearly already (ingest_perm_disclosure.py converts it), so the expression is the column.
  perm: { published: "perm_cases", live: "", annual: "wage", visaType: null, visaClass: null },
  // PERM's wage requests, decided and pending alike: never the H-1B or H-2B ones the same file holds.
  pwd: { published: "pwd_cases", live: "pwd_case_status", annual: ANNUAL_WAGE_SQL, visaType: PWD_VISA_CLASS, visaClass: PWD_VISA_CLASS },
  lca: { published: "lca_cases", live: "lca_case_status", annual: ANNUAL_WAGE_SQL, visaType: null, visaClass: null },
};

/** The employer index on each published table, by name. */
const EMP_INDEX: Record<"perm" | "pwd" | "lca", string> = {
  perm: "idx_pc_emp_dec",
  pwd: "pwd_cases_emp",
  lca: "lca_cases_emp",
};

/**
 * Each published table's covering index for the ledger (the employer, then the wage columns), so the count and the
 * median read the index alone (scripts/test_flag_disclosure_indexes.py holds the plans). On the employer index each
 * row was opened for its wage: the biggest filers' reads (Google's 68,417 LCAs, Amazon's 97,924) passed the 20 s
 * deadline 168 times from Dec 10 to Dec 13 2026, and their pages lost the wage request and H-1B lines.
 */
const WAGE_INDEX: Record<"perm" | "pwd" | "lca", string> = {
  perm: "idx_pc_emp_wage",
  pwd: "pwd_cases_emp_wage",
  lca: "lca_cases_emp_wage",
};

/**
 * A live table's index of its open cases, by employer (scripts/ingest_pwd_status_direct.py): it holds only the rows
 * `is_final = 0` names, so the count opens none. On the employer index every case the employer ever had was opened to
 * see whether it's closed: 10,484 rows for one employer's 198 open LCAs, 1.8 s, against 199 rows (Dec 25 2026).
 */
const openIndex = (live: string): string => `${live}_emp_open`;

/**
 * One ledger read on the table's covering index. Until that index is built on the live database (by hand, before the
 * load that would create it) the read goes by the employer index: slower, and the line is kept. Any other failure is
 * the read's answer.
 */
async function ledgerRead<T>(
  program: "perm" | "pwd" | "lca",
  sql: (index: string) => string,
  args: unknown[],
): Promise<T | null> {
  try {
    return await one<T>(sql(WAGE_INDEX[program]), args);
  } catch (e) {
    if (!/no such index/i.test(String(e))) throw e;
    return one<T>(sql(EMP_INDEX[program]), args);
  }
}

async function programLine(
  program: "perm" | "pwd" | "lca",
  match: EmployerMatch,
  /** Whether the published and the live table hold anything for these spellings: an empty one isn't read. */
  holds: { published: boolean; live: boolean },
): Promise<ProgramLine> {
  const t = TABLES[program];
  const where = match.where;
  // The published file's own visa column; the live table names it `visa_type`, applied below.
  const filed = t.visaClass ? `${where} AND visa_class = '${t.visaClass}'` : where;
  const [counts, live] = await Promise.all([
    !holds.published ? null : ledgerRead<{ n: number | string; wage_n: number | string }>(
      program,
      (index) =>
        `SELECT COUNT(*) AS n, ` +
        `SUM(CASE WHEN (${t.annual}) BETWEEN ? AND ? THEN 1 ELSE 0 END) AS wage_n ` +
        `FROM ${t.published} INDEXED BY ${index} WHERE ${filed}`,
      [MIN_ANNUAL, MAX_ANNUAL, ...match.args],
    ),
    t.live && holds.live
      ? one<{ n: number | string }>(
          `SELECT COUNT(*) AS n FROM ${t.live} INDEXED BY ${openIndex(t.live)} WHERE ${where} AND is_final = 0` +
            (t.visaType ? " AND visa_type = ?" : ""),
          t.visaType ? [...match.args, t.visaType] : match.args,
        ).catch(softFail(`employerPrograms.${program}Pending`, null))
      : // A table with nothing for these spellings has nothing waiting; a program with no live table says nothing.
        t.live
        ? { n: 0 }
        : null,
  ]);
  const published = Number(counts?.n ?? 0);
  const wageN = Number(counts?.wage_n ?? 0);
  let median: number | null = null;
  if (wageN > 0) {
    const mid = await ledgerRead<{ annual: number | string }>(
      program,
      (index) =>
        // The mean of the middle two when the count is even, as the stored record's median is: one employer, one figure.
        `SELECT AVG(annual) AS annual FROM (SELECT (${t.annual}) AS annual FROM ${t.published} INDEXED BY ${index} ` +
        `WHERE ${filed} AND (${t.annual}) BETWEEN ? AND ? ORDER BY annual LIMIT ? OFFSET ?)`,
      [...match.args, MIN_ANNUAL, MAX_ANNUAL, wageN % 2 ? 1 : 2, medianOffset(wageN)],
    );
    median = mid ? Number(mid.annual) : null;
  }
  return {
    program,
    published,
    pending: live ? Number(live.n) : null,
    medianAnnualWage: median,
    wageN,
  };
}

/**
 * One employer's H-2A, H-2B and CW-1 record: the applications DOL published
 * (`seasonal_cases`), those still open in the live record, the workers DOL
 * certified, and the median hourly wage offered. Null when it has none, so
 * the page shows no empty seasonal line for the many employers that never
 * file one. The published figures come from each spelling's stored profile
 * when it's current (`getSeasonalTotals`, seasonalProfile.ts), else live.
 */
export async function seasonalLine(match: EmployerMatch): Promise<ProgramLine | null> {
  const [totals, live] = await Promise.all([
    getSeasonalTotals(match),
    one<{ n: number | string }>(
      // Applications only, as `seasonal_cases` holds: the H-2B and CW-1 wage requests are left to their own pages.
      `SELECT COUNT(*) AS n FROM seasonal_case_status INDEXED BY ${openIndex("seasonal_case_status")} WHERE ${match.where} AND is_final = 0 AND ${seasonalApplicationSql()}`,
      match.args,
    ).catch(softFail("employerPrograms.seasonalPending", null)),
  ]);
  const pending = live ? Number(live.n) : null;
  if (totals.published === 0 && !pending) return null;
  return {
    program: "seasonal",
    published: totals.published,
    pending,
    medianAnnualWage: null,
    wageN: totals.wageN,
    medianHourlyWage: totals.medianHourlyWage,
    workersCertified: totals.certified,
  };
}

export interface EmployerPrograms {
  perm: ProgramLine;
  pwd: ProgramLine;
  lca: ProgramLine;
  /** H-2A, H-2B and CW-1, from `seasonal_cases` and the live table; null when the employer has none. */
  seasonal: ProgramLine | null;
  /** How the rows were matched to this employer: its mapped spellings, its own slug, or the old name prefix. */
  match: Pick<EmployerMatch, "basis" | "spellings">;
}

/**
 * A PERM or LCA line with DOL's older yearly files added to its published count. Its median reads the newer files
 * only, so the line says from which fiscal year. Before the older counts are built (`older` null) nothing is added and
 * `olderPublished` stays unset, so the ledger claims no older years.
 */
function withOlder(line: ProgramLine, older: number | null, fromFy: number): ProgramLine {
  if (older === null) return { ...line, medianFromFy: fromFy };
  return { ...line, published: line.published + older, olderPublished: older, medianFromFy: fromFy };
}

/** Every program for one employer, over its spellings. */
export const getEmployerPrograms = cache(async (slug: string): Promise<EmployerPrograms | null> => {
  const match = await employerMatch(slug);
  if (!match) return null;
  const has = await employerHeld(slug);
  const [perm, pwd, lca, seasonal, older] = await Promise.all([
    programLine("perm", match, { published: true, live: false }),
    programLine("pwd", match, { published: has("pwdFile"), live: has("pwdLive") }),
    programLine("lca", match, { published: has("lcaFile"), live: has("lcaLive") }),
    has("seasonalFile") || has("seasonalLive")
      ? seasonalLine(match).catch(softFail("employerPrograms.seasonalLine", null))
      : null,
    // PERM FY2008 to FY2023 and LCAs FY2008 to FY2019, counted when DOL's older files load: one read, shared with
    // the LCA panel. No catch: a ledger without them would print the newer files alone as every year.
    employerOlderFiles(slug),
  ]);
  return {
    perm: withOlder(perm, older ? older.perm : null, NEWER_FROM_FY.perm),
    pwd,
    lca: withOlder(lca, older ? older.lca : null, NEWER_FROM_FY.lca),
    seasonal,
    match: { basis: match.basis, spellings: match.spellings },
  };
});
