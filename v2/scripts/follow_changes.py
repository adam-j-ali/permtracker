#!/usr/bin/env python3
"""Bring everything that shows a DOL case up to its newest status, once a job has written one.

A status is written in one place and shown in many: the case's own page, its filing day and month, its employer's page,
the day's list of changes, the case search. Each had its own refresh clock, so one case could read two statuses on two
pages for hours (a reader compared a filing day with the case search, Dec 2026). This runs after every pass and every
watched-case check and moves them together:

  1. reads the moves recorded since it last ran, in every DOL program, and the cases first seen in that time
     (a case first seen logs no move);
  2. brings the search index up to them (build_case_index.py --cases-file, the catch-up timer's own builder);
  3. expires the filing days, months, employers and change days they appear on (/api/revalidate-changes, both web
     copies) and drops Cloudflare's copies of exactly those pages (purge_edge.py).

Employer pages move for PERM cases and wage requests; an H-1B LCA's move (about 1,250 a day) reaches its filing day.
The mark it keeps (perm_docs 'followed_changes') moves only when every step worked, so a failed run is made up by the
next. A move is stamped before it's written, so each run reads `--overlap` minutes behind the mark; reading one twice
refreshes the same pages again and costs nothing else.

    python3 scripts/follow_changes.py [--overlap MINUTES] [--dry-run]
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import purge_edge  # noqa: E402
from build_case_index import RECENT_DAYS, day_code, number_prefixes  # noqa: E402
from lib_days import today_et  # noqa: E402
from lib_db import Database, et_date, query_rows, read_doc, record_run, write_doc  # noqa: E402

SCRIPT = "follow_changes.py"
MARK = "followed_changes"
OVERLAP_MIN = 6  # the 5-minute check writes within a minute or two of its stamp; a long pass gives its own length
# With no mark, or one older than this, the run looks back this far: the passes' own rebuilds cover anything older.
FIRST_LOOK_H = 6
# The endpoint's own limits (src/app/api/revalidate-changes/route.ts).
DAYS_A_CALL, EMPLOYERS_A_CALL, CHANGE_DAYS_A_CALL = 400, 800, 14
# Each program's cases, its moves, and the employer's slug beside a case: PERM's is on its live copy, or the published
# row; an H-1B LCA's and a seasonal case's moves reach no employer page.
PROGRAMS = (
    ("perm_case_status", "perm_case_events", "COALESCE(l.employer_slug, c.employer_slug)",
     "LEFT JOIN perm_live_recent l ON l.case_number = s.case_number LEFT JOIN perm_cases c ON c.case_number = s.case_number"),
    ("pwd_case_status", "pwd_case_events", "s.employer_slug", ""),
    ("seasonal_case_status", "seasonal_case_events", "NULL", ""),
    ("lca_case_status", "lca_case_events", "NULL", ""),
)


def chunks(items: list[str], n: int) -> list[list[str]]:
    return [items[i:i + n] for i in range(0, len(items), n)]


def moved(db, since_ms: int, today: dt.date) -> tuple[list[str], list[str], list[str]]:
    """(cases, filing days, employer slugs) of what moved, or was first seen, at or after `since_ms`: one read of each
    program's moves by their day index, and one of its newest filing days' numbers by the primary key."""
    cases: set[str] = set()
    days: set[str] = set()
    slugs: set[str] = set()
    start = day_code(today - dt.timedelta(days=RECENT_DAYS))
    for table, events, slug, joins in PROGRAMS:
        reads = [(f"SELECT s.case_number, s.filing_date, {slug} FROM {events} e JOIN {table} s ON s.case_number = e.case_number "
                  f"{joins} WHERE e.changed_at >= ?", [since_ms])]
        reads += [(f"SELECT s.case_number, s.filing_date, {slug} FROM {table} s {joins} "
                   "WHERE s.case_number >= ? AND s.case_number < ? AND s.fetched_at >= ?", [prefix + start, prefix + "~", since_ms])
                  for prefix in number_prefixes(db, table)]
        for sql, args in reads:
            for case, filed, employer in query_rows(db, sql, args):
                cases.add(str(case))
                if filed:
                    days.add(str(filed)[:10])
                if employer:
                    slugs.add(str(employer))
    return sorted(cases), sorted(days), sorted(slugs)


def calls_for(days: list[str], changed: list[str], employers: list[str]) -> list[dict]:
    """The endpoint's calls, each inside its limits, every page in exactly one."""
    d, c, e = chunks(days, DAYS_A_CALL), chunks(changed, CHANGE_DAYS_A_CALL), chunks(employers, EMPLOYERS_A_CALL)
    return [{"filed": d[i] if i < len(d) else [], "changed": c[i] if i < len(c) else [], "employers": e[i] if i < len(e) else []}
            for i in range(max(len(d), len(c), len(e)))]


