import "server-only";

import { rows } from "./client";
import { keepLinkableSlugs } from "./entityLinks";
// ONE slug-range implementation, shared with the case search. A prefix
// computed differently in two readers is an employer whose cases answer
// differently depending on which page asked.
import { slugRange } from "./flagCases";
import { PWD_VISA_CLASS } from "@/lib/changeProgram";
import { PROGRAM_FILES } from "@/lib/wageRequestRanges";
import { socGroupClause } from "@/lib/socCode";
import { ANNUAL_WAGE_SQL } from "@/lib/wageFormat";
import { CHANGE_PROGRAMS, type ChangeProgram } from "@/lib/changeProgram";
// The pure half lives in a plain module so the browser can run the same
// coverage arithmetic this file's queries are bounded by.
import {
  daysInRange,
  isIsoDate,
  narrowIsIndexed,
  type DateRange,
  type CoverageWindows,
  type DecidedNarrow,
} from "@/lib/dateCoverage";
import { tableColumns } from "./tableColumns";
import { HISTORY_DECIDED_LAST } from "./caseSearchReads";
import { beforeFirstLoad } from "./firstLoad";

export * from "@/lib/dateCoverage";

/**
 * What DOL DECIDED on a given day, from the quarterly disclosure files.
 *
 * WHY THIS EXISTS BESIDE `changes.ts`. That module answers "which cases did we
 * OBSERVE change status on this day", from our own sweep's event log. It is
 * the only record of anything recent, and it cannot reach back before we
 * started watching: 2026-08-26 for PERM, 2026-09-02 for wage requests and
 * LCAs. Nothing can extend it backwards, because DOL returns a case's CURRENT
 * status and never says when it changed.
 *
 * But the published files carry an indexed `decision_date` on every decided
 * case, going back to October 2007 for PERM and the LCAs (their older files'
 * tables) and 2023-10-01 for wage requests. So "what did DOL do on 12 March 2025" IS
 * answerable, in full detail, with the wage and the worksite and the
 * occupation attached.
 *
 * THE TWO DIMENSIONS ARE NEVER SILENTLY MERGED. "Decided on this day" and
 * "changed status on this day" are different questions with different
 * coverage, and a decision is only one of the things the event log records -
 * it also carries RFIs issued, cases put on hold, and appeals opening.
 * Blending them into one undated feed would misstate both. Each is labelled,
 * and `coverageFor` says which one a given date can answer.
 *
 * ## Cost
 *
 * Every row read costs the database time, and a range over the corpus can
 * read millions. Two rules keep this module bounded:
 *
 * **No `COUNT(*)` over a range.** Counting a year of decisions walks every
 * index entry in it, which is millions of rows for one headline number. An
 * exact count runs only for a SINGLE day, where it is at most a few thousand
 * index entries. A range reports what it fetched and says so.
 *
 * **Every fetch is `LIMIT`-capped and ordered by the indexed column.** The
 * index is on `decision_date`, so SQLite delivers rows already in order and
 * stops at the limit. A ten-year range therefore costs the same as a one-day
 * range - as long as the filter itself is indexed, which is what
 * `RANGE_MAX_DAYS_UNINDEXED` guards.
 */

/** One decided case, as the published file records it. */
export interface DecidedCase {
  caseNumber: string;
  program: ChangeProgram;
  /** The outcome DOL recorded. */
  status: string;
  /** ISO date DOL decided it. */
  decidedOn: string;
  /** ISO date DOL received it, when the file carries one. */
  receivedOn: string | null;
  employerName: string | null;
  employerSlug: string | null;
  jobTitle: string | null;
  socCode: string | null;
  socTitle: string | null;
  /** Worksite state. `perm_cases` calls the column `state`. */
  state: string | null;
  /** Offered or prevailing wage, as filed. Annualised is NOT attempted here. */
  wage: number | null;
  /**
   * The period the wage is quoted per: Year, Hour, Week, Bi-Weekly, Month.
   *
   * CARRIED, NOT ASSUMED. An hourly 45 and a yearly 95,000 render identically
   * without it, and DOL files quote both. `perm_cases` has no such column, so
   * PERM rows are null and the page says "as filed" rather than inventing
   * "per year".
   */
  wageUnit: string | null;
  /** The law firm on the filing (all three programs). */
  attorneyName: string | null;
  attorneySlug: string | null;
  /** Worksite city, on every published file. */
  worksiteCity: string | null;
  /** The employer's NAICS code, on every published file. */
  naics: string | null;
  /** Worker's country of citizenship. PERM, DOL's old form only. */
  citizenship: string | null;
  /**
   * PERM: the worker's class of admission when the case was filed (H-1B, L-1).
   * LCA and wage requests: the visa the filing is for. Same column name in DOL's
   * files, different question, and the page says which.
   */
  visaClass: string | null;
  /** Worker's highest education. PERM, DOL's old form only. */
  education: string | null;
}

