"""How long each USCIS step takes, from the receipts the sample watched move, and one receipt's road (plan N27 E).

The sample (scripts/ingest_uscis_sample.py) looks again every week at each pending case it has read, so a change is
caught within a week. A receipt's history is its statuses in order, each a Visit: USCIS's title and group, the first and
last Eastern day the sample saw it, and the day USCIS's own words give for it, when they give one ("On November 3, 2026,
we received your Form I-485"). The one list of which title is which step is scripts/data/uscis_steps.json.

## Dating a status

A status's start is USCIS's own day when it falls between our last look at the status before and our first look at
this one; otherwise the middle of those two looks, marked rough (a page dates its newest action, often later than the
change). The first status we ever read has USCIS's day or no start at all.

## Timing a step

Only a step we watched begin can be timed, as the PERM queue's stages are (ingest_case_status_direct.py): its start is
known and we first saw it within ENTRY_SLACK_DAYS of that start. A case first read three weeks after it was received
was selected for having waited three weeks; timing it from received would lean every figure slow. Each entry is then
watched until the step it waits for (left, after `lasted` days) or until our last look at the receipt (`observed`
days, still waiting: "at least this long"). A case that reached a decision without the step (an I-140 has no
biometrics; a reused fingerprint skips them) is a skip, counted apart, never a wait. The first decision stops every
clock: a reopened case is timed to its first decision, and only a card or document following an approval is read after
it. A status that comes back doesn't restart a clock.

The curve is the PERM queue's: for each day d, the entries watched through d (from the day we began watching, through
their last look), and how many of those had left by d. Read off it, a median can never be longer than the watching so
far, and a step starts reporting the day its own data crosses the line. Each percentile carries its range: the days
where the 95% Wilson interval of the share left (scripts/lib_wilson.py) crosses it. No curve point from fewer than
MIN_ELIGIBLE entries (the queue's 30). Days are Eastern days ("YYYY-MM-DD"), so a clock change never makes a day 23 or
25 hours; a stamp is turned into its Eastern day first (eastern_day).

The figures sit beside the timelines people report (scripts/lib_reported_summary.py): each names the reported step it
compares with (`reported`), and keeps that module's span limit (MAX_DAYS). Nothing here carries a receipt number.
"""
from __future__ import annotations

import datetime as dt
import functools
import json
import os
import re
from array import array
from dataclasses import dataclass
from typing import Callable, Iterable, Iterator, NamedTuple

from lib_days import ET, days_between
from lib_reported_summary import MAX_DAYS
from lib_wilson import wilson_interval

MIN_ELIGIBLE = 30       # no curve point from fewer entries (the PERM queue's floor)
ENTRY_SLACK_DAYS = 7    # a step is watched from its start when we first saw it within a week (one re-check)
CURVE_EVERY = 7         # the stored curve keeps a point a week, and every percentile's day exactly
CURVE_POINTS = 80

_STEPS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "uscis_steps.json")
with open(_STEPS_FILE, encoding="utf-8") as _f:
    _STEPS = json.load(_f)
STEP_LABELS: dict[str, str] = {s["key"]: s["label"] for s in _STEPS["steps"]}
FINAL = frozenset(_STEPS["final"])
CARD_AFTER = frozenset(_STEPS["card_after"])
_PATTERNS = [(s["key"], re.compile(p, re.I)) for s in _STEPS["steps"] for p in s.get("patterns", ())]
_GROUPS = {g: s["key"] for s in _STEPS["steps"] for g in s.get("groups", ())}

FROM_RECEIVED = ("biometrics", "evidence", "transfer", "interview", "decided")
PAIRS = (
    ("biometrics", "interview"), ("biometrics", "decided"), ("evidence", "evidence-answered"),
    ("evidence", "decided"), ("evidence-answered", "decided"), ("transfer", "interview"), ("transfer", "decided"), ("interview", "decided"),
    ("approved", "card"),
)
MEASURES = tuple((f"received-{t}", "received", t) for t in FROM_RECEIVED) + tuple((f"{a}-{b}", a, b) for a, b in PAIRS)
# The step people report that each figure sits beside, by form (lib_reported_summary.STEPS ids).
REPORTED = {
    ("I-485", "received-biometrics"): "i485-bio", ("I-485", "received-interview"): "i485-interview",
    ("I-485", "received-decided"): "i485-gc", ("I-485", "received-transfer"): "i485-office",
    ("I-485", "transfer-decided"): "office-gc", ("I-485", "interview-decided"): "interview-gc",
    ("I-485", "approved-card"): "gc-card", ("I-765", "received-decided"): "i485-ead",
    ("I-131", "received-decided"): "i485-ap", ("I-140", "evidence-evidence-answered"): "i140-rfe",
}


