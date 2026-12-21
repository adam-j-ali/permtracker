"""Tests for gsc_pull.py: which days are read, how rows are kept, and the weekly read of lost and gained pages."""
from __future__ import annotations

import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gsc_pull as g  # noqa: E402

FAILS: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def main() -> int:
    check(g.settled_days(dt.date(2026, 12, 21), 2) == ["2026-12-17", "2026-12-18"], "reads the newest settled days, oldest first")
    rows = g.as_rows("2026-12-18", [{"keys": ["https://permtracker.app/"], "clicks": 7.0, "impressions": 90, "position": 2.345}])
    check(rows == [("2026-12-18", "https://permtracker.app/", 7, 90, 2.35)], f"keeps a row's figures as numbers: {rows}")

    def day(n: int) -> str:
        return (dt.date(2026, 12, 18) - dt.timedelta(days=n)).isoformat()
    pages = ([{"day": day(n), "page": "/a", "clicks": 5, "impressions": 100} for n in range(7, 14)]
             + [{"day": day(n), "page": "/a", "clicks": 1, "impressions": 20} for n in range(0, 7)]
             + [{"day": day(n), "page": "/b", "clicks": 0, "impressions": 50} for n in range(0, 7)]
             + [{"day": day(n), "page": "/tiny", "clicks": 0, "impressions": 5} for n in range(0, 14)])
    w = g.weekly(pages, "2026-12-18")
    check(w["week"] == ["2026-12-12", "2026-12-18"] and w["weekBefore"] == ["2026-12-05", "2026-12-11"], f"names both weeks: {w['week']} {w['weekBefore']}")
    check(w["lost"][0] == {"page": "/a", "before": 700, "after": 140, "change": -560, "clicksBefore": 35, "clicksAfter": 7}, f"names the page that lost: {w['lost']}")
    check([m["page"] for m in w["gained"]] == ["/b"], f"names the page that gained: {w['gained']}")
    check(all(m["page"] != "/tiny" for m in w["lost"] + w["gained"]), "leaves out a page under the floor")
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
