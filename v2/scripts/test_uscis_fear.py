#!/usr/bin/env python3
"""Probes for uscis_fear.py: a page of two months, a table split over two pages, a mistyped year, and the refusal.

    python3 scripts/test_uscis_fear.py
"""

from __future__ import annotations

import sys

import ingest_uscis_quarterly as q
import uscis_fear as f
from lib_uscis_sheets import Refusal

FAILURES: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f" - {detail}" if detail and not ok else ""))
    if not ok:
        FAILURES.append(name)


def row(label: str, *values: str) -> str:
    return f"{label:28}" + "".join(f"{v:>8}" for v in values)


def table(boston: str, total: str) -> list[str]:
    head = row("", "Totals", "ZAR", "ZBO", "Totals", "ZAR", "ZBO")
    return [head, *[row(label, total, "7", boston, "5", "5", "-") for label in f.ROWS]]


def main() -> int:
    title = ["Credible Fear Workload Report by Month Total Caseload", "   OCT. 2014 (FY 2015)    NOV. 2014 (FY 2015)"]
    cells = f.parse_pdf("x.pdf", "\n".join([*title, *table("3", "10")]))
    got = cells[("2014-10", "credible", "Boston")]
    check("two months side by side are read under their own offices",
          got["received"] == 3 and cells[("2014-11", "credible", "Arlington")]["closed"] == 5
          and cells[("2014-11", "credible", "Boston")]["received"] == 0, str(got))

    lines = table("3", "10")
    split = f.parse_pdf("x.pdf", "\n".join([*title, lines[0] + "\f", "", *lines[1:]]))
    check("a table split over two pages is read whole", split == cells)

    mistyped = f.block_months("   February 2018 (FY 2019)")
    check("the fiscal year printed beside a month settles the year", mistyped == ["2019-02"], str(mistyped))

    try:
        f.parse_pdf("x.pdf", "\n".join([*title, *table("4", "10")]))
        check("offices that don't add to the total are refused", False, "no refusal")
    except Refusal as exc:
        check("offices that don't add to the total are refused", "add to 11 against 10" in str(exc), str(exc))

    book = "AsylumFiscalYear2025ToDateStats_241231.xlsx"
    keys = [q.load_key(q.Listed(*ident, book, "")) for ident in q.records_identify(book)]
    check("a workbook two families read is recorded once for each", keys == [book, f"{book}#{f.KIND}"], str(keys))

    print("all probes passed" if not FAILURES else f"{len(FAILURES)} FAILED")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
