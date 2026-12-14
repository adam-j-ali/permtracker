/**
 * Every list of records the master search reads (src/lib/search/records.ts), declared once each: its table, its fields
 * and how each is found, its order, its rows' pages and where its rows come from. The columns are the ones the scripts
 * that build each table write (named beside each set); a field's `sql` is the only thing of a set written into a
 * statement.
 *
 * Employers (Dec 14 2026): the PERM employers (perm_entities), the H-1B employer rankings (h1b_employer_ranks) and
 * USCIS's H-1B Employer Data Hub as it publishes it (uscis_h1b_employers). Law firms: the PERM law firms
 * (perm_entities), the law firm rankings (firm_ranks) and each firm's work outside PERM (firm_programs).
 */

import type { RecordField, RecordSet } from "./records";
import { H1B_KINDS } from "@/lib/uscisH1b";
import { SECTOR_GROUPS, sectorRange } from "@/lib/naicsSectors";
import { US_STATE_NAMES } from "@/lib/usStateNames";

const YES_NO: Record<string, string> = { "1": "Yes", "0": "No" };
const STATE_RE = /^[A-Z]{2}$/;
const STATES: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])),
);
const COUNT_BANDS = [1, 2, 10, 100, 1000] as const;
const WAGE_BANDS = [0, 50_000, 100_000, 150_000, 200_000] as const;
const DAY_BANDS = [0, 180, 365, 540, 730] as const;

const count = (key: string, label: string, over: Partial<RecordField> = {}): RecordField => ({
  key,
  label,
  kind: "number",
  sql: key,
  unit: "count",
  sum: true,
  ...over,
});

/** An employer page, by its slug in the address. */
const employerPage = (match: string): RecordField => ({ key: "page", label: "Employer page", kind: "page", sql: "", match });

/**
 * PERM employers: one row per employer page, from DOL's PERM disclosure files (scripts/db_migrate_public.py writes
 * `perm_entities`; scripts/build_entity_detail.py fills `recent_12m` each night).
 */
