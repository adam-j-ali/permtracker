#!/usr/bin/env python3
"""The master search's table of listed timelines (lib_listed_timelines): each build's rows replace the table whole, so
a timeline taken off the public list is gone from the search, and a column name it doesn't take is refused."""
from __future__ import annotations

import pathlib
import sys
import tempfile

import lib_listed_timelines as listed
from lib_local_db import LocalDatabase

FAILED: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILED.append(what)


here = pathlib.Path(tempfile.mkdtemp())
db = LocalDatabase(here / "main.db", here / "lca.db", here / "search.db")
columns = [["row_no", "INTEGER"], ["category", "TEXT"]]


def held() -> list:
    return db._conns["main"].execute(f"SELECT row_no, category FROM {listed.TABLE} ORDER BY row_no").fetchall()


listed.write(db, columns, [{"row_no": 1, "category": "eb2"}, {"row_no": 2, "category": "eb3"}])
check(held() == [(1, "eb2"), (2, "eb3")], "the rows are stored")
listed.write(db, columns, [{"row_no": 1, "category": "eb3"}])
check(held() == [(1, "eb3")], "a row taken off the list is gone at the next build")
listed.write(db, columns, [])
check(held() == [], "no rows sent empties the table")

listed.drop(db)
listed.drop(db)
check(not db._conns["main"].execute("SELECT 1 FROM sqlite_master WHERE name = ?", (listed.TABLE,)).fetchall(),
      "dropped when the site sends none, and dropping twice is fine")

try:
    listed.write(db, [["row_no", "INTEGER"], ["a; DROP TABLE x", "TEXT"]], [])
    check(False, "a column name it doesn't take is refused")
except RuntimeError:
    check(True, "a column name it doesn't take is refused")

print(f"{len(FAILED)} failed")
sys.exit(1 if FAILED else 0)
