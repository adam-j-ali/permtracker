"""When USCIS stops or slows approving a form, and when it starts again, from our own daily counts.

`FormPace.watch` sits in the history load's one read of the file, beside the weekly waits. An approval is a case we were
already following that became approved, whatever the words, on the day the site's daily counts give it. A case first seen
approved isn't counted, nor a day before WATCHED_FROM: read after the fact, a day has lost the approvals a later wording
replaced, and beside a watched day that reads as a stop that never happened (the I-360, December 2026). Each load works
every note out afresh from the days it holds, so nothing is carried over.

A day is judged once it has settled: SETTLE_DAYS old, and COVER of the form's open cases checked again since it. Its
usual is the median of the same weekday over the BASE working days before the change (I-485 Mondays bring a tenth of a
Tuesday), each counted as far as it had been seen at the same age. Weekends, federal holidays and any day the other
forms were near nothing too (an office closed by order, or our own gap) are left out.

  stopped        STOP_DAYS settled days in a row, each under STOP of its usual
  slowed         SLOW_DAYS settled days that together brought SLOW of their usual or less (five let through one-week
                 dips that were over before anyone read them); after BASE days it's the usual pace, and the note ends
  started again  AGAIN_DAYS days in a row over SLOW of their usual

A note is held back when the other forms fell with it, or when fewer than MIN_OTHERS can be compared: then the drop may be
ours or a holiday week's. Counts only: no receipt number is kept.
"""
from __future__ import annotations

import datetime as dt
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Iterator
from statistics import median

from lib_holidays import is_federal_holiday

WATCHED_FROM = "2026-12-01"
SETTLE_DAYS = 3
COVER = 0.90
BASE = 20
MIN_DAY = 40
STOP, STOP_DAYS = 0.15, 3
SLOW, SLOW_DAYS = 0.50, 8
AGAIN_DAYS = 2
AGAIN_SHOWN = 10  # working days "started again" stays up
MIN_OTHERS = 3
OTHERS_LEVEL = 0.70
WEEKDAY_FLOOR = 3  # fewer of a weekday than this in the base: the median of every day stands in


def _day(iso: str) -> dt.date:
    return dt.date.fromisoformat(iso[:10])


class FormPace:
    def __init__(self, decided_day: Callable[[str, str], str | None]) -> None:
        self._decided_day = decided_day
        self.approved: dict[str, Counter] = defaultdict(Counter)  # {form: {(USCIS's day, the day we saw it): cases}}
        self.open: dict[str, Counter] = defaultdict(Counter)  # {form: {the day an open case was last checked: cases}}

    def _close(self, form: str, moved: tuple[str, str], last: tuple[str, str]) -> None:
        usc_on, seen = moved
        if form and seen:
            on = self._decided_day(seen, usc_on) or seen
            if on >= WATCHED_FROM:
                self.approved[form][on, seen] += 1
        if form and last[0] == "waiting":
            self.open[form][last[1]] += 1

    def watch(self, rows: Iterable[tuple]) -> Iterator[tuple]:
        """Pass the history's rows through (receipt, form, status, grp, usc_on, first seen, last seen, ...), counting each
        receipt's first move into approved as the receipt ends."""
        cur, form, moved, last = None, "", ("", ""), ("", "")
        for row in rows:
            if row[0] != cur:
                self._close(form, moved, last)
                cur, form, moved, last = row[0], "", ("", ""), ("", "")
            form = row[1] or form
            if row[3] == "approved" and not moved[1] and last[0] and last[0] != "approved":
                moved = (row[4], row[5])
            last = (row[3], row[6])
            yield row
        self._close(form, moved, last)

    def figures(self, as_of: str) -> dict:
        """The doc the pages read ('uscis_form_pace')."""
        days = _Days(self, as_of)
        forms, held, past = {}, {}, {}
        for form in sorted(days.settled):
            runs = days.runs(form)
            past[form] = runs
            if not runs:
                continue
            run = runs[-1]
            if run["again"] is None:
                if run["held"]:
                    held[form] = run["held"]
                else:
                    forms[form] = _shown(run)
            elif not run["held"] and run["after"] <= AGAIN_SHOWN:
                forms[form] = _shown(run)
        judged = [d[-1].isoformat() for d in days.settled.values() if len(d) >= BASE]
        return {"as_of": as_of, "judged_to": max(judged, default=None), "forms": forms, "held": held, "past": past}


def _shown(run: dict) -> dict:
    return {k: run[k] for k in ("kind", "since", "through", "days", "approved", "usual", "again")}


