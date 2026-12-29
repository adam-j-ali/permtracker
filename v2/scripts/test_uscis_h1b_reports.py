#!/usr/bin/env python3
"""USCIS's two H-1B reports, on real slices of their text."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_uscis_h1b_reports import H1bReportError, parse_characteristics, parse_petitions  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "uscis", "h1b-reports")
FAILED = 0


def check(name: str, got, want) -> None:
    global FAILED
    if got != want:
        FAILED += 1
        print(f"FAIL {name}: {got!r} != {want!r}")


def text(name: str) -> str:
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as f:
        return f.read()


def test_petitions() -> None:
    table = text("petitions-fy2025-table1.txt")
    years = parse_petitions(table)
    check("years", sorted(years), [2021, 2022, 2023, 2024, 2025])
    check("FY2025 filed", years[2025]["filed"], {"q": [80913, 81948, 200687, 93177], "total": 456725})
    check("FY2021 approved", years[2021]["approved"]["total"], 407071)
    try:
        parse_petitions(table.replace("80,913", "80,914"))
        check("a row that doesn't add up is refused", False, True)
    except H1bReportError:
        pass


def test_characteristics() -> None:
    got = parse_characteristics(text("characteristics-fy2019.txt"), 2019)
    check("approved", got["approved"], 388403)
    check("this year's column, not last year's", got["country"][:2], [["India", 278491], ["China", 50609]])
    check("age bands add up", sum(n for _, n in got["age"]), 388403)
    check("no degree is every level below a bachelor's", got["education"][0][0], "No bachelor's degree")
    check("master's", got["education"][2], ["Master's", 207970])
    check("computing", got["occupation"][0], ["Computer-related", 256226])
    check("median pay", got["pay"], {"all": 98000, "initial": 86000, "continuing": 105000})


if __name__ == "__main__":
    test_petitions()
    test_characteristics()
    print(f"{FAILED} failures")
    sys.exit(1 if FAILED else 0)