export interface DecidedFeed {
  range: DateRange;
  cases: DecidedCase[];
  /**
   * Exact per-program totals, or null when the selection is too wide to count
   * without an unbounded read. Null means "more than we listed", never zero.
   */
  totals: Record<ChangeProgram, number> | null;
  /** True when a program's rows were cut at the cap. */
  capped: boolean;
  /** Set when the range was refused for cost, with the reason in words. */
  refused: string | null;
  /**
   * Set when one part of the range was left out of an answer that still serves the rest, with what and why in
   * words: the older LCA files under a filter they check a day at a time, asked beside other programs.
   */
  partial: string | null;
}

/**
 * Rows per program per fetch.
 *
 * Nobody reads past a thousand rows, and the cap is what keeps a wide range
 * from turning into a several-megabyte response. The busiest single day in the
 * published record holds 3,581 LCA decisions, so a day CAN exceed this and the
 * page says when it did.
 */
export const DECIDED_ROW_CAP = 1000;

/**
 * How wide a range may be when a filter cannot ride an index.
 *
 * A wage bound is a comparison, not an equality, and no index leads with it,
 * so SQLite walks the whole date range testing each row. Bounding that walk to
 * a quarter keeps the worst case near a single busy day's cost. Filters that
 * DO have an index - employer, state, occupation, attorney - are unaffected
 * and may span the whole record.
 */
export const RANGE_MAX_DAYS_UNINDEXED = 92;

/**
 * The narrows that live in an optional column, and the column each reads.
 * `citizenship` and `education` exist on PERM rows only; `city` and `naics`
 * on every published file since the Oct 7 2026 backfill; `visa_class` on all. A table that has not gained a column yet (a load
 * still to run) is detected by `tableColumns` and treated as not carrying it.
 */
const OPTIONAL: Record<"city" | "naics" | "citizenship" | "visaClass" | "education", string> = {
  city: "worksite_city",
  naics: "naics",
  citizenship: "citizenship",
  visaClass: "visa_class",
  education: "education",
};

/** Column names differ across the three published tables. One map, not three. */
const PUBLISHED: Record<
  ChangeProgram,
  {
    /** Newest first; PERM's older decisions live in their own table. */
    tables: readonly string[];
    status: string;
    state: string;
    hasWageUnit: boolean;
    /** The visa class the program's rows are limited to, when the file holds others too. */
    visaClass?: string;
    /** Which optional narrows this program can be asked at all. */
    optional: readonly (keyof typeof OPTIONAL)[];
  }
> = {
  perm: {
    tables: ["perm_cases", "perm_cases_history"],
    status: "status",
    state: "state",
    hasWageUnit: false,
    optional: ["city", "naics", "citizenship", "visaClass", "education"],
  },
  pwd: {
    tables: PROGRAM_FILES.pwd.map((f) => f.table),
    status: "case_status",
    state: "worksite_state",
    hasWageUnit: true,
    visaClass: PWD_VISA_CLASS,
    optional: ["city", "naics", "visaClass"],
  },
  lca: {
    // FY2020 on, then DOL's FY2008 to FY2019 files, which load into a table of their own on the LCA database.
    tables: ["lca_cases", "lca_cases_history"],
    status: "case_status",
    state: "worksite_state",
    hasWageUnit: true,
    optional: ["city", "naics", "visaClass"],
  },
  // H-2A, H-2B and CW-1 applications, one table with the visa on each row, then the H-2B and CW-1 wage requests
  // (P-400, P-500), which DOL decides in its prevailing wage file.
  seasonal: {
    tables: PROGRAM_FILES.seasonal.map((f) => f.table),
    status: "case_status",
    state: "worksite_state",
    hasWageUnit: true,
    optional: ["city", "naics", "visaClass"],
  },
};


