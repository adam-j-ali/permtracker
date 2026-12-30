#!/usr/bin/env python3
"""The shared readers, writers and date helper in lib_db.

    python3 scripts/test_lib_db.py

Every ingest reads and writes through these, so they run here against real
SQLite (through the shim), never against hand-built result shapes. Integers
must stay strings unless a caller asks for numbers: a diff that compares a
stored '0' with a built 0 rewrites every row.
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_sqlite_shim import SqliteTurso  # noqa: E402
from lib_db import (  # noqa: E402
    canon, canon_hash, case_update, cell, counted_slices, day_slices, dicts_of, et_date, insert_rows, insert_stmts,
    lit, month_thirds, months_between, next_month, nothing_read, query_dicts, query_rows, record_run, restamp_note,
    rows_of, run_stmts, stamp_freshness, stmt, table_dicts, table_pages, typed_cell,
)

FAILURES: list[str] = []


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def seeded() -> SqliteTurso:
    db = SqliteTurso()
    db.conn.execute("CREATE TABLE t (name TEXT, n INTEGER, wage REAL, note TEXT)")
    db.conn.executemany("INSERT INTO t VALUES (?,?,?,?)",
                        [("acme", 3, 104000.5, None), ("zeta", 0, 50000.0, "x")])
    db.conn.commit()
    return db


def main() -> int:
    check("a NULL cell is None", cell({"type": "null"}), None)
    check("an integer cell stays a string", cell(lit(42)), "42")
    check("typed_cell converts integers", typed_cell(lit(42)), 42)
    check("typed_cell converts floats", typed_cell(lit(1.5)), 1.5)
    check("typed_cell leaves text alone", typed_cell(lit("7")), "7")
    check("typed_cell keeps NULL as None", typed_cell({"type": "null"}), None)

    db = seeded()
    sql = "SELECT name, n, wage, note FROM t ORDER BY name"
    check("query_rows decodes every cell, integers as strings",
          query_rows(db, sql), [["acme", "3", 104000.5, None], ["zeta", "0", 50000.0, "x"]])
    check("rows_of reads the same rows from a response", rows_of(db.execute(sql)), query_rows(db, sql))
    check("query_dicts keys each row by column",
          query_dicts(db, sql)[0], {"name": "acme", "n": "3", "wage": 104000.5, "note": None})
    check("query_dicts(typed=True) converts numbers",
          query_dicts(db, sql, typed=True)[1], {"name": "zeta", "n": 0, "wage": 50000.0, "note": "x"})
    check("dicts_of matches query_dicts", dicts_of(db.execute(sql)), query_dicts(db, sql))
    check("query_rows binds arguments",
          query_rows(db, "SELECT name FROM t WHERE n > ?", [1]), [["acme"]])
    check("no rows is an empty list", query_rows(db, "SELECT name FROM t WHERE n > 99"), [])

    # A whole table a page at a time: every row once, in key order, whatever the page's size divides into.
    db.conn.execute("CREATE TABLE r (source TEXT NOT NULL, row_no INTEGER NOT NULL, note TEXT, PRIMARY KEY (source, row_no))")
    db.conn.executemany("INSERT INTO r VALUES (?,?,?)", [(s, n, f"{s}{n}") for s in ("b", "a") for n in (10, 9, 2)])
    db.conn.commit()
    whole = query_dicts(db, "SELECT * FROM r ORDER BY source, row_no", typed=True)
    check("the table's own order", [r["note"] for r in whole], ["a2", "a9", "a10", "b2", "b9", "b10"])
    for page in (1, 2, 4, 6, 7):
        got = [r for res in table_pages(db, "r", ("source", "row_no"), page=page) for r in dicts_of(res, typed=True)]
        check(f"read {page} at a time, the same rows", got, whole)
    check("part of a table", [r[0] for res in table_pages(db, "r", ("source", "row_no"), cols=("note", "source", "row_no"),
                                                          where="row_no > ? OR note = ?", args=[9, "b2"], page=2)
                              for r in rows_of(res)], ["a10", "b2", "b10"])
    check("table_dicts reads it whole", table_dicts(db, "r", ("source", "row_no"), typed=True), whole)

    # 1790307000000 is 11:30 PM EDT on 2026-09-24, already 2026-09-25 in UTC.
    check("et_date keeps a late-evening EDT event on its Eastern day", et_date(1790307000000), "2026-09-24")
    check("et_date reads a string stamp", et_date("1790307000000"), "2026-09-24")
    check("et_date tolerates seconds", et_date(1790307000), "2026-09-24")
    check("et_date of an absent stamp is None", (et_date(None), et_date("")), (None, None))

    check("canon reads a REAL's whole number as the integer", (canon(93205.0), canon(93205), canon("93205")),
          ("93205", "93205", "93205"))
    check("canon keeps a name that reads as an infinite number", (canon("INFINITY"), canon("NaN")), ("INFINITY", "NaN"))
    check("canon keeps a fraction and text", (canon(1.5), canon("abc"), canon(None), canon("")),
          ("1.5", "abc", "", ""))
    check("canon_hash ignores storage type", canon_hash(["a", 93205.0]), canon_hash(["a", "93205"]))
    check("canon_hash sees a real change", canon_hash(["a", 1]) != canon_hash(["a", 2]), True)

    # Writers. Five rows at two to a statement and two statements to a request
    # cross both boundaries, so a builder that drops its last chunk shows.
    w = SqliteTurso()
    w.conn.execute("CREATE TABLE c (case_number TEXT PRIMARY KEY, a TEXT, b INTEGER)")
    rows = [(f"C{i}", f"a{i}", i) for i in range(5)]
    check("insert_stmts makes one statement per chunk",
          len(list(insert_stmts("c", ["case_number", "a", "b"], rows, per_stmt=2))), 3)
    check("insert_rows returns the rows sent",
          insert_rows(w, "c", ["case_number", "a", "b"], rows, per_stmt=2, per_request=2), 5)
    check("insert_rows wrote every row, integers intact",
          query_rows(w, "SELECT case_number, a, b FROM c ORDER BY case_number"),
          [[f"C{i}", f"a{i}", str(i)] for i in range(5)])
    run_stmts(w, [case_update("c", "case_number", ["a", "b"], [("C1", "x", 10), ("C3", None, 30)])])
    check("case_update gives each named row its own values and leaves the rest",
          query_rows(w, "SELECT case_number, a, b FROM c ORDER BY case_number"),
          [["C0", "a0", "0"], ["C1", "x", "10"], ["C2", "a2", "2"], ["C3", None, "30"], ["C4", "a4", "4"]])
    counts = run_stmts(w, [stmt("UPDATE c SET a = 'y' WHERE b > ?", [5]),
                           stmt("UPDATE c SET a = 'z' WHERE b > ?", [99])], per_request=1)
    check("run_stmts returns each statement's affected rows, in order", counts, [2, 0])
    check("run_stmts draws from a generator",
          run_stmts(w, (stmt("SELECT 1") for _ in range(3)), per_request=2), [0, 0, 0])

    # one_commit: each request is one transaction, applied whole or not at all.
    sent: list[int] = []
    real_pipeline = w.pipeline

    def spy(reqs, **kw):
        sent.append(len(reqs[0]["batch"]["steps"]) - 3)
        return real_pipeline(reqs, **kw)

    w.pipeline = spy
    w.execute("CREATE TABLE t1 (k TEXT PRIMARY KEY, v INTEGER)")
    put = "INSERT INTO t1 (k, v) VALUES (?, ?)"
    counts = run_stmts(w, (stmt(put, [f"k{i}", i]) for i in range(7)), per_request=3, one_commit=True)
    check("one_commit: each request holds its share of the statements", sent, [3, 3, 1])
    check("and each statement's count still lines up with it", counts, [1] * 7)
    check("every row is written", query_rows(w, "SELECT count(*) FROM t1"), [["7"]])
    try:
        run_stmts(w, [stmt(put, ["new", 1]), stmt(put, ["k0", 1])], one_commit=True)
        check("a statement that fails in a one-commit request raises", False, True)
    except RuntimeError as e:
        check("a statement that fails in a one-commit request raises", "UNIQUE" in str(e), True)
    check("and nothing of that request stays", query_rows(w, "SELECT count(*) FROM t1"), [["7"]])
    w.pipeline = real_pipeline

    # run_groups through the real client: a batch with a failed step still answers "ok", so the failure is read from its
    # steps. A locked database is asked again, whole; anything else raises at once.
    import io
    import json
    import lib_db as L
    answers: list[dict] = []
    asked: list[dict] = []

    def batch(errors: dict[int, dict], n: int = 5) -> dict:
        first = min(errors, default=n)
        return {"results": [{"type": "ok", "response": {"type": "batch", "result": {
            "step_results": [{"affected_row_count": 1} if i < first and (errors or i < n - 1) else None for i in range(n)],
            "step_errors": [errors.get(i) for i in range(n)]}}}, {"type": "ok", "response": {"type": "close"}}]}

    def answer(req, timeout=0):
        asked.append(json.loads(req.data))
        return io.BytesIO(json.dumps(answers.pop(0)).encode())

    real_open, real_sleep = L.urllib.request.urlopen, L.time.sleep
    L.urllib.request.urlopen, L.time.sleep = answer, lambda s: None
    try:
        client = L.Database(url="https://db.invalid", token="t")
        pair = [[stmt("UPDATE t1 SET v = 1"), stmt("INSERT INTO t1 SELECT 'e', 1 WHERE changes() > 0")]]
        answers[:] = [batch({2: {"message": "database is locked", "code": "SQLITE_BUSY"}}), batch({})]
        check("a lock on the second write sends the whole group again", (L.run_groups(client, pair), len(asked)), ([[1, 1]], 2))
        check("both times as one batch that begins, and commits only after the last write",
              [[(s["stmt"]["sql"].split()[0], (s.get("condition") or {}).get("step")) for s in a["requests"][0]["batch"]["steps"]]
               for a in asked], [[("BEGIN", None), ("UPDATE", 0), ("INSERT", 1), ("COMMIT", 2), ("ROLLBACK", None)]] * 2)
        # Dec 27 2026: the first insert met a lock, the rest of the request committed, and the retry wrote it all again.
        asked.clear()
        answers[:] = [batch({0: {"message": "database is locked", "code": "SQLITE_BUSY"}}), batch({})]
        counts = L.run_stmts(client, pair[0], one_commit=True)
        check("a one-commit request met by a lock goes again whole, as one batch",
              (counts, [a["requests"][0]["type"] for a in asked]), ([1, 1], ["batch"] * 2))
        answers[:] = [batch({2: {"message": "no such column: x", "code": "SQLITE_ERROR"}})]
        try:
            L.run_groups(client, pair)
            check("a write that can never work raises at once", False, True)
        except RuntimeError as e:
            check("a write that can never work raises at once", "no such column" in str(e), True)
    finally:
        L.urllib.request.urlopen, L.time.sleep = real_open, real_sleep

    # A source loaded by hand, only when there's something to load, has no maximum age: NULL, which no reader calls
    # stale (check_ingest_health.py, src/lib/freshnessBudget.ts), and a later note keeps it NULL.
    # Names through variables: src/lib/__tests__/dataset-coverage.test.ts reads a literal name here as a real dataset.
    f = SqliteTurso()
    by_hand, daily = "by-hand", "daily"
    stamp_freshness(f, by_hand, as_of="2026-11-20", source="https://example.org", cadence="by hand", note="3 reports",
                    max_age_days=None)
    stamp_freshness(f, daily, as_of="2026-11-20", source="https://example.org", cadence="daily", note="x", max_age_days=2)
    check("no maximum age is stored as NULL",
          query_rows(f, "SELECT dataset, max_age_days FROM data_freshness ORDER BY dataset"), [[by_hand, None], [daily, "2"]])
    check("a note on a row with no maximum age is written", restamp_note(f, by_hand, "why"), True)
    check("and keeps no maximum age",
          query_rows(f, "SELECT max_age_days, note FROM data_freshness WHERE dataset = ?", [by_hand]), [[None, "why"]])

    # A big table's days, a slice at a time: each month in three [start, end) ranges, end to end.
    check("December runs into January", next_month("2018-12"), "2019-01")
    check("a month is three slices of about ten days", month_thirds("2019-02"),
          [("2019-02-01", "2019-02-11"), ("2019-02-11", "2019-02-21"), ("2019-02-21", "2019-03-01")])
    check("the months from one day's to another's", months_between("2018-11-30", "2019-02-01"),
          ["2018-11", "2018-12", "2019-01", "2019-02"])
    fy = day_slices("2018-10-01", "2019-09-30")
    check("a fiscal year is 36 slices, October 1 to the next October 1, with no gap or overlap",
          (len(fy), fy[0][0], fy[-1][1], all(a[1] == b[0] for a, b in zip(fy, fy[1:]))),
          (36, "2018-10-01", "2019-10-01", True))

    # A slice held to a number of rows, not of days: ten days of the older H-1B table grouped took 2.97 s on the live
    # database (Nov 21 2026), and a cap-season day alone holds thousands of LCAs.
    big = SqliteTurso()
    big.conn.execute("CREATE TABLE h (case_number TEXT PRIMARY KEY, decision_date TEXT, v INTEGER)")
    big.conn.execute("CREATE INDEX h_decided ON h (decision_date)")
    days = {"2019-03-01": 7, "2019-03-02": 2, "2019-03-05": 26, "2019-03-06": 1, "2019-03-31": 3, "2019-04-02": 4}
    n = 0
    for day, count in days.items():
        for _ in range(count):
            n += 1
            big.conn.execute("INSERT INTO h VALUES (?,?,?)", [f"c{n:05d}", day, n])
    big.conn.execute("INSERT INTO h VALUES ('none', NULL, 0)")
    big.conn.commit()
    seen = []
    slices = list(counted_slices(big, "h", "decision_date", "2019-03-01", "2019-04-30", budget=10))
    for cond, args in slices:
        seen.append([int(r[0]) for r in rows_of(big.execute(f"SELECT v FROM h WHERE {cond}", args))])
    every = sorted(v for got in seen for v in got)
    check("every dated row in the months is read once, none twice", every, list(range(1, n + 1)))
    check("no slice holds more rows than the budget", max(len(got) for got in seen) <= 10, True)
    check("quiet days share a slice", any(len(got) == 9 for got in seen), True)
    check("a day over the budget is cut by row id, in budget-sized pieces",
          sorted(len(got) for cond, got in zip((c for c, _ in slices), seen) if "rowid" in cond), [6, 10, 10])
    plans = {cond: " ".join(str(x) for x in big.conn.execute(
        f"EXPLAIN QUERY PLAN SELECT v, COUNT(*) FROM h WHERE {cond} GROUP BY v", args).fetchall())
        for cond, args in slices}
    check("each slice is a search of the date index, never a scan",
          all("SEARCH" in p and "h_decided" in p and "SCAN h" not in p for p in plans.values()), True)
    check("a cut day seeks its row ids on the index too",
          all("rowid>" in p for c, p in plans.items() if "rowid" in c), True)
    helpers = [("SELECT decision_date, COUNT(*) FROM h WHERE decision_date >= ? AND decision_date < ? "
                "GROUP BY decision_date", ["2019-03-01", "2019-04-01"]),
               ("SELECT rowid FROM h WHERE decision_date = ? ORDER BY rowid LIMIT 1 OFFSET ?", ["2019-03-05", 10])]
    check("the day counts and the row-id bounds open no row: the index alone answers them",
          [" ".join(str(x[3]) for x in big.conn.execute("EXPLAIN QUERY PLAN " + q, a).fetchall()) for q, a in helpers],
          ["SEARCH h USING COVERING INDEX h_decided (decision_date>? AND decision_date<?)",
           "SEARCH h USING COVERING INDEX h_decided (decision_date=?)"])
    check("an empty range has no slices", list(counted_slices(big, "h", "decision_date", "2018-01-01", "2018-02-01",
                                                               budget=10)), [])

    # The run record says when a clean run wrote nothing where its recent clean runs all wrote.
    runs = SqliteTurso()
    last = lambda script: query_rows(  # noqa: E731
        runs, "SELECT status, rows_written, note FROM ingest_runs WHERE script = ? ORDER BY id DESC LIMIT 1", [script])[0]
    said = "wrote nothing, where each of its last 10 clean runs wrote rows"
    for _ in range(9):
        record_run(runs, "steady.py", status="ok", rows_written=5, note="read 5")
    record_run(runs, "steady.py", status="ok", rows_written=0, note="read 5")
    check("nine clean runs are too few to say it", last("steady.py"), ["ok", "0", "read 5"])
    for _ in range(10):
        record_run(runs, "steady.py", status="ok", rows_written=5)
    record_run(runs, "steady.py", status="failed", rows_written=0, note="refused")
    check("a failed run's note is its own", last("steady.py"), ["failed", "0", "refused"])
    record_run(runs, "steady.py", status="ok", rows_written=0, note="read 5")
    check("a clean run that wrote nothing after ten that wrote says so", last("steady.py"), ["ok", "0", f"read 5; {said}"])
    record_run(runs, "steady.py", status="ok", rows_written=0)
    check("the next one doesn't: writing nothing is no longer unusual", last("steady.py"), ["ok", "0", ""])
    for _ in range(10):
        record_run(runs, "loud.py", status="ok", rows_written=3)
    record_run(runs, "quiet.py", status="ok", rows_written=0, note="nothing new")
    check("another script's runs don't count", last("quiet.py"), ["ok", "0", "nothing new"])
    record_run(runs, "loud.py", status="ok", rows_written=None, note="no count")
    check("a run that gave no count is left alone", last("loud.py"), ["ok", None, "no count"])

    check("a rebuild with rows to write from carries on", nothing_read(runs, "rebuild.py", 3, "no rows"), False)
    check("and records nothing", query_rows(runs, "SELECT 1 FROM ingest_runs WHERE script = 'rebuild.py'"), [])
    check("a rebuild with none is told to stop", nothing_read(runs, "rebuild.py", 0, "no rows"), True)
    check("and its run is recorded failed, with why", last("rebuild.py"),
          ["failed", "0", "read nothing: no rows; what was stored stays"])

    print(f"\n{len(FAILURES)} failure(s)")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
