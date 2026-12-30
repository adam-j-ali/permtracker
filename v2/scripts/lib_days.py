"""The one day difference for the data scripts.

The Python half of `daysBetween` in convex/lib/time.ts: whole calendar days from one day to the next, negative when the
second is earlier, and None when either side isn't a real "YYYY-MM-DD" day or a date. Both are held to
scripts/data/day_cases.json. A stamp isn't a day: pass its first ten characters.
"""
from __future__ import annotations

import datetime as dt
import functools
import re
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")

_DAY_SHAPE = re.compile(r"\d{4}-\d{2}-\d{2}")


def _day(value: object) -> dt.date | None:
    if isinstance(value, dt.datetime):
        return None
    if isinstance(value, dt.date):
        return value
    return _written_day(value) if isinstance(value, str) else None


# A history file names a few thousand days tens of millions of times: each is read once.
@functools.lru_cache(maxsize=1 << 16)
def _written_day(value: str) -> dt.date | None:
    if not _DAY_SHAPE.fullmatch(value):
        return None
    try:
        return dt.date.fromisoformat(value)
    except ValueError:
        return None


def day_of(value: object) -> str | None:
    """The day a value names: a date's ISO day, or the first ten characters of a day or a stamp. None for nothing."""
    if value is None or value == "":
        return None
    if isinstance(value, dt.date):
        return value.isoformat()[:10]
    return str(value)[:10]


def real_day(value: object) -> str | None:
    """The day a value names when it's a real calendar day ("YYYY-MM-DD", or a stamp's first ten characters), else
    None: a month alone, a blank, February 30. For a column that must hold a day or nothing."""
    d = _day(day_of(value))
    return d.isoformat() if d else None


def days_between(a: object, b: object) -> int | None:
    """Days from a to b, each a "YYYY-MM-DD" day or a date; None when either isn't one."""
    start, end = _day(a), _day(b)
    if start is None or end is None:
        return None
    return (end - start).days


def month_end(month: str) -> str:
    """A month's ("2026-09", or any day in it) last day. A whole month's figures are stamped with it, never its first."""
    y, m = int(month[:4]), int(month[5:7])
    return (dt.date(y + m // 12, m % 12 + 1, 1) - dt.timedelta(days=1)).isoformat()


def today_et(now: dt.datetime | None = None) -> dt.date:
    """Today's Eastern day, the day every date the site shows is in. The server and GitHub's runners keep UTC, where
    after 7 or 8 PM Eastern it's already tomorrow, so no script reads the day from the machine's clock
    (test_eastern_dates.py). `now` must carry its zone."""
    if now is not None and now.tzinfo is None:
        raise ValueError("today_et needs a clock with its zone")
    return (now or dt.datetime.now(dt.timezone.utc)).astimezone(ET).date()
