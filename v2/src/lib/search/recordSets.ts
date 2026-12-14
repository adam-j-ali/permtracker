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
import { LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT } from "@convex/lib/bulletinLineNames";
import { KIND_WORDS } from "@/lib/capExempt";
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

/** The panel's headings for the lists, in the order it shows them. */
const ENTITIES = "Employers and law firms, as rows";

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
  shelf: ENTITIES,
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
  publishedOnly: true,
  source:
    "From DOL's H-1B LCA, prevailing wage request and H-2A, H-2B and CW-1 disclosure files, worked out each night: one row for each law firm page and program, the filings that name the firm under any of its spellings. Certified is blank for wage requests, whose outcome is a wage.",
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
 * rows). Read one letter at a time through the slug's own index, unless a page narrows it (Dec 14 2026 on the live
 * database: a word looked for across every row took 6.6 s; one letter's figures 0.15 to 0.35 s, its rows sorted by
 * filings 1.1 s for A, the biggest letters, until the index named in the notes exists).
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
    { key: "name", label: "Employer", kind: "text", sql: "name", words: true },
    count("cases", "Filings, every program", { bands: [1, 10, 100, 1000, 10_000] }),
    count("lca", "H-1B LCAs", { bands: [0, 1, 10, 100, 1000] }),
    count("pwd", "Wage requests", { bands: [0, 1, 10, 100] }),
    count("h2a", "H-2A filings"),
    count("h2b", "H-2B filings"),
    count("cw1", "CW-1 filings"),
    count("perm", "PERM cases in older files"),
    { key: "first_filed", label: "First filed", kind: "date", sql: "first_filed" },
    employerPage("slug = ?"),
  ],
  title: "name",
  link: { kind: "employer", slug: "slug", mapped: true },
  tie: ["slug"],
  sort: { key: "cases", dir: "desc" },
  lead: ["cases", "lca", "pwd"],
  bound: { field: "letter", max: 1, unless: ["page"], open: "a", words: { one: "letter", many: "letters" } },
  unpublishedOnly: true,
  source:
    "From DOL's H-1B LCA, prevailing wage request and H-2A, H-2B and CW-1 files, worked out each night: one row for each employer page with no PERM case in DOL's current files or its live record, counting every spelling DOL printed for it. PERM cases in older files are those in DOL's FY2008 to FY2023 files under a spelling no PERM page answers to.",
};

/**
 * H-1B lottery registrations per employer name and lottery year, FY2021 to FY2024, from USCIS's records released
 * under FOIA (scripts/ingest_h1b_lottery_foia.py writes `h1b_lottery_employers`, about 200,000 rows). The whole table
 * read with a word in 0.16 s on the live database (Dec 14 2026), so it has no bound.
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
  pageView: { group: ["fy"], sort: { key: "fy", dir: "desc" } },
  source:
    "From USCIS's H-1B cap registrations for lottery years FY2021 to FY2024, released under the Freedom of Information Act (sourced from USCIS and obtained by Bloomberg): each employer name's registrations, how many were selected, the petitions filed and USCIS's first decision on them. A frozen snapshot USCIS queried in May 2024. Registrations USCIS withheld carry no employer and aren't in it.",
};

/** A cap-exempt employer's name, from its page: the table keys each row by the page alone. */
const CAP_EXEMPT_NAME =
  "COALESCE((SELECT name FROM perm_entities WHERE kind = 'employer' AND slug = cap_exempt_employers.slug), " +
  "(SELECT name FROM perm_live_only_index WHERE slug = cap_exempt_employers.slug), " +
  "(SELECT name FROM employer_other_index WHERE slug = cap_exempt_employers.slug), cap_exempt_employers.slug)";

/**
 * Employers likely exempt from the H-1B cap: each employer page whose wage requests mostly say the American
 * Competitiveness and Workforce Improvement Act covers it (scripts/build_cap_exempt.py writes `cap_exempt_employers`).
 */
const CAP_EXEMPT: RecordSet = {
  key: "cap-exempt",
  label: "Employers likely exempt from the H-1B cap",
  one: "employer",
  many: "employers",
  shelf: ENTITIES,
  family: "employer",
  table: "cap_exempt_employers",
  fields: [
    { key: "name", label: "Employer", kind: "text", sql: CAP_EXEMPT_NAME, words: true },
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
  lead: ["kind", "requests", "answered"],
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
      choices: { ...LINE_CATEGORY_SHORT, F1: "F1", F2A: "F2A", F2B: "F2B", F3: "F3", F4: "F4" },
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

export const RECORD_SETS: readonly RecordSet[] = [
  PERM_EMPLOYERS,
  OTHER_EMPLOYERS,
  H1B_RANKS,
  H1B_APPROVALS,
  H1B_LOTTERY,
  CAP_EXEMPT,
  OPT_EMPLOYERS,
  PERM_FIRMS,
  FIRM_RANKS,
  FIRM_PROGRAMS,
  BULLETIN_CUTOFFS,
];