const PERM_EMPLOYERS: RecordSet = {
  key: "perm-employers",
  label: "Employers with PERM filings",
  one: "employer",
  many: "employers",
  family: "employer",
  table: "perm_entities",
  base: "kind = 'employer'",
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    count("total", "PERM filings", { bands: COUNT_BANDS }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("recent_12m", "Filed in the last 12 months", { bands: [0, 1, 10, 100] }),
    { key: "median_days", label: "Median days to a decision", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
    { key: "median_annual_wage", label: "Median yearly wage", kind: "number", sql: "median_annual_wage", unit: "dollars", bands: WAGE_BANDS },
    { key: "rank", label: "Rank by filings", kind: "number", sql: "rank", unit: "rank" },
    employerPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug" },
  tie: ["slug"],
  sort: { key: "total", dir: "desc" },
  lead: ["total", "certified", "denied"],
  publishedOnly: true,
  source:
    "From DOL's PERM disclosure files: one row for each employer page, counting every spelling DOL printed for it. Certified and denied are DOL's decisions; the last 12 months adds what DOL's live record shows.",
};

/**
 * The H-1B employer rankings: each fiscal year and place's 100 employers with the most certified H-1B LCAs and the 100
 * with the most USCIS approvals (scripts/build_h1b_ranks.py writes `h1b_employer_ranks`).
 */
const H1B_RANKS: RecordSet = {
  key: "h1b-ranks",
  label: "H-1B employer rankings",
  one: "ranked employer",
  many: "ranked employers",
  family: "employer",
  table: "h1b_employer_ranks",
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2009 },
    {
      key: "state",
      label: "Place",
      kind: "choice",
      sql: "state",
      choices: { US: "Whole country", ...STATES },
      pattern: STATE_RE,
      note: "Each place holds its own top 100. An LCA counts where the job is; a USCIS approval where the employer files from.",
    },
    { key: "rank_lca", label: "Rank by certified LCAs", kind: "number", sql: "rank_lca", unit: "rank" },
    { key: "rank_uscis", label: "Rank by USCIS approvals", kind: "number", sql: "rank_uscis", unit: "rank" },
    count("lcas", "Certified H-1B LCAs", { bands: [1, 100, 1000, 10_000] }),
    count("positions", "Positions the LCAs cover"),
    count("transfers", "Positions marked change of employer"),
    count("senior", "LCAs at wage level III or IV"),
    count("leveled", "LCAs with a wage level"),
    { key: "wage_median", label: "Median yearly wage", kind: "number", sql: "wage_median", unit: "dollars", bands: WAGE_BANDS },
    count("uscis_appr", "USCIS H-1B approvals", { bands: [0, 1, 100, 1000, 10_000] }),
    count("uscis_new", "New employment approvals"),
    count("uscis_den", "USCIS H-1B denials"),
    { key: "dependent", label: "H-1B dependent", kind: "choice", sql: "dependent", numeric: true, choices: YES_NO },
    count("willful", "LCAs declaring a willful violation"),
    count("on_hold", "PERM cases on hold today", { sum: false }),
    count("warn_2y", "WARN layoff notices in two years", { sum: false }),
    { key: "debarred", label: "Debarred today", kind: "choice", sql: "debarred", numeric: true, choices: YES_NO },
    employerPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug", linked: "linked" },
  tie: ["fy", "state", "slug"],
  sort: { key: "lcas", dir: "desc" },
  lead: ["fy", "state", "lcas", "uscis_appr"],
  start: { filters: { state: ["US"] } },
  pageView: { sort: { key: "fy", dir: "desc" } },
  // No index leads with `slug` (Dec 14 2026: one page's rows took about a second on the live database), so a name under
  // the box doesn't offer them until one is installed.
  lookup: false,
  source:
    "From DOL's H-1B LCA disclosure files and USCIS's H-1B Employer Data Hub (FY2009 on): each fiscal year and place holds the 100 employers with the most certified H-1B LCAs and the 100 with the most USCIS approvals. The whole country is its own place, so a sum over every place counts an employer more than once. The hold, layoff and debarment figures describe the employer today.",
};

const APPROVED = H1B_KINDS.map((k) => `${k.key}_appr`).join(" + ");
const DENIED = H1B_KINDS.map((k) => `${k.key}_den`).join(" + ");

/**
 * USCIS's H-1B Employer Data Hub as USCIS publishes it: workers approved and denied on the first decision, per
 * petitioner, address and fiscal year (scripts/ingest_uscis_h1b_hub.py writes `uscis_h1b_employers`, 1.1 million rows).
 * Read up to three fiscal years at a time, unless an employer page narrows it through its index.
 */
const H1B_APPROVALS: RecordSet = {
  key: "h1b-approvals",
  label: "USCIS H-1B approvals by petitioner",
  one: "petitioner row",
  many: "petitioner rows",
  family: "employer",
  table: "uscis_h1b_employers",
  fields: [
    { key: "employer", label: "Petitioner", kind: "text", sql: "employer", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2009 },
    { key: "state", label: "Petitioner state", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "city", label: "City", kind: "text", sql: "city", group: true },
    { key: "zip", label: "ZIP code", kind: "text", sql: "zip" },
    {
      key: "naics_sector",
      label: "Industry",
      kind: "choice",
      sql: "naics_sector",
      // USCIS prints a sector as Census writes its range ("31-33" for Manufacturing), as the case search does.
      choices: Object.fromEntries(SECTOR_GROUPS.map((g) => [sectorRange(g), `${g.label} (${sectorRange(g)})`])),
    },
    { key: "tax_id4", label: "Tax ID, last four", kind: "text", sql: "tax_id4" },
    count("approvals", "Approved", { sql: `(${APPROVED})`, bands: [0, 1, 10, 100, 1000] }),
    count("denials", "Denied", { sql: `(${DENIED})`, bands: [0, 1, 10, 100] }),
    ...H1B_KINDS.flatMap((k) => [count(`${k.key}_appr`, `${k.label}, approved`), count(`${k.key}_den`, `${k.label}, denied`)]),
    employerPage("employer_slug IN (SELECT source_slug FROM employer_page_map WHERE page_slug = ? UNION SELECT ?)"),
  ],
  title: "employer",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["fy", "employer", "naics_sector", "city", "state", "zip", "tax_id4"],
  sort: { key: "approvals", dir: "desc" },
  lead: ["fy", "state", "approvals", "denials"],
  bound: { field: "fy", max: 3, unless: ["page"] },
  pageView: { group: ["fy"], sort: { key: "fy", dir: "desc" } },
  source:
    "From USCIS's H-1B Employer Data Hub: the workers USCIS approved and denied on its first decision, for each petitioner, address and fiscal year, by the kind of petition. Appeals, revocations and petitions still pending aren't in it. The state is the petitioner's address.",
};

/** A law firm page, by its slug in the address. */
const firmPage = (match: string): RecordField => ({ key: "page", label: "Law firm page", kind: "page", sql: "", match });

/**
 * Law firms with PERM filings: one row per law firm page, from DOL's PERM disclosure files (perm_entities, kind
 * 'attorney', written by scripts/db_migrate_public.py like the employers).
 */
const PERM_FIRMS: RecordSet = {
  key: "perm-firms",
  label: "Law firms with PERM filings",
  one: "law firm",
  many: "law firms",
  family: "firm",
  table: "perm_entities",
  base: "kind = 'attorney'",
  fields: [
    { key: "name", label: "Law firm", kind: "text", sql: "name", words: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    count("total", "PERM filings", { bands: COUNT_BANDS }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("recent_12m", "Filed in the last 12 months", { bands: [0, 1, 10, 100] }),
    { key: "median_days", label: "Median days to a decision", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
    { key: "median_annual_wage", label: "Median yearly wage", kind: "number", sql: "median_annual_wage", unit: "dollars", bands: WAGE_BANDS },
    { key: "rank", label: "Rank by filings", kind: "number", sql: "rank", unit: "rank" },
    firmPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "attorney", slug: "slug" },
  tie: ["slug"],
  sort: { key: "total", dir: "desc" },
  lead: ["state", "total", "certified"],
  publishedOnly: true,
  source:
    "From DOL's PERM disclosure files: one row for each law firm page, counting every spelling DOL printed for it. DOL names the law firm on a filing, never the attorney. Certified and denied are DOL's decisions; the last 12 months adds what DOL's live record shows.",
};

/**
 * The law firm rankings: each program, fiscal year and place's 100 firms with the most filings (scripts/build_firm_ranks.py
 * writes `firm_ranks`).
 */
const FIRM_RANKS: RecordSet = {
  key: "firm-ranks",
  label: "Law firm rankings",
  one: "ranked law firm",
  many: "ranked law firms",
  family: "firm",
  table: "firm_ranks",
  fields: [
    { key: "name", label: "Law firm", kind: "text", sql: "name", words: true, group: true },
    { key: "program", label: "Program", kind: "choice", sql: "program", choices: { perm: "PERM", lca: "H-1B LCAs" } },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2015 },
    {
      key: "state",
      label: "Place",
      kind: "choice",
      sql: "state",
      choices: { US: "Whole country", ...STATES },
      pattern: STATE_RE,
      note: "Each place holds its own top 100, by where the job is.",
    },
    { key: "rank", label: "Rank", kind: "number", sql: "rank", unit: "rank" },
    { key: "prev_rank", label: "Rank the year before", kind: "number", sql: "prev_rank", unit: "rank" },
    count("filings", "Filings", { bands: [1, 10, 100, 1000, 10_000] }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("withdrawn", "Withdrawn"),
    count("positions", "Positions"),
    count("employers", "Employers filed for", { sum: false }),
    { key: "median_days", label: "Median days to certification", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
    firmPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "attorney", slug: "slug", linked: "linked" },
  tie: ["program", "fy", "state", "slug"],
  sort: { key: "filings", dir: "desc" },
  lead: ["program", "fy", "filings", "certified"],
  start: { filters: { state: ["US"] } },
  pageView: { sort: { key: "fy", dir: "desc" } },
  // No index leads with `slug` (Dec 14 2026: one firm's rows took about 0.9 s on the live database).
  lookup: false,
  source:
    "From DOL's PERM disclosure files (FY2015 on: the cases DOL decided each year) and its H-1B LCA files (FY2019 on: certified H-1B LCAs and the positions they cover): each program, fiscal year and place holds the 100 law firms with the most filings. The whole country is its own place, so a sum over every place counts a firm more than once. DOL names the law firm, never the attorney.",
};

/** The firm's name, from its page: `firm_programs` keys each row by the page alone. */
const FIRM_NAME = "(SELECT name FROM perm_entities WHERE kind = 'attorney' AND slug = firm_programs.page_slug)";

/**
 * Each law firm's work outside PERM, one row per firm page and program, worked out each night
 * (scripts/build_firm_programs.py writes `firm_programs`).
 */
const FIRM_PROGRAMS: RecordSet = {
  key: "firm-programs",
  label: "Law firms in H-1B, wage request and seasonal filings",
  one: "firm and program",
  many: "firms and programs",
  family: "firm",
  table: "firm_programs",
  fields: [
    { key: "name", label: "Law firm", kind: "text", sql: FIRM_NAME, words: true },
    {
      key: "program",
      label: "Program",
      kind: "choice",
      sql: "program",
      choices: { lca: "H-1B LCAs", pwd: "Wage requests", seasonal: "H-2A, H-2B and CW-1" },
    },
    count("filings", "Filings", { bands: [1, 10, 100, 1000, 10_000] }),
    count("certified", "Certified"),
    { key: "first_decided", label: "First decided", kind: "date", sql: "first_decided" },
    { key: "last_decided", label: "Last decided", kind: "date", sql: "last_decided" },
    {
      key: "employers",
      label: "Filed for an employer named",
      kind: "text",
      sql: "employers",
      names: "employer",
      list: { name: "$.name", slug: "$.slug" },
      column: false,
      note: "Looks in the eight employers the firm filed for most in that program.",
    },
    firmPage("page_slug = ?"),
  ],
  title: "name",
  link: { kind: "attorney", slug: "page_slug" },
  tie: ["page_slug", "program"],
  sort: { key: "filings", dir: "desc" },
  lead: ["program", "filings", "certified", "last_decided"],
  publishedOnly: true,
  source:
    "From DOL's H-1B LCA, prevailing wage request and H-2A, H-2B and CW-1 disclosure files, worked out each night: one row for each law firm page and program, the filings that name the firm under any of its spellings. Certified is blank for wage requests, whose outcome is a wage.",
};

export const RECORD_SETS: readonly RecordSet[] = [PERM_EMPLOYERS, H1B_RANKS, H1B_APPROVALS, PERM_FIRMS, FIRM_RANKS, FIRM_PROGRAMS];
