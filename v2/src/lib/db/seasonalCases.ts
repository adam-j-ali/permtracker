import "server-only";
import { SEASONAL_NUMBER_RE } from "@/lib/flagCaseNumber";
import { isSeasonalApplication, isSeasonalWageRequest } from "@/lib/seasonalForms";
import { seasonalWageRequestSql } from "@/lib/wageRequestRanges";
import type { ManyRead } from "./caseLookup";
import { one, rows } from "./client";
import { makeFlagProgram, parseDisclosureSummaryDoc, type FlagDisclosureSummary } from "./flagCases";
import { softFail } from "@/lib/softRead";
import { SEASONAL_FINAL_STATUSES } from "@/lib/seasonalStatuses";
import { textOrNull, finiteNumberOrNull } from "@convex/lib/readValues";

/**
 * The temporary-labor programs on DOL's FLAG counter: H-2A applications
 * (`H-300-`, ETA-9142A), H-2B applications (`H-400-`, ETA-9142B) and H-2B
 * prevailing wage requests (`P-400-`), and CW-1 prevailing wage requests
 * (`P-500-`, the Northern Mariana Islands' program). Same endpoint and same serial counter
 * as PERM, PWD and LCA, and the same factory as the PWD and LCA programs.
 *
 * `P-400-` is kept out of the PWD program on purpose: the PWD pages describe
 * the ETA-9141 queue PERM and H-1B wait in, and an H-2B wage request runs
 * through a different one.
 */

/** Must stay identical to PROGRAMS["seasonal"]["final"] in scripts/ingest_pwd_status_direct.py. The set lives in a plain
 * module (src/lib/seasonalStatuses.ts) so the board's rules read it too; this reader re-exports it. */
export { SEASONAL_FINAL_STATUSES };

export const seasonal = makeFlagProgram({
  key: "seasonal",
  table: "seasonal_case_status",
  numberRe: SEASONAL_NUMBER_RE,
  finalStatuses: SEASONAL_FINAL_STATUSES,
  docKey: "seasonal_live_summary",
  discoverySource: "flag.dol.gov/recaptcha/caseStatus (DOL, via lookup)",
  budgetPrefix: "seasonal_discovery_budget_",
  // DOL's quarterly H-2A, H-2B and CW-1 files, in one table (the visa on each
  // row), loaded by scripts/ingest_flag_disclosure.py: the decided record with
  // the wage, the workers and the work period.
  disclosureTable: "seasonal_cases",
  // The H-2B and CW-1 wage requests (P-400, P-500) are decided in DOL's prevailing wage file.
  disclosureExtra: { table: "pwd_cases", own: seasonalWageRequestSql },
});

export const normaliseSeasonalCaseNumber = seasonal.normalise;
export const lookupSeasonalCaseOutcome = seasonal.lookupOutcome;
export const searchSeasonalCases = seasonal.search;
export const getSeasonalSummary = seasonal.getSummary;

export { SEASONAL_FORMS, seasonalForm } from "@/lib/seasonalForms";

/**
 * DOL's published record of one seasonal case: its quarterly file's row.
 *
 * The H-2A, H-2B and CW-1 applications (`H-300-`, `H-400-`, `C-500-`) are in
 * `seasonal_cases`, with the workers and the work period; the H-2B and CW-1
 * wage requests (`P-400-`, `P-500-`) are in DOL's prevailing wage file
 * (`pwd_cases`), which has the wage and neither of those. A job order
 * (`JO-A-300-`) has no published file. Null when the case is not published or
 * the table is not there.
 */
export interface SeasonalRecord {
  caseNumber: string;
  status: string;
  receivedDate: string | null;
  decisionDate: string | null;
  employerName: string | null;
  employerSlug: string | null;
  jobTitle: string | null;
  socCode: string | null;
  socTitle: string | null;
  /** The employer's industry, as DOL's file prints its NAICS code. */
  naics: string | null;
  wage: number | null;
  wageUnit: string | null;
  workers: number | null;
  workersCertified: number | null;
  beginDate: string | null;
  endDate: string | null;
  worksiteCity: string | null;
  worksiteCounty: string | null;
  worksiteState: string | null;
  attorneyName: string | null;
  attorneySlug: string | null;
  visaClass: string | null;
  sourceFile: string | null;
}

type RecordRow = Record<string, string | number | null>;

const BASE_COLS =
  "case_number, case_status, received_date, decision_date, employer_name, employer_slug, job_title, " +
  "soc_code, soc_title, naics, wage, wage_unit, worksite_city, worksite_state, attorney_name, attorney_slug, " +
  "visa_class, source_file";

const APPLICATION_COLS = `${BASE_COLS}, workers, workers_certified, begin_date, end_date, worksite_county`;

