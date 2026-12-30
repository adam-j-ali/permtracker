#!/usr/bin/env python3
"""The dates behind the two-year layoff match (`/layoffs`).

    python3 scripts/test_layoff_two_years.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_layoff_two_years as m  # noqa: E402


def check(cond: bool, msg: str, failures: list[str]) -> None:
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        failures.append(msg)


def main() -> int:
    f: list[str] = []
    w = m.within_window
    check(w("2023-10-02", None, "2025-10-01"), "the 730th day before the filing counts", f)
    check(not w("2023-10-01", None, "2025-10-01"), "the 731st does not", f)
    check(w("2025-10-01", None, "2025-10-01"), "a notice on the filing day counts", f)
    check(not w("2025-10-02", None, "2025-10-01"), "one dated after the filing does not", f)
    check(w("2020-01-01", "2024-06-14", "2025-10-01"), "the day the layoff took effect counts by itself", f)
    check(w("2025-03", None, "2025-10-01"), "a month wholly inside the window counts", f)
    check(not w("2025-10", None, "2025-10-01"), "a month reaching past the filing day does not", f)
    check(not w("2023-10", None, "2025-10-01"), "a month reaching before the window does not", f)
    check(m.is_temporary("Layoff Temporary") and m.is_temporary("Temporary Closure"), "temporary notices are left out", f)
    check(not m.is_temporary("Layoff Permanent") and not m.is_temporary(None), "permanent and unsaid ones are not", f)
    check(m.filing_day("2026-03-02", "2025-05-01") == "2025-10-17", "a job order 305 days old means mailed in October", f)
    check(m.filing_day("2025-11-20", "2025-05-01") == "2025-11-20", "inside the extension a gap of 203 days is normal", f)
    check(m.filing_day("2025-12-02", "2025-04-10") == "2025-10-17", "past 215 days inside it is not", f)
    check(m.filing_day("2026-03-02", "2025-11-01") == "2026-03-02", "a job order after the shutdown is an online filing", f)
    check(m.filing_day("2026-03-02", None) == "2026-03-02", "no job order, no claim", f)

    # A temporary notice never counts, and a company with rows in two states is one company.
    places = m.Places({}, {})
    apps = [("acme", "Acme", "CA", "X", "2025-01-10", None, "2025-06-01"),
            ("acme", "Acme", "WA", "Y", "2025-01-10", None, "2025-06-01")]
    notice = lambda i, st, kind: {"id": i, "employer_slug": "acme", "state": st, "county": None,  # noqa: E731
                                  "notice_date": "2024-05-01", "effective_date": None, "employees": "7", "kind": kind}
    doc = m.plan(apps, [notice("1", "CA", "Layoff Temporary"), notice("2", "WA", "Layoff")], places, {}, {"acme": "Acme"})
    us = doc["areas"][0]
    check((us["within"], us["applications"], us["companies"]) == (1, 2, 1), "a temporary notice counts nothing", f)
    doc = m.plan(apps, [notice("1", "CA", None), notice("2", "WA", None)], places, {}, {"acme": "Acme"})
    row = doc["areas"][0]["rows"][0]
    check(row[2:6] == [2, 2, 2, 14], "two states add up to one company row", f)
    print(f"\n{len(f)} failure(s)" if f else "\nALL PASS")
    return 1 if f else 0


if __name__ == "__main__":
    sys.exit(main())
