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
    # A temporary notice never counts, and a company with rows in two states is one company.
    places = m.Places({}, {})
    apps = [("acme", "Acme", "CA", "X", "2025-01-10", "2025-06-01"),
            ("acme", "Acme", "WA", "Y", "2025-01-10", "2025-06-01")]
    notice = lambda i, st, kind: {"id": i, "employer_slug": "acme", "state": st, "county": None,  # noqa: E731
                                  "notice_date": "2024-05-01", "effective_date": None, "employees": "7", "kind": kind}
    doc = m.plan(apps, [notice("1", "CA", "Layoff Temporary"), notice("2", "WA", "Layoff")], places, {}, {"acme": "Acme"})
    us = doc["areas"][0]
    check((us["within"], us["applications"], us["companies"]) == (1, 2, 1), "a temporary notice counts nothing", f)
    doc = m.plan(apps, [notice("1", "CA", None), notice("2", "WA", None)], places, {}, {"acme": "Acme"})
    row = doc["areas"][0]["rows"][0]
    check(row[2:6] == [2, 2, 2, 14], "two states add up to one company row", f)
    # A company's two sponsor pages: the notice linked to one counts for both. A different company's never does.
    names = {"mb": "Maplebear Inc", "mbi": "Maplebear dba Instacart", "us": "Juniper Networks (US)", "j": "Juniper Networks", "sq": "Juniper Square"}
    apps = [(k, names[k], "CA", "X", "2025-01-10", "2025-06-01") for k in names]
    doc = m.plan(apps, [dict(notice("1", "CA", None), employer_slug="mbi"), dict(notice("2", "CA", None), employer_slug="j")], places, {}, names)
    check(sorted(r[0] for r in doc["areas"][0]["rows"]) == ["j", "mb", "mbi", "us"], "one company's pages share its notices", f)
    print(f"\n{len(f)} failure(s)" if f else "\nALL PASS")
    return 1 if f else 0


if __name__ == "__main__":
    sys.exit(main())
