"""How many days late December's slowdown adds to a queue's wait, the scripts' copy of the site's one rule.

The twin of `yearEndDays` and `seasonFactor` in convex/lib/perm/calculators/decisionPace.ts, held to the same
answers by scripts/fixtures/pace_walk.json (scripts/test_pace_walk.py and decisionPace.test.ts both read it).

A PERM date is the cases ahead over the calendar pace DOL has kept, holidays and all, plus what this adds: a
weekday from December 21 to 31 decides 0.67 of a normal one's cases, the median of the ten seasons 2015 to 2024 in
DOL's own disclosure files (`daily_decisions`, source dol-disclosure), against the working days of the five weeks
before Thanksgiving. Nine of the ten ran at 0.72 or less.

From Nov 4 to Dec 14 2026 the site walked DOL's whole calendar instead (each federal holiday a closed day, the Friday
after Thanksgiving at 0.43, January 2 to 5 at 0.67). Replayed on the scorecard's frozen predictions the flat pace was
closer (692 graded, 0.4 days on average, 95% interval 0.13 to 0.67), and on DOL's ten seasons the holidays alone
gained nothing; late December carried the whole gain (estimates.md, "Dec 14 2026").
"""
from __future__ import annotations

from datetime import date, timedelta

LATE_DECEMBER = 0.67
MAX_WALK_DAYS = 1400  # MAX_HORIZON_DAYS in decisionPace.ts


def season_factor(d: date) -> float:
    """A weekday's share of a normal one's decisions: LATE_DECEMBER from December 21 to 31, else 1."""
    if d.month == 12 and d.day >= 21 and d.weekday() < 5:
        return LATE_DECEMBER
    return 1.0


def year_end_days(t0: date, cases: float, rate: float) -> int:
    """Days late December adds to `cases` of work at `rate` a calendar day from the day after `t0` (0 if none)."""
    if not rate > 0 or not cases > 0:
        return 0
    plain_left = slow_left = cases
    plain = 0
    for i in range(1, MAX_WALK_DAYS + 1):
        if plain == 0:
            plain_left -= rate
            if plain_left <= 0:
                plain = i
        slow_left -= rate * season_factor(t0 + timedelta(days=i))
        # A share is never above 1, so the slowed work never clears before the plain work.
        if slow_left <= 0:
            return i - plain
    return 0


def days_for(t0: date, cases: float, rate: float) -> int:
    """The site's days to a decision: the cases over the calendar pace, rounded, plus late December's days."""
    return int(cases / rate + 0.5) + year_end_days(t0, cases, rate)
