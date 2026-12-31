"""Which indexes the FLAG disclosure ingest creates on each table (scripts/ingest_flag_disclosure.py, index_ddl).

The site's reads name these indexes with INDEXED BY (src/lib/db/flagCases.ts), so a table that loses one turns a
fast read into an error or a walk of every row. Run: python3 scripts/test_flag_disclosure_indexes.py
"""
from __future__ import annotations

import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import ingest_flag_disclosure as fd  # noqa: E402
import lib_flag_serials as serials  # noqa: E402


def names(table: str) -> set[str]:
    return {ddl.split("EXISTS ", 1)[1].split(" ON ", 1)[0] for ddl in fd.index_ddl(table)}


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    check("lca_cases_emp_title" in names("lca_cases"), "the current LCA files keep their title index")
    # "Deloitte" and one job title opened 97,155 FY2008 to FY2019 LCAs on the employer index (Sentry 61, Nov 19 2026).
    check("lca_cases_history_emp_title" in names("lca_cases_history"),
          "the older LCA files get the same title index the search names")
    check("lca_cases_history_soc_state_st_dec" not in names("lca_cases_history"),
          "the job-and-state index stays on the current LCA files only")
    check("pwd_cases_emp_title" not in names("pwd_cases"), "the wage-request files get no title index")
    check("idx_lca_cases_pw_case" in names("lca_cases"), "the current LCA files keep the index of the wage requests they cite")
    check(not any("pw_case" in n for t in ("lca_cases_history", "pwd_cases", "seasonal_cases") for n in names(t)),
          "no other file gets it")

    # The decision activity feed reads the seasonal programs' wage requests (P-400, P-500) from pwd_cases. Those are
    # about one in seven of its rows, so without an index of their own a job or state filter walks every program's
    # wage requests in the range to find them (src/lib/db/decidedDays.ts, ownRows).
    seasonal = {"pwd_cases_seasonal_dec", "pwd_cases_seasonal_state_dec", "pwd_cases_seasonal_soc_dec",
                "pwd_cases_seasonal_att_dec"}
    check(seasonal <= names("pwd_cases"), "the prevailing wage file gets the seasonal rows' own indexes")
    check(not any(n.startswith(("lca_cases_seasonal", "seasonal_cases_seasonal")) for t in
                  ("lca_cases", "lca_cases_history", "seasonal_cases") for n in names(t)),
          "no other file gets them")
    where = f"WHERE case_number >= '{serials.SEASONAL_WAGE_REQUEST_FROM}'"
    partial = [d for d in fd.index_ddl("pwd_cases") if "_seasonal_" in d]
    check(len(partial) == 4 and all(d.endswith(where) for d in partial),
          "each covers only the seasonal rows, by the one boundary (lib_flag_serials)")

    db = sqlite3.connect(":memory:")
    for ddl in fd.table_ddl("pwd_cases") + fd.index_ddl("pwd_cases"):
        db.execute(ddl)

    def plan(sql: str, args: list) -> str:
        return " | ".join(r[3] for r in db.execute("EXPLAIN QUERY PLAN " + sql, args).fetchall())

    feed = ("SELECT case_number FROM pwd_cases WHERE decision_date >= ? AND decision_date <= ? "
            "AND case_number >= 'P-400-'{n} ORDER BY decision_date DESC, case_number DESC LIMIT ?")
    for label, narrow, args, index in (
            ("no filter", "", [], "pwd_cases_seasonal_dec"),
            ("a state", " AND worksite_state = ?", ["CA"], "pwd_cases_seasonal_state_dec"),
            ("a job", " AND substr(soc_code, 1, 7) = ?", ["15-1252"], "pwd_cases_seasonal_soc_dec"),
            ("a law firm", " AND attorney_slug = ?", ["fragomen"], "pwd_cases_seasonal_att_dec")):
        got = plan(feed.format(n=narrow), ["2024-01-01", "2026-01-01", *args, 1001])
        check(f"USING INDEX {index} " in got, f"the seasonal feed with {label} reads {index} ({got})")
    count = ("SELECT COUNT(*) AS n FROM pwd_cases WHERE decision_date >= ? AND decision_date <= ? "
             "AND case_number >= 'P-400-'")
    got = plan(count, ["2025-03-01", "2025-03-01"])
    check("pwd_cases_seasonal_dec" in got, f"a day's seasonal count reads the seasonal rows only ({got})")
    own = ("SELECT case_number FROM pwd_cases WHERE decision_date >= ? AND decision_date <= ? "
           "AND case_number < 'P-400-' AND visa_class = ? ORDER BY decision_date DESC, case_number DESC LIMIT ?")
    got = plan(own, ["2024-01-01", "2026-01-01", "PERM", 1001])
    check("_seasonal_" not in got, f"the wage request program's own read never takes them ({got})")

    # The employer page's program ledger (`programLine`, src/lib/db/employerPrograms.ts): a count and a median over
    # every one of an employer's rows. On the employer index each row was opened for its wage: cold, Synopsys's 1,389
    # LCAs took 0.9 s on Dec 13 2026, and the biggest filers' reads (Google 68,417 LCAs, Microsoft 59,628, Amazon
    # 97,924) passed the 20 s deadline 168 times from Dec 10 to Dec 13, so the ledger fell back to the PERM line. On
    # these indexes the wage is in the index, and no row is opened.
    from lib_wage import ANNUAL_WAGE_SQL, FLAG_BAND
    import db_migrate
    ledger = sqlite3.connect(":memory:")
    for ddl in (fd.table_ddl("lca_cases") + fd.index_ddl("lca_cases") + fd.table_ddl("pwd_cases")
                + fd.index_ddl("pwd_cases") + db_migrate.SCHEMA + db_migrate.INDEXES):
        ledger.execute(ddl)
    lo, hi = FLAG_BAND
    for table, annual, index, kind in (("lca_cases", ANNUAL_WAGE_SQL, "lca_cases_emp_wage", ""),
                                       ("pwd_cases", ANNUAL_WAGE_SQL, "pwd_cases_emp_wage", " AND visa_class = 'PERM'"),
                                       ("perm_cases", "wage", "idx_pc_emp_wage", "")):
        where = f"employer_slug IN (?, ?){kind}"
        count = (f"SELECT COUNT(*) AS n, SUM(CASE WHEN ({annual}) BETWEEN ? AND ? THEN 1 ELSE 0 END) AS wage_n "
                 f"FROM {table} INDEXED BY {index} WHERE {where}")
        median = (f"SELECT AVG(annual) AS annual FROM (SELECT ({annual}) AS annual FROM {table} INDEXED BY {index} WHERE {where} "
                  f"AND ({annual}) BETWEEN ? AND ? ORDER BY annual LIMIT ? OFFSET ?)")
        for label, sql, args in (("count", count, [lo, hi, "google", "google-llc"]),
                                 ("median", median, ["google", "google-llc", lo, hi, 2, 100])):
            try:
                got = " | ".join(r[3] for r in ledger.execute("EXPLAIN QUERY PLAN " + sql, args).fetchall())
            except sqlite3.Error as exc:
                got = f"error: {exc}"
            check(f"USING COVERING INDEX {index} " in got, f"the ledger's {table} {label} opens no row ({got})")

    # One occupation's yearly wages (`getLcaWageStats`, src/lib/db/lcaWages.ts), whatever else narrows them: no filing
    # is opened. The read names no index, so the planner has to choose it over the job's date index.
    for label, narrow in (("alone", ""), ("certified", " AND case_status = 'CERTIFIED'"),
                          ("in a state", " AND case_status = 'CERTIFIED' AND worksite_state = 'TX'"),
                          ("in a state and year", " AND case_status = 'CERTIFIED' AND worksite_state = 'TX' "
                                                  "AND fiscal_year = 2026")):
        sql = (f"SELECT ({ANNUAL_WAGE_SQL}) AS wage FROM lca_cases WHERE wage IS NOT NULL AND wage > 0 AND "
               f"({ANNUAL_WAGE_SQL}) BETWEEN {lo} AND {hi} AND substr(soc_code, 1, 7) = '15-1252'{narrow}")
        got = " | ".join(r[3] for r in ledger.execute("EXPLAIN QUERY PLAN " + sql).fetchall())
        check("USING COVERING INDEX lca_cases_soc_wage " in got, f"an occupation's wages {label} open no row ({got})")

    # An employer's open cases on the three live tables: counted from the index of open cases alone, no row opened
    # (openIndex, src/lib/db/employerPrograms.ts). Its employer index opened every case the employer ever had: 10,484
    # rows for 198 open LCAs, Dec 25 2026.
    import ingest_pwd_status_direct as live
    status = sqlite3.connect(":memory:")
    for cfg in live.PROGRAMS.values():
        for ddl in live.table_ddl(cfg):
            status.execute(ddl)
    for table, more in (("pwd_case_status", " AND visa_type = 'PERM'"), ("lca_case_status", ""),
                        ("seasonal_case_status", f" AND case_number < '{serials.SEASONAL_WAGE_REQUEST_FROM}'")):
        for who, args in (("employer_slug IN (?, ?)", ["google", "google-llc"]),
                          ("employer_slug >= ? AND employer_slug < ?", ["google", "googlf"])):
            sql = f"SELECT COUNT(*) AS n FROM {table} INDEXED BY {table}_emp_open WHERE {who} AND is_final = 0{more}"
            try:
                got = " | ".join(r[3] for r in status.execute("EXPLAIN QUERY PLAN " + sql, args).fetchall())
            except sqlite3.Error as exc:
                got = f"error: {exc}"
            check(f"USING COVERING INDEX {table}_emp_open " in got, f"{table}'s open count opens no row ({got})")
    print("ALL PASS" if not failures else f"{failures} FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
