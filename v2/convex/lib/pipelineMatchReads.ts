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
 * @module convex/lib/pipelineMatchReads
 */

import { dayDolActed } from "./alertNextSteps";
import { createLogger } from "./logging";
import { pickCandidates, type PermCandidate } from "./pipelineMatch";
import { placeholders, query, type Row } from "./publicMirror";

const log = createLogger("PipelineMatchReads");

/** PERM filings read per employer; the newest come first. */
const PERMS_READ = 200;
/** Wage requests one channel's run asks the mirror about; the rest wait a day. */
export const REQUESTS_PER_RUN = 300;

function str(v: Row[string] | undefined): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

export interface WageRequest {
  slug: string;
  employerName: string | null;
  jobTitle: string | null;
  /** The day DOL's record showed the wage issued, "YYYY-MM-DD". */
  issuedOn: string;
}

/** The employer, title and issue day of each wage request, in two round trips. */
export async function wageRequests(caseNumbers: string[]): Promise<Map<string, WageRequest>> {
  const marks = placeholders(caseNumbers.length);
  const out = new Map<string, WageRequest>();
  if (!marks) return out;
  const [rows = [], events = []] = await query([
    {
      sql: `SELECT case_number, employer_slug, employer_name, job_title
              FROM pwd_case_status WHERE case_number IN (${marks})`,
      args: caseNumbers,
    },
    {
      sql: `SELECT case_number, max(changed_at) AS seen FROM pwd_case_events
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
        const d = str(r.decision_date);
        if (d) filed.set(String(r.case_number), d.slice(0, 10));
      }
    } catch (error) {
      log.error("pwd_cases unreadable; requests without an event wait", { error });
    }
  }
  for (const r of rows) {
    const caseNumber = String(r.case_number);
    const slug = str(r.employer_slug);
    const at = seen.get(caseNumber);
    const issuedOn = at && at > 0 ? dayDolActed(at) : filed.get(caseNumber);
    if (!slug || !issuedOn) continue;
    out.set(caseNumber, { slug, employerName: str(r.employer_name), jobTitle: str(r.job_title), issuedOn });
  }
  return out;
}

/**
 * The employer's PERM filings on or after `since`, every spelling of it
 * included, and whether the read stopped at PERMS_READ (older ones then go
 * unseen). Falls back to its own slug when the page map can't be read.
 */
export async function permsSince(slug: string, since: string): Promise<{ rows: PermCandidate[]; cut: boolean }> {
  const toRows = (rows: Row[]) => ({
    rows: rows.flatMap((r): PermCandidate[] => {
      const caseNumber = str(r.case_number);
      const filingDate = str(r.filing_date);
      return caseNumber && filingDate
        ? [{ caseNumber, filingDate: filingDate.slice(0, 10), employerName: str(r.employer_name), jobTitle: str(r.job_title) }]
        : [];
    }),
    cut: rows.length >= PERMS_READ,
  });
  try {
    const [rows = []] = await query([
      {
        // One SELECT (the mirror refuses anything else, a WITH included): the
        // page the request's spelling belongs to, every spelling of that
        // page, and the spelling itself when the map doesn't know it.
        sql: `SELECT case_number, filing_date, employer_name, job_title FROM perm_live_recent
               WHERE employer_slug IN (
                 SELECT source_slug FROM employer_page_map
                  WHERE page_slug = coalesce((SELECT page_slug FROM employer_page_map WHERE source_slug = ?), ?)
                 UNION SELECT coalesce((SELECT page_slug FROM employer_page_map WHERE source_slug = ?), ?)
                 UNION SELECT ?
               ) AND filing_date >= ?
               ORDER BY filing_date DESC LIMIT ${PERMS_READ}`,
        args: [slug, slug, slug, slug, slug, since],
      },
    ]);
    return toRows(rows);
  } catch (error) {
    log.error("page map unreadable; matching on the request's own slug", { error });
    const [rows = []] = await query([
      {
        sql: `SELECT case_number, filing_date, employer_name, job_title FROM perm_live_recent
               WHERE employer_slug = ? AND filing_date >= ? ORDER BY filing_date DESC LIMIT ${PERMS_READ}`,
        args: [slug, since],
      },
    ]);
    return toRows(rows);
  }
}

/**
 * The PERMs to tell one follow of `request` about now, newest first: the employer's filings since the wage, picked by
 * the match rules against what this follow's address (an email, a browser, a chat) was already told and already
 * watches.
 */
export async function matchesToTell(
  request: WageRequest,
  state: { told: ReadonlySet<string>; watched: ReadonlySet<string>; toldCount: number },
): Promise<PermCandidate[]> {
  const { rows, cut } = await permsSince(request.slug, request.issuedOn);
  return pickCandidates({
    pwdTitle: request.jobTitle,
    since: request.issuedOn,
    rows,
    cut,
    told: state.told,
    watched: state.watched,
    toldCount: state.toldCount,
  }).send;
}
