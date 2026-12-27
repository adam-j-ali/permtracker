"""A `Database` shim over real, in-memory SQLite, for the ingest contract tests.

WHY A SHIM AND NOT A FIXTURE. The defects these tests guard live INSIDE the
SQL - a CTE with three window functions, a `NOT IN` over a grouped subquery,
a `GROUP BY` on a substring. A canned fixture of result rows passes with the
query deleted, which is the failure mode this repo keeps meeting: a checker
that cannot see its subject reads exactly like a pass. Running the real
statement against real SQLite is the only shape that cannot.

WHY VALUES COME BACK AS STRINGS. libSQL returns integers as strings on the
wire to protect precision, and every decoder in the ingests was written
against that convention. A shim returning native Python ints would hide the
class of bug where a stored '0' never equals a built 0 and a diff rewrites
every row. Results are therefore encoded with the client's own `lit`.

NOT a test file, deliberately: it holds no assertions and runs nothing on
import, so a test module importing it cannot inherit another test's setup.
"""
from __future__ import annotations

import json
import pathlib
import sqlite3
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_db import cell, lit, pipeline_home, result_error  # noqa: E402
from lib_local_db import run_batch  # noqa: E402


class SqliteTurso:
    """The four methods the ingests call, in the Hrana result shape."""

    def __init__(self) -> None:
        self.conn = sqlite3.connect(":memory:")

    def execute(self, sql: str, args: list | None = None, **_kw):
        # **_kw absorbs `retry_transient`, which the real client takes and a
        # shim has no use for: there is no transport to be transient about.
        cur = self.conn.execute(sql, list(args or []))
        rows = cur.fetchall()
        self.conn.commit()
        return {"response": {"result": {
            "cols": [{"name": d[0]} for d in (cur.description or [])],
            "rows": [[lit(v) for v in r] for r in rows],
            "affected_row_count": max(cur.rowcount, 0)}}}

    def scalar(self, sql: str, args: list | None = None):
        rows = self.execute(sql, args)["response"]["result"]["rows"]
        return cell(rows[0][0]) if rows else None

    def script(self, statements: list[str]):
        for s in statements:
            self.conn.execute(s)
        self.conn.commit()

    def pipeline(self, reqs: list[dict], **_kw):
        results = []
        for r in reqs:
            if r.get("type") == "batch":
                results.append(self._batch(r["batch"]["steps"]))
                continue
            if r.get("type") != "execute":
                results.append({"type": "ok", "response": {"type": r.get("type")}})
                continue
            st = r["stmt"]
            cur = self.conn.execute(st["sql"], [cell(a) for a in st.get("args", [])])
            results.append({"type": "ok", "response": {"type": "execute", "result": {
                "affected_row_count": max(cur.rowcount, 0)}}})
        self.conn.commit()
        return {"results": results}

    def _batch(self, steps: list[dict]) -> dict:
        """A batch as sqld runs it (lib_local_db.run_batch), a failure raised at the end, as the real client raises it."""
        def run(st: dict) -> dict:
            cur = self.conn.execute(st["sql"], [cell(a) for a in st.get("args", [])])
            return {"affected_row_count": max(cur.rowcount, 0)}

        ran, failures = run_batch(steps, run)
        errors = [e and {"message": str(e), "code": getattr(e, "sqlite_errorname", "")} for e in failures]
        result = {"type": "ok", "response": {"type": "batch", "result": {"step_results": ran, "step_errors": errors}}}
        if (failed := result_error(result)) is not None:
            raise RuntimeError("libsql error: " + json.dumps(failed))
        return result


class SplitSqlite:
    """Three in-memory databases routed the way the real client routes them: a statement naming `lca_cases` to
    `lca`, one naming the case index (`case_search`, `lca_search`) to `search`, every other to `main`, and a request
    naming two refused (lib_db.pipeline_home). The LCA filings have their own database since Oct 19 2026, the case
    index since Dec 2 2026."""

    def __init__(self) -> None:
        self.main = SqliteTurso()
        self.lca = SqliteTurso()
        self.search = SqliteTurso()

    def _side(self, home: str) -> SqliteTurso:
        return {"lca": self.lca, "search": self.search}.get(home, self.main)

    def _for(self, sql: str) -> SqliteTurso:
        # pipeline_home also refuses a statement joining two files.
        return self._side(pipeline_home([{"type": "execute", "stmt": {"sql": sql}}]))

    def execute(self, sql: str, args: list | None = None, **kw):
        return self._for(sql).execute(sql, args, **kw)

    def scalar(self, sql: str, args: list | None = None):
        return self._for(sql).scalar(sql, args)

    def script(self, statements: list[str]):
        for s in statements:
            self._for(s).script([s])

    def pipeline(self, reqs: list[dict], **kw):
        return self._side(pipeline_home(reqs)).pipeline(reqs, **kw)
