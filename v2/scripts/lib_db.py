"""Minimal libSQL HTTP client, plus the bookkeeping every ingest shares.

The database (sqld on the server, Turso before it) speaks Hrana over HTTP at
/v2/pipeline, which is a JSON POST, so a client library would buy nothing.
Keeping the writers in Python also lets them import the entity and slug rules
from the scripts that own them, rather than re-deriving them in a third
language.
"""
from __future__ import annotations

import datetime
import hashlib
import http.client
import json
import math
import os
import pathlib
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Iterable, Iterator, Sequence
from itertools import islice
from zoneinfo import ZoneInfo

from lib_write_lock import write_turn


def _lookup(name: str, path: str = ".env.local") -> str | None:
    value = os.environ.get(name)
    if value:
        return value
    p = pathlib.Path(path)
    if p.exists():
        for line in p.read_text().splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip()
    return None


def env(name: str, path: str = ".env.local") -> str:
    """The real environment first, then `.env.local`.

    A CI step supplies secrets as environment variables and a laptop keeps them
    in `.env.local`; reading the environment first serves both, with no
    credentials file written to a runner's disk.
    """
    value = _lookup(name, path)
    if value:
        return value
    raise SystemExit(
        f"{name} is not set in the environment and was not found in {path}")


# The database connection's settings. DATABASE_* are the names; the TURSO_*
# names date from the hosted database this replaced and are still read, so a
# server, runner or laptop whose settings haven't been renamed keeps working.
DB_SETTINGS = {
    "url": ("DATABASE_URL", "TURSO_DATABASE_URL"),
    "token": ("DATABASE_AUTH_TOKEN", "TURSO_AUTH_TOKEN"),
    "write_token": ("DATABASE_RW_AUTH_TOKEN", "TURSO_RW_AUTH_TOKEN"),
    "lca_url": ("DATABASE_LCA_URL",),
    "search_url": ("DATABASE_SEARCH_URL",),
    "search_path": ("DATABASE_SEARCH_LOCAL_PATH",),
    "main_file": ("DATABASE_LOCAL_PATH",),
    "lca_file": ("DATABASE_LCA_LOCAL_PATH",),
    "main_lock": ("DATABASE_WRITE_LOCK",),
    "lca_lock": ("DATABASE_LCA_WRITE_LOCK",),
}

# THE H-1B LCA FILINGS LIVE IN A DATABASE FILE OF THEIR OWN (Oct 19 2026). The
# main file was held in memory whole (`permtracker-dbcache`, retired Oct 29 2026), and its lock stopped
# at 6 GB; the LCA table and its indexes were 2.75 GB of 6.69. A statement that
# names `lca_cases` goes to DATABASE_LCA_URL, every other statement to
# DATABASE_URL, with the same tokens (both servers trust one signing key). Left
# unset, everything goes to the main file, as before the move.
#
# One request never mixes the two: a join between `lca_cases` and a table in the
# main file can't run, so it fails loudly here instead of half-running. What the
# main file needs to know about published LCAs is in `lca_case_numbers` there.
# The LCA database holds FY2020 on (`lca_cases`), DOL's FY2008 to FY2019 files (`lca_cases_history`) and
# each employer's counts by fiscal year from both (`lca_cases_years`, scripts/build_lca_years.py), and each
# spelling's LCA profile (`lca_cases_profile`, scripts/build_lca_profile.py).
LCA_TABLES = ("lca_cases", "lca_cases_history", "lca_cases_years", "lca_cases_profile")
LCA_TABLE_RE = re.compile(r"\blca_cases(?:_history|_years|_profile)?\b")

# THE CASE INDEX HAS A DATABASE OF ITS OWN (Dec 2 2026). `case_search` and `lca_search`, with their words tables
# (scripts/build_case_index.py), go to their own file, so a build or a heavy search never holds the lock the site's
# pages read behind, and the index can be built elsewhere and put in place whole. On the server that file is
# DATABASE_SEARCH_LOCAL_PATH, read and written directly (lib_local_db.open_search_file), with no database server:
# sqld's replication log and snapshots would have doubled its size. DATABASE_SEARCH_URL, when set, is a server for it
# instead. Left unset, each half goes where it went before: the LCAs' to the LCA database, the rest to the main one
# (`search_fallback`). The USCIS receipts our sample checked have tables of their own in the same file
# (scripts/lib_packed_receipts.py), which fall back to the main database.
SEARCH_TABLES = ("case_search", "case_search_text", "case_search_counts", "case_search_moves", "case_search_daily", "case_search_slim", "case_search_statuses",
                 "lca_search", "lca_search_text", "lca_search_counts", "lca_search_moves", "lca_search_daily", "lca_search_slim", "lca_search_statuses",
                 "uscis_receipts", "uscis_receipts_packed", "uscis_receipts_words", "uscis_receipts_counts", "uscis_receipts_daily")
SEARCH_TABLE_RE = re.compile(r"\b(?:(?:case|lca)_search(?:_text|_counts|_moves|_daily|_slim|_statuses)?"
                             r"|uscis_receipts(?:_packed|_words|_counts|_daily)?)\b")
_LCA_SEARCH_RE = re.compile(r"\blca_search(?:_text|_counts|_moves|_daily|_slim|_statuses)?\b")
_OWN_TABLES = {"lca": LCA_TABLES, "search": SEARCH_TABLES}
# A DROP or an ANALYZE of an index names no table: one named for the case index goes to its database (Dec 2 2026: four
# retired indexes were dropped on the main database, where they weren't, and stayed in the index's file).
_DROP_NAMED_RE = re.compile(r"^\s*(?:DROP\s+(?:INDEX|TRIGGER|TABLE)\s+(?:IF\s+EXISTS\s+)?|ANALYZE\s+)\"?((?:(?:case|lca)_search|uscis_receipts)_\w+)",
                            re.I)
_TXN_CONTROL = re.compile(r"^\s*(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b", re.I)


def statement_home(sql: str) -> str | None:
    """'search' for a statement on the case index, 'lca' for one on the LCA tables, 'main' for any other, None for
    transaction control, which goes wherever the rest of its request goes."""
    if _TXN_CONTROL.match(sql or ""):
        return None
    if SEARCH_TABLE_RE.search(sql or "") or _DROP_NAMED_RE.match(sql or ""):
        return "search"
    return "lca" if LCA_TABLE_RE.search(sql or "") else "main"


def search_fallback(sql: str) -> str:
    """Where a statement on the case index goes while DATABASE_SEARCH_URL is unset: 'lca' for the LCAs' half,
    'main' for the rest, as before the index had a database of its own."""
    dropped = _DROP_NAMED_RE.match(sql or "")
    if dropped:
        return "lca" if dropped.group(1).lower().startswith("lca_") else "main"
    return "lca" if _LCA_SEARCH_RE.search(sql or "") else "main"


def request_sqls(requests: list[dict]) -> Iterator[str]:
    """Every SQL text in an Hrana pipeline, batches included."""
    for r in requests:
        kind = r.get("type")
        if kind == "execute":
            yield str((r.get("stmt") or {}).get("sql") or "")
        elif kind == "batch":
            for step in (r.get("batch") or {}).get("steps") or []:
                yield str((step.get("stmt") or {}).get("sql") or "")
        elif kind == "sequence":
            yield str(r.get("sql") or "")


