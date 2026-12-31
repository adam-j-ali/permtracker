/**
 * The record lists' test tables, in the shape their scripts write them (perm_entities: scripts/db_migrate_public.py;
 * h1b_employer_ranks: scripts/build_h1b_ranks.py; uscis_h1b_employers: scripts/ingest_uscis_h1b_hub.py;
 * uscis_h2a_employers: scripts/ingest_uscis_h2a_hub.py;
 * employer_page_map and employer_other_index: scripts/build_employer_map.py; h1b_lottery_employers:
 * scripts/ingest_h1b_lottery_foia.py; cap_exempt_employers: scripts/build_cap_exempt.py; sevp_top_employers:
 * scripts/ingest_sevp_top_employers.py; sevp_schools: scripts/ingest_sevp_schools.py; visa_bulletins: scripts/ingest_visa_bulletin.py; uscis_chart_months: scripts/ingest_uscis_charts.py; ice_detention_months and
 * ice_facilities: scripts/ingest_ice_detention.py; cbp_encounters: scripts/ingest_cbp_encounters.py; reported_cases and
 * reported_steps: scripts/build_reported_cases.py; airport_wait_days: scripts/ingest_airport_waits.py), from a few rows
 * worked out by hand below.
 */

import type { DatabaseSync } from "node:sqlite";

import type { BoardRow } from "@convex/lib/communityTimeline";
import { LISTED_COLUMNS, listedSearchRows } from "@convex/lib/listedRows";

/** Two listed timelines as the public list's own query returns them: an adjustment case and one finishing abroad. */
export const LISTED_ROWS: readonly BoardRow[] = [
  {
    filedMonth: null, category: "eb2", country: "india", route: "adjustment", applicant: null, interview: "waived", covered: null,
    contacts: { count: 2, kinds: ["emma", "congressional"] }, h4: null, premium: true,
    start: { id: "i485FiledOn", month: "2026-01" },
    stops: [{ id: "i485FiledOn", day: null, fromStart: 0, month: null }, { id: "greenCardOn", day: null, fromStart: 200, month: null }],
    permVerified: false, rfe: null,
    rfes: [{ form: "i485", outcome: "approved", issuedDay: 40, answeredDay: 60 }],
    office: null, center: null, updates: { count: 1, silent: 0, codes: ["FTA0"], lastDay: 120 },
  },
  {
    filedMonth: "2025-03", category: "eb3", country: "row", route: "consular", applicant: "dependent", interview: "held", covered: null,
    contacts: null, h4: null, premium: null, start: { id: "permFiledOn", month: "2025-03" },
    stops: [{ id: "greenCardOn", day: 400, fromStart: 400, month: null }, { id: "i140DeniedOn", day: null, fromStart: 90, month: null }],
    permVerified: true, rfe: null, rfes: [], office: null, center: null, updates: null,
  },
];

