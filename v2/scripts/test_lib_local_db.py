#!/usr/bin/env python3
"""The local client: the scripts' database client over SQLite files, for building the case index away from the server.

Run: python3 scripts/test_lib_local_db.py
"""
from __future__ import annotations

import os
import pathlib
import sqlite3
import sys
import tempfile
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_db import Database, query_dicts, query_rows, run_stmts, stmt  # noqa: E402
from lib_local_db import LocalDatabase  # noqa: E402

FAILS: list[str] = []


def check(name: str, got, want) -> None:
    ok = got == want
    print(f"{'PASS' if ok else 'FAIL'} {name}" + ("" if ok else f": got {got!r}, want {want!r}"))
    if not ok:
        FAILS.append(name)


def raises(name: str, fn, needle: str) -> None:
    try:
        fn()
    except RuntimeError as e:
        check(name, needle in str(e), True)
        return
    check(name, "no error", f"an error naming {needle!r}")


def file_reads() -> None:
    """On the server a read is answered from the database's file and a write still goes to sqld."""
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "data"
        con = sqlite3.connect(path)
        con.executescript("CREATE TABLE perm_cases (case_number TEXT, n INTEGER); INSERT INTO perm_cases VALUES ('a', 7)")
        con.close()
        env = {"DATABASE_URL": "http://sqld.invalid", "DATABASE_AUTH_TOKEN": "t", "DATABASE_LOCAL_PATH": str(path)}
        sent: list[bytes] = []

        def server(req, timeout):
            sent.append(req.data)
            raise AssertionError("asked sqld")

        with mock.patch.dict(os.environ, env), mock.patch("urllib.request.urlopen", server):
            db = Database()
            check("a read comes from the file, in sqld's shape", query_dicts(db, "SELECT * FROM perm_cases"),
                  [{"case_number": "a", "n": "7"}])
            for name, sql in (("a write goes to sqld", "DELETE FROM perm_cases"),
                              ("a read the file can't answer goes to sqld", "SELECT * FROM no_such_table")):
                before = len(sent)
                try:
                    db.execute(sql)
                except AssertionError:
                    pass
                check(name, len(sent), before + 1)
            check("an explicit server reads no file", Database("http://other.invalid", "t").read_files, {})


