"""How long each form's approvals had waited, week by week: the median days from the day USCIS received a case to the day
its own notice says it was approved.

`WeeklyWaits.watch` sits in the history load's one read of the file (rows sorted by receipt, then day). An approval counts
on USCIS's day for the approval itself (APPROVAL); a card, a certificate or a transfer carries a later day, so a form
whose approvals are replaced by one falls out by its count. Most approved cases never showed "Case Was Received", so a
case without its own received day takes the median received day of the 10,000 numbers around it.

A form is shown only where USCIS's published quarters bear the sample out (`passes`): in each of the newest QUARTERS
quarters we hold SHARE of the approvals it published, and either nearly all of them (WHOLE) or a median beside its own
(NEAR_MONTHS or NEAR_SHARE). Its weeks start at the earliest quarter that passes without a break. Blocks partly read are
weighted by the numbers issued over the numbers checked in the same million; a form whose median moves by more than
WEIGHT_MOVES with the weights isn't shown, nor one with fewer than MIN_WEEKS weeks. Counts only: no receipt number is
kept.
"""
from __future__ import annotations

import datetime as dt
import math
from array import array
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Iterator

from lib_floors import MEDIAN_MIN, SHARE_MIN

APPROVAL = frozenset({"Case Approved", "Case Was Approved", "Approval Case Decision Rendered",
                      # A juvenile's I-360 opens on this and reads "Case Was Approved" weeks later.
                      "Special Immigrant Juvenile Form I-360 Approved Without Deferred Action"})
RECEIVED = "Case Was Received"
RANGE = 9  # "IOE093741": the 10,000 numbers sharing these characters
RANGE_FLOOR = 5  # received days a range needs before its median stands for a case
MILLION = 7  # "IOE0937": a million online numbers, the piece a weight is worked out over
BLOCK_NUMBERS = 100_000
WHOLE_BLOCK = 95_000
QUARTERS = 4
SHARE = (0.40, 1.10)
WHOLE = 0.95
NEAR_MONTHS = 0.3
NEAR_SHARE = 0.05
WEIGHT_MOVES = 0.05
MIN_WEEK = 100
MIN_WEEKS = 8  # fewer weeks than this is no line to read
SOON_DAYS = 21  # about the 15 business days of the shorter premium clock
MONTH_DAYS = 365.25 / 12
SINCE = "2023-10-01"

# The forms whose filings are followed whole, for /daca: each week's filings with what became of them (`_record`).
RECORDS = frozenset({"I-821D"})
# A record counts what became of the filings we checked and stands for no others, so it asks less of the medians than the
# weekly waits do. Its page prints how far they were from USCIS's, quarter by quarter (`quarters`).
RECORD_NEAR_MONTHS = 0.5
STEP_DAYS = 15  # a filing week's approvals are counted within 15, 30, 45 days of being received
STEPS = 28  # as far as 420 days
MONTH_FLOOR = 10  # a filing month with fewer of a week's approvals is counted with the others
WAITING, APPROVED, ENDED = 0, 1, 2

Pair = tuple[int, float]  # a wait in days, and the case's weight


def _day(iso: str) -> int:
    return dt.date.fromisoformat(iso[:10]).toordinal()


