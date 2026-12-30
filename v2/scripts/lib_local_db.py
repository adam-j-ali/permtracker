"""The scripts' database client over SQLite files: for building the case index away from the server, and for the case
index's own file on the server, which no database server holds (Dec 2 2026: sqld's replication log and snapshots
would have doubled its 8.5 GB on a disk the page caches share).

WHY. The case index is several million rows. Written into the server's databases it holds the lock the site's pages
read behind (Nov 12 and Nov 29 2026, the site answered errors for minutes), so it's built from the night's dumps on
another machine and put in place whole (Dec 2 2026). Every script reads and writes through `Database.pipeline`, so
this class is that one method over three files, routed the way the server routes them (lib_db.pipeline_home): the
main file, the LCA file and the search file. The builder runs unchanged on it: `build_case_index.py --local DIR`.

It answers the way sqld does: integers as strings (lib_db.lit), one result per request, and a statement error raised
with the database's own words, as `Database.pipeline` raises it. A request kind sqld has and the scripts don't send
(sequence) is refused by name rather than half-run.
"""
from __future__ import annotations

import os
import pathlib
import shutil
import sqlite3
from typing import Callable

from lib_db import Database, lit, pipeline_home, typed_cell

# Bounded so a build doesn't take the memory the machine's other work needs: 128 MB of page cache per file.
CACHE_KIB = 131072
# How long a read of a database file waits out a writer before sqld is asked instead.
READ_BUSY_S = 5
# Rows ANALYZE samples per index on the case index's file.
ANALYSIS_LIMIT = 2000
GIB = 1 << 30
# The server's own floor is 25 GB free (permtracker-prune); a job that adds a few to a file starts, and goes on, only
# with room for them and some to spare.
MIN_FREE_BYTES = 28 * GIB


def room(path: pathlib.Path | str) -> str | None:
    """Why there isn't room to add to the file at `path`, or None."""
    free = shutil.disk_usage(pathlib.Path(path).parent).free
    if free >= MIN_FREE_BYTES:
        return None
    return f"{free / GIB:.1f} GB free beside {path}, under the {MIN_FREE_BYTES / GIB:.0f} GB always left"


class LocalDatabase(Database):
    """`Database` over three SQLite files: the main one, the LCA one and the search one."""

    def __init__(self, main: pathlib.Path | str, lca: pathlib.Path | str, search: pathlib.Path | str,
                 *, fast_search_writes: bool = False) -> None:
        # No URLs: nothing here goes over the network. The parent's attributes exist so code that reads them works.
        self.url = f"file:{main}"
        self.token = ""
        self.lca_url = f"file:{lca}"
        self.search_url = f"file:{search}"
        self.search_path = None
        self._search_conn = None
        fresh = not pathlib.Path(search).exists() or pathlib.Path(search).stat().st_size == 0
        self._conns = {home: self._open(path) for home, path in (("main", main), ("lca", lca))}
        if fast_search_writes and fresh:
            # A search file built from nothing is thrown away on any failure, so it skips the journal.
            self._conns["search"] = self._open(search)
            self._conns["search"].execute("PRAGMA journal_mode=OFF")
            self._conns["search"].execute("PRAGMA synchronous=OFF")
            self._conns["search"].execute(f"PRAGMA analysis_limit={ANALYSIS_LIMIT}")
        else:
            # One that exists may be open for reading elsewhere (a dev server, the site's copies): it stays in WAL,
            # and a write waits its turn (Dec 2 2026: switching a file in use out of WAL failed as locked).
            self._conns["search"] = open_search_file(search)

    @staticmethod
    def _open(path: pathlib.Path | str) -> sqlite3.Connection:
        conn = sqlite3.connect(str(path), isolation_level=None, check_same_thread=False)
        conn.execute(f"PRAGMA cache_size=-{CACHE_KIB}")
        conn.execute("PRAGMA temp_store=FILE")
        return conn

    def close(self) -> None:
        for conn in self._conns.values():
            conn.close()

    def pipeline(self, requests: list[dict], *, timeout: int = 180, retries: int = 4,
                 retry_transient: bool = True, wait_when_locked: bool = False) -> dict:
        return run_pipeline(self._conns[pipeline_home(requests, strict=True)], requests)


#: The write-ahead log kept after a reset: 64 MB.
WAL_KEEP_BYTES = 64 * 1024 * 1024