@functools.lru_cache(maxsize=1 << 14)  # USCIS has a few hundred titles, asked about on every row of every history
def step_of(status: str, grp: str) -> str:
    """The step a USCIS title is: the first step whose pattern it matches, else the one its group names."""
    for key, pat in _PATTERNS:
        if pat.search(status or ""):
            return key
    return _GROUPS.get(grp, "other")


def eastern_day(when) -> str:
    """The Eastern day of a moment: an aware datetime, or a Convex stamp in milliseconds."""
    if isinstance(when, (int, float)):
        when = dt.datetime.fromtimestamp(when / 1000, tz=dt.timezone.utc)
    if when.tzinfo is None:
        raise ValueError("eastern_day needs a moment with its zone")
    return when.astimezone(ET).date().isoformat()


@dataclass(frozen=True)
class Visit:
    """One status a receipt held, as the sample saw it."""

    status: str
    grp: str
    first_seen: str
    last_seen: str
    usc_on: str | None = None
    office: str | None = None


@dataclass(frozen=True)
class Dated:
    visit: Visit
    step: str
    start: str | None   # the day it began, or None when nothing dates it
    rough: bool          # dated by the middle of our two looks, not by USCIS's words
    since: int | None    # days from its start to our first look at it


@functools.lru_cache(maxsize=1 << 16)
def _mid(a: str, b: str) -> str:
    d = days_between(a, b) or 0
    return (dt.date.fromisoformat(a) + dt.timedelta(days=max(0, d) // 2)).isoformat()


def dated(visits: Iterable[Visit]) -> list[Dated]:
    """Each visit with its step and its start (the module's dating rule)."""
    out: list[Dated] = []
    prev: Visit | None = None
    for vis in visits:
        on = vis.usc_on if vis.usc_on and days_between(vis.usc_on, vis.first_seen) is not None else None
        if prev is None:
            ok = on is not None and 0 <= (days_between(on, vis.first_seen) or 0) <= MAX_DAYS
            start, rough = (on, False) if ok else (None, False)
        elif on is not None and (days_between(prev.last_seen, on) or 0) >= 0 and (days_between(on, vis.first_seen) or 0) >= 0:
            start, rough = on, False
        else:
            start, rough = _mid(prev.last_seen, vis.first_seen), True
        since = days_between(start, vis.first_seen) if start else None
        out.append(Dated(vis, step_of(vis.status, vis.grp), start, rough, since))
        prev = vis
    return out


class Entry(NamedTuple):
    """One case's part in one measure: watched `observed` days from the step's start (from day `since`), and left
    after `lasted` days, or None while waiting, or "skipped" when it reached a decision without the step."""

    id: str
    observed: int
    lasted: int | str | None
    since: int


def _decided_index(ds: list[Dated]) -> int | None:
    return next((i for i, d in enumerate(ds) if d.step in FINAL), None)


def entries(history: dict) -> list[Entry]:
    """Every measure one receipt's history takes part in (module docstring, "Timing a step")."""
    ds = dated(history["visits"])
    if not ds:
        return []
    last_look = max(d.visit.last_seen for d in ds)
    first = _decided_index(ds)
    end = len(ds) if first is None else first + 1  # visits up to and including the first decision
    out: list[Entry] = []

    def reach(target: str, after: int, upto: int) -> int | None:
        for i in range(after, upto):
            if (ds[i].step in FINAL) if target == "decided" else ds[i].step == target:
                return i
        return None

    def add(mid: str, start: str, since: int, j: int | None, ended: bool) -> None:
        observed = days_between(start, last_look)
        if observed is None or observed < 0 or since > ENTRY_SLACK_DAYS:
            return
        if j is not None:
            lasted = days_between(start, ds[j].start) if ds[j].start else None
            if lasted is None or lasted < 0 or lasted > MAX_DAYS:
                return
            out.append(Entry(mid, observed, lasted, since))
        elif ended:
            out.append(Entry(mid, observed, "skipped", since))
        else:
            out.append(Entry(mid, observed, None, since))

    # From received: the received status's own day (USCIS's words), or a received day given from elsewhere.
    rec_i = next((i for i in range(end) if ds[i].step == "received" and ds[i].start and not ds[i].rough), None)
    if rec_i is not None:
        start, since, after = ds[rec_i].start, ds[rec_i].since or 0, rec_i + 1
    elif history.get("received_on"):
        start, after = history["received_on"], 0
        since = days_between(start, ds[0].visit.first_seen)
        since = since if since is not None and since >= 0 else ENTRY_SLACK_DAYS + 1
    else:
        start = None
    if start:
        for target in FROM_RECEIVED:
            j = reach(target, after, end)
            add(f"received-{target}", start, since, j, ended=first is not None)

    # Between steps: from the first visit of a step (begun under watch) to the first of the next after it.
    for a, b in PAIRS:
        upto = len(ds) if a in CARD_AFTER else end
        i = next((k for k in range(upto) if ds[k].step == a), None)
        if i is None or ds[i].start is None:
            continue
        if a in CARD_AFTER:
            j = reach(b, i + 1, len(ds))
            stop = next((k for k in range(i + 1, len(ds)) if ds[k].step not in CARD_AFTER | {b}), None)
            add(f"{a}-{b}", ds[i].start, ds[i].since or 0, j if j is not None and (stop is None or j < stop) else None,
                ended=stop is not None and (j is None or j > stop))
        else:
            j = reach(b, i + 1, end)
            add(f"{a}-{b}", ds[i].start, ds[i].since or 0, j, ended=first is not None and b != "decided")
    return out


def curve(rows: Iterable[tuple], min_eligible: int = MIN_ELIGIBLE) -> list[tuple[int, int, int]]:
    """The survival curve over (observed, lasted[, since]) rows, skips left out: (day, eligible, left) for every day
    with at least `min_eligible` entries watched through it. One pass of counts, however many entries."""
    obs: list[tuple[int, int | None, int]] = []
    for r in rows:
        observed, lasted = r[0], r[1]
        since = r[2] if len(r) > 2 else 0
        if lasted == "skipped":
            continue
        obs.append((int(observed), None if lasted is None else int(lasted), int(since)))
    if not obs:
        return []
    horizon = max(o for o, _, _ in obs)
    elig = [0] * (horizon + 2)
    left = [0] * (horizon + 2)
    for o, l, s in obs:
        elig[min(s, o + 1)] += 1
        elig[o + 1] -= 1
        if l is not None and l <= o:
            left[max(l, s)] += 1
            left[o + 1] -= 1
    out, e, k = [], 0, 0
    for d in range(horizon + 1):
        e += elig[d]
        k += left[d]
        if e >= min_eligible:
            out.append((d, e, k))
    return out


def percentile(points: list[tuple[int, int, int]], p: float) -> dict | None:
    """The first day by which a share p of the entries watched that long had left, with its range: the days the
    share's 95% Wilson interval crosses p. None when the curve never reaches p (the step outlasts the watching)."""
    day = next((d for d, e, k in points if k >= p * e), None)
    if day is None:
        return None
    low = next((d for d, e, k in points if (wilson_interval(k, e) or (0, 0))[1] / 100 >= p), None)
    high = next((d for d, e, k in points if (wilson_interval(k, e) or (0, 0))[0] / 100 >= p), None)
    return {"days": day, "low": low, "high": high}


def _thin(points: list[tuple[int, int, int]], keep: set[int]) -> list[list[int]]:
    picked = [list(pt) for pt in points if pt[0] % CURVE_EVERY == 0 or pt[0] in keep]
    if points and picked and picked[-1][0] != points[-1][0]:
        picked.append(list(points[-1]))
    return picked[-CURVE_POINTS:]


WAITING, SKIPPED = -1, -2  # `lasted` in the pooled arrays: still waiting, or decided without the step


class _Pool:
    """One measure's entries for one form (and office), as three arrays of ints: a night's history holds hundreds of
    thousands of watched receipts, each in up to a dozen measures, too many for a tuple apiece."""

    __slots__ = ("observed", "lasted", "since")

    def __init__(self):
        self.observed, self.lasted, self.since = array("i"), array("i"), array("i")

    def add(self, en: Entry) -> None:
        self.observed.append(en.observed)
        self.lasted.append(WAITING if en.lasted is None else SKIPPED if en.lasted == "skipped" else int(en.lasted))
        self.since.append(en.since)


def _figure(form: str, office: str | None, mid: str, a: str, b: str, pool: _Pool) -> dict | None:
    timed = [(o, None if l == WAITING else l, s) for o, l, s in zip(pool.observed, pool.lasted, pool.since) if l != SKIPPED]
    if len(timed) < MIN_ELIGIBLE:
        return None
    pts = curve(timed)
    if not pts:
        return None
    q = {k: percentile(pts, p) for k, p in (("p25", 0.25), ("median", 0.5), ("p75", 0.75))}
    keep = {x["days"] for x in q.values() if x}
    return {
        "form": form, "office": office, "id": mid, "from": a, "to": b, "reported": REPORTED.get((form, mid)),
        "entered": len(timed), "reached": sum(1 for _, l, _ in timed if l is not None),
        "skipped": len(pool.lasted) - len(timed), "observedDays": max(o for o, _, _ in timed),
        "p25": q["p25"]["days"] if q["p25"] else None,
        "median": q["median"]["days"] if q["median"] else None,
        "medianLow": q["median"]["low"] if q["median"] else None,
        "medianHigh": q["median"]["high"] if q["median"] else None,
        "p75": q["p75"]["days"] if q["p75"] else None,
        "curve": _thin(pts, keep),
    }


def step_figures(histories: Iterable[dict], as_of: str | Callable[[], str], since: str) -> dict:
    """Every measure for every form, and for each office with enough entries: the doc the pages read. `as_of` may be a
    function, read once the histories are drawn, so a caller can learn the newest day in the same pass."""
    pooled: dict[tuple[str, str | None, str], _Pool] = {}
    for h in histories:
        form = h.get("form") or ""
        if not form:
            continue
        for en in entries(h):
            for key in ((form, None, en.id), (form, h["office"], en.id)) if h.get("office") else ((form, None, en.id),):
                pool = pooled.get(key)
                if pool is None:
                    pool = pooled[key] = _Pool()
                pool.add(en)
    ends = {mid: (a, b) for mid, a, b in MEASURES}
    figs = []
    for (form, office, mid), rows in sorted(pooled.items(), key=lambda kv: (kv[0][0], kv[0][1] or "", kv[0][2])):
        fig = _figure(form, office, mid, *ends[mid], rows)
        if fig:
            figs.append(fig)
    day = as_of() if callable(as_of) else as_of
    return {"as_of": day, "since": since, "days": days_between(since, day) or 0, "figures": figs}


def receipt_road(visits: Iterable[Visit], received_on: str | None = None) -> dict:
    """One receipt's road for its lookup: each status in order with its step, its day (USCIS's own, or between our two
    looks), whether that day is USCIS's, and the days since received when that's known."""
    ds = dated(visits)
    rec = next((d.start for d in ds if d.step == "received" and d.start and not d.rough), None) or received_on
    steps = []
    for d in ds:
        steps.append({
            "step": d.step, "label": STEP_LABELS.get(d.step, d.step), "status": d.visit.status, "grp": d.visit.grp,
            "on": d.start, "exact": bool(d.start) and not d.rough, "first_seen": d.visit.first_seen,
            "last_seen": d.visit.last_seen, "after_days": days_between(rec, d.start) if rec and d.start else None,
        })
    return {"received_on": rec, "steps": steps, "last_seen": max((d.visit.last_seen for d in ds), default=None)}


def history_from_rows(rows: Iterable[tuple]) -> Iterator[dict]:
    """Histories from the table's rows, (receipt, form, status, grp, usc_on, first_seen, last_seen, office), sorted by
    receipt then first_seen: one a receipt, its form the newest row's, its office the newest one named, and no
    receipt number."""
    cur, visits, form, office = None, [], "", None
    for receipt, f, status, grp, usc_on, first, last, off in rows:
        if receipt != cur:
            if cur is not None:
                yield {"form": form, "office": office, "visits": visits}
            cur, visits, form, office = receipt, [], "", None
        visits.append(Visit(str(status), str(grp), str(first), str(last), usc_on or None, off or None))
        form = f or form
        office = off or office
    if cur is not None:
        yield {"form": form, "office": office, "visits": visits}