def quarter_of(day: int) -> tuple[int, int]:
    """The federal fiscal year and quarter of a day: October 1 starts the next year's first."""
    d = dt.date.fromordinal(day)
    return (d.year + 1, 1) if d.month >= 10 else (d.year, (d.month - 1) // 3 + 2)


def quarter_start(fy: int, quarter: int) -> dt.date:
    return dt.date(fy - 1, 10, 1) if quarter == 1 else dt.date(fy, 3 * quarter - 5, 1)


def _month_of(day: int) -> tuple[int, int]:
    """The first and last day of a day's month."""
    first = dt.date.fromordinal(day).replace(day=1)
    return first.toordinal(), (first + dt.timedelta(days=32)).replace(day=1).toordinal() - 1


def before(q: tuple[int, int]) -> tuple[int, int]:
    return (q[0] - 1, 4) if q[1] == 1 else (q[0], q[1] - 1)


def quantile(pairs: list[Pair], share: float) -> int:
    """The wait at `share` of the weight, `pairs` sorted and not empty."""
    want, seen = share * sum(w for _, w in pairs), 0.0
    for wait, weight in pairs:
        seen += weight
        if seen >= want:
            return wait
    return pairs[-1][0]


def median(pairs: list[Pair]) -> int:
    return quantile(sorted(pairs), 0.5)


def median_range(pairs: list[Pair]) -> tuple[int, int, int]:
    """The median and its 95% range from the cases' order: the waits at a half, give or take 0.98 over root n."""
    ordered = sorted(pairs)
    off = 0.98 / math.sqrt(len(ordered))
    return quantile(ordered, 0.5), quantile(ordered, max(0.0, 0.5 - off)), quantile(ordered, min(1.0, 0.5 + off))


def weights(checked: dict[str, int]) -> dict[str, float]:
    """{the first MILLION characters: numbers issued over numbers checked}, for the online numbers below the newest whole
    block. Past it the numbers are still being issued, so there's nothing to divide by and a case counts once."""
    whole = [b for b, n in checked.items() if b.startswith("IOE0") and n >= WHOLE_BLOCK]
    if not whole:
        return {}
    seen: Counter = Counter()
    for block, n in checked.items():
        if block.startswith("IOE0"):
            seen[block[:MILLION]] += min(n, BLOCK_NUMBERS)
    newest = max(whole)[:MILLION]
    return {m: 10 * BLOCK_NUMBERS / n for m, n in seen.items() if m < newest and n > 0}


def passes(ours: tuple[int, float | None], official: tuple[int, float | None], near: float = NEAR_MONTHS) -> bool:
    """Whether one quarter bears the sample out: (approvals, median months) of ours against USCIS's, `near` months apart at most."""
    (n, months), (approved, published) = ours, official
    if not approved or not SHARE[0] <= n / approved <= SHARE[1]:
        return False
    if n / approved >= WHOLE:
        return True
    if months is None or published is None:
        return False
    return abs(months - published) <= max(near, NEAR_SHARE * published)


def official_quarters(rows: Iterable) -> dict[str, dict[tuple[int, int], tuple[int, float | None]]]:
    """uscis_form_quarters' (form, fy, quarter, approved, median_months) as {form: {quarter: (approved, median)}}. A form
    USCIS splits into lines has its approvals added up and no median: the lines' medians don't add."""
    lines: dict[tuple[str, tuple[int, int]], list] = defaultdict(list)
    for form, fy, quarter, approved, months in rows:
        lines[(str(form), (int(fy), int(quarter)))].append((approved, months))
    out: dict[str, dict] = defaultdict(dict)
    for (form, q), got in lines.items():
        if any(a is None for a, _ in got):
            continue
        months = got[0][1] if len(got) == 1 else None
        out[form][q] = (sum(int(a) for a, _ in got), None if months is None else float(months))
    return dict(out)


def with_dropped(doc: dict, last: dict | None) -> dict:
    """`doc` with `dropped`, {form: [the day it went out, why]}: a form the last document showed and this one doesn't,
    carried until it's shown again (check_ingest_health.py warns about a new one)."""
    last = last or {}
    dropped = {f: got for f, got in (last.get("dropped") or {}).items() if f not in doc["forms"]}
    for form in last.get("forms") or {}:
        if form not in doc["forms"]:
            dropped[form] = [doc["as_of"], doc["withheld"].get(form, "USCIS's quarters no longer list it")]
    return {**doc, "dropped": dropped}


class WeeklyWaits:
    def __init__(self, also: Callable[[str, str, str, str], None] | None = None) -> None:
        """`also` is handed each receipt as it ends: (receipt, form, received day, approval's own day), "" for none."""
        self._also = also
        self._since = _day(SINCE)
        self._ranges: dict[str, int] = {}
        self._received: dict[int, Counter] = defaultdict(Counter)
        # {form: {approval day, range and own received day packed in one number: cases}}
        self._approved: dict[str, Counter] = defaultdict(Counter)
        self._days: dict[str, int] = {}
        # {form in RECORDS: {what became of it, approval day, range and own received day in one number: cases}}
        self._filed: dict[str, Counter] = defaultdict(Counter)

    def _on(self, iso: str) -> int:
        got = self._days.get(iso)
        if got is None:
            got = self._days[iso] = _day(iso)
        return got

    def _close(self, receipt: str | None, form: str, received: str, approved: tuple[str, str], last: str) -> None:
        if not receipt or not (received or approved[0] or form in RECORDS):
            return
        at = self._ranges.setdefault(receipt[:RANGE], len(self._ranges))
        if received:
            self._received[at][self._on(received)] += 1
        day, status = approved
        if self._also:
            self._also(receipt, form, received, day if status in APPROVAL else "")
        if form and status in APPROVAL and self._on(day) >= self._since:
            own = self._on(received) if received and received <= day else 0
            self._approved[form][self._on(day) << 44 | at << 20 | own] += 1
        if form in RECORDS and last != "rejected" and (not approved[0] or status in APPROVAL):
            end = APPROVED if approved[0] else ENDED if last in ("denied", "withdrawn", "closed") else WAITING
            on = self._on(day) if approved[0] else 0
            own = self._on(received) if received and (not on or received <= day) else 0
            self._filed[form][end << 64 | on << 44 | at << 20 | own] += 1

    def watch(self, rows: Iterable[tuple]) -> Iterator[tuple]:
        """Pass the history's rows through (receipt, form, status, grp, usc_on, ...), counting each receipt as it ends.
        The first approved status decides: one that opens on a card or a transfer was approved before we looked."""
        cur, form, received, first, last = None, "", "", ("", ""), ""
        for row in rows:
            if row[0] != cur:
                self._close(cur, form, received, first, last)
                cur, form, received, first = row[0], "", "", ("", "")
            form, day, last = row[1] or form, row[4], row[3]
            if row[3] == "approved":
                # With no day of its own it keeps the place it was seen in, and never counts as an approval's day.
                if not first[0] or (day or row[5]) < first[0]:
                    first = (day or row[5], row[2] if day else "")
            elif day and row[3] == "waiting" and row[2].startswith(RECEIVED) and (not received or day < received):
                received = day
            yield row
        self._close(cur, form, received, first, last)

    def _spans(self) -> dict[int, tuple[int, int]]:
        """{range: (median received day, how many days its middle half covers)}."""
        out = {}
        for at, days in self._received.items():
            if sum(days.values()) >= RANGE_FLOOR:
                got = [(d, float(n)) for d, n in sorted(days.items())]
                out[at] = (quantile(got, 0.5), quantile(got, 0.75) - quantile(got, 0.25))
        return out

    def figures(self, as_of: str, official: dict, checked: dict[str, int], settled: dt.date) -> dict:
        """The doc the pages read ('uscis_weekly_waits'), its days counted to `settled`, the newest our checks have
        finished with (settled_day in ingest_uscis_sample.py): the newest week is the last whose Sunday has. "forms" is empty when nothing passes, and `withheld` says why. A read with no approval in it says so in `reason`."""
        if not self._approved:
            return {"as_of": as_of, "forms": {}, "reason": "the history held no approvals"}
        spans, by_million = self._spans(), weights(checked)
        names = array("d", [0.0]) * len(self._ranges)
        for name, at in self._ranges.items():
            names[at] = by_million.get(name[:MILLION], 1.0)
        last = settled.toordinal()
        forms: dict[str, dict] = {}
        withheld: dict[str, str] = {}
        for form, published in sorted(official.items()):
            got = self._form(self._approved.get(form) or Counter(), published, spans, names, last)
            if isinstance(got, str):
                withheld[form] = got
            else:
                forms[form] = got
        records = {}
        for form in sorted(RECORDS & official.keys()):
            shown = forms.get(form) or self._form(self._approved.get(form) or Counter(), official[form], spans, names, last, RECORD_NEAR_MONTHS)
            if isinstance(shown, dict):
                records[form] = {**self._record(form, spans, last, shown), "quarters": shown["quarters"]}
        return {"as_of": as_of, "min_week": MIN_WEEK, "soon_days": SOON_DAYS, "forms": forms, "withheld": withheld, "records": records}

    def _record(self, form: str, spans: dict, last: int, shown: dict) -> dict:
        """What became of each week's filings, and each listed week's approvals by the month they were filed: counts of the
        cases we checked, never weighted. `filed` is [[Monday, filed, approved, ended without approval, median days of the
        approved, [approved within 15 days, 30, ...]]], for the filing weeks since the form's own weeks begin;
        `filed_months` is the same by whole month, for a day whose week has too few."""
        # {(first day, last day) of a filing week or month: [filed, ended without approval], and the approved ones' waits}
        groups: dict[tuple[int, int], list[int]] = defaultdict(lambda: [0, 0])
        waits: dict[tuple[int, int], Counter] = defaultdict(Counter)
        months: dict[int, dict[str, Counter]] = defaultdict(lambda: defaultdict(Counter))
        since = _day(shown["from"])
        listed = {_day(w[0]) for w in shown["weeks"]}
        for packed, n in self._filed[form].items():
            end, on, at, own = packed >> 64, packed >> 44 & 0xFFFFF, packed >> 20 & 0xFFFFFF, packed & 0xFFFFF
            span = spans.get(at)
            if not own and not span:
                continue
            filed = own or span[0]
            if filed > last or (on and on < filed):
                continue
            week = filed - (filed - 1) % 7
            if on and on - (on - 1) % 7 in listed:
                months[on - (on - 1) % 7][dt.date.fromordinal(filed).isoformat()[:7]][on - filed] += n
            for span in ((week, week + 6), _month_of(filed)):
                if span[0] < since or span[1] > last:
                    continue
                groups[span][0] += n
                if end == ENDED:
                    groups[span][1] += n
                elif on and on <= last:
                    waits[span][on - filed] += n
        rows_of: dict[bool, list] = {True: [], False: []}
        for (first, final), (n, ended) in sorted(groups.items()):
            if n < SHARE_MIN:
                continue
            got = waits[first, final]
            within = [sum(k for w, k in got.items() if w <= STEP_DAYS * s) for s in range(1, STEPS + 1) if final + STEP_DAYS * s <= last]
            mid = quantile([(w, float(k)) for w, k in sorted(got.items())], 0.5) if sum(got.values()) >= MEDIAN_MIN else None
            rows_of[final - first == 6].append([dt.date.fromordinal(first).isoformat(), n, sum(got.values()), ended, mid, within])
        by_month = {}
        for week, held in sorted(months.items()):
            rows = [[m, sum(c.values()), quantile([(w, float(k)) for w, k in sorted(c.items())], 0.5)] for m, c in sorted(held.items())]
            by_month[dt.date.fromordinal(week).isoformat()] = [sum(r[1] for r in rows), [r for r in rows if r[1] >= MONTH_FLOOR]]
        return {"to": dt.date.fromordinal(last).isoformat(), "step": STEP_DAYS, "filed": rows_of[True], "filed_months": rows_of[False], "months": by_month}

    def _form(self, cases: Counter, published: dict, spans: dict, names: array, last: int, near: float = NEAR_MONTHS) -> dict | str:
        weeks: dict[int, list[Pair]] = defaultdict(list)
        quarters: dict[tuple[int, int], list[Pair]] = defaultdict(list)
        widths: Counter = Counter()
        for packed, n in cases.items():
            day, at, own = packed >> 44, packed >> 20 & 0xFFFFFF, packed & 0xFFFFF
            span = spans.get(at)
            if not own and not span:
                continue
            wait = day - (own or span[0])
            if wait < 0:
                continue
            pairs = [(wait, names[at])] * n
            quarters[quarter_of(day)] += pairs
            weeks[day - (day - 1) % 7] += pairs
            if not own:
                widths[span[1]] += n
        held: list[list] = []
        broke = ""
        q = max(published) if published else None
        while q in published:
            pairs = quarters.get(q) or []
            raw = median([(w, 1.0) for w, _ in pairs]) if pairs else None
            weighted = median(pairs) if pairs else None
            ours = (len(pairs), None if weighted is None else weighted / MONTH_DAYS)
            if not passes(ours, published[q], near):
                broke = (f": in FY{q[0]} Q{q[1]} ours are {ours[0]:,} approvals against {published[q][0] or 0:,}, "
                         f"{'no' if ours[1] is None else round(ours[1], 1)} months against {published[q][1] or 'none'}")
                break
            if abs(weighted - raw) > max(1, WEIGHT_MOVES * raw):
                broke = f": in FY{q[0]} Q{q[1]} weighting moves the days from {raw} to {weighted}"
                break
            held.append([q[0], q[1], len(pairs), published[q][0], round(ours[1], 1), published[q][1]])
            q = before(q)
        if len(held) < QUARTERS:
            return f"USCIS's published quarters bear out {len(held)} of the newest {QUARTERS}{broke}"
        start = quarter_start(held[-1][0], held[-1][1]).toordinal()
        rows = []
        for monday in sorted(weeks):
            pairs = weeks[monday]
            if monday < start or monday + 6 > last or len(pairs) < MIN_WEEK:
                continue
            mid, low, high = median_range(pairs)
            soon = sum(w for wait, w in pairs if wait <= SOON_DAYS) / sum(w for _, w in pairs)
            rows.append([dt.date.fromordinal(monday).isoformat(), len(pairs), mid, low, high, round(soon, 3)])
        if len(rows) < MIN_WEEKS:
            return f"only {len(rows)} weeks have {MIN_WEEK} approvals"
        total, seen, dated = sum(widths.values()), 0, 0
        for width, n in sorted(widths.items()):
            seen += n
            if seen * 2 >= total:
                dated = math.ceil(width / 2)
                break
        newest = last - 6 - (last - 6 - 1) % 7
        return {"from": rows[0][0], "newest": dt.date.fromordinal(newest).isoformat(), "dated_within": max(1, dated),
                "quarters": held, "weeks": rows}
