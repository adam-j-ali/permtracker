import "server-only";
import { cache } from "react";
import { MS_PER_DAY, easternDay } from "@/lib/time";
import { stampDay } from "@/lib/statusDates";
import { exec, one, rows, rowsPaged } from "./client";
import { mergeDisclosureSummaries } from "@/lib/disclosureSummary";
import { slugify } from "@/lib/entitySlug";
import { parseCaseNumber } from "@/lib/permCaseNumber";
import { flagFilingDay } from "@convex/lib/filingDay";
import { LIVE_SEARCH_MAX, narrowingClauses } from "./cases";
import { askDol, logBudgetRefusal, underDailyBudget, type DiscoveryMiss } from "./caseDiscovery";
import type { ManyRead } from "./caseLookup";
import { withFirmPages } from "./entityLinks";
import { laterDate } from "./sweepCoverage";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";
import { isNonNegativeInt } from "@convex/lib/readValues";

/**
 * One read layer for every non-PERM program DOL's case-status endpoint
 * serves: prevailing wage requests (`P-`) and labor condition applications
 * (`I-`). Each program is a table with the same columns, a prefix rule, a
 * final-status set and a summary doc; `makeFlagProgram` builds the lookup,
 * discovery, search, list and summary readers from that description, so
 * the two programs cannot drift apart in the predicate that matters.
 *
 * Why not one table with a program column: the PERM tables feed the queue
 * census, the review-stage pages, the RFI funnel and the alert sweep, all
 * written against a PERM status vocabulary; ten P-/I- rows had leaked into
 * them through the web lookup before any of this existed. Separate tables
 * keep every PERM invariant true by construction. The Python side is
 * `scripts/ingest_pwd_status_direct.py`, whose PROGRAMS dict this mirrors;
 * the final-status sets are pinned against it by tests.
 */

export interface FlagProgramConfig {
  /** Short key, also the summary doc's prefix: `pwd`, `lca`. */
  key: string;
  table: string;
  /** Anchored regex for a tidied number, e.g. /^P-\d{3}-\d{5}-\d+$/. */
  numberRe: RegExp;
  finalStatuses: ReadonlySet<string>;
  /** perm_docs key written by the ingest. */
  docKey: string;
  /** Source stamp for a case recorded by a visitor's lookup. */
  discoverySource: string;
  /** perm_docs counter prefix for the daily discovery budget. */
  budgetPrefix: string;
  /** When set, every list and search filters `visa_type` to it by default. */
  defaultVisaType?: string;
  /**
   * DOL's quarterly disclosure table for the program (`pwd_cases`,
   * `lca_cases`), loaded by scripts/ingest_flag_disclosure.py. Decided cases
   * only, with what the live endpoint never says: the wage. Absent when the
   * program has no such file.
   */
  disclosureTable?: string;
  /**
   * The program's older files, in a table of their own (`lca_cases_history`: DOL's FY2008 to FY2019 H-1B
   * files). A case number missing from `disclosureTable` is looked for here, and an employer search with room
   * left under its limit takes the rest from here, newest first. Absent when the program has none.
   */
  disclosureHistoryTable?: string;
  /** perm_docs key of the ingest's summary (rows, date span, files). */
  disclosureDocKey?: string;
  /** `visa_class` value that means "this program's PERM half" in the file. */
  defaultVisaClass?: string;
  /**
   * An index on the disclosure table's (received_date, employer_slug), read
   * newest-first when a name reaches more than `BROAD_NAME_ROWS` filings.
   * Only `lca_cases` has one: it's the table big enough to need it.
   */
  disclosureByDateIndex?: string;
  /**
   * An index on the disclosure table's (employer_slug, received_date, job_title), read when a name search carries
   * a job title: it tests the title without opening each filing. Only `lca_cases` has one.
   */
  disclosureByTitleIndex?: string;
  /**
   * The same title index on the older files' table (`disclosureHistoryTable`), read when a job title narrows the
   * search. Without it the older files fill the list on the employer index alone, opening every old filing under
   * the name to test its title. While it isn't built, the read falls back to the employer index.
   */
  disclosureHistoryByTitleIndex?: string;
  /**
   * The indexes of the live and the published table on (employer_slug, the kind of request, the filing day, the case
   * number), read for an employer's own spellings when the kind is asked for: in order as they stand, and a filer with
   * thousands of another kind isn't walked to find five of this one. Only the wage requests' tables have them.
   */
  byKindIndex?: { live: string; disclosed: string };
  /**
   * The rows of `disclosureTable` that are this program's own, as SQL, when the file holds another program's too:
   * DOL's prevailing wage file holds the H-2B and CW-1 wage requests, which are the seasonal programs'
   * (src/lib/wageRequestRanges.ts). Applied to every search of the file.
   */
  disclosureOwn?: (alias?: string) => string;
  /**
   * Another file that holds some of this program's decided rows, with the SQL naming them: the seasonal programs'
   * H-2B and CW-1 wage requests are in DOL's prevailing wage file. Read by number when `disclosureTable` misses, and
   * merged newest first into an employer search.
   */
  disclosureExtra?: { table: string; own: (alias?: string) => string };
}

/**
 * Past this many filings under a name, the published-file search reads
 * newest-first on `disclosureByDateIndex` and stops at its limit, instead of
 * fetching and sorting every filing under the name.
 *
 * MEASURED on lca_cases (3.75 million LCAs, Oct 27 2026). Typing "Am" reached
 * 168,861 LCAs and the sort ran 40 s, past the 20-second deadline (Sentry 59);
 * newest-first answered in 0.6 s. Newest-first already won at 2,213 filings
 * (0.4 s against 1.5) and lost on a small old employer (23 filings: 7.8 s
 * against 0.4, because it walks back to them), so a name is counted first,
 * from the name index alone (about 0.1 s), and the read picked from that.
 */
