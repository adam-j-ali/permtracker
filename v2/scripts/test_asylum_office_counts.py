#!/usr/bin/env python3
"""read_asylum_office_counts.py on small workbooks laid out like USCIS's.

    python3 scripts/test_asylum_office_counts.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import read_asylum_office_counts as r  # noqa: E402

PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data"


def book(months: int, *, off_by: int = 0, star: bool = False, extra: str | None = None):
    """A workbook with `months` months of figures and zeros after them: office n files 10n, ends 3n, holds 100n."""
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    names = list(r.OFFICES)
    for kind, unit in (("Filing", 10), ("Completion", 3), ("Pending", 100)):
        ws = wb.create_sheet(f"I-589_{kind}_FY25YTD")
        ws.append([f"{kind} title"])
        ws.append(["Office", *r.MONTHS])
        total = 0
        for n, name in enumerate(names, 1):
            ws.append([f"{name} ", *([unit * n] * months), *([0] * (12 - months))])
            total += unit * n
        if extra and kind == "Pending":
            ws.append([extra, *([0] * 12)])
        ws.append(["Total", *([total + (off_by if kind == "Pending" else 0)] * months), *([0] * (12 - months))])
        ws.append(["Footnotes"])
        ws.append(["1: ", "a note"])
    ws = wb.create_sheet("I-589_CaseOutcome_FY25YTD")
    ws.append(["Office", "Case Outcome", *r.MONTHS])
    for n, name in enumerate(names, 1):
        for outcome in r.OUTCOMES:
            cell = "*" if star and name == "Boston" and outcome == "Grant" else n
            ws.append([f"{name} ", outcome, *([cell] * months), *([0] * (12 - months))])
    whole = sum(range(1, len(names) + 1))
    ws.append(["Total", None, *([3 * whole] * months), *([0] * (12 - months))])
    for outcome in r.OUTCOMES:
        ws.append(["Total", outcome, *([whole] * months), *([0] * (12 - months))])
    ws.append(["Footnotes"])
    return wb


def refused(fn, *args) -> bool:
    try:
        fn(*args)
    except r.Refusal:
        return True
    return False


def link(name: str, text: str = "Asylum Division Monthly Statistics Report. Fiscal Year 2025") -> str:
    return f'<a href="/sites/default/files/document/data/{name}" title="x">{text} <span>(XLSX)</span></a>'


def main() -> int:
    bad = []

    def ok(name: str, got, want=True) -> None:
        if got != want:
            bad.append(f"{name}: {got!r}, not {want!r}")

    stored = r.build({"2024-12-31": (book(3), 2025), "2023-09-30": (book(12), 2023)}, PAGE, "2026-12-25", "u")
    boston = next(o for o in stored["offices"] if o["id"] == "boston")
    ok("months ahead are not counted", boston["quarter"], {"filed": 60, "finished": 18, "granted": 6, "refused": 6, "closed": 6})
    ok("the stock is the last month's", boston["waiting"], {"2023-09-30": 200, "2024-12-31": 200})
    ok("the span", (stored["from"], stored["end"]), ("2024-10-01", "2024-12-31"))
    ok("a withheld count stays unknown", r.newest_counts(book(3, star=True))["Boston"]["granted"], None)
    ok("offices that don't add up are refused", refused(r.waiting, book(3, off_by=1), 2025, "2024-12-31"))
    ok("an office nobody named is refused", refused(r.waiting, book(3, extra="Atlanta"), 2025, "2024-12-31"))
    ok("a name and months that disagree are refused", refused(r.waiting, book(2), 2025, "2024-12-31"))

    both = link("asylumfiscalyear2025todatestats_241231.xlsx") + link("AsylumFiscalYear2022ToDateStats.xlsx")
    ok("the listing's days", sorted(r.listed(both, PAGE)), ["2022-09-30", "2024-12-31"])
    ok("other files are left alone", r.listed(link("i765_fy24.xlsx", "Form I-765"), PAGE), {})
    ok("a renamed report is refused", refused(r.listed, link("asylum_monthly_fy2026.xlsx"), PAGE))

    # The check is what tells us the page's "ends December 31, 2024" has stopped being true.
    real = r.get_page
    try:
        r.get_page = lambda url: both
        ok("nothing newer passes", r.check(), 0)
        r.get_page = lambda url: both + link("asylumfiscalyear2026todatestats_260930.xlsx")
        ok("a newer workbook fails the check", r.check(), 1)
        r.get_page = lambda url: "<p>Maintenance</p>"
        ok("a page with no files is refused", refused(r.check))
    finally:
        r.get_page = real

    held = json.loads(r.OUT.read_text())
    ok("eleven offices held", len(held["offices"]), 11)
    for day, total in held["all"]["waiting"].items():
        ok(f"held offices add up on {day}", sum(o["waiting"][day] for o in held["offices"]), total)

    for b in bad:
        print("FAIL", b)
    print("asylum office counts:", "FAILED" if bad else "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
