/**
 * The record lists' test tables, in the shape their scripts write them (perm_entities: scripts/db_migrate_public.py;
 * h1b_employer_ranks: scripts/build_h1b_ranks.py; uscis_h1b_employers: scripts/ingest_uscis_h1b_hub.py;
 * employer_page_map: scripts/build_employer_map.py), from a few rows worked out by hand below.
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
  `);
}
