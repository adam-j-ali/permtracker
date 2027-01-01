/**
 * The search tests' cases: a table built to the index contract (SEARCH-DESIGN-2026-12-01.md, "The index contract") and
 * nine cases that cover the overlaps: a case in DOL's file and live, one only live, an older three-part number from the
 * history, a seasonal case with its job posting, and a people's report with no DOL number. Two LCAs live in their own
 * table, and seven USCIS sample receipts in theirs (safe numbers: IOE00000000 and fiscal year 55, which USCIS never
 * issued), made by the builder's own statements (scripts/fixtures/receipts_schema.json).
 */

import type { DatabaseSync } from "node:sqlite";

import { dayNumber } from "@convex/lib/time";

import codes from "../../../../scripts/data/search_codes.json";
import doc from "../../../../scripts/data/search_sort_indexes.json";
import receiptsSchema from "../../../../scripts/fixtures/receipts_schema.json";
import { groupNumber, receiptNumber } from "../receipts";

export const COLUMNS = `program TEXT, case_number TEXT, status TEXT, status_group TEXT, is_final INTEGER, filed_on TEXT,
  decided_on TEXT, decided_seen INTEGER, employer TEXT, employer_slug TEXT, job_title TEXT, soc TEXT, soc_group TEXT,
  state TEXT, city TEXT, wage REAL, wage_unit TEXT, wage_yearly REAL, firm TEXT, firm_slug TEXT, visa_class TEXT,
  form TEXT, category TEXT, country TEXT, sources TEXT, status_from TEXT, detail_from TEXT, updated_at INTEGER,
  office TEXT, center TEXT, post TEXT, premium TEXT, PRIMARY KEY (program, case_number)`;

export type Row = Partial<Record<string, string | number | null>> & { program: string; case_number: string };
export const ROWS: Row[] = [
  { program: "perm", case_number: "G-100-26045-000001", status: "CERTIFIED", status_group: "approved", filed_on: "2026-02-14", decided_on: "2026-09-10", employer: "Acme Corp", employer_slug: "acme-corp", job_title: "Software Engineer", firm: "Fragomen", firm_slug: "fragomen", state: "CA", soc_group: "15-1252", wage_yearly: 150000, sources: "file,live" },
  { program: "perm", case_number: "G-100-26100-000002", status: "ANALYST REVIEW", status_group: "waiting", filed_on: "2026-04-10", employer: "Acme Corp", employer_slug: "acme-corp", job_title: "Data Analyst", state: "CA", sources: "live" },
  { program: "perm", case_number: "G-100-26101-000003", status: "DENIED", status_group: "denied", filed_on: "2026-04-11", decided_on: "2026-11-20", employer: "Beta LLC", employer_slug: "beta-llc", job_title: "Accountant", state: "TX", wage_yearly: 90000, sources: "file" },
  { program: "pwd", case_number: "P-100-26050-000004", status_group: "approved", filed_on: "2026-02-19", decided_on: "2026-08-01", employer: "Acme Corp", employer_slug: "acme-corp", job_title: "Software Engineer", state: "CA", wage_yearly: 140000, sources: "live" },
  { program: "h2a", case_number: "H-300-26070-000005", status_group: "approved", filed_on: "2026-03-11", decided_on: "2026-04-01", employer: "Green Farms", employer_slug: "green-farms", job_title: "Farmworker", state: "GA", wage_yearly: 30000, sources: "file,posting" },
  { program: "report", case_number: "report:42", status_group: "approved", filed_on: "2025-12-01", decided_on: "2026-06-01", sources: "report" },
  { program: "perm", case_number: "A-23043-00641", status_group: "approved", filed_on: "2023-02-12", decided_on: "2023-10-01", employer: "Old Co", employer_slug: "old-co", job_title: "Chemist", state: "NY", wage_yearly: 100000, sources: "file,history" },
  { program: "perm", case_number: "G-100-26200-000009", status_group: "withdrawn", filed_on: "2026-07-19", decided_on: "2026-08-01", employer: "Acme Corp", employer_slug: "acme-corp", job_title: "Designer", sources: "live" },
  { program: "perm", case_number: "G-100-26120-000010", status_group: "approved", filed_on: "2026-04-30", decided_on: "2026-11-30", employer: "Gamma Inc", employer_slug: "gamma-inc", job_title: "Engineer", state: "CA", wage_yearly: 200000, sources: "live" },
];