# A table a statement reads or writes: the name after FROM, JOIN, INTO or
# UPDATE, unless a parenthesis follows (a table-valued function like json_each).
_TABLE_REF = re.compile(r"\b(?:FROM|JOIN|INTO|UPDATE)\s+([A-Za-z_]\w*)\b(?!\s*\()", re.I)
# A name the statement defines for itself: `WITH f AS (` or `, f AS (`.
_CTE_NAME = re.compile(r"(?:\bWITH(?:\s+RECURSIVE)?|,)\s*([A-Za-z_]\w*)\s+AS\s*(?:NOT\s+)?(?:MATERIALIZED\s*)?\(", re.I)
# Words that can follow those four and aren't tables (`ON CONFLICT DO UPDATE SET`, a trigger's `AFTER UPDATE ON`), and
# the list of its own tables every database keeps.
_NOT_TABLES = {"set", "select", "values", "where", "default", "or", "ignore", "replace", "on", "of", "sqlite_master"}
_warned_joins: set[str] = set()


def lca_joins(sql: str) -> set[str]:
    """The tables outside its own database that a statement on the LCA tables or the case index also names. Empty
    means the statement can run on its own database alone; a statement on the main file always can."""
    sql = sql or ""
    home = statement_home(sql)
    if home not in _OWN_TABLES:
        return set()
    own_tables = _OWN_TABLES[home]
    own = {m.group(1).lower() for m in _CTE_NAME.finditer(sql)}
    return {t for t in (m.group(1) for m in _TABLE_REF.finditer(sql))
            if t.lower() not in own and t.lower() not in _NOT_TABLES and t.lower() not in own_tables}


_READ = re.compile(r"^\s*(SELECT|WITH|EXPLAIN)\b", re.I)
_WRITE = re.compile(r"\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|VACUUM|ATTACH)\b", re.I)


def reads_only(requests: list[dict]) -> bool:
    """True when every statement in a pipeline only reads, so asking again
    can't apply anything twice. Any doubt (a REPLACE() call in a SELECT, say)
    counts as a write."""
    sqls = list(request_sqls(requests))
    return bool(sqls) and all(_READ.match(q) and not _WRITE.search(q) for q in sqls)


# A write this long holds up every other writer (sqld takes a transaction away at 5 s) and names itself in the job's log.
SLOW_WRITE_S = 3.0
# The largest value sqld stores, in bytes; one more answers "string or blob too big" and the write fails.
VALUE_LIMIT = 5_000_000
# The table a writing statement writes.
_WRITTEN = re.compile(r"\b(?:INTO|UPDATE|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE(?:\s+IF\s+EXISTS)?|"
                      r"CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?\w+\s+ON)\s+(?!SET\b)([A-Za-z_]\w*)", re.I)


def rows_changed(out: dict | None) -> int | None:
    """The rows a pipeline's answer says it wrote, batches' steps included; None with no answer."""
    if out is None:
        return None
    total = 0
    for r in out.get("results") or []:
        result = (r.get("response") or {}).get("result") or {}
        for one in (result.get("step_results") or [result]):
            total += int((one or {}).get("affected_row_count") or 0)
    return total


def note_slow_write(requests: list[dict], out: dict | None, seconds: float) -> None:
    """One line for a write request that ran past SLOW_WRITE_S: the script, the tables, the rows and the seconds. The
    seconds are the request's, so they include any wait inside sqld: the most it can have held the database."""
    if seconds < SLOW_WRITE_S or reads_only(requests):
        return
    tables = sorted({t for sql in request_sqls(requests) for t in _WRITTEN.findall(sql)})
    rows = rows_changed(out)
    print(f"  [db] slow write: {os.path.basename(sys.argv[0])} wrote {', '.join(tables) or 'no named table'}, "
          f"{'no answer' if rows is None else f'{rows:,} rows'}, {seconds:.1f} s", flush=True)


def pipeline_home(requests: list[dict], *, strict: bool = True) -> str:
    """Which database a pipeline goes to; refuses one that names both.

    A single statement joining `lca_cases` to a main-file table is refused too,
    once the LCA database is its own server (`strict`); before that it still
    runs (one file holds both) and prints a warning, so it shows up first."""
    for sql in request_sqls(requests):
        others = lca_joins(sql)
        if not others:
            continue
        where = "the case index (the search database)" if statement_home(sql) == "search" else "lca_cases (the LCA database)"
        msg = (f"a statement joins {where} to {', '.join(sorted(others))} "
               f"(another database); read them separately: {' '.join(sql.split())[:160]}")
        if strict:
            raise RuntimeError(msg)
        if msg not in _warned_joins:
            _warned_joins.add(msg)
            print(f"::warning::{msg}", file=sys.stderr, flush=True)
    homes = {h for h in (statement_home(s) for s in request_sqls(requests)) if h}
    if len(homes) > 1:
        sample = next(s for s in request_sqls(requests) if statement_home(s) != "main")
        raise RuntimeError(
            f"one database request names tables in {' and '.join(sorted(homes))} databases; "
            f"send them separately: {' '.join(sample.split())[:160]}")
    return homes.pop() if homes else "main"


def db_setting(key: str, path: str = ".env.local", *, required: bool = True) -> str | None:
    """One connection setting under its name or its older one."""
    for name in DB_SETTINGS[key]:
        value = _lookup(name, path)
        if value:
            return value
    if required:
        raise SystemExit(f"{DB_SETTINGS[key][0]} is not set in the environment "
                         f"and was not found in {path}")
    return None


def lit(v):
    """A Python value as an Hrana argument.

    Integers travel as STRINGS on purpose: JSON numbers are doubles, and a
    case count or a wage silently losing precision is the kind of defect that
    looks fine until someone reconciles a total.
    """
    if v is None:
        return {"type": "null"}
    if isinstance(v, bool):
        return {"type": "integer", "value": str(int(v))}
    if isinstance(v, int):
        return {"type": "integer", "value": str(v)}
    if isinstance(v, float):
        return {"type": "float", "value": v}
    return {"type": "text", "value": str(v)}


def stmt(sql: str, args: list | tuple = ()) -> dict:
    """One Hrana execute request for a pipeline; `args` are plain Python values."""
    return {"type": "execute", "stmt": {"sql": sql, "args": [lit(a) for a in args]}}


# A request into a live table with many indexes holds this many rows: each row rewrites every index, Cloudflare ends a
# request at 100 seconds, and other writers wait out each one. On a busy server 2,000 rows took longer (Dec 30 2026).
LIVE_ROWS_PER_REQUEST = 200


def run_stmts(db: "Database", stmts: Iterable[dict], per_request: int = 200, one_commit: bool = False) -> list[int]:
    """Send `stmts` in closed pipelines of `per_request`, in order.

    Statements are drawn as they're sent, so a generator never sits in memory
    whole. Returns each statement's affected-row count, aligned with `stmts`
    (0 when the far end reports none), so a caller can tell which writes applied.

    `one_commit`: each request is one transaction, applied whole or not at all (`run_together`). Each statement
    committed alone cost about 6 ms on the server, 1,000 rows in 6.13 s against 0.19 s in one transaction (Nov 26 2026).
    """
    counts: list[int] = []
    it = iter(stmts)
    while chunk := list(islice(it, per_request)):
        if one_commit:
            counts.extend(run_together(db, chunk))
            continue
        res = db.pipeline(chunk + [{"type": "close"}])
        results = (res.get("results") or []) if isinstance(res, dict) else []
        for j in range(len(chunk)):
            r = results[j] if j < len(results) else {}
            got = ((r.get("response") or {}).get("result") or {}).get("affected_row_count")
            counts.append(int(got or 0))
    return counts


def all_or_nothing(stmts: Sequence[dict]) -> dict:
    """One Hrana batch request that applies every statement or none.

    BEGIN and COMMIT sent as plain statements don't do this: a statement that fails leaves the rest to run and commit,
    and a BEGIN refused by a locked database leaves the rest to commit one by one. Here each step runs only when the one
    before it worked, and anything short of the COMMIT is rolled back (the same batch @libsql/client sends).
    """
    steps: list[dict] = [{"stmt": {"sql": "BEGIN IMMEDIATE"}}]
    for s in stmts:
        steps.append({"condition": {"type": "ok", "step": len(steps) - 1}, "stmt": s["stmt"]})
    commit = len(steps)
    steps.append({"condition": {"type": "ok", "step": commit - 1}, "stmt": {"sql": "COMMIT"}})
    steps.append({"condition": {"type": "and", "conds": [
        {"type": "ok", "step": 0}, {"type": "not", "cond": {"type": "ok", "step": commit}}]}, "stmt": {"sql": "ROLLBACK"}})
    return {"type": "batch", "batch": {"steps": steps}}


