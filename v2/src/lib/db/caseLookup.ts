import "server-only";

import { approvedShareOfDecisions } from "@convex/lib/approval";
import { slugify } from "@/lib/entitySlug";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";
import { one, rows } from "./client";
import { beforeFirstLoad } from "./firstLoad";
import { discoverCaseOutcome, type DiscoveryMiss } from "./caseDiscovery";
import { getSweepCoverage, laterDate } from "./sweepCoverage";
import {
  aheadPendingFrom,
  getLiveCensus,
  monthRowsFrom,
  statusTotalFrom,
} from "./liveCensus";

/**
 * Everything we can honestly say about ONE case, from a case number.
 *
 * The data has been sitting in `perm_case_status` (412,865 cases, 97,657 of
 * them undecided) with no way for a person to reach their own. Aggregates
 * answered "how big is the wall"; nobody could ask "where am I in it".
 *
 * WHAT THIS DELIBERATELY DOES NOT DO. It never predicts a decision date for
 * the case, and it never scores the case's odds. Every figure below is
 * either a fact about this case, or a measured rate over a named population
 * with its size shown. The distinction matters most here, because a page
 * that answers a case number feels personal and a reader will over-read a
 * number that looks tailored.
 */

export interface CaseLookupResult {
  caseNumber: string;
  /** Present when the case is in the live mirror. */
  live: {
    status: string;
    isFinal: boolean;
    filingDate: string | null;
    employerName: string | null;
    jobTitle: string | null;
    lastCheckedAt: string | null;
  } | null;
  /** Present when the case appears in DOL's decided disclosure files. */
  decided: {
    status: string;
    receivedDate: string | null;
    decisionDate: string | null;
    days: number | null;
    employerName: string | null;
    jobTitle: string | null;
    socCode: string | null;
    socTitle: string | null;
    state: string | null;
    wage: number | null;
  } | null;
  /** The filing-month cohort this case belongs to. */
  cohort: {
    month: string;
    total: number;
    decided: number;
    pending: number;
    decidedPct: number;
    /** Pending cases in STRICTLY EARLIER filing months. */
    aheadOfMonth: number;
    /** Still-pending cases in this same month. */
    sameMonthPending: number;
  } | null;
  /**
   * The employer's own record in the decided corpus, when we can match it: its decided cases in every year DOL
   * published (FY2008 on, `perm_employer_years`), and the median days from the current files only (FY2024 on).
   */
  employer: {
    name: string;
    slug: string;
    /** Every outcome, withdrawals included. */
    total: number;
    /** Certified plus denied: DOL's decisions, the approval rate's denominator (D4). */
    decided: number;
    certified: number;
    denied: number;
    /** Certified over decided, as a percent; 0 only when nothing was decided, which the card shows as counts. */
    approvalRate: number;
    medianDays: number | null;
    /** The fiscal years the counts cover; null when they're the current files' alone (the yearly table had none). */
    fyFrom: number | null;
    fyTo: number | null;
  } | null;
  /** How this case's own status has historically resolved. */
  statusOutlook: {
    status: string;
    /** Cases now in this status, across every month. */
    nowInStatus: number;
  } | null;
  /**
   * Set only when nothing was found: why DOL could not settle it. "none" means
   * DOL answered and holds no such number; "unavailable" means DOL did not
   * answer in time, and "not-asked" that it was not asked, so the page must
   * not say "no record" for those two.
   */
  dolMiss?: DiscoveryMiss | null;
  /**
   * The daily census that places a case in its month couldn't be read or is
   * over eight days old, so `cohort` and `statusOutlook` are empty for that
   * reason, not because the month holds nothing. The page says so instead of
   * dropping those sections silently.
   */
  censusMissing?: boolean;
}

/** `G-100-24158-078964` and friends, normalised for a primary-key lookup. */
export function normaliseCaseNumber(input: string): string | null {
  const raw = tidyCaseNumber(input);
  return /^(?:[A-Z]|JO-A)-\d{3}-\d{5}-\d+$/.test(raw) ? raw : null;
}

/**
 * The OTHER case-number format, and the reason lookup needs its own rule.
 *
 * MEASURED on the full tables, not sampled: `perm_cases` holds 281,691 cases
 * in the four-segment `G-100-26125-868956` form and **92,248** in a
 * three-segment `A-23043-00641` form, five digits then five. The mirror is
 * 100% G-. So `normaliseCaseNumber` above, which every alert and subscription
 * path is written against, told 92,248 people with a real case number in
 * DOL's own published records that their number was malformed.
 *
 * KEPT AS A SEPARATE FUNCTION RATHER THAN WIDENING THE ONE ABOVE. The two
 * rules serve different audiences and must not converge by accident. Alerts
 * are only meaningful for a case that can still change, and every A- case is
 * decided and years old; `src/lib/caseStatusVocabulary.ts` holds its own copy
 * of the narrow rule for exactly that path, cross-asserted by a test that
 * would break if this widened underneath it.
 */
