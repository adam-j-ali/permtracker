"""DOL's working days, for the scripts: the site's federal holiday rules and
the day DOL decided something our sweep saw.

The holidays are a port of getFederalHolidays in
convex/lib/perm/dates/holidays.ts (5 U.S.C. 6103, Inauguration Day every
four years from 2021, a weekend holiday observed on the Friday before or the
Monday after). Both are held to scripts/fixtures/federal_holidays.json, the
TypeScript by convex/lib/perm/dates/__tests__/holidays-fixture.test.ts and
this file by scripts/test_holidays.py, so the two can't drift.

The decision day (Oct 15 2026): FLAG shows a wage request's new status the
day DOL decides it, and our morning sweep reads it the next morning (in the
month to Oct 15, 20,803 of 22,425 decisions were first seen between 5 and
6 AM Eastern, and almost all the rest by 10 AM). So a status first seen
before noon Eastern was decided on an earlier day: the day before. A status
seen from noon on (the 5-minute check of watched cases) was decided that day.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Callable

from lib_db import ET

# The day DOL decided a status a pass first saw (D5, Nov 25 2026). From RULE_FROM_MS it's the site's DOL day, which
# starts at 7 AM Eastern (src/lib/dolDay.ts, DOL_DAY_STARTS_HOUR): the wage requests are read every hour since Nov 23,
# and on Nov 24 their decisions first appeared from 8 AM to 7 PM (92 of 339 between 8 and noon), so a status seen at
# 10 AM was decided that morning. Before it, a status seen before noon was decided the day before: every sighting then
# came from the 5 AM pass, where the two rules agree, and the noon rule keeps the days and grades already recorded.
# Deadlines counted from a sighting keep the noon rule on purpose (convex/lib/alertNextSteps.ts): never late.
DOL_DAY_STARTS_HOUR = 7
SEEN_NEXT_MORNING_BEFORE_HOUR = 12
RULE_FROM_MS = 1795582800000  # Wed Nov 25 2026, 00:00 Eastern


def _nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    """The nth weekday (0 = Monday, as date.weekday) of a month."""
    first = date(year, month, 1)
    return first + timedelta(days=(weekday - first.weekday()) % 7 + (n - 1) * 7)


def _last_weekday(year: int, month: int, weekday: int) -> date:
    nxt = date(year + month // 12, month % 12 + 1, 1)
    last = nxt - timedelta(days=1)
    return last - timedelta(days=(last.weekday() - weekday) % 7)


def _observed(d: date) -> date:
    """Saturday is observed on Friday, Sunday on Monday."""
    if d.weekday() == 5:
        return d - timedelta(days=1)
    if d.weekday() == 6:
        return d + timedelta(days=1)
    return d


def federal_holidays(year: int) -> list[tuple[str, date]]:
    """getFederalHolidays(year): (name, observed date), in the TypeScript's order."""
    out = [
        ("New Year", _observed(date(year, 1, 1))),
        ("Juneteenth", _observed(date(year, 6, 19))),
        ("Independence Day", _observed(date(year, 7, 4))),
        ("Veterans Day", _observed(date(year, 11, 11))),
        ("Christmas", _observed(date(year, 12, 25))),
        ("MLK Day", _nth_weekday(year, 1, 0, 3)),
        ("Presidents Day", _nth_weekday(year, 2, 0, 3)),
        ("Memorial Day", _last_weekday(year, 5, 0)),
        ("Labor Day", _nth_weekday(year, 9, 0, 1)),
        ("Columbus Day", _nth_weekday(year, 10, 0, 2)),
        ("Thanksgiving", _nth_weekday(year, 11, 3, 4)),
    ]
    # Inauguration Day (5 U.S.C. 6103(c)): a Sunday moves to Monday; a Saturday isn't observed on another day (OPM, 2029).
    if year >= 2021 and (year - 2021) % 4 == 0 and date(year, 1, 20).weekday() != 5:
        out.append(("Inauguration Day", _observed(date(year, 1, 20))))
    return out


_cache: dict[int, set[date]] = {}


def _holidays_of(year: int) -> set[date]:
    if year not in _cache:
        _cache[year] = {h for _, h in federal_holidays(year)}
    return _cache[year]


def is_federal_holiday(d: date) -> bool:
    """isFederalHoliday: the date's own year's list, and for a December date the next year's too, as the TypeScript
    does. New Year's Day on a Saturday is observed on December 31 of the year before (Dec 31, 2027)."""
    return d in _holidays_of(d.year) or (d.month == 12 and d in _holidays_of(d.year + 1))


def is_business_day(d: date) -> bool:
    """A weekday that isn't a federal holiday (isBusinessDay): what a legal count counts, and a day DOL certifies LCAs."""
    return d.weekday() < 5 and not is_federal_holiday(d)


_CLOSED = frozenset(date.fromisoformat(c["day"]) for c in json.loads(
    (Path(__file__).resolve().parent / "data" / "federal_closings.json").read_text())["closings"])


def is_dol_workday(d: date) -> bool:
    """A day federal offices were open (federalOfficesOpen, dates/closings.ts): a business day no executive order closed.
    DOL's PERM, wage request and H-2 work all but stops on an ordered closing; its LCAs don't."""
    return is_business_day(d) and d not in _CLOSED


def decided_on(seen_ms: int) -> date:
    """The day DOL decided a status our sweep first saw at `seen_ms`."""
    t = datetime.fromtimestamp(seen_ms / 1000, ET)
    starts = DOL_DAY_STARTS_HOUR if seen_ms >= RULE_FROM_MS else SEEN_NEXT_MORNING_BEFORE_HOUR
    return t.date() - timedelta(days=1) if t.hour < starts else t.date()


def dol_day_starts(d: date) -> datetime:
    """When DOL's day d begins on our clock, the boundary decided_on reads: 7 AM Eastern from RULE_FROM_MS, noon before."""
    midnight = datetime(d.year, d.month, d.day, tzinfo=ET)
    hour = DOL_DAY_STARTS_HOUR if midnight.timestamp() * 1000 >= RULE_FROM_MS else SEEN_NEXT_MORNING_BEFORE_HOUR
    return datetime(d.year, d.month, d.day, hour, tzinfo=ET)


def next_workday(d: date, works: Callable[[date], bool] = is_dol_workday) -> date:
    """The first DOL working day on or after d. `works` is another count's own rule for a day (the premium clock's)."""
    while not works(d):
        d += timedelta(days=1)
    return d


def add_workdays(d: date, n: int, works: Callable[[date], bool] = is_dol_workday) -> date:
    """n working days after d (n >= 1), counting the first working day after d as 1."""
    while n > 0:
        d += timedelta(days=1)
        if works(d):
            n -= 1
    return d


def workdays_between(a: date, b: date, works: Callable[[date], bool] = is_dol_workday) -> int:
    """Signed working days from a to b. A day DOL doesn't work counts as the
    working day after it, so Saturday to the next Tuesday is 2 and Friday to
    Monday is 1."""
    a2, b2 = next_workday(a, works), next_workday(b, works)
    lo, hi, sign = (a2, b2, 1) if b2 >= a2 else (b2, a2, -1)
    n, d = 0, lo
    while d < hi:
        d += timedelta(days=1)
        n += works(d)
    return sign * n
