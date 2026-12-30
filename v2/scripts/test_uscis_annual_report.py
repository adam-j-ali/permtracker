#!/usr/bin/env python3
"""The annual report's two tables, on a real slice of the FY2024 report."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_uscis_annual_report import ReportError, parse_fear, parse_online  # noqa: E402

FAILED = 0


def check(name: str, got, want) -> None:
    global FAILED
    if got != want:
        FAILED += 1
        print(f"FAIL {name}: {got!r} != {want!r}")


if __name__ == "__main__":
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "uscis", "annual", "fy2024.txt"),
              encoding="utf-8") as f:
        text = f.read()
    fear = parse_fear(text)
    check("FY2024 fear", fear[2024], {"credibleReferred": 182000, "credibleCompleted": 202200,
                                      "reasonableReferred": 15400, "reasonableCompleted": 14900})
    check("five years", sorted(fear), [2020, 2021, 2022, 2023, 2024])
    check("FY2024 online", parse_online(text)[2024], {"forms": 6036600, "fees": 524600, "total": 6561200})
    try:
        parse_online("Total Online Filings\nFY 2021 1,460,600 214,300 1,246,300\n")
        check("swapped cells are refused", False, True)
    except ReportError:
        pass
    print(f"{FAILED} failures")
    sys.exit(1 if FAILED else 0)
