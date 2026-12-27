#!/usr/bin/env python3
"""The days a delay lawsuit takes: one still open, or sent to another court, never reads as ended or goes missing.

    python3 scripts/test_build_immigration_suit_times.py
"""
from __future__ import annotations

import json
import pathlib
import sys
from datetime import date

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_immigration_suit_times as b  # noqa: E402


def main() -> int:
    # Four ended at 10, 20, 30 and 40 days: the plain shares.
    shares, half = b.share_ended([(10, True), (20, True), (30, True), (40, True)], (15, 30, 40))
    assert (shares, half) == ({15: 0.25, 30: 0.75, 40: 1.0}, 20), (shares, half)
    # One left at day 15 still open: two of the last three aren't two of four. By hand: 3/4, then 1/2 of it, then none.
    shares, half = b.share_ended([(10, True), (15, False), (20, True), (30, True)], (12, 25, 30))
    assert (shares, half) == ({12: 0.25, 25: 0.625, 30: 1.0}, 20), (shares, half)
    assert b.share_ended([(5, False), (9, False)], (30,)) == ({30: 0.0}, None)

    assert (b.court_year(date(2025, 9, 30)), b.court_year(date(2025, 10, 1))) == (2025, 2026)
    through = date(2026, 9, 30)
    row = b.year_row(2025, [
        (date(2024, 10, 1), date(2024, 10, 31), 12), (date(2024, 10, 1), date(2024, 12, 1), 0),
        (date(2025, 9, 30), None, None), (date(2025, 1, 1), date(2025, 7, 1), 6)], through)
    assert row["suits"] == 4 and row["endings"] == {"dropped": 1, "judged": 1}, row
    assert "365" in row["ended"] and row["ended"]["30"] == 0.25, row
    # A year whose newest lawsuit has had 100 days says nothing about 120.
    assert list(b.year_row(2026, [(date(2026, 6, 22), None, None)], through)["ended"]) == ["30", "60", "90"]

    doc = json.loads(b.OUT.read_text())
    assert [r["year"] for r in doc["years"]] == list(range(doc["newest"] - 9, doc["newest"] + 1))
    assert "PLT" not in b.COLUMNS and "DEF" not in b.COLUMNS
    print("ok: open and transferred lawsuits count as still going, and no name is read")
    return 0


if __name__ == "__main__":
    sys.exit(main())