export function normaliseLookupCaseNumber(input: string): string | null {
  const raw = tidyCaseNumber(input);
  if (/^(?:[A-Z]|JO-A)-\d{3}-\d{5}-\d+$/.test(raw)) return raw;
  return /^[A-Z]-\d{5}-\d{5}$/.test(raw) ? raw : null;
}

/**
 * Whether a number is the legacy three-segment form.
 *
 * The caller needs this because the two formats diverge on one thing that
 * matters: an A- number CANNOT be date-decoded. Measured over 12,000 of them,
 * reading the middle block as YYDDD lands exactly 13.4% of the time and
 * within two days 22.3%, against a G- control on the same query at 90.5% and
 * 100%. That is not an encoding with noise in it, it is a different quantity.
 * So an A- number that we cannot find yields no filing month and no cohort,
 * and the page has to say that rather than showing a month it guessed.
 */
export function isLegacyCaseNumber(caseNumber: string): boolean {
  return /^[A-Z]-\d{5}-\d{5}$/.test(tidyCaseNumber(caseNumber));
}

type DbRow = Record<string, unknown>;

const LIVE_COLS = "case_number, current_status, is_final, filing_date, employer_name, job_title, last_checked_at";
const DECIDED_COLS =
  "case_number, status, received_date, decision_date, days, employer_name, employer_slug, job_title, soc_code, soc_title, state, wage";

/** Only a missing table is "no record"; any other failure throws. */
const olderFilesMissing = (err: unknown): null => {
  if (/no such table/i.test(err instanceof Error ? err.message : String(err))) return null;
  throw err;
};

/** The live row as an answer holds it. `last_checked_at` is already the later of the row's stamp and the sweep's day. */
const shapeLive = (r: DbRow): NonNullable<CaseLookupResult["live"]> => ({
  status: String(r.current_status),
  isFinal: Number(r.is_final) === 1,
  filingDate: (r.filing_date as string) ?? null,
  employerName: (r.employer_name as string) ?? null,
  jobTitle: (r.job_title as string) ?? null,
  lastCheckedAt: (r.last_checked_at as string) ?? null,
});

const shapeDecided = (r: DbRow): NonNullable<CaseLookupResult["decided"]> => ({
  status: String(r.status),
  receivedDate: (r.received_date as string) ?? null,
  decisionDate: (r.decision_date as string) ?? null,
  days: r.days === null ? null : Number(r.days),
  employerName: (r.employer_name as string) ?? null,
  jobTitle: (r.job_title as string) ?? null,
  socCode: (r.soc_code as string) ?? null,
  socTitle: (r.soc_title as string) ?? null,
  state: (r.state as string) ?? null,
  wage: r.wage === null ? null : Number(r.wage),
});

const filingMonthOf = (live: DbRow | null, dec: DbRow | null): string | null =>
  ((live?.filing_date as string) ?? (dec?.received_date as string) ?? null)?.slice(0, 7) ?? null;

/** Where a filing month stands, folded from the census; null when the census or the month holds nothing. */
function cohortFor(census: Awaited<ReturnType<typeof getLiveCensus>>, month: string | null): CaseLookupResult["cohort"] {
  if (!month || !census) return null;
  let total = 0;
  let done = 0;
  for (const r of monthRowsFrom(census.matrix, month)) {
    total += r.n;
    if (r.is_final === 1) done += r.n;
  }
  if (total === 0) return null;
  return {
    month,
    total,
    decided: done,
    pending: total - done,
    decidedPct: (done / total) * 100,
    aheadOfMonth: aheadPendingFrom(census.matrix, month),
    sameMonthPending: total - done,
  };
}

/** What a list of numbers found, and the numbers a failed read left unanswered: those are never "no record". */
export interface ManyRead<T> {
  found: Map<string, T>;
  failed: Set<string>;
}

export type HeldCase = Pick<CaseLookupResult, "caseNumber" | "live" | "decided" | "cohort">;

/**
 * Our own record of each PERM case in a short list (the API's batch), each table read once whatever the list's length.
 * The numbers come normalised (`normaliseLookupCaseNumber`). DOL is never asked. The same rows as `lookupCase`, shaped
 * by the same functions, without the employer and the status's scale, which only the case page shows.
 */
