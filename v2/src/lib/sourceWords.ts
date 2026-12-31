/**
 * What a page says about where a dataset comes from: whose data it is, and the agency's own publishing schedule.
 *
 * The registry row (data_freshness) is written by the ingest for its own upkeep, so its `source` can hold an address a
 * program asks and its `cadence` how often our program runs. Neither is a reader's business. Both pass through here on
 * the way out of the database (getFreshness), so no page, file or API answer can print them as stored. A new dataset
 * whose row names a tool or an address falls back to its short name.
 */
import { STATE_BULLETIN_PAGE } from "./constants/officialPages";
import { datasetKind, datasetLabel } from "./datasetCoverage";

const DOL_CASE_STATUS = "DOL's case status search (flag.dol.gov)";

/** Datasets whose registry row says how they're read: the words a page uses instead. */
const SOURCE_WORDS: Readonly<Record<string, string>> = {
  "perm-case-status": DOL_CASE_STATUS,
  "perm-case-status-full": DOL_CASE_STATUS,
  "decisions-observed": DOL_CASE_STATUS,
  "stage-cohorts": DOL_CASE_STATUS,
  "review-stages": DOL_CASE_STATUS,
  "live-recent": DOL_CASE_STATUS,
  "pwd-status": DOL_CASE_STATUS,
  "lca-status": DOL_CASE_STATUS,
  "seasonal-status": DOL_CASE_STATUS,
  "seasonal-postings": "SeasonalJobs.dol.gov (DOL)",
  "daily-decisions": "DOL's disclosure files",
  "rfi-funnel": "DOL's case statuses, and an earlier outside record of them",
  "visa-bulletin": "State Department visa bulletin (travel.state.gov)",
  "iv-scheduling": "State Department's IV Scheduling Status Tool (travel.state.gov)",
  "nvc-waiting-list": "State Department's yearly waiting list report (travel.state.gov)",
  "policy-notices": "Federal Register (federalregister.gov)",
  "policy-notices-pi": "Federal Register public inspection (federalregister.gov)",
  "policy-notices-wh": "White House presidential actions (whitehouse.gov)",
  "policy-notices-embassies": "U.S. embassies' visa news",
  "uscis-i140-times": "USCIS processing times page (egov.uscis.gov)",
  "uscis-sample": "Our large sample of USCIS receipts",
  "sam-exclusions": "SAM.gov exclusions, public extract",
};

/** Words that say how a source is read. */
const HOW = /recaptcha|\bapi\b|\bscripts?\b|browser|robots|mirror|internet archive|\bfeeds?\b|\bvia\b|\bdirect\b|automated|copied|perm_case|\bsweep|re-read/i;

export function publicSource(dataset: string, stored: string): string {
  const words = SOURCE_WORDS[dataset];
  if (words) return words;
  // People's own reports: the page says so in its own words, and a group's or a sheet's address isn't printed.
  if (datasetKind(dataset) === "community") return datasetLabel(dataset);
  return HOW.test(stored) ? datasetLabel(dataset) : stored;
}

/** A bulletin's own page at State, or State's page of every bulletin when the stored source is a note on how it was read. */
export const bulletinSource = (stored: string | null | undefined): string => (stored?.startsWith("https://") ? stored : STATE_BULLETIN_PAGE);

/** The start of a schedule that's the agency's own ("Quarterly", "monthly, posted months late", "closed May 2021"). */
const AGENCY_SCHEDULE = /^(quarterly|monthly|yearly|twice a year|closed|spring and fall)/i;
/** A clause about our own reading of it. */
const OUR_READING = /\b(read|copied|checked|browser|scripts?|run|hand)\b/i;

/** The agency's publishing schedule, or "" when the row says only how often this site reads it. */
export function publicCadence(stored: string): string {
  if (!AGENCY_SCHEDULE.test(stored)) return "";
  return stored
    .split(/[;,]\s*/)
    .filter((part, i) => i === 0 || !OUR_READING.test(part))
    .join(", ");
}
