#!/usr/bin/env python3
"""Set every case's filing day in one program by the one rule (`queue_date`), after the rule changes.

For PERM the sweep's own heal does the same for the few rows a pass can move, and refuses more than 10,000 at once. This
reads every case, 20,000 numbers at a time, and prints what would change per filing month. It writes only with --write.

    python3 scripts/backfill_filing_days.py            # what would change, nothing written
    python3 scripts/backfill_filing_days.py --write
    python3 scripts/backfill_filing_days.py --program pwd            # wage requests; also seasonal and lca

After a write, rebuild what's counted by filing day (printed at the end).
"""
from __future__ import annotations

import argparse
import collections
import datetime
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from ingest_case_status_direct import filing_day_moves, write_filing_days  # noqa: E402
from lib_db import Database, query_rows, record_run  # noqa: E402

SCRIPT = "backfill_filing_days.py"
SLICE = 20_000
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
    written = write_filing_days(db, moves, PROGRAMS[args.program]["table"])
    left, _ = read_moves(db, program=args.program)
    record_run(db, SCRIPT, status="ok" if not left else "partial", rows_written=written,
               note=f"{args.program}: {written:,} filing days set by queue_date; {len(left):,} left")
    print(f"{written:,} written, {len(left):,} left to change. Now run, in order:")
    for line in (PROGRAMS[args.program]["docs"], *AFTER):
        print(f"  {line}")
    return 1 if left else 0


if __name__ == "__main__":
    sys.exit(main())