export function makeRecords(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE perm_entities (kind TEXT NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL, merge_key TEXT, rank INTEGER NOT NULL,
      total INTEGER NOT NULL, certified INTEGER, denied INTEGER, median_days REAL, median_annual_wage REAL, state TEXT,
      code TEXT, recent_12m INTEGER, perm_12m_n INTEGER, perm_12m_p25 INTEGER, perm_12m_p50 INTEGER, perm_12m_p75 INTEGER,
      pwd_12m_n INTEGER, pwd_12m_p25 INTEGER, pwd_12m_p50 INTEGER, pwd_12m_p75 INTEGER, PRIMARY KEY (kind, slug));
    INSERT INTO perm_entities VALUES
      ('employer', 'acme-corp', 'Acme Corp', NULL, 1, 1200, 1100, 20, 400, 150000, NULL, NULL, 300, 280, 300, 360, 420, 150, 85, 92, 101),
      ('employer', 'acme-labs-inc', 'Acme Labs, Inc.', NULL, 2, 40, 30, 5, 250, 98000, NULL, NULL, 12, 11, 330, 350, 400, 9, NULL, NULL, NULL),
      ('employer', 'zenith-health', 'Zenith Health', NULL, 3, 9, 8, 1, NULL, 61000, NULL, NULL, 0, 0, NULL, NULL, NULL, 0, NULL, NULL, NULL),
      ('employer', 'solo-cafe', 'Solo Cafe', NULL, 4, 1, 1, 0, 200, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
      ('attorney', 'acme-law', 'Acme Law LLP', NULL, 1, 500, 450, 10, 300, 120000, 'CA', NULL, 50, 120, 340, 400, 450, 60, 80, 90, 98);

    CREATE TABLE h1b_employer_ranks (fy INTEGER NOT NULL, state TEXT NOT NULL, slug TEXT NOT NULL, linked INTEGER NOT NULL,
      name TEXT NOT NULL, rank_lca INTEGER, rank_uscis INTEGER, lcas INTEGER NOT NULL, positions INTEGER NOT NULL,
      transfers INTEGER NOT NULL, senior INTEGER NOT NULL, leveled INTEGER NOT NULL, wage_median REAL, uscis_new INTEGER NOT NULL,
      uscis_appr INTEGER NOT NULL, uscis_den INTEGER NOT NULL, dependent INTEGER, willful INTEGER NOT NULL, on_hold INTEGER NOT NULL,
      warn_2y INTEGER NOT NULL, debarred INTEGER NOT NULL, PRIMARY KEY (fy, state, slug));
    INSERT INTO h1b_employer_ranks VALUES
      (2026, 'US', 'acme-corp', 1, 'Acme Corp', 1, 1, 5000, 6000, 900, 2000, 4800, 140000, 800, 3000, 40, 0, 0, 2, 0, 0),
      (2026, 'US', 'acme-labs-inc', 1, 'Acme Labs, Inc.', 2, NULL, 300, 310, 20, 100, 290, 99000, 0, 0, 0, 1, 0, 0, 0, 1),
      (2026, 'CA', 'acme-corp', 1, 'Acme Corp', 1, 1, 2000, 2100, 300, 900, 1900, 150000, 300, 1200, 10, 0, 0, 2, 0, 0),
      (2025, 'US', 'acme-corp', 1, 'Acme Corp', 1, 1, 4000, 4500, 700, 1500, 3800, 135000, 600, 2500, 30, 0, 0, 2, 0, 0),
      (2025, 'US', 'stray-co', 0, 'Stray Co', 3, NULL, 100, 100, 0, 10, 90, NULL, 0, 0, 0, NULL, 0, 0, 0, 0);

    CREATE TABLE uscis_h1b_employers (fy INTEGER NOT NULL, employer TEXT NOT NULL, employer_slug TEXT,
      naics_sector TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, zip TEXT NOT NULL, tax_id4 TEXT NOT NULL,
      new_appr INTEGER NOT NULL, new_den INTEGER NOT NULL, cont_appr INTEGER NOT NULL, cont_den INTEGER NOT NULL,
      same_appr INTEGER NOT NULL, same_den INTEGER NOT NULL, conc_appr INTEGER NOT NULL, conc_den INTEGER NOT NULL,
      chg_appr INTEGER NOT NULL, chg_den INTEGER NOT NULL, amend_appr INTEGER NOT NULL, amend_den INTEGER NOT NULL,
      PRIMARY KEY (fy, employer, naics_sector, city, state, zip, tax_id4));
    CREATE INDEX uscis_h1b_employers_emp ON uscis_h1b_employers (employer_slug, fy);
    INSERT INTO uscis_h1b_employers VALUES
      (2026, 'ACME CORP', 'acme-corp', '54', 'SEATTLE', 'WA', '98109', '1234', 10, 1, 20, 0, 0, 0, 0, 0, 5, 1, 0, 0),
      (2026, 'ACME CORP', 'acme-corp', '54', 'AUSTIN', 'TX', '73301', '1234', 4, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      (2026, 'ACME CORPORATION', 'acme-corporation', '54', 'SEATTLE', 'WA', '98109', '1234', 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      (2026, 'ZENITH HEALTH', 'zenith-health', '62', 'BOSTON', 'MA', '02110', '9999', 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      (2025, 'ACME CORP', 'acme-corp', '54', 'SEATTLE', 'WA', '98109', '1234', 8, 0, 15, 1, 0, 0, 0, 0, 4, 0, 0, 0),
      (2024, 'ACME CORP', 'acme-corp', '54', 'SEATTLE', 'WA', '98109', '1234', 6, 0, 10, 0, 0, 0, 0, 0, 2, 0, 0, 0),
      (2022, 'ZENITH HEALTH', 'zenith-health', '62', 'BOSTON', 'MA', '02110', '9999', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);

    CREATE TABLE uscis_h2a_employers (fy INTEGER NOT NULL, employer TEXT NOT NULL, employer_slug TEXT,
      naics_sector TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL,
      new_appr INTEGER NOT NULL, new_den INTEGER NOT NULL, cont_appr INTEGER NOT NULL, cont_den INTEGER NOT NULL,
      same_appr INTEGER NOT NULL, same_den INTEGER NOT NULL, conc_appr INTEGER NOT NULL, conc_den INTEGER NOT NULL,
      chg_appr INTEGER NOT NULL, chg_den INTEGER NOT NULL, amend_appr INTEGER NOT NULL, amend_den INTEGER NOT NULL,
      PRIMARY KEY (fy, employer, naics_sector, city, state));
    CREATE INDEX uscis_h2a_employers_emp ON uscis_h2a_employers (employer_slug, fy);
    INSERT INTO uscis_h2a_employers VALUES
      (2026, 'ACME CORP', 'acme-corp', '11', 'YAKIMA', 'WA', 40, 2, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0);

    CREATE TABLE firm_ranks (program TEXT NOT NULL, fy INTEGER NOT NULL, state TEXT NOT NULL, slug TEXT NOT NULL,
      linked INTEGER NOT NULL, name TEXT NOT NULL, rank INTEGER NOT NULL, prev_rank INTEGER, filings INTEGER NOT NULL,
      certified INTEGER NOT NULL, denied INTEGER NOT NULL, withdrawn INTEGER NOT NULL, positions INTEGER NOT NULL,
      employers INTEGER NOT NULL, median_days REAL, PRIMARY KEY (program, fy, state, slug));
    INSERT INTO firm_ranks VALUES
      ('perm', 2026, 'US', 'acme-law', 1, 'Acme Law LLP', 1, 2, 900, 850, 10, 40, 900, 120, 380),
      ('lca', 2026, 'US', 'acme-law', 1, 'Acme Law LLP', 3, NULL, 5000, 4900, 0, 100, 7000, 300, NULL),
      ('perm', 2025, 'US', 'acme-law', 1, 'Acme Law LLP', 2, NULL, 800, 760, 9, 31, 800, 110, 400),
      ('perm', 2026, 'CA', 'acme-law', 1, 'Acme Law LLP', 1, 1, 300, 290, 2, 8, 300, 40, 370);

    CREATE TABLE firm_programs (page_slug TEXT NOT NULL, program TEXT NOT NULL, filings INTEGER NOT NULL, certified INTEGER,
      first_decided TEXT, last_decided TEXT, employers TEXT NOT NULL, PRIMARY KEY (page_slug, program));
    INSERT INTO firm_programs VALUES
      ('acme-law', 'lca', 5000, 4900, '2020-10-02', '2026-11-30', '[{"slug":"acme-corp","name":"Acme Corp","n":4000}]'),
      ('acme-law', 'pwd', 700, NULL, '2021-01-15', '2026-12-01', '[{"slug":"zenith-health","name":"Zenith Health","n":50}]'),
      ('acme-law', 'seasonal', 12, 10, '2023-03-01', '2024-06-30', '[{"slug":"solo-cafe","name":"Solo Cafe","n":12}]');

    CREATE TABLE employer_page_map (source_slug TEXT PRIMARY KEY, page_slug TEXT NOT NULL, page_kind TEXT NOT NULL, key TEXT NOT NULL);
    INSERT INTO employer_page_map VALUES
      ('acme-corp', 'acme-corp', 'perm', 'acme'),
      ('acme-corporation', 'acme-corp', 'perm', 'acme'),
      ('zenith-health', 'zenith-health', 'perm', 'zenith');

    CREATE TABLE employer_other_index (slug TEXT PRIMARY KEY, name TEXT NOT NULL, cases INTEGER NOT NULL, perm INTEGER NOT NULL,
      lca INTEGER NOT NULL, pwd INTEGER NOT NULL, h2a INTEGER NOT NULL, h2b INTEGER NOT NULL, cw1 INTEGER NOT NULL,
      first_filed TEXT, rank INTEGER NOT NULL, last_changed TEXT);
    INSERT INTO employer_other_index VALUES
      ('alpine-farms', 'Alpine Farms', 40, 0, 0, 0, 40, 0, 0, '2019-02-01', 1, '2026-03-01'),
      ('apex-data-inc', 'Apex Data Inc', 300, 2, 280, 18, 0, 0, 0, '2012-05-05', 2, '2026-11-01'),
      ('azure-ski-resort', 'Azure Ski Resort', 12, 0, 0, 4, 0, 8, 0, '2021-10-10', 3, '2025-12-01'),
      ('beacon-labs', 'Beacon Labs', 25, 0, 25, 0, 0, 0, 0, '2016-01-15', 4, '2024-01-15'),
      ('zephyr-co', 'Zephyr Co', 3, 0, 0, 0, 0, 0, 3, '2023-07-01', 5, '2024-07-01'),
      ('7-seas-shipping', '7 Seas Shipping', 9, 0, 9, 0, 0, 0, 0, '2018-03-03', 6, '2020-01-01');
    -- The covering index the list waits for (recordSets.ts OTHER_EMPLOYERS), made by hand on the server.
    CREATE INDEX employer_other_index_by_slug ON employer_other_index (slug, name, cases, lca, pwd, h2a, h2b, cw1, perm, first_filed);

    CREATE TABLE h1b_lottery_employers (fy INTEGER NOT NULL, employer TEXT NOT NULL, employer_slug TEXT,
      registrations INTEGER NOT NULL, selected INTEGER NOT NULL, petitioned INTEGER NOT NULL, approved INTEGER NOT NULL,
      denied INTEGER NOT NULL, PRIMARY KEY (fy, employer));
    CREATE INDEX h1b_lottery_employers_emp ON h1b_lottery_employers (employer_slug, fy);
    INSERT INTO h1b_lottery_employers VALUES
      (2024, 'ACME CORP', 'acme-corp', 1000, 250, 240, 230, 5),
      (2024, 'ACME CORPORATION', 'acme-corporation', 40, 10, 10, 9, 1),
      (2024, 'ZENITH HEALTH', 'zenith-health', 8, 4, 4, 4, 0),
      (2023, 'ACME CORP', 'acme-corp', 900, 300, 290, 280, 4),
      (2021, 'APEX DATA INC', 'apex-data-inc', 20, 10, 9, 9, 0);

    CREATE TABLE cap_exempt_employers (slug TEXT PRIMARY KEY, kind TEXT, requests INTEGER NOT NULL, answered INTEGER NOT NULL,
      name TEXT, state TEXT);
    INSERT INTO cap_exempt_employers VALUES
      ('zenith-health', 'affiliated', 9, 10, 'Zenith Health', 'MA'),
      ('apex-data-inc', 'research', 18, 20, 'Apex Data Inc', 'CA'),
      ('new-lab-llc', 'research', 2, 2, 'New Lab LLC', 'NY'),
      ('state-university', 'higher-ed', 1200, 1210, 'State University', 'MI');

    CREATE TABLE sevp_top_employers (year INTEGER NOT NULL, list TEXT NOT NULL, rank INTEGER NOT NULL, employer TEXT NOT NULL,
      total INTEGER NOT NULL, opt INTEGER, stem_opt INTEGER, cpt INTEGER, source_file TEXT NOT NULL, PRIMARY KEY (year, list, rank));
    INSERT INTO sevp_top_employers VALUES
      (2024, 'opt', 1, 'Amazon', 10000, 5000, 6000, NULL, 'a.pdf'),
      (2024, 'opt', 2, 'Acme', 900, 600, 400, NULL, 'a.pdf'),
      (2024, 'cpt', 1, 'Amazon', 3000, NULL, NULL, 3000, 'b.pdf'),
      (2019, 'opt', 1, 'Amazon', 7000, 4000, 3500, NULL, 'c.pdf');

    CREATE TABLE sevp_schools (campus_code TEXT PRIMARY KEY, school TEXT NOT NULL, campus TEXT NOT NULL, f1 INTEGER NOT NULL,
      m1 INTEGER NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, listed_on TEXT NOT NULL, first_seen TEXT NOT NULL,
      dropped INTEGER NOT NULL DEFAULT 0);
    INSERT INTO sevp_schools VALUES
      ('DAL214F00000001', 'Acme College', 'Main', 1, 0, 'Allen', 'TX', '2026-12-16', '2026-12-16', 0),
      ('DAL214F00000002', 'Acme College', 'Annex', 1, 1, 'Allen', 'TX', '2026-12-16', '2026-12-16', 0),
      ('NYC214F00000003', 'Zenith School', 'Zenith School', 1, 0, 'Albany', 'NY', '2026-09-01', '2026-09-01', 1);

    CREATE TABLE visa_bulletins (bulletin_month TEXT PRIMARY KEY, source_url TEXT, archived_at TEXT, final_action TEXT,
      dates_for_filing TEXT, computed_at INTEGER NOT NULL, family_final_action TEXT, family_dates_for_filing TEXT);
    INSERT INTO visa_bulletins VALUES
      ('2026-11', NULL, NULL, '{"EB2": {"india": "01OCT13", "worldwide": "C"}, "EB3": {"india": "U"}}',
        '{"EB2": {"india": "15JAN15"}}', 0, '{"F1": {"mexico": "22SEP08"}}', NULL),
      ('2026-12', NULL, NULL, '{"EB2": {"india": "01NOV13", "worldwide": "C"}, "EB3": {"india": "01JAN14"}}',
        '{"EB2": {"india": "15JAN15"}}', 0, '{"F1": {"mexico": "2OCT91"}}', '{}');
  `);
  makeUscisFigures(db);
  makeConsular(db);
  makeCompliance(db);
  makeWages(db);
  makeJobs(db);
  makePolicy(db);
  makeDolFigures(db);
  makeOccupations(db);
}

/** The job code finder's titles and O*NET's occupations (scripts/build_soc_titles.py, ingest_onet.py). */
function makeOccupations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE soc_titles (title_key TEXT NOT NULL, soc7 TEXT NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL, filings INTEGER NOT NULL,
      perm INTEGER NOT NULL, pwd INTEGER NOT NULL, lca INTEGER NOT NULL, spellings TEXT, key_filings INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (title_key, soc7));
    CREATE INDEX idx_soc_titles_soc ON soc_titles (soc7, filings DESC);
    INSERT INTO soc_titles VALUES
      ('software engineer', '15-1252', 'Software Engineer', 'both', 202378, 27268, 42157, 132953, NULL, 0),
      ('systems analyst', '15-1211', 'Systems Analyst', 'dol', 5000, 800, 1200, 3000, NULL, 0),
      ('architect', '15-1299', 'Architect', 'dol', 9129, 0, 1, 9128, NULL, 0),
      ('architect', '17-1011', 'Architect', 'both', 4000, 900, 1100, 2000, NULL, 0),
      ('application developer', '15-1252', 'Application Developer', 'dol', 3000, 500, 500, 2000, NULL, 0);

    CREATE TABLE onet_occupations (onet_code TEXT PRIMARY KEY, soc7 TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
      job_zone INTEGER, bright TEXT, detail TEXT NOT NULL);
    INSERT INTO onet_occupations VALUES
      ('15-1252.00', '15-1252', 'Software Developers', 'Research, design, and develop computer and network software.', 4, 'Rapid Growth', '{}'),
      ('11-1011.00', '11-1011', 'Chief Executives', 'Determine and formulate policies.', 5, NULL, '{}');
  `);
}

/** DOL's daily decisions and its posted processing times as kept (`daily_decisions`, `processing_time_readings`). */
function makeDolFigures(db: DatabaseSync): void {
  const reading = (perm: string, pwd: string, days: number, backlog: number) =>
    JSON.stringify({
      permAsOf: perm,
      permQueues: [{ queue: "Analyst Review", priorityDate: "2025-03" }],
      permAverageDays: [{ determination: "Analyst Review", month: null, period: "Last 90 Days", calendarDays: days }],
      pwdAsOf: pwd,
      pwdQueues: [{ program: "PERM", oewsReceiptDate: "2026-08", nonOewsReceiptDate: null }],
      pwdPermBacklog: [{ receiptMonth: "2026-07", remainingRequests: backlog }],
    }).replace(/'/g, "''");
  db.exec(`
    CREATE TABLE daily_decisions (date TEXT NOT NULL, source TEXT NOT NULL, total INTEGER, certified INTEGER, denied INTEGER, withdrawn INTEGER,
      fetched_at INTEGER NOT NULL, PRIMARY KEY (date, source));
    INSERT INTO daily_decisions VALUES
      ('2026-09-30', 'dol-disclosure', 920, 852, 50, 18, 0),
      ('2026-10-01', 'sweep-observed', 800, 740, 40, 20, 0),
      ('2025-09-30', 'dol-disclosure', 700, 650, 30, 20, 0),
      ('2026-09-30', 'dol-disclosure-h2a', 300, 290, 5, 5, 0);

    CREATE TABLE processing_time_readings (perm_as_of TEXT NOT NULL, pwd_as_of TEXT NOT NULL DEFAULT '', json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL, PRIMARY KEY (perm_as_of, pwd_as_of));
    INSERT INTO processing_time_readings VALUES
      ('2026-10-31', '2026-10-31', '${reading("2026-10-31", "2026-10-31", 290, 120)}', 1),
      ('2026-10-31', '2026-11-30', '${reading("2026-10-31", "2026-11-30", 300, 100)}', 2);
  `);
}

/** The policy feed's tables (scripts/lib_policy_feed.py, ingest_rule_pipeline.py), the columns the lists read. */
function makePolicy(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE policy_notices (document_number TEXT PRIMARY KEY, publication_date TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL,
      abstract TEXT, html_url TEXT NOT NULL, agencies TEXT NOT NULL, topics TEXT NOT NULL, fetched_at INTEGER NOT NULL, effective_on TEXT,
      comments_close_on TEXT, comment_url TEXT, citation TEXT, action TEXT, dates TEXT, correction_of TEXT, pdf_url TEXT, first_seen_at INTEGER,
      source TEXT, status TEXT, pi_filed TEXT, signing_date TEXT, superseded_by TEXT, cfr_parts TEXT);
    INSERT INTO policy_notices (document_number, publication_date, type, title, abstract, html_url, agencies, topics, fetched_at, effective_on,
      comments_close_on, citation, action, source, status) VALUES
      ('2026-25224', '2026-12-11', 'Rule', 'Improving Wage Protections', 'Raises the prevailing wage levels.', 'https://www.federalregister.gov/d/2026-25224',
        '["Employment and Training Administration", "Labor Department"]', '["Wages"]', 0, '2027-02-09', NULL, '91 FR 81505', 'Final rule.', 'federal-register', 'published'),
      ('oflc-1', '2026-11-02', 'OFLC announcement', 'PERM processing update', NULL, 'u', '[]', '[]', 0, NULL, NULL, NULL, NULL, 'oflc', NULL),
      ('cl-d-1', '2026-12-20', 'Court filing', 'A case about something else', NULL, 'u', '[]', '[]', 0, NULL, NULL, NULL, NULL, 'courtlistener', 'off-subject');

    CREATE TABLE supreme_court_cases (docket TEXT PRIMARY KEY, term INTEGER NOT NULL, name TEXT NOT NULL, question TEXT, question_url TEXT,
      granted_on TEXT, argued_on TEXT, decided_on TEXT, result TEXT, outcome TEXT NOT NULL, summary TEXT, opinion_url TEXT, docket_url TEXT NOT NULL,
      read_on TEXT NOT NULL);
    INSERT INTO supreme_court_cases (docket, term, name, question, granted_on, argued_on, decided_on, outcome, summary, opinion_url, docket_url, read_on) VALUES
      ('25-5', 2025, 'Mullin v. O.L.', 'Whether an alien stopped at the border has arrived.', '2025-11-17', '2026-03-24', '2026-06-25', 'Reversed',
        'An alien arrives by crossing the border.', 'https://www.supremecourt.gov/opinions/25pdf/25-5_test.pdf', 'https://www.supremecourt.gov/d/25-5', '2026-12-24'),
      ('08-681', 2008, 'N. v. Holder', NULL, '2008-11-25', '2009-01-21', '2009-04-22', 'Vacated', NULL, NULL, 'https://www.supremecourt.gov/d/08-681', '2026-12-24');

    CREATE TABLE rule_pipeline (rin TEXT PRIMARY KEY, agency TEXT, title TEXT, p_stage TEXT, p_received TEXT, p_completed TEXT, p_decision TEXT,
      f_stage TEXT, f_received TEXT, f_completed TEXT, f_decision TEXT, major TEXT, significant TEXT, pi_document TEXT, pi_type TEXT, pi_filed TEXT,
      pi_scheduled TEXT, pi_url TEXT, proposed_document TEXT, proposed_published TEXT, proposed_url TEXT, proposed_citation TEXT, comments_close TEXT,
      final_document TEXT, final_published TEXT, final_url TEXT, final_citation TEXT, effective_on TEXT, first_seen INTEGER, updated_at INTEGER,
      a_pub_id TEXT, a_edition TEXT, a_published TEXT, a_agency TEXT, a_stage TEXT, a_priority TEXT, a_next_action TEXT, a_next_date TEXT,
      a_abstract TEXT, a_url TEXT, a_listed TEXT);
    INSERT INTO rule_pipeline (rin, agency, title, p_stage, p_received, proposed_published, comments_close, f_stage, f_received, final_published,
      effective_on, a_stage, a_priority, a_next_action, a_next_date) VALUES
      ('1205-AC29', 'ETA', 'Modernizing the Labor Market Test', 'Proposed Rule', '2026-09-14', '2026-11-17', '2027-01-19', NULL, NULL, NULL, NULL,
        'Proposed Rule Stage', 'Other Significant', 'NPRM', '07/00/2026'),
      ('1205-AC30', 'ETA', 'Improving Wage Protections', NULL, NULL, '2026-03-27', '2026-05-26', 'Final Rule', '2026-10-01', '2026-12-11',
        '2027-02-09', 'Final Rule Stage', 'Economically Significant', NULL, NULL),
      ('1615-AD00', 'USCIS', 'Reforming the H-1B Program', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Proposed Rule Stage', 'Other Significant', 'NPRM', '08/00/2026');
  `);
}

/** The sponsor finder's tables and DOL's seasonal job feeds (scripts/build_sponsor_index.py, ingest_seasonal_jobs.py). */
function makeJobs(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE sponsor_index (slug TEXT PRIMARY KEY, name TEXT NOT NULL, state TEXT, sector TEXT, sector_label TEXT,
      cap_exempt INTEGER NOT NULL, perm_recent INTEGER NOT NULL, perm_decided INTEGER NOT NULL, perm_rate REAL, lca_24m INTEGER NOT NULL,
      transfer_share REAL, senior_share REAL, uscis_rate REAL, debarred INTEGER NOT NULL, warn_2y INTEGER NOT NULL, dependent INTEGER,
      parts TEXT NOT NULL, facts TEXT NOT NULL, live_only INTEGER NOT NULL DEFAULT 0, pending_now INTEGER NOT NULL DEFAULT 0, latest_filed TEXT);
    INSERT INTO sponsor_index (slug, name, state, sector_label, cap_exempt, perm_recent, perm_decided, lca_24m, debarred, warn_2y, parts, facts) VALUES
      ('acme-corp', 'Acme Corp', 'WA', 'Information', 0, 300, 1100, 900, 0, 2, '[]', '[]'),
      ('zenith-health', 'Zenith Health', 'MA', 'Health Care', 0, 0, 9, 10, 0, 0, '[]', '[]');
    CREATE TABLE sponsor_jobs (soc TEXT NOT NULL, state TEXT NOT NULL, slug TEXT NOT NULL, filed INTEGER NOT NULL, certified INTEGER NOT NULL,
      denied INTEGER NOT NULL, median_wage INTEGER, median_days INTEGER, PRIMARY KEY (soc, state, slug));
    INSERT INTO sponsor_jobs VALUES
      ('', '', 'acme-corp', 1200, 1100, 20, 150000, 400),
      ('', '', 'zenith-health', 9, 8, 1, 61000, NULL),
      ('', 'WA', 'acme-corp', 1000, 920, 15, 152000, 390),
      ('', 'CA', 'acme-corp', 200, 180, 5, 160000, 420),
      ('15-1252', '', 'acme-corp', 800, 760, 10, 155000, 395),
      ('15-1252', 'WA', 'acme-corp', 700, 670, 8, 156000, 390);

    CREATE TABLE seasonal_postings (case_number TEXT PRIMARY KEY, feed TEXT NOT NULL, visa TEXT NOT NULL, employer_name TEXT, employer_slug TEXT,
      employer_city TEXT, employer_state TEXT, naics TEXT, job_title TEXT, soc_code TEXT, soc_title TEXT, workers INTEGER, workers_foreign INTEGER,
      begin_date TEXT, end_date TEXT, wage REAL, wage_unit TEXT, worksite_city TEXT, worksite_county TEXT, worksite_state TEXT,
      job_order_number TEXT, pwd_number TEXT, submitted_date TEXT, accepted_date TEXT, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL);
    INSERT INTO seasonal_postings VALUES
      ('H-300-26329-386584', 'h2a', 'H-2A', 'Alpine Farms', 'alpine-farms', 'Hartley', 'TX', '115113', 'Ag Equipment Operator', '45-2091.00',
        'Agricultural Equipment Operators', 13, 12, '2027-02-01', '2027-12-01', 12.27, 'HOUR', 'Hartley', 'Hartley', 'TX', 'JO-A-300-26329-386584',
        NULL, '2026-12-11', '2026-12-13', '2026-12-14', '2026-12-14'),
      ('JO-A-300-26329-386584', 'jo', 'H-2A', 'Alpine Farms', 'alpine-farms', 'Hartley', 'TX', '115113', 'Ag Equipment Operator', '45-2091.00',
        'Agricultural Equipment Operators', 13, 12, '2027-02-01', '2027-12-01', 12.27, 'HOUR', 'Hartley', 'Hartley', 'TX', NULL,
        NULL, '2026-12-11', '2026-12-13', '2026-12-14', '2026-12-14'),
      ('H-400-25216-220338', 'h2b', 'H-2B', 'Azure Ski Resort', 'azure-ski-resort', 'Vail', 'CO', '713920', 'Lift Operator', '39-3091.00',
        'Amusement and Recreation Attendants', 40, 40, '2026-11-15', '2027-04-15', 18.5, 'HOUR', 'Vail', 'Eagle', 'CO', NULL,
        'P-400-25100-111111', '2026-08-01', '2026-08-04', '2026-08-05', '2026-08-25');
  `);
}

/** Wage tables in the shape their loaders write them (scripts/ingest_oflc_wages.py, ingest_bls.py, db_migrate_public.py). */
function makeWages(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE oflc_wage_levels (wage_year INTEGER NOT NULL, collection TEXT NOT NULL, area TEXT NOT NULL, soc7 TEXT NOT NULL,
      geo_lvl INTEGER, l1 REAL, l2 REAL, l3 REAL, l4 REAL, avg REAL, label TEXT, PRIMARY KEY (wage_year, collection, area, soc7));
    CREATE INDEX oflc_wage_levels_soc ON oflc_wage_levels (soc7, area, collection, wage_year);
    CREATE TABLE oflc_wage_geography (wage_year INTEGER NOT NULL, state_ab TEXT NOT NULL, county TEXT NOT NULL, area TEXT NOT NULL,
      area_name TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (wage_year, state_ab, county));
    CREATE TABLE oflc_occupation_basis (wage_year INTEGER NOT NULL, onet_code TEXT NOT NULL, soc7 TEXT NOT NULL, title TEXT NOT NULL,
      job_zone TEXT, education TEXT, appendix_a INTEGER, PRIMARY KEY (wage_year, onet_code));
    INSERT INTO oflc_wage_levels VALUES
      (2026, 'alc', '41860', '15-1252', 1, 50, 60, 70, 80, 65, NULL),
      (2026, 'alc', '14460', '15-1252', 1, 40, 50, 60, 70, 55, NULL),
      (2026, 'edc', '14460', '15-1252', 1, 30, 40, 50, 60, 45, NULL),
      (2025, 'alc', '14460', '15-1252', 1, 38, 48, 58, 68, 53, NULL),
      (2026, 'alc', '14460', '25-1011', 1, 90000, 110000, 130000, 150000, 120000, 'Annual Wage'),
      (2022, 'alc', '14460', '25-1011', 1, 80000, 100000, 120000, 140000, 110000, NULL);
    INSERT INTO oflc_wage_geography VALUES
      (2026, 'CA', 'San Francisco', '41860', 'San Francisco-Oakland-Berkeley, CA', 'California'),
      (2026, 'CA', 'Alameda', '41860', 'San Francisco-Oakland-Berkeley, CA', 'California'),
      (2026, 'MA', 'Suffolk', '14460', 'Boston-Cambridge-Newton, MA-NH', 'Massachusetts'),
      (2025, 'MA', 'Suffolk', '14460', 'Boston-Cambridge-Newton, MA-NH', 'Massachusetts'),
      (2022, 'MA', 'Suffolk', '14460', 'Boston-Cambridge-Newton, MA-NH', 'Massachusetts');
    INSERT INTO oflc_occupation_basis VALUES
      (2026, '15-1252.00', '15-1252', 'Software Developers', '4', 'Bachelor', 0),
      (2026, '25-1011.00', '25-1011', 'Business Teachers, Postsecondary', '5', 'Doctoral', 0);

    CREATE TABLE bls_oews (area TEXT NOT NULL, soc7 TEXT NOT NULL, area_type INTEGER NOT NULL, area_title TEXT NOT NULL, title TEXT NOT NULL,
      o_group TEXT NOT NULL, tot_emp INTEGER, a_mean INTEGER, a_p10 INTEGER, a_p25 INTEGER, a_median INTEGER, a_p75 INTEGER, a_p90 INTEGER,
      h_median REAL, top_coded TEXT, annual_only INTEGER NOT NULL, series TEXT NOT NULL, PRIMARY KEY (area, soc7));
    INSERT INTO bls_oews VALUES
      ('99', '15-1252', 1, 'U.S.', 'Software Developers', 'detailed', 1700000, 144000, 80000, 105000, 133000, 168000, 208000, 63.94, NULL, 0, 'May 2025'),
      ('99', '29-1141', 1, 'U.S.', 'Registered Nurses', 'detailed', 3300000, 98000, 66000, 79000, 94000, 113000, 136000, 45.2, NULL, 0, 'May 2025'),
      ('06', '15-1252', 2, 'California', 'Software Developers', 'detailed', 300000, 180000, 100000, 130000, 170000, 210000, NULL, 81.73, 'a_p90', 0, 'May 2025');

    CREATE TABLE perm_wage_stats (kind TEXT NOT NULL, key TEXT NOT NULL, soc_code TEXT, soc_title TEXT, state TEXT, fiscal_year TEXT,
      count INTEGER, p5 REAL, p10 REAL, p25 REAL, p50 REAL, p75 REAL, p90 REAL, p95 REAL, mean REAL, histogram TEXT,
      PRIMARY KEY (kind, key, fiscal_year));
    INSERT INTO perm_wage_stats VALUES
      ('occupation', '15-1252.00', '15-1252.00', 'Software Developers', '', 'all', 86010, NULL, 99382, 118165, 139500, 160417, 184662, NULL, 141918, NULL),
      ('occupation', '15-1252.00', '15-1252.00', 'Software Developers', '', '2026', 9000, NULL, 101000, 120000, 142000, 163000, 188000, NULL, 144000, NULL),
      ('occupationState', '15-1252.00|CA', '15-1252.00', 'Software Developers', 'CA', 'all', 20000, NULL, 120000, 140000, 167149, 190000, 220000, NULL, 168000, NULL),
      ('occupationState', '15-1252.00|IA', '15-1252.00', 'Software Developers', 'IA', 'all', 300, NULL, 80000, 90000, 99549, 110000, 125000, NULL, 101000, NULL);
  `);
}

/**
 * Employer compliance records in the shape their loaders write them (scripts/ingest_warn.py, ingest_debarments.py,
 * ingest_whd.py, ingest_osha.py, ingest_ppp.py, ingest_taa.py, ingest_sam_exclusions.py, lca_history_rollups.py).
 */
function makeCompliance(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE warn_notices (id TEXT PRIMARY KEY, state TEXT NOT NULL, notice_date TEXT NOT NULL, effective_date TEXT,
      company TEXT NOT NULL, kind TEXT, employees INTEGER, county TEXT, industry TEXT, employer_slug TEXT, source_url TEXT NOT NULL,
      fetched_at INTEGER NOT NULL, site TEXT);
    INSERT INTO warn_notices VALUES
      ('w1', 'CA', '2026-11-16', '2026-11-15', 'Acme Corp (Main Campus)', 'Layoff Permanent', 33, 'Santa Clara', NULL, 'acme-corp', 'u', 0, NULL),
      ('w2', 'MI', '2026-12-11', NULL, 'Corner Diner', 'Closure', 12, 'Wayne', NULL, NULL, 'u', 0, NULL),
      ('w3', 'CA', '2025-03-01', '2025-05-01', 'Acme Corp', 'Layoff', 100, 'Santa Clara', NULL, 'acme-corp', 'u', 0, NULL);

    CREATE TABLE debarments (program TEXT NOT NULL, entity TEXT NOT NULL, entity_slug TEXT NOT NULL, entity_type TEXT,
      location TEXT, start_date TEXT NOT NULL, end_date TEXT NOT NULL, violation TEXT, citation TEXT, source_url TEXT NOT NULL,
      fetched_at INTEGER NOT NULL, first_seen_at INTEGER, off_list_since TEXT, PRIMARY KEY (program, entity, start_date));
    INSERT INTO debarments VALUES
      ('h2a', 'Field Crew LLC', 'field-crew-llc', 'Labor Contractor', 'Carlisle, Arkansas', '2026-10-22', '2029-10-21', 'WHD Debarment', NULL, 'u', 0, 0, NULL),
      ('h2a', 'Taken Back LLC', 'taken-back-llc', 'Employer', 'Reno, Nevada', '2026-01-01', '2028-01-01', 'WHD Debarment', NULL, 'u', 0, 0, '2026-12-20'),
      ('perm', 'Zenith Health', 'zenith-health', 'Employer', 'Boston, Massachusetts', '2024-01-01', '2026-12-31', 'ETA Debarment', '20 CFR 656.31', 'u', 0, 0, NULL);

    CREATE TABLE whd_cases (case_id TEXT PRIMARY KEY, trade_name TEXT, legal_name TEXT, city TEXT, state TEXT, zip TEXT, naics TEXT,
      naics_title TEXT, findings_start TEXT, findings_end TEXT, violations INTEGER, back_wages REAL, workers_owed INTEGER, penalties REAL,
      flsa_repeat TEXT, h1b_violations INTEGER, h1b_back_wages REAL, h1b_workers INTEGER, h1b_penalties REAL, h2a_violations INTEGER,
      h2a_back_wages REAL, h2a_workers INTEGER, h2a_penalties REAL, h2b_violations INTEGER, h2b_back_wages REAL, h2b_workers INTEGER,
      employer_slug TEXT);
    INSERT INTO whd_cases VALUES
      ('1', 'Acme', 'Acme Corp', 'Seattle', 'WA', '98109', '541511', 'Custom Computer Programming Services', '2024-01-01', '2025-06-30',
        12, 54000.5, 6, 1000, 'N/A', 12, 54000.5, 6, 1000, 0, 0, 0, 0, 0, 0, 0, 'acme-corp'),
      ('2', 'Sunny Farms', '', 'Fresno', 'CA', '93701', '111219', 'Other Vegetable Farming', '2026-01-19', '2026-09-06',
        35, 5567.57, 34, 16190.3, 'N/A', 0, 0, 0, 0, 35, 5567.57, 34, 16190.3, 0, 0, 0, NULL);

    CREATE TABLE osha_inspections (activity_nr TEXT PRIMARY KEY, estab_name TEXT, city TEXT, state TEXT, zip TEXT, naics TEXT,
      insp_type TEXT, safety_health TEXT, employees INTEGER, open_date TEXT, close_date TEXT, violations INTEGER, serious INTEGER,
      willful INTEGER, repeat INTEGER, other INTEGER, initial_penalty REAL, current_penalty REAL, employer_slug TEXT);
    INSERT INTO osha_inspections VALUES
      ('o1', 'ACME CORP', 'Austin', 'TX', '73301', '541511', 'B', 'S', 300, '2026-11-05', NULL, 2, 1, 0, 0, 1, 9000, 6000, 'acme-corp'),
      ('o2', 'ZENITH HEALTH', 'Boston', 'MA', '02110', '622110', 'M', 'H', 900, '2025-02-01', '2025-08-01', 1, 1, 0, 0, 0, 15000, 15000, 'zenith-health');

    CREATE TABLE ppp_loans (loan TEXT PRIMARY KEY, name TEXT, city TEXT, state TEXT, approved TEXT, amount REAL, forgiven REAL,
      forgiven_on TEXT, jobs INTEGER, naics TEXT, business_type TEXT, draw TEXT, employer_slug TEXT);
    INSERT INTO ppp_loans VALUES
      ('p1', 'ACME CORP', 'SEATTLE', 'WA', '2020-04-10', 2000000, 2020000, '2021-06-01', 150, '541511', 'Corporation', 'PPP', 'acme-corp'),
      ('p2', 'SOLO CAFE', 'AUSTIN', 'TX', '2021-02-01', 20000, NULL, NULL, 3, '722515', 'Sole Proprietorship', 'PPS', 'solo-cafe');

    CREATE TABLE taa_petitions (petition TEXT PRIMARY KEY, name TEXT, city TEXT, state TEXT, group_type TEXT, product TEXT, naics TEXT,
      petition_date TEXT, det_date TEXT, det_code TEXT, impact_date TEXT, expiration_date TEXT, workers INTEGER, employer_slug TEXT);
    INSERT INTO taa_petitions VALUES
      ('81575', 'Acme Corp', 'Seattle', 'WA', 'Service', 'Software support', '541511', '2019-05-06', '2020-02-11', 'C2', '2018-05-06', '2022-02-11', 30, 'acme-corp');

    CREATE TABLE sam_exclusions (record_id TEXT PRIMARY KEY, name TEXT, city TEXT, state TEXT, country TEXT, uei TEXT,
      classification TEXT, program TEXT, agency TEXT, kind TEXT, active TEXT, ends TEXT, indefinite INTEGER, cage TEXT, comments TEXT,
      employer_slug TEXT);
    INSERT INTO sam_exclusions VALUES
      ('s1', 'Acme Corp', 'Seattle', 'WA', 'USA', 'U1', 'Firm', 'Reciprocal', 'HUD', 'Ineligible (Proceedings Pending)', '2026-01-29', NULL, 1, NULL, NULL, 'acme-corp');

    CREATE TABLE willful_lca_history (employer_slug TEXT NOT NULL, fy INTEGER NOT NULL, lcas INTEGER NOT NULL, PRIMARY KEY (employer_slug, fy));
    INSERT INTO willful_lca_history VALUES ('acme-corporation', 2016, 40), ('zenith-health', 2015, 3), ('nobody-mapped', 2017, 2);
  `);
}

/**
 * State's consular figures in the shape their loaders write them (scripts/ingest_visa_issuances.py,
 * ingest_niv_issuances.py, ingest_visa_refusals.py, ingest_iv_scheduling.py, ingest_visa_wait_times.py).
 */
function makeConsular(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE visa_issuances (month TEXT NOT NULL, dim TEXT NOT NULL, key TEXT NOT NULL, visa_class TEXT NOT NULL,
      n INTEGER NOT NULL, category TEXT NOT NULL, group_key TEXT NOT NULL, PRIMARY KEY (month, dim, key, visa_class));
    INSERT INTO visa_issuances VALUES
      ('2026-02', 'fsc', 'India', 'E21', 300, 'EB-2', 'india'),
      ('2026-02', 'fsc', 'India', 'IR1', 900, 'Immediate relatives', 'india'),
      ('2026-02', 'fsc', 'Mexico', 'IR1', 3000, 'Immediate relatives', 'mexico'),
      ('2026-02', 'post', 'Mumbai', 'E21', 280, 'EB-2', 'mumbai'),
      ('2026-01', 'fsc', 'India', 'E21', 250, 'EB-2', 'india'),
      ('2023-01', 'fsc', 'India', 'E21', 100, 'EB-2', 'india');

    CREATE TABLE niv_issuances (month TEXT NOT NULL, post_key TEXT NOT NULL, visa_class TEXT NOT NULL, post TEXT NOT NULL,
      n INTEGER NOT NULL, PRIMARY KEY (month, post_key, visa_class));
    CREATE INDEX niv_issuances_class ON niv_issuances (visa_class, month);
    INSERT INTO niv_issuances VALUES
      ('2026-02', 'mumbai', 'H1B', 'Mumbai', 5000),
      ('2026-02', 'mumbai', 'B1/B2', 'Mumbai', 14000),
      ('2026-02', 'chennai', 'H1B', 'Chennai', 7000),
      ('2025-06', 'mumbai', 'H1B', 'Mumbai', 9000),
      ('2024-01', 'mumbai', 'H1B', 'Mumbai', 8000);

    CREATE TABLE visa_refusals (fy INTEGER NOT NULL, line INTEGER NOT NULL, ground_code TEXT NOT NULL, ground TEXT NOT NULL,
      iv_found INTEGER, iv_overcome INTEGER, niv_found INTEGER, niv_overcome INTEGER, PRIMARY KEY (fy, line));
    INSERT INTO visa_refusals VALUES
      (2024, 1, '212(a)(4)', 'Public Charge', 1008, 846, 74, 30),
      (2024, 2, '214(b)', 'Failure to establish entitlement to nonimmigrant status', NULL, NULL, 3000000, 20000),
      (2023, 1, '212(a)(4)', 'Public Charge', 1200, 900, 80, 25);

    CREATE TABLE iv_scheduling (as_of TEXT NOT NULL, post_key TEXT NOT NULL, post TEXT NOT NULL, category TEXT NOT NULL,
      printed TEXT NOT NULL, month TEXT, PRIMARY KEY (as_of, post_key, category));
    INSERT INTO iv_scheduling VALUES
      ('2026-12-08', 'mumbai', 'Mumbai (Bombay)', 'employment', 'Oct-2025', '2025-10'),
      ('2026-12-08', 'mumbai', 'Mumbai (Bombay)', 'family', 'Feb-2025', '2025-02'),
      ('2026-12-08', 'abidjan', 'Abidjan', 'employment', 'Dec-2026', '2026-12'),
      ('2026-12-08', 'abidjan', 'Abidjan', 'immediate', 'N/A', NULL),
      ('2026-11-03', 'mumbai', 'Mumbai (Bombay)', 'employment', 'Sep-2025', '2025-09');

    CREATE TABLE visa_wait_times (reading TEXT NOT NULL, post_key TEXT NOT NULL, interview TEXT NOT NULL, visa_class TEXT NOT NULL,
      measure TEXT NOT NULL, post TEXT NOT NULL, country TEXT, column_label TEXT NOT NULL, wait_text TEXT NOT NULL, kind TEXT NOT NULL,
      amount REAL, unit TEXT, bound TEXT, unit_printed INTEGER, days INTEGER, PRIMARY KEY (reading, post_key, interview, visa_class, measure));
    INSERT INTO visa_wait_times VALUES
      ('2026-11-24', 'hyderabad', 'required', 'H,L,O,P,Q', 'next', 'Hyderabad', NULL, 'Interview Required', '6.5 Months', 'value', 6.5, 'month', NULL, 1, 195),
      ('2026-11-24', 'chennai', 'required', 'H,L,O,P,Q', 'next', 'Chennai (Madras)', NULL, 'Interview Required', '< 0.5 Month', 'value', 0.5, 'month', 'under', 1, 15),
      ('2026-11-24', 'chennai', 'required', 'B1/B2', 'average', 'Chennai (Madras)', NULL, 'Interview Required', 'NA', 'na', NULL, NULL, NULL, NULL, NULL),
      ('2026-10-21', 'chennai', 'required', 'H,L,O,P,Q', 'next', 'Chennai (Madras)', NULL, 'Interview Required', '2 Months', 'value', 2, 'month', NULL, 1, 60);
  `);
}

/**
 * USCIS's figures in the shape their loaders write them (scripts/ingest_uscis_posted_times.py,
 * ingest_uscis_quarterly.py, ingest_uscis_monthly_forms.py, ingest_uscis_rfe.py), with each file's total rows, which
 * the lists leave out.
 */
function makeUscisFigures(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE uscis_posted_times (form TEXT NOT NULL, subtype TEXT NOT NULL, office TEXT NOT NULL, published TEXT NOT NULL,
      posted REAL, posted_text TEXT, second REAL, second_text TEXT, request_date TEXT, first_seen TEXT, last_seen TEXT,
      PRIMARY KEY (form, subtype, office, published));
    CREATE TABLE uscis_posted_labels (kind TEXT NOT NULL, code TEXT NOT NULL, form TEXT NOT NULL DEFAULT '', label TEXT,
      PRIMARY KEY (kind, code, form));
    INSERT INTO uscis_posted_labels VALUES
      ('form', 'I-485', '', 'Application to Register Permanent Residence or Adjust Status'),
      ('subtype', '131A', 'I-485', 'Employment-based adjustment applications'),
      ('subtype', '131A-FAM', 'I-485', 'Family-based adjustment applications'),
      ('office', 'NSC', '', 'Nebraska Service Center');
    INSERT INTO uscis_posted_times VALUES
      ('I-485', '131A', 'NSC', '2026-12-09', 9.5, '9.5 Months', NULL, NULL, '2026-02-20', '2026-12-10', '2026-12-10'),
      ('I-485', '131A-FAM', 'HAR', '2026-12-09', 14, '14 Months', NULL, NULL, '2025-10-01', '2026-12-10', '2026-12-10'),
      ('I-765', 'C09', 'NSC', '2026-12-09', 4, '4 Months', NULL, NULL, '2026-08-01', '2026-12-10', '2026-12-10'),
      ('I-485', '131A', 'NSC', '2026-11-10', 10, '10 Months', NULL, NULL, '2026-01-10', '2026-11-11', '2026-12-08');

    CREATE TABLE uscis_form_quarters (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, form TEXT NOT NULL, title TEXT NOT NULL,
      category TEXT NOT NULL, quarter_start TEXT NOT NULL, quarter_end TEXT NOT NULL, received INTEGER, approved INTEGER,
      denied INTEGER, completed INTEGER, pending INTEGER, median_months REAL, ytd_received INTEGER, ytd_approved INTEGER,
      ytd_denied INTEGER, ytd_completed INTEGER, ytd_pending INTEGER, source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, form, title));
    INSERT INTO uscis_form_quarters VALUES
      (2026, 3, 'I-485', 'Adjust Status (Employment)', 'Employment Based', '2026-04-01', '2026-06-30', 50000, 30000, 2000, 32000, 200000, 11.2, NULL, NULL, NULL, NULL, NULL, 'q.xlsx'),
      (2026, 3, 'I-140', 'Immigrant Petition for Alien Workers', 'Employment Based', '2026-04-01', '2026-06-30', 40000, 35000, 3000, 38000, 90000, 7.5, NULL, NULL, NULL, NULL, NULL, 'q.xlsx'),
      (2026, 2, 'I-485', 'Adjust Status (Employment)', 'Employment Based', '2026-01-01', '2026-03-31', 45000, 28000, 1900, 29900, 182000, 11.9, NULL, NULL, NULL, NULL, NULL, 'q.xlsx'),
      (2026, 3, 'TOTAL', 'All forms', '', '2026-04-01', '2026-06-30', 2000000, 1300000, 245000, 1500000, 12800000, NULL, NULL, NULL, NULL, NULL, NULL, 'q.xlsx');

    CREATE TABLE uscis_monthly_forms (month TEXT NOT NULL, form TEXT NOT NULL, line TEXT NOT NULL, basis TEXT NOT NULL,
      received INTEGER, approved INTEGER, denied INTEGER, pending INTEGER, pending_6mo INTEGER, avg_months REAL, source TEXT NOT NULL,
      PRIMARY KEY (month, form, line));
    INSERT INTO uscis_monthly_forms VALUES
      ('2026-10', 'I-485', 'Adjust Status (Employment)', 'Employment', 20000, 15000, 900, 300000, 150000, 12.1, 'oct.csv'),
      ('2026-10', 'I-485', 'Adjust Status (Family)', 'Family', 30000, 25000, 1500, 500000, 260000, 10.2, 'oct.csv'),
      ('2026-10', 'N-400', 'Application for Naturalization', '', 46192, 11006, 4089, 873390, 573169, 14.1, 'oct.csv'),
      ('2026-09', 'N-400', 'Application for Naturalization', '', 50000, 40000, 3000, 840000, 550000, 13.8, 'sep.csv');

    CREATE TABLE uscis_i485_offices (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, state TEXT NOT NULL,
      office TEXT NOT NULL, code TEXT NOT NULL, fam_received INTEGER, fam_approved INTEGER, fam_denied INTEGER, fam_pending INTEGER,
      emp_received INTEGER, emp_approved INTEGER, emp_denied INTEGER, emp_pending INTEGER, hum_received INTEGER, hum_approved INTEGER,
      hum_denied INTEGER, hum_pending INTEGER, oth_received INTEGER, oth_approved INTEGER, oth_denied INTEGER, oth_pending INTEGER,
      all_received INTEGER, all_approved INTEGER, all_denied INTEGER, all_pending INTEGER, suppressed INTEGER NOT NULL DEFAULT 0,
      source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, code));
    INSERT INTO uscis_i485_offices VALUES
      (2026, 3, '2026-06-30', 'Alabama', 'Montgomery', 'MGA', 100, 80, 5, 400, 20, 15, 1, 90, NULL, NULL, NULL, 12, 10, 10, NULL, 30, 135, 110, 7, 532, 3, 'i.xlsx'),
      (2026, 3, '2026-06-30', 'Alaska', 'Anchorage', 'ANC', 50, 40, 2, 150, 10, 8, NULL, 40, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 10, 65, 52, 3, 200, 5, 'i.xlsx'),
      (2026, 2, '2026-03-31', 'Alabama', 'Montgomery', 'MGA', 90, 70, 4, 380, 18, 12, 1, 85, NULL, NULL, NULL, 11, 10, 9, NULL, 28, 120, 95, 6, 504, 3, 'i.xlsx'),
      (2026, 3, '2026-06-30', 'Total', 'Total', 'ALL', 9000, 8000, 500, 90000, 2000, 1500, 100, 40000, 10, 10, 1, 500, 100, 90, 5, 900, 11110, 9600, 606, 131400, 0, 'i.xlsx');

    CREATE TABLE uscis_net_backlog (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, as_of TEXT NOT NULL, measure TEXT NOT NULL,
      form TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, value INTEGER, source_file TEXT NOT NULL,
      PRIMARY KEY (fy, quarter, measure, form, title));
    INSERT INTO uscis_net_backlog VALUES
      (2026, 3, '2026-06-30', 'net_backlog', 'I-485', 'Adjust Status', 'Employment Based', 90000, 'b.xlsx'),
      (2026, 3, '2026-06-30', 'frontlog', 'ALL', 'All forms', '', 77291, 'b.xlsx'),
      (2026, 2, '2026-03-31', 'net_backlog', 'N-400', 'Naturalization', 'Citizenship', NULL, 'a.xlsx');

    CREATE TABLE uscis_i907_premium (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, form TEXT NOT NULL,
      title TEXT NOT NULL, concurrent INTEGER NOT NULL, upgrade INTEGER NOT NULL, total INTEGER NOT NULL, source_file TEXT NOT NULL,
      PRIMARY KEY (fy, quarter, form));
    INSERT INTO uscis_i907_premium VALUES
      (2026, 3, '2026-06-30', 'I-129', 'Petition for a Nonimmigrant Worker', 70000, 9000, 79000, 'r.xlsx'),
      (2026, 3, '2026-06-30', 'I-140', 'Immigrant Petition', 40000, 12000, 52000, 'r.xlsx'),
      (2026, 3, '2026-06-30', 'ALL', 'Total', 110000, 21000, 131000, 'r.xlsx');

    CREATE TABLE uscis_i765_pending_days (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, as_of TEXT NOT NULL, filing TEXT NOT NULL,
      scope TEXT NOT NULL, bucket TEXT NOT NULL, days_min INTEGER NOT NULL, days_max INTEGER, count INTEGER NOT NULL,
      source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, filing, scope, days_min));
    INSERT INTO uscis_i765_pending_days VALUES
      (2026, 3, '2026-06-30', 'initial', 'all', '30 or fewer', 0, 30, 200000, 'd.xlsx'),
      (2026, 3, '2026-06-30', 'initial', 'c8', '541 or more', 541, NULL, 900, 'd.xlsx'),
      (2026, 3, '2026-06-30', 'renewal', 'all', '180 to 540', 180, 540, 40000, 'd.xlsx');

    CREATE TABLE uscis_quarterly_figures (family TEXT NOT NULL, fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
      breakdown TEXT NOT NULL, item TEXT NOT NULL, item2 TEXT NOT NULL DEFAULT '', span TEXT NOT NULL, period TEXT NOT NULL, measure TEXT NOT NULL,
      value NUMERIC, withheld TEXT NOT NULL DEFAULT '', source_file TEXT NOT NULL,
      PRIMARY KEY (family, fy, quarter, breakdown, period, item, item2, measure), CHECK ((value IS NULL) = (withheld <> '')));
    CREATE TABLE uscis_figure_periods (family TEXT NOT NULL, breakdown TEXT NOT NULL, period TEXT NOT NULL, fy INTEGER NOT NULL,
      quarter INTEGER NOT NULL, PRIMARY KEY (family, breakdown, period));
    INSERT INTO uscis_quarterly_figures VALUES
      ('tps', 2026, 4, '2026-09-30', 'country', 'Total', '', 'quarter', '2026Q4', 'received', 100, '', 't.xlsx'),
      ('tps', 2026, 4, '2026-09-30', 'country', 'Haiti', '', 'quarter', '2026Q4', 'received', 95, '', 't.xlsx'),
      ('tps', 2026, 4, '2026-09-30', 'country', 'Burma', '', 'quarter', '2026Q4', 'received', NULL, 'D', 't.xlsx'),
      ('vawa', 2026, 3, '2026-06-30', 'petitions', 'all', '', 'quarter', '2026Q2', 'received', 16000, '', 'v3.xlsx'),
      ('vawa', 2026, 4, '2026-09-30', 'petitions', 'all', '', 'quarter', '2026Q2', 'received', 18330, '', 'v4.xlsx'),
      ('vawa', 2026, 4, '2026-09-30', 'petitions', 'all', '', 'quarter', '2026Q4', 'received', 3000, '', 'v4.xlsx'),
      ('vawa', 2026, 4, '2026-09-30', 'petitions', 'all', '', 'fiscal_year', '2023', 'received', 50000, '', 'v4.xlsx'),
      ('vawa', 2026, 4, '2026-09-30', 'petitions', 'all', '', 'fiscal_year', '2025', 'received', 58592, '', 'v4.xlsx'),
      ('sij', 2026, 4, '2026-09-30', 'petitions', 'all', '', 'quarter', '2026Q1', 'received', 9000, '', 's.xlsx'),
      ('u_visa', 2026, 4, '2026-09-30', 'petitions', 'principal', '', 'quarter', '2026Q3', 'approved', 700, '', 'u.xlsx'),
      ('u_visa', 2026, 4, '2026-09-30', 'bona_fide', 'principal', '', 'quarter', '2026Q3', 'bfd_granted', 4000, '', 'u.xlsx'),
      ('sij_timing', 2026, 3, '2026-06-30', 'decisions', 'approved', '', 'month', '2025-11', 'decided', 5000, '', 'j.xlsx'),
      ('sij_timing', 2026, 3, '2026-06-30', 'decisions', 'approved', '', 'month', '2025-11', 'average_days', 164.2, '', 'j.xlsx'),
      ('daca_active', 2026, 4, '2026-09-30', 'country', 'Mexico', '', 'snapshot', '2026-09-30', 'active', 356920, '', 'd.xlsx'),
      ('daca_active', 2026, 3, '2026-06-30', 'country', 'Mexico', '', 'snapshot', '2026-06-30', 'active', 356000, '', 'd3.xlsx'),
      ('daca_requests', 2026, 4, '2026-09-30', 'period', 'renewal', '', 'fiscal_year', '2026', 'accepted', 288764, '', 'r.xlsx'),
      ('daca_requests', 2026, 4, '2026-09-30', 'country', 'Mexico', 'renewal', 'cumulative', '2026-09-30', 'accepted', 3000000, '', 'r.xlsx'),
      ('waivers', 2026, 3, '2026-06-30', 'form', 'I-601', '', 'quarter', '2026Q3', 'received', 40, '', 'w3.xlsx'),
      ('waivers', 2026, 4, '2026-09-30', 'form', 'I-601', '', 'quarter', '2026Q4', 'received', 50, '', 'w.xlsx'),
      ('waivers', 2026, 4, '2026-09-30', 'form', 'I-212', '', 'quarter', '2026Q4', 'received', NULL, 'D', 'w.xlsx'),
      ('waivers', 2026, 4, '2026-09-30', 'form', 'Total', '', 'quarter', '2026Q4', 'received', 55, '', 'w.xlsx'),
      ('eb5_receipts', 2026, 4, '2026-09-30', 'I-526E', 'Rural', 'India', 'month', '2026-09', 'received', 30, '', 'e.xlsx'),
      ('eb5_receipts', 2026, 4, '2026-09-30', 'I-526E', 'Rural', 'China', 'month', '2026-09', 'received', 70, '', 'e.xlsx'),
      ('eb5_receipts', 2026, 4, '2026-09-30', 'I-526E', 'Rural', 'Total', 'month', '2026-09', 'received', 100, '', 'e.xlsx');
    INSERT INTO uscis_figure_periods SELECT family, breakdown, period, MAX(fy * 10 + quarter) / 10, MAX(fy * 10 + quarter) % 10
      FROM uscis_quarterly_figures GROUP BY family, breakdown, period;

    CREATE TABLE uscis_n400_offices (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, state TEXT NOT NULL,
      office TEXT NOT NULL, code TEXT NOT NULL, civ_received INTEGER, civ_approved INTEGER, civ_denied INTEGER, civ_pending INTEGER,
      mil_received INTEGER, mil_approved INTEGER, mil_denied INTEGER, mil_pending INTEGER, all_received INTEGER, all_approved INTEGER,
      all_denied INTEGER, all_pending INTEGER, suppressed INTEGER NOT NULL DEFAULT 0, source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, code));
    INSERT INTO uscis_n400_offices VALUES
      (2026, 3, '2026-06-30', 'Arizona', 'Phoenix', 'PHO', 3000, 2500, 100, 9000, 20, 18, NULL, 30, 3020, 2518, 100, 9030, 1, 'n.xlsx'),
      (2026, 3, '2026-06-30', 'Arizona', 'Tucson', 'TUC', 800, 700, 20, 2000, NULL, NULL, NULL, NULL, 800, 700, 20, 2000, 4, 'n.xlsx'),
      (2026, 3, '2026-06-30', 'Total', 'Total', 'ALL', 200000, 180000, 9000, 700000, 900, 800, 20, 1500, 200900, 180800, 9020, 701500, 0, 'n.xlsx');

    CREATE TABLE uscis_i130_offices (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, state TEXT NOT NULL,
      office TEXT NOT NULL, code TEXT NOT NULL, imm_received INTEGER, imm_approved INTEGER, imm_denied INTEGER, imm_pending INTEGER,
      oth_received INTEGER, oth_approved INTEGER, oth_denied INTEGER, oth_pending INTEGER, all_received INTEGER, all_approved INTEGER,
      all_denied INTEGER, all_pending INTEGER, suppressed INTEGER NOT NULL DEFAULT 0, source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, code));
    INSERT INTO uscis_i130_offices VALUES
      (2026, 4, '2026-09-30', 'Texas', 'Houston', 'HOU', 5000, 4000, 300, 70000, 900, 200, 90, 30000, 5900, 4200, 390, 100000, 0, 'p.xlsx'),
      (2026, 4, '2026-09-30', 'Texas', 'Dallas', 'DAL', 4000, 3000, 200, 60000, 800, 100, 80, 31000, 4800, 3100, 280, 91000, 0, 'p.xlsx'),
      (2026, 4, '2026-09-30', '', 'Total', 'ALL', 170000, 150000, 12000, 838447, 50000, 18000, 9000, 1644909, 220000, 168000, 21000, 2483356, 0, 'p.xlsx');

    CREATE TABLE uscis_family_awaiting_visa (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, as_of TEXT NOT NULL, country TEXT NOT NULL,
      category TEXT NOT NULL, count INTEGER NOT NULL, source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, country, category));
    INSERT INTO uscis_family_awaiting_visa VALUES
      (2026, 4, '2026-09-30', 'Mexico', 'F4', 200000, 'w.xlsx'),
      (2026, 4, '2026-09-30', 'India', 'F4', 60000, 'w.xlsx'),
      (2026, 4, '2026-09-30', 'TOTAL', 'F4', 260000, 'w.xlsx'),
      (2026, 4, '2026-09-30', 'Mexico', 'TOTAL', 200000, 'w.xlsx'),
      (2026, 3, '2026-06-30', 'Mexico', 'F4', 269201, 'v.xlsx');

    CREATE TABLE uscis_i140_class_country (as_of TEXT NOT NULL, country TEXT NOT NULL, preference TEXT NOT NULL, measure TEXT NOT NULL,
      fy INTEGER NOT NULL, count INTEGER NOT NULL, source_file TEXT NOT NULL, PRIMARY KEY (as_of, country, preference, measure, fy));
    INSERT INTO uscis_i140_class_country VALUES
      ('2026-Q1', 'All Countries', 'ALL', 'total', 2025, 140000, 'c.xlsx'),
      ('2026-Q1', 'India', 'EB2', 'pending', 2025, 20000, 'c.xlsx'),
      ('2026-Q1', 'India', 'EB2', 'approved_NIW', 2025, 3000, 'c.xlsx'),
      ('2025-Q4', 'All Countries', 'ALL', 'total', 2025, 120000, 'b.xlsx'),
      ('2025-Q4', 'India', 'EB2', 'pending', 2025, 25000, 'b.xlsx');

    CREATE TABLE i485_inventory (as_of TEXT NOT NULL, country TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL,
      pd_year TEXT NOT NULL, pd_month INTEGER NOT NULL, count INTEGER NOT NULL, suppressed INTEGER NOT NULL,
      PRIMARY KEY (as_of, country, category, status, pd_year, pd_month));
    INSERT INTO i485_inventory VALUES
      ('2026-11-09', 'India', 'EB2', 'awaiting', '2014', 2, 900, 0),
      ('2026-11-09', 'India', 'EB2', 'awaiting', '2014', 3, 0, 1),
      ('2026-11-09', 'India', 'EB2', 'available', 'prior', 11, 13, 0),
      ('2026-11-09', 'Rest of the World', 'EW3', 'available', '2021', 12, 0, 1),
      ('2026-10-05', 'India', 'EB2', 'awaiting', '2014', 2, 950, 0);
    CREATE TABLE uscis_asylum_office_months (month TEXT NOT NULL, office TEXT NOT NULL,
      received INTEGER, reopened INTEGER, interviews_scheduled INTEGER, interviews_conducted INTEGER, no_shows INTEGER, rescheduled_by_applicant INTEGER, rescheduled_by_uscis INTEGER, completed INTEGER, approved INTEGER, denied INTEGER, referred INTEGER, referred_late INTEGER, referred_uninterviewed INTEGER, dismissed INTEGER, closed_no_show INTEGER, revoked INTEGER, denied_or_referred INTEGER, closed_or_dismissed INTEGER, pending INTEGER,
      source_file TEXT NOT NULL, PRIMARY KEY (month, office));
    INSERT INTO uscis_asylum_office_months (month, office, received, completed, approved, pending, source_file) VALUES
      ('2024-11', 'Boston', 1170, 327, 40, 45962, 'a.xlsx'),
      ('2024-12', 'Boston', 1165, 232, NULL, 46895, 'a.xlsx');
    CREATE TABLE uscis_fear_office_months (month TEXT NOT NULL, screening TEXT NOT NULL, office TEXT NOT NULL,
      received INTEGER, interviews INTEGER, decisions INTEGER, established INTEGER, not_established INTEGER, closed INTEGER,
      source_file TEXT NOT NULL, PRIMARY KEY (month, screening, office));
    INSERT INTO uscis_fear_office_months VALUES
      ('2019-09', 'credible', 'Houston', 3100, 2400, 2700, 2100, 300, 300, 'f.pdf'),
      ('2024-12', 'reasonable', 'Boston', 40, 30, NULL, 12, 9, 5, 'f.xlsx');
    CREATE TABLE uscis_i407_offices (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, place TEXT NOT NULL,
      office TEXT NOT NULL, code TEXT NOT NULL, processed INTEGER, source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, code, office));
    INSERT INTO uscis_i407_offices VALUES (2018, 2, '2018-03-31', 'China', 'Beijing', 'BEI', 108, 'i.csv'),
      (2018, 2, '2018-03-31', 'Germany', 'Frankfurt', 'FKG', NULL, 'i.csv');
    CREATE TABLE uscis_i140_places (fy INTEGER NOT NULL, first_quarter INTEGER NOT NULL, last_quarter INTEGER NOT NULL,
      period_end TEXT NOT NULL, measure TEXT NOT NULL, place_kind TEXT NOT NULL, place TEXT NOT NULL, category TEXT NOT NULL,
      count INTEGER, source_file TEXT NOT NULL, PRIMARY KEY (fy, first_quarter, last_quarter, measure, place_kind, place, category));
    INSERT INTO uscis_i140_places VALUES (2023, 2, 2, '2023-03-31', 'received', 'country', 'INDIA', 'E21', 10028, 'p.csv'),
      (2023, 2, 2, '2023-03-31', 'received', 'country', 'CHINA', 'E11', 1435, 'p.csv'),
      (2022, 1, 4, '2022-09-30', 'approved', 'state', 'Texas', 'E13', 1365, 's.csv');
    CREATE TABLE uscis_eb_awaiting_visa (as_of TEXT NOT NULL, country TEXT NOT NULL, category TEXT NOT NULL, count INTEGER NOT NULL,
      source_file TEXT NOT NULL, PRIMARY KEY (as_of, country, category));
    INSERT INTO uscis_eb_awaiting_visa VALUES
      ('2026-06', 'India', 'EB2', 400000, 'e.xlsx'),
      ('2026-06', 'India', 'EB3', 140000, 'e.xlsx'),
      ('2026-06', 'China', 'EB2', 60000, 'e.xlsx'),
      ('2026-06', 'TOTAL', 'EB2', 460000, 'e.xlsx'),
      ('2026-06', 'India', 'TOTAL', 540000, 'e.xlsx'),
      ('2026-03', 'India', 'EB2', 390000, 'd.xlsx');

    CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER);
    INSERT INTO perm_docs VALUES ('uscis_sample_premium', '{"floor":100,"forms":[
      {"form":"I-140","periods":[{"days":15,"watched":200,"acted":190}],"decided_in":{"days":7}},
      {"form":"I-765","periods":[{"days":30,"watched":99,"acted":99}],"decided_in":{"days":null}}]}', 0);
    INSERT INTO perm_docs VALUES ('uscis_sample_months', '{"as_of":"2026-12-20","groups":[],"by_month":{
      "2026-10":{"I-485":{"counted":200,"groups":{"waiting":{"share":0.4},"rfe":{"share":0.05}}},"_whole":1},
      "2026-12":{"I-485":{"counted":9,"groups":{"waiting":{"share":1}}}}}}', 0);
    INSERT INTO perm_docs VALUES ('nvc_timeframes', '{"readings":[
      {"asOf":"2026-10-26","createdThrough":"2026-10-17","reviewedThrough":"2026-08-18","creationLagDays":9,"reviewLagDays":69},
      {"asOf":"2026-10-19","createdThrough":"2026-10-10","reviewedThrough":"2026-08-11","creationLagDays":9,"reviewLagDays":69}]}', 0);
    INSERT INTO perm_docs VALUES ('ohss_yearbook', '{"fy":2024,"greenCards":{"years":[2023,2024],"total":[1172910,1364090],"countries":[{"name":"India","values":[78070,66800]}]},"citizens":{"years":[2023,2024],"total":[878460,818570],"countries":[{"name":"India","values":[59050,49700]}]},"classesByCountry":{"names":[],"countries":{"India":[34090,9660,18800,30,3710,520]}},"states":[{"state":"California","fy":2024,"greenCards":200000,"adjustments":120000,"newArrivals":80000,"naturalizations":150000,"refugees":2000,"asylees":5000}],"history":[{"fy":2024,"greenCards":1364090,"citizens":818570}]}', 0);
    INSERT INTO perm_docs VALUES ('uscis_annual_report', '{"fear":[{"fy":2024,"credibleReferred":182000,"credibleCompleted":202200,"reasonableReferred":15400,"reasonableCompleted":14900}],"online":[{"fy":2024,"forms":6036600,"fees":524600,"total":6561200}]}', 0);
    INSERT INTO perm_docs VALUES ('uscis_siv', '{"years":[{"fy":2023,"afghan":{"filed":1104,"approved":1490,"denied":331,"closed":20,"revoked":26,"visas":6660,"familyVisas":20108},"iraqi":{"filed":49,"approved":22,"denied":66,"closed":2,"revoked":3,"visas":62,"familyVisas":167}}]}', 0);
    INSERT INTO perm_docs VALUES ('dol_aewr', '{"periods":[{"from":"2024-01-01","to":"2024-12-15","kind":"single","rates":{"Alabama":[14.68]}},{"from":"2026-08-03","to":null,"kind":"skill","rates":{"Alabama":[10.61,14.8,11.85,16.04]}}]}', 0);
    INSERT INTO perm_docs VALUES ('uscis_h1b_annual', '{"petitions":[{"fy":2025,"filed":456725,"approved":328185}],"characteristics":[{"fy":2025,"approved":406348,"country":[["India",284106]],"education":[["Bachelor\'\'s",123824]],"occupation":[["Computer-related",252088]],"age":[["25-29",83537]],"pay":{"all":133000}}]}', 0);
    INSERT INTO perm_docs VALUES ('layoff_two_years', '{"from":"2024-10-01","through":"2026-09-30","windowDays":730,"areas":[{"key":"CA","kind":"state","label":"CA","applications":30,"within":9,"companies":2,"rows":[["acme","Acme",20,8,2,120,"2025-01-06","2025-03-10"],[null,"Beta Works",10,1,1,null,"2025-02","2025-02"]]}]}', 0);
    INSERT INTO perm_docs VALUES ('layoff_disclosures', '{"newestFy":2026,"newestThrough":"2026-06-30","years":[{"fy":2026,"cases":100,"answered":90,"yes":10,"from":"2025-10-01","through":"2026-06-30","yesOutcomes":{"certified":7,"denied":1,"withdrawn":2},"noOutcomes":{"certified":70,"denied":4,"withdrawn":6}}],"employers":[{"slug":"acme","name":"Acme","yes":8,"answered":20,"certified":6},{"slug":null,"name":"Beta Works","yes":2,"answered":2,"certified":1}],"jobs":[],"topByYear":{}}', 0);
    INSERT INTO perm_docs VALUES ('dol_selected_statistics', '{"lca":{"years":[{"program":"lca","fy":2026,"asOf":"2026-09-30","received":{"year":20754},"certified":{"year":15686},"denied":{"year":1232},"withdrawn":{"year":3749},"positionsCertified":{"year":266330},"timelyPct":{"year":50.3}}]},"h2a":{"years":[{"program":"h2a","fy":2026,"asOf":"2026-09-30","received":{"year":20754},"certified":{"year":15686},"denied":{"year":1232},"withdrawn":{"year":3749},"positionsCertified":{"year":266330},"timelyPct":{"year":50.3}}]},"h2b":{"years":[{"program":"h2b","fy":2026,"asOf":"2026-09-30","received":{"year":20754},"certified":{"year":15686},"denied":{"year":1232},"withdrawn":{"year":3749},"positionsCertified":{"year":266330},"timelyPct":{"year":50.3}}]},"cw1":{"years":[{"program":"cw1","fy":2026,"asOf":"2026-09-30","received":{"year":20754},"certified":{"year":15686},"denied":{"year":1232},"withdrawn":{"year":3749},"positionsCertified":{"year":266330}}]}}', 0);

    CREATE TABLE uscis_i129_rfe (fy INTEGER NOT NULL, month INTEGER NOT NULL, visa TEXT NOT NULL, received INTEGER, approved INTEGER,
      denied INTEGER, completions INTEGER, pending INTEGER, rfe_completions INTEGER, rfe_approved INTEGER, source_file TEXT NOT NULL,
      PRIMARY KEY (fy, month, visa));
    INSERT INTO uscis_i129_rfe VALUES
      (2026, 12, 'h1b', 30000, 28000, 1000, 29000, 50000, 2900, 2300, 'r.xlsx'),
      (2026, 1, 'h1b', 31000, 27000, 1200, 28200, 52000, 3100, 2500, 'r.xlsx'),
      (2026, 12, 'tn', 1207, 1029, 71, 1100, 1821, 168, 109, 'r.xlsx'),
      (2026, 12, 'o', 900, 850, 0, 0, 1000, 0, 0, 'r.xlsx');

    CREATE TABLE uscis_i765_categories (fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL, code TEXT NOT NULL,
      description TEXT NOT NULL, discretion TEXT, initial_received INTEGER, initial_approved INTEGER, initial_denied INTEGER,
      initial_pending INTEGER, renewal_received INTEGER, renewal_approved INTEGER, renewal_denied INTEGER, renewal_pending INTEGER,
      replacement_received INTEGER, replacement_approved INTEGER, replacement_denied INTEGER, replacement_pending INTEGER,
      not_requested_received INTEGER, not_requested_approved INTEGER, not_requested_denied INTEGER, not_requested_pending INTEGER,
      all_received INTEGER, all_approved INTEGER, all_denied INTEGER, all_pending INTEGER, suppressed INTEGER NOT NULL DEFAULT 0,
      source_file TEXT NOT NULL, PRIMARY KEY (fy, quarter, code));
    INSERT INTO uscis_i765_categories VALUES
      (2026, 3, '2026-06-30', 'C09', 'PENDING ADJUSTMENT OF STATUS', 'discretionary', 90000, 80000, 2000, 300000, 50000, 45000, 500, 90000, 1000, 900, 10, 200, 5, 5, 0, 10, 141005, 125905, 2510, 390210, 0, 'x.xlsx'),
      (2026, 3, '2026-06-30', 'C26', 'H-4 SPOUSE', 'discretionary', 20000, 18000, 300, 30000, 9000, 8500, 50, 5000, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 29000, 26500, 350, 35000, 2, 'x.xlsx'),
      (2026, 2, '2026-03-31', 'C09', 'PENDING ADJUSTMENT OF STATUS', 'discretionary', 85000, 79000, 1900, 290000, 48000, 44000, 450, 88000, 900, 800, 10, 190, 4, 4, 0, 9, 133904, 123804, 2360, 378199, 0, 'x.xlsx'),
      (2026, 3, '2026-06-30', 'ALL', 'All eligibility categories', NULL, 900000, 800000, 20000, 2000000, 300000, 280000, 3000, 400000, 9000, 8000, 100, 2000, 50, 50, 0, 100, 1209050, 1088050, 23100, 2402100, 0, 'x.xlsx');

    CREATE TABLE perm_recruitment_months (month TEXT PRIMARY KEY, cases INTEGER NOT NULL, certified INTEGER NOT NULL,
      denied INTEGER NOT NULL, withdrawn INTEGER NOT NULL, to_filing_p25 INTEGER, to_filing_p50 INTEGER, to_filing_p75 INTEGER,
      to_decision_p50 INTEGER);
    INSERT INTO perm_recruitment_months VALUES
      ('2024-10', 9000, 8500, 300, 200, 90, 120, 160, 480), ('2024-11', 8000, 7600, 250, 150, 92, 124, 163, 470);

    CREATE TABLE uscis_chart_months (month TEXT NOT NULL, filing TEXT NOT NULL, fy INTEGER NOT NULL, chart TEXT NOT NULL,
      read_on TEXT NOT NULL, PRIMARY KEY (month, filing));
    INSERT INTO uscis_chart_months VALUES
      ('2026-10', 'employment', 2027, 'filing', '2026-10-31'), ('2026-10', 'family', 2027, 'filing', '2026-10-31'),
      ('2026-12', 'employment', 2027, 'final', '2026-12-23'), ('2026-12', 'family', 2027, 'filing', '2026-12-23');

    CREATE TABLE ice_detention_months (month TEXT PRIMARY KEY, fy INTEGER NOT NULL, adp INTEGER NOT NULL, adp_ice INTEGER,
      adp_cbp INTEGER, adp_convicted INTEGER, adp_pending INTEGER, adp_other INTEGER, alos REAL, alos_ice REAL, alos_cbp REAL,
      partial INTEGER NOT NULL);
    INSERT INTO ice_detention_months VALUES
      ('2026-06', 2026, 59425, 52575, 6850, 18292, 19346, 21786, 48.3, 44.6, 77.9, 0),
      ('2026-07', 2026, 65634, 58913, 6722, 19298, 20245, 26091, 35.3, 33.3, 59.5, 1),
      ('2025-06', 2025, 56000, 45000, 11000, 17000, 18000, 21000, 45.0, 42.0, 60.0, 0);

    CREATE TABLE ice_facilities (name TEXT NOT NULL, state TEXT NOT NULL, fy INTEGER NOT NULL, city TEXT, aor TEXT, type TEXT,
      holds TEXT, adp REAL NOT NULL, alos REAL, PRIMARY KEY (name, state));
    INSERT INTO ice_facilities VALUES
      ('ADAMS COUNTY CORRECTIONAL CENTER', 'MS', 2026, 'Natchez', 'NOL', 'DIGSA', 'Male', 1878.3, 34.6),
      ('ADELANTO ICE PROCESSING CENTER', 'CA', 2026, 'Adelanto', 'LOS', 'CDF', 'Male', 1686.3, 51.9),
      ('ANCHORAGE CORRECTIONAL COMPLEX', 'AK', 2026, 'Anchorage', 'SEA', 'USMS IGA', 'Male', 2.2, 4.8);

    CREATE TABLE border_wait_now (crossing TEXT NOT NULL, lane TEXT NOT NULL, status TEXT NOT NULL, minutes INTEGER,
      lanes_open INTEGER, read_at TEXT, counted_at TEXT, PRIMARY KEY (crossing, lane));
    INSERT INTO border_wait_now VALUES
      ('san-ysidro', 'car', 'open', 45, 8, '2026-11-24T08', '2026-11-24T08'),
      ('peace-arch', 'car', 'closed', NULL, NULL, '2026-11-24T01', NULL),
      ('peace-arch', 'walk', 'unlisted', NULL, NULL, NULL, NULL);
    CREATE TABLE border_wait_hours (crossing TEXT NOT NULL, lane TEXT NOT NULL, weekday INTEGER NOT NULL, hour INTEGER NOT NULL,
      readings INTEGER NOT NULL, minutes_total INTEGER NOT NULL, first_day TEXT NOT NULL, PRIMARY KEY (crossing, lane, weekday, hour));
    INSERT INTO border_wait_hours VALUES ('san-ysidro', 'car', 2, 8, 3, 100, '2026-11-01'), ('peace-arch', 'car', 0, 17, 2, 20, '2026-11-01');

    CREATE TABLE cbp_encounters (month TEXT NOT NULL, region TEXT NOT NULL, state TEXT NOT NULL, demographic TEXT NOT NULL,
      citizenship TEXT NOT NULL, authority TEXT NOT NULL, fy INTEGER NOT NULL, encounters INTEGER NOT NULL,
      PRIMARY KEY (month, region, state, demographic, citizenship, authority));
    INSERT INTO cbp_encounters VALUES
      ('2026-11', 'Southwest Land Border', 'TX', 'Single Adults', 'MEXICO', 'Title 8', 2027, 4200),
      ('2026-11', 'Northern Land Border', 'WA', 'FMUA', 'CANADA', 'Title 8', 2027, 35),
      ('2026-10', 'Other', 'FL', 'UAC', 'GUATEMALA', 'Title 8', 2027, 12);

    CREATE TABLE airport_wait_days (airport TEXT NOT NULL, terminal TEXT NOT NULL, day TEXT NOT NULL,
      terminal_name TEXT NOT NULL, flights INTEGER NOT NULL, passengers INTEGER NOT NULL, non_pax INTEGER NOT NULL,
      non_sum INTEGER NOT NULL, non_max INTEGER NOT NULL, us_pax INTEGER NOT NULL, us_sum INTEGER NOT NULL,
      PRIMARY KEY (airport, terminal, day));
    INSERT INTO airport_wait_days VALUES
      ('JFK', 'A471', '2026-12-27', 'Terminal 4 (IAT)', 30, 900, 600, 19800, 61, 300, 3000),
      ('JFK', 'A477', '2026-12-26', 'Terminal 1', 12, 300, 200, 4000, 40, 100, 600),
      ('SFO', 'A281', '2026-12-27', 'Terminal G', 8, 150, 0, 0, 0, 150, 900);

    CREATE TABLE eoir_appeal_counts (fy_filed INTEGER, fy_decided INTEGER, kind TEXT NOT NULL, filed_by TEXT NOT NULL,
      custody TEXT NOT NULL, outcome TEXT NOT NULL, decision TEXT, nationality TEXT, appeals INTEGER NOT NULL);
    INSERT INTO eoir_appeal_counts VALUES
      (2026, NULL, 'removal', 'person', 'not_detained', 'waiting', NULL, 'MEXICO', 21000),
      (2026, NULL, 'bond', 'person', 'detained', 'waiting', NULL, NULL, 3),
      (2025, 2026, 'removal', 'government', 'not_detained', 'remanded', 'Remand', 'MEXICO', 1),
      (2024, 2026, 'removal', 'person', 'detained', 'ended', 'Termination', 'HAITI', 40),
      (1984, 1986, 'removal', 'person', 'unknown', 'other', 'Dismiss Soriano', 'CUBA', 7);

    CREATE TABLE reported_steps (row_id TEXT PRIMARY KEY, case_id TEXT, step TEXT, form TEXT, started TEXT, finished TEXT, days INTEGER,
      premium TEXT, kind TEXT, category_code TEXT, country TEXT, status_held TEXT, office_name TEXT, center TEXT, post_name TEXT, found_in TEXT);
    INSERT INTO reported_steps VALUES
      ('a:i485-gc', 'a', 'i485-gc', 'I-485', '2026-01-05', '2026-04-15', 100, NULL, 'employment', 'eb2', 'India', 'H1B', 'San Jose, California', NULL, NULL, 'Telegram'),
      ('b:i485-gc', 'b', 'i485-gc', 'I-485', '2026-01-05', '2026-05-05', 120, NULL, 'employment', 'eb2', 'India', NULL, 'San Jose, California', NULL, NULL, 'Reddit'),
      ('c:i485-gc', 'c', 'i485-gc', 'I-485', '2026-01-05', '2026-05-25', 140, NULL, 'employment', 'eb3', NULL, NULL, 'San Jose, California', NULL, NULL, 'Reddit'),
      ('d:i485-gc', 'd', 'i485-gc', 'I-485', '2026-01-05', '2026-06-15', 161, NULL, 'employment', 'eb3', NULL, NULL, 'San Jose, California', NULL, NULL, 'Telegram'),
      ('e:i485-gc', 'e', 'i485-gc', 'I-485', '2026-01-05', '2026-07-24', 200, NULL, 'employment', 'eb3', NULL, NULL, 'San Jose, California', NULL, NULL, 'Telegram'),
      ('f:i485-gc', 'f', 'i485-gc', 'I-485', '2026-01-05', '2026-11-01', 300, NULL, 'family', 'family-ir', 'Mexico', NULL, 'San Jose, California', NULL, NULL, 'Telegram'),
      ('g:i485-gc', 'g', 'i485-gc', 'I-485', '2026-01-05', '2026-01-15', 10, NULL, 'employment', 'eb1a', 'China', NULL, 'Houston, Texas', NULL, NULL, 'Reddit'),
      ('g:i140', 'g', 'i140', 'I-140', '2025-12-01', '2025-12-15', 14, 'premium', 'employment', 'eb1a', 'China', NULL, 'Houston, Texas', 'TSC', NULL, 'Reddit'),
      ('h:consular-visa', 'h', 'consular-visa', 'DS-260', '2026-03-02', '2026-03-09', 7, NULL, 'employment', 'eb2', 'India', NULL, NULL, NULL, 'Mumbai', 'Community sheet');

    CREATE TABLE reported_updates (row_id TEXT PRIMARY KEY, case_id TEXT, on_day TEXT, form TEXT, sort TEXT, code TEXT, kind TEXT, category_code TEXT,
      country TEXT, status_held TEXT, office_name TEXT, center TEXT, post_name TEXT, found_in TEXT, filed TEXT, days_in INTEGER, stage TEXT, nth INTEGER,
      gap INTEGER, next_step TEXT, next_days INTEGER, next_code TEXT, next_code_days INTEGER, to_approval INTEGER);
    INSERT INTO reported_updates VALUES
      ('a:1', 'a', '2026-02-10', 'I-485', 'silent', NULL, 'employment', 'eb2', 'India', NULL, 'San Jose, California', NULL, NULL, 'Telegram',
       '2026-01-05', 36, 'filed', 1, NULL, 'approved', 64, 'FTA0', 8, 64),
      ('a:2', 'a', '2026-02-18', 'I-485', 'code', 'FTA0', 'employment', 'eb2', 'India', NULL, 'San Jose, California', NULL, NULL, 'Telegram',
       '2026-01-05', 44, 'filed', 2, 8, 'approved', 56, NULL, NULL, 56);

    CREATE TABLE reported_cases (case_id TEXT PRIMARY KEY, h1b_filed TEXT, h1b_rfe_issued TEXT, h1b_rfe_answered TEXT, h1b_decided TEXT, lca_certified TEXT,
      pwd_filed TEXT, pwd_issued TEXT, i130_receipt TEXT, i130_decided TEXT, nvc_case TEXT, perm_filed TEXT, perm_audit TEXT, perm_rfi TEXT, perm_rfi_answered TEXT,
      perm_decided TEXT, priority_date TEXT, i140_receipt TEXT, i140_premium_on TEXT, i140_rfe_issued TEXT, i140_rfe_answered TEXT, i140_decided TEXT,
      i485_receipt TEXT, biometrics TEXT, ead TEXT, ap TEXT, i485_rfe_issued TEXT, i485_rfe_answered TEXT, transfer TEXT, interview_scheduled TEXT, interview TEXT,
      i485_decided TEXT, card TEXT, nvc_complete TEXT, consular_scheduled TEXT, consular_interview TEXT, visa_issued TEXT, consular_admin_processing TEXT,
      consular_documents_sent TEXT, passport_returned TEXT, us_entry TEXT, h4_filed TEXT, h4_approved TEXT,
      h4_ead_filed TEXT, h4_ead_approved TEXT, i485j_filed TEXT, i485j_approved TEXT, opt_filed TEXT, opt_approved TEXT, opt_card TEXT, stem_filed TEXT,
      stem_approved TEXT, stem_card TEXT, i539_filed TEXT, i539_approved TEXT, category TEXT, center TEXT, i140_decision TEXT, i485_decision TEXT,
      consular_outcome TEXT, premium TEXT, i140_rfe TEXT, visa_available INTEGER, nonimmigrant_status TEXT, as_of TEXT, listed INTEGER, kind TEXT,
      i140_noid_issued TEXT, i485_noid_issued TEXT, card_made TEXT, ead_round TEXT, h4_ead_round TEXT, i765_rfe_issued TEXT, i765_rfe_answered TEXT,
      n400_rfe_issued TEXT, n400_rfe_answered TEXT, i751_rfe_issued TEXT, i129f_rfe_answered TEXT,
      category_code TEXT, country TEXT, office_name TEXT, post_name TEXT, found_in TEXT, updates_n INTEGER, silent_n INTEGER, last_update TEXT);
    INSERT INTO reported_cases (case_id, i485_receipt, i485_decided, priority_date, i485_decision, premium, visa_available, nonimmigrant_status, as_of, listed, kind,
      category_code, country, office_name, post_name, found_in) VALUES
      ('a', '2026-01-05', '2026-04-15', '2022-03', 'approved', 'with filing', 1, 'H1B', '2026-04-15', 1, 'employment', 'eb2', 'India', 'San Jose, California', NULL, 'Telegram'),
      ('h', NULL, NULL, '2021-08-02', NULL, 'none', NULL, NULL, '2026-03-09', 1, 'employment', 'eb2', 'India', NULL, 'Mumbai', 'Community sheet'),
      ('own', '2026-02-01', '2026-08-01', NULL, 'approved', NULL, NULL, NULL, '2026-08-01', 0, 'employment', 'eb3', NULL, 'Houston, Texas', NULL, '');
    INSERT INTO reported_cases (case_id, nvc_complete, consular_scheduled, consular_interview, visa_issued, consular_outcome, as_of, listed, kind, category_code, country, post_name, found_in) VALUES
      ('m1', '2026-01-10', '2026-02-01', '2026-03-11', '2026-03-20', 'issued', '2026-03-20', 1, 'family', 'family-ir', 'India', 'Mumbai', 'Community sheet'),
      ('m2', '2026-01-10', NULL, '2026-04-10', NULL, '221g', '2026-04-10', 1, 'employment', 'eb3', 'India', 'Mumbai', 'Reddit'),
      ('m3', '2026-02', NULL, '2026-04-20', NULL, 'refused', '2026-04-20', 1, 'family', 'family-f2a', NULL, NULL, 'Discord'),
      ('ownpost', '2026-01-10', NULL, '2026-05-01', '2026-05-09', 'issued', '2026-05-09', 0, 'family', 'family-ir', NULL, 'Mumbai', '');
    UPDATE reported_cases SET consular_admin_processing = '2026-03-11', consular_documents_sent = '2026-03-12', passport_returned = '2026-03-25', us_entry = '2026-04-02'
      WHERE case_id = 'm1';
    UPDATE reported_cases SET consular_admin_processing = '2026-05-01' WHERE case_id = 'ownpost';
  `);
  // listed_timelines: scripts/lib_listed_timelines.py, with the columns Convex sends (convex/lib/listedRows.ts).
  db.exec(`CREATE TABLE listed_timelines (${LISTED_COLUMNS.map(([n, k]) => `${n} ${k}`).join(", ")})`);
  for (const r of listedSearchRows(LISTED_ROWS)) {
    db.prepare(`INSERT INTO listed_timelines (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`).run(...Object.values(r));
  }
}