class _Days:
    """Each form's settled working days with their counts, and the notes they add up to."""

    def __init__(self, pace: FormPace, as_of: str) -> None:
        self.as_of = _day(as_of)
        self.settled: dict[str, list[dt.date]] = {}
        self._whole: dict[str, Counter] = {}
        self._late: dict[str, dict[dt.date, list[int]]] = {}
        for form, cases in pace.approved.items():
            whole: Counter = Counter()
            late: dict[dt.date, list[int]] = defaultdict(list)
            for (on, seen), n in cases.items():
                d = _day(on)
                whole[d] += n
                late[d] += [(_day(seen) - d).days] * n
            newest = self._newest(pace.open.get(form) or Counter())
            since = _day(WATCHED_FROM)
            span = (newest - since).days
            work = [since + dt.timedelta(days=i) for i in range(span + 1)]
            self.settled[form] = [d for d in work if d.weekday() < 5 and not is_federal_holiday(d)]
            self._whole[form], self._late[form] = whole, late
        self._level = {f: self._levels(f) for f in self.settled}

    def _newest(self, checked: Counter) -> dt.date:
        """The newest day old enough whose open cases have been checked again since, bar 1 - COVER of them."""
        day, total = self.as_of - dt.timedelta(days=SETTLE_DAYS), sum(checked.values())
        while total and sum(n for last, n in checked.items() if last > day.isoformat()) < COVER * total and (self.as_of - day).days < 60:
            day -= dt.timedelta(days=1)
        return day

    def count(self, form: str, day: dt.date, age: int) -> int:
        """The day's approvals as far as they'd been seen `age` days after it."""
        return sum(1 for x in self._late[form].get(day, ()) if x <= age)

    def _levels(self, form: str) -> dict[dt.date, float]:
        """Each day over the median of the BASE days before it, for the busy ones: how the form was doing that day."""
        days, out = self.settled[form], {}
        counts = [self._whole[form][d] for d in days]
        for i in range(BASE, len(days)):
            mid = median(counts[i - BASE:i])
            if mid >= MIN_DAY:
                out[days[i]] = counts[i] / mid
        return out

    def others(self, form: str, days: list[dt.date]) -> float | None:
        """How the other busy forms did over `days`, as a share of their usual; None when too few can be compared."""
        got = []
        for f, level in self._level.items():
            held = [level[d] for d in days if d in level]
            if f != form and len(held) == len(days):
                got.append(sum(held) / len(held))
        return median(got) if len(got) >= MIN_OTHERS else None

    def usual(self, form: str, base: list[dt.date], day: dt.date) -> float:
        age = (self.as_of - day).days
        same = [self.count(form, d, age) for d in base if d.weekday() == day.weekday()]
        return median(same if len(same) >= WEEKDAY_FLOOR else [self.count(form, d, age) for d in base])

    def runs(self, form: str) -> list[dict]:
        """Every stop and slowdown these days hold, oldest first."""
        def shut(d: dt.date) -> bool:
            level = self.others(form, [d])
            return level is not None and level < STOP

        days = [d for d in self.settled[form] if not shut(d)]
        n = [self.count(form, d, (self.as_of - d).days) for d in days]
        out: list[dict] = []
        now: dict | None = None
        free = BASE
        for k in range(BASE, len(days)):
            if now is None:
                for kind, length in (("stopped", STOP_DAYS), ("slowed", SLOW_DAYS)):
                    s = k - length + 1
                    if s < free:
                        continue
                    base = days[s - BASE:s]
                    want = [self.usual(form, base, d) for d in days[s:k + 1]]
                    if median(self.count(form, d, 999) for d in base) < MIN_DAY or min(want) <= 0:
                        continue
                    if (all(a < STOP * w for a, w in zip(n[s:k + 1], want)) if kind == "stopped"
                            else sum(n[s:k + 1]) <= SLOW * sum(want)):
                        now = {"kind": kind, "at": s, "base": base, "known": k}
                        break
                continue
            want = [self.usual(form, now["base"], d) for d in days[k - STOP_DAYS + 1:k + 1]]
            if now["kind"] == "slowed" and all(a < STOP * w for a, w in zip(n[k - STOP_DAYS + 1:k + 1], want)):
                now |= {"kind": "stopped", "at": max(now["at"], k - STOP_DAYS + 1)}
            if now["kind"] == "slowed" and k - now["at"] >= BASE:
                now, free = None, k
                continue
            back = k - AGAIN_DAYS + 1
            if back > now["known"] and all(a > SLOW * w for a, w in zip(n[back:k + 1], want[-AGAIN_DAYS:])):
                out.append(self._run(form, days, n, now, back, len(days) - 1 - k))
                now, free = None, back
        if now:
            out.append(self._run(form, days, n, now, None, 0))
        return out

    def _run(self, form: str, days: list[dt.date], n: list[int], now: dict, back: int | None, after: int) -> dict:
        s, end = now["at"], len(days) if back is None else back
        level = self.others(form, days[s:end])
        held = (f"fewer than {MIN_OTHERS} other forms to compare with" if level is None
                else f"the other forms fell with it, to {level:.0%} of their usual" if level < OTHERS_LEVEL else None)
        return {"kind": now["kind"], "since": days[s].isoformat(), "known": days[now["known"]].isoformat(),
                "through": days[end - 1].isoformat(), "days": end - s, "approved": sum(n[s:end]),
                "usual": round(sum(self.usual(form, now["base"], d) for d in days[s:end])),
                "again": None if back is None else days[back].isoformat(), "after": after, "held": held}