/**
 * The SQL keeping one table's read to the program's own rows, or "". DOL's prevailing wage file holds the wage
 * request program's numbers (P-100 to P-203) and the seasonal programs' (P-400, P-500), split by one boundary
 * (src/lib/wageRequestRanges.ts). It's a literal, so the partial indexes on the seasonal rows can serve it
 * (`pwd_cases_seasonal_*`, scripts/ingest_flag_disclosure.py): without them, a job or state filter on the seasonal
 * programs walks that filter's wage requests of every program in the range to find the seasonal ones.
 */
function ownRows(program: ChangeProgram, table: string): string {
  const files = program === "pwd" || program === "seasonal" ? PROGRAM_FILES[program] : [];
  const own = files.find((f) => f.table === table)?.own;
  return own ? ` AND ${own()}` : "";
}


/** DOL's FY2008 to FY2019 H-1B files (scripts/ingest_flag_disclosure.py, HISTORY_TABLES). */
const LCA_HISTORY = "lca_cases_history";

/** The older LCA files' last decision day: their newest file is FY2019's, which ends Sep 30 2019. */
export const LCA_HISTORY_DECIDED_LAST = "2019-09-30";

/**
 * Days of the older LCA files a filter may span when it has to be tested row by row there.
 *
 * Those files sit in one big table read on its decision-date index, about 1,400 filings a day and 3,581 on the
 * busiest. Timed on the server next to the live database (Nov 21 2026), a walk over three busy days (5,538 rows)
 * took 1.19 s and one day 0.69 s, so a walk holds to one day. The filters an index serves there (a state, an
 * occupation, a law firm) stop at the row cap and aren't held to this.
 */
export const LCA_HISTORY_SCAN_DAYS = 1;

/** The last decision day each history table holds; a range starting after it never asks the table. */
const HISTORY_LAST: Record<string, string> = {
  perm_cases_history: HISTORY_DECIDED_LAST,
  [LCA_HISTORY]: LCA_HISTORY_DECIDED_LAST,
};

/** The tables a program's range touches, newest first: a range wholly after a history table's last day never asks it. */
function tablesFor(program: ChangeProgram, range: DateRange): string[] {
  const meta = PUBLISHED[program];
  return meta.tables.filter((t) => !(t in HISTORY_LAST) || range.from <= HISTORY_LAST[t]!);
}

/**
 * Whether a narrow is tested row by row on the older LCA table: an employer name (a prefix range, whose index
 * would read every filing the employer ever made to sort a few), a filter no index leads with, or an outcome on
 * its own. A state, an occupation or a law firm leads its own index there, outcome or not.
 */
function walksLcaHistory(n: DecidedNarrow): boolean {
  if (n.employer || !narrowIsIndexed(n)) return true;
  return !!n.status && !n.state && !n.socCode && !n.attorney;
}

/** The part of a range the older LCA table holds, or null. */
function lcaHistoryPart(range: DateRange): DateRange | null {
  if (range.from > LCA_HISTORY_DECIDED_LAST) return null;
  return { from: range.from, to: range.to < LCA_HISTORY_DECIDED_LAST ? range.to : LCA_HISTORY_DECIDED_LAST };
}

/**
 * The index the older LCA table is read on, or "" to let SQLite choose. A walk, and a read with no filter, ride the
 * decision-date index, so the read stops at the row cap or at the few days `LCA_HISTORY_SCAN_DAYS` allows; a
 * state, occupation or law firm has an index of its own there, which the planner takes on the equality.
 */
function historyPin(table: string, n: DecidedNarrow): string {
  if (table !== LCA_HISTORY) return "";
  const any = Object.values(n).some((v) => v !== undefined);
  return walksLcaHistory(n) || !any ? `INDEXED BY ${LCA_HISTORY}_decided ` : "";
}

