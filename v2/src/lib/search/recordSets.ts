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

import { CROSSINGS, LANES as BORDER_LANES } from "@/lib/borderWaits";
import { AIRPORTS } from "@/lib/airportWaits";
import { GREEN_CARD_FIELD_LABELS } from "@convex/lib/perm/greenCard";
import type { RecordField, RecordSet } from "./records";
import { LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT } from "@convex/lib/bulletinLineNames";
import { CATEGORIES, COUNTRIES, RFE_NOTICES, RFE_OUTCOMES, ROUTES } from "@convex/lib/communityTimeline";
import { BOARD_STOPS, dayColumn, RFE_COLUMN_FORMS } from "@convex/lib/listedRows";
import { LISTED_SEARCH_OPEN } from "@convex/lib/listedSearchText";
import { ASYLUM_COUNTS, ASYLUM_COUNTS_SET } from "@/lib/asylumOfficeCounts";
import { KIND_WORDS } from "@/lib/capExempt";
import { MIN_DECIDED_FOR_MEDIAN } from "@/lib/entityPayload";
import { ALL_CATEGORIES } from "@/lib/consular/issuanceCategories";
import { IV_CATEGORY_LABEL } from "@/lib/consular/scheduling";
import { DEPARTMENT_KEY } from "@/lib/consular/waitPosts";
import { WAIT_COLUMNS, waitColumnChoice } from "@/lib/visaWaitColumns";
import { H1B_KINDS } from "@/lib/uscisH1b";
import { H2A_FIRST_FY } from "@/lib/uscisH2a";
import { RFE_VISAS } from "@/lib/uscisRfe";
import { PREMIUM_ROWS } from "@/lib/premiumPage";
import { BOARD_FORMS } from "@/lib/uscisBoard";
import { SECTOR_GROUPS, sectorRange } from "@/lib/naicsSectors";
import { AEWR_DOC } from "@/lib/aewr";
import { OHSS_DOC } from "@/lib/ohssYearbook";
import { ANNUAL_REPORT_DOC } from "@/lib/uscisAnnualReport";
import { SIV_DOC } from "@/lib/siv";
import { H1B_ANNUAL_DOC } from "@/lib/h1bAnnual";
import { DOL_YEARLY_DOC, DOL_YEARLY_NAMES, DOL_YEARLY_PROGRAMS } from "@/lib/dolYearly";
import { LAYOFF_DOC, LAYOFF_PATH } from "@/lib/layoffDisclosures";
import { TWO_YEARS_DOC } from "@/lib/layoffTwoYears";
import { APPEAL_CUSTODY, APPEAL_FILERS, APPEAL_KINDS, APPEAL_OUTCOME_WORDS, APPEALS_PATH, APPEALS_SET } from "@/lib/eoirAppeals";
import { OSHA_TYPE_WORDS } from "@/lib/oshaTypes";
import { SHOWN_NOTICE } from "@convex/lib/policyNoticeMark";
import { TAA_OUTCOME_WORDS } from "@/lib/taaOutcomes";
import { FIRST_QUARTERS_FY, LATE_RECEIPT_FAMILIES } from "@/lib/uscisFigures";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import reported from "../../../scripts/data/reported_steps.json";
import { ACCOUNT_CODE_INFO, SILENT_ONLY } from "@/lib/uscis/accountCodes";
import { HOURS_PER_YEAR } from "@/lib/wageFormat";

const YES_NO: Record<string, string> = { "1": "Yes", "0": "No" };
const STATE_RE = /^[A-Z]{2}$/;
const STATES: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])),
);
const COUNT_BANDS = [1, 2, 10, 100, 1000] as const;
const WAGE_BANDS = [0, 50_000, 100_000, 150_000, 200_000] as const;
const DAY_BANDS = [0, 180, 365, 540, 730] as const;

/** The panel's headings for the lists, in the order it shows them. */
const ENTITIES = "Employers and law firms, as rows";

const MONTH = /^\d{4}-\d{2}$/;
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
 * How long a page's cases took over the last 12 months, the figures its page shows (scripts/build_wait_trends.py
 * entity_times writes them each night): a median only from MIN_DECIDED_FOR_MEDIAN decisions, else empty, and the count
 * it rests on. An employer's PERM wait takes the decisions our sweep watched after DOL's files end; a firm's is the
 * files' alone.
 */
const ENTITY_WAITS: readonly RecordField[] = [
  { key: "perm_12m_p50", label: "Typical days to a PERM decision, last 12 months", kind: "number", sql: "perm_12m_p50", unit: "days", bands: DAY_BANDS },
  count("perm_12m_n", "PERM cases decided in the last 12 months", { bands: [0, 1, 10, 100] }),
  { key: "pwd_12m_p50", label: "Typical days to a wage determination, last 12 months", kind: "number", sql: "pwd_12m_p50", unit: "days", bands: [0, 60, 90, 120, 180] },
  count("pwd_12m_n", "Wage requests determined in the last 12 months", { bands: [0, 1, 10, 100] }),
];
/** Added to perm_entities by that build's first run: until then the lists that read them say they're being added. */
const ENTITY_WAIT_COLUMNS = ENTITY_WAITS.map((f) => f.sql);

/**
 * PERM employers: one row per employer page, from DOL's PERM disclosure files (scripts/db_migrate_public.py writes
 * `perm_entities`; scripts/build_entity_detail.py fills `recent_12m` each night).
 */
