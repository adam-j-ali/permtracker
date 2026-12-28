"""The master search's table of the listed shared timelines: the public list's own rows.

Convex sends them ready (convex/lib/listedRows.ts, through GET /reported-export): a column list and one row a listed
timeline, each step as days from its first one with one month. They replace the table whole, in one commit, so a
timeline taken off the list (hidden, made private, deleted) is gone from the search at the same build.
"""
from __future__ import annotations

import re

TABLE = "listed_timelines"
NAME = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,60}$")


def write(db, columns: list[list[str]], rows: list[dict]) -> int:
    """Replace the table with `rows`. A column name or type it doesn't take raises: each goes into a statement."""
    from lib_db import add_missing_columns, run_stmts, stmt
    types = {name: kind for name, kind in columns if NAME.match(name) and kind in ("TEXT", "INTEGER")}
    if len(types) != len(columns) or "row_no" not in types:
        raise RuntimeError("Convex's listed timelines came with columns this build doesn't take")
    cols = ", ".join(f"{n} {k}{' PRIMARY KEY' if n == 'row_no' else ''}" for n, k in types.items())
    db.execute(f"CREATE TABLE IF NOT EXISTS {TABLE} ({cols})")  # nosemgrep: names checked above
    add_missing_columns(db, TABLE, types)
    names = list(types)
    sql = f"INSERT INTO {TABLE} ({', '.join(names)}) VALUES ({', '.join('?' * len(names))})"  # nosemgrep
    reqs = [stmt(f"DELETE FROM {TABLE}")] + [stmt(sql, [r.get(n) for n in names]) for r in rows]  # nosemgrep
    run_stmts(db, reqs, per_request=len(reqs), one_commit=True)
    return len(rows)


def drop(db) -> None:
    db.execute(f"DROP TABLE IF EXISTS {TABLE}")  # nosemgrep: a constant table name
