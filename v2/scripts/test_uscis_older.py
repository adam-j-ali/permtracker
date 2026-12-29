#!/usr/bin/env python3
"""Probes for uscis_older.py: one fixture per older layout, cut to a few rows, and the refusals.

    python3 scripts/test_uscis_older.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uscis_older as o  # noqa: E402
from lib_uscis_sheets import N400_COLUMNS, Parsed, Refusal, csv_rows, reconcile_offices  # noqa: E402

FAILURES: list[str] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    print(f"  {'PASS' if cond else 'FAIL'}  {name}{(' - ' + detail) if detail else ''}")
    if not cond:
        FAILURES.append(name)


def refuses(name: str, fn, needle: str) -> None:
    try:
        fn()
        check(name, False, "it was accepted")
    except Refusal as exc:
        check(name, needle in str(exc), str(exc)[:200])


# The layout of the FY2015 files: two heading rows, the Total first, codes beside each name, a
# service-center block and the Total again.
CODED = """USCIS Field Office or Service Center Location,,,Applications by Category,,,,,,,,,,,,
,,,Naturalization1,Naturalization1,Naturalization1,Naturalization1,Naturalization (Military)1,,,,Total,,,
,,,Applications Received2,Approved3,Denied4,Pending5,Applications Received2,Approved3,Denied4,Pending5,Applications Received2,Approved3,Denied4,Pending5
Total,,,"1,010",15,2,30,1, - ,0,0,"1,011",15,2,30
,,,,,,,,,,,,,,
Field Office by State6,,,,,,,,,,,,,,
Alaska,,,,,,,,,,,,,,
,Anchorage ,ANC," 1,000 ",10,D,20,1, -   ,0,0,"1,001",10,D,20
Guam,,,,,,,,,,,,,,
,Hagatna,AGA,10,5,1,10,0,0,0,0,,,,
Service Center,,,,,,,,,,,,,,
,Nebraska,NSC,0,0,0,0,0,0,0,0,0,0,0,0
Total,,,"1,010",15,2,30,1, - ,0,0,"1,011",15,2,30
D  Data withheld,,,,,,,,,,,,,,
"Source:  USCIS, Performance Analysis System (PAS),  March 2015",,,,,,,,,,,,,,
"""

# The FY2014 layout names each office with no code; the codes come from USCIS's other files.
UNCODED = """,,Immediate Relative1,,,,All Other Relative1,,,,Total,,,
,,Petitions Received2,Approved3,Denied4,Pending5,Petitions Received2,Approved3,Denied4,Pending5,Petitions Received2,Approved3,Denied4,Pending5
Total,,1,1,1,1,1,1,1,1,2,2,2,2
Field Office by State6,,,,,,,,,,,,,
Alaska,,,,,,,,,,,,,
,Anchorage ,1,1,1,1,1,1,1,1,2,2,2,2
,Nowhere,0,0,0,0,0,0,0,0,0,0,0,0
"""

# A pdf as `pdftotext -layout` sets it out: rows with no code, or with the code after the name.
PDF = """        Number of I-485 Applications
                        October 1 - December 31, 2020
          Total                    3   4   5   6
Field Office by State 6
     Alaska
                          Anchorage              1   2   D   -
                          Juneau JNU             2   2   5   6
"""


def parsed(kind: str, fy: int, quarter: int) -> Parsed:
    return Parsed(kind, fy, quarter, "fixture")


def main() -> int:
    check("a name's quarter: the FY2013 spellings",
          [o.identify(n) for n in ("I485_performancedata_2012-dec.csv", "N400_performancedata_2013-qtr2.csv",
                                   "I130_performancedata_fy2014qtr3.pdf", "N400_performancedata_2012-nov.csv")]
          == [("i485_offices", 2013, 1), ("n400_offices", 2013, 2), ("i130_offices", 2014, 3), None])

    p, blanks = parsed("n400_offices", 2015, 2), set()
    o.parse_csv(p, csv_rows(CODED.encode()), N400_COLUMNS, {}, blanks, set())
    rows = {r["code"]: r for r in p.rows}
    check("csv: codes, states, quoted counts, a withheld cell and a zero",
          rows["ANC"]["civ_received"] == 1000 and rows["ANC"]["civ_denied"] is None and rows["ANC"]["suppressed"] == 2
          and rows["ANC"]["mil_approved"] == 0 and rows["ANC"]["state"] == "Alaska"
          and rows["NSC"]["state"] == "Service Center" and len(p.rows) == 4)
    check("csv: the quarter's end from the name", p.quarter_end == "2015-03-31")
    check("csv: a blank total is kept empty and remembered", rows["AGA"]["all_pending"] is None and "all_pending" in blanks)
    reconcile_offices_small = lambda: reconcile_offices(p, N400_COLUMNS, unbounded=blanks)  # noqa: E731
    refuses("a file with too few offices is refused", reconcile_offices_small, "office rows")

    p = parsed("n400_offices", 2015, 2)
    o.parse_csv(p, csv_rows(CODED.replace("Total,,,\"1,010\",15,2,30,1, - ,0,0,\"1,011\",15,2,30\nD ", "Total,,,1,1,1,1,0,0,0,0,1,1,1,1\nD ").encode()),
                N400_COLUMNS, {}, set(), set())
    check("csv: a second table with another Total is left out, the first one kept",
          p.rows[0]["civ_received"] == 1010 and len(p.rows) == 4 and any("abroad" in n for n in p.notes))
    refuses("csv: a source older than the quarter is refused",
            lambda: o.parse_csv(parsed("n400_offices", 2016, 2), csv_rows(CODED.encode()), N400_COLUMNS, {}, set(), set()),
            "before its quarter")
    shifted = CODED.replace("Applications Received2,Approved3", "Approved3,Applications Received2", 1)
    refuses("csv: columns out of order are refused",
            lambda: o.parse_csv(parsed("n400_offices", 2015, 2), csv_rows(shifted.encode()), N400_COLUMNS, {}, set(), set()),
            "headed")

    p, unmapped = parsed("i130_offices", 2014, 4), set()
    o.parse_csv(p, csv_rows(UNCODED.encode()), o.I130_COLUMNS, {("Alaska", "anchorage"): "ANC"}, set(), unmapped)
    check("csv with no codes: USCIS's own code by name, else a code of its own",
          [r["code"] for r in p.rows] == ["ALL", "ANC", "~nowhere"] and unmapped == {"Nowhere (Alaska)"})

    p, unmapped = parsed("i485_offices", 2021, 1), set()
    o.parse_pdf(p, PDF, ["a", "b", "c", "d"], {("Alaska", "anchorage"): "ANC", ("Alaska", "juneau"): "JNU"}, set(), unmapped)
    rows = {r["code"]: r for r in p.rows}
    check("pdf: the date range, the state, a code by name and a printed code",
          p.quarter_end == "2020-12-31" and rows["ANC"]["c"] is None and rows["ANC"]["d"] == 0
          and rows["JNU"]["state"] == "Alaska" and rows["JNU"]["office"] == "Juneau" and not unmapped)

    print("all probes passed" if not FAILURES else f"FAILED: {FAILURES}")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
