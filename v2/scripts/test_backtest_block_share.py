#!/usr/bin/env python3
"""The block replay's counting: what a block looked like on a day, and what the 30 days after it held."""
from __future__ import annotations

import datetime as dt
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from backtest_block_share import brier, readings  # noqa: E402


def main() -> int:
    d = dt.date
    rows = [("I-765", "approved", "2026-02-10", 0, 100), ("I-765", "denied", "2026-02-20", 0, 20),
            ("I-765", "approved", "2026-03-15", 0, 60), ("I-765", "waiting", "2026-01-01", 1, 120),
            ("I-765", "withdrawn", "2026-02-01", 0, 500)]
    got = readings(rows, d(2026, 1, 1), d(2026, 4, 5))
    assert [g[0] for g in got] == [d(2026, 2, 1), d(2026, 3, 1)], got
    # March 1: 100 of 300 approved, 120 decided, so 180 wait and March 15's 60 were decided within 30 days.
    assert got[1][1] == 100 / 300 and got[1][3:] == (180, 60), got
    assert got[1][2] == 120 / 300, "the 30 days before: 120 of the 300 waiting then"
    assert readings(rows[:1], d(2026, 1, 1), d(2026, 4, 5)) == [], "under 200 cases says nothing"
    assert brier([(1.0, 10, 10)]) == 0 and brier([(0.0, 10, 10)]) == 1 and abs(brier([(0.5, 10, 5)]) - 0.25) < 1e-9
    print("ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
