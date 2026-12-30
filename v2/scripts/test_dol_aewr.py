#!/usr/bin/env python3
"""DOL's H-2A wage rates, on real rows of its 2023 PDF table and 2026 workbook."""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_dol_aewr import files_on  # noqa: E402
from lib_dol_aewr import AewrError, period_of, range_rates, skill_rates, state_rates  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "dol", "aewr")
FAILED = 0


def check(name: str, got, want) -> None:
    global FAILED
    if got != want:
        FAILED += 1
        print(f"FAIL {name}: {got!r} != {want!r}")


def rows(name: str) -> list:
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as f:
        return json.load(f)


def refused(name: str, read) -> None:
    try:
        read()
        check(name, False, True)
    except AewrError:
        pass


def test_tables() -> None:
    table = rows("table-2023-03.json")
    rates = state_rates(table)
    check("California, March 2023", rates["California"], [18.65])
    check("a name wrapped round its figure", rates["District of Columbia"], [20.33])
    refused("a state missing", lambda: state_rates([r for r in table if "Alabama" not in r]))
    sheet = rows("sheet-2026.json")
    rates = skill_rates(sheet)
    check("Alabama: H-2A I, H-2A II, U.S. I, U.S. II", rates["Alabama"], [10.61, 14.8, 11.85, 16.04])
    refused("a cell without a figure", lambda: skill_rates([["01", "Alabama", None, 1, 2, 3]]))


def test_periods() -> None:
    check("a year given once", period_of("Workers combined (Effective December 16 to December 29, 2024)"),
          ("2024-12-16", "2024-12-29"))
    check("across years", period_of("(Effective October 2, 2025 through August 2, 2026)"), ("2025-10-02", "2026-08-02"))
    check("no days", period_of("View the statewide 2026-2027 IFR AEWRs"), None)
    page = ('<a href="/a_AEWRs.xlsx">View the statewide 2026-2027 IFR AEWRs</a>'
            '<a href="/b_AEWRs.xlsx">Non-Range Occupations (Effective October 2, 2025 through August 2, 2026)</a>')
    check("the newest workbook starts the day after the one before", [(f["from"], f["to"]) for f in files_on(page)],
          [("2025-10-02", "2026-08-02"), ("2026-08-03", None)])
    check("the range rate", range_rates("$2,058.31/month in all States (increasing to $2,132.41/month, effective February 3, 2026)"),
          [{"from": "2026-02-03", "monthly": 2132.41}])


if __name__ == "__main__":
    test_tables()
    test_periods()
    print(f"{FAILED} failures")
    sys.exit(1 if FAILED else 0)
