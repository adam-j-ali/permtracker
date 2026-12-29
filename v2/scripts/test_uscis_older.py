#!/usr/bin/env python3
"""Probes for uscis_older.py: one fixture per older layout, cut to a few rows, and the refusals.

    python3 scripts/test_uscis_older.py
"""
from __future__ import annotations

import os
import pathlib
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_uscis_quarterly as q  # noqa: E402
import uscis_older as o  # noqa: E402
from lib_uscis_sheets import N400_COLUMNS, Listed, Parsed, Refusal, csv_rows, reconcile_offices  # noqa: E402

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


# Every form, one fixture a layout: USCIS's public all-forms figures, cut to a few rows.
QUARTERLY = """Category and Form No.,,Description,Forms by Status and Period,,,,,,,,,,,
,,,1st Quarter1,1st Quarter1,1st Quarter1,1st Quarter1,2nd Quarter1,,,,Fiscal Year 2017 To-Date,,,
,,,Forms Received2,Approved3,Denied4,Pending5,Forms Received2,Approved3,Denied4,Pending5,Forms Received2,Approved3,Denied4,Pending5
Total - All Forms,,,100,80,10,500,200,90,10,600,300,170,20,600
Family Based,,,,,,,,,,,,,,
,I-129F,Fiancee Petitions,1,1, D ,5,"2,000",2, - ,7,3,3,1,7
,Waivers 7,Waivers,1,1,1,1,4,1,1,1,5,2,2,1
,DS-230 (IV),Immigrant Visas,1,1,1,1,9,1,1,1,1,1,1,1
"D  Data withheld.",,,,,,,,,,,,,,
"""
MONTHLY = """Form Name,Oct-12,Oct-12,Nov-12,Nov-12,Dec-12,Dec-12,1st Quarter Total,1st Quarter Total,Jan-13,Jan-13,Feb-13,Feb-13,Mar-13,Mar-13,2nd Quarter Total,2nd Quarter Total,Fiscal Year 2013 To-Date,
,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals,Receipts,Approvals
I-129s Nonimmigrant Petition,1,1,1,1,1,1,3,3,10,1,10,1,10,1,30,3,33,6
All Forms Total,1,1,1,1,1,1,3,3,10,1,10,1,10,1,30,3,33,6
"""
# FY2019 and FY2020: the footnote mark splits a row over three lines.
ALL_PDF = """Family Based
I-129F Petition for Alien Fiance(e)    11    9    2    18    11    9    2    18
I-600
 1
 Petition to Classify an Orphan    3    3    N    3    3    3    N    3
TOTAL - ALL FORMS    1,000    900    50    5,000    1,000    900    50    5,000
"""
# FY2021: one quarter with completions and a processing time.
QUARTER_PDF = """TOTAL - ALL FORMS    20    10    2    12    90    N/A    40    20    4    24    90
Lawful Permanent Residence
I-485 Application to Register (Family)    4    3    1    4    9    13.4    8    6    2    8    9
N-400 Application for Naturalization (Military)    5    4    1    5    7    9    8    2    10    7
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

    check("an all-forms name's quarter, and nothing from FY2024 on is read as older",
          [o.identify(n) for n in ("Quarterly_All_Forms_FY19Q3.pdf", "allformtypes_performancedata_fy2013-qtr1.csv",
                                   "quarterly_all_forms_fy2024_q1.csv", "I485_performancedata_fy2024_qtr1.csv")]
          == [("all_forms", 2019, 3), ("all_forms", 2013, 1), None, None])

    p = parsed("all_forms", 2017, 2)
    o.quarterly_table(p, csv_rows(QUARTERLY.encode()))
    by = {r["form"]: r for r in p.rows}
    check("all forms: this quarter's four and the year to date, footnotes off, visas left out",
          by["I-129F"]["received"] == 2000 and by["I-129F"]["pending"] == 7 and by["I-129F"]["denied"] == 0
          and by["I-129F"]["ytd_approved"] == 3 and by["Waivers"]["title"] == "Waivers"
          and by["TOTAL"]["received"] == 200 and len(p.rows) == 3 and by["I-129F"]["median_months"] is None)
    refuses("all forms: a short table is refused", lambda: o.reconcile_forms(p), "form rows")

    p = parsed("all_forms", 2013, 2)
    o.monthly_table(p, csv_rows(MONTHLY.encode()))
    check("monthly: the named quarter's total, not the first one",
          p.rows[0]["received"] == 30 and p.rows[0]["approved"] == 3 and p.rows[0]["ytd_received"] == 33
          and p.rows[0]["form"] == "I-129s" and p.rows[0]["pending"] is None)
    refuses("monthly: months that don't add to the quarter are refused",
            lambda: o.monthly_table(parsed("all_forms", 2013, 2),
                                    csv_rows(MONTHLY.replace(",30,3,33,6", ",31,3,33,6").encode())), "months add")

    p = parsed("all_forms", 2019, 2)
    o.pdf_table(p, ALL_PDF)
    by = {r["form"]: r for r in p.rows}
    check("pdf, all forms: the second quarter's figures, a row split by its footnote, N withheld",
          by["I-600"]["pending"] == 3 and by["I-600"]["denied"] is None and by["TOTAL"]["received"] == 1000)

    p = parsed("all_forms", 2021, 2)
    o.pdf_quarter_table(p, QUARTER_PDF)
    by = {r["form"]: r for r in p.rows}
    check("pdf, FY2021: completions and the median; a shared median stays empty",
          by["I-485"]["median_months"] == 13.4 and by["I-485"]["completed"] == 4 and by["I-485"]["ytd_pending"] == 9
          and by["N-400"]["median_months"] is None and by["N-400"]["ytd_completed"] == 10)

    tidy = o.tidy_current_layout([{0: "Fiscal Year 2021, Quarter 4"}, {0: "N-400 20", 1: "Naturalization"}],
                                 Listed("all_forms", 2021, 4, "x.csv", ""))
    check("FY2021 Q4: its quarter in words becomes the dates, a spaced footnote comes off",
          tidy[0][0] == "July 1, 2021 - September 30, 2021" and tidy[1][0] == "N-400")

    old = [{0: "As of September 2021"}, {7: "Grand Total"}, {1: "1st (Priority)"}, {0: "Total", 1: "3", 7: "12"},
           {0: "El Salvador", 1: " -   ", 7: "4"}, {0: "Rest of the World", 1: "3", 7: "8"}]
    tidy = o.tidy_awaiting(old, Listed("eb_awaiting", 2021, 4, "x.csv", ""))
    check("awaiting: the country column and total headed as today's, a country listed apart counted in Rest of the World",
          tidy[2] == {0: "Country", 1: "1st (Priority)", 7: "Total"} and tidy[3][0] == "TOTAL"
          and len(tidy) == 5 and tidy[4] == {0: "Rest of the World", 1: "3", 7: "12"})
    refuses("awaiting: another quarter's snapshot is refused",
            lambda: o.tidy_awaiting(old, Listed("eb_awaiting", 2022, 1, "x.csv", "")), "As of December 2021")

    check("older names for current layouts: TPS by country, and a December snapshot",
          [o.identify(n) for n in ("I821_Counts_by_Quarter_FY22_Q4.csv", "i821_radp_fy23_q4.csv",
                                   "Form_I130_Awaiting_a_Visa_Availability_As_of_Dec_2022.csv")]
          == [("tps", 2022, 4), ("tps", 2023, 4), ("family_awaiting", 2023, 1)])

    with tempfile.TemporaryDirectory() as folder:
        (pathlib.Path(folder) / "i821_radp_fy23_q4.csv").write_text("a TPS file")
        (pathlib.Path(folder) / "N400_performancedata_fy2015_qtr2.csv").write_text(CODED)
        check("the code map reads the office files only, whatever else is in the folder",
              o.code_map(pathlib.Path(folder))[("Alaska", "anchorage")] == "ANC")

    daca = csv_rows("\n".join([
        '"Count of Active DACA Recipients",', "By Gender,", '"As of March 31, 2022",', "Gender,Count (Rounded)1",
        'TOTAL,"100"', "Female,60", "Male,40"]).encode())
    p = q.parse_older_daca(Listed("daca_active", 2023, 1, "Demos_Gender_FY22.csv", ""), daca)
    check("an older DACA table takes its quarter from the day it prints", (p.fy, p.quarter) == (2022, 2))
    check("and gives the one table it holds", {r["breakdown"] for r in p.rows} == {"sex"})
    check("an expiry month written out is read", q.expiry_month("24-Mar", "x") == q.expiry_month("Mar-24", "x") == "2024-03")

    pdf = ("Count of Active DACA Recipients\nBy Country of Birth\nAs of Dec. 31, 2020\n"
           "                                     Count                                        Count\n"
           "Grand Total                         100 Paraguay                                   40\n"
           "Mexico                              60 Thailand                                     D\n"
           "Note(s):\n1) Counts may differ   10\n")
    p = q.parse_older_daca(Listed("daca_active", 2023, 1, "Active_DACA_Recipients_x.pdf", ""), o.daca_pdf_rows(pdf))
    got = {r["item"]: r["value"] for r in p.rows}
    check("a two-column pdf table reads both names on a line, and notes are left out",
          (p.fy, p.quarter) == (2021, 1) and got == {"Total": 100, "Paraguay": 40, "Mexico": 60, "Thailand": None}, str(got))

    print("all probes passed" if not FAILURES else f"FAILED: {FAILURES}")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