export async function lookupHeldCases(numbers: readonly string[]): Promise<ManyRead<HeldCase>> {
  const out: ManyRead<HeldCase> = { found: new Map(), failed: new Set() };
  if (numbers.length === 0) return out;
  const read = async (cols: string, table: string, of: readonly string[]) => {
    const got = await rows<DbRow>(`SELECT ${cols} FROM ${table} WHERE case_number IN (${of.map(() => "?").join(", ")})`, [...of]);
    return new Map(got.map((r) => [String(r.case_number), r]));
  };
  try {
    const [live, decided, coverage, census] = await Promise.all([
      read(LIVE_COLS, "perm_case_status", numbers),
      read(DECIDED_COLS, "perm_cases", numbers),
      getSweepCoverage(),
      getLiveCensus(),
    ]);
    const undecided = numbers.filter((n) => !decided.has(n));
    if (undecided.length > 0) {
      try {
        for (const [n, r] of (await read(DECIDED_COLS, "perm_cases_history", undecided).catch(olderFilesMissing)) ?? []) decided.set(n, r);
      } catch (err) {
        console.error("[caseLookup] older files not read for a list:", err instanceof Error ? err.message : err);
        for (const n of undecided) out.failed.add(n);
      }
    }
    for (const n of numbers) {
      const l = live.get(n) ?? null;
      const d = decided.get(n) ?? null;
      if (out.failed.has(n) || (!l && !d)) continue;
      if (l) l.last_checked_at = laterDate(l.last_checked_at as string | null, coverage?.finishedOn);
      out.found.set(n, {
        caseNumber: n,
        live: l ? shapeLive(l) : null,
        decided: d ? shapeDecided(d) : null,
        cohort: cohortFor(census, filingMonthOf(l, d)),
      });
    }
  } catch (err) {
    console.error("[caseLookup] a list of cases not read:", err instanceof Error ? err.message : err);
    return { found: new Map(), failed: new Set(numbers) };
  }
  return out;
}

/**
 * `discover: false` reads our own record only and never asks DOL: the
 * embedded lookup (lib/db/embedLookup.ts) decides for itself whether a
 * live ask is allowed, under its per-site cap.
 */
