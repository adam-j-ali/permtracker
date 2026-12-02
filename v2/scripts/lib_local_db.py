"""The scripts' database client over SQLite files on this machine, for building the case index away from the server.

WHY. The case index is several million rows. Written into the server's databases it holds the lock the site's pages
read behind (Nov 12 and Nov 29 2026, the site answered errors for minutes), so it's built from the night's dumps on
another machine and put in place whole (Dec 2 2026). Every script reads and writes through `Database.pipeline`, so
this class is that one method over three files, routed the way the server routes them (lib_db.pipeline_home): the
main file, the LCA file and the search file. The builder runs unchanged on it: `build_case_index.py --local DIR`.

It answers the way sqld does: integers as strings (lib_db.lit), one result per request, and a statement error raised
with the database's own words, as `Database.pipeline` raises it. A request kind sqld has and the scripts don't send
(batch, sequence) is refused by name rather than half-run.
"""
from __future__ import annotations

import pathlib
import sqlite3

from lib_db import Database, lit, pipeline_home, typed_cell

# Bounded so a build doesn't take the memory the machine's other work needs: 128 MB of page cache per file.
CACHE_KIB = 131072


class LocalDatabase(Database):
    """`Database` over three SQLite files: the main one, the LCA one and the search one."""

    def __init__(self, main: pathlib.Path | str, lca: pathlib.Path | str, search: pathlib.Path | str,
                 *, fast_search_writes: bool = False) -> None:
        # No URLs: nothing here goes over the network. The parent's attributes exist so code that reads them works.
        self.url = f"file:{main}"
        self.token = ""
        self.lca_url = f"file:{lca}"
        self.search_url = f"file:{search}"
        self._conns = {home: self._open(path) for home, path in (("main", main), ("lca", lca), ("search", search))}
        if fast_search_writes:
            # The search file is built from nothing and thrown away on any failure, so it skips the journal.
            self._conns["search"].execute("PRAGMA journal_mode=OFF")
            self._conns["search"].execute("PRAGMA synchronous=OFF")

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
                 retry_transient: bool = True) -> dict:
        conn = self._conns[pipeline_home(requests, strict=True)]
        results: list[dict] = []
        for r in requests:
            kind = r.get("type")
            if kind == "close":
                results.append({"type": "ok", "response": {"type": "close"}})
                continue
            if kind != "execute":
                raise RuntimeError(f"the local client runs execute and close requests, not {kind!r}")
            st = r.get("stmt") or {}
            args = [typed_cell(a) for a in st.get("args") or []]
            try:
                cur = conn.execute(st.get("sql") or "", args)
                rows = cur.fetchall()
            except sqlite3.Error as e:
                # Leave no transaction open behind a failed request: the server's stream ends with the request.
                if conn.in_transaction:
                    conn.execute("ROLLBACK")
                raise RuntimeError(f"libsql error: {e}") from e
            results.append({"type": "ok", "response": {"type": "execute", "result": {
                "cols": [{"name": c[0]} for c in (cur.description or [])],
                "rows": [[lit(v) for v in row] for row in rows],
                "affected_row_count": max(cur.rowcount, 0),
                "last_insert_rowid": str(cur.lastrowid) if cur.lastrowid is not None else None,
            }}})
        if conn.in_transaction and not any(_ends_transaction(r) for r in requests):
            # A request that opened a transaction and never closed it would hold it into the next one; sqld's stream
            # rolls it back when the request ends.
            conn.execute("ROLLBACK")
        return {"results": results}


def _ends_transaction(request: dict) -> bool:
    sql = str(((request.get("stmt") or {}).get("sql")) or "").strip().upper()
    return sql.startswith(("COMMIT", "END", "ROLLBACK"))
