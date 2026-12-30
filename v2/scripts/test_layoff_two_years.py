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
    # A filing counts only where its state's list covers the whole two years before it.
    d = m.days_covered
    check(d("TX", "2019-01-04") == ("2024-10-01", None), "a list from 2019 covers every filing", f)
    check(d("GA", "2023-01-17") == ("2024-12-31", None), "a list from January 2023 covers filings from its 730th day", f)
    check(d("OH", "2099-01-06") is None and d("WY", None) is None, "a list too short, or none, covers nothing", f)
    check(d("NY", "2023-01-03") == ("2024-12-31", "2025-03-31"), "New York's stops where its missing months begin", f)
    check(m.narrowest([m.Days("2024-10-01", None), m.Days("2024-12-31", "2025-03-31")]) == ("2024-12-31", "2025-03-31"),
          "an area of two states takes the days both cover", f)
    # A temporary notice never counts, and a company with rows in two states is one company.
    places = m.Places({}, {})
    starts = {"CA": "2019-01-02", "WA": "2019-01-02"}
    apps = [("acme", "Acme", "CA", "X", "2025-01-10", "2025-06-01"),
            ("acme", "Acme", "WA", "Y", "2025-01-10", "2025-06-01")]
    notice = lambda i, st, kind: {"id": i, "employer_slug": "acme", "state": st, "county": None,  # noqa: E731
                                  "notice_date": "2024-05-01", "effective_date": None, "employees": "7", "kind": kind}
    doc = m.plan(apps, [notice("1", "CA", "Layoff Temporary"), notice("2", "WA", "Layoff")], places, {}, {"acme": "Acme"}, starts)
    us = doc["areas"][0]
    check((us["within"], us["applications"], us["companies"]) == (1, 2, 1), "a temporary notice counts nothing", f)
    doc = m.plan(apps, [notice("1", "CA", None), notice("2", "WA", None)], places, {}, {"acme": "Acme"}, starts)
    row = doc["areas"][0]["rows"][0]
    check(row[2:6] == [2, 2, 2, 14], "two states add up to one company row", f)
    # A company's two sponsor pages: the notice linked to one counts for both. A different company's never does.
    names = {"mb": "Maplebear Inc", "mbi": "Maplebear dba Instacart", "us": "Juniper Networks (US)", "j": "Juniper Networks", "sq": "Juniper Square"}
    apps = [(k, names[k], "CA", "X", "2025-01-10", "2025-06-01") for k in names]
    doc = m.plan(apps, [dict(notice("1", "CA", None), employer_slug="mbi"), dict(notice("2", "CA", None), employer_slug="j")], places, {}, names, starts)
    check(sorted(r[0] for r in doc["areas"][0]["rows"]) == ["j", "mb", "mbi", "us"], "one company's pages share its notices", f)
    apps = [("acme", "Acme", "CA", "X", "2025-01-10", "2025-06-01"), ("acme", "Acme", "OH", "Y", "2025-01-10", "2025-06-01")]
    doc = m.plan(apps, [notice("1", "OH", None)], places, {}, {"acme": "Acme"}, {"CA": "2019-01-02", "OH": "2026-01-06"})
    check((doc["areas"][0]["applications"], doc["uncounted"]) == (1, [["OH", 1]]), "a state whose list starts too late is left out and named", f)
    print(f"\n{len(f)} failure(s)" if f else "\nALL PASS")
    return 1 if f else 0


if __name__ == "__main__":
    sys.exit(main())