export async function lookupCase(
  input: string,
  opts: { discover?: boolean } = {},
): Promise<CaseLookupResult | null> {
  const caseNumber = normaliseLookupCaseNumber(input);
  if (!caseNumber) return null;

  // 1. The live mirror: the only source that knows about a PENDING case.
  let live = await one<Record<string, unknown>>(
    `SELECT ${LIVE_COLS} FROM perm_case_status WHERE case_number = ?`,
    [caseNumber],
  );

  // 2. DOL's own disclosure record, which exists only once the case is
  //    decided and carries fields the mirror does not (wage, SOC, state).
  //    Then the FY2008 to FY2023 decisions (`perm_cases_history`, loaded
  //    once by scripts/ingest_perm_history.py), same columns, so a case
  //    decided before the current corpus answers from DOL's record instead
  //    of spending a live question on a number DOL's live system no longer
  //    carries.
  const dec =
    (await one<Record<string, unknown>>(
      `SELECT ${DECIDED_COLS} FROM perm_cases WHERE case_number = ?`,
      [caseNumber],
    )) ??
    (await one<Record<string, unknown>>(
      `SELECT ${DECIDED_COLS} FROM perm_cases_history WHERE case_number = ?`,
      [caseNumber],
      // Only a missing table is "no record". Any other failure throws, and
      // the page says our records couldn't be read: caught as null, it spent
      // a live DOL question on a FY2008 to FY2023 case and showed "none".
    ).catch(olderFilesMissing));

  if (!live && !dec) {
    // A three-way miss becomes a live DOL question. A real case filed last
    // week is not in the corpus (the seed was a closed set), and telling its
    // owner "not found" was both wrong and a dead end. discoverCase asks
    // DOL's own endpoint, records a hit so the daily sweep owns it from
    // tomorrow, and degrades to null on a genuine miss, a timeout, or an
    // exhausted global budget - in which case the old answer stands.
    const outcome =
      opts.discover === false ? { found: null, miss: "not-asked" as const } : await discoverCaseOutcome(caseNumber);
    const found = outcome.found;
    if (!found) {
      return {
        caseNumber, live: null, decided: null, cohort: null,
        employer: null, statusOutlook: null, dolMiss: outcome.miss,
      };
    }
    live = {
      current_status: found.status,
      is_final: found.isFinal ? 1 : 0,
      filing_date: found.filingDate,
      employer_name: found.employerName,
      job_title: found.jobTitle,
      last_checked_at: found.lastCheckedAt,
    };
  }

  // The check date is the sweep's, not the row's: the sweep re-asks DOL
  // about every pending case nightly and never wrote last_checked_at (that
  // column is the mirror's July stamp, or NULL). A visitor-discovered row
  // carries a fresher stamp than this morning's sweep; take the later.
  const coverage = live ? await getSweepCoverage() : null;
  if (live) {
    live.last_checked_at = laterDate(
      live.last_checked_at as string | null,
      coverage?.finishedOn,
    );
  }

  // 3. The cohort. Two different questions, kept separate on purpose:
  //    how far along is MY month, and how much sits in front of it.
  //
  //    FOLDED FROM THE PRECOMPUTED CENSUS, not queried. This route is
  //    dynamic, and the two aggregates this block used to run per request
  //    (a cohort group-by plus an unbounded ahead-of-month count) were most
  //    of what made one lookup cost ~1.8M row reads. The census is one doc
  //    read shared by every consumer in the render.
  const census = await getLiveCensus();
  const cohort = cohortFor(census, filingMonthOf(live, dec));

  // 4. The employer's own record. The mirror and the disclosure files spell
  //    employers differently ("Psomagen, Inc." vs "Psomagen Inc"), so the
  //    join goes through the same slug the entity pages already use rather
  //    than through the raw string, which matches almost nothing. A decided
  //    row carries the page's slug itself (the history load maps an older
  //    spelling to today's page), so that comes first.
  let employer: CaseLookupResult["employer"] = null;
  const empName =
    (live?.employer_name as string) ?? (dec?.employer_name as string) ?? null;
  const rowSlug = typeof dec?.employer_slug === "string" && dec.employer_slug ? dec.employer_slug : null;
  if (rowSlug || empName) {
    const slug = rowSlug ?? slugify(empName!);
    const e = await one<Record<string, unknown>>(
      `SELECT name, slug, total, certified, denied, median_days
         FROM perm_entities WHERE kind = 'employer' AND slug = ?`,
      [slug],
    );
    if (e) {
      // Every year DOL published, FY2008 on, from the yearly table the employer page charts (one index-only read
      // of a small table). perm_entities counts the current files (FY2024 on) alone.
      const years = await one<Record<string, unknown>>(
        `SELECT MIN(fy) AS fy_from, MAX(fy) AS fy_to, SUM(certified) AS certified, SUM(denied) AS denied,
                SUM(withdrawn) AS withdrawn
           FROM perm_employer_years WHERE slug = ?`,
        [String(e.slug)],
      ).catch(beforeFirstLoad(null));
      const counted = years && Number(years.fy_from) > 0;
      const certified = counted ? Number(years.certified) || 0 : Number(e.certified) || 0;
      const denied = counted ? Number(years.denied) || 0 : Number(e.denied) || 0;
      const total = counted ? certified + denied + (Number(years.withdrawn) || 0) : Number(e.total) || 0;
      employer = {
        name: String(e.name),
        slug: String(e.slug),
        total,
        certified,
        denied,
        decided: certified + denied,
        approvalRate: (approvedShareOfDecisions(certified, denied) ?? 0) * 100,
        medianDays: e.median_days === null ? null : Number(e.median_days),
        fyFrom: counted ? Number(years.fy_from) : null,
        fyTo: counted ? Number(years.fy_to) : null,
      };
    }
  }

  // 5. What this status IS, in scale terms. Deliberately NOT "how likely you
  //    are to be certified from here" - the mirror is one snapshot per case,
  //    so it cannot observe transitions and cannot support that claim.
  // Folded from the census: the COUNT(*) this used to run has no usable
  // index and scanned all 414k rows per lookup. No live fallback on
  // purpose - if the census is missing the block is withheld, because the
  // fallback IS the cost bug.
  let statusOutlook: CaseLookupResult["statusOutlook"] = null;
  if (live && !Number(live.is_final) && census) {
    const n = statusTotalFrom(census.matrix, String(live.current_status));
    if (n > 0) {
      statusOutlook = {
        status: String(live.current_status),
        nowInStatus: n,
      };
    }
  }

  return {
    caseNumber,
    censusMissing: census === null,
    live: live ? shapeLive(live) : null,
    decided: dec ? shapeDecided(dec) : null,
    cohort,
    employer,
    statusOutlook,
  };
}
