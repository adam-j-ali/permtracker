"""How often USCIS meets the premium processing clock, from the receipts our sample watched (Dec 14 2026).

The rule is 8 CFR 106.4 (eCFR, read Dec 14 2026). Within the period USCIS approves, denies, or sends a request for
evidence or a notice of intent to deny ((f)(1)); otherwise it refunds the premium fee and keeps working the case
((f)(4)), unless it opened a fraud investigation ((f)(5)). The period is counted in business days ((e)(22)): 15 for the
I-129 and most I-140s, 45 for an I-140 for a multinational manager or a national interest waiver, 30 for the I-539 and
the I-765 ((e)). It begins when USCIS receives the I-907 and its fee, or for the I-539, the I-765 and those two I-140s,
when it has every prerequisite (biometrics among them) ((f)(2)). A request for evidence stops it, and a new whole
period begins the day USCIS receives the answer ((f)(3)). The site's one rule is premiumClock in
convex/lib/perm/calculators/premiumClock.ts; this is its Python half (PREMIUM_BUSINESS_DAYS, deadline), held to the same
answers by scripts/fixtures/premium_clock.json. Business days are lib_holidays' (the TypeScript's isBusinessDay); a day
offices close for weather can't be known in advance and isn't counted.

## A clock in the sample

A receipt's history (lib_step_times.Visit) shows a clock beginning at "Case Was Changed To A Premium Processing Case"
or "Request For Premium Processing Services Was Received" (the I-129 and I-140, whose period runs from the I-907),
"Premium Processing Clock Started for My Case" (any form), and at each restart after an answer ("Response Was Received
And My Premium Processing Clock Was Restarted", "Premium Processing Clock  Was Restarted for My Case", as USCIS prints
it). Each is dated by the step times' rule (lib_step_times.dated): USCIS's own day when its words give one, otherwise the
middle of our two looks either side of the change. "Case Was Changed" carries no day in USCIS's words, so it's dated by
our looks alone, and only when those looks were at most ROUGH_GAP_DAYS apart. A form whose period waits for its
prerequisites (the I-539, the I-765) is clocked only from "Clock Started" or a restart.

A clock counts only when we watched it begin: our first look at it at most SLACK_BUSINESS_DAYS business days after its
start, so a case first read weeks in (selected for having waited) never stands for a quick one, and it counts from the
day we first looked (the step times' curve). It ends at USCIS's action: an approval, a denial, a request for evidence
or a notice of intent to deny, or "Premium Processing Clock Was Stopped For My Case", each dated the same way. A refund
announced ("Premium Processing Fee Will Be Refunded") is a clock that ran out; a withdrawal or a closing is set apart.
"USCIS Is currently Processing the Case", biometrics and an answer received pass without ending it.

## The figures

For each form, the step times' curve over business days (lib_step_times.curve): for day d, the clocks watched through
d and how many USCIS had acted on by then. The share acted on by the period's last day is the clock met; its 95% range
is the Wilson interval (lib_wilson). A day shows from MIN_ELIGIBLE clocks watched through it. Beside it, counts: the
receipts seen in any premium status, the clocks watched, those stopped for evidence, those restarted, the refunds
announced, and the clocks still open past their last day at our last look. And the refunds the sample holds now: each
receipt whose newest status is the refund, with how long ago USCIS's words dated it. The sample's I-140 page never
says which classification a petition is, so its I-140 clock is read at 15 business days and at 45.

Nothing here carries a receipt number.
"""
from __future__ import annotations

import datetime as dt
import re
from collections import Counter
from typing import Callable, Iterable, Iterator

from lib_holidays import add_workdays, workdays_between
from lib_step_times import MIN_ELIGIBLE, Visit, curve, dated
from lib_wilson import wilson_interval

# 8 CFR 106.4(e): the period in business days, by form (the I-140's 45 is I140_LONGER_BUSINESS_DAYS).
PREMIUM_BUSINESS_DAYS = {"I-129": 15, "I-140": 15, "I-539": 30, "I-765": 30}
I140_LONGER_BUSINESS_DAYS = 45
# 106.4(f)(2)(ii): these forms' period waits for every prerequisite, so "Case Was Changed" doesn't start it.
FROM_PREREQUISITES = frozenset({"I-539", "I-765"})

SLACK_BUSINESS_DAYS = 5   # a clock is watched from its start when we first saw it within a week of business days
ROUGH_GAP_DAYS = 4        # an undated change is dated by our looks only when they were this close together
CHECK_DAYS = (5, 10)      # the curve's days shown beside the period's last day