def open_search_file(path: pathlib.Path | str) -> sqlite3.Connection:
    """The case index's file for reading and writing beside the site's own direct reads: WAL, so the pages read while
    a catch-up writes, and a writer that waits for another up to 30 seconds instead of failing."""
    conn = sqlite3.connect(str(path), isolation_level=None, timeout=30, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=30000")
    # A reset write-ahead log is cut back to this size instead of keeping its largest (1.9 GB, Dec 20 2026).
    conn.execute(f"PRAGMA journal_size_limit={WAL_KEEP_BYTES}")
    conn.execute(f"PRAGMA cache_size=-{CACHE_KIB}")
    conn.execute("PRAGMA temp_store=FILE")
    # ANALYZE reads a sample of each index (13 s for the whole index on the Mac), not all of it.
    conn.execute(f"PRAGMA analysis_limit={ANALYSIS_LIMIT}")
    return conn


#: The databases' files open for reading, by path, each with the file's inode.
_READERS: dict[str, tuple[int, sqlite3.Connection]] = {}


def read_file(path: str, requests: list[dict]) -> dict:
    """A read-only pipeline answered from a database file the server writes: opened read-only with `query_only`, so
    nothing here can write it, and reopened when another file sits at the path (a restore, a rollback)."""
    inode = os.stat(path).st_ino
    held = _READERS.get(path)
    if held is None or held[0] != inode:
        if held:
            held[1].close()
        conn = sqlite3.connect(f"{pathlib.Path(path).resolve().as_uri()}?mode=ro", uri=True, isolation_level=None,
                               timeout=READ_BUSY_S, check_same_thread=False)
        conn.execute("PRAGMA query_only=1")
        held = _READERS[path] = (inode, conn)
    return run_pipeline(held[1], requests)


class SearchFileLocked(RuntimeError):
    """Another writer held the case index's file. The same request a few seconds later usually goes through."""


def run_batch(steps: list[dict], run: Callable[[dict], dict]) -> tuple[list[dict | None], list[sqlite3.Error | None]]:
    """An Hrana batch as sqld runs it: a step whose condition is false is skipped, and one that fails is recorded while
    the rest go on. `run` answers one statement; each step's answer and its error come back in step order."""
    ran: list[dict | None] = []
    errors: list[sqlite3.Error | None] = []

    def holds(c: dict | None) -> bool:
        if c is None:
            return True
        if c["type"] == "ok":
            return ran[c["step"]] is not None
        if c["type"] == "error":
            return errors[c["step"]] is not None
        if c["type"] == "not":
            return not holds(c["cond"])
        return (all if c["type"] == "and" else any)(holds(x) for x in c["conds"])

    for step in steps:
        done = err = None
        if holds(step.get("condition")):
            try:
                done = run(step["stmt"])
            except sqlite3.Error as e:
                err = e
        ran.append(done)
        errors.append(err)
    return ran, errors


def _run_statement(conn: sqlite3.Connection, st: dict) -> dict:
    """One statement's answer in sqld's shape."""
    cur = conn.execute(st.get("sql") or "", [typed_cell(a) for a in st.get("args") or []])
    rows = cur.fetchall()
    return {
        "cols": [{"name": c[0]} for c in (cur.description or [])],
        "rows": [[lit(v) for v in row] for row in rows],
        "affected_row_count": max(cur.rowcount, 0),
        "last_insert_rowid": str(cur.lastrowid) if cur.lastrowid is not None else None,
    }


def _refusal(e: sqlite3.Error, st: dict) -> RuntimeError:
    """A statement's error in the database's own words, a lock told apart so it can be asked again."""
    if getattr(e, "sqlite_errorcode", 0) & 0xFF in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED):
        words = " ".join((st.get("sql") or "").split())[:80]
        return SearchFileLocked(f"libsql error: {e} ({e.sqlite_errorname}, at: {words})")
    return RuntimeError(f"libsql error: {e}")


def run_pipeline(conn: sqlite3.Connection, requests: list[dict]) -> dict:
    """One Hrana pipeline on one connection, answered as sqld answers it."""
    results: list[dict] = []
    for r in requests:
        kind = r.get("type")
        if kind == "close":
            results.append({"type": "ok", "response": {"type": "close"}})
            continue
        if kind not in ("execute", "batch"):
            raise RuntimeError(f"the local client runs execute, batch and close requests, not {kind!r}")
        if kind == "batch":
            steps = r["batch"]["steps"]
            ran, errors = run_batch(steps, lambda st: _run_statement(conn, st))
            failed = next(((e, step["stmt"]) for e, step in zip(errors, steps) if e is not None), None)
            result = {"step_results": ran, "step_errors": errors}
        else:
            st = r.get("stmt") or {}
            result, failed = {}, None
            try:
                result = _run_statement(conn, st)
            except sqlite3.Error as e:
                failed = (e, st)
        if failed is not None:
            # Leave no transaction open behind a failed request: the server's stream ends with the request.
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise _refusal(*failed) from failed[0]
        results.append({"type": "ok", "response": {"type": kind, "result": result}})
    if conn.in_transaction and not any(_ends_transaction(r) for r in requests):
        # A request that opened a transaction and never closed it would hold it into the next one; sqld's stream
        # rolls it back when the request ends.
        conn.execute("ROLLBACK")
    return {"results": results}


def _ends_transaction(request: dict) -> bool:
    sql = str(((request.get("stmt") or {}).get("sql")) or "").strip().upper()
    return sql.startswith(("COMMIT", "END", "ROLLBACK"))