export const BROAD_NAME_ROWS = 1000;

/** One row of DOL's quarterly disclosure file: the decided record, wage included. */
export interface FlagDisclosedRow {
  caseNumber: string;
  status: string;
  receivedDate: string | null;
  decisionDate: string | null;
  employerName: string | null;
  employerSlug: string | null;
  jobTitle: string | null;
  socCode: string | null;
  socTitle: string | null;
  wage: number | null;
  wageUnit: string | null;
  worksiteState: string | null;
  visaClass: string | null;
  fiscalYear: number | null;
  /** The representing law firm. DOL publishes it for all three programs. */
  attorneyName: string | null;
  attorneySlug: string | null;
  /** The employer's NAICS code and the primary worksite city, as DOL's file prints them. */
  naics: string | null;
  worksiteCity: string | null;
}

export interface DisclosedDbRow {
  case_number: string;
  case_status: string;
  received_date: string | null;
  decision_date: string | null;
  employer_name: string | null;
  employer_slug: string | null;
  job_title: string | null;
  soc_code: string | null;
  soc_title: string | null;
  wage: number | string | null;
  wage_unit: string | null;
  worksite_state: string | null;
  visa_class: string | null;
  fiscal_year: number | string | null;
  attorney_name: string | null;
  attorney_slug: string | null;
  naics: string | null;
  worksite_city: string | null;
}

export const DISCLOSED_COLS =
  "case_number, case_status, received_date, decision_date, employer_name, employer_slug, " +
  "job_title, soc_code, soc_title, wage, wage_unit, worksite_state, visa_class, fiscal_year, " +
  // SELECTED, or the firm is null on every row no matter what the table holds.
  // A firm search returned 44 correct wage requests with an empty law-firm
  // column because these two were missing here: the WHERE clause found them and
  // the SELECT never fetched them.
  "attorney_name, attorney_slug, " +
  // Every published file carries both since the Oct 7 2026 backfill (the PW,
  // LCA, H-2A, H-2B and CW-1 layouts all print them); the case search filters
  // on them and its CSV prints them.
  "naics, worksite_city";

const num = (v: number | string | null): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export const toDisclosed = (r: DisclosedDbRow): FlagDisclosedRow => ({
  caseNumber: r.case_number,
  status: r.case_status,
  receivedDate: r.received_date,
  decisionDate: r.decision_date,
  employerName: r.employer_name,
  employerSlug: r.employer_slug,
  jobTitle: r.job_title,
  socCode: r.soc_code,
  socTitle: r.soc_title,
  wage: num(r.wage),
  wageUnit: r.wage_unit,
  worksiteState: r.worksite_state,
  visaClass: r.visa_class,
  fiscalYear: num(r.fiscal_year),
  attorneyName: r.attorney_name,
  attorneySlug: r.attorney_slug,
  naics: r.naics ?? null,
  worksiteCity: r.worksite_city ?? null,
});

export interface FlagDisclosureSummary {
  rows: number;
  earliestReceived: string | null;
  latestDecision: string | null;
  files: Record<string, number>;
  computedAt: number;
}

/**
 * The ingest's summary doc. No age cutoff, unlike the live summary: the
 * file is quarterly and a count of it stays true until the next load
 * replaces it. Shape is still checked, so a half-written doc reads as absent.
 */
export function parseDisclosureSummaryDoc(json: string, computedAt: number): FlagDisclosureSummary | null {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  if (!d || typeof d !== "object") return null;
  const o = d as Record<string, unknown>;
  if (!isNonNegativeInt(o.rows) || !isCountMap(o.files ?? {})) return null;
  const date = (v: unknown): string | null =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  return {
    rows: o.rows,
    earliestReceived: date(o.earliestReceived),
    latestDecision: date(o.latestDecision),
    files: (o.files as Record<string, number> | undefined) ?? {},
    computedAt: Number.isFinite(computedAt) ? computedAt : 0,
  };
}

/**
 * The half-open slug range for an employer-name prefix, or null when the
 * text slugs to nothing searchable. Shared by the live and disclosed
 * searches so the two halves answer the same needle.
 */
export function slugRange(text: string): { lo: string; hi: string } | null {
  if (text.length > SEARCH_TEXT_MAX) return null;
  const needle = slugify(text.trim());
  if (needle.length < 2) return null;
  const hi = needle.slice(0, -1) + String.fromCharCode(needle.charCodeAt(needle.length - 1) + 1);
  return { lo: needle, hi };
}

/** The employer condition a search reads: the employer's own spellings when given, else the typed name's prefix. */
export function employerScope(args: Pick<SearchFlagArgs, "text" | "match">): { where: string; args: string[] } | null {
  if (args.match) return args.match;
  const range = slugRange(args.text);
  return range ? { where: "employer_slug >= ? AND employer_slug < ?", args: [range.lo, range.hi] } : null;
}

/** Past this many spellings one read over them all is asked for instead: SQLite joins at most 500 reads in one. */
const MAX_ARMS = 60;
/** Whether a scope is a list of spellings (slugListMatch, employerSlugs.ts), each read on its own. */
const readBySlug = (scope: { where: string; args: string[] }): boolean =>
  scope.where === `employer_slug IN (${scope.args.map(() => "?").join(", ")})` && scope.args.length > 0 && new Set(scope.args).size <= MAX_ARMS;

