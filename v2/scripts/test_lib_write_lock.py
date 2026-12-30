#!/usr/bin/env python3
"""One writer at a time: a second waits for the first, never past its limit, reads take no lock, and a slow write names itself.

Run: python3 scripts/test_lib_write_lock.py
"""

from __future__ import annotations

import contextlib
import io
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lib_db import Database, all_or_nothing, note_slow_write, stmt  # noqa: E402
from lib_write_lock import write_turn  # noqa: E402

FAILED: list[str] = []


def check(name: str, ok: bool) -> None:
    print(f"  {'ok' if ok else 'FAIL'}  {name}")
    if not ok:
        FAILED.append(name)


def held_for(path: str, seconds: float, started: threading.Event) -> None:
    with write_turn(path):
        started.set()
        time.sleep(seconds)


def turns() -> None:
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "write.lock")
        for wait_s, held, name, want in ((10, 0.4, "a second writer waits for the first", lambda s: s >= 0.3),
                                         (0.2, 2.0, "and goes ahead past its limit", lambda s: s < 1.5)):
            started = threading.Event()
            first = threading.Thread(target=held_for, args=(path, held, started))
            first.start()
            started.wait()
            t0 = time.monotonic()
            with write_turn(path, wait_s):
                check(name, want(time.monotonic() - t0))
            first.join()
        time.sleep(0.2)  # the abandoned waiter takes the lock once it's free, and lets it go
        t0 = time.monotonic()
        with write_turn(path, 5):
            check("a waiter that gave up leaves no lock behind", time.monotonic() - t0 < 1)
        with write_turn(os.path.join(d, "no", "such", "write.lock")):
            check("a lock that can't be opened doesn't stop the write", True)


def which_requests() -> None:
    db = Database.__new__(Database)
    db.url, db.lca_url = "https://main", "https://lca"
    db.write_locks = {"main": "/m", "lca": "/l"}
    read = [stmt("SELECT 1 FROM perm_cases"), {"type": "close"}]
    write = [stmt("UPDATE perm_cases SET status = ?", ["x"]), {"type": "close"}]
    check("a read takes no lock", db._write_lock(read, db.url) is None)
    check("a bare close takes no lock", db._write_lock([{"type": "close"}], db.url) is None)
    check("a write takes its database's", db._write_lock(write, db.url) == "/m")
    check("an LCA write takes the LCA database's", db._write_lock(write, db.lca_url) == "/l")
    db.write_locks = {}
    check("unset means no lock", db._write_lock(write, db.url) is None)


def said(requests: list[dict], out: dict | None, seconds: float) -> str:
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        note_slow_write(requests, out, seconds)
    return buf.getvalue()


def slow_writes() -> None:
    write = [all_or_nothing([stmt("INSERT OR REPLACE INTO perm_cases (a) VALUES (?)", [1])]), {"type": "close"}]
    out = {"results": [{"response": {"result": {"step_results": [None, {"affected_row_count": 200}, None]}}}]}
    line = said(write, out, 4.2)
    check("a slow write names its table, rows and seconds", all(w in line for w in ("perm_cases", "200 rows", "4.2 s")))
    check("and says so when no answer came", "no answer" in said(write, None, 181))
    check("a quick write says nothing", said(write, out, 1.0) == "")
    check("a slow read says nothing", said([stmt("SELECT 1 FROM perm_cases")], None, 30) == "")
    upsert = [stmt("INSERT INTO pwd_cases (a) VALUES (1) ON CONFLICT(a) DO UPDATE SET a = 2")]
    check("an upsert's SET isn't a table", "wrote pwd_cases," in said(upsert, None, 9))


if __name__ == "__main__":
    turns()
    which_requests()
    slow_writes()
    print(f"{len(FAILED)} failed" if FAILED else "all passed")
    sys.exit(1 if FAILED else 0)