export const LCA_ROWS: Row[] = [
  { program: "lca", case_number: "I-200-26100-000011", status_group: "approved", filed_on: "2026-04-10", decided_on: "2026-04-17", employer: "Acme Corp", employer_slug: "acme-corp", job_title: "Software Engineer", state: "CA", wage_yearly: 160000, sources: "file" },
  { program: "lca", case_number: "I-200-26150-000012", status_group: "withdrawn", filed_on: "2026-05-30", decided_on: "2026-06-02", employer: "Delta Co", employer_slug: "delta-co", job_title: "Analyst", state: "WA", wage_yearly: 95000, sources: "file" },
];

/**
 * Seven receipts: two forms of online filings in one block, a paper lockbox and a paper day-series filing from one
 * center (EAC, fiscal year 55), and one from another (LIN) with no form and no received month. filed_on is the first
 * day of the month USCIS received it; moved_on the day the sample saw its status last change, none when it hasn't.
 */
export const RECEIPT_ROWS: Row[] = [
  { program: "uscis", case_number: "IOE0000000001", status: "Case Was Received", status_group: "waiting", is_final: 0, filed_on: "2026-04-01", form: "I-765", received_on: "2026-04-09", block: "IOE00000", since_on: "2026-04-10", checked_on: "2026-11-30", sources: "sample" },
  { program: "uscis", case_number: "IOE0000000002", status: "Case Was Approved", status_group: "approved", is_final: 1, filed_on: "2026-03-01", decided_on: "2026-11-20", decided_seen: 1, form: "I-485", received_on: "2026-03-18", block: "IOE00000", moved_on: "2026-11-20", since_on: "2026-11-20", checked_on: "2026-11-30", sources: "sample" },
  { program: "uscis", case_number: "IOE0000000003", status: "Request for Additional Evidence Was Sent", status_group: "waiting", is_final: 0, filed_on: "2026-03-01", form: "I-485", block: "IOE00000", moved_on: "2026-10-02", since_on: "2026-10-02", checked_on: "2026-11-30", sources: "sample" },
  { program: "uscis", case_number: "EAC5590000001", status: "Case Was Denied", status_group: "denied", is_final: 1, filed_on: "2025-12-01", decided_on: "2026-06-15", decided_seen: 1, form: "I-130", block: "EAC559000", moved_on: "2026-06-15", since_on: "2026-06-15", checked_on: "2026-11-29", sources: "sample" },
  { program: "uscis", case_number: "EAC5590100002", status: "Case Was Approved", status_group: "approved", is_final: 1, filed_on: "2025-11-01", form: "I-130", block: "EAC559010", since_on: "2026-01-05", checked_on: "2026-11-29", sources: "sample" },
  { program: "uscis", case_number: "EAC5512300003", status: "Case Was Approved", status_group: "approved", is_final: 1, filed_on: "2025-05-01", decided_on: "2025-07-01", decided_seen: 1, form: "I-129", block: "EAC55123", moved_on: "2025-07-01", since_on: "2025-07-01", checked_on: "2026-11-28", sources: "sample" },
  { program: "uscis", case_number: "LIN5590000007", status: "Case Was Received", status_group: "waiting", is_final: 0, block: "LIN559000", since_on: "2026-11-01", checked_on: "2026-11-30", sources: "sample" },
];

/**
 * The moves DOL's live record logged for some of those cases (scripts/build_case_index.py MOVE_SOURCES): case 02 went
 * to an RFI and back, 03 was denied and 10 certified on Nov 30, the wage request 04 was determined, and one LCA moved.
 */
export const MOVES: { table: "case_search" | "lca_search"; row: [string, string, number, string, string, string] }[] = [
  { table: "case_search", row: ["perm", "G-100-26100-000002", 1, "2026-11-20", "ANALYST REVIEW", "RFI ISSUED"] },
  { table: "case_search", row: ["perm", "G-100-26100-000002", 2, "2026-11-28", "RFI ISSUED", "ANALYST REVIEW"] },
  { table: "case_search", row: ["perm", "G-100-26101-000003", 3, "2026-11-30", "ANALYST REVIEW", "DENIED"] },
  { table: "case_search", row: ["perm", "G-100-26120-000010", 4, "2026-11-30", "ANALYST REVIEW", "CERTIFIED"] },
  { table: "case_search", row: ["pwd", "P-100-26050-000004", 5, "2026-08-01", "IN PROCESS", "DETERMINATION ISSUED"] },
  { table: "lca_search", row: ["lca", "I-200-26100-000011", 6, "2026-04-17", "IN PROCESS", "CERTIFIED"] },
];

