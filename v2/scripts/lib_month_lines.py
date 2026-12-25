"""How a filing month empties out: of the cases filed in a month, how many were still open at the end of each finished week.

`MonthLines.watch` sits in the history load's one read of the file and walks the last loaded cases file beside it (both
run in receipt order), which gives each case its filing month and the cases looked at only once. A case's state at a
week's end is its newest status dated on or before it. A decision takes the day USCIS's notice gives, else the day it was
first seen. A case first seen still open was open every day before that. One first seen already decided, with no day on
its notice, can't be placed in the weeks before, so it's left out.

A week is drawn for a month only once the month has ended. A month whose cases stand somewhere else than the figures the
pages already show for it is left out: the numbers given out around a holiday can't all be placed in one month, and the
page never carries two answers to one question. Counts only: no receipt number leaves the load.
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import os
from collections import Counter
from collections.abc import Callable, Iterable, Iterator

KEY = "uscis_month_lines"
# The first Sunday that ends a week in which every open case was being looked at again.
WEEKS_FROM = "2026-12-06"
WEEKS = 53
# Two years of filing months to pick from, and the same month a year earlier for each.
MONTHS = 36
OPEN = frozenset({"waiting", "rfe"})
# How far, in points, a month's share open may stand from the pages' own figure for it.
AGREE_POINTS = 2.0

SHARE_MIN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "floors.json"), encoding="utf-8"))["floors"]["share"]["min"]


def week_ends(settled: dt.date | None) -> list[str]:
    """The Sundays from WEEKS_FROM to the last one our checks have finished with, at most WEEKS, oldest first."""
    if not settled:
        return []
    last = settled - dt.timedelta(days=(settled.weekday() + 1) % 7)
    first = dt.date.fromisoformat(WEEKS_FROM)
    n = (last - first).days // 7 + 1
    return [(last - dt.timedelta(days=7 * i)).isoformat() for i in range(min(n, WEEKS) - 1, -1, -1)] if n > 0 else []


def month_end(month: str) -> str:
    y, m = int(month[:4]), int(month[5:7])
    return (dt.date(y + m // 12, m % 12 + 1, 1) - dt.timedelta(days=1)).isoformat()


class MonthLines:
    """`decided_day` is the load's own rule for the day a notice gives (scripts/ingest_uscis_sample.py)."""

    def __init__(self, cases: Iterable[str] | None, settled: dt.date | None, decided_day: Callable[[str, str], str | None]) -> None:
        self.weeks = week_ends(settled) if cases is not None else []
        self._decided = decided_day
        self._cases = csv.reader(cases) if self.weeks else iter(())
        next(self._cases, None)
        at = settled.year * 12 + settled.month - 1 - MONTHS if settled else 0
        self._since = f"{at // 12}-{at % 12 + 1:02d}"
        self._row: list[str] | None = next(self._cases, None)
        # {(form, month, open now, open at each week's end): cases}; None for a week the case can't be placed in.
        self._tally: Counter = Counter()

    def _state(self, runs: list[tuple[str, str, str]]) -> tuple[bool | None, ...]:
        """Open at each week's end, from a case's statuses in order as (group, the notice's day, first seen)."""
        group, noted, seen = runs[0]
        if group in OPEN:
            days = [("", True)]
        else:
            days = [(noted if noted and noted <= seen else seen, False)]
        unknown = group not in OPEN and not (noted and noted <= seen)
        for group, noted, seen in runs[1:]:
            days.append((seen, True) if group in OPEN else (self._decided(seen, noted) or seen, False))
        out: list[bool | None] = []
        for week in self.weeks:
            now: bool | None = None if unknown else True
            for day, is_open in days:
                if day <= week:
                    now = is_open
            out.append(now)
        return tuple(out)

    def _count(self, row: list[str], runs: list[tuple[str, str, str]]) -> None:
        form, group, month = row[1], row[2], row[-2]
        if form and month >= self._since:
            self._tally[form, month, group in OPEN, self._state(runs or [(group, "", row[4])])] += 1

    def _reach(self, receipt: str, runs: list[tuple[str, str, str]]) -> None:
        """Count every case up to `receipt`, that one by its own history and the ones before it by their only look."""
        while self._row and self._row[0] < receipt:
            self._count(self._row, [])
            self._row = next(self._cases, None)
        if self._row and self._row[0] == receipt:
            self._count(self._row, runs)
            self._row = next(self._cases, None)

    def watch(self, rows: Iterable[tuple]) -> Iterator[tuple]:
        """Pass the history's rows through (receipt, form, status, group, notice's day, first seen, ...), in receipt order."""
        if not self.weeks:
            yield from rows
            return
        cur, runs = "", []
        for row in rows:
            if row[0] != cur:
                if cur:
                    self._reach(cur, runs)
                cur, runs = row[0], []
            runs.append((row[3], row[4], row[5]))
            yield row
        if cur:
            self._reach(cur, runs)
        while self._row:
            self._count(self._row, [])
            self._row = next(self._cases, None)

    def figures(self, shown: dict) -> dict | None:
        """The doc the pages read: {"weeks": [Sunday, ...], "forms": {form: [[month filed, cases, [open at each week's
        end, null before the month ended]], ...]}}, months oldest first, from SHARE_MIN cases. `shown` is the by_month of
        'uscis_sample_months'. None when no week has finished, so the last document stays."""
        if not self.weeks:
            return None
        cases: Counter = Counter()
        now: Counter = Counter()
        still: dict[tuple[str, str], list[int]] = {}
        for (form, month, open_now, states), n in self._tally.items():
            now[form, month, open_now] += n
            if None in states:
                continue
            cases[form, month] += n
            line = still.setdefault((form, month), [0] * len(self.weeks))
            for i, is_open in enumerate(states):
                line[i] += n if is_open else 0
        forms: dict[str, list] = {}
        for form, month in sorted(cases):
            ended = month_end(month)
            if cases[form, month] < SHARE_MIN or ended > self.weeks[-1] or not self._agrees(now, shown, form, month):
                continue
            line = [k if ended <= week else None for week, k in zip(self.weeks, still[form, month])]
            forms.setdefault(form, []).append([month, cases[form, month], line])
        return {"weeks": self.weeks, "forms": forms}

    @staticmethod
    def _agrees(now: Counter, shown: dict, form: str, month: str) -> bool:
        groups = ((shown.get(month) or {}).get(form) or {}).get("groups")
        if not groups:
            return False
        ours = now[form, month, True] / (now[form, month, True] + now[form, month, False])
        return abs(100 * (ours - sum(groups[g]["share"] for g in OPEN if g in groups))) <= AGREE_POINTS
