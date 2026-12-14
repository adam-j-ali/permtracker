/**
 * The record lists' test tables, in the shape their scripts write them (perm_entities: scripts/db_migrate_public.py;
 * h1b_employer_ranks: scripts/build_h1b_ranks.py; uscis_h1b_employers: scripts/ingest_uscis_h1b_hub.py;
 * employer_page_map and employer_other_index: scripts/build_employer_map.py; h1b_lottery_employers:
 * scripts/ingest_h1b_lottery_foia.py; cap_exempt_employers: scripts/build_cap_exempt.py; sevp_top_employers:
 * scripts/ingest_sevp_top_employers.py; visa_bulletins: scripts/ingest_visa_bulletin.py), from a few rows worked out by
 * hand below.
 */

import type { DatabaseSync } from "node:sqlite";

export function makeRecords(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE perm_entities (kind TEXT NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL, merge_key TEXT, rank INTEGER NOT NULL,
      total INTEGER NOT NULL, certified INTEGER, denied INTEGER, median_days REAL, median_annual_wage REAL, state TEXT,
      code TEXT, recent_12m INTEGER, PRIMARY KEY (kind, slug));
    INSERT INTO perm_entities VALUES
      ('employer', 'acme-corp', 'Acme Corp', NULL, 1, 1200, 1100, 20, 400, 150000, NULL, NULL, 300),
      ('employer', 'acme-labs-inc', 'Acme Labs, Inc.', NULL, 2, 40, 30, 5, 250, 98000, NULL, NULL, 12),
      ('employer', 'zenith-health', 'Zenith Health', NULL, 3, 9, 8, 1, NULL, 61000, NULL, NULL, 0),
      ('employer', 'solo-cafe', 'Solo Cafe', NULL, 4, 1, 1, 0, 200, NULL, NULL, NULL, NULL),
      ('attorney', 'acme-law', 'Acme Law LLP', NULL, 1, 500, 450, 10, 300, 120000, 'CA', NULL, 50);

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
      ('acme-corp', 'acme-corp', 'employer', 'acme'),
      ('acme-corporation', 'acme-corp', 'employer', 'acme'),
      ('zenith-health', 'zenith-health', 'employer', 'zenith');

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

    CREATE TABLE perm_live_only_index (slug TEXT PRIMARY KEY, name TEXT NOT NULL, cases INTEGER NOT NULL, first_filed TEXT,
      rank INTEGER NOT NULL, last_changed TEXT);
    INSERT INTO perm_live_only_index VALUES ('new-lab-llc', 'New Lab LLC', 2, '2026-01-01', 1, '2026-02-01');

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

    CREATE TABLE cap_exempt_employers (slug TEXT PRIMARY KEY, kind TEXT, requests INTEGER NOT NULL, answered INTEGER NOT NULL);
    INSERT INTO cap_exempt_employers VALUES
      ('zenith-health', 'affiliated', 9, 10),
      ('apex-data-inc', 'research', 18, 20),
      ('new-lab-llc', 'research', 2, 2),
      ('state-university', 'higher-ed', 1200, 1210);

    CREATE TABLE sevp_top_employers (year INTEGER NOT NULL, list TEXT NOT NULL, rank INTEGER NOT NULL, employer TEXT NOT NULL,
      total INTEGER NOT NULL, opt INTEGER, stem_opt INTEGER, cpt INTEGER, source_file TEXT NOT NULL, PRIMARY KEY (year, list, rank));
    INSERT INTO sevp_top_employers VALUES
      (2024, 'opt', 1, 'Amazon', 10000, 5000, 6000, NULL, 'a.pdf'),
      (2024, 'opt', 2, 'Acme', 900, 600, 400, NULL, 'a.pdf'),
      (2024, 'cpt', 1, 'Amazon', 3000, NULL, NULL, 3000, 'b.pdf'),
      (2019, 'opt', 1, 'Amazon', 7000, 4000, 3500, NULL, 'c.pdf');

    CREATE TABLE visa_bulletins (bulletin_month TEXT PRIMARY KEY, source_url TEXT, archived_at TEXT, final_action TEXT,
      dates_for_filing TEXT, computed_at INTEGER NOT NULL, family_final_action TEXT, family_dates_for_filing TEXT);
    INSERT INTO visa_bulletins VALUES
      ('2026-11', NULL, NULL, '{"EB2": {"india": "01OCT13", "worldwide": "C"}, "EB3": {"india": "U"}}',
        '{"EB2": {"india": "15JAN15"}}', 0, '{"F1": {"mexico": "22SEP08"}}', NULL),
      ('2026-12', NULL, NULL, '{"EB2": {"india": "01NOV13", "worldwide": "C"}, "EB3": {"india": "01JAN14"}}',
        '{"EB2": {"india": "15JAN15"}}', 0, '{"F1": {"mexico": "2OCT91"}}', '{}');
  `);
}