/** Rows as the receipts' packed table holds them (scripts/lib_packed_receipts.py pack), with the numbers of their words. */
function packReceipts(db: DatabaseSync, rows: readonly Row[]): void {
  const lists = { status: 32_767, form: 127 };
  for (const [list, reach] of Object.entries(lists)) {
    const words = [...new Set(rows.flatMap((r) => (r[list] ? [String(r[list])] : [])))].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
    const gap = (2 * reach) / (words.length + 1);
    for (const [i, word] of words.entries()) db.prepare("INSERT INTO uscis_receipts_words VALUES (?, ?, ?)").run(list, Math.round(gap * (i + 1)) - reach, word);
  }
  const word = (list: keyof typeof lists) => `(SELECT id FROM uscis_receipts_words WHERE list = '${list}' AND word = ?)`;
  const day = (r: Row, column: string) => (r[column] ? dayNumber(String(r[column])) : null);
  const put = db.prepare(
    `INSERT INTO uscis_receipts_packed (number, status_id, grp, is_final, form_id, block_length, filed, decided, decided_seen, moved, since, checked, received, written) VALUES (?, ${word("status")}, ?, ?, ${word("form")}, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
  );
  for (const r of rows) {
    put.run(
      receiptNumber(String(r.case_number)), r.status ?? null, groupNumber(r.status_group as never), r.is_final!, r.form ?? null, String(r.block).length,
      day(r, "filed_on"), day(r, "decided_on"), r.decided_seen ?? 0, day(r, "moved_on"), day(r, "since_on"), day(r, "checked_on"), day(r, "received_on"),
    );
  }
}

/** Make the index tables and their word tables in `db`, and fill `table` with `rows`. */
export function makeIndex(db: DatabaseSync, fill: { table: "case_search" | "lca_search" | "uscis_receipts"; rows: Row[] }[]): void {
  for (const t of ["case_search", "lca_search"]) {
    db.exec(`CREATE TABLE ${t} (${COLUMNS})`);
    // The two a list of programs and statuses names (plan.ts planByKind), as scripts/build_case_index.py index_ddl makes them:
    // the LCAs, all one program, have none that lead with it.
    for (const d of ["filed", "decided"]) {
      db.exec(t === "lca_search" ? `CREATE INDEX ${t}_grp_${d} ON ${t} (status_group, ${d}_on)` : `CREATE INDEX ${t}_prog_grp_${d} ON ${t} (program, status_group, ${d}_on)`);
    }
    db.exec(`CREATE INDEX ${t}_soc_grp_decided ON ${t} (soc_group, status_group, decided_on) WHERE soc_group IS NOT NULL`);
    // The two a date's range is read through (plan.ts throughDate).
    for (const d of ["filed", "decided"]) db.exec(`CREATE INDEX ${t}_walk_${d} ON ${t} (${d}_on, case_number, program, status_group, state, soc_group, visa_class)`);
    // One country's own dates (plan.ts planCountryWalk): PERM's table alone holds the worker's country.
    if (t === "case_search") {
      for (const d of ["filed", "decided"]) db.exec(`CREATE INDEX ${t}_country_${d} ON ${t} (country, ${d}_on, case_number, program, status_group, state, soc_group, visa_class) WHERE country IS NOT NULL`);
    }
    db.exec(`CREATE VIRTUAL TABLE ${t}_text USING fts5(employer, job_title, firm, employer_slug, content='${t}', detail=none, columnsize=0, prefix='2 3 4 5 6 7 8 9 10')`);
  }
  // The receipts, with their counts kept by the builder's own triggers.
  for (const sql of receiptsSchema.tables) db.exec(sql);
  for (const { table, rows } of fill) {
    if (table === "uscis_receipts") {
      packReceipts(db, rows);
      continue;
    }
    for (const r of rows) {
      const keys = Object.keys(r);
      db.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(
        ...keys.map((k) => r[k] ?? null),
      );
    }
    db.exec(`INSERT INTO ${table}_text(rowid, employer, job_title, firm, employer_slug) SELECT rowid, employer, job_title, firm, employer_slug FROM ${table}`);
  }
  // Each table's cases counted as scripts/build_case_index.py's build_counts fills them (COUNTED_BY).
  for (const t of ["case_search", "lca_search"]) {
    const by = ["program", "status_group", "visa_class"];
    const counted = t === "case_search" ? [...by, "country"] : by;
    db.exec(`CREATE TABLE ${t}_counts (${counted.map((c) => `${c} TEXT NOT NULL`).join(", ")}, n INTEGER NOT NULL, PRIMARY KEY (${counted.join(", ")}))`);
    db.exec(`INSERT INTO ${t}_counts SELECT ${counted.map((c) => `COALESCE(${c}, '')`).join(", ")}, COUNT(*) FROM ${t} GROUP BY ${counted.map((_, i) => i + 1).join(", ")}`);
    // And each case's own few fields by its row id (build_slim), which a search of words is counted and ordered from.
    const coded = (column: "program" | "status_group") =>
      `CASE ${column} ${Object.entries(codes[column]).map(([word, n]) => `WHEN '${word}' THEN ${n}`).join(" ")} END`;
    db.exec(`CREATE TABLE ${t}_statuses (id INTEGER PRIMARY KEY, status TEXT NOT NULL UNIQUE)`);
    db.exec(`INSERT INTO ${t}_statuses (status) SELECT DISTINCT status FROM ${t} WHERE status IS NOT NULL`);
    db.exec(`CREATE TABLE ${t}_slim (id INTEGER PRIMARY KEY, program INTEGER, status_group INTEGER, filed INTEGER, decided INTEGER, state TEXT, soc INTEGER, visa_class TEXT, status INTEGER, wage REAL)`);
    db.exec(`INSERT INTO ${t}_slim SELECT rowid, ${coded("program")}, ${coded("status_group")}, unixepoch(filed_on) / 86400, unixepoch(decided_on) / 86400, state, CAST(replace(soc_group, '-', '') AS INTEGER), visa_class, (SELECT id FROM ${t}_statuses AS s WHERE s.status = ${t}.status), wage_yearly FROM ${t}`);
    if (t === "case_search") {
      db.exec(`ALTER TABLE ${t}_slim ADD COLUMN country TEXT`);
      db.exec(`UPDATE ${t}_slim SET country = (SELECT country FROM ${t} AS c WHERE c.rowid = ${t}_slim.id)`);
    }
    // The daily counts as build_daily fills them: by filing or decision day, and the same columns.
    db.exec(`CREATE TABLE ${t}_daily (lens TEXT NOT NULL, day TEXT NOT NULL, ${by.map((c) => `${c} TEXT NOT NULL`).join(", ")}, n INTEGER NOT NULL, PRIMARY KEY (program, lens, day, ${by.slice(1).join(", ")})) WITHOUT ROWID`);
    for (const [lens, col] of [["filed", "filed_on"], ["decided", "decided_on"]] as const) {
      db.exec(`INSERT INTO ${t}_daily SELECT '${lens}', ${col}, ${by.map((c) => `COALESCE(${c}, '')`).join(", ")}, COUNT(*) FROM ${t} WHERE ${col} IS NOT NULL GROUP BY ${[2, ...by.map((_, k) => k + 3)].join(", ")}`);
    }
    // The moves table as moves_ddl makes it, with the moves of the cases this half holds.
    db.exec(`CREATE TABLE ${t}_moves (program TEXT NOT NULL, case_number TEXT NOT NULL, changed_at INTEGER NOT NULL, day TEXT NOT NULL, from_status TEXT NOT NULL, to_status TEXT NOT NULL, PRIMARY KEY (program, case_number, changed_at)) WITHOUT ROWID`);
    const filled = fill.some((f) => f.table === t);
    for (const m of MOVES) if (filled && m.table === t) db.prepare(`INSERT INTO ${t}_moves VALUES (?, ?, ?, ?, ?, ?)`).run(...m.row);
  }
}

/** The sort indexes as scripts/build_case_index.py --indexes makes them (scripts/data/search_sort_indexes.json), on `table`. */
export function makeSortIndexes(db: DatabaseSync, table: "case_search" | "lca_search" | "uscis_receipts"): void {
  if (table === "uscis_receipts") {
    for (const sql of receiptsSchema.indexes) db.exec(sql);
    return;
  }
  for (const s of [...doc.dol, ...(table === "case_search" ? doc.case_search : [])]) {
    db.exec(`CREATE INDEX ${table}_${s.name} ON ${table} (${s.columns})${s.where ? ` WHERE ${s.where}` : ""}`);
  }
}