/**
 * The newest `take` rows under one employer, as SQL. The employer index holds each spelling's rows in date order, but
 * not the spellings' together: asked for a list of them, SQLite opened every row under every spelling and sorted them
 * to keep five (a big filer's page read 10,000 wage requests in 1.6 s, and 7,500 live ones in 0.7 s, on Dec 23 2026).
 * So each spelling is read on its own, newest first, stopping at the limit, and the few rows left are put in order.
 */
export function newestRowsSql(read: {
  cols: string;
  table: string;
  index: string;
  date: "filing_date" | "received_date";
  scope: { where: string; args: string[] };
  conds: readonly string[];
  params: readonly (string | number)[];
  take: number;
}): { sql: string; args: (string | number)[] } {
  const { scope, params, take } = read;
  const from = `SELECT ${read.cols} FROM ${read.table} INDEXED BY ${read.index} `;
  const order = `ORDER BY ${read.date} DESC, case_number DESC LIMIT ?`;
  const slugs = [...new Set(scope.args)];
  if (!readBySlug(scope)) {
    return { sql: `${from}WHERE ${[scope.where, ...read.conds].join(" AND ")} ${order}`, args: [...scope.args, ...params, take] };
  }
  const one = `${from}WHERE ${["employer_slug = ?", ...read.conds].join(" AND ")} ${order}`;
  if (slugs.length === 1) return { sql: one, args: [slugs[0]!, ...params, take] };
  return {
    sql: `${slugs.map(() => `SELECT * FROM (${one})`).join(" UNION ALL ")} ${order}`,
    args: [...slugs.flatMap((s) => [s, ...params, take]), take],
  };
}

export interface FlagCaseRow {
  caseNumber: string;
  filingDate: string | null;
  status: string;
  isFinal: boolean;
  employerName: string | null;
  employerSlug: string | null;
  jobTitle: string | null;
  visaType: string | null;
  submittedDate: string | null;
  firstSeenAt: string | null;
  /** When DOL was last asked about it: a pending row by the newest sweep, a decided one when it was seen decided. */
  lastCheckedAt: string | null;
  /** When its status last changed: the row is written only on a change, so this is its stored stamp. */
  statusSince: string | null;
  /** The status hasn't changed since the case was first seen, so it held it on that day or earlier. */
  sinceFirstSeen: boolean;
}

export interface FlagDbRow {
  case_number: string;
  filing_date: string | null;
  current_status: string;
  is_final: number | string;
  employer_name: string | null;
  employer_slug: string | null;
  job_title: string | null;
  visa_type: string | null;
  submitted_date: string | null;
  first_seen_at: string | null;
  last_checked_at: string | null;
}

export const FLAG_COLS =
  "case_number, filing_date, current_status, is_final, employer_name, employer_slug, " +
  "job_title, visa_type, submitted_date, first_seen_at, last_checked_at";

export const toFlagRow = (r: FlagDbRow): FlagCaseRow => ({
  caseNumber: r.case_number,
  filingDate: flagFilingDay(r.case_number, r.submitted_date, r.filing_date),
  status: r.current_status,
  // libSQL may hand an integer back as a string; Boolean("0") is true.
  isFinal: Number(r.is_final) === 1,
  employerName: r.employer_name,
  employerSlug: r.employer_slug,
  jobTitle: r.job_title,
  visaType: r.visa_type,
  submittedDate: r.submitted_date,
  firstSeenAt: r.first_seen_at,
  lastCheckedAt: r.last_checked_at,
  statusSince: r.last_checked_at,
  sinceFirstSeen: Boolean(r.first_seen_at && r.last_checked_at && stampDay(r.last_checked_at)! <= stampDay(r.first_seen_at)!),
});

export type FlagVisaScope = "default" | "all";
export type FlagKind = "pending" | "decided" | "all";
export const FLAG_KINDS = ["pending", "decided", "all"] as const;
export function isFlagKind(v: string): v is FlagKind {
  return (FLAG_KINDS as readonly string[]).includes(v);
}

export interface SearchFlagArgs {
  text: string;
  /**
   * One employer's own spellings (`employerMatch` in employerSlugs.ts). When
   * given it replaces the name-prefix range, so an employer page lists that
   * employer's filings and not every name that starts the same way.
   */
  match?: { where: string; args: string[] } | null;
  title?: string;
  from?: string;
  to?: string;
  limit?: number;
  visa?: FlagVisaScope;
}

export interface ListFlagArgs {
  kind: FlagKind;
  month?: string | null;
  order?: "newest" | "oldest";
  numItems?: number;
  cursor?: string | null;
  visa?: FlagVisaScope;
}

export interface FlagListPage {
  rows: FlagCaseRow[];
  isDone: boolean;
  continueCursor: string;
  kind: FlagKind;
  month: string | null;
}

export const FLAG_DEFAULT_ITEMS = 50;
/** The largest page: what the tables' rows-per-page choice offers at most (LIST_SIZE_OPTIONS, 100); it was 200. */
export const FLAG_MAX_ITEMS = 100;

export interface FlagMonth {
  month: string;
  total: number;
  pending: number;
  decided: number;
}

