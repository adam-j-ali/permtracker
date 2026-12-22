#!/usr/bin/env python3
"""A read that failed is "nothing stored" only when its table isn't there yet (lib_db.missing_table).

A busy database read as an empty one sends every row again, takes every page's address for a free one, or passes a
check for lost rows. So each script step that calls a failed read a first run must name the missing table and raise
anything else. Run: python3 scripts/test_missing_table.py"""
from __future__ import annotations

import ast
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import ingest_court_dockets  # noqa: E402
import ingest_oig_news  # noqa: E402
import ingest_pwd_status_direct  # noqa: E402
from lib_db import missing_table  # noqa: E402

FIRST_RUN = re.compile(r"first run|no table yet|no runs yet|never had|before the first", re.I)
bad: list[str] = []


def check(name: str, ok: bool) -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}")
    if not ok:
        bad.append(name)


class Failing:
    """A database whose every read fails with one message."""
    url = "test"

    def __init__(self, message: str) -> None:
        self.message = message

    def __getattr__(self, _name: str):
        def fail(*_a, **_k):
            raise RuntimeError(self.message)
        return fail


def outcome(fn, db):
    try:
        return fn(db)
    except RuntimeError as e:
        return f"raised: {e}"


def unguarded(source: str) -> list[int]:
    """The lines where a handler of every error says "first run" and doesn't ask whether the table is missing."""
    lines = source.split("\n")
    out = []
    for n in ast.walk(ast.parse(source)):
        if isinstance(n, ast.ExceptHandler) and (n.type is None or ast.unparse(n.type) in ("Exception", "BaseException")):
            own = "\n".join(lines[n.lineno - 1:n.body[0].lineno])
            body = ast.unparse(ast.Module(n.body, []))
            if FIRST_RUN.search(own) and "missing_table" not in body and "no such table" not in body:
                out.append(n.lineno)
    return out


def main() -> int:
    new, busy = Failing("SQLite error: no such table: policy_notices"), Failing("database is locked")
    for fn, empty in ((ingest_court_dockets.stored_dockets, set()), (ingest_court_dockets.ran_recently, False),
                      (ingest_oig_news.held_ids, set()), (ingest_pwd_status_direct.last_backfill_run_ms, None)):
        name = f"{fn.__module__}.{fn.__name__}"
        check(f"{name}: a database without the table holds nothing", outcome(fn, new) == empty)
        check(f"{name}: a busy database stops the run", str(outcome(fn, busy)).startswith("raised: "))
    check("a missing column isn't a missing table", not missing_table(RuntimeError("no such column: code")))
    check("the scan finds an unguarded one", unguarded("try:\n  f()\nexcept Exception:  # first run: no table yet\n  pass\n") == [3])
    # The morning report leaves a line out when its table isn't there, and never stops for one unread line.
    exempt = {"daily_monitor.py"}
    found = [f"{p.name}:{line}" for p in sorted(HERE.glob("*.py")) if p.name not in exempt and not p.name.startswith("test_")
             for line in unguarded(p.read_text())]
    check(f"no script reads any failure as a first run {found or ''}", not found)
    print("FAILED" if bad else "all checks passed")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