def result_error(result: dict) -> dict | None:
    """What went wrong in one of a pipeline's results: the request's own error, or a batch's first failed step (a batch
    with a failed step still answers "ok")."""
    if result.get("type") == "error":
        return result.get("error") or {}
    steps = ((result.get("response") or {}).get("result") or {}).get("step_errors") or []
    return next((e for e in steps if e), None)


def run_together(db: "Database", stmts: Sequence[dict]) -> list[int]:
    """Send `stmts` as one request that applies all of them or none; returns each one's affected-row count.

    A request refused by a locked database is sent again whole, so nothing of the first try may stay: sent as plain
    statements after a BEGIN, a lock on the first left the rest to commit, and the second try wrote them again (Dec 27
    2026: 3,600 rows twice in a table with no key).
    """
    res = db.pipeline([all_or_nothing(stmts), {"type": "close"}])
    ran = res["results"][0]["response"]["result"]["step_results"]
    if not ran[len(stmts) + 1]:     # BEGIN, the statements, COMMIT, ROLLBACK
        raise RuntimeError("a group of writes was rolled back with no error given")
    return [int(r.get("affected_row_count") or 0) for r in ran[1:len(stmts) + 1]]


def run_groups(db: "Database", groups: Sequence[Sequence[dict]], per_request: int = 200) -> list[list[int]]:
    """Send statement groups in order, never splitting a group across two requests, each request all or nothing.

    A group is statements that must land together: a case's UPDATE and the INSERT of its event, which tests the
    UPDATE's `changes()`. Each committed alone until Dec 23 2026, so a lock between the two kept the move and lost the
    event, and the alert with it: sent again, the UPDATE finds the move already made and the event is never written.
    Together, a request sent again finds both or neither. Returns each statement's affected-row count, grouped as given.
    """
    out: list[list[int]] = []
    chunk: list[dict] = []
    sizes: list[int] = []

    def send() -> None:
        counts = run_together(db, chunk)
        at = 0
        for n in sizes:
            out.append(counts[at:at + n])
            at += n
        chunk.clear()
        sizes.clear()

    for group in groups:
        if len(group) > per_request:
            raise ValueError(f"a group of {len(group)} can't fit a request of {per_request}")
        if chunk and len(chunk) + len(group) > per_request:
            send()
        chunk.extend(group)
        sizes.append(len(group))
    if chunk:
        send()
    return out


def insert_stmts(table: str, columns: Sequence[str], rows: Sequence[Sequence],
                 per_stmt: int = 400) -> Iterator[dict]:
    """INSERT OR REPLACE statements for `rows`, `per_stmt` rows to a statement.

    Many rows to a statement because the cost is per statement: written one
    at a time, updates measured 49 rows a second against 1,233 batched.
    """
    mark = "(" + ",".join("?" * len(columns)) + ")"
    head = f"INSERT OR REPLACE INTO {table} ({','.join(columns)}) VALUES "
    for i in range(0, len(rows), per_stmt):
        chunk = rows[i:i + per_stmt]
        yield stmt(head + ",".join([mark] * len(chunk)), [v for row in chunk for v in row])


def insert_rows(db: "Database", table: str, columns: Sequence[str], rows: Sequence[Sequence],
                per_stmt: int = 400, per_request: int = 4) -> int:
    """Write `rows` with `insert_stmts`; returns how many rows were sent."""
    run_stmts(db, insert_stmts(table, columns, rows, per_stmt), per_request)
    return len(rows)


def case_update(table: str, key: str, columns: Sequence[str], rows: Sequence[Sequence]) -> dict:
    """One UPDATE giving each row its own values; each row is (key, *values),
    values in `columns` order.

    A CASE arm per row, so a batch costs one statement and each row a
    primary-key seek. A row not named keeps its values, which the ELSE arm
    makes explicit.
    """
    arms = " ".join("WHEN ? THEN ?" for _ in rows)
    sets, args = [], []
    for i, col in enumerate(columns, start=1):
        sets.append(f"{col} = CASE {key} {arms} ELSE {col} END")
        args += [v for r in rows for v in (r[0], r[i])]
    args += [r[0] for r in rows]
    return stmt(f"UPDATE {table} SET {', '.join(sets)} WHERE {key} IN ({','.join('?' * len(rows))})",
                args)


# ---------------------------------------------------------------------------
# Reading results
#
# Hrana sends every cell as {"type", "value"}, with integers as strings (see
# `lit`). These decode a result without changing that: callers that want
# numbers convert, so a diff against stored values stays like for like.
# ---------------------------------------------------------------------------

def cell(c: dict):
    """One result cell as its raw value, None for SQL NULL."""
    return None if c["type"] == "null" else c["value"]


def typed_cell(c: dict):
    """One result cell with integers and floats converted to Python numbers."""
    v = cell(c)
    if c["type"] == "integer":
        return int(v)
    if c["type"] == "float":
        return float(v)
    return v


# A big table is read a slice of slugs at a time, by first character: a whole
# read through the tunnel can outlast the 100 s Cloudflare allows a request
# (HTTP 524; the LCA employer read took 184 s from a cold disk on Oct 26 2026,
# and the LCA city read failed the same way on Oct 27). Every window is a range
# bounded at both ends on the slug index, so the slices add up to one pass; a
# window open at the top made each slice scan to the index's end. A slug is
# [a-z0-9-], and the last window catches anything that sorts after "z". A NULL
# slug is in no window: a read that counts rows without one asks for them itself.
# Each letter is split at "m" (a to am, am to b): whole letters, the busiest
# ("a") took 66 s of the LCA city read from a cold disk on Oct 28 2026.
_SLUG_EDGES = ["", *"0123456789", *(f"{c}{half}" for c in "abcdefghijklmnopqrstuvwxyz" for half in ("", "m")), "{"]
SLUG_WINDOWS: list[tuple[str, str | None]] = [
    (lo, _SLUG_EDGES[i + 1] if i + 1 < len(_SLUG_EDGES) else None) for i, lo in enumerate(_SLUG_EDGES)]


def slug_window(col: str, lo: str, hi: str | None) -> tuple[str, list[str]]:
    """One window's WHERE clause over `col`, and its arguments."""
    if hi is None:
        return f"{col} >= ?", [lo]
    return f"{col} >= ? AND {col} < ?", [lo, hi]


# A big table's days, a slice at a time on its date index, never grouped whole: a busy month of the older PERM table
# read whole took 1.7 s on the live database and a ten-day slice 0.3 s (Nov 21 2026), and a batch of year-wide scans
# stalled page reads for 22 seconds (Nov 10 2026). Days are ISO text, so each range is [start, end).

def next_month(m: str) -> str:
    """The month after "YYYY-MM"."""
    y, mo = int(m[:4]), int(m[5:7])
    return f"{y + (mo == 12)}-{1 if mo == 12 else mo + 1:02d}"


def month_thirds(m: str) -> list[tuple[str, str]]:
    """A month as three day ranges of about ten days, each [start, end)."""
    return [(f"{m}-01", f"{m}-11"), (f"{m}-11", f"{m}-21"), (f"{m}-21", f"{next_month(m)}-01")]


def months_between(first: str, last: str) -> list[str]:
    """Every month from the one `first` falls in to the one `last` does, as "YYYY-MM"."""
    out, m, stop = [], first[:7], next_month(last[:7])
    while m != stop:
        out.append(m)
        m = next_month(m)
    return out