export interface FlagSummary {
  total: number;
  pending: number;
  decided: number;
  byStatus: Record<string, number>;
  byVisaType: Record<string, number>;
  /** Cases per number prefix (`H-300`, `I-200`); empty on a doc written before the field existed. */
  byPrefix: Record<string, number>;
  /** Still-pending cases per number prefix; empty when the doc predates it. */
  pendingByPrefix: Record<string, number>;
  byMonth: FlagMonth[];
  /**
   * The wage-request summary's PERM requests alone (P-100, PERM or no visa recorded), with each month's open requests
   * by DOL's status. The pages about PERM wage requests count these; absent on a doc written before the field.
   */
  perm?: FlagPermBlock;
  /**
   * The seasonal summary's open filings: form ("H-300"), then the filing's fiscal year ("2027", or "none"), then DOL's
   * status, to a count. Absent on a doc written before the field.
   */
  openByForm?: OpenByForm;
  asOf: string | null;
  computedAt: number;
}

export type OpenByForm = Record<string, Record<string, Record<string, number>>>;

export interface FlagPermBlock {
  total: number;
  pending: number;
  decided: number;
  byMonth: FlagMonth[];
  /** "2026-07" to {"IN PROCESS": 53, "RFI ISSUED": 111, ...}: open requests only. */
  openByMonth: Record<string, Record<string, number>>;
  /** The same for finished requests: issued, withdrawn, denied or returned. Absent on a doc written before the field. */
  closedByMonth?: Record<string, Record<string, number>>;
}

/** The PERM block, or undefined when it's missing or any part of it is malformed. */
function parsePermBlock(v: unknown): FlagPermBlock | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (!isNonNegativeInt(o.total) || !isNonNegativeInt(o.pending) || !isNonNegativeInt(o.decided) || !Array.isArray(o.byMonth)) return undefined;
  const byMonth: FlagMonth[] = [];
  for (const m of o.byMonth) {
    const r = m as Record<string, unknown>;
    if (!r || typeof r.month !== "string" || !isNonNegativeInt(r.total) || !isNonNegativeInt(r.pending) || !isNonNegativeInt(r.decided)) return undefined;
    byMonth.push({ month: r.month, total: r.total, pending: r.pending, decided: r.decided });
  }
  const open = o.openByMonth;
  if (!open || typeof open !== "object") return undefined;
  const openByMonth: Record<string, Record<string, number>> = {};
  for (const [month, counts] of Object.entries(open as Record<string, unknown>)) {
    if (!isCountMap(counts)) return undefined;
    openByMonth[month] = counts;
  }
  const closed = o.closedByMonth;
  let closedByMonth: Record<string, Record<string, number>> | undefined;
  if (closed && typeof closed === "object") {
    const read = Object.entries(closed as Record<string, unknown>);
    if (read.every(([, counts]) => isCountMap(counts))) closedByMonth = Object.fromEntries(read) as Record<string, Record<string, number>>;
  }
  return { total: o.total, pending: o.pending, decided: o.decided, byMonth, openByMonth, ...(closedByMonth ? { closedByMonth } : {}) };
}

/** The open filings by form, year and status, or undefined when missing or any part is malformed. */
function parseOpenByForm(v: unknown): OpenByForm | undefined {
  if (!v || typeof v !== "object") return undefined;
  const whole = Object.values(v).every((years) => !!years && typeof years === "object" && Object.values(years).every(isCountMap));
  return whole ? (v as OpenByForm) : undefined;
}

/** A doc older than eight days is absent: a stale "live" count is the misleading case. */
const MAX_AGE_MS = 8 * MS_PER_DAY;
const isCountMap = (v: unknown): v is Record<string, number> =>
  !!v && typeof v === "object" && Object.values(v as object).every(isNonNegativeInt);

/**
 * The summary's day. The sweeps stamp the instant they wrote it, in UTC ("2026-12-03T00:10:00Z"), and pages print its
 * day; after 7 PM Eastern the UTC date is tomorrow's, so the day is the Eastern day of that instant. A day stays a day.
 */
