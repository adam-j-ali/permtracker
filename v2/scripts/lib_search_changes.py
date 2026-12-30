"""What a writer of DOL's source tables tells the case index's nightly run (build_case_index.py --nightly).

A move DOL's live record logs is found by itself. Everything else is said here, one row each in `search_changes` on the
main database: `file` (a family whose DOL file was loaded, read whole that night), `case` (one number), `employer` and
`firm` (a page slug whose cases the page maps now put elsewhere). The nightly run deletes what it has read, and only
rows said before it started, so one said while it reads stays for the next run. A writer that stops part way is why a
load says so both before and after it writes.
"""
from __future__ import annotations

import time
from collections.abc import Iterable

from lib_db import query_rows, run_stmts, stmt

TABLE = "search_changes"
DDL = (f"CREATE TABLE IF NOT EXISTS {TABLE} (kind TEXT NOT NULL, value TEXT NOT NULL, at INTEGER NOT NULL, "
       "PRIMARY KEY (kind, value)) WITHOUT ROWID")
# The index's families each source table's cases are in: the H-2B and CW-1 wage requests are in the wage requests' file.
FAMILIES_OF = {
    "perm_cases": ("perm",), "perm_cases_history": ("perm",), "pwd_cases": ("pwd", "seasonal"),
    "lca_cases": ("lca",), "lca_cases_history": ("lca",), "seasonal_cases": ("seasonal",),
}
ROWS_PER_STMT = 500


def announce(db, kind: str, values: Iterable[str]) -> None:
    rows = sorted({str(v) for v in values if v})
    if not rows:
        return
    now = int(time.time() * 1000)
    db.execute(DDL)
    run_stmts(db, (stmt(f"INSERT OR REPLACE INTO {TABLE} (kind, value, at) VALUES "
                        + ", ".join(["(?, ?, ?)"] * len(chunk)), [x for v in chunk for x in (kind, v, now)])
                   for chunk in (rows[i:i + ROWS_PER_STMT] for i in range(0, len(rows), ROWS_PER_STMT))))


def announce_load(db, table: str) -> None:
    """A DOL file's rows are going into (or are in) `table`."""
    announce(db, "file", FAMILIES_OF[table])


def waiting(db, before_ms: int) -> dict[str, list[str]]:
    """What was said before `before_ms`, by kind. A table that can't be read raises: never "nothing changed"."""
    db.execute(DDL)
    out: dict[str, list[str]] = {}
    for kind, value in query_rows(db, f"SELECT kind, value FROM {TABLE} WHERE at < ?", [before_ms]):
        out.setdefault(str(kind), []).append(str(value))
    return out


def read_done(db, kind: str, values: list[str], before_ms: int) -> None:
    for i in range(0, len(values), ROWS_PER_STMT):
        chunk = values[i:i + ROWS_PER_STMT]
        db.execute(f"DELETE FROM {TABLE} WHERE kind = ? AND at < ? AND value IN ({','.join('?' * len(chunk))})",
                   [kind, before_ms, *chunk])