def day_slices(first: str, last: str) -> list[tuple[str, str]]:
    """Every ten-day slice from `first`'s month to `last`'s, end to end."""
    return [s for m in months_between(first, last) for s in month_thirds(m)]


# Rows a counted slice holds at most. A read's cost follows the rows it opens: ten days of the older H-1B table,
# grouped, took 2.97 s on the live database and a ten-day raw slice of the older PERM table (4,858 rows) 1.09 s
# (Nov 21 2026), so 2,500 rows is about half a second at the slower rate.
SLICE_ROWS = 2500


def counted_slices(db, table: str, col: str, first: str, last: str,
                   budget: int = SLICE_ROWS) -> Iterator[tuple[str, list]]:
    """Every row of `table` whose `col` (an indexed ISO day) falls in `first`'s month to `last`'s, as conditions that
    each hold at most `budget` rows, for a read that must stay well under a second whatever the day.

    Per month, one count of each day on the column's index (it opens no row), then days end to end while their rows
    fit the budget: `col >= ? AND col < ?`. A day holding more is cut by row id, read from the same index (every
    SQLite index carries the row id last): `col = ? AND rowid >= ? AND rowid < ?`. A slice ten days wide held a
    cap-season week of H-1B decisions; this holds a number of rows instead. `table` and `col` are the caller's
    constants, never input. Rows with no day are left out, as a range of days leaves them out.
    """
    for m in months_between(first, last):
        lo, hi = f"{m}-01", f"{next_month(m)}-01"
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        days = sorted((str(r[0]), int(r[1])) for r in rows_of(db.execute(
            f"SELECT {col}, COUNT(*) FROM {table} WHERE {col} >= ? AND {col} < ? GROUP BY {col}", [lo, hi])))
        start, held = None, 0
        for i, (day, n) in enumerate(days):
            if n > budget:
                if start is not None:
                    yield f"{col} >= ? AND {col} < ?", [start, day]
                    start, held = None, 0
                yield from _cut_day(db, table, col, day, n, budget)
                continue
            if start is not None and held + n > budget:
                yield f"{col} >= ? AND {col} < ?", [start, day]
                start, held = None, 0
            if start is None:
                start = day
            held += n
        if start is not None:
            yield f"{col} >= ? AND {col} < ?", [start, hi]


def rowid_slices(db, table: str, budget: int = SLICE_ROWS) -> Iterator[tuple[str, list]]:
    """Every row of `table` as conditions that each hold at most `budget` rows, for a script that needs the whole table
    without holding the page reads beside it: `rowid >= ? AND rowid < ?`, end to end. `table` is the caller's constant."""
    # Two reads, since SQLite finds only one end at a time without opening every row.
    # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
    first, last = (query_rows(db, f"SELECT {end}(rowid) FROM {table}", [])[0][0] for end in ("MIN", "MAX"))
    if first is None:
        return
    for a in range(int(first), int(last) + 1, budget):
        yield "rowid >= ? AND rowid < ?", [a, a + budget]


def _cut_day(db, table: str, col: str, day: str, n: int, budget: int) -> Iterator[tuple[str, list]]:
    """One crowded day as row-id ranges of `budget` rows, each bound read off the index at its offset."""
    def rowid_at(offset: int) -> int:
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        got = rows_of(db.execute(
            f"SELECT rowid FROM {table} WHERE {col} = ? ORDER BY rowid LIMIT 1 OFFSET ?", [day, offset]))
        return int(got[0][0])

    bounds = [rowid_at(k) for k in range(0, n, budget)] + [rowid_at(n - 1) + 1]
    for a, b in zip(bounds, bounds[1:]):
        yield f"{col} = ? AND rowid >= ? AND rowid < ?", [day, a, b]


def rows_of(res: dict) -> list[list]:
    """An `execute()` response's rows, each cell decoded by `cell`."""
    return [[cell(c) for c in r] for r in res["response"]["result"]["rows"]]


def dicts_of(res: dict, *, typed: bool = False) -> list[dict]:
    """An `execute()` response's rows as {column: value} dicts."""
    result = res["response"]["result"]
    decode = typed_cell if typed else cell
    cols = [c["name"] for c in result["cols"]]
    return [dict(zip(cols, (decode(c) for c in r))) for r in result["rows"]]


def missing_table(exc: BaseException) -> bool:
    """Whether a read failed because its table isn't there yet: a script's first run on a new database, the one failed
    read that means "nothing stored". Any other error (a busy database, a dropped connection, a column that isn't there)
    must stop the script: read as nothing, it would send every row again, or take every page's address for a free one."""
    return "no such table" in str(exc).lower()


def query_rows(db: "Database", sql: str, args: list | None = None) -> list[list]:
    """Run one statement and return its rows as plain lists."""
    return rows_of(db.execute(sql, args or []))


def query_dicts(db: "Database", sql: str, args: list | None = None, *,
                typed: bool = False) -> list[dict]:
    """Run one statement and return its rows as {column: value} dicts."""
    return dicts_of(db.execute(sql, args or []), typed=typed)


# A read of a whole wide table holds every cell twice while it's decoded: 64,000 reports of some 150 columns took 1.9 GB
# in one answer and 0.4 GB a page at a time (Dec 30 2026).
TABLE_PAGE = 4_000


def table_pages(db: "Database", table: str, keys: Sequence[str], *, cols: Sequence[str] = ("*",), where: str = "",
                args: Sequence = (), page: int = TABLE_PAGE) -> Iterator[dict]:
    """A table's rows in the order of its primary key `keys`, `page` at a time, each page starting after the last key:
    `execute()` responses, for `rows_of` or `dicts_of`. `cols` holds the keys. A row written behind the reader while it
    reads is left for the next run."""
    names = ", ".join(keys)
    after = f"({names}) > ({', '.join('?' * len(keys))})"
    last: list = []
    while True:
        conds = [c for c in (f"({where})" if where else "", after if last else "") if c]
        res = db.execute(f"SELECT {', '.join(cols)} FROM {table}{' WHERE ' + ' AND '.join(conds) if conds else ''} "
                         f"ORDER BY {names} LIMIT {int(page)}", [*args, *last])
        yield res
        result = res["response"]["result"]
        if len(result["rows"]) < page:
            return
        at = [c["name"] for c in result["cols"]]
        last = [typed_cell(result["rows"][-1][at.index(k)]) for k in keys]


def table_dicts(db: "Database", table: str, keys: Sequence[str], *, typed: bool = False) -> list[dict]:
    """A whole table as {column: value} dicts in key order, read a page at a time."""
    return [r for res in table_pages(db, table, keys) for r in dicts_of(res, typed=typed)]


def add_missing_columns(db: "Database", table: str, columns: dict[str, str]) -> list[str]:
    """Add each of `columns` ({name: SQL type}) that the live table lacks.

    `CREATE TABLE IF NOT EXISTS` never adds a column to a table that already
    exists, so a schema that grows needs this before the first write that
    names the new column. A table that doesn't exist yet is left alone: its
    own CREATE carries every column. Returns the names added.
    """
    have = {r[1] for r in query_rows(db, f"PRAGMA table_info({table})")}
    if not have:
        return []
    added = []
    for c in (c for c in columns if c not in have):
        try:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {c} {columns[c]}")
            added.append(c)
        except RuntimeError as e:
            # Another job added it between our read and our ALTER. The H-2A,
            # H-2B and CW-1 loads share seasonal_cases and run at once, so on
            # Oct 10 2026 CW-1 added the new columns first and the other two
            # died on "duplicate column name". Only that answer is fine.
            if "duplicate column name" not in str(e):
                raise
    return added