/**
 * The two windows, measured rather than assumed.
 *
 * ONE AGGREGATE PER STATEMENT, and that is the whole trick. SQLite rewrites a
 * LONE `MIN(x)` or `MAX(x)` over an indexed column into a seek at one end of
 * the index; put BOTH in the same statement and it can no longer do that and
 * scans the whole covering index instead. Measured against production:
 *
 *     SELECT MIN(decision_date), MAX(decision_date) FROM perm_cases
 *       -> SCAN, 373,939 rows read
 *     SELECT MIN(decision_date) FROM perm_cases
 *       -> SEARCH, 1 row read
 *
 * This function asks six tables, so the combined form was reading about 1.45
 * million rows every time the PERM board (`/perm-queue`) regenerated - the exact
 * shape that took this database to 11.6 billion rows read in August. Twelve
 * one-row statements cost twelve rows.
 *
 * An earlier version of this comment asserted the combined form was "a seek at
 * each end, not a scan". It is not, and only an EXPLAIN said so.
 *
 * It is deliberately measured on every regeneration rather than hardcoded: the
 * decided window moves when a quarterly file lands, and a fixed date would
 * silently under-report coverage for months.
 */
export async function getCoverageWindows(): Promise<CoverageWindows> {
  const [decided, observed, historyFrom, lcaHistoryFrom] = await Promise.all([
    Promise.all(
      CHANGE_PROGRAMS.map(async (p) => {
        const table = PUBLISHED[p].tables[0]!;
        const [lo, hi] = await Promise.all([
          rows<{ v: string | null }>(
            `SELECT MIN(decision_date) AS v FROM ${table}`,
          ).catch(beforeFirstLoad([])),
          rows<{ v: string | null }>(
            `SELECT MAX(decision_date) AS v FROM ${table}`,
          ).catch(beforeFirstLoad([])),
        ]);
        return [{ lo: lo[0]?.v ?? null, hi: hi[0]?.v ?? null }];
      }),
    ),
    Promise.all(
      CHANGE_PROGRAMS.map(async (p) => {
        const [lo, hi] = await Promise.all([
          rows<{ v: number | null }>(
            `SELECT MIN(changed_at) AS v FROM ${p}_case_events`,
          ).catch(beforeFirstLoad([])),
          rows<{ v: number | null }>(
            `SELECT MAX(changed_at) AS v FROM ${p}_case_events`,
          ).catch(beforeFirstLoad([])),
        ]);
        return [{ lo: lo[0]?.v ?? null, hi: hi[0]?.v ?? null }];
      }),
    ),
    historyStart(),
    // The older LCA files' first decision: a lone MIN on the decision-date index, one seek.
    rows<{ v: string | null }>(`SELECT MIN(decision_date) AS v FROM ${LCA_HISTORY}`)
      .then((r) => r[0]?.v ?? null)
      .catch(beforeFirstLoad(null)),
  ]);

  // PERM's own window reaches into the history table. Its start comes from the
  // ingest's record (one point read), not from MIN over ~870,000 rows. The
  // LCAs' reaches into their older files' table, from its index.
  const byProgram: Partial<Record<ChangeProgram, DateRange>> = {};
  CHANGE_PROGRAMS.forEach((p, i) => {
    const lo = decided[i]?.[0]?.lo ?? null;
    const hi = decided[i]?.[0]?.hi ?? null;
    const older = p === "perm" ? historyFrom : p === "lca" ? lcaHistoryFrom : null;
    const from = older && (!lo || older < lo) ? older : lo;
    if (from && hi) byProgram[p] = { from, to: hi };
  });

  let dLo: string | null = null;
  let dHi: string | null = null;
  for (const w of Object.values(byProgram)) {
    if (!w) continue;
    if (!dLo || w.from < dLo) dLo = w.from;
    if (!dHi || w.to > dHi) dHi = w.to;
  }

  let oLo: number | null = null;
  let oHi: number | null = null;
  for (const r of observed) {
    const lo = r[0]?.lo == null ? null : Number(r[0].lo);
    const hi = r[0]?.hi == null ? null : Number(r[0].hi);
    if (lo !== null && (oLo === null || lo < oLo)) oLo = lo;
    if (hi !== null && (oHi === null || hi > oHi)) oHi = hi;
  }

  return {
    decided: dLo && dHi ? { from: dLo, to: dHi } : null,
    decidedByProgram: byProgram,
    observed:
      oLo !== null && oHi !== null
        ? {
            from: new Date(oLo).toISOString().slice(0, 10),
            to: new Date(oHi).toISOString().slice(0, 10),
          }
        : null,
  };
}

/**
 * The first day `perm_cases_history` holds rows for, from the history ingest's
 * record in `perm_docs['perm_history']`: the earliest fiscal year it stored
 * case rows for starts the October before. Null when nothing is loaded.
 */