CHANGED = "case was changed to a premium processing case"
REQUESTED = "request for premium processing services was received"
STARTED = "premium processing clock started for my case"
STOPPED = "premium processing clock was stopped for my case"
RESTARTED = ("response was received and my premium processing clock was restarted",
             "premium processing clock was restarted for my case")
REFUND = "premium processing fee will be refunded"
PREMIUM = frozenset({CHANGED, REQUESTED, STARTED, STOPPED, REFUND, *RESTARTED})


def norm(status: str | None) -> str:
    """A title in lower case with its spaces closed up: USCIS prints one restart with two spaces."""
    return " ".join((status or "").split()).lower()


def deadline(start: str, days: int) -> str:
    """The period's last day: `days` business days after `start`, the first business day after it counting as 1
    (premiumActionDeadline)."""
    return add_workdays(dt.date.fromisoformat(start), days).isoformat()


CLOSED_GROUPS = frozenset({"withdrawn", "closed", "rejected", "revoked"})
_CARD = re.compile(r"^card (was|is)")


def event_kind(form: str, status: str, grp: str) -> str | None:
    """What a status is to a clock (premiumEventKind): "start", "restart", "stop" (an evidence request, a notice of
    intent to deny, or USCIS's own "stopped"), "decided", "refund", or None. For the I-539 and the I-765 the period
    waits for every prerequisite, so only "Clock Started" starts it."""
    s = norm(status)
    if s == STARTED:
        return "start"
    if s in (CHANGED, REQUESTED):
        return None if form in FROM_PREREQUISITES else "start"
    if s in RESTARTED:
        return "restart"
    if s == STOPPED or "evidence was sent" in s or "intent to deny" in s:
        return "stop"
    if s == REFUND:
        return "refund"
    if grp in ("approved", "denied", "decided") or _CARD.match(s):
        return "decided"
    return None


def kind_of(form: str, status: str, grp: str) -> str:
    """event_kind, with a withdrawn or closed case as "closed" and anything else as "pass"."""
    k = event_kind(form, status, grp)
    if k is not None:
        return k
    return "closed" if grp in CLOSED_GROUPS else "pass"


def clocks(history: dict) -> Iterator[dict]:
    """Each clock one receipt's history shows (the module docstring, "A clock in the sample"): its start, whether it
    was a restart, whether we watched it begin, and how it ended, each in business days from its start."""
    form = history.get("form") or ""
    visits: list[Visit] = history["visits"]
    if form not in PREMIUM_BUSINESS_DAYS or not any(norm(v.status) in PREMIUM for v in visits):
        return
    ds = dated(visits)
    last_look = max(v.last_seen for v in visits)
    taken: set[int] = set()
    for i, d in enumerate(ds):
        k = kind_of(form, d.visit.status, d.visit.grp)
        if i in taken or k not in ("start", "restart"):
            continue
        start = d.start
        if start and d.rough and norm(d.visit.status) == CHANGED and i > 0:
            gap = (dt.date.fromisoformat(d.visit.first_seen) - dt.date.fromisoformat(ds[i - 1].visit.last_seen)).days
            start = start if gap <= ROUGH_GAP_DAYS else None
        end, end_on = "open", None
        for j in range(i + 1, len(ds)):
            kj = kind_of(form, ds[j].visit.status, ds[j].visit.grp)
            if kj == "start":
                taken.add(j)  # a second start word for the same period ("Changed", then "Clock Started")
                continue
            if kj == "restart":
                end = "stop"  # a new period began, so USCIS asked for evidence first, on a day we never saw
                break
            if kj in ("stop", "decided", "refund", "closed"):
                end, end_on = ("acted" if kj == "decided" else kj), ds[j].start
                break
        if not start:
            yield {"form": form, "restart": k == "restart", "start": None, "end": end}
            continue
        since = workdays_between(dt.date.fromisoformat(start), dt.date.fromisoformat(d.visit.first_seen))
        observed = workdays_between(dt.date.fromisoformat(start), dt.date.fromisoformat(last_look))
        lasted = None
        if end in ("stop", "acted") and end_on:
            lasted = workdays_between(dt.date.fromisoformat(start), dt.date.fromisoformat(end_on))
        yield {"form": form, "restart": k == "restart", "start": start, "since": since, "observed": observed,
               "end": end, "lasted": lasted, "watched": 0 <= since <= SLACK_BUSINESS_DAYS and observed >= since}


def _newest(visits: list[Visit]) -> Visit:
    return max(visits, key=lambda v: (v.last_seen, v.first_seen))


