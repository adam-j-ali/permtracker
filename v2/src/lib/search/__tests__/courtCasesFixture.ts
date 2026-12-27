/**
 * The court case file's test tables, in the shape scripts/lib_eoir_cases.py writes them: decisions numbered oldest first,
 * waiting cases from the soonest hearing, then the ones past from the newest back, then the ones with no day.
 */

import type { DatabaseSync } from "node:sqlite";

import { dayNumber } from "@/lib/time";

/** The day the file is dated. */
export const CASES_AS_OF = "2026-12-01";

/** Each coded value, numbered from 1 in the order of its name (an outcome in EOIR's own order). */
const CODES: Record<string, [string, string | null][]> = {
  court: [["ATL", "ATLANTA, GEORGIA"], ["MIA", "MIAMI, FLORIDA"]],
  judge: [["J1", "GARCIA, MARIA"], ["J2", "SMITH, JOHN"]],
  nationality: [["HO", "HONDURAS"], ["MX", "MEXICO"]],
  custody: [["D", "Detained"], ["N", "Never Detained"]],
  case_type: [["CFR", "Credible Fear Review"], ["RMV", "Removal"]],
  outcome: [["removal", null], ["protection", null], ["relief", null], ["voluntary_departure", null], ["terminated", null], ["other", null], ["none", null]],
  decision: [["CFR V", "Vacate - DHS Decision and Credible Fear"], ["RMV R", "Relief Granted"], ["RMV X", "Remove"]],
};

/** decided, court, judge, nationality, custody, case type, represented, received, hearing, outcome, decision, absentia. */
const DECIDED: [string, string, string, string, string, string, number, string | null, string | null, string, string, number][] = [
  ["2025-09-30", "ATL", "J1", "MX", "N", "RMV", 0, "2020-01-10", "2025-09-30", "removal", "RMV X", 1],
  ["2025-10-01", "ATL", "J2", "HO", "N", "RMV", 1, "2021-03-05", "2025-10-01", "relief", "RMV R", 0],
  ["2026-03-02", "MIA", "J1", "HO", "D", "RMV", 0, "2025-12-20", "2026-02-20", "removal", "RMV X", 0],
  ["2026-03-02", "MIA", "", "MX", "D", "CFR", 0, null, null, "none", "CFR V", 0],
  ["2026-09-30", "ATL", "J1", "HO", "N", "RMV", 1, "2019-06-01", "2027-01-15", "removal", "RMV X", 0],
];

/** hearing, court, judge, nationality, custody, case type, represented, received. */
const WAITING: [string | null, string, string, string, string, string, number, string | null][] = [
  ["2026-12-01", "MIA", "J1", "HO", "N", "RMV", 1, "2024-01-02"],
  ["2027-03-10", "ATL", "J2", "MX", "N", "RMV", 0, "2025-05-06"],
  ["2026-11-20", "MIA", "J2", "HO", "N", "RMV", 0, "2023-07-08"],
  ["2024-02-01", "ATL", "J1", "HO", "N", "RMV", 0, "2022-02-02"],
  [null, "MIA", "", "MX", "D", "RMV", 0, "2026-11-30"],
];

export function makeCaseFile(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE eoir_cases_decided (id INTEGER PRIMARY KEY, decided INTEGER NOT NULL, court INTEGER NOT NULL, judge INTEGER NOT NULL, nationality INTEGER NOT NULL,
      custody INTEGER NOT NULL, case_type INTEGER NOT NULL, represented INTEGER NOT NULL, received INTEGER, hearing INTEGER, outcome INTEGER NOT NULL, decision INTEGER NOT NULL, absentia INTEGER NOT NULL);
    CREATE TABLE eoir_cases_waiting (id INTEGER PRIMARY KEY, hearing INTEGER, court INTEGER NOT NULL, judge INTEGER NOT NULL, nationality INTEGER NOT NULL,
      custody INTEGER NOT NULL, case_type INTEGER NOT NULL, represented INTEGER NOT NULL, received INTEGER);
    CREATE TABLE eoir_case_codes (dim TEXT NOT NULL, id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT, PRIMARY KEY (dim, id)) WITHOUT ROWID;
    CREATE TABLE eoir_case_days (waiting INTEGER NOT NULL, day INTEGER NOT NULL, first_id INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (waiting, day)) WITHOUT ROWID;
    CREATE TABLE eoir_case_file (as_of TEXT NOT NULL, first_fy INTEGER NOT NULL, last_fy INTEGER NOT NULL, decided INTEGER NOT NULL, waiting INTEGER NOT NULL);
  `);
  const code = db.prepare("INSERT INTO eoir_case_codes VALUES (?, ?, ?, ?)");
  for (const [dim, values] of Object.entries(CODES)) {
    if (dim !== "outcome") code.run(dim, 0, "", null);
    values.forEach(([c, name], i) => code.run(dim, i + 1, c, name));
  }
  const id = (dim: string, c: string) => CODES[dim]!.findIndex(([x]) => x === c) + 1;
  const day = (d: string | null) => (d === null ? null : dayNumber(d));
  const coded = ([court, judge, nationality, custody, type]: string[]) =>
    [id("court", court!), id("judge", judge!), id("nationality", nationality!), id("custody", custody!), id("case_type", type!)] as const;
  const decided = db.prepare("INSERT INTO eoir_cases_decided VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const [on, c, j, n, cu, t, rep, received, hearing, outcome, decision, absentia] of DECIDED) {
    decided.run(day(on), ...coded([c, j, n, cu, t]), rep, day(received), day(hearing), id("outcome", outcome), id("decision", decision), absentia);
  }
  const waiting = db.prepare("INSERT INTO eoir_cases_waiting VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const [hearing, c, j, n, cu, t, rep, received] of WAITING) waiting.run(day(hearing), ...coded([c, j, n, cu, t]), rep, day(received));
  db.exec(`
    INSERT INTO eoir_case_days SELECT 0, decided, MIN(id), COUNT(*) FROM eoir_cases_decided GROUP BY decided;
    INSERT INTO eoir_case_days SELECT 1, hearing, MIN(id), COUNT(*) FROM eoir_cases_waiting WHERE hearing IS NOT NULL GROUP BY hearing;
  `);
  db.prepare("INSERT INTO eoir_case_file VALUES (?, 2025, 2026, ?, ?)").run(CASES_AS_OF, DECIDED.length, WAITING.length);
}
