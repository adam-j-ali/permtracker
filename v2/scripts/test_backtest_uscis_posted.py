"""The replay of USCIS's posted times uses only what was posted by then, and never judges a cohort early."""
from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import backtest_uscis_posted as b  # noqa: E402

S = [(date(2024, 1, 1), 6.0), (date(2024, 7, 1), 9.0), (date(2025, 1, 1), 12.0), (date(2025, 4, 1), 5.0), (date(2026, 1, 2), 20.0)]


def test_each_method_reads_only_earlier_postings():
    assert [b.predict(S, i, "posted") for i in range(3)] == [6.0, 9.0, 12.0]
    assert b.predict(S, 1, "trend") is None and b.predict(S, 2, "trend") == 18.0
    assert b.predict(S, 1, "year's longest") == 9.0 and b.predict(S, 3, "year's longest") == 12.0


def test_a_posting_is_scored_once_its_months_have_run_out():
    # Jan 1 2024 + 6 months is Jul 2 (30.4375 days a month): the next posting came in January, too late to stand for it.
    # Jul 1 2024 + 9 months is Apr 1 2025; Jan 1 2025 + 12 is Jan 1 2026.
    assert b.replay(S, "posted") == [(date(2024, 7, 1), 9.0, 5.0), (date(2025, 1, 1), 12.0, 20.0)]


def test_a_report_is_judged_only_when_it_can_be():
    today = date(2026, 12, 22)
    case = lambda decided=None, as_of=None, filed=date(2026, 1, 1): {"filed": filed, "decided": decided, "as_of": as_of}  # noqa: E731
    assert b.judge(case(date(2026, 5, 1)), 6, today) is True
    assert b.judge(case(date(2026, 9, 1)), 6, today) is False
    assert b.judge(case(as_of=date(2026, 8, 1)), 6, today) is False
    assert b.judge(case(as_of=date(2026, 3, 1)), 6, today) is None
    # Filed too recently for the time to have run out: even a quick approval isn't counted.
    assert b.judge(case(date(2026, 11, 1), filed=date(2026, 10, 1)), 6, today) is None


if __name__ == "__main__":
    test_each_method_reads_only_earlier_postings()
    test_a_posting_is_scored_once_its_months_have_run_out()
    test_a_report_is_judged_only_when_it_can_be()
    print("ok")