class PremiumClocks:
    """Every premium clock in the histories drawn through `watch`, and the refunds standing at each receipt's newest
    status, kept as counts only."""

    def __init__(self, window_from: str) -> None:
        self.window_from = window_from
        self.receipts: Counter = Counter()
        self.counts: dict[str, Counter] = {}
        self.entries: dict[str, list[tuple]] = {}
        self.refunds_now: dict[str, list[str]] = {}

    def add(self, history: dict) -> None:
        form = history.get("form") or ""
        visits = history["visits"]
        if form not in PREMIUM_BUSINESS_DAYS or not any(norm(v.status) in PREMIUM for v in visits):
            return
        self.receipts[form] += 1
        newest = _newest(visits)
        if norm(newest.status) == REFUND and newest.usc_on:
            self.refunds_now.setdefault(form, []).append(newest.usc_on)
        c = self.counts.setdefault(form, Counter())
        if any(norm(v.status) == STOPPED for v in visits):
            c["stopped"] += 1
        if any(norm(v.status) in RESTARTED for v in visits):
            c["restarted"] += 1
        for k in clocks(history):
            c["clocks"] += 1
            if not k["start"] or k["start"] < self.window_from or not k["watched"]:
                continue
            acted = k["end"] in ("stop", "acted")
            if k["end"] == "closed" or (acted and (k["lasted"] is None or k["lasted"] < 0)):
                c["set_apart"] += 1  # withdrawn or closed, or an action no day of ours or USCIS's dates
                continue
            c["watched"] += 1
            c[f"end_{k['end']}"] += 1
            lasted = k["lasted"] if acted else None
            self.entries.setdefault(form, []).append((k["observed"], lasted, k["since"]))
            for days in _periods(form):
                if lasted is None and k["observed"] > days:
                    c[f"open_past_{days}"] += 1

    def watch(self, histories: Iterable[dict]) -> Iterator[dict]:
        """Each history passed through unchanged, counted on the way (one read of the file feeds every figure)."""
        for h in histories:
            self.add(h)
            yield h

    def figures(self, as_of: str | Callable[[], str]) -> dict:
        """The doc the pages read ('uscis_sample_premium')."""
        day = as_of() if callable(as_of) else as_of
        forms = []
        for form in sorted(PREMIUM_BUSINESS_DAYS):
            c = self.counts.get(form, Counter())
            points = curve(self.entries.get(form, []), min_eligible=1)
            by_day = {d: (e, k) for d, e, k in points}
            periods = []
            for days in _periods(form):
                e, k = by_day.get(days, (0, 0))
                band = wilson_interval(k, e) if e >= MIN_ELIGIBLE else None
                periods.append({"days": days, "watched": e, "acted": k,
                                "low": None if band is None else round(band[0], 1),
                                "high": None if band is None else round(band[1], 1),
                                "open_past": c[f"open_past_{days}"]})
            checks = []
            for d in CHECK_DAYS:
                e, k = by_day.get(d, (0, 0))
                checks.append({"days": d, "watched": e, "acted": k})
            now = sorted(self.refunds_now.get(form, []))
            ages = [(dt.date.fromisoformat(day) - dt.date.fromisoformat(u)).days for u in now] if day else []
            forms.append({
                "form": form, "receipts": self.receipts[form], "clocks": c["clocks"], "watched": c["watched"],
                "acted": c["end_acted"], "stopped_for_evidence": c["end_stop"], "refunded": c["end_refund"],
                "set_apart": c["set_apart"], "open": c["end_open"], "ever_stopped": c["stopped"],
                "ever_restarted": c["restarted"], "periods": periods, "checks": checks,
                "refunds_now": {"n": len(now), "oldest": now[0] if now else None,
                                "median_days": sorted(ages)[len(ages) // 2] if ages else None,
                                "over_a_year": sum(1 for a in ages if a > 365)},
            })
        return {"as_of": day, "window_from": self.window_from, "floor": MIN_ELIGIBLE, "slack": SLACK_BUSINESS_DAYS,
                "days": PREMIUM_BUSINESS_DAYS, "i140_longer": I140_LONGER_BUSINESS_DAYS, "forms": forms}


def _periods(form: str) -> tuple[int, ...]:
    days = PREMIUM_BUSINESS_DAYS[form]
    return (days, I140_LONGER_BUSINESS_DAYS) if form == "I-140" else (days,)


def summary_lines(doc: dict) -> list[str]:
    """Counts per form for a dry run."""
    lines = [f"premium clocks begun from {doc['window_from']} to {doc['as_of']}"]
    for f in doc["forms"]:
        p = f["periods"][0]
        lines.append(f"{f['form']:>6}  {f['receipts']:>6,} receipts  {f['watched']:>5,} watched  "
                     f"{p['acted']:>4}/{p['watched']:<4} acted by day {p['days']}  {f['refunds_now']['n']:>4} refunds now")
    return lines
