#!/usr/bin/env python3
"""Probes for uscis_asylum.py: a monthly pdf page, the 2018 page that runs over, the workbook sheet, and the refusals.

    python3 scripts/test_uscis_asylum.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uscis_asylum as a  # noqa: E402
from lib_uscis_sheets import Refusal  # noqa: E402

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


OFFICES = ["Arlington", "Boston", "Chicago", "Houston", "Los Angeles", "Miami", "New York", "Newark"]


def line(office: str, figures: list[str]) -> str:
    """A row as pdftotext sets it out: the office, then each figure right-aligned under its column."""
    return f"  {office:<16}" + "".join(f"{x:>12}" for x in figures) + "\n"


def filed(total: str, last: list[str]) -> str:
    """Seven offices filing 10 each and an eighth, under the printed headings."""
    rows = "".join(line(o, ["10", "10", "0"]) for o in OFFICES[:-1])
    return ("                 ASYLUM APPLICATIONS FILED\n                       January 2011\n"
            "  Office        Applications Filed   Received   Reopened\n"
            + line("Total", [total, total, "0"]) + rows + line(OFFICES[-1], last))


def completed() -> str:
    totals = ["80", "40", "8", "16", "8", "8", "0"]
    return ("                 ASYLUM CASES COMPLETED\n                      JANUARY 2018\n"
            "  OFFICE  COMPLETED APPROVED DENIED REFERRED (INTERVIEWED) Deadline REFERRALS DISMISSALS\n"
            + line("TOTAL", totals)
            + "".join(line(o.upper(), ["10", "5", "1", "2", "1", "1", "0"]) for o in OFFICES))


def main() -> int:
    cells = a.parse_pdf("x.pdf", filed("80", ["10", "10", "0"]))
    check("a monthly page gives each office its received count", cells[("2011-01", "Boston")]["received"] == 10)
    check("the total isn't kept as an office", ("2011-01", "Total") not in cells)
    refuses("offices that don't add to the total are refused",
            lambda: a.parse_pdf("x.pdf", filed("81", ["10", "10", "0"])), "add to")
    blank = a.parse_pdf("x.pdf", filed("80", ["10", "10", ""]))
    check("a reopened cell left blank stays blank, never zero", blank[("2011-01", "Newark")]["reopened"] is None)

    wide = completed()
    over = "\f          CASES CLOSED/\n            NO-SHOW     REVOCATIONS\n" + "   8    0\n" + "   1    0\n" * 8
    cells = a.parse_pdf("x.pdf", wide + over)
    check("a table that runs over gets its last columns by order",
          cells[("2018-01", "Arlington")]["closed_no_show"] == 1 and cells[("2018-01", "Newark")]["revoked"] == 0)
    refuses("a run-over page with a row missing is refused",
            lambda: a.parse_pdf("x.pdf", wide + over.rsplit("   1    0\n", 1)[0]), "runs over")
    refuses("a table that never gets its last columns is refused", lambda: a.parse_pdf("x.pdf", wide), "isn't there")

    months = ["October", "November", "December", "January", "February", "March", "April", "May", "June", "July",
              "August", "September"]
    sheet = [{0: "Number of Form I-589"}, {0: "By Office, Month (FY2025 Year to date)"},
             {0: "Office", **{i + 1: m for i, m in enumerate(months)}},
             {0: "Boston ", 1: "7", 2: "*", 3: "9", **{i: "0" for i in range(4, 13)}}]
    cells = {}
    a.read_sheet("x.xlsx", "I-589_Filing", sheet, {None: "received"}, cells)
    check("a fiscal year's October is the calendar year before", ("2024-10", "Boston") in cells)
    check("a withheld cell stays blank", cells[("2024-11", "Boston")]["received"] is None)
    check("January belongs to the fiscal year", ("2025-01", "Boston") in cells)

    check("the Syria counts aren't read", a.identify("PED-Syria-AffirmativeAsylumFY93-15.pdf") is None)
    check("a monthly report is read", a.identify("PED_AsylumStats_July2017.pdf") is not None)

    print("all probes passed" if not FAILURES else f"FAILED: {FAILURES}")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
