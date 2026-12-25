"""How long premium I-140s take, in business days from the day USCIS received them, by the week USCIS approved them.

USCIS never says on a case's page that a petition is premium. Speed says it: without premium an I-140 waits months, and
nothing else comes back inside the 15 business days of 8 CFR 106.4(e). So an online I-140 approved within CAP business
days of being received is read as premium. The petitions with a 45-business-day clock (a national interest waiver, an
EB-1C) mostly take longer than that and can't be told from the regular line, so the count is the 15-day kind's. A petition
asked for evidence first, denied, or moved to premium after it was filed isn't in it either.

The received day is USCIS's own words where the sample holds them. A petition approved in days was usually never seen as
"received", and leaving it out would leave out the fastest, so any other takes the middle of the nearest NEAR receipt
numbers with a known day, any form (USCIS gives online numbers out in order), at most REACH numbers away and at least
NEAR_FLOOR of them. The rule's error is measured each run on the I-140s whose own day is known, and is in the document.

It reads no rows of its own: lib_weekly_waits.WeeklyWaits already works out each receipt's received day and first approval
in the history load's one read of the file, and hands them to `add`. A week counts once our checks have finished with its
Sunday (`settled`), so nothing after that day is in a figure. Business days are the premium clock's (lib_premium_clock).
Counts only: no receipt number is kept in the document.
"""
from __future__ import annotations

import datetime as dt
import re
from array import array
from bisect import bisect_left
from collections import Counter

from lib_premium_clock import business_days

FORM = "I-140"
CAP = 16  # the 15-business-day clock and one more, for a received day a day out
NEAR = 30
NEAR_FLOOR = 5
REACH = 400
WEEKS = 13
MIN_WEEK = 100  # approvals a week needs to be shown
LEAD_DAYS = 45  # received days read before the first week, past CAP business days with room for a holiday or two
ONLINE = re.compile(r"^IOE\d{10}$")


def quartile(counts: list[int], share: float) -> int:
    """The day by which `share` of the cases were approved; `counts` is the cases by business day."""
    want, seen = share * sum(counts), 0
    for day, n in enumerate(counts):
        seen += n
        if n and seen >= want:
            return day
    return len(counts) - 1


class PremiumSpeed:
    def __init__(self, settled: dt.date | None) -> None:
        """`settled` is the newest day our checks have finished with; without one nothing is counted."""
        self.sunday = None if settled is None else settled - dt.timedelta(days=settled.isoweekday() % 7)
        self.monday = None if self.sunday is None else self.sunday - dt.timedelta(days=7 * WEEKS - 1)
        self._from = "9999" if self.monday is None else self.monday.isoformat()
        self._near_from = "9999" if self.monday is None else (self.monday - dt.timedelta(days=LEAD_DAYS)).isoformat()
        self._to = "" if self.sunday is None else self.sunday.isoformat()
        # Receipts arrive in order, so the numbers are sorted as they're kept.
        self._numbers, self._days = array("q"), array("l")
        self._approved: list[tuple[int, str, str]] = []

    def add(self, receipt: str, form: str, received: str, approved: str) -> None:
        """One receipt: USCIS's received day and the day its approval gives ("" for neither)."""
        near = received >= self._near_from
        decided = form == FORM and self._from <= approved <= self._to
        if not (near or decided) or not ONLINE.match(receipt):
            return
        number = int(receipt[3:])
        if near:
            self._numbers.append(number)
            self._days.append(dt.date.fromisoformat(received).toordinal())
        if decided:
            self._approved.append((number, received, approved))

    def near_day(self, number: int) -> str | None:
        """The middle received day of the nearest known numbers, the number itself left out; None with too few."""
        at = bisect_left(self._numbers, number)
        after = at + (at < len(self._numbers) and self._numbers[at] == number)
        side = NEAR // 2
        got = [i for i in (*range(max(0, at - side), at), *range(after, min(len(self._numbers), after + side)))
               if abs(self._numbers[i] - number) <= REACH]
        if len(got) < NEAR_FLOOR:
            return None
        days = sorted(self._days[i] for i in got)
        return dt.date.fromordinal(days[len(days) // 2]).isoformat()

    def figures(self, as_of: str) -> dict:
        """The doc the pages read ('uscis_premium_speed'): `weeks` is [[Monday, [approvals on business day 0, 1, ... CAP]]],
        oldest first, a week under MIN_WEEK left out. `rule` is how the neighbours' day compares with USCIS's own on the
        I-140s that have one: [how many, the same business day, one off]. `dated` is how the shown weeks' cases got their
        received day: [USCIS's own words, the numbers around them]; `undated` had neither."""
        weeks: dict[str, list[int]] = {}
        dated: dict[str, list[int]] = {}
        rule: Counter = Counter()
        undated = 0
        for number, received, approved in self._approved:
            near = self.near_day(number)
            own = received if received and received <= approved else None
            if own and near:
                off = abs(business_days(near, own))
                rule["n"] += 1
                rule["same"] += off == 0
                rule["one"] += off == 1
            start = own or near
            if start is None:
                undated += 1
                continue
            took = business_days(start, approved)
            if start > approved or took > CAP:
                continue
            day = dt.date.fromisoformat(approved)
            monday = (day - dt.timedelta(days=day.weekday())).isoformat()
            weeks.setdefault(monday, [0] * (CAP + 1))[took] += 1
            dated.setdefault(monday, [0, 0])[0 if own else 1] += 1
        shown = sorted(w for w, counts in weeks.items() if sum(counts) >= MIN_WEEK)
        return {"as_of": as_of, "through": self._to or None, "cap": CAP, "min_week": MIN_WEEK,
                "weeks": [[w, weeks[w]] for w in shown],
                "dated": [sum(dated[w][i] for w in shown) for i in (0, 1)], "undated": undated,
                "rule": [rule["n"], rule["same"], rule["one"]]}


def summary_line(doc: dict) -> str:
    """The newest week in words, for the run's log."""
    if not doc["weeks"]:
        return "premium I-140s: no week has enough approvals"
    monday, counts = doc["weeks"][-1]
    n, same, one = doc["rule"]
    return (f"premium I-140s: {len(doc['weeks'])} weeks; from {monday}, {sum(counts):,} approvals, median "
            f"{quartile(counts, 0.5)} business days, middle half {quartile(counts, 0.25)} to {quartile(counts, 0.75)}; "
            f"neighbours' day the same on {same:,} of {n:,}, one off on {one:,}")