const PERM_EMPLOYERS: RecordSet = {
  key: "perm-employers",
  label: "Employers with PERM filings",
  one: "employer",
  many: "employers",
  shelf: ENTITIES,
  family: "employer",
  table: "perm_entities",
  base: "kind = 'employer'",
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    count("total", "PERM filings", { bands: COUNT_BANDS }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("recent_12m", "Filed in the last 12 months", { bands: [0, 1, 10, 100] }),
    { key: "median_days", label: "Typical days to a decision", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
    ...ENTITY_WAITS,
    { key: "median_annual_wage", label: "Typical yearly wage", kind: "number", sql: "median_annual_wage", unit: "dollars", bands: WAGE_BANDS },
    { key: "rank", label: "Rank by filings", kind: "number", sql: "rank", unit: "rank" },
    employerPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug" },
  tie: ["slug"],
  sort: { key: "total", dir: "desc" },
  lead: ["total", "certified", "denied"],
  pending: ENTITY_WAIT_COLUMNS,
  source:
    "From DOL's PERM disclosure files: one row for each employer page, counting every spelling DOL printed for it. Certified and denied are DOL's decisions; the last 12 months adds what DOL's live record shows. " +
    `The PERM wait counts decisions in the last 365 days, DOL's files and then the decisions this site watched, and the wage request's the 365 days to DOL's newest wage file, with a typical figure from ${MIN_DECIDED_FOR_MEDIAN} decisions on.`,
};

/**
 * The H-1B employer rankings: each fiscal year and place's 100 employers with the most certified H-1B LCAs and the 100
 * with the most USCIS approvals (scripts/build_h1b_ranks.py writes `h1b_employer_ranks`).
 */
const H1B_RANKS: RecordSet = {
  key: "h1b-ranks",
  label: "H-1B employer rankings",
  // A row is one employer's place in one year and place's list, so Infosys is many rows: "148,999 ranked employers"
  // over-counted the employers.
  one: "ranking",
  many: "rankings",
  shelf: ENTITIES,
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
    count("senior", "LCAs naming wage level III or IV"),
    count("leveled", "LCAs with a wage level"),
    { key: "wage_median", label: "Typical yearly wage", kind: "number", sql: "wage_median", unit: "dollars", bands: WAGE_BANDS },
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
  shelf: ENTITIES,
  family: "employer",
  table: "uscis_h1b_employers",
  fields: [
    { key: "employer", label: "Petitioner", kind: "text", sql: "employer", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2009 },
    { key: "state", label: "Petitioner state", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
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
  time: { dates: [{ field: "fy", finest: "fy" }], figure: "approvals" },
  source:
    "From USCIS's H-1B Employer Data Hub: the workers USCIS approved and denied on its first decision, for each petitioner, address and fiscal year, by the kind of petition. Appeals, revocations and petitions still pending aren't in it. The state is the petitioner's address.",
};

/**
 * USCIS's H-2A Employer Data Hub: WORKERS approved and denied on the first decision, per employer, city and fiscal
 * year (scripts/ingest_uscis_h2a_hub.py writes `uscis_h2a_employers`). Read up to three fiscal years at a time.
 */
const H2A_APPROVALS: RecordSet = {
  key: "h2a-approvals",
  label: "USCIS H-2A workers by employer",
  one: "employer row",
  many: "employer rows",
  shelf: ENTITIES,
  family: "employer",
  table: "uscis_h2a_employers",
  fields: [
    { key: "employer", label: "Employer", kind: "text", sql: "employer", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: H2A_FIRST_FY },
    { key: "state", label: "Employer state", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
    {
      key: "naics_sector",
      label: "Industry",
      kind: "choice",
      sql: "naics_sector",
      choices: Object.fromEntries(SECTOR_GROUPS.map((g) => [sectorRange(g), `${g.label} (${sectorRange(g)})`])),
    },
    count("approvals", "Workers approved", { sql: `(${APPROVED})`, bands: [0, 1, 10, 100, 1000] }),
    count("denials", "Workers denied", { sql: `(${DENIED})`, bands: [0, 1, 10, 100] }),
    ...H1B_KINDS.flatMap((k) => [
      count(`${k.key}_appr`, `${k.label}, workers approved`),
      count(`${k.key}_den`, `${k.label}, workers denied`),
    ]),
    employerPage("employer_slug IN (SELECT source_slug FROM employer_page_map WHERE page_slug = ? UNION SELECT ?)"),
  ],
  title: "employer",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["fy", "employer", "naics_sector", "city", "state"],
  sort: { key: "approvals", dir: "desc" },
  lead: ["fy", "state", "approvals", "denials"],
  bound: { field: "fy", max: 3, unless: ["page"] },
  pageView: { group: ["fy"], sort: { key: "fy", dir: "desc" } },
  time: { dates: [{ field: "fy", finest: "fy" }], figure: "approvals" },
  source:
    "From USCIS's H-2A Employer Data Hub: the workers (not petitions) USCIS approved and denied on its first decision, for each employer, city and fiscal year, by the kind of petition. Appeals, revocations and petitions still pending aren't in it. The state is the employer's petition address.",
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
  shelf: ENTITIES,
  family: "firm",
  table: "perm_entities",
  base: "kind = 'attorney'",
  fields: [
    { key: "name", label: "Law firm", kind: "text", sql: "name", words: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    count("total", "PERM filings", { bands: COUNT_BANDS }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("recent_12m", "Filed in the last 12 months and already decided", { bands: [0, 1, 10, 100] }),
    { key: "median_days", label: "Typical days to a decision", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
    ...ENTITY_WAITS,
    { key: "median_annual_wage", label: "Typical yearly wage", kind: "number", sql: "median_annual_wage", unit: "dollars", bands: WAGE_BANDS },
    { key: "rank", label: "Rank by filings", kind: "number", sql: "rank", unit: "rank" },
    firmPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "attorney", slug: "slug" },
  tie: ["slug"],
  sort: { key: "total", dir: "desc" },
  lead: ["state", "total", "certified"],
  pending: ENTITY_WAIT_COLUMNS,
  source:
    "From DOL's PERM disclosure files: one row for each law firm page, counting every spelling DOL printed for it. DOL names the law firm on a filing, never the attorney. Certified and denied are DOL's decisions. DOL's live record names no law firm, so a filing shows here only once a file prints its decision. " +
    `The PERM wait counts decisions in the 365 days to DOL's newest PERM file, and the wage request's the 365 days to its newest wage file, with a typical figure from ${MIN_DECIDED_FOR_MEDIAN} decisions on.`,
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
  shelf: ENTITIES,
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
    { key: "median_days", label: "Typical days to certification", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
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
  shelf: ENTITIES,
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
  source:
    "From DOL's H-1B LCA, prevailing wage request and H-2A, H-2B and CW-1 disclosure files: one row for each law firm page and program, the filings that name the firm under any of its spellings. Certified is blank for wage requests, whose outcome is a wage.",
};

/** Each first letter of a slug as a range of the slug's index: "a" is every slug from "a" up to "b". */
const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const LETTER_CHOICES: Record<string, string> = { ...Object.fromEntries(LETTERS.map((c) => [c, c.toUpperCase()])), "0-9": "0 to 9" };
// A slug holds only a to z, 0 to 9 and hyphens, all below "{", the character after "z".
const LETTER_RANGES: Record<string, readonly [string, string]> = {
  ...Object.fromEntries(LETTERS.map((c) => [c, [c, String.fromCharCode(c.charCodeAt(0) + 1)] as const])),
  "0-9": ["0", ":"],
};

/**
 * Employers with no PERM page: those whose filings are H-1B LCAs, wage requests, or H-2A, H-2B and CW-1 applications
 * only, one row per employer page (scripts/build_employer_map.py writes `employer_other_index` each night, 440,000
 * rows). Read one letter at a time through the slug's own index, A to Z in that index's order, unless a page narrows it
 * (Dec 14 2026 on the live database: a word looked for across every row took 6.6 s; letter A's first page A to Z
 * 0.09 s, but its count with the withheld-name check 2.6 s, its rows sorted by filings 1.1 s and its figures added up
 * 3.3 s, each reading every row of the letter from wherever it sits in the table). So it reads nothing until the
 * covering index by slug below exists, and says it's being added.
 */
const OTHER_EMPLOYERS: RecordSet = {
  key: "other-employers",
  label: "Employers with H-1B, wage request or seasonal filings only",
  one: "employer",
  many: "employers",
  shelf: ENTITIES,
  family: "employer",
  table: "employer_other_index",
  fields: [
    {
      key: "letter",
      label: "First letter",
      kind: "choice",
      sql: "slug",
      choices: LETTER_CHOICES,
      ranges: LETTER_RANGES,
      note: "The list is read one letter at a time. An employer's own page, picked by its name, reads whatever its letter.",
    },
    // A to Z in the slug's order, which its index gives, so a letter's first page reads 25 rows, not every one.
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true, order: "slug" },
    // Not added up: a sum reads every row of the letter, scattered through the table (3.3 s for A), where the count
    // alone walks the slug's index.
    count("cases", "Filings, every program", { bands: [1, 10, 100, 1000, 10_000], sum: false }),
    count("lca", "H-1B LCAs", { bands: [0, 1, 10, 100, 1000], sum: false }),
    count("pwd", "Wage requests", { bands: [0, 1, 10, 100], sum: false }),
    count("h2a", "H-2A filings", { sum: false }),
    count("h2b", "H-2B filings", { sum: false }),
    count("cw1", "CW-1 filings", { sum: false }),
    count("perm", "PERM cases in older files", { sum: false }),
    { key: "first_filed", label: "First filed", kind: "date", sql: "first_filed" },
    employerPage("slug = ?"),
  ],
  // Every read of a letter needs each row's name (the withheld-name check, the box's words) and figures: without
  // this index holding them in slug order, each walks the letter's rows wherever they sit (2.6 s for A's count).
  index: "employer_other_index_by_slug",
  title: "name",
  link: { kind: "employer", slug: "slug", mapped: true },
  tie: ["slug"],
  sort: { key: "name", dir: "asc" },
  lead: ["cases", "lca", "pwd"],
  bound: { field: "letter", max: 1, unless: ["page"], open: "a", words: { one: "letter", many: "letters" } },
  source:
    "From DOL's H-1B LCA, prevailing wage request and H-2A, H-2B and CW-1 files: one row for each employer page with no PERM case in DOL's current files or its case status, counting every spelling DOL printed for it. PERM cases in older files are those in DOL's FY2008 to FY2023 files under a spelling no PERM page answers to.",
};

/**
 * H-1B lottery registrations per employer name and lottery year, FY2021 to FY2024, from USCIS's records released
 * under FOIA (scripts/ingest_h1b_lottery_foia.py writes `h1b_lottery_employers`, about 200,000 rows). Read one lottery
 * year at a time, unless an employer page narrows it through its index (Dec 14 2026 on the live database, sorted by
 * registrations: one year 0.74 s, two 1.04 s; one employer page's years 0.1 s).
 */
const H1B_LOTTERY: RecordSet = {
  key: "h1b-lottery",
  label: "H-1B lottery registrations by employer",
  one: "employer and year",
  many: "employers and years",
  shelf: ENTITIES,
  family: "employer",
  table: "h1b_lottery_employers",
  fields: [
    { key: "employer", label: "Employer", kind: "text", sql: "employer", words: true, group: true },
    { key: "fy", label: "Lottery year", kind: "choice", sql: "fy", numeric: true, choices: { "2024": "FY2024", "2023": "FY2023", "2022": "FY2022", "2021": "FY2021" } },
    count("registrations", "Registrations", { bands: [1, 10, 100, 1000, 10_000] }),
    count("selected", "Selected"),
    count("petitioned", "Petitions filed"),
    count("approved", "Approved"),
    count("denied", "Denied"),
    {
      key: "selected_share",
      label: "Share selected",
      kind: "number",
      sql: "ROUND(100.0 * selected / NULLIF(registrations, 0), 1)",
      unit: "percent",
      bands: [0, 10, 25, 50, 75],
    },
    employerPage("employer_slug IN (SELECT source_slug FROM employer_page_map WHERE page_slug = ? UNION SELECT ?)"),
  ],
  title: "employer",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["fy", "employer"],
  sort: { key: "registrations", dir: "desc" },
  lead: ["fy", "registrations", "selected", "approved"],
  bound: { field: "fy", max: 1, unless: ["page"], words: { one: "lottery year", many: "lottery years" } },
  pageView: { group: ["fy"], sort: { key: "fy", dir: "desc" } },
  source:
    "From USCIS's H-1B cap registrations for lottery years FY2021 to FY2024, released under the Freedom of Information Act (sourced from USCIS and obtained by Bloomberg): each employer name's registrations, how many were selected, the petitions filed and USCIS's first decision on them. A frozen snapshot USCIS queried in May 2024. Registrations USCIS withheld carry no employer and aren't in it.",
};

/**
 * Employers likely exempt from the H-1B cap: each employer page whose wage requests mostly say the American
 * Competitiveness and Workforce Improvement Act covers it, with the name its page shows and the state its requests
 * name most (scripts/build_cap_exempt.py writes `cap_exempt_employers`; the name and state since Dec 14 2026, when a
 * name looked up in three page tables a row at a time took over a second on the live database).
 */
const CAP_EXEMPT: RecordSet = {
  key: "cap-exempt",
  label: "Employers likely exempt from the H-1B cap",
  one: "employer",
  many: "employers",
  shelf: ENTITIES,
  family: "employer",
  table: "cap_exempt_employers",
  pending: ["name", "state"],
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    {
      key: "kind",
      label: "Kind",
      kind: "choice",
      sql: "kind",
      choices: Object.fromEntries(Object.entries(KIND_WORDS).map(([k, w]) => [k, w.one])),
    },
    count("requests", "Wage requests saying it's covered", { bands: [1, 10, 100, 1000] }),
    count("answered", "Wage requests answering"),
    {
      key: "covered_share",
      label: "Share saying it's covered",
      kind: "number",
      sql: "ROUND(100.0 * requests / NULLIF(answered, 0), 1)",
      unit: "percent",
      bands: [50, 75, 90, 100],
    },
    employerPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug", mapped: true },
  tie: ["slug"],
  sort: { key: "requests", dir: "desc" },
  lead: ["kind", "state", "requests"],
  source:
    "From DOL's prevailing wage requests, each of which asks whether the American Competitiveness and Workforce Improvement Act covers the employer: an employer is listed when most of its requests that answer say it does, under the kind it named most (a college or university, a nonprofit affiliated with one, or a research organization). That's the employer's own answer to DOL, not a USCIS finding, so it's likely exempt from the H-1B cap, not certainly.",
};

/**
 * ICE's yearly lists of the 200 employers with the most F-1 students on OPT (with its STEM extension) and on CPT
 * (scripts/ingest_sevp_top_employers.py writes `sevp_top_employers`). ICE names an employer its own way ("Amazon"),
 * never a legal entity, so a row links to the lists' page rather than claim an employer page.
 */
const OPT_EMPLOYERS: RecordSet = {
  key: "opt-employers",
  label: "ICE's top OPT and CPT employers",
  one: "listed employer",
  many: "listed employers",
  shelf: ENTITIES,
  family: "employer",
  table: "sevp_top_employers",
  fields: [
    { key: "employer", label: "Employer, as ICE names it", kind: "text", sql: "employer", words: true, group: true },
    { key: "year", label: "Year", kind: "choice", sql: "year", numeric: true, choices: { "2024": "2024", "2019": "2019", "2018": "2018", "2017": "2017" }, pattern: /^\d{4}$/ },
    { key: "list", label: "List", kind: "choice", sql: "list", choices: { opt: "OPT and STEM OPT", cpt: "CPT" } },
    { key: "rank", label: "Rank", kind: "number", sql: "rank", unit: "rank" },
    count("total", "Students", { bands: [1, 100, 500, 1000, 5000] }),
    count("opt", "On OPT"),
    count("stem_opt", "On the STEM OPT extension"),
    count("cpt", "On CPT"),
  ],
  title: "employer",
  rowLink: { path: "/opt-employers" },
  tie: ["year", "list", "rank"],
  sort: { key: "year", dir: "desc" },
  lead: ["year", "list", "rank", "total"],
  start: { filters: { list: ["opt"] } },
  source:
    "From ICE's yearly SEVIS by the Numbers release: the 200 employers with the most F-1 students on Optional Practical Training (with its STEM extension) and on Curricular Practical Training, under ICE's own names, for the years ICE published. A student at one employer in both OPT and the STEM extension counts once in each, so the two can add up to more than the combined count. A sum over years counts a student once for each year.",
};

const SCHOOLS = "Schools";

/**
 * Every campus certified to take F-1 and M-1 students (scripts/ingest_sevp_schools.py writes `sevp_schools`; a campus
 * that left the list stays, marked `dropped`).
 */
const SEVP_SCHOOLS: RecordSet = {
  key: "sevp-schools",
  label: "Schools certified for F-1 and M-1 students",
  one: "campus",
  many: "campuses",
  shelf: SCHOOLS,
  // A school can ask for removal as any employer can.
  family: "employer",
  table: "sevp_schools",
  base: "dropped = 0",
  fields: [
    { key: "school", label: "School", kind: "text", sql: "school", words: true, group: true, anyCase: true },
    { key: "campus", label: "Campus", kind: "text", sql: "campus", words: true },
    { key: "city", label: "City", kind: "text", sql: "city", words: true, group: true, anyCase: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "f1", label: "Takes F-1 students", kind: "choice", sql: "f1", numeric: true, choices: YES_NO },
    { key: "m1", label: "Takes M-1 students", kind: "choice", sql: "m1", numeric: true, choices: YES_NO },
    { key: "listed_on", label: "List date", kind: "date", sql: "listed_on" },
  ],
  title: "campus",
  alsoNamed: ["school"],
  rowLink: { path: "/opt-employers" },
  tie: ["campus_code"],
  sort: { key: "school", dir: "asc" },
  lead: ["school", "city", "state"],
  source:
    "From the Student and Exchange Visitor Program's certified school list, as DHS publishes it on studyinthestates.dhs.gov: every school and campus certified to enrol F-1 (academic) or M-1 (vocational) students. The list holds no student counts.",
};

const BULLETIN = "The visa bulletin";

/** Each chart a bulletin row holds as JSON (scripts/ingest_visa_bulletin.py): `{category: {country: cutoff}}`. */
const BULLETIN_CHARTS = [
  ["final_action", "final", "employment"],
  ["dates_for_filing", "filing", "employment"],
  ["family_final_action", "final", "family"],
  ["family_dates_for_filing", "filing", "family"],
] as const;

const MONTH_NUMBERS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC"
  .split(" ")
  .map((m, i) => `WHEN '${m}' THEN '${String(i + 1).padStart(2, "0")}'`)
  .join(" ");

/**
 * A printed cutoff ("01AUG23") as its day, as parseCutoff reads it (convex/lib/perm/calculators/priorityDate.ts): two
 * digits of day, three letters of month, two of year, a year under 50 in the 2000s; anything else ("C", "U", a
 * misprint) no day.
 */
const CUTOFF_DAY =
  "CASE WHEN cutoff GLOB '[0-9][0-9][A-Z][A-Z][A-Z][0-9][0-9]' THEN " +
  "(CASE WHEN CAST(substr(cutoff, 6, 2) AS INTEGER) < 50 THEN '20' ELSE '19' END) || substr(cutoff, 6, 2) || '-' || " +
  `(CASE substr(cutoff, 3, 3) ${MONTH_NUMBERS} END) || '-' || substr(cutoff, 1, 2) END`;

/**
 * Every cutoff of every bulletin, one row each (about 20,700): the four charts unrolled from their JSON, each with its
 * day, and its move since the bulletin before for the same chart, category and country (Dec 14 2026: read whole in
 * the time below on the live database).
 */
const CUTOFFS_FROM =
  "(SELECT c.*, julianday(c.month) - julianday(c.cutoff_day) AS behind, " +
  "julianday(c.cutoff_day) - julianday(LAG(c.cutoff_day) OVER (PARTITION BY c.chart, c.family, c.category, c.country ORDER BY c.month)) AS moved " +
  `FROM (SELECT u.*, ${CUTOFF_DAY} AS cutoff_day FROM (` +
  BULLETIN_CHARTS.map(
    ([col, chart, family]) =>
      `SELECT b.bulletin_month || '-01' AS month, '${chart}' AS chart, '${family}' AS family, k.key AS category, n.key AS country, ` +
      `n.value AS cutoff FROM visa_bulletins AS b, json_each(b.${col}) AS k, json_each(k.value) AS n`,
  ).join(" UNION ALL ") +
  ") AS u) AS c) AS cutoffs";

/**
 * The visa bulletin's cutoffs: every chart, category and country of every bulletin the State Department published
 * since June 2005 (scripts/ingest_visa_bulletin.py writes `visa_bulletins`, one row per month with each chart as JSON).
 * A row links to its month's page, a family chart's to the family page.
 */
const BULLETIN_CUTOFFS: RecordSet = {
  key: "bulletin-cutoffs",
  label: "Visa bulletin cutoffs",
  one: "cutoff",
  many: "cutoffs",
  shelf: BULLETIN,
  table: "visa_bulletins",
  from: CUTOFFS_FROM,
  fields: [
    { key: "month", label: "Bulletin", kind: "date", sql: "month", grain: "month" },
    {
      key: "fy",
      label: "Fiscal year",
      kind: "choice",
      sql: "(CAST(substr(month, 1, 4) AS INTEGER) + (CAST(substr(month, 6, 2) AS INTEGER) >= 10))",
      numeric: true,
      firstYear: 2005,
      note: "A fiscal year's first bulletin is October's.",
    },
    { key: "family", label: "Kind", kind: "choice", sql: "family", choices: { employment: "Employment-based", family: "Family-sponsored" } },
    { key: "chart", label: "Chart", kind: "choice", sql: "chart", choices: { final: "Final action dates", filing: "Dates for filing" } },
    {
      key: "category",
      label: "Category",
      kind: "choice",
      sql: "category",
      choices: { ...LINE_CATEGORY_SHORT },
      pattern: /^[A-Z0-9]{2,6}$/,
    },
    { key: "country", label: "Country", kind: "choice", sql: "country", choices: { ...LINE_COUNTRY_SHORT } },
    {
      key: "status",
      label: "Status",
      kind: "choice",
      sql: "(CASE cutoff WHEN 'C' THEN 'current' WHEN 'U' THEN 'unavailable' ELSE 'date' END)",
      choices: { date: "A cutoff date", current: "Current", unavailable: "Unavailable" },
    },
    { key: "cutoff_day", label: "Cutoff date", kind: "date", sql: "cutoff_day" },
    {
      key: "behind",
      label: "Days behind the bulletin",
      kind: "number",
      sql: "behind",
      unit: "days",
      bands: [0, 365, 730, 1825, 3650],
      note: "From the cutoff date to the bulletin's month.",
    },
    {
      key: "moved",
      label: "Days moved since the bulletin before",
      kind: "number",
      sql: "moved",
      unit: "days",
      note: "Against the bulletin before for the same chart, category and country; below zero went back.",
    },
  ],
  title: "category",
  rowLink: { to: "bulletin-month", cols: ["month", "family"] },
  tie: ["month", "family", "chart", "category", "country"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "country", "chart", "cutoff_day"],
  start: { filters: { family: ["employment"], chart: ["final"] } },
  source:
    "From the State Department's monthly visa bulletins, every one since June 2005 (the family-sponsored charts since April 2011): each chart's cutoff for each category and country. Final action dates decide when a green card can be issued; dates for filing, printed since October 2015, when an application can go in, in the months USCIS says to use them. A cutoff is current when every date qualifies and unavailable when none does.",
};

/** Which of the bulletin's charts USCIS accepts for an I-485, a row per month and kind (scripts/ingest_uscis_charts.py). */
const CHART_MONTHS: RecordSet = {
  key: "uscis-filing-charts",
  label: "The chart USCIS accepts",
  one: "month's answer",
  many: "months' answers",
  shelf: BULLETIN,
  table: "uscis_chart_months",
  fields: [
    { key: "month", label: "Bulletin", kind: "date", sql: "month", grain: "month", stored: "month" },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2027, note: "A fiscal year's first bulletin is October's." },
    { key: "family", label: "Kind", kind: "choice", sql: "filing", choices: { employment: "Employment-based", family: "Family-sponsored" } },
    { key: "chart", label: "Chart USCIS accepts", kind: "choice", sql: "chart", choices: { final: "Final action dates", filing: "Dates for filing" } },
    { key: "read_on", label: "Read on", kind: "date", sql: "read_on" },
  ],
  title: "month",
  rowLink: { to: "bulletin-month", cols: ["month", "family"] },
  tie: ["month", "filing"],
  sort: { key: "month", dir: "desc" },
  lead: ["family", "chart"],
  source:
    "From USCIS's Adjustment of Status Filing Charts page, since October 2026: for each visa bulletin, which chart decides whether an I-485 can be filed. USCIS can change its answer during a month, and the newest one is kept.",
};

const USCIS = "USCIS's own figures";

/** USCIS's fiscal quarters, October first. */
const QUARTERS: Record<string, string> = {
  "1": "Q1, October to December",
  "2": "Q2, January to March",
  "3": "Q3, April to June",
  "4": "Q4, July to September",
};
const fiscalYear = (first: number): RecordField => ({ key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: first });
const QUARTER: RecordField = { key: "quarter", label: "Quarter", kind: "choice", sql: "quarter", numeric: true, choices: QUARTERS };
const QUARTER_END: RecordField = { key: "quarter_end", label: "Quarter ended", kind: "date", sql: "quarter_end" };
const MONTHS_BANDS = [0, 3, 6, 12, 24, 36] as const;
const PENDING_BANDS = [0, 1000, 5000, 10_000, 50_000] as const;

/** Each group's received, approved, denied and pending, as USCIS's files name the columns ("emp_received"). */
const fourCounts = (groups: readonly (readonly [string, string])[], banded: string): RecordField[] =>
  groups.flatMap(([prefix, words]) =>
    (["received", "approved", "denied", "pending"] as const).map((m) =>
      count(`${prefix}_${m}`, `${words}, ${m}`, `${prefix}_${m}` === banded ? { bands: PENDING_BANDS } : {}),
    ),
  );

/** A table of quarters that opens on its newest, unless one of `unless` narrows it. */
const newestQuarter = (unless: readonly string[]): RecordSet["bound"] => ({
  field: "quarter_end",
  max: 1,
  unless: ["fy", "quarter", ...unless],
  words: { one: "quarter", many: "quarters" },
});

/** A label USCIS's processing times page gives a code (scripts/ingest_uscis_posted_times.py keeps them). */
const postedLabel = (kind: "form" | "subtype" | "office", code: string, form: string) =>
  `COALESCE((SELECT label FROM uscis_posted_labels AS l WHERE l.kind = '${kind}' AND l.code = uscis_posted_times.${code} AND l.form = ${form}), uscis_posted_times.${code})`;

/**
 * USCIS's posted processing times, every posting since March 2022: one row per form, category, office and posting day
 * (scripts/ingest_uscis_posted_times.py writes `uscis_posted_times`, about 43,000 rows). Opens on the newest posting.
 */
const POSTED_TIMES: RecordSet = {
  key: "uscis-posted-times",
  label: "USCIS posted processing times",
  one: "posted time",
  many: "posted times",
  shelf: USCIS,
  table: "uscis_posted_times",
  fields: [
    { key: "form", label: "Form", kind: "text", sql: "form", words: true, group: true },
    { key: "form_name", label: "Form's name", kind: "text", sql: postedLabel("form", "form", "''"), words: true, column: false },
    { key: "category", label: "Category", kind: "text", sql: postedLabel("subtype", "subtype", "uscis_posted_times.form"), words: true, group: true },
    { key: "office", label: "Office", kind: "text", sql: postedLabel("office", "office", "''"), words: true, group: true },
    { key: "posted", label: "Posted time", kind: "number", sql: "posted", unit: "months", bands: MONTHS_BANDS },
    { key: "published", label: "Posting day", kind: "date", sql: "published" },
    {
      key: "request_date",
      label: "Can ask about cases received before",
      kind: "date",
      sql: "request_date",
      note: "A case received before this day is outside the posted time, and USCIS takes a question about it.",
    },
  ],
  title: "category",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["form", "subtype", "office", "published"],
  sort: { key: "form", dir: "asc" },
  lead: ["form", "office", "posted", "published"],
  bound: { field: "published", max: 1, unless: ["form", "form_name", "category", "office"] },
  source:
    "From USCIS's processing times page, every posting since March 2022: for each form, category and office, the months USCIS took to decide 80% of the cases it decided in the six months before (its own definition), and the receipt day before which a case may ask USCIS about itself.",
};

/**
 * USCIS's quarterly counts of every form, FY2024 on: one row per quarter, form and line (scripts/ingest_uscis_quarterly.py
 * writes `uscis_form_quarters`). USCIS's total row is left out. So, from a sum over forms, are the two lines that
 * total leaves out (DS-230, State's immigrant visas, and the immigration courts' adjustments).
 */
const FORM_QUARTERS: RecordSet = {
  key: "uscis-form-quarters",
  label: "USCIS forms by quarter",
  one: "form and quarter",
  many: "forms and quarters",
  shelf: USCIS,
  table: "uscis_form_quarters",
  base: "form <> 'TOTAL'",
  apart: "form LIKE 'DS-230%' OR form = 'EOIR Adjustment'",
  fields: [
    { key: "form", label: "Form", kind: "text", sql: "form", words: true, group: true },
    { key: "line", label: "Line", kind: "text", sql: "title", words: true, group: true },
    {
      key: "category",
      label: "Group",
      kind: "choice",
      sql: "category",
      choices: {
        "Employment Based": "Employment-based",
        "Family Based": "Family-based",
        Humanitarian: "Humanitarian",
        "Lawful Permanent Residence": "Permanent residence",
        "Citizenship and Nationality": "Citizenship",
        "Supplemental Processing": "Supplemental",
        Other: "Other",
      },
    },
    fiscalYear(2013),
    QUARTER,
    QUARTER_END,
    count("received", "Received", { bands: [0, 1000, 10_000, 100_000] }),
    count("approved", "Approved"),
    count("denied", "Denied"),
    count("completed", "Completed"),
    count("pending", "Pending at the quarter's end", { bands: PENDING_BANDS, stock: "quarter_end" }),
    { key: "median_months", label: "Typical months to complete", kind: "number", sql: "median_months", unit: "months", bands: MONTHS_BANDS },
  ],
  title: "line",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["fy", "quarter", "form", "title"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["form", "quarter_end", "received", "pending"],
  time: { dates: [{ field: "quarter_end", finest: "quarter" }], figure: "received" },
  source:
    "From USCIS's quarterly data on every form (from FY2013, with a few quarters missing; older years name lines differently and mostly print no typical time): for each form and line, the cases received, approved, denied and completed in the quarter, those pending at its end, and the typical months to complete. USCIS calls it the median: the middle case, not the posted 80% time. A sum over forms leaves out DS-230 and EOIR Adjustment, as USCIS's own total does. Since FY2022 the I-918's typical time is to a first review (the bona fide determination), not a decision. I-589 denials include referrals to an immigration judge only from the report for FY2020's third quarter, and I-730 counts take in cases decided overseas from FY2026.",
};

/** USCIS's net backlog by form and the frontlog of unopened applications, each quarter (`uscis_net_backlog`). */
const NET_BACKLOG: RecordSet = {
  key: "uscis-net-backlog",
  label: "USCIS net backlog by form",
  one: "form and quarter",
  many: "forms and quarters",
  shelf: USCIS,
  table: "uscis_net_backlog",
  base: "form <> 'TOTAL'",
  fields: [
    { key: "form", label: "Form", kind: "text", sql: "form", words: true, group: true },
    { key: "line", label: "Line", kind: "text", sql: "title", words: true, group: true },
    { key: "measure", label: "Count", kind: "choice", sql: "measure", choices: { net_backlog: "Net backlog", frontlog: "Not yet opened" } },
    fiscalYear(2023),
    QUARTER,
    { key: "as_of", label: "Quarter ending", kind: "date", sql: "as_of" },
    count("value", "Cases", { bands: PENDING_BANDS, stock: "as_of || measure" }),
  ],
  title: "line",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["fy", "quarter", "measure", "form", "title"],
  sort: { key: "as_of", dir: "desc" },
  lead: ["form", "as_of", "measure", "value"],
  source:
    "From USCIS's quarterly net backlog and frontlog file (FY2023 Q4 on): cases pending longer than USCIS's target time, less those waiting on the applicant or a visa number, by form and rounded to the hundred, and the applications not yet opened. A blank cell is a form USCIS doesn't track. USCIS's total row is left out.",
};

/** USCIS's premium processing requests by form, each quarter (`uscis_i907_premium`). */
const PREMIUM_REQUESTS: RecordSet = {
  key: "uscis-i907-premium",
  label: "Premium processing requests by form",
  one: "form and quarter",
  many: "forms and quarters",
  shelf: USCIS,
  table: "uscis_i907_premium",
  base: "form <> 'ALL'",
  fields: [
    { key: "form", label: "Form", kind: "text", sql: "form", words: true, group: true },
    fiscalYear(2024),
    QUARTER,
    QUARTER_END,
    count("concurrent", "Filed with the petition"),
    count("upgrade", "Added later"),
    count("total", "Requests"),
  ],
  title: "form",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["fy", "quarter", "form"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["form", "quarter_end", "concurrent", "total"],
  source:
    "From USCIS's quarterly premium processing file: the I-907 requests it received, by the form they were for, filed with the petition or added to one already pending. Requests only, with no decisions or times. USCIS's total row is left out.",
};

/** USCIS's pending I-765s by days waited, each quarter's last day (`uscis_i765_pending_days`). */
const PENDING_DAYS: RecordSet = {
  key: "uscis-i765-pending-days",
  label: "Pending work permits by days waited",
  one: "range",
  many: "ranges",
  shelf: USCIS,
  table: "uscis_i765_pending_days",
  // Asylum applicants are among "every category", so their rows add to nothing beside it.
  apart: "scope = 'c8'",
  fields: [
    { key: "filing", label: "Card", kind: "choice", sql: "filing", choices: { initial: "First card", renewal: "Renewal" } },
    { key: "scope", label: "Category", kind: "choice", sql: "scope", choices: { all: "Every category", c8: "Pending asylum (c)(8)" } },
    { key: "bucket", label: "Days waited", kind: "text", sql: "bucket", group: true },
    fiscalYear(2023),
    QUARTER,
    { key: "as_of", label: "Quarter ending", kind: "date", sql: "as_of" },
    { key: "days_min", label: "From day", kind: "number", sql: "days_min", unit: "days" },
    count("count", "Pending", { stock: "as_of" }),
  ],
  title: "bucket",
  tie: ["fy", "quarter", "filing", "scope", "days_min"],
  sort: { key: "as_of", dir: "desc" },
  lead: ["filing", "scope", "bucket", "count"],
  source:
    "From USCIS's file of pending I-765s by days waited (FY2023 on): for every category and for asylum applicants, first cards and renewals, how many were pending on the quarter's last day in each range of days. USCIS counts these in a different system than its I-765 figures by category, so the totals don't match.",
};

/**
 * USCIS's monthly report to Congress since November 2022: six forms, the I-485 by basis (scripts/
 * ingest_uscis_monthly_forms.py writes `uscis_monthly_forms`).
 */
const MONTHLY_FORMS: RecordSet = {
  key: "uscis-monthly-forms",
  label: "USCIS forms by month",
  one: "form and month",
  many: "forms and months",
  shelf: USCIS,
  table: "uscis_monthly_forms",
  fields: [
    { key: "form", label: "Form", kind: "text", sql: "form", words: true, group: true },
    { key: "line", label: "Line", kind: "text", sql: "line", words: true, column: false },
    {
      key: "basis",
      label: "Basis",
      kind: "choice",
      sql: "COALESCE(NULLIF(basis, ''), 'all')",
      choices: { all: "The whole form", Employment: "Employment", Family: "Family", Asylum: "Asylum", Refugee: "Refugee", Cuban: "Cuban", Other: "Other" },
      note: "USCIS splits the I-485 by basis; every other form is one line.",
    },
    { key: "month", label: "Month", kind: "date", sql: "month || '-01'", grain: "month" },
    { ...fiscalYear(2023), sql: "(CAST(substr(month, 1, 4) AS INTEGER) + (CAST(substr(month, 6, 2) AS INTEGER) >= 10))" },
    count("received", "Received", { bands: [0, 1000, 10_000, 100_000] }),
    count("approved", "Approved"),
    count("denied", "Denied"),
    count("pending", "Pending", { bands: PENDING_BANDS, stock: "month" }),
    count("pending_6mo", "Pending over six months", { stock: "month" }),
    { key: "avg_months", label: "Average months to complete", kind: "number", sql: "avg_months", unit: "months", bands: MONTHS_BANDS },
  ],
  title: "form",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["month", "form", "line"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "basis", "received", "pending"],
  time: { dates: [{ field: "month", finest: "month" }], figure: "received" },
  source:
    "From USCIS's monthly report to Congress under the Consolidated Appropriations Act, 2022 (since November 2022, a few months missing from USCIS's own listing): six forms' receipts, approvals, denials, pending, pending over six months and average months from receipt to completion that month, which isn't the posted 80% time. USCIS revises earlier months, and the newest copy is kept.",
};

/** USCIS's I-485s by field office and service center, each quarter from FY2014 (`uscis_i485_offices`). */
const I485_OFFICES: RecordSet = {
  key: "uscis-i485-offices",
  label: "I-485s by USCIS office",
  one: "office and quarter",
  many: "offices and quarters",
  shelf: USCIS,
  table: "uscis_i485_offices",
  base: "code <> 'ALL'",
  fields: [
    { key: "office", label: "Office", kind: "text", sql: "office", words: true, group: true },
    { key: "state", label: "State", kind: "text", sql: "state", group: true },
    { key: "code", label: "Office code", kind: "text", sql: "code" },
    fiscalYear(2014),
    QUARTER,
    QUARTER_END,
    ...fourCounts(
      [
        ["emp", "Employment-based"],
        ["fam", "Family-based"],
        ["hum", "Humanitarian"],
        ["oth", "Other"],
        ["all", "Every I-485"],
      ],
      "all_pending",
    ),
  ],
  title: "office",
  rowLink: { to: "uscis-office", cols: ["code"] },
  tie: ["fy", "quarter", "code"],
  sort: { key: "all_pending", dir: "desc" },
  lead: ["quarter_end", "emp_pending", "fam_pending", "all_pending"],
  bound: newestQuarter(["office", "state", "code"]),
  source:
    "From USCIS's quarterly I-485 data by field office and service center (FY2014 on): applications received, approved and denied in the quarter and pending at its end, by basis. USCIS holds back a count under 10 to protect privacy, and those cells are blank. USCIS's total row is left out, so a sum over offices is the offices'.",
};

/** USCIS's N-400s by field office, civilian and military, each quarter from FY2014 (`uscis_n400_offices`). */
const N400_OFFICES: RecordSet = {
  key: "uscis-n400-offices",
  label: "N-400s by USCIS office",
  one: "office and quarter",
  many: "offices and quarters",
  shelf: USCIS,
  table: "uscis_n400_offices",
  base: "code <> 'ALL'",
  fields: [
    { key: "office", label: "Office", kind: "text", sql: "office", words: true, group: true },
    { key: "state", label: "State", kind: "text", sql: "state", group: true },
    { key: "code", label: "Office code", kind: "text", sql: "code" },
    fiscalYear(2014),
    QUARTER,
    QUARTER_END,
    ...fourCounts(
      [
        ["civ", "Civilian"],
        ["mil", "Military"],
        ["all", "Every N-400"],
      ],
      "all_pending",
    ),
  ],
  title: "office",
  rowLink: { to: "uscis-office", cols: ["code"] },
  tie: ["fy", "quarter", "code"],
  sort: { key: "all_pending", dir: "desc" },
  lead: ["quarter_end", "all_received", "all_approved", "all_pending"],
  bound: newestQuarter(["office", "state", "code"]),
  source:
    "From USCIS's quarterly N-400 data by field office (FY2014 on): applications for citizenship received, approved and denied in the quarter and pending at its end, civilian and military. USCIS holds back a count under 10 to protect privacy, and those cells are blank. USCIS's total row is left out.",
};

/** USCIS's I-130s by field office and service center, each quarter from FY2014 (`uscis_i130_offices`). */
const I130_OFFICES: RecordSet = {
  key: "uscis-i130-offices",
  label: "I-130s by USCIS office",
  one: "office and quarter",
  many: "offices and quarters",
  shelf: USCIS,
  table: "uscis_i130_offices",
  base: "code <> 'ALL'",
  fields: [
    { key: "office", label: "Office", kind: "text", sql: "office", words: true, group: true },
    { key: "state", label: "State", kind: "text", sql: "state", group: true },
    { key: "code", label: "Office code", kind: "text", sql: "code" },
    fiscalYear(2014),
    QUARTER,
    QUARTER_END,
    ...fourCounts(
      [
        ["imm", "Immediate relatives"],
        ["oth", "Family preference"],
        ["all", "Every I-130"],
      ],
      "all_pending",
    ),
  ],
  title: "office",
  rowLink: { to: "uscis-office", cols: ["code"] },
  tie: ["fy", "quarter", "code"],
  sort: { key: "all_pending", dir: "desc" },
  lead: ["quarter_end", "all_received", "all_approved", "all_pending"],
  bound: newestQuarter(["office", "state", "code"]),
  source:
    "From USCIS's quarterly I-130 data by field office and service center (FY2014 on): petitions for a relative received, approved and denied in the quarter and pending at its end, with immediate relatives of US citizens and the family preference categories apart. In some quarters USCIS holds back a count under 10 to protect privacy, and those cells are blank. From FY2021 to FY2023 the total USCIS printed is up to 0.1% higher than its offices add up to.",
};

/** One row an office and day, from the file the I-589's page reads: what an office did fills the last day's row alone. */
const ASYLUM_OFFICES_FROM = `(SELECT column1 AS office, column2 AS as_of, column3 AS waiting, column4 AS filed, column5 AS finished,
    column6 AS granted, column7 AS refused, column8 AS closed FROM (VALUES ${ASYLUM_COUNTS.offices
      .flatMap((o) =>
        Object.entries(o.waiting).map(([day, waiting]) => {
          const { filed, finished, granted, refused, closed } = o.quarter;
          const did = day === ASYLUM_COUNTS.end ? [filed, finished, granted, refused, closed] : Array<string>(5).fill("NULL");
          return `('${o.name}', '${day}', ${[waiting, ...did].join(", ")})`;
        }),
      )
      .join(", ")})) AS asylum_offices`;

/** USCIS's I-589s at each asylum office, to the last day it published by office. */
const ASYLUM_OFFICES_SET: RecordSet = {
  key: ASYLUM_COUNTS_SET,
  label: "Asylum cases by asylum office",
  one: "office and day",
  many: "offices and days",
  shelf: USCIS,
  table: "asylum_offices",
  from: ASYLUM_OFFICES_FROM,
  fields: [
    { key: "office", label: "Asylum office", kind: "text", sql: "office", words: true, group: true },
    { key: "as_of", label: "On this day", kind: "date", sql: "as_of" },
    count("waiting", "I-589s waiting", { stock: "as_of", bands: PENDING_BANDS }),
    count("filed", "Filed that quarter"),
    count("finished", "Finished that quarter"),
    count("granted", "Granted that quarter"),
    count("refused", "Denied or sent to a judge that quarter"),
    count("closed", "Closed that quarter"),
  ],
  title: "office",
  rowLink: { path: "/uscis-processing-times/i-589" },
  tie: ["as_of", "office"],
  sort: { key: "as_of", dir: "desc" },
  lead: ["as_of", "waiting", "filed", "granted"],
  source:
    "From USCIS's Asylum Division workbooks: the I-589s waiting at each asylum office on the last day of FY2022, of FY2023 and of December 2024, the last day USCIS has published by office, and what each office did in the quarter ending that December. It's history: an office's count today may be very different. Since January 1, 2024, USCIS counts a case as waiting until its decision is served. San Antonio opened in May 2026 and has no counts. For grants and denials since, every office together, count the I-589 in USCIS forms by quarter.",
};

/** Each asylum office's I-589 work, month by month, as far as USCIS published it: it ends in December 2024. */
const ASYLUM_OFFICE_MONTHS: RecordSet = {
  key: "uscis-asylum-office-months",
  label: "Asylum office work by month",
  one: "office and month",
  many: "offices and months",
  shelf: USCIS,
  table: "uscis_asylum_office_months",
  fields: [
    { key: "office", label: "Asylum office", kind: "text", sql: "office", words: true, group: true },
    { key: "month", label: "Month ending", kind: "date", sql: "date(month || '-01', '+1 month', '-1 day')" },
    count("received", "I-589s received"),
    count("completed", "Cases completed"),
    count("approved", "Approved"),
    count("denied", "Denied"),
    count("referred", "Referred to a judge after an interview"),
    count("denied_or_referred", "Denied or referred (from FY2022)"),
    count("pending", "I-589s waiting at the month's end", { stock: "month", bands: PENDING_BANDS }),
    count("referred_late", "Referred as filed too late"),
    count("referred_uninterviewed", "Referred without an interview"),
    count("closed_no_show", "Closed or denied for not appearing"),
    count("closed_or_dismissed", "Closed or dismissed (from FY2022)"),
    count("dismissed", "Dismissed, no fingerprints"),
    count("revoked", "Approvals revoked"),
    count("reopened", "Reopened"),
    count("interviews_scheduled", "Interviews scheduled"),
    count("interviews_conducted", "Interviews held"),
    count("no_shows", "Did not appear for the interview"),
    count("rescheduled_by_applicant", "Interviews moved by the applicant"),
    count("rescheduled_by_uscis", "Interviews moved by USCIS"),
  ],
  title: "office",
  rowLink: { path: "/uscis-processing-times/i-589" },
  tie: ["month", "office"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "received", "completed", "pending"],
  source:
    "From USCIS's Asylum Division monthly reports (FY2010 to FY2019) and its workbooks for FY2022, FY2023 and October to December 2024, by asylum office. It's a record that stops in December 2024: USCIS has published nothing later by office, and published none for FY2020, FY2021 or FY2024. From FY2022 the workbooks give denials and referrals as one figure, and closures as one.",
};

/** Credible and reasonable fear screenings, by asylum office and month. */
const FEAR_OFFICE_MONTHS: RecordSet = {
  key: "uscis-fear-office-months",
  label: "Credible and reasonable fear screenings",
  one: "office, month and screening",
  many: "offices, months and screenings",
  shelf: USCIS,
  table: "uscis_fear_office_months",
  fields: [
    { key: "office", label: "Asylum office", kind: "text", sql: "office", words: true, group: true },
    { key: "screening", label: "Screening", kind: "text", sql: "screening", words: true, group: true },
    { key: "month", label: "Month ending", kind: "date", sql: "date(month || '-01', '+1 month', '-1 day')" },
    count("received", "Cases received"),
    count("interviews", "Interviews held"),
    count("decisions", "Decisions (to FY2019)"),
    count("established", "Fear found"),
    count("not_established", "Fear not found"),
    count("closed", "Closed without a decision"),
  ],
  title: "office",
  rowLink: { path: "/uscis-processing-times/i-589" },
  tie: ["month", "screening", "office"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "screening", "established", "not_established"],
  source:
    "From USCIS's Asylum Division workload reports (FY2010 to FY2019) and its workbooks for FY2022, FY2023 and October to December 2024, by asylum office. Credible fear is screened at the border or a port of entry; reasonable fear after a removal order is reinstated. Months USCIS didn't publish by office, including all of FY2020, FY2021 and FY2024, are left out, and it stops in December 2024. A cell USCIS withheld is blank.",
};

/** Green cards given up, by the office that processed each form. */
const I407_OFFICES: RecordSet = {
  key: "uscis-i407-offices",
  label: "Green cards given up, by office",
  one: "office and quarter",
  many: "offices and quarters",
  shelf: USCIS,
  table: "uscis_i407_offices",
  fields: [
    { key: "place", label: "Country or state", kind: "text", sql: "place", words: true, group: true },
    { key: "office", label: "USCIS office", kind: "text", sql: "office", words: true, group: true },
    { key: "code", label: "Office code", kind: "text", sql: "code" },
    { key: "quarter_end", label: "Quarter ending", kind: "date", sql: "quarter_end" },
    fiscalYear(2017),
    count("processed", "I-407s processed"),
  ],
  title: "office",
  tie: ["quarter_end", "code"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["quarter_end", "place", "processed"],
  source:
    "From USCIS's performance data on Form I-407, the record of a permanent resident giving up that status (FY2017 on), by the office that processed it. A count USCIS left blank is shown blank.",
};

const I140_CATEGORIES: Record<string, string> = {
  E11: "Extraordinary ability (E11)",
  E12: "Outstanding professors and researchers (E12)",
  E13: "Multinational executives and managers (E13)",
  E21: "Advanced degree (E21)",
  NIW: "National interest waiver (NIW)",
  E31: "Skilled workers (E31)",
  E32: "Professionals with a bachelor's degree (E32)",
  EW3: "Other workers (EW3)",
};

/** A report's period: the year and the quarters it covers, so two periods of one year are never added together. */
const I140_PERIOD = "fy || '-' || first_quarter || last_quarter";

/** I-140s by the beneficiary's state or country of birth and preference category. */
const I140_PLACES: RecordSet = {
  key: "uscis-i140-places",
  label: "I-140s by state and country of birth",
  one: "place, category and report",
  many: "places, categories and reports",
  shelf: USCIS,
  table: "uscis_i140_places",
  fields: [
    { key: "place", label: "State or country", kind: "text", sql: "place", words: true, group: true },
    { key: "place_kind", label: "Place is", kind: "choice", sql: "place_kind", choices: { state: "State", country: "Country of birth" } },
    { key: "measure", label: "Count of", kind: "choice", sql: "measure", choices: { received: "Received", approved: "Approved" } },
    { key: "category", label: "Preference category", kind: "choice", sql: "category", choices: I140_CATEGORIES },
    { key: "report", label: "Report covers", kind: "text", sql: `'FY' || fy || ' Q' || first_quarter || CASE WHEN last_quarter > first_quarter THEN ' to Q' || last_quarter ELSE '' END`, group: true },
    { key: "period_end", label: "Period ending", kind: "date", sql: "period_end" },
    fiscalYear(2022),
    count("count", "Petitions", { stock: `${I140_PERIOD} || measure || place_kind` }),
  ],
  title: "place",
  rowLink: { path: "/uscis-processing-times/i-140" },
  tie: ["period_end", "place_kind", "place", "category", "measure", "fy"],
  sort: { key: "count", dir: "desc" },
  lead: ["report", "place", "category", "count"],
  start: { filters: { place_kind: ["country"], measure: ["received"] } },
  source:
    "From USCIS's quarterly I-140 files by beneficiary state and country of birth, FY2022 and FY2023. A report covers one quarter or the year to date, as named, so two reports can count the same petitions. Approved petitions count the person the petition is for, not dependents. USCIS's printed totals are now and then a few petitions apart from their parts.",
};

/** The quarter a report of USCIS's ("2025-Q4", fiscal) runs through, as its last day. */
const REPORT_DAY =
  "(CASE substr(as_of, 7, 1) WHEN '1' THEN (CAST(substr(as_of, 1, 4) AS INTEGER) - 1) || '-12-31' " +
  "WHEN '2' THEN substr(as_of, 1, 4) || '-03-31' WHEN '3' THEN substr(as_of, 1, 4) || '-06-30' " +
  "WHEN '4' THEN substr(as_of, 1, 4) || '-09-30' END)";

const I140_MEASURES: Record<string, string> = {
  total: "Received",
  approved: "Approved",
  denied: "Denied",
  pending: "Pending",
  approved_E11: "Approved, extraordinary ability (E11)",
  approved_E12: "Approved, outstanding professors and researchers (E12)",
  approved_E13: "Approved, multinational executives and managers (E13)",
  approved_E21: "Approved, advanced degree (E21)",
  approved_NIW: "Approved, national interest waiver",
  approved_E31: "Approved, skilled workers (E31)",
  approved_E32: "Approved, professionals (E32)",
  approved_EW3: "Approved, other workers (EW3)",
};

/**
 * USCIS's I-140s by the fiscal year received, class and country of birth, as each quarter's report counts them
 * (`uscis_i140_class_country`). Each report restates every year, so the list opens on the newest report.
 */
const I140_CLASS_COUNTRY: RecordSet = {
  key: "uscis-i140-class-country",
  label: "I-140s by class and country",
  one: "count",
  many: "counts",
  shelf: USCIS,
  table: "uscis_i140_class_country",
  fields: [
    { key: "report", label: "Report", kind: "date", sql: REPORT_DAY, note: "Each quarter's report counts every year again, as things stood that day." },
    { key: "country", label: "Country of birth", kind: "choice", sql: "country", choices: { "All Countries": "Every country", India: "India", China: "China", Philippines: "Philippines", Brazil: "Brazil", Nigeria: "Nigeria", Vietnam: "Vietnam" } },
    { key: "preference", label: "Class", kind: "choice", sql: "preference", choices: { ALL: "Every class", EB1: "EB-1", EB2: "EB-2", EB3: "EB-3", OTHER: "Other and unknown" } },
    { key: "measure", label: "Count of", kind: "choice", sql: "measure", choices: I140_MEASURES },
    { ...fiscalYear(2014), label: "Fiscal year received" },
    count("count", "Petitions", { stock: "as_of || country || preference || measure", bands: [0, 100, 1000, 10_000, 100_000] }),
  ],
  title: "measure",
  rowLink: { path: "/uscis-processing-times/i-140" },
  tie: ["as_of", "country", "preference", "measure", "fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["country", "preference", "fy", "count"],
  bound: { field: "report", max: 1, unless: [] },
  start: { filters: { country: ["All Countries"], preference: ["ALL"] } },
  source:
    "From USCIS's quarterly I-140 data by class and country of birth: for each fiscal year received, the petitions received and where they stand now (approved, denied or pending), and the approvals by class. Every country and every class are counts of their own, and the named countries are the top few only, so petitions are added up across fiscal years alone.",
};

const PRIORITY_YEARS: Record<string, string> = { prior: "Before USCIS's first column" };
/** A cell of USCIS's inventory holds "D" for 1 to 10 applications: kept as hidden, never as zero. */
const INVENTORY_REPORT = "as_of";
/** The priority date's month; none for the first column, which holds every year before the ones USCIS prints apart. */
const PRIORITY_MONTH = "(CASE WHEN pd_year <> 'prior' THEN pd_year || '-' || substr('0' || pd_month, -2) END)";

/**
 * USCIS's pending employment-based I-485s, cell by cell as its monthly inventory prints them, since February 2024
 * (scripts/ingest_i485_inventory.py writes `i485_inventory`, about 2,700 cells a report). Opens on the newest report.
 */
const I485_INVENTORY: RecordSet = {
  key: "i485-inventory",
  label: "Pending I-485s by country, category and priority date",
  one: "cell",
  many: "cells",
  shelf: USCIS,
  table: "i485_inventory",
  fields: [
    { key: "report", label: "Report", kind: "date", sql: INVENTORY_REPORT, note: "Each month's report counts everyone still waiting again, as of its day." },
    { key: "report_month", label: "Report, by month", kind: "choice", sql: "substr(as_of, 1, 7)", pattern: MONTH },
    { key: "country", label: "Country of chargeability", kind: "choice", sql: "country", choices: { India: "India", China: "China", Mexico: "Mexico", Philippines: "Philippines", "Rest of the World": "Rest of the world" } },
    {
      key: "category",
      label: "Category",
      kind: "choice",
      sql: "category",
      choices: {
        EB1: "EB-1",
        EB2: "EB-2",
        EB3: "EB-3",
        EW3: "EB-3 Other Workers",
        EB4: "EB-4",
        CRW: "EB-4 Religious Workers",
        EB5: "EB-5",
        EB5U: "EB-5 Unreserved",
        EB5R: "EB-5 Rural",
        EB5HU: "EB-5 High Unemployment",
        EB5I: "EB-5 Infrastructure",
      },
    },
    { key: "status", label: "Visa number", kind: "choice", sql: "status", choices: { available: "Available", awaiting: "Awaiting availability" } },
    { key: "priority_month", label: "Priority date", kind: "choice", sql: PRIORITY_MONTH, pattern: MONTH, none: "Years before USCIS's first column" },
    { key: "priority_year", label: "Priority date, by year", kind: "choice", sql: "pd_year", pattern: /^(?:\d{4}|prior)$/, choices: PRIORITY_YEARS },
    count("count", "Applications", { sql: "(CASE WHEN suppressed = 0 THEN count END)", sum: false, held: true, note: "USCIS prints D for 1 to 10 applications: those cells read \"Not published\"." }),
    count("at_least", "At least", { sql: "(count + suppressed)", stock: INVENTORY_REPORT, note: "Each cell USCIS hides counted as 1." }),
    count("at_most", "At most", { sql: "(count + 10 * suppressed)", stock: INVENTORY_REPORT, note: "Each cell USCIS hides counted as 10." }),
    count("hidden", "Cells hidden", { sql: "suppressed", stock: INVENTORY_REPORT }),
  ],
  title: "category",
  rowLink: { path: "/tools/i485-queue-position" },
  tie: ["as_of", "country", "category", "status", "pd_year", "pd_month"],
  sort: { key: "at_least", dir: "desc" },
  lead: ["country", "priority_month", "status", "count"],
  bound: { field: "report", max: 1, unless: ["report_month"] },
  source:
    "From USCIS's monthly inventory of pending employment-based I-485s, since February 2024: a row for each country, category, visa number status and priority date month. USCIS prints D where a cell holds 1 to 10 applications, so a total is a range: at least (each D as 1) to at most (each D as 10). A cell USCIS leaves empty isn't a row. Each report counts everyone still waiting again, so totals are added up inside one report only. USCIS gives no office here.",
};

/**
 * Approved family petitions (I-130) whose relative is waiting for a visa number, by category and country of birth, at
 * each quarter's end (`uscis_family_awaiting_visa`). Opens on the newest quarter.
 */
const FAMILY_AWAITING: RecordSet = {
  key: "uscis-family-awaiting",
  label: "Approved family petitions waiting for a visa",
  one: "count",
  many: "counts",
  shelf: USCIS,
  table: "uscis_family_awaiting_visa",
  base: "country <> 'TOTAL' AND category <> 'TOTAL'",
  fields: [
    { key: "quarter_end", label: "Quarter ended", kind: "date", sql: "as_of", grain: "month" },
    { key: "country", label: "Country of birth", kind: "choice", sql: "country", choices: { India: "India", China: "China", Mexico: "Mexico", Philippines: "Philippines", "Rest of the World": "Rest of the world" } },
    { key: "category", label: "Category", kind: "choice", sql: "category", choices: { F1: "F1", F2A: "F2A", F2B: "F2B", F3: "F3", F4: "F4" } },
    count("count", "Approved petitions waiting", { stock: "as_of", bands: [0, 1000, 10_000, 100_000] }),
  ],
  title: "category",
  rowLink: { path: "/visa-bulletin/family#waiting" },
  tie: ["as_of", "country", "category"],
  sort: { key: "count", dir: "desc" },
  lead: ["quarter_end", "country", "count"],
  bound: { field: "quarter_end", max: 1, unless: [] },
  source:
    "From USCIS's count of approved family petitions (I-130) whose relative is waiting for a visa number, by preference category and country of birth, at each quarter's end since March 2023. It counts the relative each petition is for, without a spouse or children who would come along, and one person can be counted twice when two relatives filed for them.",
};

/**
 * Approved employment-based petitions (I-140, I-360, I-526) whose worker is waiting for a visa number, by preference
 * and country of birth, as each report counts them (`uscis_eb_awaiting_visa`). Opens on the newest report.
 */
const EB_AWAITING: RecordSet = {
  key: "uscis-eb-awaiting",
  label: "Approved petitions waiting for a visa",
  one: "count",
  many: "counts",
  shelf: USCIS,
  table: "uscis_eb_awaiting_visa",
  base: "country <> 'TOTAL' AND category <> 'TOTAL'",
  fields: [
    { key: "report", label: "Report", kind: "date", sql: "as_of || '-01'", grain: "month" },
    { key: "country", label: "Country of birth", kind: "choice", sql: "country", choices: { India: "India", China: "China", Mexico: "Mexico", Philippines: "Philippines", "Rest of the World": "Rest of World" } },
    {
      key: "category",
      label: "Category",
      kind: "choice",
      sql: "category",
      choices: {
        EB1: "EB-1",
        EB2: "EB-2",
        EB3: "EB-3",
        EW3: "EB-3 Other Workers",
        EB4: "EB-4",
        EB4R: "EB-4 Religious Workers",
        EB5U: "EB-5 Unreserved",
        EB5S: "EB-5 Set-asides",
      },
    },
    count("count", "Approved petitions waiting", { stock: "as_of", bands: [0, 1000, 10_000, 100_000] }),
  ],
  title: "category",
  rowLink: { path: "/i140-awaiting-visa" },
  tie: ["as_of", "country", "category"],
  sort: { key: "count", dir: "desc" },
  lead: ["report", "country", "count"],
  bound: { field: "report", max: 1, unless: [] },
  source:
    "From USCIS's count of approved employment-based petitions (I-140, I-360 and I-526) whose worker is waiting for a visa number, by preference and country of birth, as of each report. USCIS's totals are left out, so a sum over countries or categories is the report's total. Before FY2024 the reports count EB-4 and EB-5 whole, with religious workers and set-asides inside them.",
};

/**
 * USCIS's I-129 requests for evidence, month by month and visa by visa since FY2015 (scripts/ingest_uscis_rfe.py
 * writes `uscis_i129_rfe`). Shares as the RFE page works them out (src/lib/uscisRfe.ts `share`).
 */
const I129_RFE: RecordSet = {
  key: "uscis-i129-rfe",
  label: "I-129 requests for evidence",
  one: "visa and month",
  many: "visas and months",
  shelf: USCIS,
  table: "uscis_i129_rfe",
  fields: [
    { key: "visa", label: "Visa", kind: "choice", sql: "visa", choices: Object.fromEntries(RFE_VISAS.map((v) => [v.key, v.label])) },
    // USCIS's fiscal months: October to December fall in the calendar year before.
    { key: "month", label: "Month", kind: "date", sql: "printf('%04d-%02d-01', CASE WHEN month >= 10 THEN fy - 1 ELSE fy END, month)", grain: "month" },
    fiscalYear(2015),
    count("received", "Received", { bands: [0, 100, 1000, 10_000] }),
    count("approved", "Approved"),
    count("denied", "Denied"),
    count("completions", "Decided"),
    count("pending", "Pending", { stock: "fy * 100 + month" }),
    count("rfe_completions", "Decided after an RFE"),
    count("rfe_approved", "Approved after an RFE"),
    {
      key: "rfe_share",
      label: "Share decided after an RFE",
      kind: "number",
      sql: "ROUND(100.0 * rfe_completions / NULLIF(completions, 0), 1)",
      unit: "percent",
      bands: [0, 5, 10, 20, 40],
    },
    {
      key: "rfe_approved_share",
      label: "Approved, of those decided after an RFE",
      kind: "number",
      sql: "ROUND(100.0 * rfe_approved / NULLIF(rfe_completions, 0), 1)",
      unit: "percent",
      bands: [0, 50, 75, 90],
    },
  ],
  title: "visa",
  rowLink: { path: "/uscis-rfe-rates" },
  tie: ["fy", "month", "visa"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "completions", "rfe_completions", "rfe_share"],
  time: { dates: [{ field: "month", finest: "month" }], figure: "received" },
  source:
    "From USCIS's quarterly I-129 request for evidence data: each visa's petitions received, decided and pending in each month since FY2015, those decided after a request for evidence, and how many of those were approved. In the years USCIS printed L-1A and L-1B as one table they're one visa here, never beside the two.",
};

/** A fixed text as SQL writes it. */
const literal = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Premium processing, one row per filing that can have it: the premium page's own rows (src/lib/premiumPage.ts) beside
 * the sample's nightly figures (perm_docs `uscis_sample_premium`, scripts/lib_premium_clock.py). A share needs the
 * document's own floor of clocks watched, as on the form pages, and USCIS's page never says an I-140's class, so a
 * filing whose period isn't the one read has none.
 */
const PREMIUM_FROM =
  "(SELECT p.*, s.days AS decided_in, CASE WHEN s.watched >= s.floor THEN s.watched END AS watched, " +
  "CASE WHEN s.watched >= s.floor THEN s.acted END AS acted FROM (" +
  PREMIUM_ROWS.map(
    (r, i) =>
      `SELECT ${i} AS place, ${literal(r.form)} AS form, ${literal(r.name)} AS name, ${literal(r.who)} AS who, ` +
      `${r.days} AS business_days, ${r.fee} AS fee, ${literal(r.fromPrerequisites ? "everything" : "i907")} AS starts`,
  ).join(" UNION ALL ") +
  ") AS p LEFT JOIN (SELECT json_extract(f.value, '$.form') AS form, json_extract(f.value, '$.decided_in.days') AS days, " +
  "json_extract(f.value, '$.periods[0].days') AS period, json_extract(f.value, '$.periods[0].watched') AS watched, " +
  "json_extract(f.value, '$.periods[0].acted') AS acted, json_extract(d.json, '$.floor') AS floor " +
  "FROM perm_docs AS d, json_each(d.json, '$.forms') AS f WHERE d.key = 'uscis_sample_premium') AS s " +
  "ON s.form = p.form AND s.period = p.business_days) AS premium";

const PREMIUM: RecordSet = {
  key: "premium-processing",
  label: "Premium processing by form",
  one: "filing",
  many: "filings",
  shelf: USCIS,
  table: "perm_docs",
  from: PREMIUM_FROM,
  fields: [
    { key: "name", label: "Filing", kind: "text", sql: "name", words: true },
    { key: "who", label: "Who it covers", kind: "text", sql: "who", words: true },
    { key: "form", label: "Form", kind: "choice", sql: "form", choices: Object.fromEntries(PREMIUM_ROWS.map((r) => [r.form, r.form])) },
    count("business_days", "Business days USCIS has", { sum: false }),
    { key: "fee", label: "Premium fee", kind: "number", sql: "fee", unit: "dollars" },
    { key: "starts", label: "The clock starts", kind: "choice", sql: "starts", choices: { i907: "USCIS gets the I-907", everything: "USCIS has all it needs" } },
    count("decided_in", "Business days by which half were decided", { sum: false }),
    count("watched", "Clocks we watched", { sum: false }),
    { key: "met_share", label: "Share acted on in time", kind: "number", sql: "ROUND(100.0 * acted / watched, 1)", unit: "percent" },
  ],
  title: "name",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["place"],
  sort: { key: "business_days", dir: "asc" },
  lead: ["business_days", "fee", "met_share"],
  source:
    "The periods are 8 CFR 106.4's and the fees USCIS's fee schedule's. The rest comes from the USCIS receipts we check: a request for evidence counts as acting in time, and USCIS's page can't tell a 45-day I-140 apart, so that row has no share. Both I-129 rows show every premium I-129 together.",
};

/**
 * How far USCIS has got with each form, a row a filing month that has ended (perm_docs 'uscis_sample_months', the
 * document /uscis-receipt-blocks reads): the receipts checked, and those decided, which are all but the ones still
 * waiting or asked for more evidence, as the reached rule counts them (convex/lib/sampleMonths.ts).
 */
const RECEIPT_MONTHS_FROM =
  "(SELECT m.key AS month, f.key AS form, json_extract(f.value, '$.counted') AS counted, " +
  "ROUND(100.0 * (1 - IFNULL(json_extract(f.value, '$.groups.waiting.share'), 0) - IFNULL(json_extract(f.value, '$.groups.rfe.share'), 0)), 1) AS decided, " +
  "json_extract(d.json, '$.as_of') AS as_of " +
  "FROM perm_docs AS d, json_each(d.json, '$.by_month') AS m, json_each(m.value) AS f " +
  "WHERE d.key = 'uscis_sample_months' AND m.key < substr(json_extract(d.json, '$.as_of'), 1, 7) " +
  `AND f.key IN (${BOARD_FORMS.map((b) => literal(b.form)).join(", ")}) AND json_extract(f.value, '$.counted') > 0) AS receipt_months`;

const RECEIPT_MONTHS: RecordSet = {
  key: "uscis-receipt-months",
  label: "Which filing month USCIS has reached",
  one: "form and month",
  many: "forms and months",
  shelf: USCIS,
  table: "perm_docs",
  from: RECEIPT_MONTHS_FROM,
  fields: [
    { key: "form", label: "Form", kind: "choice", sql: "form", choices: Object.fromEntries(BOARD_FORMS.map((b) => [b.form, b.form])) },
    { key: "month", label: "Filed in", kind: "date", sql: "month", grain: "month", stored: "month" },
    count("counted", "Receipts checked", { bands: [0, 30, 100, 1000] }),
    { key: "decided", label: "Share decided", kind: "number", sql: "decided", unit: "percent" },
    { key: "as_of", label: "Read on", kind: "date", sql: "as_of" },
  ],
  title: "form",
  rowLink: { path: "/uscis-receipt-blocks" },
  tie: ["month", "form"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "decided", "counted"],
  source:
    "From the USCIS receipts we check, the figures on /uscis-receipt-blocks. Decided means no longer waiting on USCIS or on an evidence request. The month USCIS has reached for a form is the newest one at least half decided, with 30 receipts or more. A month where only some numbers were checked carries a margin, which each form's month page shows.",
};

/** The I-765 by eligibility category and kind of filing, each quarter from FY2025 (`uscis_i765_categories`). */
const I765_CATEGORIES: RecordSet = {
  key: "uscis-i765-categories",
  label: "I-765s by eligibility category",
  one: "category and quarter",
  many: "categories and quarters",
  shelf: USCIS,
  table: "uscis_i765_categories",
  base: "code <> 'ALL'",
  fields: [
    { key: "description", label: "Category", kind: "text", sql: "description", words: true, group: true },
    { key: "code", label: "Category code", kind: "text", sql: "code", words: true },
    { key: "discretion", label: "USCIS must grant it", kind: "choice", sql: "discretion", choices: { mandatory: "Must grant", discretionary: "May grant" } },
    fiscalYear(2025),
    QUARTER,
    QUARTER_END,
    ...fourCounts(
      [
        ["initial", "Initial"],
        ["renewal", "Renewal"],
        ["replacement", "Replacement"],
        ["not_requested", "Card not requested"],
        ["all", "Every I-765"],
      ],
      "all_pending",
    ),
  ],
  title: "description",
  rowLink: { path: "/uscis-processing-times/i-765" },
  tie: ["fy", "quarter", "code"],
  sort: { key: "all_pending", dir: "desc" },
  lead: ["code", "all_received", "all_approved", "all_pending"],
  bound: newestQuarter(["description", "code", "discretion"]),
  source:
    "From USCIS's quarterly I-765 data by eligibility category (FY2025 on): work permit applications received, approved and denied in the quarter and pending at its end, by kind of filing. USCIS's total row is left out. A different count from USCIS's pending-days file, so the two don't agree.",
};

const CONSULAR = "Consulates and visas";
const TRAVEL = "Travel";

/**
 * The most months a monthly issuance table reads at once. Dec 14 2026 on the live database: a word in the place across
 * every month of the immigrant table took 1.33 s, twelve months 0.19 s; the month leads each table's key, so a range
 * reads only its own months.
 */
const SPAN_MONTHS = 24;

/**
 * State's immigrant visas issued abroad, month by month, by visa class, each counted under the country it's charged to
 * and again under the consulate that issued it (scripts/ingest_visa_issuances.py writes `visa_issuances`, 365,000
 * rows). Opens on the newest month, its own key's lead; a range reads up to SPAN_MONTHS.
 */
const IV_ISSUED: RecordSet = {
  key: "iv-issued",
  label: "Immigrant visas issued",
  one: "count",
  many: "counts",
  shelf: CONSULAR,
  table: "visa_issuances",
  // State counts every visa under both, so the consulates' rows count only where no country's row does.
  apart: "dim = 'post'",
  fields: [
    { key: "month", label: "Month", kind: "date", sql: "month", grain: "month", stored: "month" },
    {
      key: "dim",
      label: "Counted by",
      kind: "choice",
      sql: "dim",
      choices: { fsc: "Country charged to", post: GREEN_CARD_FIELD_LABELS.consularPost },
      note: "State counts every visa twice: once under the country it's charged to, once under the consulate that issued it.",
    },
    { key: "place", label: "Country or consulate", kind: "text", sql: "key", words: true, group: true, anyCase: true },
    { key: "category", label: "Category", kind: "choice", sql: "category", choices: Object.fromEntries(ALL_CATEGORIES.map((c) => [c, c])) },
    { key: "visa_class", label: "Visa class", kind: "text", sql: "visa_class", words: true, group: true },
    count("issued", "Visas issued", { sql: "n", bands: [1, 10, 100, 1000] }),
  ],
  title: "place",
  rowLink: { path: "/visa-issuances" },
  tie: ["month", "dim", "key", "visa_class"],
  sort: { key: "issued", dir: "desc" },
  lead: ["month", "category", "visa_class", "issued"],
  start: { filters: { dim: ["fsc"] } },
  bound: { field: "month", max: 1, unless: [], span: SPAN_MONTHS },
  time: { dates: [{ field: "month", finest: "month" }], figure: "issued" },
  source:
    "From the State Department's monthly immigrant visa issuance tables (March 2017 on): every immigrant visa its consulates issued abroad that month, by visa class, under the country it's charged to and again under the consulate that issued it; a sum over both counts each visa once. A green card granted inside the United States isn't here.",
};

/**
 * State's temporary (nonimmigrant) visas issued, month by month, by consulate and visa class
 * (scripts/ingest_niv_issuances.py writes `niv_issuances`, 427,000 rows). Opens on the newest month.
 */
const NIV_ISSUED: RecordSet = {
  key: "niv-issued",
  label: "Temporary visas issued",
  one: "count",
  many: "counts",
  shelf: CONSULAR,
  table: "niv_issuances",
  fields: [
    { key: "month", label: "Month", kind: "date", sql: "month", grain: "month", stored: "month" },
    { key: "post", label: GREEN_CARD_FIELD_LABELS.consularPost, kind: "text", sql: "post", words: true, group: true, anyCase: true },
    // "+" keeps SQLite off the class's own index (visa_class, month) for a count by class: walking it fetched every
    // row of every month to test the consulate (10.8 s for one consulate's 24 months, Dec 14 2026), where the key's
    // month range reads only those months.
    { key: "visa_class", label: "Visa class", kind: "text", sql: "+visa_class", words: true, group: true },
    count("issued", "Visas issued", { sql: "n", bands: [1, 10, 100, 1000, 10_000] }),
  ],
  title: "post",
  rowLink: { path: "/consular-posts" },
  tie: ["month", "post_key", "visa_class"],
  sort: { key: "issued", dir: "desc" },
  lead: ["month", "visa_class", "issued"],
  // About 4,000 rows a month: one consulate's 24 months counted by class took 0.95 s, so it reads half as many.
  bound: { field: "month", max: 1, unless: [], span: SPAN_MONTHS / 2 },
  time: { dates: [{ field: "month", finest: "month" }], figure: "issued" },
  source:
    "From the State Department's monthly nonimmigrant visa issuance tables (March 2017 on): every temporary visa each consulate issued that month, by visa class, each month checked against State's own grand total.",
};

/** State's yearly table of visa refusals by ground of the law (scripts/ingest_visa_refusals.py writes `visa_refusals`). */
const VISA_REFUSALS: RecordSet = {
  key: "visa-refusals",
  label: "Visa refusals by ground",
  one: "ground and year",
  many: "grounds and years",
  shelf: CONSULAR,
  table: "visa_refusals",
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2000 },
    { key: "ground", label: "Ground", kind: "text", sql: "ground", words: true, group: true, anyCase: true },
    { key: "code", label: "Section of the law", kind: "text", sql: "ground_code", words: true, group: true },
    count("iv_found", "Immigrant visa refusals", { bands: [0, 1, 100, 1000, 10_000] }),
    count("iv_overcome", "Immigrant visa refusals overcome"),
    count("niv_found", "Temporary visa refusals", { bands: [0, 1, 100, 1000, 10_000] }),
    count("niv_overcome", "Temporary visa refusals overcome"),
  ],
  title: "ground",
  rowLink: { path: "/visa-refusals" },
  tie: ["fy", "line"],
  sort: { key: "fy", dir: "desc" },
  lead: ["fy", "code", "iv_found", "niv_found"],
  time: { dates: [{ field: "fy", finest: "fy" }], figure: "iv_found" },
  source:
    "From the State Department's yearly report of visa refusals by ground (FY2000 on): the refusals consular officers found under each section of the law, and those overcome or waived later in the year. A blank is State's dash, never a zero, and a refusal can be under more than one ground.",
};

/** Whole months from a scheduled month back to State's update: 0 is caught up (monthsBehind, src/lib/consular/scheduling.ts). */
const MONTHS_BEHIND =
  "MAX(0, (CAST(substr(as_of, 1, 4) AS INTEGER) * 12 + CAST(substr(as_of, 6, 2) AS INTEGER)) - " +
  "(CAST(substr(month, 1, 4) AS INTEGER) * 12 + CAST(substr(month, 6, 2) AS INTEGER)))";

/**
 * State's immigrant visa interview scheduling tool, each update: the month of documentarily complete cases NVC is
 * scheduling at each consulate, by category (scripts/ingest_iv_scheduling.py writes `iv_scheduling`).
 */
const IV_SCHEDULING: RecordSet = {
  key: "iv-scheduling",
  label: "Immigrant visa interview scheduling",
  one: "consulate and category",
  many: "consulates and categories",
  shelf: CONSULAR,
  table: "iv_scheduling",
  fields: [
    { key: "as_of", label: "State's update", kind: "date", sql: "as_of" },
    { key: "post", label: GREEN_CARD_FIELD_LABELS.consularPost, kind: "text", sql: "post", words: true, group: true, anyCase: true },
    { key: "category", label: "Category", kind: "choice", sql: "category", choices: IV_CATEGORY_LABEL },
    {
      key: "month",
      label: "Scheduling cases complete in",
      kind: "date",
      sql: "month",
      grain: "month",
      stored: "month",
      note: "The month of documentarily complete cases NVC is scheduling interviews for: its paperwork queue, not whether the consulate is holding interviews.",
    },
    { key: "printed", label: "As State printed it", kind: "text", sql: "printed" },
    { key: "behind", label: "Months behind the update", kind: "number", sql: MONTHS_BEHIND, bands: [0, 1, 6, 12, 24] },
  ],
  title: "post",
  rowLink: { path: "/consular-posts" },
  tie: ["as_of", "post_key", "category"],
  sort: { key: "behind", dir: "desc" },
  lead: ["category", "month", "behind"],
  bound: { field: "as_of", max: 1, unless: ["post"] },
  source:
    "From the State Department's immigrant visa scheduling tool, each update since April 2025: for each consulate and category, the month of documentarily complete cases the National Visa Center is scheduling interviews for. A consulate showing the update's own month is caught up on paper; it says nothing about how many interviews it holds.",
};

/** The National Visa Center's weekly readings, one row each, from the one document that holds them. */
const NVC_FROM =
  "(SELECT json_extract(j.value, '$.asOf') AS as_of, json_extract(j.value, '$.createdThrough') AS created_through, " +
  "json_extract(j.value, '$.reviewedThrough') AS reviewed_through, json_extract(j.value, '$.creationLagDays') AS creation_lag, " +
  "json_extract(j.value, '$.reviewLagDays') AS review_lag, json_extract(j.value, '$.inquiriesThrough') AS inquiries_through, " +
  "json_extract(j.value, '$.inquiryLagDays') AS inquiry_lag FROM perm_docs AS d, json_each(d.json, '$.readings') AS j " +
  "WHERE d.key = 'nvc_timeframes') AS nvc";

/** State's NVC Timeframes page, each week's reading (scripts/ingest_nvc_timeframes.py writes `nvc_timeframes`). */
const NVC_TIMEFRAMES: RecordSet = {
  key: "nvc-timeframes",
  label: "National Visa Center timeframes",
  one: "reading",
  many: "readings",
  shelf: CONSULAR,
  table: "perm_docs",
  from: NVC_FROM,
  fields: [
    { key: "as_of", label: "State's update", kind: "date", sql: "as_of" },
    { key: "created_through", label: "Creating cases received on", kind: "date", sql: "created_through" },
    { key: "creation_lag", label: "Days behind on new cases", kind: "number", sql: "creation_lag" },
    { key: "reviewed_through", label: "Reviewing documents sent on", kind: "date", sql: "reviewed_through" },
    { key: "review_lag", label: "Days behind on documents", kind: "number", sql: "review_lag" },
    { key: "inquiries_through", label: "Answering questions sent on", kind: "date", sql: "inquiries_through" },
    { key: "inquiry_lag", label: "Days behind on questions", kind: "number", sql: "inquiry_lag" },
  ],
  title: "as_of",
  rowLink: { path: "/nvc-processing-times" },
  tie: ["as_of"],
  sort: { key: "as_of", dir: "desc" },
  lead: ["created_through", "creation_lag", "reviewed_through", "review_lag"],
  source:
    "From the State Department's NVC Timeframes page (up to a year kept): the day the cases the National Visa Center is creating came from USCIS, the day the documents it is reviewing were sent and, since December 2026, the day of the questions it is answering, each with how many days behind that is.",
};

/** A wait column's key in an address: State's class and measure, letters and digits only ("h-l-o-p-q-next"). */
const WAIT_COLUMN =
  `(CASE visa_class || '|' || measure ${WAIT_COLUMNS.map((c) => `WHEN '${c.key}' THEN '${waitColumnChoice(c.key)}'`).join(" ")} ` +
  "ELSE visa_class || '|' || measure END)";

/** State's Global Visa Wait Times, every monthly reading (scripts/ingest_visa_wait_times.py writes `visa_wait_times`). */
const VISA_WAITS: RecordSet = {
  key: "visa-waits",
  label: "Temporary visa interview waits",
  one: "wait",
  many: "waits",
  shelf: CONSULAR,
  table: "visa_wait_times",
  base: `post_key <> '${DEPARTMENT_KEY}'`,
  fields: [
    { key: "reading", label: "State's update", kind: "date", sql: "reading" },
    { key: "post", label: GREEN_CARD_FIELD_LABELS.consularPost, kind: "text", sql: "post", words: true, group: true, anyCase: true },
    { key: "column", label: "Visa and wait", kind: "choice", sql: WAIT_COLUMN, choices: Object.fromEntries(WAIT_COLUMNS.map((c) => [waitColumnChoice(c.key), c.label])) },
    { key: "interview", label: "Interview", kind: "choice", sql: "interview", choices: { required: "Interview required", waiver: "Interview waived" } },
    { key: "wait_text", label: "As State printed it", kind: "text", sql: "wait_text" },
    {
      key: "kind",
      label: "Figure",
      kind: "choice",
      sql: "kind",
      choices: { value: "A wait", same_day: "Same day", na: "No figure", blank: "Left blank", unread: "Couldn't be read" },
    },
    { key: "days", label: "Days", kind: "number", sql: "days", unit: "days", bands: [0, 15, 30, 90, 180, 365], note: "State's own arithmetic: a month is 30 days." },
  ],
  title: "post",
  rowLink: { path: "/visa-wait-times" },
  tie: ["reading", "post_key", "interview", "visa_class", "measure"],
  sort: { key: "days", dir: "desc" },
  lead: ["column", "wait_text", "days"],
  start: { filters: { column: [waitColumnChoice(WAIT_COLUMNS[0].key)] } },
  bound: { field: "reading", max: 1, unless: ["post"] },
  source:
    "From the State Department's Global Visa Wait Times, each monthly update since November 2025: for each consulate, the wait for the next interview by kind of visa, and the visitor visa's average wait last month, as State printed them. State counts a month as 30 days; it never defines \"NA\", so that reads as no figure, never as zero.",
};

/** The crossing and the lane, the same two choices for a wait now and a usual wait. */
const BORDER_WHO: readonly RecordField[] = [
  { key: "crossing", label: "Crossing", kind: "choice", sql: "crossing", choices: Object.fromEntries(CROSSINGS.map((c) => [c.slug, c.name])) },
  { key: "lane", label: "Lane", kind: "choice", sql: "lane", choices: Object.fromEntries(BORDER_LANES.map((l) => [l.key, l.label])) },
];
const BORDER_ROW = { to: "border-crossing", cols: ["crossing"] } as const;

/** CBP's newest reading of each lane at each land crossing (scripts/ingest_border_waits.py writes `border_wait_now`). */
const BORDER_WAITS_NOW: RecordSet = {
  key: "border-waits",
  label: "Land border waits now",
  one: "lane",
  many: "lanes",
  shelf: TRAVEL,
  table: "border_wait_now",
  base: "status <> 'unlisted'",
  fields: [
    ...BORDER_WHO,
    { key: "status", label: "In CBP's feed", kind: "choice", sql: "status", choices: { open: "A wait posted", closed: "Closed", pending: "Not posted" } },
    { key: "minutes", label: "Wait in minutes", kind: "number", sql: "minutes", bands: [0, 1, 15, 30, 60, 120] },
    { key: "lanes_open", label: "Lanes open", kind: "number", sql: "lanes_open" },
    { key: "read_on", label: "CBP's day", kind: "date", sql: "substr(read_at, 1, 10)" },
    { key: "read_hour", label: "CBP's hour, on the crossing's clock", kind: "number", sql: "CAST(substr(read_at, 12) AS INTEGER)" },
  ],
  title: "crossing",
  rowLink: BORDER_ROW,
  tie: ["crossing", "lane"],
  sort: { key: "minutes", dir: "desc" },
  lead: ["lane", "minutes", "read_on", "read_hour"],
  source:
    "From US Customs and Border Protection's border wait times feed: the wait CBP last posted for each lane, with its day and hour. A lane CBP hasn't updated or has closed has no figure, never a zero.",
};

/** The sums behind each usual wait (`border_wait_hours`): by crossing, lane, weekday and hour. */
const BORDER_WAIT_HOURS: RecordSet = {
  key: "border-wait-hours",
  label: "Usual land border waits",
  one: "hour",
  many: "hours",
  shelf: TRAVEL,
  table: "border_wait_hours",
  fields: [
    ...BORDER_WHO,
    { key: "weekday", label: "Day of the week", kind: "choice", sql: "weekday", numeric: true, choices: { "0": "Sunday", "1": "Monday", "2": "Tuesday", "3": "Wednesday", "4": "Thursday", "5": "Friday", "6": "Saturday" } },
    { key: "hour", label: "Hour, on the crossing's clock", kind: "number", sql: "hour" },
    { key: "average", label: "Average wait in minutes", kind: "number", sql: "ROUND(1.0 * minutes_total / readings)", bands: [0, 1, 15, 30, 60, 120] },
    count("readings", "Readings averaged"),
  ],
  title: "crossing",
  rowLink: BORDER_ROW,
  tie: ["crossing", "lane", "weekday", "hour"],
  sort: { key: "average", dir: "desc" },
  lead: ["lane", "weekday", "hour", "average", "readings"],
  source:
    "Averaged here from US Customs and Border Protection's hourly border wait figures since December 2026, by the crossing's own weekday and hour, with how many readings each average holds. It describes what was read and forecasts nothing.",
};

const COMPLIANCE = "Employer compliance";

/** An employer page through every spelling the nightly map gives it, for a table that stores each row's spelling. */
const mappedPage = (col: string) => employerPage(`${col} IN (SELECT source_slug FROM employer_page_map WHERE page_slug = ? UNION SELECT ?)`);
const MONEY_BANDS = [0, 1000, 10_000, 100_000, 1_000_000] as const;

/**
 * WARN Act layoff and closure notices from the states that publish them, each matched to a sponsor's page where its
 * company is one (scripts/ingest_warn.py writes `warn_notices`).
 */
const WARN_NOTICES: RecordSet = {
  key: "warn-notices",
  label: "WARN layoff notices",
  one: "notice",
  many: "notices",
  shelf: COMPLIANCE,
  family: "employer",
  table: "warn_notices",
  fields: [
    { key: "company", label: "Company", kind: "text", sql: "company", words: true, group: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE, note: "The state that published the notice." },
    { key: "notice_date", label: "Notice day", kind: "date", sql: "notice_date", stored: "either" },
    { key: "effective_date", label: "Layoff day", kind: "date", sql: "effective_date", stored: "either" },
    { key: "kind", label: "Kind, as the state wrote it", kind: "text", sql: "kind", group: true },
    count("employees", "Workers affected", { bands: [1, 50, 100, 500, 1000] }),
    { key: "county", label: "County", kind: "text", sql: "county", group: true },
    { key: "industry", label: "Industry", kind: "text", sql: "industry", group: true },
    { key: "matched", label: "A sponsor's notice", kind: "choice", sql: "(employer_slug IS NOT NULL)", numeric: true, choices: YES_NO },
    employerPage("employer_slug = ?"),
  ],
  title: "company",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["notice_date", "id"],
  sort: { key: "notice_date", dir: "desc" },
  lead: ["state", "notice_date", "employees"],
  time: { dates: [{ field: "notice_date", finest: "day" }, { field: "effective_date", finest: "day" }] },
  source:
    "From the WARN Act notices the states publish: a company's notice of a mass layoff or closure, as the state recorded it, matched to a green card sponsor's page where the company is one. States word the kind of layoff their own way, and some leave the workers affected blank.",
};

/** DOL's program debarments (scripts/ingest_debarments.py writes `debarments`), named as DOL lists them. */
const DEBARMENTS: RecordSet = {
  key: "debarments",
  label: "DOL debarments",
  one: "debarment",
  many: "debarments",
  shelf: COMPLIANCE,
  family: "employer",
  table: "debarments",
  // One DOL took off its list (scripts/ingest_debarments.py take_down) is in no search, count or group.
  base: "off_list_since IS NULL",
  fields: [
    { key: "entity", label: "Debarred", kind: "text", sql: "entity", words: true, group: true },
    { key: "program", label: "Program", kind: "choice", sql: "program", choices: { perm: "PERM", h1b: "H-1B", h2a: "H-2A", h2b: "H-2B" } },
    {
      key: "entity_type",
      label: "Kind",
      kind: "choice",
      sql: "entity_type",
      choices: { Employer: "Employer", Agent: "Agent", "Labor Contractor": "Labor contractor" },
      pattern: /^[A-Za-z][A-Za-z ]{0,39}$/,
    },
    { key: "location", label: "Location", kind: "text", sql: "location", group: true },
    { key: "start_date", label: "Debarred from", kind: "date", sql: "NULLIF(start_date, '')" },
    { key: "end_date", label: "Debarred through", kind: "date", sql: "NULLIF(end_date, '9999-12-31')" },
    {
      key: "term",
      label: "How long",
      kind: "choice",
      sql: "CASE end_date WHEN '9999-12-31' THEN 'permanent' ELSE 'dated' END",
      choices: { dated: "Until a day", permanent: "Permanent" },
    },
    { key: "violation", label: "Violation", kind: "text", sql: "violation", group: true },
    { key: "citation", label: "Citation", kind: "text", sql: "citation" },
    employerPage("entity_slug = ?"),
  ],
  title: "entity",
  link: { kind: "employer", slug: "entity_slug", mapped: true },
  tie: ["program", "entity", "start_date"],
  sort: { key: "start_date", dir: "desc" },
  lead: ["program", "start_date", "end_date", "term"],
  time: { dates: [{ field: "start_date", finest: "day" }, { field: "end_date", finest: "day" }] },
  source:
    "From DOL's program debarment list: each employer, agent or labor contractor DOL barred from a visa program, the program, and the days the debarment runs. A debarment ends on its last day; one still running bars new filings in that program.",
};

/**
 * DOL Wage and Hour Division cases with findings, each matched to a sponsor's page where the employer is one
 * (scripts/ingest_whd.py writes `whd_cases`).
 */
const WHD_CASES: RecordSet = {
  key: "wage-hour-cases",
  label: "Wage and hour cases",
  one: "case",
  many: "cases",
  shelf: COMPLIANCE,
  family: "employer",
  table: "whd_cases",
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "COALESCE(NULLIF(legal_name, ''), trade_name)", words: true, group: true },
    { key: "trade_name", label: "Trade name", kind: "text", sql: "trade_name", words: true },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "industry", label: "Industry", kind: "text", sql: "naics_title", group: true },
    { key: "findings_start", label: "Findings from", kind: "date", sql: "findings_start" },
    { key: "findings_end", label: "Findings through", kind: "date", sql: "findings_end" },
    count("violations", "Violations", { bands: [0, 1, 10, 100, 1000] }),
    { key: "back_wages", label: "Back wages", kind: "number", sql: "back_wages", unit: "dollars", sum: true, bands: MONEY_BANDS },
    count("workers_owed", "Workers owed back wages"),
    { key: "penalties", label: "Penalties", kind: "number", sql: "penalties", unit: "dollars", sum: true, bands: MONEY_BANDS },
    count("h1b_violations", "H-1B violations", { bands: [0, 1, 10, 100] }),
    { key: "h1b_back_wages", label: "H-1B back wages", kind: "number", sql: "h1b_back_wages", unit: "dollars", sum: true },
    count("h2a_violations", "H-2A violations", { bands: [0, 1, 10, 100] }),
    { key: "h2a_back_wages", label: "H-2A back wages", kind: "number", sql: "h2a_back_wages", unit: "dollars", sum: true },
    count("h2b_violations", "H-2B violations", { bands: [0, 1, 10, 100] }),
    { key: "h2b_back_wages", label: "H-2B back wages", kind: "number", sql: "h2b_back_wages", unit: "dollars", sum: true },
    employerPage("employer_slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["case_id"],
  sort: { key: "findings_end", dir: "desc" },
  lead: ["state", "findings_end", "violations", "back_wages"],
  time: { dates: [{ field: "findings_end", finest: "day" }, { field: "findings_start", finest: "day" }] },
  source:
    "From DOL Wage and Hour Division's enforcement data: each case with findings, the violations, the back wages owed and the workers owed them, and the penalties assessed, in all and under the H-1B, H-2A and H-2B programs, matched to a sponsor's page where the employer is one. A finding is DOL's, which an employer can contest.",
};

/** OSHA inspections at sponsors' establishments (scripts/ingest_osha.py writes `osha_inspections`). */
const OSHA_INSPECTIONS: RecordSet = {
  key: "osha-inspections",
  label: "OSHA inspections",
  one: "inspection",
  many: "inspections",
  shelf: COMPLIANCE,
  family: "employer",
  table: "osha_inspections",
  fields: [
    { key: "name", label: "As inspected", kind: "text", sql: "estab_name", words: true, group: true },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "type", label: "Why OSHA came", kind: "choice", sql: "insp_type", choices: OSHA_TYPE_WORDS },
    { key: "scope", label: "Safety or health", kind: "choice", sql: "safety_health", choices: { S: "Safety", H: "Health" } },
    { key: "open_date", label: "Opened", kind: "date", sql: "open_date" },
    { key: "close_date", label: "Closed", kind: "date", sql: "NULLIF(close_date, '')" },
    { key: "still_open", label: "Still open", kind: "choice", sql: "(COALESCE(close_date, '') = '')", numeric: true, choices: YES_NO },
    count("violations", "Violations", { bands: [0, 1, 5, 10] }),
    count("serious", "Serious"),
    count("willful", "Willful"),
    count("repeat", "Repeat"),
    { key: "penalty", label: "Penalty now", kind: "number", sql: "current_penalty", unit: "dollars", sum: true, bands: MONEY_BANDS },
    { key: "initial_penalty", label: "Penalty first assessed", kind: "number", sql: "initial_penalty", unit: "dollars", sum: true },
    count("employees", "Workers at the site", { sum: false }),
    employerPage("employer_slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["activity_nr"],
  sort: { key: "open_date", dir: "desc" },
  lead: ["state", "type", "open_date", "violations"],
  time: { dates: [{ field: "open_date", finest: "day" }, { field: "close_date", finest: "day" }] },
  source:
    "From OSHA's inspection data (October 2016 on), at establishments matched to a green card sponsor's page: why OSHA came, the violations it cited counted OSHA's way, and the penalty as assessed now, which a settlement can lower. An open inspection can still change, and different companies can share a name.",
};

/** Paycheck Protection Program loans to sponsors (scripts/ingest_ppp.py writes `ppp_loans`). */
const PPP_LOANS: RecordSet = {
  key: "ppp-loans",
  label: "PPP loans",
  one: "loan",
  many: "loans",
  shelf: COMPLIANCE,
  family: "employer",
  table: "ppp_loans",
  fields: [
    { key: "name", label: "Borrower", kind: "text", sql: "name", words: true, group: true },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "approved", label: "Approved", kind: "date", sql: "approved" },
    { key: "draw", label: "Draw", kind: "choice", sql: "draw", choices: { PPP: "First draw", PPS: "Second draw" } },
    { key: "amount", label: "Amount", kind: "number", sql: "amount", unit: "dollars", sum: true, bands: [0, 150_000, 1_000_000, 5_000_000] },
    { key: "forgiven", label: "Forgiven", kind: "number", sql: "forgiven", unit: "dollars", sum: true },
    { key: "forgiven_on", label: "Forgiven on", kind: "date", sql: "forgiven_on" },
    count("jobs", "Jobs reported", { bands: [0, 10, 100, 500] }),
    { key: "business_type", label: "Business type", kind: "text", sql: "business_type", group: true },
    employerPage("employer_slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["loan"],
  sort: { key: "amount", dir: "desc" },
  lead: ["state", "approved", "amount", "jobs"],
  time: { dates: [{ field: "approved", finest: "day" }, { field: "forgiven_on", finest: "day" }] },
  source:
    "From the Small Business Administration's Paycheck Protection Program loan data (April 2020 to June 2021), for borrowers matched to a green card sponsor's page: each loan's amount, the jobs the borrower reported, and what was forgiven. Forgiven can pass the amount, as it counts the interest.",
};

/** Trade Adjustment Assistance petitions naming sponsors (scripts/ingest_taa.py writes `taa_petitions`). */
const TAA_PETITIONS: RecordSet = {
  key: "taa-petitions",
  label: "Trade adjustment petitions",
  one: "petition",
  many: "petitions",
  shelf: COMPLIANCE,
  family: "employer",
  table: "taa_petitions",
  fields: [
    { key: "name", label: "Company", kind: "text", sql: "name", words: true, group: true },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "group_type", label: "Workers in", kind: "choice", sql: "group_type", choices: { Production: "Production", Service: "Services", Mix: "Both" } },
    { key: "product", label: "Product or service", kind: "text", sql: "product", words: true },
    { key: "petition_date", label: "Petitioned", kind: "date", sql: "petition_date" },
    { key: "det_date", label: "Decided", kind: "date", sql: "det_date" },
    { key: "outcome", label: "DOL's decision", kind: "choice", sql: "det_code", choices: TAA_OUTCOME_WORDS, pattern: /^[A-Z0-9]{1,3}$/ },
    count("workers", "Workers covered", { bands: [0, 10, 100, 1000] }),
    { key: "expiration_date", label: "Certification ends", kind: "date", sql: "expiration_date" },
    employerPage("employer_slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["petition"],
  sort: { key: "det_date", dir: "desc" },
  lead: ["state", "det_date", "outcome", "workers"],
  time: { dates: [{ field: "petition_date", finest: "day" }, { field: "det_date", finest: "day" }] },
  source:
    "From DOL's Trade Adjustment Assistance petitions (2012 to the program's end on July 1, 2022), for companies matched to a green card sponsor's page: groups of workers DOL found, or didn't find, lost their jobs to imports or to work moved abroad. The workers covered is DOL's estimate.",
};

/** Federal exclusions in SAM.gov matched to sponsors (scripts/ingest_sam_exclusions.py writes `sam_exclusions`). */
const SAM_EXCLUSIONS: RecordSet = {
  key: "sam-exclusions",
  label: "Federal exclusions (SAM.gov)",
  one: "exclusion",
  many: "exclusions",
  shelf: COMPLIANCE,
  family: "employer",
  table: "sam_exclusions",
  fields: [
    { key: "name", label: "Excluded", kind: "text", sql: "name", words: true, group: true },
    { key: "city", label: "City", kind: "text", sql: "city", group: true, anyCase: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "classification", label: "Kind", kind: "text", sql: "classification", group: true },
    { key: "exclusion", label: "Exclusion", kind: "text", sql: "kind", group: true },
    { key: "agency", label: "Agency", kind: "text", sql: "agency", group: true },
    { key: "program", label: "Program", kind: "text", sql: "program", group: true },
    { key: "active", label: "From", kind: "date", sql: "active" },
    { key: "ends", label: "Through", kind: "date", sql: "ends" },
    { key: "indefinite", label: "No end day", kind: "choice", sql: "indefinite", numeric: true, choices: YES_NO },
    employerPage("employer_slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["record_id"],
  sort: { key: "active", dir: "desc" },
  lead: ["agency", "exclusion", "active"],
  time: { dates: [{ field: "active", finest: "day" }, { field: "ends", finest: "day" }] },
  source:
    "From SAM.gov's public exclusions list, for those matched to a green card sponsor's page: the agency that excluded the company from federal contracts or grants, the kind of exclusion, and the days it runs.",
};

/**
 * The LCAs on which an employer declared itself a willful violator, by spelling and fiscal year, from DOL's FY2015 to
 * FY2019 H-1B files (scripts/lca_history_rollups.py writes `willful_lca_history`, 772 rows), each named from the page the
 * nightly map gives its spelling, looked up only in the table of that page's kind. Dec 14 2026 on the live database:
 * 0.05 s warm, but 1.66 s on a cold cache, when each row's name was looked for in both page tables.
 */
const WILLFUL_FROM =
  "(SELECT w.employer_slug, w.fy, w.lcas, COALESCE(e.name, o.name) AS name FROM willful_lca_history AS w " +
  "LEFT JOIN employer_page_map AS m ON m.source_slug = w.employer_slug " +
  "LEFT JOIN perm_entities AS e ON m.page_kind = 'perm' AND e.kind = 'employer' AND e.slug = m.page_slug " +
  "LEFT JOIN employer_other_index AS o ON m.page_kind = 'other' AND o.slug = m.page_slug) AS willful";

const WILLFUL_LCAS: RecordSet = {
  key: "willful-lcas",
  label: "LCAs declaring a willful violation, FY2015 to FY2019",
  one: "employer and year",
  many: "employers and years",
  shelf: COMPLIANCE,
  family: "employer",
  table: "willful_lca_history",
  from: WILLFUL_FROM,
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, choices: { "2019": "FY2019", "2018": "FY2018", "2017": "FY2017", "2016": "FY2016", "2015": "FY2015" } },
    count("lcas", "LCAs declaring it", { bands: [1, 10, 100] }),
    mappedPage("employer_slug"),
  ],
  title: "name",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["fy", "employer_slug"],
  sort: { key: "lcas", dir: "desc" },
  lead: ["fy", "lcas"],
  source:
    "From DOL's H-1B LCA disclosure files, FY2015 to FY2019: the LCAs on which an employer said DOL had found it a willful violator, which binds it to extra promises. From FY2020 on an employer's page and the H-1B employer rankings count them.",
};

const WAGES = "Wages";

/** A six-digit job code ("15-1252"), O*NET's two more digits ("15-1252.00") read as the code. */
// eslint-disable-next-line security/detect-unsafe-regex -- anchored and bounded: fixed digit counts, one optional part
const SOC_EXACT = /^(\d{2}-\d{4})(?:\.\d{2})?$/;

/**
 * A level of DOL's as a yearly amount, by isAnnual and toYearly's rule (src/lib/db/reference.ts): as published when DOL
 * labels the row "Annual Wage" or an unlabelled row's figures can only be yearly (any at or over YEARLY_FLOOR, 5,000),
 * else the hourly figure times 2,080.
 */
const yearlyLevel = (col: string) =>
  `ROUND(CASE WHEN label = 'Annual Wage' OR (COALESCE(label, '') = '' AND MAX(COALESCE(l1, 0), COALESCE(l2, 0), COALESCE(l3, 0), COALESCE(l4, 0)) >= 5000) ` +
  `THEN ${col} ELSE ${col} * ${HOURS_PER_YEAR} END)`;

/** The wage years DOL's files hold, each July to June ("2026-27"); a newer one reads by its number. */
const WAGE_YEARS: Record<string, string> = Object.fromEntries(
  Array.from({ length: 11 }, (_, i) => 2026 - i).map((y) => [String(y), `${y}-${String((y + 1) % 100).padStart(2, "0")}`]),
);

/**
 * DOL's prevailing wage levels by job, area and wage year (scripts/ingest_oflc_wages.py writes `oflc_wage_levels`, 8.0
 * million rows). Read one job and one wage year at a time through the job's own index, opening on software developers
 * in the newest year; an area's words read the job's every year there. Dec 14 2026 on the live database: a job's every
 * area, year and collection (about 13,000 rows, each fetched from wherever it sits) took 2.27 s cold.
 */
const WAGE_LEVELS: RecordSet = {
  key: "wage-levels",
  label: "Prevailing wage levels",
  one: "area and year",
  many: "areas and years",
  shelf: WAGES,
  table: "oflc_wage_levels",
  fields: [
    {
      key: "soc7",
      label: "Job code",
      kind: "text",
      sql: "soc7",
      exact: SOC_EXACT,
      note: "A six-digit job code, like 15-1252 for software developers. The levels are read one job at a time.",
    },
    // Each "+" below keeps SQLite on the job's own index: offered the year's key (wage_year, collection, ...) or the
    // job titles' (wage_year, onet_code), it read a whole year's rows (EXPLAIN on the live database, Dec 14 2026).
    {
      key: "title",
      label: "Job",
      kind: "text",
      sql: "(SELECT b.title FROM oflc_occupation_basis AS b WHERE b.soc7 = oflc_wage_levels.soc7 AND +b.wage_year = oflc_wage_levels.wage_year ORDER BY b.onet_code LIMIT 1)",
    },
    {
      key: "area",
      label: "Area",
      kind: "text",
      sql: "(SELECT g.area_name FROM oflc_wage_geography AS g WHERE g.wage_year = oflc_wage_levels.wage_year AND g.area = oflc_wage_levels.area LIMIT 1)",
      words: true,
      group: true,
    },
    { key: "wage_year", label: "Wage year", kind: "choice", sql: "+wage_year", numeric: true, choices: WAGE_YEARS, pattern: /^\d{4}$/, note: "Each runs July to June." },
    {
      key: "collection",
      label: "Employers",
      kind: "choice",
      sql: "+collection",
      choices: { alc: "All industries", edc: "Colleges, universities and research (ACWIA)" },
    },
    { key: "l1", label: "Level I, yearly", kind: "number", sql: yearlyLevel("l1"), unit: "dollars", bands: WAGE_BANDS },
    { key: "l2", label: "Level II, yearly", kind: "number", sql: yearlyLevel("l2"), unit: "dollars", bands: WAGE_BANDS },
    { key: "l3", label: "Level III, yearly", kind: "number", sql: yearlyLevel("l3"), unit: "dollars", bands: WAGE_BANDS },
    { key: "l4", label: "Level IV, yearly", kind: "number", sql: yearlyLevel("l4"), unit: "dollars", bands: WAGE_BANDS },
    { key: "note", label: "DOL's note", kind: "text", sql: "label", group: true },
  ],
  title: "area",
  rowLink: { path: "/tools/wage-levels" },
  tie: ["wage_year", "collection", "area"],
  sort: { key: "l2", dir: "desc" },
  lead: ["wage_year", "l1", "l2", "l4"],
  start: { filters: { collection: ["alc"] } },
  pin: { field: "soc7", open: "15-1252", words: { one: "job", many: "jobs" } },
  bound: { field: "wage_year", max: 1, unless: ["area"], words: { one: "wage year", many: "wage years" } },
  source:
    "From DOL's yearly prevailing wage files (July 2016 on): the four wage levels for each job and area, for all employers and for colleges, universities and research organizations, each as a yearly amount (DOL publishes most hourly; times 2,080). \"High Wage\" means the survey put the wage at or above its top figure, which DOL issues as the wage.",
};

/** BLS's Occupational Employment and Wage Statistics, the newest May release (scripts/ingest_bls.py writes `bls_oews`). */
const OEWS: RecordSet = {
  key: "oews-wages",
  label: "What jobs pay (BLS)",
  one: "job and area",
  many: "jobs and areas",
  shelf: WAGES,
  table: "bls_oews",
  fields: [
    { key: "title", label: "Job", kind: "text", sql: "title", words: true, group: true },
    { key: "soc7", label: "Job code", kind: "text", sql: "soc7", words: true },
    { key: "area", label: "Area", kind: "text", sql: "area_title", words: true, group: true },
    {
      key: "area_type",
      label: "Kind of area",
      kind: "choice",
      sql: "area_type",
      numeric: true,
      choices: { "1": "The whole country", "2": "A state", "4": "A metro area", "6": "A nonmetro area" },
    },
    {
      key: "o_group",
      label: "Level of detail",
      kind: "choice",
      sql: "o_group",
      choices: { detailed: "A job", broad: "A broad group of jobs" },
    },
    count("tot_emp", "Workers", { sum: false, bands: [0, 1000, 10_000, 100_000, 1_000_000] }),
    { key: "a_median", label: "Typical yearly pay", kind: "number", sql: "a_median", unit: "dollars", bands: WAGE_BANDS },
    { key: "a_mean", label: "Average yearly pay", kind: "number", sql: "a_mean", unit: "dollars" },
    { key: "a_p10", label: "1 in 10 earn less", kind: "number", sql: "a_p10", unit: "dollars" },
    { key: "a_p25", label: "1 in 4 earn less", kind: "number", sql: "a_p25", unit: "dollars" },
    { key: "a_p75", label: "1 in 4 earn more", kind: "number", sql: "a_p75", unit: "dollars" },
    { key: "a_p90", label: "1 in 10 earn more", kind: "number", sql: "a_p90", unit: "dollars" },
    { key: "h_median", label: "Typical hourly pay", kind: "number", sql: "h_median", unit: "money" },
    { key: "top_coded", label: "At or above BLS's top figure", kind: "text", sql: "top_coded", group: true },
    { key: "series", label: "Release", kind: "text", sql: "series", group: true },
  ],
  title: "title",
  rowLink: { path: "/lca-wage-sources" },
  tie: ["area", "soc7"],
  sort: { key: "tot_emp", dir: "desc" },
  lead: ["area", "a_median", "tot_emp"],
  bound: { field: "area_type", max: 1, unless: ["title", "soc7"], open: "1", words: { one: "kind of area", many: "kinds of area" } },
  source:
    "From the Bureau of Labor Statistics' Occupational Employment and Wage Statistics, its newest May release: for each job and area, the workers employed and what they're paid, yearly and at the typical hourly rate. A figure BLS didn't publish is blank, and so is a percentile at or above the top figure BLS states for the release, named under its own column. A sum over areas counts the country, its states and its metros alike.",
};

/** PERM wages by job, state and fiscal year, worked out from DOL's PERM files (scripts/db_migrate_public.py writes `perm_wage_stats`). */
const PERM_WAGE_STATS: RecordSet = {
  key: "perm-wage-stats",
  label: "PERM wages by job and state",
  one: "wage figure",
  many: "wage figures",
  shelf: WAGES,
  table: "perm_wage_stats",
  fields: [
    {
      key: "kind",
      label: "Counted for",
      kind: "choice",
      sql: "kind",
      choices: { occupation: "A job, the whole country", occupationState: "A job in a state", state: "A state, every job" },
    },
    { key: "title", label: "Job", kind: "text", sql: "soc_title", words: true, group: true },
    { key: "soc_code", label: "Job code", kind: "text", sql: "soc_code", words: true },
    { key: "state", label: "State", kind: "choice", sql: "NULLIF(state, '')", choices: STATES, pattern: STATE_RE },
    {
      key: "fy",
      label: "Fiscal year",
      kind: "choice",
      sql: "fiscal_year",
      choices: { all: "Every year held", "2026": "FY2026", "2025": "FY2025", "2024": "FY2024" },
      pattern: /^\d{4}$/,
    },
    count("cases", "Cases with a wage", { sql: "count", sum: false, bands: [1, 10, 100, 1000, 10_000] }),
    { key: "p10", label: "1 in 10 earn less", kind: "number", sql: "p10", unit: "dollars" },
    { key: "p25", label: "1 in 4 earn less", kind: "number", sql: "p25", unit: "dollars" },
    { key: "p50", label: "Typical", kind: "number", sql: "p50", unit: "dollars", bands: WAGE_BANDS },
    { key: "p75", label: "1 in 4 earn more", kind: "number", sql: "p75", unit: "dollars" },
    { key: "p90", label: "1 in 10 earn more", kind: "number", sql: "p90", unit: "dollars" },
    { key: "mean", label: "Average", kind: "number", sql: "mean", unit: "dollars" },
  ],
  title: "title",
  rowLink: { path: "/perm-wages" },
  tie: ["kind", "key", "fiscal_year"],
  sort: { key: "cases", dir: "desc" },
  lead: ["state", "fy", "p50", "cases"],
  start: { filters: { kind: ["occupation"], fy: ["all"] } },
  source:
    "Worked out from DOL's PERM disclosure files, as the PERM wages pages show them: the yearly wage offered, by job, by job and state, and by state, each fiscal year and over every year held. A job or state with few cases shows wide percentiles.",
};

const JOBS = "Jobs";

/**
 * The sponsor finder's table: each employer's PERM filings, certifications, denials, median wage and wait for each job
 * and state, and for every job and every state, each named from the sponsor index (scripts/build_sponsor_index.py
 * writes `sponsor_jobs`, 510,000 rows, and `sponsor_index`). Read one job at a time on the table's key, opening on
 * every job; "every state" is the table's empty state, a total row beside each state's.
 */
const SPONSOR_JOBS_FROM =
  "(SELECT j.soc, j.state, j.slug, j.filed, j.certified, j.denied, j.median_wage, j.median_days, s.name, s.sector_label " +
  "FROM sponsor_jobs AS j JOIN sponsor_index AS s ON s.slug = j.slug) AS jobs";

const SPONSOR_JOBS: RecordSet = {
  key: "sponsor-jobs",
  label: "Sponsors by job and state",
  one: "employer",
  many: "employers",
  shelf: JOBS,
  family: "employer",
  table: "sponsor_jobs",
  from: SPONSOR_JOBS_FROM,
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    { key: "soc", label: "Job code", kind: "text", sql: "soc", exact: SOC_EXACT, blank: "Every job", note: "A six-digit job code, like 15-1252 for software developers." },
    {
      key: "state",
      label: "State",
      kind: "choice",
      sql: "COALESCE(NULLIF(state, ''), 'US')",
      choices: { US: "Every state", ...STATES },
      pattern: STATE_RE,
      note: "Every state is a total of its own beside each state's.",
    },
    { key: "sector", label: "Industry", kind: "text", sql: "sector_label", group: true },
    count("filed", "PERM filings", { bands: [1, 10, 100, 1000] }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    { key: "median_wage", label: "Typical yearly wage", kind: "number", sql: "median_wage", unit: "dollars", bands: WAGE_BANDS },
    { key: "median_days", label: "Typical days to a decision", kind: "number", sql: "median_days", unit: "days", bands: DAY_BANDS },
    employerPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug", mapped: true },
  tie: ["soc", "state", "slug"],
  sort: { key: "filed", dir: "desc" },
  lead: ["state", "filed", "certified", "median_wage"],
  start: { filters: { state: ["US"] } },
  pin: { field: "soc", open: "", words: { one: "job", many: "jobs" } },
  source:
    "From DOL's PERM files and case status, counted as the sponsor finder counts them: each employer's PERM filings, certifications and denials for a job in a state, and the typical wage offered and days to a decision. Every state is a total of its own, so a sum over states counts a filing twice.",
};

/**
 * DOL's SeasonalJobs feeds: H-2A and H-2B applications DOL accepted, and H-2A job orders, since February 2024, the job
 * itself before a decision (scripts/ingest_seasonal_jobs.py writes `seasonal_postings`, 175,000 rows).
 */
const JOB_ORDERS: RecordSet = {
  key: "job-orders",
  label: "H-2A and H-2B job orders",
  one: "job order",
  many: "job orders",
  shelf: JOBS,
  family: "employer",
  table: "seasonal_postings",
  fields: [
    { key: "employer", label: "Employer", kind: "text", sql: "employer_name", words: true, group: true },
    { key: "case_number", label: "Case number", kind: "text", sql: "case_number", words: true },
    {
      key: "feed",
      label: "Kind",
      kind: "choice",
      sql: "feed",
      choices: { h2a: "H-2A application", h2b: "H-2B application", jo: "H-2A job order" },
      note: "An H-2A case is listed as its application and again as its job order.",
    },
    { key: "job_title", label: "Job, as the employer wrote it", kind: "text", sql: "job_title", words: true, group: true },
    { key: "soc_title", label: "Job", kind: "text", sql: "soc_title", group: true },
    { key: "worksite_city", label: "Work city", kind: "text", sql: "worksite_city", group: true, anyCase: true },
    { key: "worksite_state", label: "Work state", kind: "choice", sql: "worksite_state", choices: STATES, pattern: STATE_RE },
    count("workers", "Workers wanted", { bands: [1, 5, 20, 100] }),
    count("workers_foreign", "Foreign workers asked for"),
    { key: "wage", label: "Wage", kind: "number", sql: "wage", unit: "money", bands: [0, 10, 15, 20, 30] },
    { key: "wage_unit", label: "Wage per", kind: "text", sql: "wage_unit", group: true },
    { key: "begin_date", label: "Work starts", kind: "date", sql: "begin_date" },
    { key: "end_date", label: "Work ends", kind: "date", sql: "end_date" },
    { key: "accepted_date", label: "Accepted by DOL", kind: "date", sql: "accepted_date" },
    employerPage("employer_slug = ?"),
  ],
  title: "employer",
  link: { kind: "employer", slug: "employer_slug", mapped: true },
  tie: ["case_number"],
  sort: { key: "accepted_date", dir: "desc" },
  lead: ["feed", "worksite_state", "workers", "wage"],
  start: { filters: { feed: ["h2a", "h2b"] } },
  time: { dates: [{ field: "accepted_date", finest: "day" }, { field: "begin_date", finest: "day" }] },
  source:
    "From DOL's SeasonalJobs data feeds (February 2024 on): each H-2A and H-2B application DOL accepted and each H-2A job order, with the job, the workers wanted, the wage offered and its unit, the work period and the city and state of the work. No contact details or street addresses are kept.",
};

const POLICY = "Policy";

/** A JSON list of names (`["USCIS", "DHS"]`) as words: "USCIS, DHS"; an empty list none. */
const jsonNames = (col: string) => `REPLACE(REPLACE(REPLACE(NULLIF(${col}, '[]'), '["', ''), '"]', ''), '", "', ', ')`;

/**
 * Every notice the policy feed keeps: the Federal Register's immigration documents and the agencies', courts' and
 * Congress's own (scripts/lib_policy_feed.py writes `policy_notices`). A notice held for review isn't in the table.
 */
const POLICY_NOTICES: RecordSet = {
  key: "policy-notices",
  label: "Policy notices and rules",
  one: "notice",
  many: "notices",
  shelf: POLICY,
  table: "policy_notices",
  from: `(SELECT * FROM policy_notices WHERE ${SHOWN_NOTICE}) AS policy_notices`,
  fields: [
    { key: "published", label: "Published", kind: "date", sql: "publication_date" },
    {
      key: "source",
      label: "From",
      kind: "choice",
      sql: "source",
      choices: {
        "federal-register": "The Federal Register",
        "public-inspection": "The Federal Register, before publication",
        "white-house": "The White House",
        oflc: "DOL's foreign labor office",
        "uscis-news": "USCIS news",
        "uscis-policy-manual": "USCIS Policy Manual",
        "uscis-policy-memoranda": "USCIS policy memos",
        "uscis-form-updates": "USCIS form updates",
        "dol-news": "DOL news",
        "dol-oig": "DOL's Inspector General",
        "ice-news": "ICE news",
        "state-news": "State Department news",
        congress: "Congress",
        courtlistener: "Court opinions",
        "courtlistener-dockets": "Court dockets",
        balca: "Labor appeals board (BALCA)",
        doj: "Justice Department",
        embassies: "Embassies",
      },
      pattern: /^[a-z][a-z-]{1,39}$/,
    },
    { key: "type", label: "Kind", kind: "text", sql: "type", words: true, group: true },
    { key: "title", label: "Title", kind: "text", sql: "title", words: true },
    { key: "summary", label: "Summary", kind: "text", sql: "abstract", words: true, column: false },
    { key: "agencies", label: "Agencies", kind: "text", sql: jsonNames("agencies"), words: true },
    { key: "topics", label: "Topics", kind: "text", sql: jsonNames("topics"), words: true },
    { key: "action", label: "Action", kind: "text", sql: "action", group: true },
    { key: "citation", label: "Citation", kind: "text", sql: "citation" },
    { key: "effective", label: "Takes effect", kind: "date", sql: "effective_on" },
    { key: "comments", label: "Comment deadline", kind: "date", sql: "comments_close_on" },
  ],
  title: "title",
  rowLink: { path: "/policy-changes" },
  sourceUrl: "html_url",
  tie: ["document_number"],
  sort: { key: "published", dir: "desc" },
  lead: ["published", "source", "type"],
  time: { dates: [{ field: "published", finest: "day" }, { field: "effective", finest: "day" }] },
  source:
    "From the Federal Register's immigration documents and the agencies', courts' and Congress's own pages, as the policy changes page lists them: each notice, rule, announcement, decision or bill with its day, its kind and, for a Register document, the day it takes effect and its comment deadline.",
};

/** The Supreme Court's immigration cases since October 2007 (scripts/build_supreme_court_cases.py writes the table). */
const SUPREME_COURT: RecordSet = {
  key: "supreme-court",
  label: "Supreme Court immigration cases",
  one: "case",
  many: "cases",
  shelf: POLICY,
  table: "supreme_court_cases",
  fields: [
    { key: "name", label: "Case", kind: "text", sql: "name", words: true },
    { key: "docket", label: "Docket number", kind: "text", sql: "docket", words: true },
    { key: "term", label: "October term", kind: "text", sql: "CAST(term AS TEXT)", group: true },
    { key: "outcome", label: "Outcome", kind: "text", sql: "outcome", group: true },
    { key: "decided", label: "Decided", kind: "date", sql: "decided_on" },
    { key: "argued", label: "Argued", kind: "date", sql: "argued_on" },
    { key: "granted", label: "Taken by the Court", kind: "date", sql: "granted_on" },
    { key: "question", label: "The question", kind: "text", sql: "question", words: true, column: false },
    { key: "summary", label: "The Court's summary", kind: "text", sql: "summary", words: true, column: false },
  ],
  title: "name",
  rowLink: { path: "/policy-changes" },
  sourceUrl: "COALESCE(opinion_url, docket_url)",
  tie: ["docket"],
  sort: { key: "decided", dir: "desc" },
  lead: ["outcome", "decided", "argued"],
  time: {
    dates: [
      { field: "decided", finest: "day" },
      { field: "argued", finest: "day" },
      { field: "granted", finest: "day" },
    ],
  },
  source:
    "From the Supreme Court's own lists of the cases it granted since October 2007, its questions presented and its opinions: each case whose question or ruling is about immigration, with the days it was taken, argued and decided, and how it came out. A person named in a case is shown by initials.",
};

/**
 * Each immigration rule the policy feed follows through its stages: the agenda's plan, the White House's review, the
 * Register's proposed and final rules (scripts/ingest_rule_pipeline.py writes `rule_pipeline`).
 */
const RULE_PIPELINE: RecordSet = {
  key: "rule-pipeline",
  label: "Rules on the way",
  one: "rule",
  many: "rules",
  shelf: POLICY,
  table: "rule_pipeline",
  fields: [
    { key: "title", label: "Rule", kind: "text", sql: "title", words: true },
    { key: "rin", label: "Regulation number (RIN)", kind: "text", sql: "rin", words: true },
    { key: "agency", label: "Agency", kind: "text", sql: "agency", group: true },
    { key: "review", label: "Stage at the White House's review", kind: "text", sql: "COALESCE(f_stage, p_stage)", group: true },
    { key: "received", label: "The White House received it", kind: "date", sql: "COALESCE(f_received, p_received)" },
    { key: "proposed", label: "Proposed rule published", kind: "date", sql: "proposed_published" },
    { key: "comments", label: "Comment deadline", kind: "date", sql: "comments_close" },
    { key: "final", label: "Final rule published", kind: "date", sql: "final_published" },
    { key: "effective", label: "Takes effect", kind: "date", sql: "effective_on" },
    { key: "agenda_stage", label: "Stage on the agenda", kind: "text", sql: "a_stage", group: true },
    { key: "priority", label: "Priority on the agenda", kind: "text", sql: "a_priority", group: true },
    { key: "next", label: "Next step on the agenda", kind: "text", sql: "a_next_action", group: true },
    { key: "next_date", label: "Its date, as the agenda prints it", kind: "text", sql: "a_next_date" },
  ],
  title: "title",
  rowLink: { path: "/policy-changes" },
  tie: ["rin"],
  sort: { key: "proposed", dir: "desc" },
  lead: ["agency", "proposed", "final"],
  time: {
    dates: [
      { field: "proposed", finest: "day" },
      { field: "final", finest: "day" },
      { field: "received", finest: "day" },
    ],
  },
  source:
    "From the Unified Agenda, the White House's regulatory review (OIRA), public inspection and the Federal Register: each immigration rule the policy changes page follows, the stage under review and the day the White House received it, the days its proposed and final rules were published, its comment deadline and the day it takes effect, and what the agency's agenda plans next, its date as printed (a month and year, the day often 00).",
};

const DOL_FIGURES = "DOL's own figures";

/**
 * Decisions by day: DOL's published files counted by decision day (PERM since FY2008; H-2A, H-2B and CW-1 since FY2025)
 * and our own daily check of DOL's live PERM record, which leaves out its catch-up days (scripts/ingest_case_status_direct.py
 * and scripts/dump_observations.py write `daily_decisions`).
 */
const DAILY_DECISIONS: RecordSet = {
  key: "daily-decisions",
  label: "Decisions by day",
  one: "day",
  many: "days",
  shelf: DOL_FIGURES,
  table: "daily_decisions",
  fields: [
    { key: "date", label: "Day", kind: "date", sql: "date" },
    {
      key: "fy",
      label: "Fiscal year",
      kind: "choice",
      sql: "(CAST(substr(date, 1, 4) AS INTEGER) + (CAST(substr(date, 6, 2) AS INTEGER) >= 10))",
      numeric: true,
      firstYear: 2008,
    },
    {
      key: "source",
      label: "Counted from",
      kind: "choice",
      sql: "source",
      choices: {
        "dol-disclosure": "PERM, DOL's published files",
        "sweep-observed": "PERM, from DOL's case status",
        "dol-disclosure-h2a": "H-2A, DOL's published files",
        "dol-disclosure-h2b": "H-2B, DOL's published files",
        "dol-disclosure-cw1": "CW-1, DOL's published files",
      },
      pattern: /^[a-z0-9][a-z0-9-]{1,39}$/,
      note: "The two PERM counts are the same decisions seen twice: by the day DOL decided, and by the day our check saw it.",
    },
    count("total", "Decisions", { bands: [0, 1, 100, 500, 1000] }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("withdrawn", "Withdrawn"),
  ],
  title: "date",
  rowLink: { path: "/perm-decision-activity" },
  tie: ["date", "source"],
  sort: { key: "date", dir: "desc" },
  lead: ["source", "total", "certified", "denied"],
  start: { filters: { source: ["dol-disclosure"] } },
  source:
    "Counted from DOL's own published disclosure files by the day DOL decided each case (PERM since October 2007; H-2A, H-2B and CW-1 since October 2024), and from our check of DOL's live PERM record by the day it saw each decision, which begins August 2026 and leaves out its first catch-up days. A day with no decisions in a file has no row.",
};

/**
 * PERM cases by the month their recruiting began (scripts/build_recruitment.py writes `perm_recruitment_months` after
 * each quarterly file): a month is listed once its cases are nearly all decided, since DOL's file holds decided cases.
 */
const RECRUITMENT_MONTHS: RecordSet = {
  key: "recruitment-months",
  label: "Recruitment by month",
  one: "month",
  many: "months",
  shelf: DOL_FIGURES,
  table: "perm_recruitment_months",
  fields: [
    { key: "month", label: "Recruiting began", kind: "date", sql: "month", grain: "month", stored: "month" },
    count("cases", "PERM cases", { bands: [0, 1000, 5000, 10_000] }),
    count("certified", "Certified"),
    count("denied", "Denied"),
    count("withdrawn", "Withdrawn"),
    { key: "to_filing_p25", label: "Days to filing, a quarter within", kind: "number", sql: "to_filing_p25", unit: "days" },
    { key: "to_filing_p50", label: "Typical days from first step to filing", kind: "number", sql: "to_filing_p50", unit: "days", bands: [0, 60, 90, 120, 150, 180] },
    { key: "to_filing_p75", label: "Days to filing, three quarters within", kind: "number", sql: "to_filing_p75", unit: "days" },
    { key: "to_decision_p50", label: "Typical days from filing to decision", kind: "number", sql: "to_decision_p50", unit: "days", bands: DAY_BANDS },
  ],
  title: "month",
  rowLink: { path: "/perm-recruitment" },
  tie: ["month"],
  sort: { key: "month", dir: "desc" },
  lead: ["cases", "to_filing_p50", "certified"],
  source:
    "From DOL's PERM disclosure files: every decided case filed on the current Form 9089, by the month its first recruitment step began (the job order, the newspaper ads or an additional step). DOL's file holds decided cases only, so a month is listed once nearly all of its cases have been decided.",
};

/** One DOL reading's rows from one of its lists, the reading DOL recorded last for its date, as dolRows keeps them. */
const dolList = (date: "perm_as_of" | "pwd_as_of", list: string, kind: string, item: string, month: string, days = "NULL", remaining = "NULL", period = "NULL") =>
  `SELECT r.${date} AS as_of, '${kind}' AS kind, ${item} AS item, ${month} AS month, ${days} AS days, ${remaining} AS remaining, ${period} AS period ` +
  `FROM processing_time_readings AS r, json_each(r.json, '$.${list}') AS j WHERE r.${date} <> '' AND ` +
  `r.fetched_at = (SELECT MAX(x.fetched_at) FROM processing_time_readings AS x WHERE x.${date} = r.${date})`;
const at = (key: string) => `json_extract(j.value, '$.${key}')`;

/**
 * Every value DOL's processing times page published, one row each, as the open data file lists them
 * (src/lib/openData.ts dolRows): PERM's queues and average days by PERM date, the wage queues and the PERM wage backlog
 * by wage date, each date's newest reading (`processing_time_readings`, JSON per reading).
 */
const DOL_TIMES_FROM =
  "(" +
  [
    dolList("perm_as_of", "permQueues", "perm_queue", at("queue"), at("priorityDate")),
    dolList("perm_as_of", "permAverageDays", "perm_average_days", at("determination"), at("month"), at("calendarDays"), "NULL", at("period")),
    dolList("pwd_as_of", "pwdQueues", "pwd_queue_oews", at("program"), at("oewsReceiptDate")),
    dolList("pwd_as_of", "pwdQueues", "pwd_queue_non_oews", at("program"), at("nonOewsReceiptDate")),
    dolList("pwd_as_of", "pwdPermBacklog", "pwd_perm_backlog", "'PERM'", at("receiptMonth"), "NULL", at("remainingRequests")),
  ].join(" UNION ALL ") +
  ") AS dol_times";

const DOL_TIMES: RecordSet = {
  key: "dol-times",
  label: "DOL's posted processing times",
  one: "figure",
  many: "figures",
  shelf: DOL_FIGURES,
  table: "processing_time_readings",
  from: DOL_TIMES_FROM,
  fields: [
    { key: "as_of", label: "DOL's date", kind: "date", sql: "as_of" },
    {
      key: "kind",
      label: "Figure",
      kind: "choice",
      sql: "kind",
      choices: {
        perm_queue: "PERM: the month DOL is working on",
        perm_average_days: "PERM: average days to a decision",
        pwd_queue_oews: "Wage requests: the month DOL is working on, OEWS",
        pwd_queue_non_oews: "Wage requests: the month DOL is working on, not OEWS",
        pwd_perm_backlog: "PERM wage requests still waiting, by month received",
      },
    },
    { key: "item", label: "Queue, step or program", kind: "text", sql: "item", words: true, group: true },
    { key: "month", label: "Month", kind: "date", sql: "month", grain: "month", stored: "month" },
    { key: "days", label: "Average days", kind: "number", sql: "days", unit: "days", bands: [0, 100, 200, 300, 400, 500] },
    count("remaining", "Requests still waiting", { bands: [0, 100, 1000, 10_000], stock: "as_of" }),
    { key: "period", label: "Averaged over", kind: "text", sql: "period", group: true },
  ],
  title: "item",
  rowLink: { path: "/perm-queue" },
  tie: ["as_of", "kind", "item", "month"],
  sort: { key: "as_of", dir: "desc" },
  lead: ["kind", "month", "days"],
  source:
    "From DOL's processing times page (flag.dol.gov/processingtimes), every reading kept: the month of filings DOL is working on for each PERM queue and for wage requests, PERM's average days to a decision, and the PERM wage requests still waiting by the month received. Where DOL printed \"--\" the month is blank. DOL republishes about once a month; each date shows the reading recorded last.",
};

/** Each program's fiscal years in DOL's Selected Statistics (perm_docs, scripts/ingest_dol_selected_stats.py). */
const DOL_YEARLY_FROM = `(${DOL_YEARLY_PROGRAMS.map(
  (p) =>
    `SELECT '${p}' AS program, json_extract(y.value, '$.fy') AS fy, json_extract(y.value, '$.asOf') AS as_of, ` +
    `json_extract(y.value, '$.received.year') AS received, json_extract(y.value, '$.certified.year') AS certified, ` +
    `json_extract(y.value, '$.denied.year') AS denied, json_extract(y.value, '$.withdrawn.year') AS withdrawn, ` +
    `json_extract(y.value, '$.positionsCertified.year') AS positions, json_extract(y.value, '$.timelyPct.year') AS timely ` +
    `FROM perm_docs AS d, json_each(d.json, '$.${p}.years') AS y WHERE d.key = '${DOL_YEARLY_DOC}'`,
).join(" UNION ALL ")}) AS dol_yearly`;

const DOL_YEARLY: RecordSet = {
  key: "dol-yearly-totals",
  label: "DOL's yearly totals for LCA, H-2A, H-2B and CW-1",
  one: "program year",
  many: "program years",
  shelf: DOL_FIGURES,
  table: "perm_docs",
  from: DOL_YEARLY_FROM,
  fields: [
    { key: "program", label: "Program", kind: "choice", sql: "program", choices: DOL_YEARLY_NAMES },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2017 },
    { key: "as_of", label: "Counted to", kind: "date", sql: "as_of" },
    count("received", "Applications received", { bands: [0, 1000, 10_000, 100_000] }),
    count("certified", "Certified", { bands: [0, 1000, 10_000, 100_000] }),
    count("denied", "Denied", { bands: [0, 100, 1000] }),
    count("withdrawn", "Withdrawn", { bands: [0, 100, 1000] }),
    count("positions", "Positions certified", { bands: [0, 10_000, 100_000] }),
    { key: "timely", label: "Processed on time", kind: "number", sql: "timely", unit: "percent" },
  ],
  title: "program",
  tie: ["program", "fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["fy", "received", "certified", "denied"],
  source:
    "From DOL's Selected Statistics, one sheet per program and fiscal year, rounded as DOL prints them. Where DOL's quarters don't add up to its year's applications received, the year's figure is shown as printed.",
};

/**
 * What employers answered to Form 9089's layoff question, by fiscal year and, for the newest one, by employer
 * (perm_docs, scripts/build_layoff_disclosures.py after each PERM load), as /perm-layoff-disclosures shows them.
 */
const LAYOFF_OUTCOMES = [
  ["certified", "certified"],
  ["denied", "denied"],
  ["withdrawn", "withdrawn"],
] as const;
const LAYOFF_YEARS_FROM =
  "(SELECT json_extract(y.value, '$.fy') AS fy, json_extract(y.value, '$.from') AS first_decision, " +
  "json_extract(y.value, '$.through') AS through, json_extract(y.value, '$.cases') AS cases, " +
  "json_extract(y.value, '$.answered') AS answered, json_extract(y.value, '$.yes') AS yes, " +
  (["yes", "no"] as const)
    .flatMap((a) => LAYOFF_OUTCOMES.map(([o]) => `json_extract(y.value, '$.${a}Outcomes.${o}') AS ${a}_${o}`))
    .join(", ") +
  ` FROM perm_docs AS d, json_each(d.json, '$.years') AS y WHERE d.key = '${LAYOFF_DOC}') AS layoff_years`;
const LAYOFF_SOURCE =
  "From DOL's PERM disclosure files, which print each decided application's answer to Form 9089's layoff question (Section G, Item 12) as Y or N. A blank answer is counted as unanswered, never as no. \"Decided through\" is the last decision day DOL's newest file holds for the year.";

const LAYOFF_YEARS: RecordSet = {
  key: "layoff-years",
  label: "PERM layoff answers by year",
  one: "fiscal year",
  many: "fiscal years",
  shelf: DOL_FIGURES,
  table: "perm_docs",
  from: LAYOFF_YEARS_FROM,
  fields: [
    { key: "fy", label: "Fiscal year decided", kind: "choice", sql: "fy", numeric: true, firstYear: 2016 },
    { key: "first_decision", label: "Decided from", kind: "date", sql: "first_decision" },
    { key: "through", label: "Decided through", kind: "date", sql: "through" },
    count("cases", "Applications decided"),
    count("answered", "Answered the question"),
    count("yes", "Said yes to a layoff"),
    ...(["yes", "no"] as const).flatMap((a) =>
      LAYOFF_OUTCOMES.map(([o, words]) => count(`${a}_${o}`, `Said ${a}, ${words}`)),
    ),
  ],
  title: "fy",
  rowLink: { path: LAYOFF_PATH },
  tie: ["fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["answered", "yes", "through"],
  source: LAYOFF_SOURCE,
};

const LAYOFF_EMPLOYERS_FROM =
  "(SELECT json_extract(d.json, '$.newestFy') AS fy, json_extract(d.json, '$.newestThrough') AS through, " +
  "json_extract(r.value, '$.name') AS name, json_extract(r.value, '$.slug') AS slug, " +
  "json_extract(r.value, '$.yes') AS yes, json_extract(r.value, '$.answered') AS answered, " +
  "json_extract(r.value, '$.certified') AS certified " +
  `FROM perm_docs AS d, json_each(d.json, '$.employers') AS r WHERE d.key = '${LAYOFF_DOC}') AS layoff_employers`;

const LAYOFF_EMPLOYERS: RecordSet = {
  key: "layoff-employers",
  label: "Employers that said yes to a layoff",
  one: "employer",
  many: "employers",
  shelf: DOL_FIGURES,
  family: "employer",
  table: "perm_docs",
  from: LAYOFF_EMPLOYERS_FROM,
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    { key: "fy", label: "Fiscal year decided", kind: "choice", sql: "fy", numeric: true, firstYear: 2016 },
    { key: "through", label: "Decided through", kind: "date", sql: "through" },
    count("yes", "Applications that said yes", { bands: [1, 2, 10, 100] }),
    count("answered", "Applications that answered", { bands: COUNT_BANDS }),
    count("certified", "Of the yeses, certified"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug" },
  tie: ["name", "slug"],
  sort: { key: "yes", dir: "desc" },
  lead: ["yes", "answered", "certified"],
  source: `${LAYOFF_SOURCE} The employers that said yes at least once in DOL's newest decided fiscal year, each spelling counted on its page.`,
};

/**
 * Each area's employers that filed PERM within two years of a layoff notice (perm_docs,
 * scripts/build_layoff_two_years.py after every notice load), as /layoffs shows them. A row is the doc's array:
 * [slug, name, applications, within, notices, jobs, first, latest].
 */
const TWO_YEAR_FROM =
  "(SELECT json_extract(a.value, '$.label') AS area, json_extract(a.value, '$.kind') AS area_kind, " +
  "json_extract(r.value, '$[0]') AS slug, json_extract(r.value, '$[1]') AS name, " +
  "json_extract(r.value, '$[2]') AS applications, json_extract(r.value, '$[3]') AS within_two_years, " +
  "json_extract(r.value, '$[4]') AS notices, json_extract(r.value, '$[5]') AS jobs, " +
  "json_extract(r.value, '$[6]') AS first_notice, json_extract(r.value, '$[7]') AS latest_notice " +
  `FROM perm_docs AS d, json_each(d.json, '$.areas') AS a, json_each(a.value, '$.rows') AS r WHERE d.key = '${TWO_YEARS_DOC}') AS two_years`;

const TWO_YEAR_KINDS = { all: "Every state counted", region: "Region", state: "State", metro: "Metro area" } as const;

const LAYOFF_TWO_YEARS: RecordSet = {
  key: "layoff-two-years",
  label: "PERM filings within two years of a layoff notice",
  one: "employer in an area",
  many: "employers by area",
  shelf: DOL_FIGURES,
  family: "employer",
  table: "perm_docs",
  from: TWO_YEAR_FROM,
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    { key: "area", label: "State or region", kind: "text", sql: "area" },
    { key: "area_kind", label: "Kind of area", kind: "choice", sql: "area_kind", choices: TWO_YEAR_KINDS },
    count("within_two_years", "Applications within two years", { bands: [1, 2, 10, 100] }),
    count("applications", "Applications counted", { bands: COUNT_BANDS }),
    count("notices", "Layoff notices"),
    count("jobs", "Jobs in the notices"),
    { key: "first_notice", label: "First notice", kind: "date", sql: "first_notice", stored: "either" },
    { key: "latest_notice", label: "Latest notice", kind: "date", sql: "latest_notice", stored: "either" },
  ],
  title: "name",
  link: { kind: "employer", slug: "slug" },
  tie: ["area", "name", "slug"],
  sort: { key: "within_two_years", dir: "desc" },
  lead: ["within_two_years", "applications", "area"],
  source:
    "Decided PERM applications filed since October 2024 whose employer had filed a WARN layoff notice in the same state or area in the 730 days before the filing. An application is counted only where its state's list of notices covers those days. A notice rarely lists job titles and small layoffs file none, so this isn't a count of applications DOL's proposed two-year bar would stop.",
};

/** Who USCIS's approved H-1B petitions were for, a row per year, kind and name (perm_docs, scripts/ingest_uscis_h1b_reports.py). */
const H1B_WHO_KINDS = { country: "Country of birth", education: "Highest degree", occupation: "Kind of job", age: "Age" } as const;
const H1B_DOC_YEARS = (list: string) =>
  `perm_docs AS d, json_each(d.json, '$.${list}') AS y WHERE d.key = '${H1B_ANNUAL_DOC}'`;
const H1B_WHO_FROM = `(${Object.keys(H1B_WHO_KINDS)
  .map(
    (k) =>
      `SELECT json_extract(y.value, '$.fy') AS fy, '${k}' AS kind, json_extract(c.value, '$[0]') AS name, ` +
      `json_extract(c.value, '$[1]') AS approved FROM perm_docs AS d, json_each(d.json, '$.characteristics') AS y, ` +
      `json_each(y.value, '$.${k}') AS c WHERE d.key = '${H1B_ANNUAL_DOC}'`,
  )
  .join(" UNION ALL ")}) AS h1b_who`;

const H1B_WHO: RecordSet = {
  key: "h1b-approvals-by-worker",
  label: "H-1B approvals by birth country, degree, job and age",
  one: "row",
  many: "rows",
  shelf: USCIS,
  table: "perm_docs",
  from: H1B_WHO_FROM,
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2011 },
    { key: "kind", label: "Counted by", kind: "choice", sql: "kind", choices: H1B_WHO_KINDS },
    { key: "name", label: "Country, degree, job or age", kind: "text", sql: "name" },
    count("approved", "Petitions approved", { bands: [0, 100, 1000, 10_000, 100_000] }),
  ],
  title: "name",
  tie: ["fy", "kind", "name"],
  sort: { key: "approved", dir: "desc" },
  lead: ["fy", "kind", "approved"],
  source:
    "From USCIS's yearly report to Congress on the characteristics of H-1B workers. Country lists hold the twenty largest each year. A petition isn't a person: an extension or a change of employer counts too.",
};

const H1B_YEARS: RecordSet = {
  key: "h1b-petitions-by-year",
  label: "H-1B petitions filed and approved each year, and the middle pay",
  one: "year",
  many: "years",
  shelf: USCIS,
  table: "perm_docs",
  from:
    `(SELECT p.fy, p.filed, p.approved, c.pay FROM (SELECT json_extract(y.value, '$.fy') AS fy, ` +
    `json_extract(y.value, '$.filed') AS filed, json_extract(y.value, '$.approved') AS approved FROM ${H1B_DOC_YEARS("petitions")}) AS p ` +
    `LEFT JOIN (SELECT json_extract(y.value, '$.fy') AS fy, json_extract(y.value, '$.pay.all') AS pay ` +
    `FROM ${H1B_DOC_YEARS("characteristics")}) AS c ON c.fy = p.fy) AS h1b_years`,
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2000 },
    count("filed", "Petitions filed", { bands: [0, 100_000, 300_000] }),
    count("approved", "Petitions approved", { bands: [0, 100_000, 300_000] }),
    { key: "pay", label: "Middle yearly pay", kind: "number", sql: "pay", unit: "dollars" },
  ],
  title: "fy",
  tie: ["fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["filed", "approved", "pay"],
  source:
    "From USCIS's yearly reports to Congress on H-1B petitions. A year no report here gives is left out, and so is the pay where its report wasn't read.",
};

/** DOL's H-2A wage rates, a row per state and period (perm_docs, scripts/ingest_dol_aewr.py). */
const AEWR_FROM =
  `(SELECT s.key AS state, json_extract(p.value, '$.from') AS starts, json_extract(p.value, '$.to') AS ends, ` +
  `CASE json_extract(p.value, '$.kind') WHEN 'single' THEN json_extract(s.value, '$[0]') END AS one_rate, ` +
  `CASE json_extract(p.value, '$.kind') WHEN 'skill' THEN json_extract(s.value, '$[0]') END AS h2a_1, ` +
  `CASE json_extract(p.value, '$.kind') WHEN 'skill' THEN json_extract(s.value, '$[1]') END AS h2a_2, ` +
  `CASE json_extract(p.value, '$.kind') WHEN 'skill' THEN json_extract(s.value, '$[2]') END AS us_1, ` +
  `CASE json_extract(p.value, '$.kind') WHEN 'skill' THEN json_extract(s.value, '$[3]') END AS us_2 ` +
  `FROM perm_docs AS d, json_each(d.json, '$.periods') AS p, json_each(p.value, '$.rates') AS s ` +
  `WHERE d.key = '${AEWR_DOC}') AS aewr`;

const AEWR_RATE = (key: string, label: string): RecordField => ({ key, label, kind: "number", sql: key, unit: "dollars" });

const AEWR: RecordSet = {
  key: "h2a-wage-rates",
  label: "H-2A wage rates by state",
  one: "rate",
  many: "rates",
  shelf: DOL_FIGURES,
  table: "perm_docs",
  from: AEWR_FROM,
  fields: [
    { key: "state", label: "State", kind: "text", sql: "state" },
    { key: "starts", label: "From", kind: "date", sql: "starts" },
    { key: "ends", label: "To", kind: "date", sql: "ends" },
    AEWR_RATE("h2a_1", "H-2A worker, level I"),
    AEWR_RATE("h2a_2", "H-2A worker, level II"),
    AEWR_RATE("us_1", "U.S. worker, level I"),
    AEWR_RATE("us_2", "U.S. worker, level II"),
    AEWR_RATE("one_rate", "One rate (before October 2025)"),
  ],
  title: "state",
  tie: ["state", "starts"],
  sort: { key: "starts", dir: "desc" },
  lead: ["starts", "h2a_1", "h2a_2", "one_rate"],
  source:
    "From DOL's H-2A adverse effect wage rates page: the lowest hourly pay for field and livestock work, by state and the days it applied. Before October 2025 there was one rate a state; since then there are two skill levels, for H-2A and U.S. workers.",
};

/** Afghan and Iraqi special immigrant petitions, a row per year and nationality (perm_docs, scripts/ingest_uscis_siv.py). */
const SIV_NATIONALITIES = { afghan: "Afghan", iraqi: "Iraqi" } as const;
const SIV_FROM = `(${Object.keys(SIV_NATIONALITIES)
  .map(
    (n) =>
      `SELECT json_extract(y.value, '$.fy') AS fy, '${n}' AS nationality, ` +
      ["filed", "approved", "denied", "closed", "revoked", "visas", "familyVisas"]
        .map((k) => `json_extract(y.value, '$.${n}.${k}') AS ${k}`)
        .join(", ") +
      ` FROM perm_docs AS d, json_each(d.json, '$.years') AS y WHERE d.key = '${SIV_DOC}'`,
  )
  .join(" UNION ALL ")}) AS siv`;

const SIV: RecordSet = {
  key: "afghan-iraqi-special-immigrants",
  label: "Afghan and Iraqi special immigrants",
  one: "year",
  many: "years",
  shelf: USCIS,
  table: "perm_docs",
  from: SIV_FROM,
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2019 },
    { key: "nationality", label: "Nationality", kind: "choice", sql: "nationality", choices: SIV_NATIONALITIES },
    count("filed", "Petitions filed"),
    count("approved", "Approved"),
    count("denied", "Denied"),
    count("closed", "Closed"),
    count("revoked", "Revoked"),
    count("visas", "Visas to applicants"),
    count("familyVisas", "Visas to family members"),
  ],
  title: "nationality",
  tie: ["fy", "nationality"],
  sort: { key: "fy", dir: "desc" },
  lead: ["fy", "approved", "denied"],
  source:
    "From USCIS's yearly report to Congress on Afghan and Iraqi special immigrant petitions (Form I-360). Petitions count the principal applicant. Visas are in the reports to fiscal year 2023 only.",
};

/** Two yearly tables of USCIS's statistical report (perm_docs, scripts/ingest_uscis_annual_report.py). */
const ANNUAL_REPORT_FROM = (list: string, columns: Record<string, string>) =>
  `(SELECT ${Object.entries(columns)
    .map(([as, path]) => `json_extract(y.value, '$.${path}') AS ${as}`)
    .join(", ")} FROM perm_docs AS d, json_each(d.json, '$.${list}') AS y WHERE d.key = '${ANNUAL_REPORT_DOC}') AS annual_${list}`;

const FEAR_YEARS: RecordSet = {
  key: "uscis-fear-screenings-by-year",
  label: "Credible and reasonable fear screenings by year",
  one: "year",
  many: "years",
  shelf: USCIS,
  table: "perm_docs",
  from: ANNUAL_REPORT_FROM("fear", {
    fy: "fy",
    credible_referred: "credibleReferred",
    credible_completed: "credibleCompleted",
    reasonable_referred: "reasonableReferred",
    reasonable_completed: "reasonableCompleted",
  }),
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2019 },
    count("credible_referred", "Credible fear referrals"),
    count("credible_completed", "Credible fear completed"),
    count("reasonable_referred", "Reasonable fear referrals"),
    count("reasonable_completed", "Reasonable fear completed"),
  ],
  title: "fy",
  tie: ["fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["credible_referred", "credible_completed"],
  source: "From the appendix of USCIS's yearly statistical report, every asylum office together, rounded to the nearest hundred.",
};

const ONLINE_FILINGS: RecordSet = {
  key: "uscis-online-filings",
  label: "Applications filed online with USCIS each year",
  one: "year",
  many: "years",
  shelf: USCIS,
  table: "perm_docs",
  from: ANNUAL_REPORT_FROM("online", { fy: "fy", forms: "forms", fees: "fees", total: "total" }),
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2018 },
    count("forms", "Forms filed online"),
    count("fees", "Immigrant fees paid online"),
    count("total", "All filed or paid online"),
  ],
  title: "fy",
  tie: ["fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["forms", "total"],
  source: "From USCIS's yearly statistical report. Which forms can be filed online has grown year by year.",
};

/** Homeland Security's yearbook tables (perm_docs, scripts/ingest_ohss_yearbook.py), rounded to the nearest 10. */
const OHSS_SOURCE = "From Homeland Security's Yearbook of Immigration Statistics and its state data file, rounded to the nearest 10. A withheld figure is blank.";

/** A row per country and year from one of the yearbook's by-country-of-birth tables. */
const OHSS_COUNTRY_YEARS = (table: string) =>
  `(SELECT json_extract(c.value, '$.name') AS country, json_extract(d.json, '$.${table}.years[' || v.key || ']') AS fy, v.value AS people ` +
  `FROM perm_docs AS d, json_each(d.json, '$.${table}.countries') AS c, json_each(c.value, '$.values') AS v ` +
  `WHERE d.key = '${OHSS_DOC}') AS ohss_${table}`;

const ohssCountrySet = (table: string, key: string, label: string, people: string): RecordSet => ({
  key,
  label,
  one: "country and year",
  many: "countries and years",
  shelf: USCIS,
  table: "perm_docs",
  from: OHSS_COUNTRY_YEARS(table),
  fields: [
    { key: "country", label: "Country of birth", kind: "text", sql: "country", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2015 },
    count("people", people),
  ],
  title: "country",
  tie: ["country", "fy"],
  sort: { key: "people", dir: "desc" },
  lead: ["fy", "people"],
  source: OHSS_SOURCE,
});

const GREEN_CARD_COUNTRIES = ohssCountrySet("greenCards", "green-cards-by-country", "Green cards granted by country of birth", "Green cards");
const CITIZEN_COUNTRIES = ohssCountrySet("citizens", "new-citizens-by-country", "New citizens by country of birth", "People naturalized");

const GREEN_CARD_MIX: RecordSet = {
  key: "green-cards-by-country-and-kind",
  label: "Green cards by country of birth and kind, newest year",
  one: "country",
  many: "countries",
  shelf: USCIS,
  table: "perm_docs",
  from:
    `(SELECT c.key AS country, json_extract(d.json, '$.fy') AS fy, ` +
    ["relatives", "family", "employment", "diversity", "refugees", "other"]
      .map((as, i) => `json_extract(c.value, '$[${i}]') AS ${as}`)
      .join(", ") +
    ` FROM perm_docs AS d, json_each(d.json, '$.classesByCountry.countries') AS c WHERE d.key = '${OHSS_DOC}') AS ohss_mix`,
  fields: [
    { key: "country", label: "Country of birth", kind: "text", sql: "country", words: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2024 },
    count("employment", "Employment preferences"),
    count("relatives", "Immediate relatives of citizens"),
    count("family", "Family preferences"),
    count("diversity", "Diversity visa"),
    count("refugees", "Refugees and asylees"),
    count("other", "Other"),
  ],
  title: "country",
  tie: ["country"],
  sort: { key: "employment", dir: "desc" },
  lead: ["employment", "relatives", "family"],
  source: OHSS_SOURCE,
};

const STATE_IMMIGRATION: RecordSet = {
  key: "green-cards-by-state",
  label: "Green cards, new citizens and refugees by state",
  one: "state and year",
  many: "states and years",
  shelf: USCIS,
  table: "perm_docs",
  from:
    `(SELECT ` +
    ["state", "fy", "greenCards", "adjustments", "newArrivals", "naturalizations", "refugees", "asylees"]
      .map((k) => `json_extract(r.value, '$.${k}') AS ${k}`)
      .join(", ") +
    ` FROM perm_docs AS d, json_each(d.json, '$.states') AS r WHERE d.key = '${OHSS_DOC}') AS ohss_states`,
  fields: [
    { key: "state", label: "State", kind: "text", sql: "state", words: true, group: true },
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2013 },
    count("greenCards", "Green cards"),
    count("adjustments", "Granted inside the US"),
    count("newArrivals", "New arrivals"),
    count("naturalizations", "New citizens"),
    count("refugees", "Refugee arrivals"),
    count("asylees", "Granted asylum"),
  ],
  title: "state",
  tie: ["state", "fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["fy", "greenCards", "naturalizations"],
  source: OHSS_SOURCE,
};

const IMMIGRATION_HISTORY: RecordSet = {
  key: "green-cards-and-citizens-since-1820",
  label: "Green cards and new citizens every year since 1820",
  one: "year",
  many: "years",
  shelf: USCIS,
  table: "perm_docs",
  from:
    `(SELECT json_extract(r.value, '$.fy') AS fy, json_extract(r.value, '$.greenCards') AS greenCards, json_extract(r.value, '$.citizens') AS citizens ` +
    `FROM perm_docs AS d, json_each(d.json, '$.history') AS r WHERE d.key = '${OHSS_DOC}') AS ohss_history`,
  fields: [
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 1820 },
    count("greenCards", "Green cards"),
    count("citizens", "New citizens"),
  ],
  title: "fy",
  tie: ["fy"],
  sort: { key: "fy", dir: "desc" },
  lead: ["greenCards", "citizens"],
  source: OHSS_SOURCE,
};

const OCCUPATIONS = "Occupations";

/**
 * Every job title the job code finder knows, from DOL's filings and from O*NET, with the code each names and how often
 * it was filed (scripts/build_soc_titles.py writes `soc_titles`, 105,000 rows). Read one first letter at a time through
 * the key's own order, unless a job code narrows it through its index: every title counted by source took 1.25 s cold
 * on the live database (Dec 14 2026).
 */
const SOC_TITLES: RecordSet = {
  key: "soc-titles",
  label: "Job titles and their codes",
  one: "title and code",
  many: "titles and codes",
  shelf: OCCUPATIONS,
  table: "soc_titles",
  fields: [
    {
      key: "letter",
      label: "First letter",
      kind: "choice",
      sql: "title_key",
      choices: LETTER_CHOICES,
      ranges: LETTER_RANGES,
      note: "The titles are read one letter at a time; a job code reads all of its titles.",
    },
    // A to Z in the key's own order (the title folded), which the table's key gives.
    { key: "title", label: "Job title", kind: "text", sql: "title", words: true, order: "title_key" },
    { key: "soc7", label: "Job code", kind: "text", sql: "soc7", exact: SOC_EXACT },
    {
      key: "source",
      label: "Where the title is from",
      kind: "choice",
      sql: "source",
      choices: { dol: "DOL's filings", onet: "O*NET", both: "Both" },
    },
    count("filings", "Filings naming it", { bands: [0, 1, 10, 100, 1000] }),
    count("perm", "PERM filings"),
    count("pwd", "Wage requests"),
    count("lca", "H-1B LCAs"),
  ],
  title: "title",
  rowLink: { path: "/soc-codes" },
  tie: ["title_key", "soc7"],
  sort: { key: "filings", dir: "desc" },
  lead: ["soc7", "source", "filings"],
  bound: { field: "letter", max: 1, unless: ["soc7"], open: "a", words: { one: "letter", many: "letters" } },
  source:
    "From DOL's PERM, wage request and H-1B LCA files and O*NET's own titles: each job title and the six-digit job code it names, with how many filings named it. A title can name more than one code, a row each.",
};

/** O*NET's occupations: each code's title, Job Zone and Bright Outlook (scripts/ingest_onet.py writes `onet_occupations`). */
const ONET: RecordSet = {
  key: "onet",
  label: "O*NET occupations",
  one: "occupation",
  many: "occupations",
  shelf: OCCUPATIONS,
  table: "onet_occupations",
  fields: [
    { key: "title", label: "Occupation", kind: "text", sql: "title", words: true },
    { key: "onet_code", label: "O*NET code", kind: "text", sql: "onet_code", words: true },
    { key: "soc7", label: "Job code", kind: "text", sql: "soc7", words: true, group: true },
    { key: "description", label: "What the work is", kind: "text", sql: "description", words: true, column: false },
    {
      key: "job_zone",
      label: "Job Zone",
      kind: "choice",
      sql: "job_zone",
      numeric: true,
      choices: {
        "1": "1, little or no preparation",
        "2": "2, some preparation",
        "3": "3, medium preparation",
        "4": "4, considerable preparation",
        "5": "5, extensive preparation",
      },
    },
    { key: "bright", label: "Bright Outlook", kind: "text", sql: "bright", group: true },
  ],
  title: "title",
  rowLink: { path: "/soc-codes" },
  tie: ["onet_code"],
  sort: { key: "onet_code", dir: "asc" },
  lead: ["onet_code", "job_zone", "bright"],
  source:
    "From O*NET, the Labor Department's occupation database: each occupation's code, title, what the work is, its Job Zone (how much preparation it takes, one to five) and whether O*NET expects it to grow fast or have many openings (Bright Outlook).",
};

/** isEarly (src/lib/uscisFigures.ts) over a row's petitions received: records.test.ts holds the two to one answer. */
const EARLY_SQL = `CASE WHEN f.family IN (${LATE_RECEIPT_FAMILIES.map((x) => `'${x}'`).join(", ")}) AND CASE f.span WHEN 'quarter'
      THEN f.period = f.fy || 'Q' || f.quarter ELSE f.period >= '${FIRST_QUARTERS_FY}' END THEN 1 ELSE 0 END`;

/**
 * USCIS's reports kept one figure a row (`uscis_quarterly_figures`, scripts/ingest_uscis_quarterly.py), turned into one
 * row per place or group and period with a column for each count. Each period comes from the newest report that printed
 * it (`uscis_figure_periods`), as src/lib/db/uscisFigures.ts reads it: never the table alone, which holds every printing.
 */
const figuresFrom = (families: readonly string[], measures: readonly string[]): string => {
  const year = "substr(f.period, 1, 4)";
  return `(SELECT f.family, f.breakdown, f.item, f.item2, f.span, f.period, f.quarter,
    CASE WHEN f.span IN ('snapshot', 'cumulative') THEN f.fy WHEN f.span = 'month' THEN ${year} + (substr(f.period, 6) >= '10') ELSE CAST(${year} AS INTEGER) END AS fy,
    CASE f.span WHEN 'month' THEN date(f.period || '-01', '+1 month', '-1 day') WHEN 'fiscal_year' THEN f.period || '-09-30'
      WHEN 'quarter' THEN CASE substr(f.period, 6) WHEN '1' THEN (${year} - 1) || '-12-31' WHEN '2' THEN ${year} || '-03-31' WHEN '3' THEN ${year} || '-06-30' ELSE ${year} || '-09-30' END
      ELSE f.quarter_end END AS quarter_end,
    ${measures.map((m) => `MAX(CASE WHEN f.measure = '${m}' THEN f.value END) AS ${m}`).join(", ")},
    ${EARLY_SQL} AS early
    FROM uscis_figure_periods AS p CROSS JOIN uscis_quarterly_figures AS f
      ON f.family = p.family AND f.fy = p.fy AND f.quarter = p.quarter AND f.breakdown = p.breakdown AND f.period = p.period
    WHERE p.family IN (${families.map((x) => `'${x}'`).join(", ")})
    GROUP BY f.family, f.item, f.item2, f.span, f.period${families.length > 1 ? "" : ", f.breakdown"}) AS figures`;
};
const FLOWS = ["received", "approved", "denied", "pending"] as const;
const COVERS: RecordField = {
  key: "covers",
  label: "Covers",
  kind: "choice",
  sql: "span",
  choices: {
    quarter: "One quarter",
    fiscal_year: "A whole fiscal year",
    year_to_date: "The fiscal year so far",
    month: "One month",
    cumulative: "Since the program began",
    snapshot: "The quarter's last day",
  },
};
const PERIOD_ENDS: RecordField = { ...QUARTER_END, label: "Period ended" };
/** Figures as USCIS prints them, its totals beside their parts and years beside their quarters: never added up. */
const printed = (key: string, label: string): RecordField => count(key, label, { sum: false, held: true });
const FOUR_PRINTED: readonly RecordField[] = [
  printed("received", "Received"),
  printed("approved", "Approved"),
  printed("denied", "Denied"),
  printed("pending", "Pending at the period's end"),
];
const NOT_PUBLISHED = "\"Not published\" is a count USCIS withheld, usually because it's small, or never had; it isn't zero.";

/** TPS applications by country (the I-821), each quarter and fiscal year from FY2024. */
const TPS_APPLICATIONS: RecordSet = {
  key: "uscis-tps",
  label: "TPS applications by country",
  one: "country and period",
  many: "countries and periods",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["tps"], FLOWS),
  fields: [
    { key: "country", label: "Country", kind: "text", sql: "CASE item WHEN 'Total' THEN 'Every country' ELSE item END", words: true, group: true },
    COVERS,
    fiscalYear(2024),
    PERIOD_ENDS,
    ...FOUR_PRINTED,
  ],
  title: "country",
  rowLink: { path: "/tps" },
  tie: ["period", "item"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["quarter_end", "covers", "received", "pending"],
  source: `From USCIS's quarterly report on temporary protected status (Form I-821): applications received, approved and denied for each country in each quarter and fiscal year from FY2024, and those pending at the period's end, each as USCIS last printed it. ${NOT_PUBLISHED}`,
};

/** U, T, VAWA and juvenile petitions, by fiscal year since the first and by quarter from FY2024. */
const HUMANITARIAN_PETITIONS: RecordSet = {
  key: "uscis-humanitarian",
  label: "U, T, VAWA and juvenile petitions",
  one: "group and period",
  many: "groups and periods",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["u_visa", "t_visa", "vawa", "sij"], [...FLOWS, "bfd_granted", "bfd_ineligible"]),
  fields: [
    {
      key: "petition",
      label: "Petition",
      kind: "choice",
      sql: "family",
      choices: { u_visa: "U visa (victims of crimes)", t_visa: "T visa (trafficking victims)", vawa: "VAWA self-petition", sij: "Special immigrant juvenile" },
    },
    { key: "form", label: "Form", kind: "text", sql: "CASE family WHEN 'u_visa' THEN 'I-918' WHEN 't_visa' THEN 'I-914' ELSE 'I-360' END", words: true, group: true },
    {
      key: "who",
      label: "Who",
      kind: "choice",
      sql: "item",
      choices: { all: "Everyone", principal: "The victim", family: "Family members", spouse: "Spouses", child: "Children", parent: "Parents" },
    },
    COVERS,
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2008 },
    PERIOD_ENDS,
    ...FOUR_PRINTED,
    count("bfd_granted", "Bona fide determinations (U)", { sum: false }),
    count("bfd_ineligible", "Found ineligible for one (U)", { sum: false }),
    {
      key: "early",
      label: "Received count",
      kind: "choice",
      sql: "early",
      numeric: true,
      choices: { "0": "Settled", "1": "Early, may rise" },
      note: "USCIS's first count of U, T and VAWA petitions received in a quarter can be a small part of the real one.",
    },
  ],
  title: "petition",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["period", "family", "item"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["who", "quarter_end", "covers", "received", "early"],
  source: `From USCIS's quarterly reports on U visa (I-918), T visa (I-914), VAWA and special immigrant juvenile (I-360) petitions: each fiscal year since the first it reports and each quarter from FY2024, each as USCIS last printed it. A quarter's petitions received can be printed far too low at first (U petitions for April to June 2025 went from 137 to 19,229 one report later). A fourth quarter is never printed again, so it and its year stay marked early. ${NOT_PUBLISHED}`,
};

/** The juvenile petitions' waits, decisions, first looks and notices, by month. */
const SIJ_TIMING: RecordSet = {
  key: "uscis-sij-timing",
  label: "Juvenile petitions, waits and decisions by month",
  one: "count",
  many: "counts",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["sij_timing"], ["pending", "decided", "issued", "average_days", "average_months"]),
  fields: [
    {
      key: "step",
      label: "Step",
      kind: "choice",
      sql: "breakdown",
      choices: { pending_by_wait: "Waiting, by how long", decisions: "Decisions", first_touch: "First look at the petition", notices: "Requests and warnings sent" },
    },
    {
      key: "which",
      label: "Which",
      kind: "text",
      sql: "CASE item WHEN 'approved' THEN 'Approved' WHEN 'denied' THEN 'Denied' WHEN 'rfe' THEN 'Request for evidence' WHEN 'noid' THEN 'Notice of intent to deny' WHEN 'all' THEN 'Every petition' WHEN 'Total' THEN 'Every petition' ELSE item END",
      words: true,
      group: true,
    },
    COVERS,
    fiscalYear(2024),
    PERIOD_ENDS,
    count("petitions", "Petitions", { sql: "COALESCE(pending, decided, issued)", sum: false }),
    { key: "average_days", label: "Average days from receipt", kind: "number", sql: "average_days", unit: "days" },
    { key: "average_months", label: "Average months (first report only)", kind: "number", sql: "average_months", unit: "months" },
  ],
  title: "which",
  rowLink: { path: "/uscis-processing-times/i-360" },
  tie: ["period", "breakdown", "item"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["step", "quarter_end", "covers", "petitions", "average_days"],
  source:
    "From the quarterly report USCIS makes to Congress on special immigrant juvenile petitions (I-360), from October 2023: petitions waiting by how long, approvals and denials with their average days, the average days to a first look, and evidence requests and notices of intent to deny. The months of notices come to a little more than USCIS's own total, so read the total's row.",
};

/** People with DACA on each quarter's last day, by country, state, age and more. Opens on the newest quarter. */
const DACA_ACTIVE: RecordSet = {
  key: "uscis-daca-active",
  label: "People with DACA",
  one: "group and quarter",
  many: "groups and quarters",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["daca_active"], ["active"]),
  base: "breakdown <> 'age_summary'",
  fields: [
    {
      key: "counted",
      label: "Counted by",
      kind: "choice",
      sql: "breakdown",
      choices: {
        country: "Country of birth",
        state: "State",
        metro_area: "Metro area",
        age: "Age",
        sex: "Sex",
        marital_status: "Marital status",
        expiration_month: "Month DACA ends",
      },
    },
    { key: "who", label: "Group", kind: "text", sql: "CASE item WHEN 'Total' THEN 'Everyone' ELSE item END", words: true, group: true },
    fiscalYear(2024),
    QUARTER,
    { ...QUARTER_END, label: "On" },
    printed("active", "People with DACA"),
  ],
  title: "who",
  rowLink: { path: "/daca" },
  tie: ["quarter_end", "breakdown", "item"],
  sort: { key: "active", dir: "desc" },
  lead: ["counted", "quarter_end", "active"],
  bound: newestQuarter(["who"]),
  start: { filters: { counted: ["country"] } },
  source: `From USCIS's quarterly reports on active DACA recipients, from March 2020 (June and September 2020 aren't held, and a few quarters lack marital status or age): the people whose DACA was in effect on the quarter's last day, which USCIS rounds to the ten. ${NOT_PUBLISHED}`,
};

/** DACA requests over time, and since 2012 by country of birth and state. */
const DACA_REQUESTS: RecordSet = {
  key: "uscis-daca-requests",
  label: "DACA requests",
  one: "count",
  many: "counts",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["daca_requests"], ["received", "rejected", "accepted", "approved", "denied", "pending"]),
  fields: [
    { key: "counted", label: "Counted by", kind: "choice", sql: "breakdown", choices: { period: "Quarter and year", country: "Country of birth", state: "State" } },
    { key: "place", label: "Place", kind: "text", sql: "CASE WHEN breakdown = 'period' OR item = 'Total' THEN 'Everywhere' ELSE item END", words: true, group: true },
    {
      key: "request",
      label: "Request",
      kind: "choice",
      sql: "CASE breakdown WHEN 'period' THEN item ELSE item2 END",
      choices: { all: "First requests and renewals", initial: "First requests", renewal: "Renewals" },
    },
    COVERS,
    { key: "fy", label: "Fiscal year", kind: "choice", sql: "fy", numeric: true, firstYear: 2012 },
    PERIOD_ENDS,
    printed("accepted", "Accepted"),
    printed("approved", "Approved"),
    count("received", "Received", { sum: false }),
    count("rejected", "Rejected at intake", { sum: false }),
    count("denied", "Denied", { sum: false }),
    count("pending", "Pending at the period's end", { sum: false }),
  ],
  title: "place",
  rowLink: { path: "/daca" },
  tie: ["period", "breakdown", "item", "item2"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["request", "quarter_end", "covers", "accepted", "approved"],
  start: { filters: { counted: ["period"] } },
  source:
    "From USCIS's quarterly DACA report (Form I-821D): requests received, rejected, accepted, approved, denied and pending by fiscal year since 2012 and by quarter from FY2024, and those accepted and approved since August 2012 by country of birth and by state. Each as USCIS last printed it.",
};

/** Waiver applications by form, each quarter from FY2025. USCIS's total row is left out, so a sum is the forms'. */
const WAIVERS: RecordSet = {
  key: "uscis-waivers",
  label: "Waiver applications by form",
  one: "form and quarter",
  many: "forms and quarters",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["waivers"], FLOWS),
  base: "item <> 'Total'",
  fields: [
    { key: "form", label: "Form", kind: "text", sql: "item", words: true, group: true },
    fiscalYear(2025),
    QUARTER,
    QUARTER_END,
    count("received", "Received", { held: true }),
    count("approved", "Approved", { held: true }),
    count("denied", "Denied", { held: true }),
    printed("pending", "Pending at the quarter's end"),
  ],
  title: "form",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["period", "item"],
  sort: { key: "quarter_end", dir: "desc" },
  lead: ["quarter_end", "received", "approved", "pending"],
  time: { dates: [{ field: "quarter_end", finest: "quarter" }], figure: "received" },
  source:
    "From USCIS's quarterly waiver report, from October 2024: applications for a waiver of a ground of inadmissibility received, approved and denied in each quarter and pending at its end, by form (I-191, I-192, I-193, I-212, I-601, I-602 and I-612).",
};

/** EB-5 petitions received each month by category and country of birth. USCIS's totals are left out, so a sum is the parts'. */
const EB5_RECEIPTS: RecordSet = {
  key: "uscis-eb5-receipts",
  label: "EB-5 petitions received",
  one: "category, country and month",
  many: "categories, countries and months",
  shelf: USCIS,
  table: "uscis_figure_periods",
  from: figuresFrom(["eb5_receipts"], ["received"]),
  base: "span = 'month' AND item <> 'Total' AND item2 <> 'Total'",
  fields: [
    { key: "form", label: "Form", kind: "choice", sql: "breakdown", choices: { "I-526": "I-526, standalone investors", "I-526E": "I-526E, regional center investors" } },
    { key: "country", label: "Country of birth", kind: "text", sql: "item2", words: true, group: true },
    { key: "category", label: "Category, as USCIS names it", kind: "text", sql: "item", words: true, group: true },
    { key: "month", label: "Month", kind: "date", sql: "period || '-01'", grain: "month" },
    fiscalYear(2022),
    count("received", "Received", { held: true }),
  ],
  title: "country",
  rowLink: { to: "uscis-form", cols: ["form"] },
  tie: ["period", "breakdown", "item", "item2"],
  sort: { key: "month", dir: "desc" },
  lead: ["form", "category", "month", "received"],
  time: { dates: [{ field: "month", finest: "month" }], figure: "received" },
  source:
    "From USCIS's quarterly reports on EB-5 petitions (I-526 and I-526E), from October 2021: petitions received each month by investment category and country of birth. USCIS lists a few countries and puts the others under Rest of the World, and it renamed the categories in fiscal year 2026 (Rural Area became Rural).",
};

/**
 * Every appeal to the Board of Immigration Appeals in EOIR's monthly case file, as counts: one row for each mix of the
 * years it was filed and decided in, its kind, who filed it, custody, the outcome, EOIR's own words for the decision and
 * the nationality (scripts/ingest_eoir_appeals.py swaps `eoir_appeal_counts` in each month, 200,000 rows). As with the
 * courts' decisions a count is given however small. No share is shown.
 */
const IMMIGRATION_APPEALS: RecordSet = {
  key: APPEALS_SET,
  label: "Immigration appeals",
  one: "count",
  many: "counts",
  shelf: "Immigration courts",
  table: "eoir_appeal_counts",
  fields: [
    { ...fiscalYear(1952), key: "fy_filed", label: "Fiscal year filed", sql: "fy_filed", none: "No filing date" },
    { ...fiscalYear(1952), key: "fy_decided", label: "Fiscal year decided", sql: "fy_decided", none: "Still waiting" },
    { key: "kind", label: "What was appealed", kind: "choice", sql: "kind", choices: Object.fromEntries(APPEAL_KINDS.map((k) => [k.key, k.label])) },
    { key: "filed_by", label: "Who appealed", kind: "choice", sql: "filed_by", choices: APPEAL_FILERS },
    { key: "custody", label: "Custody", kind: "choice", sql: "custody", choices: APPEAL_CUSTODY },
    { key: "outcome", label: "Outcome", kind: "choice", sql: "outcome", choices: APPEAL_OUTCOME_WORDS },
    { key: "decision", label: "Decision, as EOIR names it", kind: "text", sql: "decision", words: true, group: true, none: "None recorded" },
    { key: "nationality", label: "Nationality, as EOIR names it", kind: "text", sql: "nationality", words: true, group: true, none: "Not recorded" },
    count("appeals", "Appeals", { bands: COUNT_BANDS }),
  ],
  title: "nationality",
  rowLink: { path: APPEALS_PATH },
  tie: ["fy_filed", "fy_decided", "kind", "filed_by", "custody", "outcome", "decision", "nationality"],
  sort: { key: "appeals", dir: "desc" },
  lead: ["fy_filed", "kind", "outcome", "appeals"],
  start: { group: ["outcome"], sort: { key: "appeals", dir: "desc" } },
  time: {
    dates: [
      { field: "fy_filed", finest: "fy" },
      { field: "fy_decided", finest: "fy" },
    ],
    figure: "appeals",
  },
  source:
    "Worked out here from the Justice Department's monthly immigration court case file (EOIR): every appeal in it to the Board of Immigration Appeals, counted by the fiscal years it was filed and decided in, what was appealed, who appealed, custody, how it ended and nationality. Fiscal years run October to September. An appeal dated after the file is left out. No person or case is named.",
};

const DETENTION = "ICE detention";
const DETAINED_BANDS = [0, 20_000, 40_000, 60_000] as const;
const ICE_SOURCE =
  "From ICE's own detention statistics workbooks, one for each fiscal year since FY2019, posted on its Detention Management page every few weeks to months.";

/**
 * ICE's detention figures, month by month since October 2018 (scripts/ingest_ice_detention.py writes
 * `ice_detention_months`). An average day's count is an average, so it's never added up over months.
 */
const ICE_MONTHS: RecordSet = {
  key: "ice-detention-months",
  label: "ICE detention by month",
  one: "month",
  many: "months",
  shelf: DETENTION,
  table: "ice_detention_months",
  fields: [
    { key: "month", label: "Month", kind: "date", sql: "month || '-01'", grain: "month" },
    { ...fiscalYear(2019), sql: "fy" },
    count("adp", "Held on an average day", { sum: false, bands: DETAINED_BANDS }),
    count("adp_ice", "Arrested by ICE", { sum: false }),
    count("adp_cbp", "Arrested by CBP", { sum: false }),
    count("adp_convicted", "Convicted of a crime", { sum: false }),
    count("adp_pending", "Criminal charges pending", { sum: false }),
    count("adp_other", "No conviction or charge", { sum: false }),
    { key: "alos", label: "Average stay", kind: "number", sql: "alos", unit: "days", bands: [0, 30, 45, 60, 90] },
    { key: "partial", label: "Month", kind: "choice", sql: "partial", numeric: true, choices: { "0": "Whole month", "1": "Only the days before ICE pulled the data" } },
  ],
  title: "month",
  rowLink: { path: "/ice-detention" },
  tie: ["month"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "adp", "alos"],
  source: `${ICE_SOURCE} An average day's count is ICE's average daily population: the people held each day of the month, averaged; the month ICE pulled its data in covers only the days before. A stay's length counts book-in to book-out for stays that ended that month.`,
};

/** Each ICE detention facility in the newest fiscal year's workbook (`ice_facilities`). */
const ICE_FACILITIES: RecordSet = {
  key: "ice-facilities",
  label: "ICE detention facilities",
  one: "facility",
  many: "facilities",
  shelf: DETENTION,
  table: "ice_facilities",
  fields: [
    { key: "name", label: "Facility, as ICE names it", kind: "text", sql: "name", words: true },
    { key: "state", label: "State", kind: "choice", sql: "state", choices: STATES, pattern: STATE_RE },
    { key: "city", label: "City", kind: "text", sql: "city", words: true, group: true, anyCase: true },
    { key: "aor", label: "ICE field office area", kind: "text", sql: "aor", group: true },
    { key: "type", label: "Type, as ICE codes it", kind: "text", sql: "type", group: true },
    { key: "holds", label: "Holds", kind: "text", sql: "holds", group: true },
    count("adp", "Held on an average day", { bands: [0, 10, 100, 500, 1000] }),
    { key: "alos", label: "Average stay", kind: "number", sql: "alos", unit: "days", bands: [0, 7, 30, 60, 90] },
    { ...fiscalYear(2026), sql: "fy" },
  ],
  title: "name",
  rowLink: { path: "/ice-detention" },
  tie: ["name", "state"],
  sort: { key: "adp", dir: "desc" },
  lead: ["state", "city", "type", "adp", "alos"],
  source: `${ICE_SOURCE} The newest year's facility list: every facility holding anyone when ICE pulled the data (not hold rooms, hospitals or facilities for children), with the people held there on an average day over the year (ICE's four classification levels added) and the year's average stay. Added up, the people held on an average day give the year's average for the facilities in the view.`,
};

/** CBP's encounters at the borders, month by month since October 2020 (`cbp_encounters`). */
const CBP_ENCOUNTERS: RecordSet = {
  key: "cbp-encounters",
  label: "CBP border encounters",
  one: "encounter count",
  many: "encounter counts",
  shelf: DETENTION,
  table: "cbp_encounters",
  fields: [
    { key: "month", label: "Month", kind: "date", sql: "month || '-01'", grain: "month" },
    { ...fiscalYear(2021), sql: "fy" },
    {
      key: "region",
      label: "Where",
      kind: "choice",
      sql: "region",
      choices: { "Southwest Land Border": "Southwest border", "Northern Land Border": "Northern border", Other: "Airports and seaports" },
      pattern: /^[A-Za-z ]{2,40}$/,
    },
    { key: "state", label: "State", kind: "text", sql: "state", group: true },
    { key: "demographic", label: "Group, as CBP names it", kind: "text", sql: "demographic", group: true },
    { key: "citizenship", label: "Citizenship, as CBP names it", kind: "text", sql: "citizenship", words: true, group: true },
    { key: "authority", label: "Law", kind: "text", sql: "authority", group: true },
    count("encounters", "Encounters", { bands: [1, 10, 100, 1000, 10_000] }),
  ],
  title: "citizenship",
  rowLink: { path: "/border-encounters" },
  tie: ["month", "region", "state", "demographic", "citizenship", "authority"],
  sort: { key: "month", dir: "desc" },
  lead: ["month", "region", "state", "demographic", "encounters"],
  time: { dates: [{ field: "month", finest: "month" }], figure: "encounters" },
  source:
    "From US Customs and Border Protection's nationwide encounter files, each covering four fiscal years, read from CBP's Nationwide Encounters page; each year comes from the newest file that covers it, since CBP revises a year until it closes. An encounter is an event, so a person met twice counts twice. CBP groups citizenships it lists few of under OTHER.",
};

// ── What people report ──────────────────────────────────────────────────────

const minutesOf = (sum: string, pax: string) => `ROUND(1.0 * ${sum} / NULLIF(${pax}, 0))`;
const MINUTE_BANDS = [0, 15, 30, 45, 60, 90, 120] as const;

/** CBP's passport-control waits, each airport terminal and day (scripts/ingest_airport_waits.py writes `airport_wait_days`). */
const AIRPORT_WAITS: RecordSet = {
  key: "airport-waits",
  label: "Airport passport control waits",
  one: "terminal day",
  many: "terminal days",
  shelf: TRAVEL,
  table: "airport_wait_days",
  fields: [
    { key: "airport", label: "Airport", kind: "choice", sql: "airport", choices: Object.fromEntries(AIRPORTS.map((a) => [a.code, `${a.code}, ${a.city}`])) },
    { key: "day", label: "Day", kind: "date", sql: "day" },
    { key: "terminal", label: "Terminal", kind: "text", sql: "terminal_name", words: true, group: true },
    { key: "non_wait", label: "Non-US average wait (minutes)", kind: "number", sql: minutesOf("non_sum", "non_pax"), bands: MINUTE_BANDS },
    { key: "us_wait", label: "US citizens' average wait (minutes)", kind: "number", sql: minutesOf("us_sum", "us_pax"), bands: MINUTE_BANDS },
    { key: "non_max", label: "Longest non-US wait (minutes)", kind: "number", sql: "non_max", bands: MINUTE_BANDS },
    count("non_pax", "Non-US passengers"),
    count("us_pax", "US citizen passengers"),
    count("passengers", "Passengers"),
    count("flights", "Flights"),
  ],
  title: "day",
  rowLink: { path: "/airport-wait-times" },
  tie: ["airport", "terminal", "day"],
  sort: { key: "day", dir: "desc" },
  lead: ["airport", "non_wait", "us_wait"],
  time: { dates: [{ field: "day", finest: "day" }], figure: "non_pax" },
  source:
    "From US Customs and Border Protection's Airport Wait Times: how long arriving passengers took to clear passport control, not bags or the rest of the airport. Each day's average is its hours weighted by passengers; averages aren't added up across rows.",
};

const REPORTS = "Cases people report";
/** Why a shared timeline is no row of the reports, and where it is one. */
const SHARED_ELSEWHERE = `A timeline shared on this site isn't a row here, since we never list its exact dates: ${
  LISTED_SEARCH_OPEN ? "one its author listed is a row of its own in Timelines people listed here" : "it counts in the figures on the green card timelines page"
}.`;
const FORM_WORDS: Record<string, string> = {
  "ETA-9141": "Wage request (Form ETA-9141)", "ETA-9089": "PERM (Form ETA-9089)", "I-129": "H-1B or O-1 petition (Form I-129)", "I-140": "Form I-140",
  "I-485": "Form I-485", "I-485J": "Form I-485 Supplement J", "I-765": "Work permit (Form I-765)", "I-131": "Travel document (Form I-131)",
  "I-539": "Form I-539", "I-130": "Form I-130", "I-129F": "Form I-129F", "I-751": "Form I-751", "N-400": "Form N-400", NVC: "National Visa Center", "DS-260": "Consulate (Form DS-260)",
};
const PREMIUM_WORDS = { "with-filing": "Yes, with the filing", "after-filing": "Yes, added later", yes: "Yes, not said when", none: "No" };
const CONSULATE_OUTCOMES = { issued: "Visa issued", refused: "Refused", "221g": "221(g)", pending: "Pending" };
const DECISION_WORDS = { approved: "Approved", denied: "Denied", withdrawn: "Withdrawn", pending: "Pending" };
/** Years a report's step can finish in, newest first. */
const REPORT_YEARS = Object.fromEntries(Array.from({ length: 22 }, (_, i) => [String(2027 - i), String(2027 - i)]));

/** What a reported case is and where it's handled, the same for a case and for each of its steps. */
const REPORTED_WHO: readonly RecordField[] = [
  { key: "category", label: "Category", kind: "choice", sql: "category_code", choices: reported.categories, none: "Category not said" },
  { key: "kind", label: "Kind of case", kind: "choice", sql: "kind", choices: { employment: "Employment-based", family: "Family-based", unclear: "Not clear" } },
  { key: "country", label: "Country of chargeability", kind: "text", sql: "country", words: true, group: true, none: "Country not said" },
  { key: "office", label: "USCIS office", kind: "text", sql: "office_name", words: true, group: true, none: "Office not said" },
  { key: "center", label: "Service center for the I-140", kind: "choice", sql: "center", choices: { NSC: "Nebraska", TSC: "Texas" }, none: "Center not said" },
  { key: "consulate", label: GREEN_CARD_FIELD_LABELS.consularPost, kind: "text", sql: "post_name", words: true, group: true, none: "Post not said" },
];
const FOUND_IN: RecordField = { key: "found", label: "Posted in", kind: "text", sql: "found_in", group: true };
const STATUS_HELD: RecordField = { key: "status_held", label: "Status held while waiting", kind: "text", sql: "status_held", dashless: true, group: true, none: "Status not said" };

/**
 * Every step a reported case finished, a row each (scripts/lib_reported_steps.py writes `reported_steps` each hour):
 * any form, step, place, category, country and time together, with the middle wait of whatever is picked.
 */
const REPORTED_STEPS: RecordSet = {
  key: "reported-steps",
  label: "How long each step took, as people report it",
  one: "finished step",
  many: "finished steps",
  shelf: REPORTS,
  table: "reported_steps",
  fields: [
    { key: "step", label: "Step", kind: "choice", sql: "step", choices: Object.fromEntries(reported.steps.map((s) => [s.id, s.label])) },
    { key: "form", label: "Form", kind: "choice", sql: "form", choices: FORM_WORDS },
    { key: "days", label: "Days", kind: "number", sql: "days", unit: "days", middle: true, within: "step", bands: [0, 15, 30, 60, 90, 180, 365, 730] },
    { key: "started", label: "Started", kind: "date", sql: "started" },
    { key: "finished", label: "Finished", kind: "date", sql: "finished" },
    { key: "premium", label: "Premium processing", kind: "choice", sql: "premium", choices: { premium: "Premium", regular: "Regular" }, none: "Not said" },
    ...REPORTED_WHO,
    STATUS_HELD,
    { key: "year", label: "Year finished", kind: "choice", sql: "substr(finished, 1, 4)", choices: REPORT_YEARS },
    { key: "month", label: "Month finished", kind: "choice", sql: "substr(finished, 1, 7)", pattern: /^\d{4}-\d{2}$/ },
    { key: "started_month", label: "Month started", kind: "choice", sql: "substr(started, 1, 7)", pattern: /^\d{4}-\d{2}$/ },
    FOUND_IN,
  ],
  title: "step",
  rowLink: { to: "reported-place", cols: ["office", "consulate"] },
  tie: ["row_id"],
  sort: { key: "finished", dir: "desc" },
  lead: ["days", "finished", "office", "category"],
  start: { group: ["step"] },
  time: { dates: [{ field: "finished", finest: "day" }, { field: "started", finest: "day" }] },
  source:
    `People's own dates, from what they posted publicly and shared here, each person counted once; nobody checked them. A row is one step one case finished. ` +
    "Premium says so when the report did, and regular also when the step took longer than premium allows. " +
    SHARED_ELSEWHERE,
};

const CODE_WORDS = Object.fromEntries(ACCOUNT_CODE_INFO.map((c) => [c.code, `${c.code}: ${c.short}`]));
const CODE_PATTERN = /^[A-Z][A-Z0-9]{1,5}$/;

/** Every day a reported case moved in its USCIS account, a row each (scripts/lib_reported_updates.py writes `reported_updates`). */
const REPORTED_UPDATES: RecordSet = {
  key: "reported-updates",
  label: "Account updates people report",
  one: "update",
  many: "updates",
  shelf: REPORTS,
  table: "reported_updates",
  fields: [
    { key: "form", label: "Form", kind: "choice", sql: "form", choices: FORM_WORDS },
    { key: "update_kind", label: "Kind of update", kind: "choice", sql: "sort", choices: { silent: "Silent update", code: "With a code" } },
    { key: "code", label: "Code", kind: "choice", sql: "code", choices: CODE_WORDS, pattern: CODE_PATTERN, none: SILENT_ONLY },
    { key: "day", label: "Day of the update", kind: "date", sql: "on_day" },
    ...REPORTED_WHO,
    STATUS_HELD,
    { key: "filed", label: "Form filed", kind: "date", sql: "filed" },
    { key: "days_in", label: "Days from filing", kind: "number", sql: "days_in", unit: "days", middle: true, bands: [0, 15, 30, 60, 90, 180, 365, 730] },
    { key: "stage", label: "Stage it came in", kind: "choice", sql: "stage", choices: reported.updateStages, none: "No step dated yet" },
    { key: "nth", label: "Their count so far", kind: "number", sql: "nth", bands: [1, 2, 3, 5, 10] },
    { key: "gap", label: "Days since the one before", kind: "number", sql: "gap", unit: "days", bands: [0, 8, 15, 30, 60, 90] },
    { key: "next_step", label: "Next step after it", kind: "choice", sql: "next_step", choices: reported.updateStages, none: "No later step yet" },
    { key: "next_days", label: "Days to the next step", kind: "number", sql: "next_days", unit: "days", bands: [0, 8, 15, 30, 60, 90, 180] },
    { key: "next_code", label: "Next code", kind: "choice", sql: "next_code", choices: CODE_WORDS, pattern: CODE_PATTERN, none: "No later code" },
    { key: "next_code_days", label: "Days to the next code", kind: "number", sql: "next_code_days", unit: "days", bands: [0, 8, 15, 30, 60, 90, 180] },
    { key: "to_approval", label: "Days to the approval", kind: "number", sql: "to_approval", unit: "days", bands: [0, 15, 30, 60, 90, 180], none: "No approval after it" },
    { key: "year", label: "Year", kind: "choice", sql: "substr(on_day, 1, 4)", choices: REPORT_YEARS },
    { key: "month", label: "Month", kind: "choice", sql: "substr(on_day, 1, 7)", pattern: /^\d{4}-\d{2}$/ },
    FOUND_IN,
  ],
  title: "form",
  rowLink: { to: "reported-place", cols: ["office", "consulate"] },
  tie: ["row_id"],
  sort: { key: "day", dir: "desc" },
  lead: ["day", "update_kind", "code", "office", "category"],
  start: { group: ["stage"] },
  time: { dates: [{ field: "day", finest: "day" }] },
  source:
    "People's own dates, from what they posted publicly, each person counted once; nobody checked them. A row is one day one person's case moved in their USCIS account. " +
    "The stage and what came next come from the case's own dates. " +
    SHARED_ELSEWHERE,
};

/** The reported cases themselves, a row each with every date it gave (scripts/build_reported_cases.py). */
const REPORTED_CASES: RecordSet = {
  key: "reported-cases",
  label: "Cases people report, date by date",
  one: "case",
  many: "cases",
  shelf: REPORTS,
  table: "reported_cases",
  base: "listed = 1",
  pending: [
    "listed", "kind", "category_code", "country", "office_name", "post_name", "found_in",
    "consular_admin_processing", "consular_documents_sent", "passport_returned", "us_entry",
    "i140_noid_issued", "i485_noid_issued", "card_made", "ead_round", "h4_ead_round", "i765_rfe_issued", "i765_rfe_answered",
    "n400_rfe_issued", "n400_rfe_answered", "i751_rfe_issued", "i129f_rfe_answered", "updates_n", "silent_n", "last_update",
  ],
  fields: [
    ...REPORTED_WHO,
    { key: "status_held", label: "Status held while waiting", kind: "text", sql: "nonimmigrant_status", dashless: true, group: true, none: "Status not said" },
    { key: "premium", label: "Premium on the I-140", kind: "choice", sql: "REPLACE(premium, ' ', '-')", choices: PREMIUM_WORDS },
    { key: "i140_rfe", label: "RFE on the I-140", kind: "choice", sql: "i140_rfe", choices: { rfe: "RFE", noid: "Notice of intent to deny", none: "None came" } },
    { key: "i140", label: "I-140 outcome", kind: "choice", sql: "i140_decision", choices: DECISION_WORDS },
    { key: "i485", label: "I-485 outcome", kind: "choice", sql: "i485_decision", choices: DECISION_WORDS },
    { key: "consular", label: "Consulate outcome", kind: "choice", sql: "consular_outcome", choices: CONSULATE_OUTCOMES },
    ...(
      [["ead_round", "I-485 work permit"], ["h4_ead_round", "H-4 work permit"]] as const
    ).map(([key, label]): RecordField => ({ key, label: `${label}: first or renewal`, kind: "choice", sql: key, choices: { first: "First", renewal: "Renewal" } })),
    { key: "visa_available", label: "Visa available now", kind: "choice", sql: "visa_available", numeric: true, choices: YES_NO },
    ...(
      [
        ["priority_date", "Priority date"],
        ["pwd_filed", "Wage request filed"],
        ["pwd_issued", "Wage issued"],
        ["perm_filed", "PERM filed"],
        ["perm_audit", "PERM audit"],
        ["perm_rfi", "PERM request for information"],
        ["perm_rfi_answered", "PERM request for information answered"],
        ["perm_decided", "PERM decided"],
        ["lca_certified", "LCA certified"],
        ["h1b_filed", "H-1B filed"],
        ["h1b_rfe_issued", "H-1B RFE issued"],
        ["h1b_rfe_answered", "H-1B RFE answered"],
        ["h1b_decided", "H-1B decided"],
        ["i130_receipt", "I-130 filed"],
        ["i130_decided", "I-130 decided"],
        ["i140_receipt", "I-140 filed"],
        ["i140_premium_on", "I-140 premium asked for"],
        ["i140_rfe_issued", "I-140 RFE issued"],
        ["i140_rfe_answered", "I-140 RFE answered"],
        ["i140_noid_issued", "I-140 notice of intent to deny"],
        ["i140_decided", "I-140 decided"],
        ["i485_receipt", "I-485 filed"],
        ["biometrics", "Biometrics"],
        ["ead", "Work permit approved"],
        ["ap", "Travel document approved"],
        ["i485_rfe_issued", "I-485 RFE issued"],
        ["i485_rfe_answered", "I-485 RFE answered"],
        ["i485_noid_issued", "I-485 notice of intent to deny"],
        ["transfer", "Moved to a field office"],
        ["interview_scheduled", "Interview scheduled"],
        ["interview", "Interview"],
        ["i485_decided", "I-485 decided"],
        ["card_made", "Card made"],
        ["card", "Card arrived"],
        ["nvc_case", "NVC case created"],
        ["nvc_complete", "NVC documents accepted"],
        ["consular_scheduled", "Consulate interview scheduled"],
        ["consular_interview", "Consulate interview"],
        ["consular_admin_processing", "Put on hold under 221(g)"],
        ["consular_documents_sent", "Documents sent for the 221(g)"],
        ["visa_issued", "Visa issued"],
        ["passport_returned", "Passport back with the visa"],
        ["us_entry", "Entered the US"],
        ["h4_filed", "H-4 filed"],
        ["h4_approved", "H-4 approved"],
        ["h4_ead_filed", "H-4 work permit filed"],
        ["h4_ead_approved", "H-4 work permit approved"],
        ["i485j_filed", "Supplement J filed"],
        ["i485j_approved", "Supplement J approved"],
        ["opt_filed", "OPT filed"],
        ["opt_approved", "OPT approved"],
        ["opt_card", "OPT card arrived"],
        ["stem_filed", "STEM OPT filed"],
        ["stem_approved", "STEM OPT approved"],
        ["stem_card", "STEM OPT card arrived"],
        ["i539_filed", "I-539 filed"],
        ["i539_approved", "I-539 approved"],
        ["i765_rfe_issued", "Work permit (I-765) RFE issued"],
        ["i765_rfe_answered", "Work permit (I-765) RFE answered"],
        ["n400_rfe_issued", "N-400 RFE issued"],
        ["n400_rfe_answered", "N-400 RFE answered"],
        ["i751_rfe_issued", "I-751 RFE issued"],
        ["i129f_rfe_answered", "I-129F RFE answered"],
      ] as const
    ).map(([key, label]): RecordField => ({ key: `on_${key}`, label, kind: "date", sql: key })),
    { key: "updates", label: "Account updates", kind: "number", sql: "updates_n", bands: [0, 1, 2, 3, 5, 10] },
    { key: "silent", label: "Silent updates", kind: "number", sql: "silent_n", bands: [0, 1, 2, 3, 5, 10] },
    { key: "last_update", label: "Last account update", kind: "date", sql: "last_update" },
    { key: "heard", label: "Last heard from", kind: "date", sql: "as_of" },
    FOUND_IN,
  ],
  title: "category",
  rowLink: { to: "reported-place", cols: ["office", "consulate"] },
  tie: ["case_id"],
  sort: { key: "heard", dir: "desc" },
  sparse: true,
  lead: ["office", "on_i485_receipt", "on_i485_decided", "heard"],
  time: {
    dates: [
      { field: "on_perm_decided", finest: "day" },
      { field: "on_perm_filed", finest: "day" },
      { field: "on_i140_decided", finest: "day" },
      { field: "on_i140_receipt", finest: "day" },
      { field: "on_i485_decided", finest: "day" },
      { field: "on_i485_receipt", finest: "day" },
      { field: "on_interview", finest: "day" },
      { field: "on_card", finest: "day" },
    ],
  },
  source:
    `People's own dates, from what they posted publicly and shared here, each person counted once; nobody checked them. No name, handle or case number is kept. ` +
    SHARED_ELSEWHERE,
};

const choicesOf = (list: readonly { id: string; label: string }[]) => Object.fromEntries(list.map((x) => [x.id, x.label]));
const STOP_WORDS = choicesOf(BOARD_STOPS.map((s) => ({ id: s.id, label: s.short })));
const RFE_FORM_WORDS = { i140: "I-140", i485: "I-485" } as const;

/**
 * The timelines shared here that their authors listed, a row each as the green card timelines page lists them
 * (convex/lib/listedRows.ts, written by scripts/lib_listed_timelines.py): every step as days from the row's first one,
 * one month, never an exact date.
 */
const LISTED_TIMELINES: RecordSet = {
  key: "listed-timelines",
  label: "Timelines people listed here",
  one: "timeline",
  many: "timelines",
  shelf: REPORTS,
  table: "listed_timelines",
  fields: [
    { key: "category", label: "Category", kind: "choice", sql: "category", choices: choicesOf(CATEGORIES), none: "Category not said" },
    { key: "country", label: "Country of chargeability", kind: "choice", sql: "country", choices: choicesOf(COUNTRIES), none: "Country not said" },
    { key: "route", label: "Route", kind: "choice", sql: "route", choices: choicesOf(ROUTES), none: "Not said" },
    { key: "start_step", label: "Days count from", kind: "choice", sql: "start_step", choices: STOP_WORDS },
    { key: "month", label: "Month", kind: "date", sql: "month", grain: "month", stored: "month", note: "The one month the row gives." },
    { key: "month_step", label: "The month is of", kind: "choice", sql: "month_step", choices: STOP_WORDS },
    { key: "premium", label: "Premium I-140", kind: "choice", sql: "premium", numeric: true, choices: { "1": "Yes" }, none: "Not said" },
    { key: "applicant", label: "A dependent's case", kind: "choice", sql: "applicant", choices: { dependent: "Yes" }, none: "Not said" },
    { key: "interview", label: "Interview waived", kind: "choice", sql: "interview", choices: { waived: "Yes" }, none: "Not said" },
    { key: "covered", label: "One interview for the I-130 and the I-485", kind: "choice", sql: "covered", choices: { both: "Yes" }, none: "Not said" },
    { key: "office", label: "USCIS office", kind: "text", sql: "office", words: true, group: true, none: "Office not named" },
    { key: "center", label: "Service center for the I-140", kind: "text", sql: "center", group: true, none: "Center not named" },
    { key: "consulate", label: "Consulate", kind: "text", sql: "consulate", words: true, group: true, none: "Consulate not named" },
    ...BOARD_STOPS.filter((s) => s.id !== "permFiledOn").map(
      (s): RecordField => ({
        key: dayColumn(s.id).toLowerCase(),
        label: `Days to ${s.short}`,
        kind: "number",
        sql: dayColumn(s.id),
        unit: "days",
        ...(s.id === "greenCardOn" ? { middle: true, within: "start_step", label: "Days to green card or visa" } : {}),
      }),
    ),
    ...RFE_COLUMN_FORMS.flatMap((form): RecordField[] => [
      { key: `${form}_rfe`, label: `${RFE_FORM_WORDS[form]} notice`, kind: "choice", sql: `${form}_rfe_notice`, choices: choicesOf(RFE_NOTICES), none: "None said" },
      { key: `${form}_rfe_day`, label: `Days to the ${RFE_FORM_WORDS[form]} notice`, kind: "number", sql: `${form}_rfe_day`, unit: "days" },
      { key: `${form}_rfe_answered`, label: `Days to the ${RFE_FORM_WORDS[form]} response`, kind: "number", sql: `${form}_rfe_answered_day`, unit: "days" },
      { key: `${form}_rfe_outcome`, label: `How the ${RFE_FORM_WORDS[form]} notice ended`, kind: "choice", sql: `${form}_rfe_outcome`, choices: choicesOf(RFE_OUTCOMES), none: "Not said" },
    ]),
    count("rfes", "RFEs and notices"),
    count("contacts", "Contacts with USCIS"),
    { key: "contact_kinds", label: "Kinds of contact", kind: "text", sql: "contact_kinds" },
    count("updates", "Account updates"),
    { key: "update_codes", label: "Account codes", kind: "text", sql: "update_codes", words: true },
    { key: "update_last_day", label: "Days to the newest update", kind: "number", sql: "update_last_day", unit: "days" },
    { key: "h4_extension_days", label: "H-4 extension, days", kind: "number", sql: "h4_extension_days", unit: "days" },
    { key: "h4_work_permit_days", label: "H-4 work permit, days", kind: "number", sql: "h4_work_permit_days", unit: "days" },
  ],
  title: "category",
  tie: ["row_no"],
  sort: { key: "month", dir: "desc" },
  sparse: true,
  lead: ["category", "country", "start_step", "month"],
  time: { dates: [{ field: "month", finest: "month" }] },
  source:
    "Timelines people shared on this site and chose to show in the public lists, row for row as the green card timelines page lists them: each step as days from the row's first one, with one month and never an exact date. Nobody checked them.",
};

/** A date's month and year, as choices a counts view groups by. */
const monthAndYear = (key: string, label: string, sql: string): RecordField[] => [
  { key: `${key}_month`, label: `${label}, by month`, kind: "choice", sql: `substr(${sql}, 1, 7)`, pattern: MONTH, none: "Month not said" },
  { key: `${key}_year`, label: `${label}, by year`, kind: "choice", sql: `substr(${sql}, 1, 4)`, choices: REPORT_YEARS, none: "Year not said" },
];
/** Whole days between two of a report's dates: empty where one is missing, is a month alone, or comes first out of turn. */
const waitSql = (from: string, to: string) =>
  `(CASE WHEN julianday(${to}) >= julianday(${from}) THEN CAST(julianday(${to}) - julianday(${from}) AS INTEGER) END)`;

/**
 * The reported cases that reached a consulate, a row each, by the consulate's own steps. The same rows as
 * REPORTED_CASES, so the same rule holds: a report made on a consulate's page here is never one of them, because the
 * Privacy Policy says those never show singly (convex/consularReports.ts).
 */
const CONSULATE_REPORTS: RecordSet = {
  key: "consulate-reports",
  label: "Consulate interviews people report",
  one: "consulate case",
  many: "consulate cases",
  shelf: REPORTS,
  table: "reported_cases",
  base:
    "listed = 1 AND (post_name IS NOT NULL OR consular_scheduled IS NOT NULL OR consular_interview IS NOT NULL " +
    "OR consular_admin_processing IS NOT NULL OR visa_issued IS NOT NULL OR consular_outcome IS NOT NULL)",
  pending: REPORTED_CASES.pending,
  fields: [
    ...REPORTED_WHO.filter((f) => f.key !== "office" && f.key !== "center"),
    { key: "outcome", label: "Outcome", kind: "choice", sql: "consular_outcome", choices: CONSULATE_OUTCOMES, none: "Outcome not said" },
    { key: "priority_date", label: "Priority date", kind: "date", sql: "priority_date" },
    { key: "nvc_case", label: "NVC case created", kind: "date", sql: "nvc_case" },
    { key: "nvc_complete", label: "NVC documents accepted", kind: "date", sql: "nvc_complete" },
    { key: "scheduled", label: "Interview scheduled", kind: "date", sql: "consular_scheduled" },
    { key: "interview", label: "Interview", kind: "date", sql: "consular_interview" },
    { key: "held", label: "Put on hold under 221(g)", kind: "date", sql: "consular_admin_processing" },
    { key: "documents_sent", label: "Documents sent for the 221(g)", kind: "date", sql: "consular_documents_sent" },
    { key: "issued", label: "Visa issued", kind: "date", sql: "visa_issued" },
    { key: "passport_back", label: "Passport back with the visa", kind: "date", sql: "passport_returned" },
    { key: "entered", label: "Entered the US", kind: "date", sql: "us_entry" },
    {
      key: "wait",
      label: "Days from NVC accepting the documents to the interview",
      kind: "number",
      sql: waitSql("nvc_complete", "consular_interview"),
      unit: "days",
      middle: true,
      bands: [0, 30, 60, 90, 180, 365, 730],
    },
    { key: "visa_days", label: "Days from the interview to the visa", kind: "number", sql: waitSql("consular_interview", "visa_issued"), unit: "days", bands: [0, 8, 15, 30, 60, 90, 180] },
    { key: "hold_days", label: "Days from the 221(g) to the visa", kind: "number", sql: waitSql("consular_admin_processing", "visa_issued"), unit: "days", bands: [0, 8, 15, 30, 60, 90, 180] },
    ...monthAndYear("nvc", "NVC documents accepted", "nvc_complete"),
    ...monthAndYear("interview", "Interview", "consular_interview"),
    ...monthAndYear("issued", "Visa issued", "visa_issued"),
    { key: "updates", label: "Account updates", kind: "number", sql: "updates_n", bands: [0, 1, 2, 3, 5, 10] },
    { key: "silent", label: "Silent updates", kind: "number", sql: "silent_n", bands: [0, 1, 2, 3, 5, 10] },
    { key: "last_update", label: "Last account update", kind: "date", sql: "last_update" },
    { key: "heard", label: "Last heard from", kind: "date", sql: "as_of" },
    FOUND_IN,
  ],
  title: "consulate",
  rowLink: { to: "reported-place", cols: ["consulate"] },
  tie: ["case_id"],
  sort: { key: "interview", dir: "desc" },
  sparse: true,
  lead: ["category", "nvc_complete", "interview", "outcome"],
  time: {
    dates: [
      { field: "interview", finest: "day" },
      { field: "nvc_complete", finest: "day" },
      { field: "issued", finest: "day" },
    ],
  },
  source:
    `People's own dates, from what they posted publicly and shared here, each person counted once; nobody checked them, and State publishes none of them. ` +
    "No name, handle or case number is kept. A report made on one of our consulate pages isn't a row here, since we never show one alone: it counts in the figures on that consulate's page.",
};

export const RECORD_SETS: readonly RecordSet[] = [
  REPORTED_STEPS,
  REPORTED_UPDATES,
  REPORTED_CASES,
  ...(LISTED_SEARCH_OPEN ? [LISTED_TIMELINES] : []),
  CONSULATE_REPORTS,
  PERM_EMPLOYERS,
  OTHER_EMPLOYERS,
  H1B_RANKS,
  H1B_APPROVALS,
  H2A_APPROVALS,
  H1B_LOTTERY,
  CAP_EXEMPT,
  OPT_EMPLOYERS,
  SEVP_SCHOOLS,
  PERM_FIRMS,
  FIRM_RANKS,
  FIRM_PROGRAMS,
  BULLETIN_CUTOFFS,
  CHART_MONTHS,
  POSTED_TIMES,
  FORM_QUARTERS,
  NET_BACKLOG,
  PREMIUM_REQUESTS,
  PENDING_DAYS,
  MONTHLY_FORMS,
  I485_OFFICES,
  N400_OFFICES,
  I130_OFFICES,
  ASYLUM_OFFICES_SET,
  ASYLUM_OFFICE_MONTHS,
  FEAR_OFFICE_MONTHS,
  I407_OFFICES,
  I140_PLACES,
  I140_CLASS_COUNTRY,
  I485_INVENTORY,
  EB_AWAITING,
  FAMILY_AWAITING,
  I129_RFE,
  PREMIUM,
  RECEIPT_MONTHS,
  I765_CATEGORIES,
  TPS_APPLICATIONS,
  HUMANITARIAN_PETITIONS,
  SIJ_TIMING,
  DACA_ACTIVE,
  DACA_REQUESTS,
  WAIVERS,
  EB5_RECEIPTS,
  IMMIGRATION_APPEALS,
  IV_ISSUED,
  NIV_ISSUED,
  VISA_REFUSALS,
  IV_SCHEDULING,
  NVC_TIMEFRAMES,
  VISA_WAITS,
  BORDER_WAITS_NOW,
  BORDER_WAIT_HOURS,
  WARN_NOTICES,
  DEBARMENTS,
  WHD_CASES,
  OSHA_INSPECTIONS,
  PPP_LOANS,
  TAA_PETITIONS,
  SAM_EXCLUSIONS,
  WILLFUL_LCAS,
  WAGE_LEVELS,
  OEWS,
  PERM_WAGE_STATS,
  SPONSOR_JOBS,
  JOB_ORDERS,
  POLICY_NOTICES,
  SUPREME_COURT,
  RULE_PIPELINE,
  DAILY_DECISIONS,
  RECRUITMENT_MONTHS,
  DOL_TIMES,
  DOL_YEARLY,
  LAYOFF_YEARS,
  LAYOFF_EMPLOYERS,
  LAYOFF_TWO_YEARS,
  H1B_WHO,
  H1B_YEARS,
  AEWR,
  SIV,
  FEAR_YEARS,
  ONLINE_FILINGS,
  GREEN_CARD_COUNTRIES,
  GREEN_CARD_MIX,
  CITIZEN_COUNTRIES,
  STATE_IMMIGRATION,
  IMMIGRATION_HISTORY,
  SOC_TITLES,
  ONET,
  ICE_MONTHS,
  ICE_FACILITIES,
  CBP_ENCOUNTERS,
  AIRPORT_WAITS,
];