def write_doc(db: "Database", key: str, doc, computed_at: int | None = None) -> str:
    """Store perm_docs[key]: `doc` as a dict, or JSON text already serialized.

    Returns the stored text, so a caller can read the row back and compare.
    """
    text = doc if isinstance(doc, str) else json.dumps(doc, separators=(",", ":"))
    db.execute("INSERT OR REPLACE INTO perm_docs (key, json, computed_at) VALUES (?, ?, ?)",
               [key, text, int(time.time() * 1000) if computed_at is None else computed_at])
    return text


# The file a server job names for its loaders (`PAGES_CHANGED`, scripts/oracle/bin/permtracker-uscis): a loader that
# stored something its pages print writes a line there, and the job asks the site to rebuild those pages only then.
PAGES_CHANGED_ENV = "PAGES_CHANGED"


def note_pages_changed(what: str) -> bool:
    """Say that this run changed what some pages print, for the job that runs it. Returns whether a job was listening
    (a run by hand has no file to write: nothing is refreshed, and the log says so)."""
    target = os.environ.get(PAGES_CHANGED_ENV, "").strip()
    if not target:
        print(f"[pages] changed ({what}); no {PAGES_CHANGED_ENV} file, so no refresh is asked", flush=True)
        return False
    with open(target, "a", encoding="utf-8") as f:
        f.write(what.replace("\n", " ") + "\n")
    return True


def read_doc(db: "Database", key: str) -> dict | None:
    """perm_docs[key] as a dict, or None when it's missing, unreadable or not
    a JSON object."""
    rows = query_rows(db, "SELECT json FROM perm_docs WHERE key = ?", [key])
    try:
        doc = json.loads(rows[0][0]) if rows and rows[0][0] else None
    except ValueError:
        return None
    return doc if isinstance(doc, dict) else None


def canon(v) -> str:
    """One spelling per value, whether it was built here or read back.

    SQLite stores a REAL column's 93205 as 93205.0, so comparing str() of the
    two would mark every such row as changed; both sides go through here, so a
    diff compares values, not storage types. 1.5 stays 1.5.
    """
    if v is None or v == "":
        return ""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return str(v)
    if not math.isfinite(f):  # an employer named INFINITY or NAN is text, and int() of either raises
        return str(v)
    return str(int(f)) if f == int(f) else repr(f)


def canon_hash(values) -> str:
    """A short hash of `values` through `canon`, for cheap change detection."""
    return hashlib.blake2b("\x1f".join(canon(v) for v in values).encode(), digest_size=8).hexdigest()


# The site's day is Eastern: in UTC, a change after 8 PM ET would be dated
# tomorrow, and a fixed -4 hours is wrong for half the year.
ET = ZoneInfo("America/New_York")
# Stamps are epoch milliseconds; a value below this is read as seconds.
MS_EPOCH_FLOOR = 10_000_000_000


def et_today() -> str:
    """Today's Eastern date as "YYYY-MM-DD" (lib_days.today_et, the one rule)."""
    from lib_days import today_et  # noqa: PLC0415 - lib_days is beside this file

    # The clock is read here, through time.time, so a test can pin it (test_case_status_direct.py does).
    return today_et(datetime.datetime.fromtimestamp(time.time(), tz=datetime.timezone.utc)).isoformat()


def et_date(stamp) -> str | None:
    """An epoch stamp (milliseconds, seconds tolerated) as its Eastern date."""
    if stamp is None or stamp == "":
        return None
    n = int(stamp)
    secs = n / 1000 if n > MS_EPOCH_FLOOR else n
    return datetime.datetime.fromtimestamp(secs, tz=ET).strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# What is worth retrying
#
# An allow-list, not a deny-list: an unknown error code is treated as
# deterministic and fails at once. A new transient code costs one wasted run
# and a one-line addition here; a deterministic code caught by a deny-list would
# be re-sent on every statement forever.
# ---------------------------------------------------------------------------

# Statement failures that mean "the far end could not do this right now".
TRANSIENT_SQLITE_CODES = frozenset({
    "SQLITE_NOMEM",      # the far end briefly out of memory
    "SQLITE_BUSY",       # write contention - a disclosure load starves reads
    "SQLITE_LOCKED",
    "SQLITE_IOERR",
    "SQLITE_PROTOCOL",   # WAL retry
    "SQLITE_INTERRUPT",  # the far end cancelled the statement
})

# Stream-lifetime failures. These say the CONNECTION went away, never that the
# statement is wrong, so a fresh request is the correct response.
TRANSIENT_STREAM_CODES = frozenset({"STREAM_EXPIRED", "STREAM_NOT_FOUND"})

# 3s, then 10s, then 30s. See the note in Turso.pipeline for why this is not
# the old 1.5/3/4.5.
RETRY_BACKOFF_S = (3, 10, 30)
# Another writer holds the database: DOL's nightly sweep writes for minutes at a time, and on Dec 23 2026 it ended a
# USCIS load 55 minutes in. A locked database is waited on for about five and a half minutes, a minute at a time.
BUSY_ATTEMPTS = 9
BUSY_BACKOFF_S = (*RETRY_BACKOFF_S, 60)


def transient_code(err) -> str | None:
    """The error code when a statement failure is worth re-sending, else None.

    A deliberate refusal is not a transient failure and never reaches here: the
    ingests' reconciliation guards return early rather than raising.
    """
    if not isinstance(err, dict):
        return None
    code = str(err.get("code") or "")
    if code in TRANSIENT_SQLITE_CODES or code in TRANSIENT_STREAM_CODES:
        return code
    return None


