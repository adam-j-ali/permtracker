#!/usr/bin/env python3
"""Set every case's filing day in one program by the one rule (`queue_date`), after the rule changes.

For PERM the sweep's own heal does the same for the few rows a pass can move, and refuses more than 10,000 at once. This
reads every case, 20,000 numbers at a time, and prints what would change per filing month. It writes only with --write.

    python3 scripts/backfill_filing_days.py            # what would change, nothing written
    python3 scripts/backfill_filing_days.py --write
    python3 scripts/backfill_filing_days.py --program pwd            # wage requests; also seasonal and lca

It writes only from 1 to 5 AM Eastern, one filing day to a commit, oldest first, and stops at 5: run it again to go on.
Each case is on its old day or its new one at every moment, never on both and never on neither, so a day's own page is
between the two only while its commits go by. The whole program in one commit would hold the write lock too long (a
65,000-row swap stopped every write for 20 minutes, Dec 23 2026).

After a write, rebuild what's counted by filing day (printed at the end).
"""
from __future__ import annotations

import argparse
import collections
import datetime
import itertools
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from ingest_case_status_direct import filing_day_moves  # noqa: E402
from lib_days import ET  # noqa: E402
from lib_db import Database, query_rows, record_run, run_groups, stmt  # noqa: E402

SCRIPT = "backfill_filing_days.py"
SLICE = 20_000
COMMIT = 500            # cases to a commit at most: a filing day with more takes several
PAUSE_S = 0.05          # between commits, so the site's own writes get their turn
PROGRAMS = {
    "perm": {"table": "perm_case_status", "file": "perm_cases", "docs": "python3 scripts/ingest_case_status_direct.py --docs"},
    # The daytime pass writes every other program's summary, and the wage requests' line, with what it finds.
    "pwd": {"table": "pwd_case_status", "file": "pwd_cases", "docs": "python3 scripts/ingest_pwd_status_direct.py --active"},
    # DOL's prevailing wage file holds the H-2B and CW-1 wage requests.
    "seasonal": {"table": "seasonal_case_status", "file": "seasonal_cases", "file2": "pwd_cases",
                 "docs": "python3 scripts/ingest_pwd_status_direct.py --active"},
    # The LCA file is in a database of its own; its case numbers and received days are kept beside the live table.
    "lca": {"table": "lca_case_status", "file": "lca_case_numbers",
            "docs": "python3 scripts/ingest_pwd_status_direct.py --active"},
}
AFTER = ("python3 scripts/build_filings_by_day.py", "python3 scripts/build_entity_detail.py --live-recent-only",
         "python3 scripts/build_case_index.py")


def read_moves(db, size: int = SLICE, program: str = "perm") -> tuple[list[tuple[str, str | None, str]], collections.Counter]:
    """Every row the rule moves, and today's count of cases per filing month."""
    moves: list[tuple[str, str | None, str]] = []
    held: collections.Counter = collections.Counter()
    last = ""
    cfg = PROGRAMS[program]
    received, join2 = "p.received_date", ""
    if "file2" in cfg:
        received, join2 = "COALESCE(p.received_date, q.received_date)", f"LEFT JOIN {cfg['file2']} q ON q.case_number = s.case_number"
    while True:
        rows = query_rows(db, f"""
            SELECT s.case_number, s.filing_date, s.submitted_date, {received}
              FROM {cfg["table"]} s LEFT JOIN {cfg["file"]} p ON p.case_number = s.case_number {join2}
             WHERE s.case_number > ? ORDER BY s.case_number LIMIT ?""", [last, size])
        if not rows:
            return moves, held
        held.update(str(r[1])[:7] for r in rows if r[1])
        moves += filing_day_moves(rows)
        last = str(rows[-1][0])


def night(now: datetime.datetime | None = None) -> bool:
    """Whether it's 1 to 5 AM Eastern, the only hours a backfill writes."""
    return 1 <= (now or datetime.datetime.now(ET)).hour < 5


def write_by_day(db, moves: list[tuple[str, str | None, str]], table: str, go=night) -> int:
    """Write the moves a filing day to a commit, oldest day first, while `go()` holds; how many rows changed.

    Each request is all or nothing, and a row is written only where it still holds the day it was read with, so a run
    stopped anywhere leaves whole days, and the next run reads what's left.
    """
    written = 0
    by_day = sorted(moves, key=lambda m: (m[1] or "", m[0]))
    for _day, group in itertools.groupby(by_day, key=lambda m: m[1]):
        for chunk in itertools.batched(group, COMMIT):
            if not go():
                return written
            stmts = [stmt(f"UPDATE {table} SET filing_date = ? WHERE case_number = ? AND filing_date IS ?", [new, cn, old])
                     for cn, old, new in chunk]
            written += sum(run_groups(db, [stmts], per_request=COMMIT)[0])
            time.sleep(PAUSE_S)
    return written


def gap_days(old: str | None, new: str) -> int | None:
    try:
        return (datetime.date.fromisoformat(new) - datetime.date.fromisoformat(str(old)[:10])).days
    except ValueError:
        return None


def month_table(moves, held) -> list[tuple[str, int, int, int]]:
    """Pure: (month, cases now, rows that change, net change to the month's count), oldest first."""
    changed: collections.Counter = collections.Counter()
    net: collections.Counter = collections.Counter()
    for _cn, old, new in moves:
        if old:
            changed[old[:7]] += 1
            net[old[:7]] -= 1
        net[new[:7]] += 1
    return [(m, held[m], changed[m], net[m]) for m in sorted(set(changed) | {k for k, v in net.items() if v})]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--program", choices=[*PROGRAMS], default="perm")
    ap.add_argument("--write", action="store_true", help="write the new days (without it, nothing is written)")
    args = ap.parse_args()
    if args.write and not night():
        print("Writes run from 1 to 5 AM Eastern only. Nothing read or written; leave out --write for the counts.")
        return 2
    db = Database()
    moves, held = read_moves(db, program=args.program)
    print("month      cases  change    net")
    for month, cases, changed, net in month_table(moves, held):
        print(f"{month}  {cases:>7,} {changed:>7,} {net:>+6,}")
    gaps = collections.Counter(gap_days(old, new) for _cn, old, new in moves)
    print(f"{len(moves):,} of {sum(held.values()):,} cases change; days moved: "
          + (", ".join(f"{'no day before' if g is None else f'{g:+d}'} x {n:,}" for g, n in gaps.most_common()) or "none"))
    if not args.write:
        print("Dry run: nothing written.")
        return 0
    started = time.time()
    try:
        written = write_by_day(db, moves, PROGRAMS[args.program]["table"])
        left, _ = read_moves(db, program=args.program)
    except Exception as exc:
        record_run(db, SCRIPT, status="failed", started_at=started, note=f"{args.program}: stopped, run it again: {str(exc)[:200]}")
        raise
    record_run(db, SCRIPT, status="ok" if not left else "partial", rows_written=written, started_at=started,
               note=f"{args.program}: {written:,} filing days set by queue_date; {len(left):,} left")
    print(f"{written:,} written, {len(left):,} left to change.")
    if left:
        print("Run it again to finish, before the rebuilds.")
        return 1
    print("Now run, in order:")
    for line in (PROGRAMS[args.program]["docs"], *AFTER):
        print(f"  {line}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
