"""Who USCIS is approving out of the cases still waiting: for each form, by the month a case was filed, how many were
waiting when the span began and how many of those were approved in it.

A count of approvals by filing month can't say this: a month with 300 approvals out of 90,000 waiting moves slower than
one with 200 out of 2,000. It takes every waiting case looked at again, which the sample does.

A case counts once, on its first decision in the span. One filed in or after the span's first month wasn't waiting when
it began, so those months are left out. Counts only: no receipt number leaves the load.
"""
from __future__ import annotations

import datetime as dt
import json
import os
from collections import defaultdict
from collections.abc import Iterable

SPAN_DAYS = 28
# The first day every waiting case was being looked at again (the sample's own whole days begin here).
WATCHED_FROM = "2026-11-30"
# A form joins once this many of its waiting cases were approved in the span: under it most months show nothing.
FORM_FLOOR = 200
KEY = "uscis_open_odds"
OPEN = frozenset({"waiting", "rfe"})
RECEIPT_LEN = 13

MONTH_MIN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "floors.json"), encoding="utf-8"))["floors"]["share"]["min"]

LEFT_SQL = ("SELECT receipt, to_grp FROM uscis_sample_events WHERE decided_on = ? "
            "AND from_grp IN ('waiting', 'rfe') AND to_grp IN ('approved', 'denied', 'closed', 'withdrawn', 'revoked')")


def span(settled: dt.date) -> tuple[dt.date, dt.date]:
    return max(dt.date.fromisoformat(WATCHED_FROM), settled - dt.timedelta(days=SPAN_DAYS - 1)), settled


def count(lines: Iterable[str], left: dict[str, str], before: str) -> dict[str, list[list]]:
    """{form: [[month filed, waiting when the span began, approved in it, ended another way], ...]}, oldest first, from
    the cases file's lines (receipt, form, group, ..., month, kind). `left` is what became of each case decided in the
    span; `before` is the span's first month, which is still filling."""
    forms: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    for line in lines:
        head, month, _kind = line.rstrip("\r\n").rsplit(",", 2)
        if not month or month >= before:
            continue
        receipt, form, group = head.split(",", 3)[:3]
        what = left.get(receipt)
        if not what and group not in OPEN:
            continue
        row = forms[form][month]
        row[0] += 1
        if what:
            row[1 if what == "approved" else 2] += 1
    out = {}
    for form, months in sorted(forms.items()):
        if form and sum(r[1] for r in months.values()) >= FORM_FLOOR:
            rows = [[m, *months[m]] for m in sorted(months) if months[m][0] >= MONTH_MIN]
            if rows:
                out[form] = rows
    return out


def write_open_odds(db, open_csv, cases_path: str | None, settled: dt.date | None) -> int:
    """Write 'uscis_open_odds' for the span to the last finished day; returns the approvals counted. Nothing to read
    keeps the last document."""
    from lib_db import query_rows, write_doc

    if not cases_path or not settled or settled.isoformat() < WATCHED_FROM:
        return 0
    first, last = span(settled)
    left: dict[str, str] = {}
    for i in range((last - first).days + 1):
        for receipt, what in query_rows(db, LEFT_SQL, [(first + dt.timedelta(days=i)).isoformat()]):
            left.setdefault(str(receipt), str(what))
    if not left:
        return 0
    with open_csv(cases_path) as f:
        next(f, None)
        forms = count(f, left, first.isoformat()[:7])
    if forms:
        write_doc(db, KEY, {"from": first.isoformat(), "to": last.isoformat(), "forms": forms})
    return sum(r[2] for rows in forms.values() for r in rows)
