"""Who USCIS is approving out of the cases still waiting, for each form: by the month a case was filed, and by the status
it showed when the span began. How many were waiting then, and how many of those were approved in it.

A count of approvals can't say this: a month with 300 approvals out of 90,000 waiting moves slower than one with 200 out
of 2,000. It takes every waiting case looked at again, which the sample does.

A case counts once, on its first decision after the span began. One filed in or after the span's first month wasn't
waiting when it began, so those months are left out. Counts only: no receipt number leaves the load.
"""
from __future__ import annotations

import csv
import datetime as dt
from collections import defaultdict
from collections.abc import Iterable

from lib_floors import SHARE_MIN
from lib_i485_filed_with import FILED_WITH, Packages

SPAN_DAYS = 28
# The first day every waiting case was being looked at again (the sample's own whole days begin here).
WATCHED_FROM = "2026-11-30"
# A form joins once this many of its waiting cases were approved in the span: under it most months show nothing.
FORM_FLOOR = 200
KEY = "uscis_open_odds"
OPEN = frozenset({"waiting", "rfe"})


ENDED = frozenset({"approved", "denied", "closed", "withdrawn", "revoked"})
# Every change seen on one day: a span and the days since are a few dozen indexed reads.
CHANGES_SQL = "SELECT receipt, from_status, from_grp, to_grp, decided_on FROM uscis_sample_events WHERE on_day = ?"


def span(settled: dt.date) -> tuple[dt.date, dt.date]:
    return max(dt.date.fromisoformat(WATCHED_FROM), settled - dt.timedelta(days=SPAN_DAYS - 1)), settled


def read_changes(changes: Iterable[tuple], left: dict[str, tuple[str, str]], began: dict[str, str]) -> None:
    """Take one day's changes, days in order: `began` keeps the status each case showed before its first change since the
    span began, `left` the day and kind of its first decision."""
    for receipt, from_status, from_grp, to_grp, decided_on in changes:
        began.setdefault(receipt, from_status or "")
        if from_grp in OPEN and to_grp in ENDED and decided_on:
            left.setdefault(receipt, (decided_on, to_grp))


def count(lines: Iterable[str], left: dict[str, tuple[str, str]], began: dict[str, str], first: str, last: str) -> dict:
    """{"forms": {form: [[month filed, waiting when the span began, approved in it, ended another way], ...]},
    "statuses": {form: [[status shown when it began, the same three], ...]}} from the cases file's lines (receipt, form,
    group, status, ..., month, kind). Months run oldest first, statuses from the most cases. "kinds" holds the I-485
    month rows again for each petition it was filed with (lib_i485_filed_with); the lines are in receipt order."""
    months: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    statuses: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    kinds: dict[str, dict[str, list[int]]] = {k: defaultdict(lambda: [0, 0, 0]) for k in FILED_WITH}

    def tally(row: list[int], on: str, what: str) -> None:
        row[0] += 1
        if what and on <= last:
            row[1 if what == "approved" else 2] += 1

    packages = Packages(lambda item, kind: item and tally(kinds[kind][item[0]], *item[1:]))
    for cells in csv.reader(lines):
        receipt, form, group, status = cells[:4]
        month = cells[-2]
        counted = None
        on, what = left.get(receipt, ("", ""))
        # Decided before the span: it wasn't waiting. With no decision read, only a case still open was.
        if form and month and month < first[:7] and not ((on < first) if what else (group not in OPEN)):
            tally(months[form][month], on, what)
            tally(statuses[form][began.get(receipt, status)], on, what)
            counted = (month, on, what)
        packages.add(receipt, form, counted if form == "I-485" else None)
    packages.close()

    def month_rows(by: dict[str, list[int]]) -> list[list]:
        return [[m, *by[m]] for m in sorted(by) if by[m][0] >= SHARE_MIN]

    shown = sorted(f for f, by in months.items() if sum(r[1] for r in by.values()) >= FORM_FLOOR)
    return {
        "forms": {f: rows for f in shown if (rows := month_rows(months[f]))},
        "kinds": {"I-485": {k: month_rows(by) for k, by in kinds.items()}} if "I-485" in shown else {},
        "statuses": {f: rows for f in shown
                     if (rows := sorted(([s, *r] for s, r in statuses[f].items() if s and r[0] >= SHARE_MIN), key=lambda r: (-r[1], r[0])))},
    }


def write_open_odds(db, open_csv, cases_path: str | None, settled: dt.date | None, today: dt.date) -> int:
    """Write 'uscis_open_odds' for the span to the last finished day; returns the approvals counted. Nothing to read
    keeps the last document."""
    from lib_db import query_rows, write_doc

    if not cases_path or not settled or settled.isoformat() < WATCHED_FROM:
        return 0
    first, last = span(settled)
    left: dict[str, tuple[str, str]] = {}
    began: dict[str, str] = {}
    # The file shows each case as it is now, so the changes are read to today, not to the span's end.
    for i in range((today - first).days + 1):
        read_changes(query_rows(db, CHANGES_SQL, [(first + dt.timedelta(days=i)).isoformat()]), left, began)
    if not left:
        return 0
    with open_csv(cases_path) as f:
        next(f, None)
        got = count(f, left, began, first.isoformat(), last.isoformat())
    if got["forms"]:
        write_doc(db, KEY, {"from": first.isoformat(), "to": last.isoformat(), **got})
    return sum(r[2] for rows in got["forms"].values() for r in rows)