def main() -> int:
    file_reads()
    with tempfile.TemporaryDirectory() as tmp:
        d = pathlib.Path(tmp)
        db = LocalDatabase(d / "main.db", d / "lca.db", d / "search.db")
        db.execute("CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY, wage REAL, n INTEGER)")
        db.execute("CREATE TABLE lca_cases (case_number TEXT PRIMARY KEY)")
        db.execute("CREATE TABLE case_search (program TEXT, case_number TEXT, PRIMARY KEY (program, case_number))")
        db.execute("CREATE TABLE lca_search (program TEXT, case_number TEXT, PRIMARY KEY (program, case_number))")
        db.execute("INSERT INTO perm_cases VALUES (?, ?, ?)", ["G-100-1", 101500.5, 7])
        db.execute("INSERT INTO lca_cases VALUES (?)", ["I-200-1"])

        # Each statement lands in its own file, the way the server's three databases hold them.
        def tables(name: str) -> set[str]:
            con = sqlite3.connect(d / name)
            try:
                return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            finally:
                con.close()
        check("the main file holds the main tables", tables("main.db"), {"perm_cases"})
        check("the LCA file holds the LCA tables", tables("lca.db"), {"lca_cases"})
        check("the search file holds both halves of the case index", tables("search.db"), {"case_search", "lca_search"})

        # Results come back as the server sends them: integers as strings, so every decoder reads them the same.
        rows = query_rows(db, "SELECT case_number, wage, n FROM perm_cases")
        check("rows read as the server sends them (integers as strings)", rows, [["G-100-1", 101500.5, "7"]])
        check("typed reads convert", query_dicts(db, "SELECT n FROM perm_cases", typed=True), [{"n": 7}])
        check("a scalar reads", db.scalar("SELECT COUNT(*) FROM lca_cases"), "1")
        check("an empty read is empty", query_rows(db, "SELECT * FROM case_search"), [])

        # One-transaction writes, as the builder sends them, with their counts.
        counts = run_stmts(db, (stmt("INSERT INTO case_search VALUES (?, ?)", ["perm", f"G-{i}"]) for i in range(5)),
                           per_request=2, one_commit=True)
        check("one-commit writes count each row", counts, [1, 1, 1, 1, 1])
        check("and every row is stored", db.scalar("SELECT COUNT(*) FROM case_search"), "5")
        upsert = run_stmts(db, [stmt("INSERT INTO case_search VALUES (?, ?) ON CONFLICT(program, case_number) "
                                     "DO UPDATE SET case_number = excluded.case_number", ["perm", "G-1"])])
        check("an upsert of a stored row counts one", upsert, [1])

        # An integer argument binds as a number, so a comparison with an INTEGER column holds.
        check("integer arguments bind as numbers", db.scalar("SELECT COUNT(*) FROM perm_cases WHERE n = ?", [7]), "1")

        # Failures are loud, as on the server: a statement error raises with the database's own words.
        raises("a statement error raises", lambda: db.execute("SELECT * FROM no_such_table"), "no such table")
        raises("a request naming two databases is refused",
               lambda: db.pipeline([stmt("SELECT 1 FROM case_search"), stmt("SELECT 1 FROM perm_cases"),
                                    {"type": "close"}]), "send them separately")
        raises("a statement joining the index to a main table is refused",
               lambda: db.execute("SELECT * FROM case_search s JOIN perm_cases p ON p.case_number = s.case_number"),
               "read them separately")
        raises("a request kind it can't run says so", lambda: db.pipeline([{"type": "sequence", "sql": "SELECT 1"}]),
               "sequence")

        # A failed one-commit request leaves nothing half-written behind it in an open transaction.
        before = db.scalar("SELECT COUNT(*) FROM case_search")
        raises("a failing write in a transaction raises",
               lambda: run_stmts(db, [stmt("INSERT INTO case_search VALUES (?, ?)", ["perm", "G-9"]),
                                      stmt("INSERT INTO case_search (program, case_number, nope) VALUES (1, 2, 3)")],
                                     one_commit=True), "nope")
        check("and the next request isn't stuck inside it", db.scalar("SELECT COUNT(*) FROM case_search"),
              str(int(before)))
        db.close()

    # Another writer holding the index's file: asked again on the server's schedule, and only that failure is.
    import lib_db  # noqa: PLC0415
    from lib_local_db import SearchFileLocked, open_search_file  # noqa: PLC0415
    with tempfile.TemporaryDirectory() as d:
        path = pathlib.Path(d) / "search.db"
        mine = lib_db.Database("https://main.example", "t", search_path=str(path))
        mine.execute("CREATE TABLE case_search (program TEXT, case_number TEXT)")
        mine._search_conn.execute("PRAGMA busy_timeout=1")  # a real one waits 30 seconds first
        other = open_search_file(path)
        other.execute("BEGIN IMMEDIATE")
        waits: list[float] = []

        def let_go(seconds: float) -> None:
            waits.append(seconds)
            if len(waits) == 2:
                other.execute("ROLLBACK")

        real, lib_db.time.sleep = lib_db.time.sleep, let_go
        try:
            put = "INSERT INTO case_search VALUES ('perm', 'G-1')"
            mine.execute(put)
            check("a write waits out another writer", waits, [3, 10])
            check("and lands once", mine.scalar("SELECT COUNT(*) FROM case_search"), "1")
            other.execute("BEGIN IMMEDIATE")
            lib_db.time.sleep = waits.append
            raises("a file that never frees says what was refused", lambda: mine.execute(put), "SQLITE_BUSY, at: INSERT INTO")
            waits.clear()
            try:
                mine.execute(put, retry_transient=False)
            except SearchFileLocked:
                pass
            check("a caller that asked for no retry gets none", waits, [])
            other.execute("ROLLBACK")
            raises("any other error is raised at once", lambda: mine.execute("INSERT INTO case_search (nope) VALUES (1)"), "nope")
            check("without a wait", waits, [])
        finally:
            lib_db.time.sleep = real

    print(f"\n{len(FAILS)} failure(s)")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