async function historyStart(): Promise<string | null> {
  const r = await rows<{ json: string }>(
    "SELECT json FROM perm_docs WHERE key = 'perm_history'",
  ).catch(beforeFirstLoad([]));
  try {
    const doc = JSON.parse(r[0]?.json ?? "{}") as {
      files?: Record<string, { fy?: number; caseRows?: number }>;
    };
    const years = Object.values(doc.files ?? {})
      .filter((f) => (f.caseRows ?? 0) > 0 && Number.isFinite(f.fy))
      .map((f) => Number(f.fy));
    if (years.length === 0) return null;
    return `${Math.min(...years) - 1}-10-01`;
  } catch {
    return null;
  }
}

/**
 * Build the WHERE tail and its arguments for one program and table.
 *
 * Three answers: a clause; `"refuse"` when a needle can't be served at all (an
 * employer too short for a prefix range), which the caller turns into a 400;
 * and `"skip"` when THIS table can't answer a filter that was asked (a wage
 * request has no citizenship). Skipping returns nothing for that table. The
 * old behaviour ignored the filter instead, and a law-firm filter on the wage
 * requests returned every wage request of the day under the firm's name.
 */
function narrowClause(
  program: ChangeProgram,
  n: DecidedNarrow,
  cols: Set<string>,
): { sql: string; args: unknown[] } | "refuse" | "skip" {
  const meta = PUBLISHED[program];
  const parts: string[] = [];
  const args: unknown[] = [];
  if (meta.visaClass) {
    parts.push("visa_class = ?");
    args.push(meta.visaClass);
  }
  if (n.employer) {
    // A PREFIX RANGE, NOT `LIKE`. LIKE is case-insensitive by default and so
    // cannot use an index on a BINARY-collated column; a range can. `null`
    // means the needle was too short or too long to be served, and the caller
    // turns that into a refusal rather than dropping the filter silently.
    const r = slugRange(n.employer);
    if (!r) return "refuse";
    parts.push("employer_slug >= ? AND employer_slug < ?");
    args.push(r.lo, r.hi);
  }
  if (n.state) {
    parts.push(`${meta.state} = ?`);
    args.push(n.state);
  }
  if (n.socCode) {
    const job = socGroupClause(n.socCode);
    parts.push(job.sql);
    args.push(...job.args);
  }
  if (n.attorney) {
    if (!cols.has("attorney_slug")) return "skip";
    parts.push("attorney_slug = ?");
    args.push(n.attorney);
  }
  if (n.status) {
    parts.push(`${meta.status} = ?`);
    args.push(n.status);
  }
  // Yearly figures, like the wage boxes everywhere else: PERM stores its wage
  // yearly, the other files print the unit the employer pays in.
  const yearly = meta.hasWageUnit ? `(${ANNUAL_WAGE_SQL})` : "wage";
  if (n.minWage !== undefined) {
    parts.push(`${yearly} >= ?`);
    args.push(n.minWage);
  }
  if (n.maxWage !== undefined) {
    parts.push(`${yearly} <= ?`);
    args.push(n.maxWage);
  }
  for (const key of Object.keys(OPTIONAL) as (keyof typeof OPTIONAL)[]) {
    const v = n[key];
    if (v === undefined) continue;
    const col = OPTIONAL[key];
    if (!meta.optional.includes(key) || !cols.has(col)) return "skip";
    if (key === "naics") {
      // Leading digits: "5415" is the whole computer-systems group.
      parts.push("naics LIKE ?");
      args.push(`${v}%`);
    } else {
      parts.push(`${col} = ? COLLATE NOCASE`);
      args.push(v);
    }
  }
  return { sql: parts.length ? ` AND ${parts.join(" AND ")}` : "", args };
}

function selectFor(program: ChangeProgram, table: string, cols: Set<string>, pin = ""): string {
  const meta = PUBLISHED[program];
  const has = (c: string) => (cols.has(c) ? c : `NULL AS ${c}`);
  const unit = meta.hasWageUnit ? "wage_unit" : "NULL AS wage_unit";
  const optional = ["attorney_name", "attorney_slug", ...Object.values(OPTIONAL)]
    .map(has)
    .join(", ");
  return `SELECT case_number, ${meta.status} AS status, decision_date,
                 received_date, employer_name, employer_slug, job_title,
                 soc_code, soc_title, ${meta.state} AS state, wage, ${unit}, ${optional}
            FROM ${table} ${pin}
           WHERE decision_date >= ? AND decision_date <= ?`;
}