class Database:
    #: A home's database file, where reads are answered from it; see __init__.
    read_files: dict[str, str] = {}
    #: A home's lock file, held around each write sent to its server; see lib_write_lock.
    write_locks: dict[str, str] = {}

    def __init__(self, url: str | None = None, token: str | None = None,
                 lca_url: str | None = None, search_url: str | None = None, search_path: str | None = None):
        self.url = (url or db_setting("url")).replace("libsql://", "https://")
        self.token = token or db_setting("token")
        # Read from the environment only when the main URL was too, so a client
        # built for one explicit server never wanders to another.
        lca = lca_url or (db_setting("lca_url", required=False) if url is None else None)
        self.lca_url = lca.replace("libsql://", "https://") if lca else None
        search = search_url or (db_setting("search_url", required=False) if url is None else None)
        self.search_url = search.replace("libsql://", "https://") if search else None
        self.search_path = search_path or (db_setting("search_path", required=False) if url is None else None)
        self._search_conn = None
        # The two databases' own files, on the server that holds them: a read is answered from the file, as the
        # site's copies do (src/lib/db/localReads.ts). Each request to sqld opens a connection, about 4 ms of its
        # processor time (Dec 30 2026). Unset (every laptop and runner), or an explicit server, nothing changes.
        self.read_files = ({} if url else {home: path for home in ("main", "lca")
                                           if (path := db_setting(f"{home}_file", required=False))})
        self.write_locks = ({} if url else {home: path for home in ("main", "lca")
                                            if (path := db_setting(f"{home}_lock", required=False))})

    def _read_file_answer(self, requests: list[dict]) -> dict | None:
        """A read-only pipeline's answer from its database's file, or None to ask sqld."""
        if not self.read_files or not reads_only(requests):
            return None
        home = pipeline_home(requests, strict=bool(self.lca_url or self.search_url))
        if home == "lca" and not self.lca_url:
            home = "main"
        path = self.read_files.get(home)
        if not path:
            return None
        from lib_local_db import read_file  # noqa: PLC0415 - lib_local_db imports this module
        try:
            return read_file(path, requests)
        except (RuntimeError, sqlite3.Error, OSError) as e:
            # The file is there for speed: sqld answers instead, and raises for itself if the statement is wrong.
            print(f"  [db] the database file couldn't answer ({e}); asking the server", flush=True)
            return None

    def _search_file_answer(self, requests: list[dict]) -> dict | None:
        """The answer from the case index's own file, for a pipeline on the index when the file is set and no server
        is; None for any other pipeline."""
        if not self.search_path or self.search_url:
            return None
        if pipeline_home(requests, strict=True) != "search":
            return None
        from lib_local_db import open_search_file, run_pipeline  # noqa: PLC0415 - lib_local_db imports this module
        if self._search_conn is None:
            self._search_conn = open_search_file(self.search_path)
        return run_pipeline(self._search_conn, requests)

    def _search_file_retried(self, requests: list[dict], retries: int) -> dict | None:
        """The index file's answer, asked again on the server's own schedule when another writer holds the file."""
        if not self.search_path or self.search_url:
            return None
        from lib_local_db import SearchFileLocked  # noqa: PLC0415 - lib_local_db imports this module
        for attempt in range(retries):
            try:
                return self._search_file_answer(requests)
            except SearchFileLocked as e:
                if attempt == retries - 1:
                    raise
                print(f"  [db] {e} on attempt {attempt + 1}/{retries}; retrying", flush=True)
                time.sleep(RETRY_BACKOFF_S[min(attempt, len(RETRY_BACKOFF_S) - 1)])
        return None  # pragma: no cover - the loop returns or raises

    def checkpoint_search(self) -> str | None:
        """Fold the case index file's write-ahead log back into the file and cut it to nothing, once a build is done
        (it reached 1.9 GB beside a 29 GB index, Dec 20 2026). Readers in flight make it wait or come back busy, which
        the next run retries. None when the index isn't a local file."""
        if not self.search_path or self.search_url:
            return None
        from lib_local_db import open_search_file  # noqa: PLC0415 - lib_local_db imports this module
        if self._search_conn is None:
            self._search_conn = open_search_file(self.search_path)
        busy, frames, moved = self._search_conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
        return f"write-ahead log {'busy, left for the next run' if busy else 'folded in and cut'} ({moved:,} of {frames:,} pages)"

    def url_for(self, requests: list[dict]) -> str:
        """The server a pipeline goes to (see LCA_TABLE_RE and SEARCH_TABLE_RE)."""
        home = pipeline_home(requests, strict=bool(self.lca_url or self.search_url))
        if home == "search":
            if self.search_url:
                return self.search_url
            fallback = {search_fallback(s) for s in request_sqls(requests) if statement_home(s) == "search"}
            if len(fallback) > 1:
                raise RuntimeError("one database request names both halves of the case index, which live in two "
                                   "databases while DATABASE_SEARCH_URL is unset; send them separately")
            home = fallback.pop() if fallback else "main"
        return self.lca_url if home == "lca" and self.lca_url else self.url

    def _write_lock(self, requests: list[dict], url: str) -> str | None:
        """The lock file a request waits its turn on: None for a read, or when the setting isn't there."""
        if not self.write_locks or reads_only(requests) or not any(request_sqls(requests)):
            return None
        return self.write_locks.get("lca" if url == self.lca_url else "main")

    def pipeline(self, requests: list[dict], *, timeout: int = 180,
                 retries: int = 4, retry_transient: bool = True, wait_when_locked: bool = False):
        """POST one Hrana pipeline, retrying only the transient failures.

        Two kinds of failure arrive by two routes. A transport error (connection
        reset, DNS, a timeout) raises out of `urlopen`. A statement error comes back
        inside a 200 OK body as `{"type": "error"}`; a transient one there (the far
        end briefly out of memory, say) is retried like a transport error, because
        the same statement usually succeeds a few seconds later.

        `wait_when_locked` keeps the wait for a locked database when `retry_transient` is off. A lock refuses a
        statement before any of it is applied, so ONE statement sent again can't land twice; a pipeline of several
        may have landed its first ones, so this is for one.
        """
        if wait_when_locked and sum(r.get("type") != "close" for r in requests) != 1:
            raise ValueError("wait_when_locked is for one statement: the ones before a locked one have already landed")
        local = self._search_file_retried(requests, retries if retry_transient else 1)
        if local is None:
            local = self._read_file_answer(requests)
        if local is not None:
            return local
        body = json.dumps({"requests": requests}).encode()
        url = self.url_for(requests)
        lock = self._write_lock(requests, url)
        last: BaseException | None = None
        attempt, busy = -1, False
        while (attempt := attempt + 1) < (max(retries, BUSY_ATTEMPTS) if busy and retries > 1 else retries):
            if attempt:
                # A transient error is usually the far end under pressure, which a
                # retry a second later is likely to meet again; RETRY_BACKOFF_S spans
                # 43 seconds, nothing against a long sweep.
                waits = BUSY_BACKOFF_S if busy else RETRY_BACKOFF_S
                time.sleep(waits[min(attempt - 1, len(waits) - 1)])
            busy = False
            req = urllib.request.Request(
                url + "/v2/pipeline", data=body,
                headers={"Authorization": f"Bearer {self.token}",
                         "Content-Type": "application/json"})
            out, sent_at = None, None
            try:
                with write_turn(lock):
                    sent_at = time.monotonic()
                    with urllib.request.urlopen(req, timeout=timeout) as resp:
                        out = json.loads(resp.read())
            except (urllib.error.URLError, TimeoutError, OSError) as e:
                last = e
                continue
            except http.client.HTTPException as e:
                # An answer cut partway (IncompleteRead). The server ran the
                # statements, so only a read is asked again; a write may have
                # been applied. Oct 19 2026: two nightly builders lost their
                # whole step to one cut read each, while Cloudflare or the
                # runner's network dropped connections for about 20 minutes.
                if not reads_only(requests):
                    raise
                last = e
                continue
            finally:
                if sent_at is not None:
                    note_slow_write(requests, out, time.monotonic() - sent_at)
            # A pipeline returns 200 even when a statement failed. Surfacing
            # that is the whole point: a loader that reports success over a
            # failed INSERT is worse than one that crashes.
            err = next((e for e in map(result_error, out.get("results", [])) if e is not None), None)
            if err is None:
                return out
            detail = "libsql error: " + json.dumps(err)[:600]
            code = transient_code(err)
            if not retry_transient and not (wait_when_locked and code == "SQLITE_BUSY"):
                code = None
            if code is None:
                # Deterministic: a constraint violation, a missing table, the
                # read-only token's BLOCKED. Retrying only delays the real error.
                raise RuntimeError(detail)
            last = RuntimeError(detail)
            busy = code == "SQLITE_BUSY"
            print(f"  [db] {code} on attempt {attempt + 1}/{max(retries, BUSY_ATTEMPTS) if busy and retries > 1 else retries}; "
                  f"retrying", flush=True)
        raise last if last is not None else RuntimeError(  # pragma: no cover
            "database pipeline exhausted its retries with no recorded error")

    def execute(self, sql: str, args: list | None = None, *,
                retry_transient: bool = True, wait_when_locked: bool = False):
        return self.pipeline([stmt(sql, args or []), {"type": "close"}],
                             retry_transient=retry_transient, wait_when_locked=wait_when_locked)["results"][0]

    def scalar(self, sql: str, args: list | None = None):
        res = self.execute(sql, args or [])
        rows = res["response"]["result"]["rows"]
        return cell(rows[0][0]) if rows else None

    def script(self, statements: list[str]):
        """Run DDL in order, one pipeline, failing loudly on the first error."""
        reqs = [{"type": "execute", "stmt": {"sql": s}} for s in statements]
        return self.pipeline(reqs + [{"type": "close"}])


# ---------------------------------------------------------------------------
# Freshness + audit trail
#
# Two small shared writes every ingest should make, kept here so the schema
# lives in ONE place and a new script cannot invent its own column order.
# ---------------------------------------------------------------------------

