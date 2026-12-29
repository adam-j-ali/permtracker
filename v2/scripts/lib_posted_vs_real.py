"""USCIS's posted processing time against what our receipt sample saw happen to everyone filed in a month.

USCIS posts "80% of cases are completed within N months", counted over cases it finished in the past six months. This
takes the time posted while a month's cases were being filed, waits for it to run out, and asks what share of that
month was decided. The sample knows each case as of its own day, not on the day the time ran out, so a month rests on
one of two things:

  measured  the time ran out within CLOSE_DAYS of the sample's day, so today's share is the share on time
  ceiling   it ran out earlier: the share decided on time can only be at or under today's, so the month is short
            when even today's share is short of 80 in 100, and otherwise can't be told

Every month whose time has run out keeps a row, the ones that can't be told included: dropping them would leave mostly
the short ones.

A form whose posted rows differ (by category or office) is judged on the longest of them. Premium processing decides
some cases in days, which only raises the sample's share, so a form that offers it can be found short and never held.
"""
from __future__ import annotations

import datetime as dt

from lib_days import month_end
from lib_wilson import wilson_interval

#: USCIS's own figure: the share its posted time says is completed within it.
STATED = 0.80
#: A posted figure was the 80th percentile from 2024 on; before that the page printed a range.
FROM_MONTH = "2024-01"
#: The fewest cases a filing month needs before its decided share is said (convex/lib/sampleMonths.ts MONTH_FLOOR).
MONTH_FLOOR = 30
#: A posting stands for a day when it's the newest one out by then and no older than this.
POSTING_STALE_DAYS = 75
#: How long after a time runs out the sample's share still stands for the share on that day.
CLOSE_DAYS = 45
DAYS_A_MONTH = 365.25 / 12
#: Forms left out: a case filed with a green card application often never gets a status of its own once that's approved.
STUCK_FORMS = ("I-765", "I-131")
PREMIUM_FORMS = ("I-129", "I-140", "I-539")
#: A form is usable when this many of its months are judged, and at least half of all whose time has run out.
JUDGED_MIN = 6
JUDGED = ("held", "close", "short")
#: Statuses that aren't a decision.
OPEN_GROUPS = ("waiting", "rfe")


def posted_on(rows: list[dict], form: str, day: dt.date) -> tuple[float, float] | None:
    """(shortest, longest) months posted for a form on a day, across its categories and offices; None when nothing
    recent was out. Each row is one category at one office; its newest posting by that day stands."""
    newest: dict[tuple[str, str], tuple[str, float]] = {}
    first = (day - dt.timedelta(days=POSTING_STALE_DAYS)).isoformat()
    last = day.isoformat()
    for r in rows:
        if r["form"] != form or r["posted"] is None or not first <= r["published"] <= last:
            continue
        key = (r["subtype"], r["office"])
        if key not in newest or r["published"] > newest[key][0]:
            newest[key] = (r["published"], float(r["posted"]))
    values = [v for _, v in newest.values()]
    return (min(values), max(values)) if values else None


def runs_out(filed: dt.date, months: float) -> dt.date:
    return filed + dt.timedelta(days=round(months * DAYS_A_MONTH))


def month_row(form: str, month: str, figures: dict, as_of: dt.date, posted: tuple[float, float]) -> dict | None:
    """One filing month's row, or None when its time hasn't run out or it's too small. A month that can't be told says
    why: "aged" (the time ran out too long ago) or "premium" (premium cases raise the share)."""
    f = figures.get(form)
    if not isinstance(f, dict) or f["counted"] < MONTH_FLOOR:
        return None
    short, longest = posted
    # The last day of the month is the last case to run out.
    out_for_all = runs_out(dt.date.fromisoformat(month_end(month)), longest)
    if out_for_all > as_of:
        return None
    n = f["counted"]
    decided = 1 - sum(f["groups"].get(g, {}).get("share", 0) for g in OPEN_GROUPS)
    full = figures.get("_whole") == 1 and f.get("drawn_cases") == 0
    lo, hi = (decided, decided) if full else [x / 100 for x in wilson_interval(decided * n, n)]
    middle = runs_out(dt.date.fromisoformat(f"{month}-15"), longest)
    basis = "measured" if (as_of - middle).days <= CLOSE_DAYS else "ceiling"
    why = None
    if hi < STATED:
        verdict = "short"
    elif basis == "ceiling":
        verdict, why = "cannot tell", "aged"
    elif form in PREMIUM_FORMS:
        verdict, why = "cannot tell", "premium"
    else:
        verdict = "held" if lo >= STATED else "close"
    return {"month": month, "months": longest, "range": short != longest, "counted": n, "decided": round(decided, 4),
            "low": round(lo, 4), "high": round(hi, 4), "full": full, "basis": basis, "verdict": verdict, "why": why}


def usable(rows: list[dict]) -> bool:
    """Whether a form's months say enough to go on a page."""
    judged = sum(r["verdict"] in JUDGED for r in rows)
    return judged >= JUDGED_MIN and judged * 2 >= len(rows)


def compare(posted_rows: list[dict], sample: dict, forms: list[str]) -> dict[str, list[dict]]:
    """Every row each form can show, oldest month first. `sample` is perm_docs 'uscis_sample_months'."""
    as_of = dt.date.fromisoformat(sample["as_of"])
    out: dict[str, list[dict]] = {}
    for form in forms:
        if form in STUCK_FORMS:
            continue
        rows = []
        for month in sorted(sample["by_month"]):
            if month < FROM_MONTH:
                continue
            posted = posted_on(posted_rows, form, dt.date.fromisoformat(f"{month}-15"))
            row = posted and month_row(form, month, sample["by_month"][month], as_of, posted)
            if row:
                rows.append(row)
        if rows:
            out[form] = rows
    return out
