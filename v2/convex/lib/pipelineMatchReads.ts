/**
 * What the wage request to PERM match reads from the public mirror, shared by every channel that tells it: the email
 * (convex/pipelineMatches.ts), the browser notification (convex/casePushAlertsSweep.ts) and the Telegram message
 * (convex/telegramSend.ts). The rules for what to tell are convex/lib/pipelineMatch.ts; this only reads, and
 * `matchesToTell` puts the two together so no channel holds its own copy.
 *
 * - `pwd_case_status` for the request's employer slug and job title;
 * - `pwd_case_events` for the day DOL's record showed it final, falling back to `pwd_cases.decision_date` (DOL's file)
 *   for one the event log missed;
 * - `employer_page_map` for every spelling of the employer that leads to one page, so "Acme, Inc." and "ACME INC" are
 *   one employer;
 * - `perm_live_recent` for the PERMs, on its `(employer_slug, filing_date)` index. Every PERM filed since the last
 *   disclosure file is there, which is every PERM that could follow a wage issued this year.
 *
 * For an H-2B or CW-1 wage request and an H-2A job order (src/lib/stepAfter.ts) the same questions go to
 * `seasonal_case_status` and `seasonal_case_events`, and to `seasonal_postings` for the filings DOL's feed names
 * the earlier number on. A title match the feed says uses another request is dropped.
 *
 * @module convex/lib/pipelineMatchReads
 */

import { dayDolActed, filingDayOnRecord } from "./alertNextSteps";
import { createLogger } from "./logging";
import { pickCandidates, titlesMatch, type NextFiling } from "./pipelineMatch";
import { placeholders, query, type Row } from "./publicMirror";
import { programOf } from "../../src/lib/flagCaseNumber";
import { awaitsNextStep, stepAfter, type StepAfter } from "../../src/lib/stepAfter";
import { nonEmptyString } from "./readValues";

const log = createLogger("PipelineMatchReads");

/** Filings read per employer; the newest come first. */
const FILINGS_READ = 200;
/** Filings the feed names one earlier number on: 99 in 100 requests serve one, and none measured served over three. */
const NAMED_READ = 5;
/** Wage requests one channel's run asks the mirror about; the rest wait a day. */
export const REQUESTS_PER_RUN = 300;

/** A followed wage request DOL issued, or a job order. */
export interface WageRequest {
  caseNumber: string;
  slug: string;
  employerName: string | null;
  jobTitle: string | null;
  /** The day the look counts from, "YYYY-MM-DD": when DOL's record showed the wage issued or the job order approved, else the order's filing. */
  since: string;
  /** Whether `since` is DOL's act. False for a job order with no approval on record. */
  acted: boolean;
}

/** The two live tables a followed number is read from. Literals, never input: they go into the SQL. */
const LIVE_TABLES = {
  pwd: { status: "pwd_case_status", events: "pwd_case_events" },
  seasonal: { status: "seasonal_case_status", events: "seasonal_case_events" },
} as const;

/** The employer, title and first day to look of each wage request or job order, in two round trips a program. */
export async function wageRequests(caseNumbers: string[]): Promise<Map<string, WageRequest>> {
  const seasonal = caseNumbers.filter((n) => programOf(n) === "seasonal");
  const pwd = caseNumbers.filter((n) => programOf(n) !== "seasonal");
  return new Map([...(await requestsIn("pwd", pwd)), ...(await requestsIn("seasonal", seasonal))]);
}

async function requestsIn(program: keyof typeof LIVE_TABLES, caseNumbers: string[]): Promise<Map<string, WageRequest>> {
  const marks = placeholders(caseNumbers.length);
  const out = new Map<string, WageRequest>();
  if (!marks) return out;
  const tables = LIVE_TABLES[program];
  const [rows = [], events = []] = await query([
    {
      sql: `SELECT case_number, employer_slug, employer_name, job_title, current_status, submitted_date, filing_date
              FROM ${tables.status} WHERE case_number IN (${marks})`,
      args: caseNumbers,
    },
    {
      sql: `SELECT case_number, max(changed_at) AS seen FROM ${tables.events}
             WHERE case_number IN (${marks}) AND to_final = 1 GROUP BY case_number`,
      args: caseNumbers,
    },
  ]);
  const seen = new Map(events.map((e) => [String(e.case_number), Number(e.seen)]));
  // DOL's file dates a decision the event log never saw (a case first read
  // already decided). The table may be absent on a fresh database.
  const filed = new Map<string, string>();
  const missing = caseNumbers.filter((n) => !(Number(seen.get(n)) > 0));
  const missingMarks = placeholders(missing.length);
  if (missingMarks) {
    try {
      const [decided = []] = await query([
        { sql: `SELECT case_number, decision_date FROM pwd_cases WHERE case_number IN (${missingMarks})`, args: missing },
      ]);
      for (const r of decided) {
        const d = nonEmptyString(r.decision_date);
        if (d) filed.set(String(r.case_number), d.slice(0, 10));
      }
    } catch (error) {
      log.error("pwd_cases unreadable; requests without an event wait", { error });
    }
  }
  for (const r of rows) {
    const caseNumber = String(r.case_number);
    const slug = nonEmptyString(r.employer_slug);
    const at = seen.get(caseNumber);
    const actedOn = at && at > 0 ? dayDolActed(at) : filed.get(caseNumber);
    // A job order's last day may be a denial's or a withdrawal's: only an approval counts.
    const fromFiling = stepAfter(caseNumber)?.done === null;
    const acted = actedOn !== undefined && (!fromFiling || awaitsNextStep(caseNumber, String(r.current_status)));
    const since = acted ? actedOn : fromFiling ? filingDayOnRecord(nonEmptyString(r.submitted_date), nonEmptyString(r.filing_date)) : null;
    if (!slug || !since) continue;
    out.set(caseNumber, { caseNumber, slug, employerName: nonEmptyString(r.employer_name), jobTitle: nonEmptyString(r.job_title), since, acted });
  }
  return out;
}