# How old the newest quarter of a DOL quarterly file may get before the next one is late. Measured Nov 1 2026 from
# the Internet Archive's first capture of each PERM file: DOL posted a quarter 62 to 125 days after it ended (FY2025
# Q3 by Aug 31, Q4 by Dec 24, FY2026 Q1 by Apr 27, Q2 by Aug 3), so the newest file is up to 92 + 125 = 217 days old
# the day the next appears. At 120 every quarter read "stale" for weeks. Every dataset built from one of those files
# carries this budget, whatever script stamps it: the case file, the H-2A, H-2B, CW-1 and LCA files, the entity pages
# and the daily decisions (two of those carried 135 until Nov 17 2026 and warned on every page that read them).
# src/lib/db/publicData.ts holds the same number for any quarterly row stamped before it (a test reads this file).
QUARTERLY_FILE_MAX_AGE_DAYS = 220


def held_as_of(db: "Database", dataset: str) -> str | None:
    """The as-of day the health check holds for a dataset, or None when it holds none yet."""
    try:
        got = rows_of(db.execute("SELECT as_of FROM data_freshness WHERE dataset = ?", [dataset]))
    except Exception as exc:  # noqa: BLE001 - only "no such table" is an honest empty
        if "no such table" in str(exc).lower():
            return None
        raise
    return str(got[0][0]) if got and got[0][0] else None


def stamp_freshness(
    db: "Database",
    dataset: str,
    *,
    as_of: str | None = None,
    source: str,
    cadence: str,
    note: str,
    max_age_days: int | None,
) -> None:
    """Record that `dataset` refreshed, so check_ingest_health.py can see it stop.

    `max_age_days` None is no maximum age, stored as NULL: for a source loaded by hand, only when there's something
    to load, which no check may call stale (check_ingest_health.py and src/lib/freshnessBudget.ts read NULL that way).

    The health checker reads every row in this table dynamically, so a NEW
    dataset name here is monitored automatically - no registry to update. Only
    call this on a run that actually did the work: stamping on a run that died
    early keeps a broken ingest reporting itself healthy forever.
    """
    db.execute(
        """CREATE TABLE IF NOT EXISTS data_freshness (
            dataset TEXT PRIMARY KEY, as_of TEXT, fetched_at INTEGER,
            source TEXT, cadence TEXT, note TEXT, max_age_days INTEGER)"""
    )
    db.execute(
        "INSERT OR REPLACE INTO data_freshness VALUES (?,?,?,?,?,?,?)",
        [dataset, as_of or et_today(), int(time.time() * 1000),
         source, cadence, note, max_age_days],
    )


def restamp_note(db: "Database", dataset: str, note: str) -> bool:
    """Say why a dataset read nothing new, keeping its row's date, source, cadence and budget.

    For a source that refused the run (State's site since Nov 2 2026): the data's own date keeps
    ageing, so the health check warns as the source goes quiet and fails past its grace, and the
    note says why where someone reads it. Never raises; False when there's no row to note on.
    """
    try:
        got = query_rows(db, "SELECT as_of, source, cadence, max_age_days FROM data_freshness WHERE dataset = ?", [dataset])
        if not got:
            return False
        as_of, source, cadence, max_age = got[0]
        stamp_freshness(db, dataset, as_of=as_of, source=source, cadence=cadence, note=note[:500],
                        max_age_days=None if max_age is None else int(max_age))
        return True
    except Exception:  # noqa: BLE001
        return False


# How a note begins when the source's own site is offline: the status table says so instead of "Overdue"
# (SOURCE_OFFLINE in src/lib/sourceStatus.ts reads the same words).
SOURCE_OFFLINE = "Source offline:"


def note_offline(db: "Database", dataset: str, why: str) -> bool:
    """Say on a dataset's row that its source's own site is offline, leaving when we last read it alone.

    The next good read replaces the note. Never raises; False when nothing was written.
    """
    try:
        db.execute("UPDATE data_freshness SET note = ? WHERE dataset = ?", [f"{SOURCE_OFFLINE} {why}"[:500], dataset])
        return True
    except Exception:  # noqa: BLE001
        return False


# How the shared recorder says a clean run wrote no rows where its recent clean runs all did. `ok` alone can't show it.
WROTE_NOTHING = "wrote nothing, where each of its last"
WROTE_NOTHING_RUNS = 10


def wrote_nothing_note(db: "Database", script: str) -> str:
    """The words for a clean run that wrote 0 rows after WROTE_NOTHING_RUNS clean runs that each wrote some, or "".

    A run with nothing new to write is normal for most readers, so only a script whose recent runs never did that gets
    the words. They're a note for whoever reads the row, never an alarm: a rebuild run twice on the same data gets them.
    """
    try:
        recent = [r[0] for r in rows_of(db.execute(
            "SELECT rows_written FROM ingest_runs WHERE script = ? AND status = 'ok' ORDER BY id DESC LIMIT ?",
            [script, WROTE_NOTHING_RUNS]))]
        steady = len(recent) == WROTE_NOTHING_RUNS and all(int(n or 0) > 0 for n in recent)
    except Exception:  # noqa: BLE001 - the history unread: the row goes in without the words
        return ""
    return f"{WROTE_NOTHING} {WROTE_NOTHING_RUNS} clean runs wrote rows" if steady else ""


def nothing_read(db: "Database", script: str, count: int, what: str, *, started_at: float | None = None) -> bool:
    """For a rebuild, before it writes: True, with a `failed` row, when the rows it would write from came to none.

    A read that comes back empty would otherwise empty the table a page reads and record `ok`, since a table of no rows
    matches a list of none. The caller returns 1 and what was stored stays.
    """
    if count > 0:
        return False
    note = f"read nothing: {what}; what was stored stays"
    print(f"::error::{script}: {note}", flush=True)
    record_run(db, script, status="failed", rows_written=0, note=note, started_at=started_at)
    return True


def last_ok_ms(db: "Database", script: str) -> int | None:
    """When a script last ended well, in epoch milliseconds; None for one that never has."""
    newest = db.scalar("SELECT MAX(finished_at) FROM ingest_runs WHERE script = ? AND status = 'ok'", [script])
    return int(newest) if newest is not None else None


def record_run(
    db: "Database",
    script: str,
    *,
    status: str,
    rows_written: int | None = None,
    note: str = "",
    started_at: float | None = None,
) -> bool:
    """Append one row to the ingest audit trail; True when the row was written.

    A freshness stamp is overwritten every run and can't show a history; this
    table is append-only, so "why did this table change, and to what?" has an
    answer after the fact (rows_written makes a sudden drop visible).

    Never raises: an audit write that fails must not fail the ingest it audits.
    It returns False instead, so a caller can go red when the row that would
    have told the health check about it never landed (Oct 10 2026: a full disk
    failed 10 of 11 doc writes AND this row, and the run stayed green).

    A clean run that wrote 0 rows where its last ten all wrote some says so in its note (wrote_nothing_note).
    """
    try:
        db.execute(
            """CREATE TABLE IF NOT EXISTS ingest_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                script TEXT NOT NULL, status TEXT NOT NULL,
                rows_written INTEGER, note TEXT,
                started_at INTEGER, finished_at INTEGER)"""
        )
        # "When did this script last finish cleanly" is asked by every freshness check, over a table that only grows.
        db.execute("CREATE INDEX IF NOT EXISTS ingest_runs_script ON ingest_runs (script, status, finished_at)")
        # "Has anything loaded since then?" (lib_kept_reads.loaded_since, the morning check) walks the newest runs alone.
        db.execute("CREATE INDEX IF NOT EXISTS ingest_runs_finished ON ingest_runs (finished_at)")
        now = int(time.time() * 1000)
        # Both columns are milliseconds. A caller may pass `time.time()` seconds:
        # anything below 1e11 has to be seconds (as milliseconds it would be 1973),
        # so the two are separable for any timestamp this will ever see.
        started = float(started_at) if started_at is not None else float(now)
        started_ms = int(started * 1000) if started < 1e11 else int(started)
        if status == "ok" and rows_written == 0 and (said := wrote_nothing_note(db, script)):
            note = f"{note}; {said}" if note else said
        # Not retried, except that a locked database is waited out (a lock Dec 23 2026 lost the row of a failed sweep,
        # so the health check never saw it): `ingest_runs.id` is AUTOINCREMENT, so a re-sent pipeline
        # would append a second row for one run. Every other scheduled write is
        # INSERT OR IGNORE, INSERT OR REPLACE or a keyed UPDATE, so re-sending
        # those is a no-op.
        db.execute(
            "INSERT INTO ingest_runs (script, status, rows_written, note, "
            "started_at, finished_at) VALUES (?,?,?,?,?,?)",
            [script, status, rows_written, note, started_ms, now],
            retry_transient=False, wait_when_locked=True,
        )
        return True
    except Exception as exc:  # noqa: BLE001 - audit must never break the ingest
        print(f"  [record_run] audit write failed (non-fatal): {exc}", flush=True)
        return False