/** The days of `range` one table is read for: a history table's read stops at its own last day. */
function rangeIn(table: string, range: DateRange): DateRange {
  const last = HISTORY_LAST[table];
  return last && range.to > last ? { from: range.from, to: last } : range;
}

function toCase(program: ChangeProgram, r: Record<string, unknown>): DecidedCase {
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const str = (v: unknown): string | null => {
    const s = v === null || v === undefined ? "" : String(v).trim();
    return s === "" ? null : s;
  };
  return {
    caseNumber: String(r.case_number ?? ""),
    program,
    status: String(r.status ?? ""),
    decidedOn: String(r.decision_date ?? ""),
    receivedOn: str(r.received_date),
    employerName: str(r.employer_name),
    employerSlug: str(r.employer_slug),
    jobTitle: str(r.job_title),
    socCode: str(r.soc_code),
    socTitle: str(r.soc_title),
    state: str(r.state),
    wage: num(r.wage),
    wageUnit: str(r.wage_unit),
    attorneyName: str(r.attorney_name),
    attorneySlug: str(r.attorney_slug),
    worksiteCity: str(r.worksite_city),
    naics: str(r.naics),
    citizenship: str(r.citizenship),
    visaClass: str(r.visa_class),
    education: str(r.education),
  };
}

/**
 * The decided cases in a date range, across the requested programs.
 *
 * Ordered newest decision first, then by case number so the order is total and
 * a capped page is reproducible rather than arbitrary.
 */