const toSeasonalRecord = (r: RecordRow): SeasonalRecord => ({
  caseNumber: String(r.case_number),
  status: String(r.case_status ?? ""),
  receivedDate: textOrNull(r.received_date),
  decisionDate: textOrNull(r.decision_date),
  employerName: textOrNull(r.employer_name),
  employerSlug: textOrNull(r.employer_slug),
  jobTitle: textOrNull(r.job_title),
  socCode: textOrNull(r.soc_code),
  socTitle: textOrNull(r.soc_title),
  naics: textOrNull(r.naics),
  wage: finiteNumberOrNull(r.wage),
  wageUnit: textOrNull(r.wage_unit),
  workers: finiteNumberOrNull(r.workers),
  workersCertified: finiteNumberOrNull(r.workers_certified),
  beginDate: textOrNull(r.begin_date),
  endDate: textOrNull(r.end_date),
  worksiteCity: textOrNull(r.worksite_city),
  worksiteCounty: textOrNull(r.worksite_county),
  worksiteState: textOrNull(r.worksite_state),
  attorneyName: textOrNull(r.attorney_name),
  attorneySlug: textOrNull(r.attorney_slug),
  visaClass: textOrNull(r.visa_class),
  sourceFile: textOrNull(r.source_file),
});

/** One published record, or null when the file has none. A failed read throws: it is never "none". */
export async function lookupSeasonalRecord(caseNumber: string): Promise<SeasonalRecord | null> {
  const cn = normaliseSeasonalCaseNumber(caseNumber);
  if (!cn) return null;
  const application = isSeasonalApplication(cn);
  const wageRequest = isSeasonalWageRequest(cn);
  if (!application && !wageRequest) return null;
  const r = application
    ? await one<RecordRow>(`SELECT ${APPLICATION_COLS} FROM seasonal_cases WHERE case_number = ?`, [cn])
    : await one<RecordRow>(`SELECT ${BASE_COLS} FROM pwd_cases WHERE case_number = ?`, [cn]);
  return r ? toSeasonalRecord(r) : null;
}

/**
 * The job as DOL accepted it, from SeasonalJobs.dol.gov's daily feed
 * (`seasonal_postings`, scripts/ingest_seasonal_jobs.py): what the live
 * status never says (the wage, the workers, the period, where), for an H-2A
 * or H-2B application or an H-2A job order DOL has accepted. Null when the
 * case was never in the feed (the feed began Feb 25 2024).
 */
export interface SeasonalPosting {
  caseNumber: string;
  feed: string;
  employerName: string | null;
  /** Where the employer is, which its published file's row doesn't keep. */
  employerCity: string | null;
  employerState: string | null;
  jobTitle: string | null;
  socCode: string | null;
  socTitle: string | null;
  naics: string | null;
  workers: number | null;
  workersForeign: number | null;
  beginDate: string | null;
  endDate: string | null;
  wage: number | null;
  wageUnit: string | null;
  worksiteCity: string | null;
  worksiteCounty: string | null;
  worksiteState: string | null;
  jobOrderNumber: string | null;
  pwdNumber: string | null;
  submittedDate: string | null;
  acceptedDate: string | null;
}

const POSTING_COLS =
  "case_number, feed, employer_name, employer_city, employer_state, job_title, soc_code, soc_title, naics, " +
  "workers, workers_foreign, begin_date, end_date, wage, wage_unit, " +
  "worksite_city, worksite_county, worksite_state, job_order_number, pwd_number, submitted_date, accepted_date";
const POSTED_RE = /^(?:H-300|H-400|JO-A-300)-/;

const toSeasonalPosting = (r: RecordRow): SeasonalPosting => ({
  caseNumber: String(r.case_number),
  feed: String(r.feed ?? ""),
  employerName: textOrNull(r.employer_name),
  employerCity: textOrNull(r.employer_city),
  employerState: textOrNull(r.employer_state),
  jobTitle: textOrNull(r.job_title),
  socCode: textOrNull(r.soc_code),
  socTitle: textOrNull(r.soc_title),
  naics: textOrNull(r.naics),
  workers: finiteNumberOrNull(r.workers),
  workersForeign: finiteNumberOrNull(r.workers_foreign),
  beginDate: textOrNull(r.begin_date),
  endDate: textOrNull(r.end_date),
  wage: finiteNumberOrNull(r.wage),
  wageUnit: textOrNull(r.wage_unit),
  worksiteCity: textOrNull(r.worksite_city),
  worksiteCounty: textOrNull(r.worksite_county),
  worksiteState: textOrNull(r.worksite_state),
  jobOrderNumber: textOrNull(r.job_order_number),
  pwdNumber: textOrNull(r.pwd_number),
  submittedDate: textOrNull(r.submitted_date),
  acceptedDate: textOrNull(r.accepted_date),
});

/** One accepted job, or null when the feed never had it. A failed read throws: it is never "none". */
export async function lookupSeasonalPosting(caseNumber: string): Promise<SeasonalPosting | null> {
  const cn = normaliseSeasonalCaseNumber(caseNumber);
  if (!cn || !POSTED_RE.test(cn)) return null;
  const r = await one<RecordRow>(
    `SELECT ${POSTING_COLS} FROM seasonal_postings WHERE case_number = ?`,
    [cn],
  );
  return r ? toSeasonalPosting(r) : null;
}

