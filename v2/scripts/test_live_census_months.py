#!/usr/bin/env python3
"""The daytime pass recounts the census for the months it checked (Dec 1 2026).

DOL started April 2026 around noon; our 15-minute pass had 48 April cases certified by 2:40 PM while the month page
still said 8, because the census it prints was rebuilt only by the four big passes (the last at 10:40 AM). The whole
census reads every case (1.4 s on production), so the daytime pass recounts only the filing months it just checked,
through the month index, and keeps the stored months it didn't touch. The doc still adds up.

    python3 scripts/test_live_census_months.py
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lib_sqlite_shim import SqliteTurso  # noqa: E402

spec = importlib.util.spec_from_file_location("csd", HERE / "ingest_case_status_direct.py")
csd = importlib.util.module_from_spec(spec)
assert spec.loader
spec.loader.exec_module(csd)

FAILURES: list[str] = []


def check(label: str, cond: bool, detail: str = "") -> None:
    print(f"  {'PASS' if cond else 'FAIL'}  {label}{'' if cond else f': {detail}'}")
    if not cond:
        FAILURES.append(label)


def seeded() -> SqliteTurso:
    db = SqliteTurso()
    db.script(["""CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT,
                   is_final INTEGER, is_disclosed INTEGER, employer_name TEXT, job_title TEXT, submitted_date TEXT,
                   last_checked_at INTEGER, verified INTEGER, source TEXT, fetched_at INTEGER)""",
               "CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)"])
    rows = [(f"G-100-26060-{i:06d}", "2026-03-01", "ANALYST REVIEW", 0) for i in range(5)]
    rows += [(f"G-100-26091-{i:06d}", "2026-04-01", "ANALYST REVIEW", 0) for i in range(10)]
    rows += [(f"G-100-26092-{i:06d}", "2026-04-02", "CERTIFIED", 1) for i in range(2)]
    rows += [("G-100-26000-000001", "", "ANALYST REVIEW", 0)]
    db.conn.executemany("INSERT INTO perm_case_status (case_number, filing_date, current_status, is_final) "
                        "VALUES (?,?,?,?)", rows)
    # DOL's own test records, one of them with no filing day: in no count.
    db.conn.executemany("INSERT INTO perm_case_status (case_number, filing_date, current_status, is_final, employer_name) "
                        "VALUES (?,?,?,?,?)", [(f"G-100-26093-{i:06d}", day, "ANALYST REVIEW", 0, csd.TEST_FIXTURE_EMPLOYER)
                                               for i, day in enumerate(("2026-04-03", "2026-03-02", ""))])
    db.conn.commit()
    return db


def census(db) -> dict:
    return json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'live_census'"))


def cell(doc: dict, month: str, status: str) -> int:
    return sum(r["n"] for r in doc["matrix"] if r["month"] == month and r["status"] == status)


db = seeded()
csd.write_live_census(db)
before = census(db)
check("the full census counts April's certified cases", cell(before, "2026-04", "CERTIFIED") == 2, str(before))
check("DOL's own test records are in no count", cell(before, "2026-04", "ANALYST REVIEW") == 10
      and cell(before, "2026-03", "ANALYST REVIEW") == 5 and before["noFilingDate"] == 1 and before["totalCases"] == 18, str(before))

# DOL certifies four April cases at noon; the daytime pass saw them.
db.conn.execute("UPDATE perm_case_status SET current_status = 'CERTIFIED', is_final = 1 "
                "WHERE case_number IN (SELECT case_number FROM perm_case_status "
                "WHERE filing_date = '2026-04-01' LIMIT 4)")
# A March case moved too, but the pass didn't check March: its month keeps the stored count until a full pass.
db.conn.execute("UPDATE perm_case_status SET current_status = 'DENIED', is_final = 1 "
                "WHERE case_number = 'G-100-26060-000000'")
db.conn.commit()
csd.write_live_census(db, months=["2026-04"])
after = census(db)
check("April's recount shows the new certifications", cell(after, "2026-04", "CERTIFIED") == 6, str(after["matrix"]))
check("April's waiting count fell by the same", cell(after, "2026-04", "ANALYST REVIEW") == 6)
check("a month the pass didn't check keeps its stored counts", cell(after, "2026-03", "ANALYST REVIEW") == 5
      and cell(after, "2026-03", "DENIED") == 0)
check("the doc still adds up", sum(r["n"] for r in after["matrix"]) + after["noFilingDate"] == after["totalCases"],
      f"{sum(r['n'] for r in after['matrix'])} + {after['noFilingDate']} vs {after['totalCases']}")
check("the total is unchanged by status moves", after["totalCases"] == before["totalCases"])

check("the moved cases' filing months are found by their numbers",
      csd.moved_months(db, ["G-100-26091-000000", "G-100-26091-000001", "G-100-26060-000000"]) == ["2026-03", "2026-04"])
check("no moved cases, no months", csd.moved_months(db, []) == [])

# No stored census yet: a month list falls back to the whole count.
fresh = seeded()
csd.write_live_census(fresh, months=["2026-04"])
whole = census(fresh)
check("with nothing stored, the months' call writes the whole census", cell(whole, "2026-03", "ANALYST REVIEW") == 5
      and whole["totalCases"] == 18, str(whole))

print(f"\n{len(FAILURES)} failed" if FAILURES else "\nall passed")
sys.exit(1 if FAILURES else 0)