export async function getDecidedFeed(args: {
  range: DateRange;
  programs?: readonly ChangeProgram[];
  narrow?: DecidedNarrow;
  cap?: number;
}): Promise<DecidedFeed> {
  const { range } = args;
  const narrow = args.narrow ?? {};
  const programs = args.programs ?? CHANGE_PROGRAMS;
  const cap = args.cap ?? DECIDED_ROW_CAP;

  if (!isIsoDate(range.from) || !isIsoDate(range.to) || range.to < range.from) {
    return {
      range,
      cases: [],
      totals: null,
      capped: false,
      refused: "That isn't a valid date range.",
      partial: null,
    };
  }

  const span = daysInRange(range);
  if (!narrowIsIndexed(narrow) && span > RANGE_MAX_DAYS_UNINDEXED) {
    return {
      range,
      cases: [],
      totals: null,
      capped: false,
      refused:
        `A wage filter has to be checked on every case in the range, so it's ` +
        `limited to ${RANGE_MAX_DAYS_UNINDEXED} days. This range is ${span}. ` +
        `Narrow the dates, or drop the wage filter.`,
      partial: null,
    };
  }

  // An unservable needle is a REFUSAL, not a dropped filter. Silently ignoring
  // it returns every case in the range under a heading naming one employer,
  // which is worse than an error because it looks like an answer.
  if (narrow.employer && !slugRange(narrow.employer)) {
    return {
      range,
      cases: [],
      totals: null,
      capped: false,
      refused: "That employer name is too short to search. Try two or more characters.",
      partial: null,
    };
  }

  // The older LCA files answer a filter tested row by row a day at a time (LCA_HISTORY_SCAN_DAYS). A wider
  // range there is said in words, never walked past a second or cut silently: refused when only the LCAs are
  // asked, and left out of an answer that serves the other programs, with a note saying so.
  const lcaHistory = programs.includes("lca") ? lcaHistoryPart(range) : null;
  const skipLcaHistory =
    lcaHistory !== null && walksLcaHistory(narrow) && daysInRange(lcaHistory) > LCA_HISTORY_SCAN_DAYS;
  const why =
    `H-1B LCAs decided before October 2019 are in DOL's older files, where this filter is checked a day at a ` +
    `time, so a range reaching them can hold at most ${LCA_HISTORY_SCAN_DAYS === 1 ? "one day" : `${LCA_HISTORY_SCAN_DAYS} days`} of them ` +
    `with it. This one holds ` +
    `${lcaHistory ? daysInRange(lcaHistory) : 0}.`;
  if (skipLcaHistory && programs.every((p) => p === "lca")) {
    return {
      range,
      cases: [],
      totals: null,
      capped: false,
      refused: `${why} Narrow the dates, start them in October 2019 or later, or filter by state, occupation or law firm instead.`,
      partial: null,
    };
  }
  const partial = skipLcaHistory
    ? `H-1B LCAs decided before October 2019 aren't in this answer. ${why} Ask for the LCAs alone with a shorter range to see them.`
    : null;

  // A failed read throws: an empty answer would read as a day DOL decided nothing.
  const fetched = await Promise.all(
    programs.map(async (p) => {
      const perTable = await Promise.all(
        tablesFor(p, range)
          .filter((table) => !(skipLcaHistory && table === LCA_HISTORY))
          .map(async (table) => {
          const cols = await tableColumns(table);
          // An older-files table not made yet holds nothing (PRAGMA names no columns for a missing table).
          if (table === LCA_HISTORY && cols.size === 0) return [] as Record<string, unknown>[];
          const clause = narrowClause(p, narrow, cols);
          if (clause === "refuse" || clause === "skip") return [] as Record<string, unknown>[];
          const { sql, args: nArgs } = clause;
          const days = rangeIn(table, range);
          // cap + 1 so a full page is distinguishable from an exactly-full one.
          return rows<Record<string, unknown>>(
            `${selectFor(p, table, cols, historyPin(table, narrow))}${ownRows(p, table)}${sql}
              ORDER BY decision_date DESC, case_number DESC
              LIMIT ?`,
            [days.from, days.to, ...nArgs, cap + 1],
          );
        }),
      );
      // A program's two tables (PERM's, the LCAs' current and older files, and the seasonal programs' two files)
      // are merged newest first before the cap applies, so the cap cuts the oldest rows of the whole range,
      // never each table's.
      const r = perTable
        .flat()
        .sort((a, b) =>
          String(b.decision_date) === String(a.decision_date)
            ? String(b.case_number).localeCompare(String(a.case_number))
            : String(b.decision_date).localeCompare(String(a.decision_date)),
        );
      return { program: p, r };
    }),
  );

  let capped = false;
  const cases: DecidedCase[] = [];
  for (const { program, r } of fetched) {
    if (r.length > cap) capped = true;
    for (const row of r.slice(0, cap)) cases.push(toCase(program, row));
  }
  cases.sort((a, b) =>
    a.decidedOn === b.decidedOn
      ? b.caseNumber.localeCompare(a.caseNumber)
      : b.decidedOn.localeCompare(a.decidedOn),
  );

  // A wage request or LCA employer that never filed a PERM, and a law firm
  // from an older file, has no page: print those names as text, not 404 links.
  const linked = await keepLinkableSlugs(
    cases,
    (c) => c.attorneySlug,
    (c) => ({ ...c, attorneySlug: null }),
  );

  return {
    range,
    cases: linked,
    totals: span === 1 ? await countDay(range.from, programs, narrow) : null,
    capped,
    refused: null,
    partial,
  };
}

/**
 * Exact per-program totals for ONE day.
 *
 * A single day is at most a few thousand index entries, so this is affordable
 * and the headline figure ("793 PERM decisions on 25 June") is worth being
 * exact. It is deliberately NOT offered for a range: counting a year walks
 * millions of index entries for one number, which is the read pattern that got
 * this database's reads blocked in August.
 */
async function countDay(
  date: string,
  programs: readonly ChangeProgram[],
  narrow: DecidedNarrow,
): Promise<Record<ChangeProgram, number>> {
  const out: Record<ChangeProgram, number> = { perm: 0, pwd: 0, lca: 0, seasonal: 0 };
  await Promise.all(
    programs.map(async (p) => {
      for (const table of tablesFor(p, { from: date, to: date })) {
        const cols = await tableColumns(table);
        if (table === LCA_HISTORY && cols.size === 0) continue;
        const clause = narrowClause(p, narrow, cols);
        if (clause === "refuse" || clause === "skip") continue;
        const { sql, args } = clause;
        const r = await rows<{ n: number }>(
          `SELECT COUNT(*) AS n FROM ${table} ${historyPin(table, narrow)}
            WHERE decision_date >= ? AND decision_date <= ?${ownRows(p, table)}${sql}`,
          [date, date, ...args],
        );
        out[p] += Number(r[0]?.n ?? 0);
      }
    }),
  );
  return out;
}
