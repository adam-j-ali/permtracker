#!/usr/bin/env python3
"""Whether every place that shows a DOL case says the same status, checked right after a pass wrote new ones.

One status is shown on the case's own page, its filing day, its employer's page and in the case search, each from its
own copy. follow_changes.py moves them together; this reads them back and fails when one is behind:

  copy    the employer pages' copy (perm_live_recent) against the case itself, every row
  search  the case search's index against the case itself, for the last day's moves
  pages   the filing-day page, as the site serves it, for the newest moves

A case that moved in the last SETTLE_MIN minutes is left out: the next run reads it.

    python3 scripts/check_in_step.py [--no-pages]
"""

from __future__ import annotations

import argparse
import os
import pathlib
import re
import sqlite3
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_case_index import canonical_status  # noqa: E402
from lib_db import Database, query_rows, record_run  # noqa: E402
from site_audit import BASE, Upstream, fetch_page  # noqa: E402 - the site's own front door, as the audit reads it

SCRIPT = "check_in_step.py"
SETTLE_MIN = 8
DAY_MS = 86_400_000
PAGES = 3
# A case and its status as a filing-day page carries them to the browser.
ON_PAGE = re.compile(r'caseNumber\\?":\\?"([A-Z]-\d{3}-\d{5}-\d+)\\?",\\?"status\\?":\\?"([^"\\]+)')


def copy_behind(db, before_ms: int) -> list[str]:
    """The cases whose employer-page copy says another status than the case."""
    return [str(r[0]) for r in query_rows(
        db, "SELECT l.case_number FROM perm_live_recent l JOIN perm_case_status s ON s.case_number = l.case_number "
            "WHERE (l.status <> s.current_status OR l.is_final <> s.is_final) AND s.fetched_at < ?", [before_ms])]


def newest_moves(db, since_ms: int, before_ms: int) -> list[tuple[str, str, str]]:
    """(case, status now, filing day) of the PERM cases that moved in the window and that no published file
    holds yet (a file's own word can stand for a decided case), newest move first."""
    rows = query_rows(
        db, "SELECT s.case_number, s.current_status, s.filing_date, MAX(e.changed_at) FROM perm_case_events e "
            "JOIN perm_case_status s ON s.case_number = e.case_number "
            "WHERE e.changed_at >= ? AND NOT EXISTS (SELECT 1 FROM perm_cases c WHERE c.case_number = s.case_number) GROUP BY s.case_number HAVING MAX(e.changed_at) < ? ORDER BY 4 DESC", [since_ms, before_ms])
    return [(str(r[0]), canonical_status(r[1]), str(r[2] or "")[:10]) for r in rows]


def search_behind(path: str, moves: list[tuple[str, str, str]]) -> list[str]:
    """The moved cases the search index holds under another status, or not at all."""
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=30)
    try:
        held: dict[str, str] = {}
        for i in range(0, len(moves), 400):
            part = [m[0] for m in moves[i:i + 400]]
            q = ",".join("?" * len(part))
            held.update((str(c), canonical_status(s)) for c, s in con.execute(
                f"SELECT case_number, status FROM case_search WHERE program = 'perm' AND case_number IN ({q})", part))
    finally:
        con.close()
    return [case for case, status, _ in moves if held.get(case) != status]


def pages_behind(read, moves: list[tuple[str, str, str]]) -> list[str]:
    """The newest moves whose filing-day page shows another status or doesn't list them, and a page that couldn't be
    read; one page a day."""
    out: list[str] = []
    days: dict[str, dict[str, str]] = {}
    for case, status, day in moves:
        if not day or (day not in days and len(days) >= PAGES):
            continue
        if day not in days:
            days[day] = {c: canonical_status(s) for c, s in ON_PAGE.findall(read(f"/perm-queue/{day[:7]}/{day[8:]}"))}
            if not days[day]:
                out.append(f"the page for {day} couldn't be read")
        if days[day] and days[day].get(case) != status:
            out.append(f"{case} on {day}: {days[day].get(case) or 'not listed'}, not {status}")
    return out


def page_html(up: Upstream, path: str) -> str:
    """A page's HTML as the site's own front door serves it, or "" when it couldn't be read."""
    return fetch_page(up, path).get("html") or ""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--base", default=BASE, help="the front door to read through (nginx on the server)")
    ap.add_argument("--no-pages", action="store_true", help="the stored copies only")
    a = ap.parse_args(argv)
    db = Database()
    started = time.time()
    now = int(started * 1000)
    before = now - SETTLE_MIN * 60_000
    moves = newest_moves(db, now - DAY_MS, before)
    behind = {"the employer pages' copy": copy_behind(db, before)}
    index = os.environ.get("DATABASE_SEARCH_LOCAL_PATH", "")
    if index:
        behind["the case search"] = search_behind(index, moves)
    if not a.no_pages:
        upstream = Upstream(a.base)
        behind["the filing-day pages"] = pages_behind(lambda path: page_html(upstream, path), moves)
    bad = {k: v for k, v in behind.items() if v}
    note = "; ".join(f"{k}: {len(v):,} behind, e.g. {v[0]}" for k, v in bad.items()) or f"{len(moves):,} moves in a day, every copy in step"
    print(note)
    record_run(db, SCRIPT, status="error" if bad else "ok", rows_written=0, note=note[:500], started_at=started)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
