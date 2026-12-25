"""What became of the I-130s and I-129Fs filed each month: a record, never a forecast.

`FiledMonths.watch` sits in the history load's one read of the file. For both forms it counts the cases decided in the
RECENT_DAYS days to the last one our checks have finished with, by the month they were filed. The I-129F is filed on
paper, so the sample's own months (`by_month`) don't hold it: each of its filing months is counted here too, by where its
cases stand now. The I-130's months come from the sample, so its pages never carry two counts of one thing.

A case's filing day is its own "Case Was Received" day, else the median received day of the 1,000 numbers around it (the
10,000 when those hold too few). An I-130's month is the one the cases file gives it.

An I-129F's wait is counted from WAITS_FROM: before it most notices carry the day the case went to the Department of
State, which replaced the day it was approved. An I-130's do too, but three days apart (97% of 3,037 seen making both
moves, December 2026). Counts only: the I-130 receipts held for their month never leave the load.
"""
from __future__ import annotations

import datetime as dt
import json
import math
import os
from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator

from lib_weekly_waits import APPROVAL, RANGE_FLOOR, RECEIVED, quantile

SENT_ON = "Case Was Sent To The Department of State"
ONLINE, PAPER = "I-130", "I-129F"
RECENT_DAYS = 28
WAITS_FROM = "2026-07-01"
MONTHS = 36
ENDED = frozenset({"denied", "closed", "revoked", "withdrawn"})
OPEN = frozenset({"waiting", "rfe"})
NEAR, WIDE = 10, 9  # characters of a receipt: 1,000 numbers, and 10,000

_FLOORS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "floors.json"), encoding="utf-8"))["floors"]
SHARE_MIN, MEDIAN_MIN = _FLOORS["share"]["min"], _FLOORS["median"]["min"]


class FiledMonths:
    def __init__(self, settled: dt.date | None) -> None:
        self.settled = settled
        self._from = (settled - dt.timedelta(days=RECENT_DAYS - 1)).isoformat() if settled else ""
        self._to = settled.isoformat() if settled else ""
        self.recent: dict[str, str] = {}  # {an I-130's receipt: "approved" or "ended"}, decided in the recent days
        self._received: dict[str, Counter] = defaultdict(Counter)
        # {(range, own received day, what became of it, decided in the recent days, approval day it can be timed by): cases}
        self._paper: Counter = Counter()

    def _close(self, receipt: str, form: str, received: str, approved: tuple[str, str], last: tuple[str, str]) -> None:
        if received and not receipt.startswith("IOE"):
            for size in (NEAR, WIDE):
                self._received[receipt[:size]][received] += 1
        if form not in (ONLINE, PAPER) or last[0] == "rejected":
            return
        # A case State sent back reads as waiting again: it was approved all the same.
        ended = last[0] if last[0] in ENDED else "approved" if approved[0] or last[0] == "approved" else "open"
        timed = approved[0] if approved[1] in APPROVAL else ""
        on = last[1] if ended in ENDED else (approved[0] if form == ONLINE and approved[1] == SENT_ON else timed)
        recent = ended != "open" and self._from <= on <= self._to
        if form == PAPER:
            self._paper[receipt[:NEAR], received, ended, recent, timed if WAITS_FROM <= timed <= self._to else ""] += 1
        elif recent:
            self.recent[receipt] = "approved" if ended == "approved" else "ended"

    def watch(self, rows: Iterable[tuple]) -> Iterator[tuple]:
        """Pass the history's rows through (receipt, form, status, grp, usc_on, ...), counting each receipt as it ends."""
        cur, form, received, approved, last = "", "", "", ("", ""), ("", "")
        for row in rows:
            if row[0] != cur:
                if cur and self.settled:
                    self._close(cur, form, received, approved, last)
                cur, form, received, approved, last = row[0], "", "", ("", ""), ("", "")
            form = row[1] or form
            if row[3] == "approved":
                if row[4] and (not approved[0] or row[4] < approved[0]):
                    approved = (row[4], row[2])
            elif row[4] and row[3] == "waiting" and row[2].startswith(RECEIVED) and (not received or row[4] < received):
                received = row[4]
            if row[3] != last[0]:
                last = (row[3], row[4])
            yield row
        if cur and self.settled:
            self._close(cur, form, received, approved, last)

    def figures(self, as_of: str, months_of: dict[str, str]) -> dict | None:
        """The doc the pages read ('uscis_filed_months'); None when no finished day is known, so the last one stays.
        `months_of` is each recent I-130's filing month. A form's `months` rows are [month, cases, approved, denied or
        closed, withdrawn, open], newest first, from SHARE_MIN cases; `recent` is {month: [approved, ended another way]};
        `waits` is [[month approved, approvals, median days]] from MEDIAN_MIN approvals."""
        if not self.settled:
            return None
        online: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        for receipt, what in self.recent.items():
            if months_of.get(receipt):
                online[months_of[receipt]][what != "approved"] += 1
        days: dict[str, tuple[int, int]] = {}
        for key, held in self._received.items():
            if sum(held.values()) >= RANGE_FLOOR:
                got = [(dt.date.fromisoformat(d).toordinal(), float(n)) for d, n in sorted(held.items())]
                days[key] = quantile(got, 0.5), quantile(got, 0.75) - quantile(got, 0.25)
        months: dict[str, Counter] = defaultdict(Counter)
        paper: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        waits: dict[str, Counter] = defaultdict(Counter)
        widths: Counter = Counter()
        for (near, own, what, recent, timed), n in self._paper.items():
            span = days.get(near) or days.get(near[:WIDE])
            if not own and not span:
                continue
            filed = dt.date.fromisoformat(own).toordinal() if own else span[0]
            month = dt.date.fromordinal(filed).isoformat()[:7]
            months[month][what] += n
            if recent:
                paper[month][what != "approved"] += n
            if timed and (wait := dt.date.fromisoformat(timed).toordinal() - filed) >= 0:
                waits[timed[:7]][wait] += n
                if not own:
                    widths[span[1]] += n
        rows = []
        for month in sorted((m for m in months if m < as_of[:7]), reverse=True)[:MONTHS]:
            c = months[month]
            if sum(c.values()) >= SHARE_MIN:
                rows.append([month, sum(c.values()), c["approved"], c["denied"] + c["closed"] + c["revoked"], c["withdrawn"], c["open"]])
        within = quantile([(w, float(n)) for w, n in sorted(widths.items())], 0.5) if widths else 0
        return {"as_of": as_of, "to": self._to, "recent_days": RECENT_DAYS, "forms": {
            ONLINE: {"recent": dict(sorted(online.items()))},
            PAPER: {"months": rows, "recent": dict(sorted(paper.items())), "dated_within": max(1, math.ceil(within / 2)),
                    "waits": [[m, sum(c.values()), quantile([(w, float(n)) for w, n in sorted(c.items())], 0.5)]
                              for m, c in sorted(waits.items()) if sum(c.values()) >= MEDIAN_MIN]}}}