# ---------------------------------------------------------------------------
# Sweep coverage: what a run actually looked at
#
# `record_run` answers "did this script run, and how many rows did it write".
# This answers "which cases did a sweep look at, and when", which is what the
# review-stage pages print a freshness date from.
#
# Coverage is a property of the run, not of each case in it: a sweep asks about
# a population, so one row per sweep says it, where stamping every case would be
# hundreds of thousands of writes a day. And it is an append-only table rather
# than a `perm_docs` key, because the question is historical ("has the sweep run
# every day, and did it finish?") and a keyed doc keeps only the latest value.
# ---------------------------------------------------------------------------

_SWEEP_DDL = """CREATE TABLE IF NOT EXISTS sweep_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    script TEXT NOT NULL,
    program TEXT NOT NULL,          -- perm | pwd | lca
    mode TEXT NOT NULL,             -- full | pending | discover | backfill | limit
    started_at INTEGER NOT NULL,    -- epoch ms
    finished_at INTEGER NOT NULL,   -- epoch ms
    started_on TEXT NOT NULL,       -- ISO date, written by the run itself
    finished_on TEXT NOT NULL,
    asked INTEGER NOT NULL,         -- case numbers put to DOL
    answered INTEGER NOT NULL,      -- of those, ones DOL returned a record for
    missing INTEGER NOT NULL,
    changed INTEGER NOT NULL,       -- statuses that moved
    requests INTEGER,               -- HTTP batches attempted
    failed_batches INTEGER,         -- batches that exhausted their retries
    complete INTEGER NOT NULL,      -- 1 only if the whole population was covered
    status_counts TEXT              -- JSON {status: n} over what DOL answered
)"""

# Leading equalities, ordering column last: the one query this table serves is
# "newest complete run for a program", which the index answers without a sort.
_SWEEP_INDEX = ("CREATE INDEX IF NOT EXISTS sweep_runs_cover "
                "ON sweep_runs (program, complete, finished_at)")

_SWEEP_COLS = ("mode", "started_on", "finished_on", "started_at", "finished_at",
               "asked", "answered", "missing", "changed", "complete")


def _ensure_sweep_runs(db: "Database") -> None:
    db.script([_SWEEP_DDL, _SWEEP_INDEX])


def record_sweep(
    db: "Database",
    *,
    script: str,
    program: str,
    mode: str,
    started_at: float,
    asked: int,
    answered: int,
    missing: int,
    changed: int,
    complete: bool,
    requests: int | None = None,
    failed_batches: int | None = None,
    status_counts: dict[str, int] | None = None,
) -> dict | None:
    """Append one row describing what this sweep covered. Returns the row.

    `complete` is a claim about coverage, and only the caller can make it: pass
    1 only when the run walked its whole population (no `--limit`, no
    `--offset`, no early stop, no batch that exhausted its retries).

    Never raises, like `record_run`. A missed write only means the next reader
    falls back to the previous complete sweep, so the published date is a day
    old rather than wrong.
    """
    now = int(time.time() * 1000)
    started = float(started_at)
    started_ms = int(started * 1000) if started < 1e11 else int(started)
    row = {
        "script": script, "program": program, "mode": mode,
        "started_at": started_ms, "finished_at": now,
        # The date is written by the run, not derived by the reader from epoch
        # ms, so the reader's timezone never enters a published freshness claim.
        # Eastern days: the server's clock is UTC, where after 7 or 8 PM Eastern
        # it's already tomorrow ("Updated November 24" on the evening of the 23rd).
        "started_on": et_date(started_ms),
        "finished_on": et_date(now),
        "asked": int(asked), "answered": int(answered), "missing": int(missing),
        "changed": int(changed), "requests": requests,
        "failed_batches": failed_batches,
        "complete": 1 if complete else 0,
        "status_counts": (json.dumps(status_counts, separators=(",", ":"))
                          if status_counts else None),
    }
    try:
        _ensure_sweep_runs(db)
        cols = list(row)
        # Not retried, for the same reason as record_run's INSERT: a re-sent
        # pipeline would record one sweep twice, and `Turso.pipeline` can't tell
        # whether the far end applied a statement before it failed.
        db.execute(
            f"INSERT INTO sweep_runs ({', '.join(cols)}) "
            f"VALUES ({', '.join('?' * len(cols))})",
            [row[c] for c in cols],
            retry_transient=False, wait_when_locked=True,
        )
    except Exception as exc:  # noqa: BLE001 - bookkeeping must not break the sweep
        print(f"  [record_sweep] write failed (non-fatal): {exc}", flush=True)
        return None
    return row


def last_complete_sweep(
    db: "Database", program: str, modes: tuple[str, ...] | None = None
) -> dict | None:
    """The newest run that covered `program`'s whole population, or None.

    None is a real answer: before the first complete run there is no date to
    publish, and the caller renders nothing rather than borrow another one.
    """
    try:
        _ensure_sweep_runs(db)
        where = "program = ? AND complete = 1"
        args: list = [program]
        if modes:
            where += f" AND mode IN ({', '.join('?' * len(modes))})"
            args.extend(modes)
        res = db.execute(
            f"SELECT {', '.join(_SWEEP_COLS)} FROM sweep_runs WHERE {where} "
            f"ORDER BY finished_at DESC LIMIT 1", args)
        rows = res["response"]["result"]["rows"]
    except Exception as exc:  # noqa: BLE001
        print(f"  [last_complete_sweep] read failed (non-fatal): {exc}", flush=True)
        return None
    if not rows:
        return None
    out: dict = {}
    for name, c in zip(_SWEEP_COLS, rows[0]):
        v = cell(c)
        out[name] = v if name in ("mode", "started_on", "finished_on") else (
            None if v is None else int(v))
    return out


# ---------------------------------------------------------------------------
# Running the tail of an ingest
# ---------------------------------------------------------------------------

def run_independently(steps: list[tuple[str, object]]) -> list[tuple[str, str]]:
    """Run each step in order; one failing must not cost the ones after it.

    The tail of a sweep is a handful of precomputed docs, each useful on its
    own, so one failing must not cost the rest (or turn a sweep that did its
    work red). Not a swallow: every failure is printed as a GitHub `::error::`
    annotation, and the list is returned so the caller can record it in
    `ingest_runs`, where check_ingest_health.py finds it. Order is preserved,
    because callers depend on it.
    """
    failed: list[tuple[str, str]] = []
    for name, fn in steps:
        try:
            fn()  # type: ignore[operator]
        except Exception as exc:  # noqa: BLE001 - the whole point
            failed.append((name, f"{type(exc).__name__}: {exc}"))
            print(f"::error::{name} failed: {type(exc).__name__}: {exc}",
                  flush=True)
    return failed