const FILING_COLUMNS = "case_number, filing_date, employer_name, job_title";

function toFilings(rows: Row[]): NextFiling[] {
  return rows.flatMap((r): NextFiling[] => {
    const caseNumber = nonEmptyString(r.case_number);
    const filingDate = nonEmptyString(r.filing_date);
    return caseNumber && filingDate
      ? [{ caseNumber, filingDate: filingDate.slice(0, 10), employerName: nonEmptyString(r.employer_name), jobTitle: nonEmptyString(r.job_title) }]
      : [];
  });
}

/**
 * Every spelling of an employer, as one IN list: the page the slug belongs to, every spelling of that page, and the
 * slug itself when the map doesn't know it. A subquery because the mirror takes one SELECT and refuses a WITH.
 */
const SPELLINGS = `SELECT source_slug FROM employer_page_map
                  WHERE page_slug = coalesce((SELECT page_slug FROM employer_page_map WHERE source_slug = ?), ?)
                 UNION SELECT coalesce((SELECT page_slug FROM employer_page_map WHERE source_slug = ?), ?)
                 UNION SELECT ?`;
const spellingArgs = (slug: string) => [slug, slug, slug, slug, slug];

/**
 * The employer's filings of the next step on or after `since`, every spelling of it
 * included, and whether the read stopped at FILINGS_READ (older ones then go
 * unseen). Falls back to its own slug when the page map can't be read.
 */
export async function filingsSince(step: StepAfter, slug: string, since: string): Promise<{ rows: NextFiling[]; cut: boolean }> {
  // Literals from the step table, never input. A number range picks one form out of the shared seasonal table.
  const table = step.prefix ? "seasonal_case_status" : "perm_live_recent";
  const form = step.prefix ? ` AND case_number >= '${step.prefix}-' AND case_number < '${step.prefix}.'` : "";
  const read = async (who: string, args: string[]) => {
    const [rows = []] = await query([
      {
        sql: `SELECT ${FILING_COLUMNS} FROM ${table}
               WHERE employer_slug ${who} AND filing_date >= ?${form}
               ORDER BY filing_date DESC LIMIT ${FILINGS_READ}`,
        args: [...args, since],
      },
    ]);
    return { rows: toFilings(rows), cut: rows.length >= FILINGS_READ };
  };
  try {
    return await read(`IN (${SPELLINGS})`, spellingArgs(slug));
  } catch (error) {
    log.error("page map unreadable; matching on the request's own slug", { error });
    return await read("= ?", [slug]);
  }
}

/**
 * The filings DOL's SeasonalJobs feed prints this earlier number on, newest first. A job order's number has no index,
 * so its applications are read through the employer's own rows.
 */
async function namedFilings(step: StepAfter, request: WageRequest): Promise<NextFiling[]> {
  if (!step.named) return [];
  const columns = "case_number, submitted_date AS filing_date, employer_name, job_title";
  const [rows = []] = await query([
    step.named === "pwd_number"
      ? {
          sql: `SELECT ${columns} FROM seasonal_postings WHERE pwd_number = ? ORDER BY accepted_date DESC LIMIT ${NAMED_READ}`,
          args: [request.caseNumber],
        }
      : {
          sql: `SELECT ${columns} FROM seasonal_postings WHERE employer_slug IN (${SPELLINGS}) AND job_order_number = ?
                 ORDER BY accepted_date DESC LIMIT ${NAMED_READ}`,
          args: [...spellingArgs(request.slug), request.caseNumber],
        },
  ]);
  return toFilings(rows).map((r) => ({ ...r, named: true }));
}

/** The filings of `rows` that the feed names on a different wage request: someone else's, whatever their title. */
async function usedElsewhere(rows: readonly NextFiling[], request: WageRequest): Promise<Set<string>> {
  const marks = placeholders(rows.length);
  if (!marks) return new Set();
  const [named = []] = await query([
    { sql: `SELECT case_number, pwd_number FROM seasonal_postings WHERE case_number IN (${marks})`, args: rows.map((r) => r.caseNumber) },
  ]);
  return new Set(named.filter((r) => nonEmptyString(r.pwd_number) && r.pwd_number !== request.caseNumber).map((r) => String(r.case_number)));
}

/**
 * The next filings to tell one follow of `request` about now, newest first: the ones DOL's feed names it on, or else
 * the employer's filings since, picked by the match rules against what this follow's address (an email, a browser, a
 * chat) was already told and already watches.
 */
export async function matchesToTell(
  request: WageRequest,
  state: { told: ReadonlySet<string>; watched: ReadonlySet<string>; toldCount: number },
): Promise<NextFiling[]> {
  const step = stepAfter(request.caseNumber);
  if (!step) return [];
  let rows = await namedFilings(step, request);
  let cut = false;
  if (rows.length === 0 && step.byTitle) {
    ({ rows, cut } = await filingsSince(step, request.slug, request.since));
    if (step.named === "pwd_number") {
      rows = rows.filter((r) => titlesMatch(request.jobTitle, r.jobTitle));
      const others = await usedElsewhere(rows, request);
      rows = rows.filter((r) => !others.has(r.caseNumber));
    }
  }
  return pickCandidates({
    pwdTitle: request.jobTitle,
    since: request.since,
    rows,
    cut,
    told: state.told,
    watched: state.watched,
    toldCount: state.toldCount,
  }).send;
}