/** One read of a table for the numbers in a short list it can hold. */
async function readList<T extends { caseNumber: string }>(cols: string, table: string, numbers: readonly string[], shape: (r: RecordRow) => T, out: ManyRead<T>) {
  if (numbers.length === 0) return;
  try {
    const got = await rows<RecordRow>(`SELECT ${cols} FROM ${table} WHERE case_number IN (${numbers.map(() => "?").join(", ")})`, [...numbers]);
    for (const r of got.map(shape)) out.found.set(r.caseNumber, r);
  } catch (err) {
    console.error(`[seasonalCases] ${table} not read for a list:`, err instanceof Error ? err.message : err);
    for (const n of numbers) out.failed.add(n);
  }
}

/** `lookupSeasonalRecord` for a short list of normalised numbers. A failed read is named, not read as "none". */
export async function lookupSeasonalRecords(numbers: readonly string[]): Promise<ManyRead<SeasonalRecord>> {
  const out: ManyRead<SeasonalRecord> = { found: new Map(), failed: new Set() };
  await Promise.all([
    readList(APPLICATION_COLS, "seasonal_cases", numbers.filter(isSeasonalApplication), toSeasonalRecord, out),
    readList(BASE_COLS, "pwd_cases", numbers.filter(isSeasonalWageRequest), toSeasonalRecord, out),
  ]);
  return out;
}

/** `lookupSeasonalPosting` for a short list of normalised numbers, the same way. */
export async function lookupSeasonalPostings(numbers: readonly string[]): Promise<ManyRead<SeasonalPosting>> {
  const out: ManyRead<SeasonalPosting> = { found: new Map(), failed: new Set() };
  await readList(POSTING_COLS, "seasonal_postings", numbers.filter((n) => POSTED_RE.test(n)), toSeasonalPosting, out);
  return out;
}

/** An H-2A application and the job order DOL accepted it on. */
export interface JobOrderMatch {
  jobOrder: string;
  application: string;
}

/**
 * The match DOL's SeasonalJobs feed gives a number: an H-2A application's job order, or the application a job order went
 * on to. Null when the feed holds none, which isn't proof there's none (a job order waits for its application, and the
 * feed began Feb 25 2024). A read that fails throws: "no match" is said only from an answer.
 */
export async function jobOrderMatch(caseNumber: string): Promise<JobOrderMatch | null> {
  const cn = normaliseSeasonalCaseNumber(caseNumber);
  if (!cn || !/^(?:H-300|JO-A-300)-/.test(cn)) return null;
  const own = await one<RecordRow>("SELECT employer_slug, job_order_number FROM seasonal_postings WHERE case_number = ?", [cn]);
  if (cn.startsWith("H-300-")) {
    const jobOrder = textOrNull(own?.job_order_number);
    return jobOrder ? { jobOrder, application: cn } : null;
  }
  // Read through the employer's own rows (seasonal_postings_emp), since the job order's number has no index.
  const slug = textOrNull(own?.employer_slug);
  if (!slug) return null;
  const app = await one<RecordRow>(
    "SELECT case_number FROM seasonal_postings WHERE employer_slug = ? AND job_order_number = ? AND case_number LIKE 'H-300-%' ORDER BY accepted_date DESC LIMIT 1",
    [slug, cn],
  );
  const application = textOrNull(app?.case_number);
  return application ? { jobOrder: cn, application } : null;
}

/**
 * What DOL's quarterly H-2A, H-2B and CW-1 files hold, one summary per visa:
 * the ingest writes `flag_disclosure_summary_<program>` after every load,
 * each counting only its own visa's rows in the shared table. A visa whose
 * file isn't loaded is simply absent.
 */
export async function getSeasonalPublishedSummary(): Promise<
  { visa: "H-2A" | "H-2B" | "CW-1"; summary: FlagDisclosureSummary }[]
> {
  const keys = [
    ["H-2A", "flag_disclosure_summary_h2a"],
    ["H-2B", "flag_disclosure_summary_h2b"],
    ["CW-1", "flag_disclosure_summary_cw1"],
  ] as const;
  const found = await Promise.all(
    keys.map(async ([visa, key]) => {
      const r = await one<{ json: string; computed_at: number }>(
        "SELECT json, computed_at FROM perm_docs WHERE key = ?",
        [key],
      ).catch(softFail("seasonalCases.one", null));
      const summary = r ? parseDisclosureSummaryDoc(String(r.json), Number(r.computed_at)) : null;
      return summary && summary.rows > 0 ? { visa, summary } : null;
    }),
  );
  return found.filter((x): x is { visa: "H-2A" | "H-2B" | "CW-1"; summary: FlagDisclosureSummary } => !!x);
}