def change_days(since_ms: int, now_ms: int) -> list[str]:
    """The Eastern days the window touches: each has a page listing what moved that day."""
    first, last = dt.date.fromisoformat(et_date(since_ms)), dt.date.fromisoformat(et_date(now_ms))
    return [(first + dt.timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]


def expire(body: dict) -> list[str]:
    """The pages one call expired. Raises when it's refused or can't be asked: the mark then stays where it was."""
    base = os.environ.get("REVALIDATE_BASE", "http://127.0.0.1:8081").rstrip("/")
    req = urllib.request.Request(
        f"{base}/api/revalidate-changes", data=json.dumps(body).encode(), method="POST",
        headers={"x-revalidate-secret": os.environ["REVALIDATE_SECRET"], "Content-Type": "application/json",
                 "Host": "permtracker.app", "User-Agent": f"permtracker {SCRIPT}"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return [str(p) for p in json.load(r)["paths"]]


def index(cases: list[str]) -> int:
    """The search index's own builder over `cases` alone; its exit code."""
    with tempfile.NamedTemporaryFile("w", suffix=".txt") as f:
        f.write("\n".join(cases) + "\n")
        f.flush()
        builder = pathlib.Path(__file__).with_name("build_case_index.py")
        return subprocess.run([sys.executable, str(builder), "--cases-file", f.name], timeout=600, check=False).returncode


def purge(paths: list[str]) -> int:
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump({"paths": paths}, f)
        f.flush()
        return purge_edge.main([f.name])


def main(argv: list[str] | None = None, db=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--overlap", type=float, default=OVERLAP_MIN, help="minutes read again behind the last run's mark")
    ap.add_argument("--dry-run", action="store_true", help="say what would be refreshed, change nothing")
    a = ap.parse_args(argv)
    db = db or Database()
    started = time.time()
    now = int(started * 1000)
    mark = (read_doc(db, MARK) or {}).get("through")
    floor = now - FIRST_LOOK_H * 3_600_000
    since = max(floor, int(mark) - int(a.overlap * 60_000)) if isinstance(mark, (int, float)) else floor
    cases, days, employers = moved(db, since, today_et())
    if not cases:
        if not a.dry_run:
            write_doc(db, MARK, {"through": now})
        print("nothing moved")
        return 0
    calls = calls_for(days, change_days(since, now), employers)
    said = f"{len(cases):,} cases moved: {len(days):,} filing days, {len(employers):,} employers"
    if a.dry_run:
        print(said + f"; {len(calls)} call(s)")
        return 0
    failed: list[str] = []
    if index(cases):
        failed.append("the search index")
    paths: list[str] = []
    for body in calls:
        try:
            paths += expire(body)
        except (urllib.error.URLError, TimeoutError, OSError, KeyError, ValueError) as e:
            failed.append(f"the page refresh ({type(e).__name__})")
            break
    if paths and purge(paths):
        failed.append("Cloudflare's copies")
    if not failed:
        write_doc(db, MARK, {"through": now})
    note = said + f", {len(paths):,} pages refreshed" + (f"; FAILED {', '.join(failed)}" if failed else "")
    print(note)
    record_run(db, SCRIPT, status="partial" if failed else "ok", rows_written=len(paths), note=note, started_at=started)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