function summaryDay(v: unknown): string | null {
  if (typeof v !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const at = Date.parse(v);
  return /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(at) ? easternDay(at) : null;
}

export function parseFlagSummaryDoc(json: string, computedAt: number, now: number): FlagSummary | null {
  if (!Number.isFinite(computedAt) || now - computedAt > MAX_AGE_MS) return null;
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  if (!d || typeof d !== "object") return null;
  const o = d as Record<string, unknown>;
  if (!isNonNegativeInt(o.total) || !isNonNegativeInt(o.pending) || !isNonNegativeInt(o.decided)) return null;
  if (!isCountMap(o.byStatus) || !Array.isArray(o.byMonth)) return null;
  const byMonth: FlagMonth[] = [];
  for (const m of o.byMonth) {
    const r = m as Record<string, unknown>;
    if (!r || typeof r.month !== "string" || !isNonNegativeInt(r.total) || !isNonNegativeInt(r.pending) || !isNonNegativeInt(r.decided)) {
      return null;
    }
    byMonth.push({ month: r.month, total: r.total, pending: r.pending, decided: r.decided });
  }
  return {
    total: o.total,
    pending: o.pending,
    decided: o.decided,
    byStatus: o.byStatus,
    byVisaType: isCountMap(o.byVisaType) ? o.byVisaType : {},
    byPrefix: isCountMap(o.byPrefix) ? o.byPrefix : {},
    pendingByPrefix: isCountMap(o.pendingByPrefix) ? o.pendingByPrefix : {},
    byMonth,
    ...(parsePermBlock(o.perm) ? { perm: parsePermBlock(o.perm) } : {}),
    ...(parseOpenByForm(o.openByForm) ? { openByForm: parseOpenByForm(o.openByForm) } : {}),
    asOf: summaryDay(o.asOf),
    computedAt,
  };
}

export interface FlagProgram {
  config: FlagProgramConfig;
  normalise: (input: string) => string | null;
  isNumber: (input: string) => boolean;
  /** `discover: false` returns the stored live row or null, never asking DOL. */
  lookup: (input: string, opts?: { discover?: boolean }) => Promise<FlagCaseRow | null>;
  /** As `lookup`, and when there is no row, why DOL could not settle it. */
  lookupOutcome: (
    input: string,
    opts?: { discover?: boolean },
  ) => Promise<{ row: FlagCaseRow | null; dolMiss: DiscoveryMiss | null }>;
  discover: (caseNumber: string, f?: typeof fetch, now?: Date) => Promise<FlagCaseRow | null>;
  discoverOutcome: (
    caseNumber: string,
    f?: typeof fetch,
    now?: Date,
  ) => Promise<{ row: FlagCaseRow | null; miss: DiscoveryMiss | null }>;
  search: (args: SearchFlagArgs) => Promise<FlagCaseRow[]>;
  list: (args: ListFlagArgs) => Promise<FlagListPage>;
  getSummary: () => Promise<FlagSummary | null>;
  /** DOL's decided record from the quarterly file, or null (no file, or not in it). */
  lookupDisclosed: (input: string) => Promise<FlagDisclosedRow | null>;
  /** `lookup` without asking DOL, for a short list of normalised numbers in one read. */
  lookupMany: (numbers: readonly string[]) => Promise<ManyRead<FlagCaseRow>>;
  /** `lookupDisclosed` for a short list of normalised numbers, each table read once. */
  lookupDisclosedMany: (numbers: readonly string[]) => Promise<ManyRead<FlagDisclosedRow>>;
  /** Decided cases under an employer prefix, newest received first. Empty without a file. */
  searchDisclosed: (args: SearchFlagArgs) => Promise<FlagDisclosedRow[]>;
  getDisclosureSummary: () => Promise<FlagDisclosureSummary | null>;
}

export function makeFlagProgram(config: FlagProgramConfig): FlagProgram {
  const { table } = config;

  const normalise = (input: string): string | null => {
    const raw = tidyCaseNumber(input);
    return config.numberRe.test(raw) ? raw : null;
  };

  const visaClause = (scope: FlagVisaScope | undefined): { cond: string | null; param: string | null } => {
    if ((scope ?? "default") === "default" && config.defaultVisaType) {
      return { cond: "visa_type = ?", param: config.defaultVisaType };
    }
    return { cond: null, param: null };
  };

  /**
   * The row, or why there is none: "none" when DOL answered without it,
   * "unavailable" when DOL did not answer in time, "budget" when the daily
   * allowance refused, "not-asked" when the counter itself failed. Only "none" may read as "no record".
   */
  const discoverOutcome = async (
    caseNumber: string,
    f: typeof fetch = fetch,
    now: Date = new Date(),
  ): Promise<{ row: FlagCaseRow | null; miss: DiscoveryMiss | null }> => {
    // Every failure below is caught and NAMED, in the logs and in the miss it
    // returns (src/lib/dolMiss.ts), so the page says why; never an error, and
    // never a silent one.
    try {
      if (!(await underDailyBudget(now, config.budgetPrefix))) {
        logBudgetRefusal(`${config.key}Discovery`, caseNumber, now);
        return { row: null, miss: "budget" };
      }
    } catch (e) {
      console.error(`[${config.key}Discovery] budget write failed:`, e);
      return { row: null, miss: "not-asked" };
    }
    const answer = await askDol(caseNumber, f);
    if (answer.kind === "unavailable") {
      console.error(`[${config.key}Discovery] DOL did not answer in time or errored`, caseNumber);
      return { row: null, miss: "unavailable" };
    }
    if (answer.kind === "none") {
      console.error(`[${config.key}Discovery] DOL returned no exact match`, caseNumber);
      return { row: null, miss: "none" };
    }
    const rec = answer.rec;
    const status = rec.caseStatus.trim();
    const isFinal = config.finalStatuses.has(status.toUpperCase());
    // The ingest's own rule (queue_date in scripts/lib_flag_serials.py).
    const filingDate = flagFilingDay(caseNumber, rec.submittedDate, parseCaseNumber(caseNumber)?.filingDate);
    const nowIso = now.toISOString();
    const name = rec.employerName?.trim() || null;
    // A withheld employer (src/lib/privacy/withheld.ts) gets no link and no
    // recorded row, which would put the case back into the lists.
    const slug = name && !rec.withheld ? slugify(name) : null;
    if (!rec.withheld) try {
      await exec(
        `INSERT OR IGNORE INTO ${table}
           (case_number, filing_date, current_status, is_final, employer_name,
            employer_slug, job_title, visa_type, submitted_date, first_seen_at,
            last_checked_at, source, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          caseNumber,
          filingDate,
          status,
          isFinal ? 1 : 0,
          name,
          slug,
          rec.jobTitle,
          rec.visaType,
          rec.submittedDate,
          nowIso,
          nowIso,
          config.discoverySource,
          now.getTime(),
        ],
      );
    } catch (e) {
      console.error(`[${config.key}Discovery] record failed:`, e);
    }
    return {
      miss: null,
      row: {
        caseNumber,
        filingDate,
        status,
        isFinal,
        employerName: name,
        employerSlug: slug,
        jobTitle: rec.jobTitle,
        visaType: rec.visaType,
        submittedDate: rec.submittedDate,
        firstSeenAt: nowIso,
        lastCheckedAt: nowIso,
        statusSince: nowIso,
        sinceFirstSeen: true,
      },
    };
  };
  const discover = async (caseNumber: string, f: typeof fetch = fetch, now: Date = new Date()): Promise<FlagCaseRow | null> =>
    (await discoverOutcome(caseNumber, f, now)).row;

  /** The row, and when there is none, why DOL could not settle it (see discoverOutcome). */
  const lookupOutcome = async (
    input: string,
    opts: { discover?: boolean } = {},
  ): Promise<{ row: FlagCaseRow | null; dolMiss: DiscoveryMiss | null }> => {
    const cn = normalise(input);
    if (!cn) return { row: null, dolMiss: null };
    const r = await one<FlagDbRow>(`SELECT ${FLAG_COLS} FROM ${table} WHERE case_number = ?`, [cn]);
    if (r) {
      const [row] = await datedBySweep([toFlagRow(r)]);
      return { row: row!, dolMiss: null };
    }
    // A case the quarterly file already holds is decided; the page renders
    // the file's record. Asking DOL live for it spent a budget unit and a
    // request on an answer we had, on every lookup of every decided case.
    if (opts.discover === false) return { row: null, dolMiss: "not-asked" };
    if (await lookupDisclosed(cn)) return { row: null, dolMiss: null };
    const found = await discoverOutcome(cn);
    return { row: found.row, dolMiss: found.miss };
  };
  const lookup = async (input: string, opts: { discover?: boolean } = {}): Promise<FlagCaseRow | null> =>
    (await lookupOutcome(input, opts)).row;

  const search = async (args: SearchFlagArgs): Promise<FlagCaseRow[]> => {
    const scope = employerScope(args);
    if (!scope) return [];
    const take = Math.min(Math.max(1, Math.floor(args.limit ?? LIVE_SEARCH_MAX)), LIVE_SEARCH_MAX);
    const narrow = narrowingClauses("filing_date", args);
    const conds = [...narrow.conds];
    const params: (string | number)[] = [...narrow.params];
    const visa = visaClause(args.visa);
    if (visa.cond && visa.param) {
      conds.push(visa.cond);
      params.push(visa.param);
    }
    // INDEXED BY, for the reason recorded in cases.ts: without it a status
    // or month narrowing moved the plan onto `<table>_stage (current_status=?)`
    // or `<table>_filed (filing_date>?)`, both of which read the whole slice
    // for every employer in the country. Measured.
    const byKind = visa.cond && visa.param && readBySlug(scope) ? config.byKindIndex?.live : undefined;
    const read = newestRowsSql({ cols: FLAG_COLS, table, index: byKind ?? `${table}_emp`, date: "filing_date", scope, conds, params, take });
    const found = await rows<FlagDbRow>(read.sql, read.args);
    return datedBySweep(found.map(toFlagRow));
  };

  const list = async (args: ListFlagArgs): Promise<FlagListPage> => {
    const month = args.month || null;
    const conds: string[] = [];
    const params: (string | number)[] = [];
    if (args.kind === "pending") {
      conds.push("is_final = ?");
      params.push(0);
    } else if (args.kind === "decided") {
      conds.push("is_final = ?");
      params.push(1);
    }
    const narrow = narrowingClauses("filing_date", month ? { from: month, to: month } : {});
    conds.push(...narrow.conds);
    params.push(...narrow.params);
    const visa = visaClause(args.visa);
    if (visa.cond && visa.param) {
      conds.push(visa.cond);
      params.push(visa.param);
    }
    const where = conds.length ? conds.join(" AND ") : "1";
    const n = args.numItems;
    const take =
      n === undefined || !Number.isFinite(n)
        ? FLAG_DEFAULT_ITEMS
        : Math.min(Math.max(1, Math.floor(n)), FLAG_MAX_ITEMS);
    const off = Number(args.cursor ?? 0);
    const offset = Number.isFinite(off) && off >= 0 ? Math.floor(off) : 0;
    const dir = args.order === "oldest" ? "ASC" : "DESC";
    // Counted on the rows read (see rowsPaged), so a withheld row can't end the paging early.
    const found = await rowsPaged<FlagDbRow>(
      `SELECT ${FLAG_COLS} FROM ${table} WHERE ${where} ` +
        `ORDER BY filing_date ${dir}, case_number ${dir} LIMIT ? OFFSET ?`,
      [...params, take + 1, offset],
      take,
    );
    return {
      rows: await datedBySweep(found.page.map(toFlagRow)),
      isDone: !found.more,
      continueCursor: String(offset + found.consumed),
      kind: args.kind,
      month,
    };
  };

  const disclosureTable = config.disclosureTable;

  const historyTable = config.disclosureHistoryTable;

  /** A read of the history table, or nothing while it isn't loaded yet; any other failure throws. */
  const fromHistory = async <T,>(read: () => Promise<T>, none: T): Promise<T> => {
    try {
      return await read();
    } catch (e) {
      if (/no such table/i.test(String(e))) return none;
      throw e;
    }
  };

  const lookupDisclosed = async (input: string): Promise<FlagDisclosedRow | null> => {
    if (!disclosureTable) return null;
    const cn = normalise(input);
    if (!cn) return null;
    const r = await one<DisclosedDbRow>(
      `SELECT ${DISCLOSED_COLS} FROM ${disclosureTable} WHERE case_number = ?`,
      [cn],
    );
    if (r) return (await withFirmPages([toDisclosed(r)]))[0]!;
    const extra = config.disclosureExtra;
    if (extra) {
      const x = await one<DisclosedDbRow>(`SELECT ${DISCLOSED_COLS} FROM ${extra.table} WHERE case_number = ? AND ${extra.own()}`, [cn]);
      if (x) return (await withFirmPages([toDisclosed(x)]))[0]!;
    }
    if (!historyTable) return null;
    const old = await fromHistory(
      () => one<DisclosedDbRow>(`SELECT ${DISCLOSED_COLS} FROM ${historyTable} WHERE case_number = ?`, [cn]),
      null,
    );
    return old ? (await withFirmPages([toDisclosed(old)]))[0]! : null;
  };

  const among = (numbers: readonly string[]) => `case_number IN (${numbers.map(() => "?").join(", ")})`;
  const unread = <T,>(what: string, numbers: readonly string[], err: unknown): ManyRead<T> => {
    console.error(`[${config.key}Cases] ${what} not read for a list:`, err instanceof Error ? err.message : err);
    return { found: new Map(), failed: new Set(numbers) };
  };

  const lookupMany = async (numbers: readonly string[]): Promise<ManyRead<FlagCaseRow>> => {
    if (numbers.length === 0) return { found: new Map(), failed: new Set() };
    try {
      const got = await rows<FlagDbRow>(`SELECT ${FLAG_COLS} FROM ${table} WHERE ${among(numbers)}`, [...numbers]);
      return { found: new Map((await datedBySweep(got.map(toFlagRow))).map((r) => [r.caseNumber, r])), failed: new Set() };
    } catch (err) {
      return unread("live rows", numbers, err);
    }
  };

  // The order lookupDisclosed reads in: the current file, the program's rows in its other file, then the older files,
  // each asked only for the numbers still missing.
  const lookupDisclosedMany = async (numbers: readonly string[]): Promise<ManyRead<FlagDisclosedRow>> => {
    const found = new Map<string, FlagDisclosedRow>();
    if (!disclosureTable || numbers.length === 0) return { found, failed: new Set() };
    const missing = () => numbers.filter((n) => !found.has(n));
    const read = async (from: string, own?: string) => {
      const ask = missing();
      if (ask.length === 0) return;
      const got = await rows<DisclosedDbRow>(`SELECT ${DISCLOSED_COLS} FROM ${from} WHERE ${among(ask)}${own ? ` AND ${own}` : ""}`, [...ask]);
      for (const r of await withFirmPages(got.map(toDisclosed))) found.set(r.caseNumber, r);
    };
    try {
      await read(disclosureTable);
      if (config.disclosureExtra) await read(config.disclosureExtra.table, config.disclosureExtra.own());
      if (historyTable) await fromHistory(() => read(historyTable), undefined);
      return { found, failed: new Set() };
    } catch (err) {
      return { found, failed: unread("published rows", missing(), err).failed };
    }
  };

  const searchDisclosed = async (args: SearchFlagArgs): Promise<FlagDisclosedRow[]> => {
    if (!disclosureTable) return [];
    const scope = employerScope(args);
    if (!scope) return [];
    const take = Math.min(Math.max(1, Math.floor(args.limit ?? LIVE_SEARCH_MAX)), LIVE_SEARCH_MAX);
    // received_date is the file's filing date, and the second column of the
    // ingest's (employer_slug, received_date) index, so the month narrowing
    // and the ordering both ride the same range read.
    const narrow = narrowingClauses("received_date", args);
    const conds = [...narrow.conds, ...(config.disclosureOwn ? [config.disclosureOwn()] : [])];
    const params: (string | number)[] = [...narrow.params];
    const kindAsked = (args.visa ?? "default") === "default" && !!config.defaultVisaClass;
    if (kindAsked && config.defaultVisaClass) {
      conds.push("visa_class = ?");
      params.push(config.defaultVisaClass);
    }
    let index = `${disclosureTable}_emp`;
    const titled = narrowingClauses("received_date", { title: args.title });
    // An employer's own spellings are each read newest first and stop at the limit (newestRowsSql), so nothing is counted
    // to choose an index: the title's own one tests a job title without opening the filing.
    if (readBySlug(scope)) {
      if (titled.conds.length && config.disclosureByTitleIndex) index = config.disclosureByTitleIndex;
      else if (kindAsked && config.byKindIndex) index = config.byKindIndex.disclosed;
    } else if (titled.conds.length && config.disclosureByTitleIndex) {
      // A JOB TITLE COUNTS ITS MATCHES, NOT THE NAME'S FILINGS. EMC holds 2,204 LCAs, past the line, so the name
      // alone sent the read newest-first, and with only 37 of them matching the title it walked every LCA in the
      // file: 15 to 20 s under load, twice past the deadline (Sentry 59, Nov 1 2026). The title index holds the
      // title, so the count and a small read touch only the name's own entries (0.03 s). Many matches still go
      // newest-first, where the walk finds its page early.
      index = config.disclosureByTitleIndex;
      const counted = await one<{ n: number | string }>(
        `SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${disclosureTable} INDEXED BY ${index} ` +
          `WHERE ${[scope.where, ...titled.conds].join(" AND ")} LIMIT ${BROAD_NAME_ROWS + 1})`,
        [...scope.args, ...titled.params],
      );
      if (Number(counted?.n) > BROAD_NAME_ROWS && config.disclosureByDateIndex) index = config.disclosureByDateIndex;
    } else if (config.disclosureByDateIndex) {
      const counted = await one<{ n: number | string }>(
        `SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${disclosureTable} INDEXED BY ${disclosureTable}_emp ` +
          `WHERE ${scope.where} LIMIT ${BROAD_NAME_ROWS + 1})`,
        scope.args,
      );
      if (Number(counted?.n) > BROAD_NAME_ROWS) index = config.disclosureByDateIndex;
    }
    const newest = (from: string, on: string, extraConds: readonly string[], extraParams: readonly (string | number)[], limit: number) => {
      const read = newestRowsSql({ cols: DISCLOSED_COLS, table: from, index: on, date: "received_date", scope, conds: extraConds, params: extraParams, take: limit });
      return rows<DisclosedDbRow>(read.sql, read.args);
    };
    const main = await newest(disclosureTable, index, conds, params, take);
    // The program's rows in its other file, on that file's employer index, merged newest first into one page.
    const extra = config.disclosureExtra;
    const found = extra
      ? [
          ...main,
          ...(await newest(extra.table, `${extra.table}_emp`, [...narrow.conds, extra.own()], narrow.params, take)),
        ]
          .sort((a, b) =>
            String(b.received_date ?? "").localeCompare(String(a.received_date ?? "")) ||
            String(b.case_number).localeCompare(String(a.case_number)),
          )
          .slice(0, take)
      : main;
    // THE OLDER FILES FILL WHAT'S LEFT. Every row there was filed before every row in the current table's
    // files (FY2019 and earlier against FY2020 on), so appending them keeps the list newest first, and a name
    // that fills its limit from the current files never reads them. One employer's own range on `_emp`, so
    // the sort is bounded by that employer's older filings.
    if (!historyTable || found.length >= take) return withFirmPages(found.map(toDisclosed));
    const seen = new Set(found.map((r) => String(r.case_number)));
    const readOlder = (onIndex: string) => newest(historyTable, onIndex, conds, params, take - found.length);
    // A JOB TITLE IS TESTED ON THE OLDER FILES' TITLE INDEX TOO. On the employer index alone, "Deloitte" and
    // "Security Engineer" opened each of Deloitte's 97,155 FY2008 to FY2019 LCAs and passed the 20 s deadline
    // (Sentry 61, Nov 19 2026). Until that index is built, the employer index still answers.
    const byTitle = titled.conds.length ? config.disclosureHistoryByTitleIndex : undefined;
    const older = await fromHistory(async () => {
      if (!byTitle) return readOlder(`${historyTable}_emp`);
      try {
        return await readOlder(byTitle);
      } catch (e) {
        if (/no such index/i.test(String(e))) return readOlder(`${historyTable}_emp`);
        throw e;
      }
    }, [] as DisclosedDbRow[]);
    return withFirmPages([...found, ...older.filter((r) => !seen.has(String(r.case_number)))].map(toDisclosed));
  };

  // A program whose older files have a table of their own has a summary for each, and counts both
  // (src/lib/disclosureSummary.ts says why). The older one's key is the newer's with "_history".
  const getDisclosureSummary = cache(async (): Promise<FlagDisclosureSummary | null> => {
    if (!config.disclosureDocKey) return null;
    const historyKey = config.disclosureHistoryTable ? `${config.disclosureDocKey}_history` : null;
    const keys = historyKey ? [config.disclosureDocKey, historyKey] : [config.disclosureDocKey];
    const found = await rows<{ key: string; json: string; computed_at: number }>(
      `SELECT key, json, computed_at FROM perm_docs WHERE key IN (${keys.map(() => "?").join(", ")})`,
      keys,
    );
    const read = (key: string | null) => {
      const r = key ? found.find((x) => x.key === key) : undefined;
      return r ? parseDisclosureSummaryDoc(String(r.json), Number(r.computed_at)) : null;
    };
    return mergeDisclosureSummaries(read(config.disclosureDocKey), read(historyKey));
  });

  /**
   * A pending row is re-asked of DOL by the daily sweep, which doesn't rewrite a row it found unchanged (that was
   * ~300k no-op writes a week). Its honest check date is the sweep's own: the summary doc is written at the end of
   * every sweep. A decided row keeps its stamp; it isn't asked again, and saying otherwise would be the older lie in
   * reverse. The day its status changed stays in statusSince either way.
   */
  async function datedBySweep(found: FlagCaseRow[]): Promise<FlagCaseRow[]> {
    if (!found.some((r) => !r.isFinal)) return found;
    const summary = await getSummary();
    if (!summary?.computedAt) return found;
    // The sweep's Eastern day: a UTC slice would date an evening sweep tomorrow.
    const swept = easternDay(summary.computedAt);
    return found.map((r) => (r.isFinal ? r : { ...r, lastCheckedAt: laterDate(r.lastCheckedAt, swept) }));
  }

  const getSummary = cache(async (): Promise<FlagSummary | null> => {
    const r = await one<{ json: string; computed_at: number }>(
      "SELECT json, computed_at FROM perm_docs WHERE key = ?",
      [config.docKey],
    );
    if (!r) return null;
    return parseFlagSummaryDoc(String(r.json), Number(r.computed_at), Date.now());
  });

  return {
    config,
    normalise,
    isNumber: (input) => normalise(input) !== null,
    lookup,
    lookupOutcome,
    discover,
    discoverOutcome,
    search,
    list,
    getSummary,
    lookupMany,
    lookupDisclosed,
    lookupDisclosedMany,
    searchDisclosed,
    getDisclosureSummary,
  };
}
