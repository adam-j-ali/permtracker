#!/usr/bin/env python3
"""Build the case index: one row per case, every program, for the one search every page reads.

Owns: reading each source table in bounded slices, merging each case (scripts/lib_case_index.py), and writing only
what changed to `case_search` on the main database and `lca_search` on the LCA database, with the contract's
indexes and the words table (.planning/build-2026-11-22/SEARCH-DESIGN-2026-12-01.md, "The index contract"), and the
USCIS sample's receipts to `uscis_receipts` (lib_packed_receipts.py). All three live in the index's own file.

    python3 scripts/build_case_index.py                      # every family but the receipts, as a diff
    python3 scripts/build_case_index.py --nightly            # the server's night run: what could have changed
    python3 scripts/build_case_index.py --family uscis       # the receipts alone (their own nightly run)
    python3 scripts/build_case_index.py --family perm,lca    # some families (perm pwd seasonal lca uscis report)
    python3 scripts/build_case_index.py --cases G-100-...,P-100-...   # only these cases: a sweep after its moves
    python3 scripts/build_case_index.py --cases-file moved.txt        # the same, one number a line
    python3 scripts/build_case_index.py --dry-run            # read and compare; write nothing, say what would change
    python3 scripts/build_case_index.py --rules-applied      # record the rules as applied, after --cases-file rewrote the rows
    python3 scripts/build_case_index.py --family lca --from I-200-20 --to I-200-23   # one part of a family
    python3 scripts/build_case_index.py --indexes            # the indexes, the words table and its triggers
    python3 scripts/build_case_index.py --index case_search_prog_grp_state_filed   # one of those indexes alone
    python3 scripts/build_case_index.py --local DIR          # read DIR/main.db and DIR/lca.db, write DIR/search.db
    python3 scripts/build_case_index.py --changed-since-hours 2   # the catch-up: the cases that moved lately

A family is the sources one case can be in: PERM (DOL's file, its older file, the live record), wage requests,
H-2A, H-2B and CW-1 (with their job postings and the H-2B and CW-1 wage requests in DOL's wage request file), LCAs,
our USCIS sample, and people's reports with no number. Each family is read a slice of case numbers at a time:
every source table's next SLICE_ROWS numbers are found on its primary key (an index walk, no row opened), the slice
ends at the nearest, so no read holds more than SLICE_ROWS rows of any table. A statement naming an LCA table goes to
the LCA database (lib_db.py); the LCAs' live rows are read from the main one separately, never joined.

The first load runs with no indexes, which are cheaper built once over every row: `--indexes` builds them, one
statement at a time with its time printed, then the words table (FTS5, external content, filled a window of row ids
at a time) and the triggers that keep it in step. An index over a big table holds the write lock while it builds
(the older PERM table's took six minutes on Nov 12 2026 and the database watchdog restarted sqld), so --indexes runs
at night with the watchdog's timer stopped. Writes are UPSERTs, so the triggers fire (INSERT OR REPLACE would delete
without telling them). A run that would delete more than half of what a family holds deletes nothing and ends red
(`--force` deletes). `--from` and `--to` build one part of a family, so a first load can span nights.

`--nightly` reads, once an Eastern day and from DAY_WORK_FROM, the cases moved or first shown since the last day's run, what the writers said
(lib_search_changes.py), people's reports whole, and the next 1/ROTATION_NIGHTS of each DOL family, so a change nobody
announced is found within ROTATION_NIGHTS nights that ran (a family that grew during a lap can take one more). A family
is read whole the night its DOL file was loaded, or the rules that make a row changed; a whole read starts only before
FULL_START_BEFORE Eastern.
"""
from __future__ import annotations

import argparse
import dataclasses
import datetime as dt
import hashlib
import json
import math
import pathlib
import re
import sys
import time
from collections import Counter, defaultdict
from collections.abc import Callable

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_case_index import (  # noqa: E402
    COLUMNS, DIFF_COLUMNS, RECEIPT_COLUMNS, REPORT_PLACES, first_final_day, index_norm, merge_dol, plausible_days,
    receipt_row, report_row, seasonal_program,
)
from lib_days import ET, today_et  # noqa: E402
from lib_db import Database, query_dicts, query_rows, read_doc, record_run, run_stmts, stmt, write_doc  # noqa: E402
import lib_packed_receipts as packed  # noqa: E402
import lib_receipt_changes as receipts
import lib_search_changes as said  # noqa: E402
from lib_local_db import LocalDatabase, room  # noqa: E402
from lib_status_groups import is_known_dol_word  # noqa: E402

SCRIPT = "build_case_index.py"
MAIN_TABLE = "case_search"
LCA_TABLE = "lca_search"
# THE USCIS SAMPLE'S RECEIPTS HAVE A TABLE OF THEIR OWN (Dec 9 2026), in the index's file beside the other two
# (lib_db.SEARCH_TABLE_RE routes it there). A receipt has a form, a block, a received month and the day its status
# last moved where a DOL case has an employer, a job, a worksite and a wage, and in case_search the receipts would have
# been most of every index and in front of every DOL walk. The site lists them (src/lib/search/plan.ts) under the Privacy
# Policy's "Our sample of USCIS cases", which names this search. Read as RECEIPT_TABLE, kept as small numbers in
# lib_packed_receipts.PACKED (Dec 27 2026).
RECEIPT_TABLE = packed.RECEIPTS
# Each sort's own index (Dec 9 2026), one list read by this builder and by the search's tests.
SORT_INDEXES = json.loads((pathlib.Path(__file__).resolve().parent / "data" / "search_sort_indexes.json").read_text())
# The numbers the slim tables hold for a program and a status group, one list read here and by the search's planner.
SEARCH_CODES = {k: v for k, v in json.loads(
    (pathlib.Path(__file__).resolve().parent / "data" / "search_codes.json").read_text()).items() if k != "about"}
# Rows a slice reads at most from any one table: about half a second at the slower rate measured on the live
# database (lib_db.SLICE_ROWS, 2,500).
SLICE_ROWS = 2000
ROWS_PER_STMT = 400        # 27 bound values a row: 10,800 a statement, under SQLite's 32,766
STMTS_PER_REQUEST = 4      # one transaction a request (run_stmts one_commit): 1,600 rows
DELETE_CHUNK = 500
KEEP_SHARE = 0.5
FIRST_WORDS = {name: words for name, words in json.loads(
    (pathlib.Path(__file__).resolve().parent / "data" / "receipt_words.json").read_text()).items() if name != "about"}
WRITE_PAUSE_S = 0.1        # between write requests, so the site's reads get the database too

INT_COLUMNS = {"is_final", "decided_seen", "updated_at"}
REAL_COLUMNS = {"wage", "wage_yearly"}


def table_ddl(table: str) -> str:
    cols = ",\n  ".join(f"{c} {'INTEGER' if c in INT_COLUMNS else 'REAL' if c in REAL_COLUMNS else 'TEXT'}"
                        + (" NOT NULL" if c in ("program", "case_number", "status_group", "is_final") else "")
                        for c in COLUMNS)
    return f"CREATE TABLE IF NOT EXISTS {table} (\n  {cols},\n  PRIMARY KEY (program, case_number))"


def stored_in(table: str) -> str:
    """The table that holds `table`'s rows: its own, but for the receipts, which are read through a view."""
    return packed.PACKED if table == RECEIPT_TABLE else table


def column_of(table: str, column: str, row: str) -> str:
    """One of a case's columns as SQL, read from a row of stored_in(table) (`row`: its name, or a trigger's new or old)."""
    return packed.unpacked(column, row) if table == RECEIPT_TABLE else f"{row}.{column}"


def sources_of(table: str, columns: tuple[str, ...]) -> list[str]:
    """The stored columns those columns are read from: a write that changes none of them changes none of those."""
    if table != RECEIPT_TABLE:
        return list(columns)
    return [packed.PACKED_FROM[c] for c in columns if c in packed.PACKED_FROM]


def sort_index_ddl(table: str, kind: str) -> list[str]:
    """Each sort's own index (scripts/data/search_sort_indexes.json): `kind` is "dol" or "receipts", and a table's own
    list holds the sorts it alone has."""
    return [f"CREATE INDEX IF NOT EXISTS {table}_{s['name']} ON {stored_in(table)} ({s['columns']})"
            + (f" WHERE {s['where']}" if s["where"] else "") for s in (*SORT_INDEXES[kind], *SORT_INDEXES.get(table, ()))]


def receipts_schema() -> dict[str, list[str]]:
    """Everything the receipts are read through, as scripts/fixtures/receipts_schema.json gives it to the site's tests."""
    return {
        "tables": [*packed.schema_ddl(), counts_table_ddl(RECEIPT_TABLE), *counts_ddl(RECEIPT_TABLE),
                   daily_table_ddl(RECEIPT_TABLE), *daily_ddl(RECEIPT_TABLE)],
        "indexes": receipt_index_ddl(),
    }


def receipt_index_ddl() -> list[str]:
    """The receipts' indexes: each filter and sort leads one, with the receipt number that breaks a tie and the form,
    status and status group a walk tests: a search of those alone, with one date or none, opens no receipt. A center or a
    block is a range of the receipt number, read on the primary key."""
    return sort_index_ddl(RECEIPT_TABLE, "receipts")


def index_ddl(table: str) -> list[str]:
    """The contract's indexes: the questions people ask, each with its range column last.

    The ones led by a field only DOL's cases carry (employer, firm, state, occupation, visa, the program-first counts of
    the last three, and DOL's own status word) are partial, on that field being there: people's reports have none, and a
    query naming the field implies it isn't null, so SQLite still uses them. Every other index holds every row.
    """
    shapes = [
        ("grp_filed", "status_group, filed_on", ""),
        ("grp_decided", "status_group, decided_on", ""),
        # The date walks (Dec 2 2026): each carries every field a walk filters on and the case number that breaks a
        # tie, so a walk reads only its page's rows (occupation 15-1252 in Texas read ~8,000 at random, 18.7 s live).
        ("walk_filed", "filed_on, case_number, program, status_group, state, soc_group, visa_class", ""),
        ("walk_decided", "decided_on, case_number, program, status_group, state, soc_group, visa_class", ""),
        ("emp_filed", "employer_slug, filed_on", "employer_slug IS NOT NULL"),
        ("firm_decided", "firm_slug, decided_on", "firm_slug IS NOT NULL"),
        ("state_grp_decided", "state, status_group, decided_on", "state IS NOT NULL"),
        ("soc_grp_decided", "soc_group, status_group, decided_on", "soc_group IS NOT NULL"),
        # An occupation's or visa's count by state, program and status, from the index alone.
        ("soc_state_prog_grp", "soc_group, state, program, status_group", "soc_group IS NOT NULL"),
        ("visa_state_prog_grp", "visa_class, state, program, status_group", "visa_class IS NOT NULL"),
        # One DOL status's counts by program and group (Dec 8 2026, live: a search filtered to one status counted by
        # reading every row, 20 s each, and queued the searches behind it). Timed again on the live file Dec 22 2026:
        # 0.008 s for RFI ISSUED (1,251 cases), 0.07 s for ANALYST REVIEW (68,307), 1.3 s for CERTIFIED (1.4 million).
        ("status_prog_grp", "status, program, status_group", "status IS NOT NULL"),
    ]
    if table == MAIN_TABLE:
        # What a program picks. The LCAs are one program, so each of these would repeat an index above (Dec 27 2026:
        # 1.8 GB of them).
        shapes += [
            ("prog_grp_filed", "program, status_group, filed_on", ""),
            ("prog_grp_decided", "program, status_group, decided_on", ""),
            ("prog_wage", "program, wage_yearly", ""),
            # A state's count by program and status, from the index alone (Dec 2 2026: PERM in California or Texas read
            # 585,000 table rows to count them, 6.7 s cold; 0.03 s covered, 69 MB).
            ("state_prog_grp", "state, program, status_group", "state IS NOT NULL"),
            # The panel's counts by state, occupation or visa within the picked programs (PERM's by state: 503 at 20 s
            # live through prog_wage; 0.07 s covered).
            ("prog_state_grp", "program, state, status_group", "state IS NOT NULL"),
            ("prog_soc_grp", "program, soc_group, status_group", "soc_group IS NOT NULL"),
            ("prog_visa_grp", "program, visa_class, status_group", "visa_class IS NOT NULL"),
        ]
        # One program, status and state in filing order (Dec 23 2026: the approved PERM cases of California, newest
        # filing first, took over 0.7 s, walking every newer case). An LCA is decided in a week, so its walk is short.
        shapes.append(("prog_grp_state_filed", "program, status_group, state, filed_on", "state IS NOT NULL"))
        # The worker's country, which DOL prints on PERM cases alone: one country's cases in either date's order, each
        # carrying what a walk tests, so a page neither sorts them nor opens the ones it passes.
        shapes += [(f"country_{lens}", f"country, {day}, case_number, program, status_group, state, soc_group, visa_class",
                    "country IS NOT NULL") for lens, day in (("filed", "filed_on"), ("decided", "decided_on"))]
    # Then a sort on every column (Dec 9 2026): each walks its own index past a few thousand matches.
    return [f"CREATE INDEX IF NOT EXISTS {table}_{name} ON {table} ({cols})" + (f" WHERE {where}" if where else "")
            for name, cols, where in shapes] + sort_index_ddl(table, "dol")


# A row with no words (a USCIS receipt, a report) never enters the words table.
_HAS_WORDS = ("{r}.employer IS NOT NULL OR {r}.job_title IS NOT NULL OR {r}.firm IS NOT NULL "
              "OR {r}.employer_slug IS NOT NULL")
# The words table's columns. The employer page's address (Dec 2 2026) holds the words of every spelling DOL used for
# that employer: "jpmorgan" finds the rows DOL wrote as "JP MORGAN CHASE & CO" through jpmorgan-chase-co.
TEXT_COLUMNS = ("employer", "job_title", "firm", "employer_slug")


# What the words table keeps of a match: the row, and nothing of where in it the word stood. Every search asks for whole
# rows by single words (src/lib/search/plan.ts wordQuery), and with positions and lengths kept too the table was five
# times the size: a common word read 10 MB from the disk, 2.3 s, and 0.3 s once in memory (Dec 30 2026, live). Without
# them a phrase or a column filter is an error, never a wrong answer.
#
# `prefix` keeps the matches of every word's first 2 to 10 letters too. A search matches each word as a beginning
# ("engineer" finds "engineering"), and gathering the words that begin so took 2.1 s for three common ones, asked several
# times a page; kept ready, the same matches come 3 to 20 times faster (Jan 1 2027, three million rows). About 1 GB over
# the two tables.
TEXT_KEEPS = "detail=none, columnsize=0, prefix='2 3 4 5 6 7 8 9 10'"


def text_table_ddl(table: str, name: str | None = None) -> str:
    """The words table itself: FTS5 over the index's own rows (TEXT_COLUMNS), so nothing is stored twice."""
    return (f"CREATE VIRTUAL TABLE IF NOT EXISTS {name or table + '_text'} USING fts5({', '.join(TEXT_COLUMNS)}, "
            f"content='{table}', content_rowid='rowid', {TEXT_KEEPS})")


def made_with(db, name: str, table: str) -> str | None:
    """The statement an index or a table was made with, null when there's none. `table` is written into the read, so it
    goes to the database holding it (table_exists): asked by the name alone it went to the main one, which has none of
    these, and every index was made again on every run (Dec 30 2026: over an hour of the server's disk)."""
    # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
    have = query_rows(db, f"SELECT sql FROM sqlite_master WHERE name = ? AND tbl_name = '{table}'", [name])
    return have[0][0] if have else None


def text_is_current(db, table: str) -> bool:
    """Whether the words table holds TEXT_COLUMNS and keeps what TEXT_KEEPS says."""
    have = [r[1] for r in query_rows(db, f"PRAGMA table_info({table}_text)")]
    return list(have) == list(TEXT_COLUMNS) and TEXT_KEEPS in (made_with(db, f"{table}_text", f"{table}_text") or "")


def text_trigger_ddl(table: str) -> list[str]:
    """The triggers that keep the words table in step with every write. A row with no words is left out of it: the
    'delete' a trigger sends names the exact words a row went in with, and a row that went in with none is never
    deleted."""
    t = f"{table}_text"
    cols = ", ".join(TEXT_COLUMNS)
    put = f"INSERT INTO {t}(rowid, {cols}) SELECT new.rowid, " + ", ".join(f"new.{c}" for c in TEXT_COLUMNS)
    take = f"INSERT INTO {t}({t}, rowid, {cols}) SELECT 'delete', old.rowid, " + ", ".join(f"old.{c}" for c in TEXT_COLUMNS)
    new_has, old_has = _HAS_WORDS.format(r="new"), _HAS_WORDS.format(r="old")
    changed = " OR ".join(f"old.{c} IS NOT new.{c}" for c in TEXT_COLUMNS)
    return [
        f"CREATE TRIGGER IF NOT EXISTS {table}_ai AFTER INSERT ON {table} WHEN {new_has} BEGIN {put}; END",
        f"CREATE TRIGGER IF NOT EXISTS {table}_ad AFTER DELETE ON {table} WHEN {old_has} BEGIN {take}; END",
        f"CREATE TRIGGER IF NOT EXISTS {table}_au AFTER UPDATE ON {table} WHEN {changed} BEGIN "
        f"{take} WHERE {old_has}; {put} WHERE {new_has}; END",
    ]


def text_ddl(table: str) -> list[str]:
    """The words table and its triggers."""
    return [text_table_ddl(table), *text_trigger_ddl(table)]


def rebuild_text(db, table: str, log=print) -> None:
    """An older words table (text_is_current) replaced in one transaction: the new one built and filled beside it, the
    old one and its triggers dropped, the new one renamed into its place, joined into one piece and given new triggers. A
    search reads the old one until the swap; a writer waits for it (the catch-up's next run reads two hours again)."""
    t0 = time.time()
    t, nxt = f"{table}_text", f"{table}_text_next"
    cols = ", ".join(TEXT_COLUMNS)
    run_stmts(db, [
        stmt(f"DROP TABLE IF EXISTS {nxt}"),
        stmt(text_table_ddl(table, nxt)),
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        stmt(f"INSERT INTO {nxt}(rowid, {cols}) SELECT rowid, {cols} FROM {table} WHERE {_HAS_WORDS.format(r=table)}"),
        *(stmt(f"DROP TRIGGER IF EXISTS {table}_{k}") for k in ("ai", "ad", "au")),
        stmt(f"DROP TABLE {t}"),
        stmt(f"ALTER TABLE {nxt} RENAME TO {t}"),
        stmt(f"INSERT INTO {t}({t}) VALUES ('optimize')"),
        *(stmt(sql) for sql in text_trigger_ddl(table)),
    ], per_request=20, one_commit=True)
    log(f"  {time.time() - t0:7.2f} s  {t} rebuilt with {', '.join(TEXT_COLUMNS)} and swapped in")


# Rows the words table is filled with a statement at a time, by row id, so no one statement holds the write lock for
# the whole table.
TEXT_FILL_ROWS = 100_000


def fill_text(db, table: str, log=print) -> None:
    """Fill a new words table from the rows already in the index, a window of row ids at a time."""
    top = int(query_rows(db, f"SELECT MAX(rowid) FROM {table}")[0][0] or 0)
    t0, n = time.time(), 0
    for lo in range(0, top + 1, TEXT_FILL_ROWS):
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        cols = ", ".join(TEXT_COLUMNS)
        db.execute(f"INSERT INTO {table}_text(rowid, {cols}) SELECT rowid, {cols} FROM {table} "
                   f"WHERE rowid >= ? AND rowid < ? AND ({_HAS_WORDS.format(r=table)})",
                   [lo, lo + TEXT_FILL_ROWS])
        n += 1
    log(f"  {time.time() - t0:7.2f} s  {table}_text filled from {table} in {n} windows of {TEXT_FILL_ROWS:,} row ids")


# ---------------------------------------------------------------------------
# The families: which tables one case can be in, aliased to the merge's shapes
# ---------------------------------------------------------------------------

PERM_FILE = ("status, received_date, decision_date, employer_name, employer_slug, job_title, soc_code, state, "
             "worksite_city AS city, wage, NULL AS wage_unit, attorney_name, attorney_slug, visa_class, "
             "COALESCE(citizenship, birth_country) AS country")
FLAG_FILE = ("case_status AS status, received_date, decision_date, employer_name, employer_slug, job_title, soc_code, "
             "worksite_state AS state, worksite_city AS city, wage, wage_unit, attorney_name, attorney_slug, "
             "visa_class, NULL AS country")
FLAG_LIVE = ("current_status AS status, is_final, filing_date, employer_name, employer_slug, job_title, visa_type, "
             "fetched_at")
PERM_LIVE = ("current_status AS status, is_final, filing_date, employer_name, NULL AS employer_slug, job_title, "
             "NULL AS visa_type, fetched_at")
EVENTS = "changed_at, from_status, to_status, to_final"
POSTING = ("employer_name, employer_slug, job_title, soc_code, worksite_state AS state, worksite_city AS city, wage, "
           "wage_unit, submitted_date, visa")
# The H-2B and CW-1 wage requests are decided in DOL's wage request file, and every one of their numbers sorts from
# P-400- on (src/lib/wageRequestRanges.ts, SEASONAL_WAGE_REQUEST_FROM).
SEASONAL_WAGE_REQUEST_FROM = "P-400-"


@dataclasses.dataclass(frozen=True)
class Source:
    role: str               # file | history | live | posting | events | slug | sample | report
    table: str
    select: str
    key: str = "case_number"
    # The source's own share of its table, as a key range folded into each read's bound parameters: a constant
    # condition beside them let the planner pick pwd_cases' partial date index and walk it (a probe took 1.62 s on
    # Dec 1 2026), where two bounds on the key leave it the primary key alone.
    key_from: str = ""
    key_to: str | None = None
    drives: bool = True     # its rows bound a slice (events and slugs only ever add to a case another source has)
    # A condition the database applies to every read, so rows the build would throw away never leave it. Written with a
    # leading "+" on its column, so it's a test on each row the key range reads and never picks an index.
    only: str = ""

    def clip(self, lo: str, hi: str | None) -> tuple[str, str | None] | None:
        """[lo, hi) inside the source's own range, or None when they don't meet."""
        a = max(lo, self.key_from)
        b = hi if self.key_to is None else (self.key_to if hi is None else min(hi, self.key_to))
        return None if b is not None and a >= b else (a, b)

    def holds(self, key: str) -> bool:
        return key >= self.key_from and (self.key_to is None or key < self.key_to)


@dataclasses.dataclass(frozen=True)
class Family:
    name: str
    target: str
    programs: tuple[str, ...]
    sources: tuple[Source, ...]
    target_prefix: str = ""  # the index's case number is the source key with this in front ("report:")
    columns: tuple[str, ...] = COLUMNS  # the target table's columns (the receipts' own: RECEIPT_COLUMNS)
    read_live: tuple[str, ...] = ()  # columns a page reads from the source as it's shown: never compared or written

    @property
    def diff_columns(self) -> tuple[str, ...]:
        return tuple(c for c in self.columns if c != "updated_at" and c not in self.read_live)


def families() -> dict[str, Family]:
    return {
        "perm": Family("perm", MAIN_TABLE, ("perm",), (
            Source("file", "perm_cases", PERM_FILE),
            Source("history", "perm_cases_history", PERM_FILE),
            Source("live", "perm_case_status", PERM_LIVE),
            Source("slug", "perm_live_recent", "employer_slug", drives=False),
            Source("events", "perm_case_events", EVENTS, drives=False),
        )),
        "pwd": Family("pwd", MAIN_TABLE, ("pwd",), (
            Source("file", "pwd_cases", FLAG_FILE, key_to=SEASONAL_WAGE_REQUEST_FROM),
            Source("live", "pwd_case_status", FLAG_LIVE),
            Source("events", "pwd_case_events", EVENTS, drives=False),
        )),
        "seasonal": Family("seasonal", MAIN_TABLE, ("h2a", "h2b", "cw1"), (
            Source("file", "seasonal_cases", FLAG_FILE),
            Source("file", "pwd_cases", FLAG_FILE, key_from=SEASONAL_WAGE_REQUEST_FROM),
            Source("live", "seasonal_case_status", FLAG_LIVE),
            Source("posting", "seasonal_postings", POSTING),
            Source("events", "seasonal_case_events", EVENTS, drives=False),
        )),
        "lca": Family("lca", LCA_TABLE, ("lca",), (
            Source("file", "lca_cases", FLAG_FILE),
            Source("history", "lca_cases_history", FLAG_FILE),
            Source("live", "lca_case_status", FLAG_LIVE),
            Source("events", "lca_case_events", EVENTS, drives=False),
        )),
        "uscis": Family("uscis", RECEIPT_TABLE, ("uscis",), (
            Source("sample", "uscis_sample_cases", ", ".join(receipts.CASE_COLUMNS), key="receipt"),
            Source("events", "uscis_sample_events", ", ".join(receipts.EVENT_COLUMNS), key="receipt", drives=False),
            Source("received", "uscis_sample_history", ", ".join(receipts.HISTORY_COLUMNS), key="receipt",
                   drives=False, only=receipts.RECEIVED.format("+")),
        ), columns=RECEIPT_COLUMNS, read_live=("checked_on",)),
        "report": Family("report", MAIN_TABLE, ("report",), (
            Source("report", "reported_cases", "*", key="case_id"),
        ), target_prefix="report:"),
    }


def with_report_places(db, fam: Family) -> Family:
    """People's reports with where each is handled, once their table holds the columns (`--report-places` adds them)."""
    if fam.name != "report" or not set(REPORT_PLACES) <= table_columns(db, fam.target):
        return fam
    return dataclasses.replace(fam, columns=(*fam.columns, *REPORT_PLACES))


def add_report_places(db, log=print) -> None:
    """The reports' columns on the main table, added empty (no row is rewritten, no index is needed: a search naming one
    reads people's reports alone, on the primary key); the next `--family report` run fills them."""
    missing = [c for c in REPORT_PLACES if c not in table_columns(db, MAIN_TABLE)]
    if missing:
        run_stmts(db, [stmt(f"ALTER TABLE {MAIN_TABLE} ADD COLUMN {c} TEXT") for c in missing], per_request=len(missing),
                  one_commit=True)
    log(f"  {', '.join(missing) or 'nothing'} added; run --family report to fill them")


def table_columns(db, table: str) -> set[str]:
    return {str(r[1]) for r in query_rows(db, f"PRAGMA table_info({table})")}


FAMILY_ORDER = ("perm", "pwd", "seasonal", "lca", "uscis", "report")
# A plain run builds every family but the USCIS sample's receipts, which have a table of their own (RECEIPT_TABLE) and a
# run of their own: `--family uscis`, after the sample's night load (permtracker-uscis search-receipts). Reading its
# 12.5 million rows beside DOL's 13 million would nearly double a whole read of DOL's cases inside its 150-minute limit.
DEFAULT_FAMILIES = tuple(f for f in FAMILY_ORDER if f != "uscis")
RECEIPT = re.compile(r"^[A-Z]{3}\d{10}$")


def family_of(number: str) -> str:
    """The family a case number belongs to, by its shape: a receipt, a report's id, a seasonal form, a wage request
    (P-), an LCA (I-), else PERM (G- and the older A- and C- numbers)."""
    n = number.strip().upper()
    if number.startswith("report:"):
        return "report"
    if RECEIPT.match(n):
        return "uscis"
    if seasonal_program(n):
        return "seasonal"
    if n.startswith("P-"):
        return "pwd"
    if n.startswith("I-"):
        return "lca"
    return "perm"


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------

def next_bound(db, table: str, key: str, lo: str | int, hi: str | None = None, extra: str = "",
               args: tuple = ()) -> str | None:
    """The SLICE_ROWS-th key in [lo, hi), read off the primary key, or None when fewer are left."""
    upper = f" AND {key} < ?" if hi is not None else ""
    # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
    got = query_rows(db, f"SELECT {key} FROM {table} WHERE {extra}{key} >= ?{upper} ORDER BY {key} "
                         f"LIMIT 1 OFFSET {SLICE_ROWS - 1}", [*args, lo] + ([hi] if hi is not None else []))
    return str(got[0][0]) if got else None


def source_bound(db, src: Source, lo: str) -> str | None:
    span = src.clip(lo, None)
    return next_bound(db, src.table, src.key, span[0], span[1]) if span else None


def stored_bound(db, fam: Family, program: str, lo: str) -> str | None:
    """The same for one program's stored rows."""
    if fam.target == RECEIPT_TABLE:
        number = next_bound(db, packed.PACKED, "number", packed.receipt_number(lo))
        return packed.receipt_text(int(number)) if number else None
    key = next_bound(db, fam.target, "case_number", fam.target_prefix + lo, extra="program = ? AND ", args=(program,))
    return key[len(fam.target_prefix):] if key else None


def table_exists(db, name: str) -> bool:
    """Whether a table exists, asked of the database a statement naming it goes to (an LCA name asks the LCA one)."""
    return bool(query_rows(db, f"PRAGMA table_info({name})"))


def slices(db, fam: Family, with_target: bool = True, start: str = "", stop: str | None = None):
    """[lo, hi) key ranges in which no source and no stored program holds more than SLICE_ROWS rows, from `start` to
    `stop` (None: the end); hi None is the last. Each bound is the nearest SLICE_ROWS-th key of any table, so every
    slice moves forward."""
    lo = start
    while True:
        bounds = [source_bound(db, s, lo) for s in fam.sources if s.drives]
        bounds += [stored_bound(db, fam, p, lo) for p in fam.programs if with_target]
        hi = min((b for b in bounds if b is not None), default=None)
        if stop is not None and (hi is None or hi >= stop):
            yield lo, stop
            return
        yield lo, hi
        if hi is None:
            return
        lo = hi


def read_range(db, src: Source, lo: str, hi: str | None) -> list[dict]:
    span = src.clip(lo, hi)
    if span is None:
        return []
    a, b = span
    cond = f"{src.key} >= ?" + (f" AND {src.key} < ?" if b is not None else "") + (f" AND {src.only}" if src.only else "")
    # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
    return query_dicts(db, f"SELECT {src.key} AS _key, {src.select} FROM {src.table} WHERE {cond}",
                       [a] + ([b] if b is not None else []))


def read_keys(db, src: Source, keys: list[str]) -> list[dict]:
    mine = [k for k in keys if src.holds(k)]
    out: list[dict] = []
    for i in range(0, len(mine), DELETE_CHUNK):
        chunk = mine[i:i + DELETE_CHUNK]
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        out += query_dicts(db, f"SELECT {src.key} AS _key, {src.select} FROM {src.table} "
                               f"WHERE {src.key} IN ({','.join('?' * len(chunk))})"
                               + (f" AND {src.only}" if src.only else ""), chunk)
    return out


def stored_key(fam: Family) -> tuple[str, Callable[[str], str | int]]:
    """The column a family's stored rows are found by, and how one of its case numbers is written there."""
    if fam.target == RECEIPT_TABLE:
        return "number", packed.receipt_number
    return "case_number", lambda key: fam.target_prefix + key


def read_stored(db, fam: Family, lo: str = "", hi: str | None = None,
                keys: list[str] | None = None) -> dict[tuple[str, str], dict]:
    """What the index holds for a family's slice, or for the given case numbers."""
    column, written = stored_key(fam)
    if keys is None:
        asked = [(f"{column} >= ?" + (f" AND {column} < ?" if hi is not None else ""),
                  [written(k) for k in (lo, hi) if k is not None])]
    else:
        chunks = (keys[i:i + DELETE_CHUNK] for i in range(0, len(keys), DELETE_CHUNK))
        asked = [(f"{column} IN ({','.join('?' * len(chunk))})", [written(k) for k in chunk]) for chunk in chunks]
    # The receipts' view holds one program, a constant there: naming it would test every row for nothing.
    programs = [(None, [])] if fam.target == RECEIPT_TABLE else [("program = ?", [p]) for p in fam.programs]
    out: dict[tuple[str, str], dict] = {}
    for program, named in programs:
        for cond, args in asked:
            # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
            for r in query_dicts(db, f"SELECT {', '.join(fam.columns)} FROM {fam.target} WHERE "
                                     f"{' AND '.join(c for c in (program, cond) if c)}", [*named, *args]):
                out[(str(r["program"]), str(r["case_number"]))] = r
    return out


def page_maps(db, rows_by_role: dict[str, list[dict]]) -> tuple[dict[str, str], dict[str, str]]:
    """The employer and firm pages for every spelling a slice names, read from the two maps by key."""
    emp = {str(r.get("employer_slug")) for rs in rows_by_role.values() for r in rs if r.get("employer_slug")}
    firm = {str(r.get("attorney_slug")) for rs in rows_by_role.values() for r in rs if r.get("attorney_slug")}

    def lookup(table: str, slugs: set[str]) -> dict[str, str]:
        out: dict[str, str] = {}
        items = sorted(slugs)
        for i in range(0, len(items), DELETE_CHUNK):
            chunk = items[i:i + DELETE_CHUNK]
            # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
            for s, p in query_rows(db, f"SELECT source_slug, page_slug FROM {table} WHERE source_slug IN "
                                       f"({','.join('?' * len(chunk))})", chunk):
                out[str(s)] = str(p)
        return out

    return lookup("employer_page_map", emp), lookup("firm_page_map", firm)


# ---------------------------------------------------------------------------
# Merging a slice
# ---------------------------------------------------------------------------

def build_rows(fam: Family, rows_by_role: dict[str, list[dict]], employer_pages: dict[str, str],
               firm_pages: dict[str, str], watched_from_ms: int, unknown: Counter) -> list[dict]:
    """Every case a slice's driving sources hold, merged to its index row."""
    by_case: dict[str, dict[str, list[dict]]] = defaultdict(lambda: defaultdict(list))
    for role, rows in rows_by_role.items():
        for r in rows:
            by_case[str(r["_key"])][role].append(r)
    driving = {s.role for s in fam.sources if s.drives}
    out: list[dict] = []
    today = today_et().isoformat()
    for key in sorted(by_case):
        got = by_case[key]
        if not any(got.get(role) for role in driving):
            continue
        one = {role: (rs[0] if rs else None) for role, rs in got.items()}
        if fam.name == "report":
            row = report_row(one["report"])
        elif fam.name == "uscis":
            row = receipt_row(key, one.get("sample"), got.get("events", []), got.get("received", []))
        else:
            program = seasonal_program(key) if fam.name == "seasonal" else fam.programs[0]
            if program is None:
                unknown[f"{fam.name}: a number with no seasonal form"] += 1
                continue
            live = one.get("live")
            if live is not None and one.get("slug") and not live.get("employer_slug"):
                live = {**live, "employer_slug": one["slug"].get("employer_slug")}
            row = merge_dol(program, key, file=one.get("file"), history=one.get("history"), live=live,
                            posting=one.get("posting"),
                            seen_final_day=first_final_day(program, got.get("events", []),
                                                           watched_from_ms if program == "perm" else 0),
                            employer_pages=employer_pages, firm_pages=firm_pages)
            if row and row["status"] and not is_known_dol_word(program, row["status"]):
                unknown[f"{program}: {row['status']}"] += 1
        if row is not None:
            out.append(plausible_days(row, today))
    return out


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------

def upsert_stmts(table: str, rows: list[dict], columns: tuple[str, ...]):
    cols = list(columns)
    mark = "(" + ",".join("?" * len(cols)) + ")"
    sets = ", ".join(f"{c} = excluded.{c}" for c in cols if c not in ("program", "case_number"))
    for i in range(0, len(rows), ROWS_PER_STMT):
        chunk = rows[i:i + ROWS_PER_STMT]
        # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
        yield stmt(f"INSERT INTO {table} ({','.join(cols)}) VALUES {','.join([mark] * len(chunk))} "
                   f"ON CONFLICT(program, case_number) DO UPDATE SET {sets}", [r[c] for r in chunk for c in cols])


def delete_stmts(fam: Family, keys: list[tuple[str, str]]):
    if fam.target == RECEIPT_TABLE:
        yield from packed.delete_stmts([n for _, n in keys], DELETE_CHUNK)
        return
    by_program: dict[str, list[str]] = defaultdict(list)
    for p, n in keys:
        by_program[p].append(n)
    for p, numbers in sorted(by_program.items()):
        for i in range(0, len(numbers), DELETE_CHUNK):
            chunk = numbers[i:i + DELETE_CHUNK]
            # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
            yield stmt(f"DELETE FROM {fam.target} WHERE program = ? AND case_number IN ({','.join('?' * len(chunk))})",
                       [p, *chunk])


@dataclasses.dataclass
class Tally:
    built: int = 0
    stored: int = 0
    written: int = 0
    deleted: int = 0
    slices: int = 0
    read_s: float = 0.0
    merge_s: float = 0.0
    write_s: float = 0.0
    refused_deletes: int = 0
    next: str = ""  # where a part read (`limit`) stopped; "" once it reached the end


def diff(built: list[dict], stored: dict[tuple[str, str], dict], now_ms: int,
         columns: tuple[str, ...] = DIFF_COLUMNS) -> tuple[list[dict], list[tuple]]:
    """The rows to write (new or changed, stamped now) and the stored keys no source holds any more. `columns` are the
    target table's compared columns (Family.diff_columns)."""
    changed = []
    keys = set()
    for r in built:
        k = (r["program"], r["case_number"])
        keys.add(k)
        old = stored.get(k)
        if old is None or index_norm(old, columns) != index_norm(r, columns):
            changed.append({**r, "updated_at": now_ms})
    gone = [k for k in stored if k not in keys]
    return changed, gone


def receipt_words(db) -> packed.Words:
    """The numbers the receipts' words have, a new table's first ones given (scripts/data/receipt_words.json)."""
    words = packed.Words.read(db)
    first = [s for name, listed in FIRST_WORDS.items() if not words.ids[name] for s in words.seed(name, listed)]
    if first:
        run_stmts(db, first, per_request=len(first), one_commit=True)
    return words


def write(db, fam: Family, rows: list[dict], tally: Tally, pause: float) -> None:
    if not rows:
        return
    t = time.time()
    stmts = (packed.upsert_stmts(rows, receipt_words(db), ROWS_PER_STMT) if fam.target == RECEIPT_TABLE
             else upsert_stmts(fam.target, rows, fam.columns))
    run_stmts(db, stmts, per_request=STMTS_PER_REQUEST, one_commit=True)
    tally.written += len(rows)
    tally.write_s += time.time() - t
    if pause:
        time.sleep(pause)


# ---------------------------------------------------------------------------
# Runs
# ---------------------------------------------------------------------------

def ensure_tables(db) -> None:
    db.execute(table_ddl(MAIN_TABLE))
    db.execute(table_ddl(LCA_TABLE))
    for sql in packed.schema_ddl():
        db.execute(sql)
    for table in (MAIN_TABLE, LCA_TABLE):
        for sql in moves_ddl(table):
            db.execute(sql)


# "Changed from" and "changed to" (Dec 2 2026): each move DOL's live record logged, copied into the index beside the
# cases, so a search can ask for cases that moved from one status to another within any days. Each table's program
# (a seasonal number's by its form code) and the half of the index its cases are in.
MOVE_SOURCES: tuple[tuple[str, str | None, str], ...] = (
    ("perm_case_events", "perm", MAIN_TABLE),
    ("pwd_case_events", "pwd", MAIN_TABLE),
    ("seasonal_case_events", None, MAIN_TABLE),
    ("lca_case_events", "lca", LCA_TABLE),
)
MOVE_COLUMNS = ("program", "case_number", "changed_at", "day", "from_status", "to_status")


def moves_ddl(table: str) -> list[str]:
    """The moves table and its three ways in: where a case went, where it came from, and the day. Small (about 330,000
    rows on Dec 2 2026), so made with the tables, never left for the night."""
    return [
        f"CREATE TABLE IF NOT EXISTS {table}_moves (program TEXT NOT NULL, case_number TEXT NOT NULL, "
        "changed_at INTEGER NOT NULL, day TEXT NOT NULL, from_status TEXT NOT NULL, to_status TEXT NOT NULL, "
        "PRIMARY KEY (program, case_number, changed_at)) WITHOUT ROWID",
        f"CREATE INDEX IF NOT EXISTS {table}_moves_to ON {table}_moves (to_status, day)",
        f"CREATE INDEX IF NOT EXISTS {table}_moves_from ON {table}_moves (from_status, day)",
        f"CREATE INDEX IF NOT EXISTS {table}_moves_day ON {table}_moves (day)",
    ]


def eastern_day(ms: int) -> str:
    """The Eastern day a moment in epoch milliseconds falls on (the server's clock is UTC)."""
    return today_et(dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)).isoformat()


def sync_moves(db, since_ms: int, watched_from_ms: int) -> int:
    """Copy each move logged at or after `since_ms` into its half of the index, and return how many were new. Never one
    from before `watched_from_ms` (the Aug 28 and 29 catch-up only says where cases stood), nor a first sighting, which
    has no status before it. Keyed by case and moment, so a repeat copies nothing twice. A table that can't be read
    raises: a failed read is never "nothing moved"."""
    floor = max(since_ms, watched_from_ms)
    before = {t: int(query_rows(db, f"SELECT COUNT(*) FROM {t}_moves")[0][0]) for t in (MAIN_TABLE, LCA_TABLE)}
    for source, program, table in MOVE_SOURCES:
        last = 0
        while True:
            got = query_rows(db, f"SELECT rowid, case_number, changed_at, from_status, to_status FROM {source} "
                                 "WHERE rowid > ? AND changed_at >= ? ORDER BY rowid LIMIT ?", [last, floor, SLICE_ROWS])
            if not got:
                break
            last = int(got[-1][0])
            rows = []
            for _rid, number, at, came, went in got:
                if not came or not went:
                    continue
                prog = program or seasonal_program(number)
                if prog:
                    rows.append((prog, number, int(at), eastern_day(int(at)), came, went))
            stmts = [stmt(f"INSERT OR IGNORE INTO {table}_moves ({', '.join(MOVE_COLUMNS)}) VALUES "
                          + ", ".join(["(?, ?, ?, ?, ?, ?)"] * len(chunk)), [v for r in chunk for v in r])
                     for chunk in (rows[i:i + ROWS_PER_STMT] for i in range(0, len(rows), ROWS_PER_STMT))]
            if stmts:
                run_stmts(db, stmts, per_request=STMTS_PER_REQUEST, one_commit=True)
            if len(got) < SLICE_ROWS:
                break
    return sum(int(query_rows(db, f"SELECT COUNT(*) FROM {t}_moves")[0][0]) - n for t, n in before.items())


def check_room(db) -> None:
    """Stop a part that adds gigabytes to the search's own file before the disk is short (lib_local_db.MIN_FREE_BYTES).
    What's written stays, and the next run goes on from there."""
    path = getattr(db, "search_path", None)
    if path and (short := room(path)):
        raise RuntimeError(short)


def run_family(db, fam: Family, *, dry_run: bool, force: bool, watched_from_ms: int, pause: float,
               unknown: Counter, start: str = "", stop: str | None = None, limit: int | None = None,
               log=print) -> Tally:
    tally = Tally()
    gone_all: list[tuple] = []
    # A dry run before the first build finds no index to compare with, and makes none.
    has_target = table_exists(db, fam.target)
    for lo, hi in slices(db, fam, with_target=has_target, start=start, stop=stop):
        tally.slices += 1
        t = time.time()
        rows_by_role: dict[str, list[dict]] = defaultdict(list)
        for src in fam.sources:
            rows_by_role[src.role] += read_range(db, src, lo, hi)
        stored = read_stored(db, fam, lo, hi) if has_target else {}
        emp, firm = page_maps(db, rows_by_role) if fam.name not in ("uscis", "report") else ({}, {})
        tally.read_s += time.time() - t
        t = time.time()
        built = build_rows(fam, rows_by_role, emp, firm, watched_from_ms, unknown)
        changed, gone = diff(built, stored, int(time.time() * 1000), fam.diff_columns)
        tally.merge_s += time.time() - t
        tally.built += len(built)
        tally.stored += len(stored)
        gone_all += gone
        if not dry_run:
            if changed and fam.target == RECEIPT_TABLE:
                check_room(db)
            write(db, fam, changed, tally, pause)
        else:
            tally.written += len(changed)
        if tally.slices % 50 == 0:
            log(f"  {fam.name}: {tally.slices} slices, {tally.built:,} built, {tally.written:,} to write, at {hi}")
        if tally.slices == limit and hi is not None:
            tally.next = hi
            break
    finish_deletes(db, fam, gone_all, tally, dry_run=dry_run, force=force)
    return tally


def finish_deletes(db, fam: Family, gone: list[tuple], tally: Tally, *, dry_run: bool, force: bool) -> None:
    """Delete the rows no source holds, unless that's more than KEEP_SHARE of what the family held."""
    if not gone:
        return
    if tally.stored and len(gone) > KEEP_SHARE * tally.stored and not force:
        tally.refused_deletes = len(gone)
        return
    if not dry_run:
        t = time.time()
        run_stmts(db, delete_stmts(fam, gone), per_request=STMTS_PER_REQUEST, one_commit=True)
        tally.write_s += time.time() - t
    tally.deleted = len(gone)


def run_cases(db, numbers: list[str], *, dry_run: bool, watched_from_ms: int, unknown: Counter) -> dict[str, Tally]:
    """Rebuild only the given case numbers (a sweep's moves): each read by key, merged, compared, written or deleted."""
    fams = families()
    by_family: dict[str, list[str]] = defaultdict(list)
    for n in numbers:
        n = n.strip()
        if n:
            by_family[family_of(n)].append(n if n.startswith("report:") else n.upper())
    out: dict[str, Tally] = {}
    for name, keys in sorted(by_family.items()):
        fam = with_report_places(db, fams[name])
        tally = Tally()
        src_keys = [k[len(fam.target_prefix):] if fam.target_prefix and k.startswith(fam.target_prefix) else k
                    for k in keys]
        t = time.time()
        rows_by_role: dict[str, list[dict]] = defaultdict(list)
        for src in fam.sources:
            rows_by_role[src.role] += read_keys(db, src, src_keys)
        stored = read_stored(db, fam, keys=src_keys) if table_exists(db, fam.target) else {}
        emp, firm = page_maps(db, rows_by_role) if name not in ("uscis", "report") else ({}, {})
        tally.read_s = time.time() - t
        built = build_rows(fam, rows_by_role, emp, firm, watched_from_ms, unknown)
        changed, gone = diff(built, stored, int(time.time() * 1000), fam.diff_columns)
        tally.built, tally.stored = len(built), len(stored)
        if dry_run:
            tally.written, tally.deleted = len(changed), len(gone)
        else:
            write(db, fam, changed, tally, 0)
            if gone:
                run_stmts(db, delete_stmts(fam, gone), per_request=STMTS_PER_REQUEST, one_commit=True)
                tally.deleted = len(gone)
        out[name] = tally
    return out


# What each table's cases are counted by, beside the count itself. Program and status group answer the opening search;
# the visa class answers the PERM wage requests, the most asked question after a name (Dec 27 2026: 2,091 times in three
# and a half days, up to 1.8 s each); a receipt's form and received month answer the receipts' filters. A few thousand
# rows each, so any sum over them is a few milliseconds.
COUNTED_BY: dict[str, tuple[str, ...]] = {
    MAIN_TABLE: ("program", "status_group", "visa_class", "country"),
    LCA_TABLE: ("program", "status_group", "visa_class"),
    RECEIPT_TABLE: ("program", "status_group", "form", "filed_on", "center"),
}
COUNT_TRIGGERS = ("cnt_ai", "cnt_ad", "cnt_au")


def tally_values(table: str, by: tuple[str, ...], row: str) -> str:
    """A row's own value of each column a tally counts by; one it doesn't have counts as '', since a key can't match a null."""
    return ", ".join(f"COALESCE({column_of(table, c, row)}, '')" for c in by)


def counts_ddl(table: str) -> list[str]:
    """The table's cases counted by COUNTED_BY, kept exact by three triggers (Dec 2 2026: the opening search counted
    all 13 million rows, 8 s on the Mac). Each count changes in the same commit as the case it counts, so it can't
    disagree with the list beside it. Writes are UPSERTs, so an update fires the update trigger."""
    by = COUNTED_BY[table]
    key = ", ".join(by)
    up = (f"INSERT INTO {table}_counts ({key}, n) VALUES ({tally_values(table, by, 'new')}, 1) "
          f"ON CONFLICT({key}) DO UPDATE SET n = n + 1")
    down = f"UPDATE {table}_counts SET n = n - 1 WHERE ({key}) = ({tally_values(table, by, 'old')})"
    return tally_triggers(table, COUNT_TRIGGERS, by, up, down)


def tally_triggers(table: str, names: tuple[str, ...], read: tuple[str, ...], up: str, down: str) -> list[str]:
    """A tally's three triggers: a case counted in when it's written, out when it goes, and both when a write changes one
    of the columns it's counted by (`read`)."""
    on_insert, on_delete, on_update = (f"{table}_{t}" for t in names)
    rows, stored = stored_in(table), sources_of(table, read)
    moved = " OR ".join(f"old.{c} IS NOT new.{c}" for c in stored)
    return [
        f"CREATE TRIGGER IF NOT EXISTS {on_insert} AFTER INSERT ON {rows} BEGIN {up}; END",
        f"CREATE TRIGGER IF NOT EXISTS {on_delete} AFTER DELETE ON {rows} BEGIN {down}; END",
        f"CREATE TRIGGER IF NOT EXISTS {on_update} AFTER UPDATE OF {', '.join(stored)} ON {rows} "
        f"WHEN {moved} BEGIN {down}; {up}; END",
    ]


def counts_table_ddl(table: str) -> str:
    by = COUNTED_BY[table]
    return (f"CREATE TABLE {table}_counts ({', '.join(f'{c} TEXT NOT NULL' for c in by)}, n INTEGER NOT NULL, "
            f"PRIMARY KEY ({', '.join(by)}))")


def build_counts(db, table: str, log=print) -> None:
    """Make, fill and connect the counts table in one transaction, so no write lands between the count and its
    triggers. One that already counts by COUNTED_BY is left alone; one that counts by fewer columns is replaced in the
    same transaction, so a search reads the old one until the new one is whole."""
    by = COUNTED_BY[table]
    if set(by) <= table_columns(db, f"{table}_counts"):
        return
    t = time.time()
    run_stmts(db, [*(stmt(f"DROP TRIGGER IF EXISTS {table}_{name}") for name in COUNT_TRIGGERS),
                   stmt(f"DROP TABLE IF EXISTS {table}_counts"),
                   stmt(counts_table_ddl(table)),
                   stmt(f"INSERT INTO {table}_counts ({', '.join(by)}, n) SELECT {tally_values(table, by, stored_in(table))}, COUNT(*) "
                        f"FROM {stored_in(table)} GROUP BY {', '.join(str(i + 1) for i in range(len(by)))}"),
                   *(stmt(s) for s in counts_ddl(table))], per_request=20, one_commit=True)
    log(f"  {time.time() - t:7.2f} s  {table}_counts made, filled and connected")


def slim_values(table: str, row: str) -> dict[str, str]:
    """Each slim column and what fills it from a case's row (`row`: its table's name, or a trigger's new): the program
    and status group as SEARCH_CODES' numbers, each date as its day number, the occupation's digits as one number, the
    agency's own status as its number in `<table>_statuses`, the yearly wage as the case holds it, and the worker's
    country, which no LCA has."""
    def coded(column: str) -> str:
        return f"CASE {row}.{column} " + " ".join(f"WHEN '{w}' THEN {n}" for w, n in SEARCH_CODES[column].items()) + " END"
    return {
        "program": coded("program"),
        "status_group": coded("status_group"),
        "filed": f"unixepoch({row}.filed_on) / 86400",
        "decided": f"unixepoch({row}.decided_on) / 86400",
        "state": f"{row}.state",
        "soc": f"CAST(replace({row}.soc_group, '-', '') AS INTEGER)",
        "visa_class": f"{row}.visa_class",
        "status": f"(SELECT id FROM {table}_statuses WHERE status = {row}.status)",
        "wage": f"{row}.wage_yearly",
        **({"country": f"{row}.country"} if table == MAIN_TABLE else {}),
    }


# The slim columns that aren't whole numbers.
SLIM_TYPES = {"state": "TEXT", "visa_class": "TEXT", "country": "TEXT", "wage": "REAL"}
# The case columns the slim table is made from: a write that changes none of them leaves it alone.
SLIM_SOURCES = ("program", "status_group", "filed_on", "decided_on", "state", "soc_group", "visa_class", "country", "status", "wage_yearly")
SLIM_TRIGGERS = ("slim_ai", "slim_ad", "slim_au")


def slim_ddl(table: str) -> list[str]:
    """The three triggers that keep the slim table in step with every write."""
    new = slim_values(table, "new")
    # A status no case had before gets its number first. Not an OR IGNORE, for the same reason as below.
    name = (f"INSERT INTO {table}_statuses (status) SELECT new.status WHERE new.status IS NOT NULL "
            f"AND NOT EXISTS (SELECT 1 FROM {table}_statuses WHERE status = new.status)")
    # A plain UPDATE: the index writes UPSERTs, whose own conflict rule overrides an OR REPLACE inside a trigger.
    put = f"INSERT INTO {table}_slim (id, {', '.join(new)}) VALUES (new.rowid, {', '.join(new.values())})"
    move = f"UPDATE {table}_slim SET {', '.join(f'{c} = {v}' for c, v in new.items())} WHERE id = new.rowid"
    take = f"DELETE FROM {table}_slim WHERE id = old.rowid"
    changed = " OR ".join(f"old.{c} IS NOT new.{c}" for c in SLIM_SOURCES)
    return [
        f"CREATE TRIGGER IF NOT EXISTS {table}_slim_ai AFTER INSERT ON {table} BEGIN {name}; {put}; END",
        f"CREATE TRIGGER IF NOT EXISTS {table}_slim_ad AFTER DELETE ON {table} BEGIN {take}; END",
        f"CREATE TRIGGER IF NOT EXISTS {table}_slim_au AFTER UPDATE OF {', '.join(SLIM_SOURCES)} ON {table} "
        f"WHEN {changed} BEGIN {name}; {move}; END",
    ]


def build_slim(db, table: str, log=print) -> None:
    """Make, fill and connect the slim table (Dec 27 2026): what a search of words filters, counts and orders by, held
    by row id in about 30 bytes a case, where the case itself is about 270. A word's matches are row ids, so reading
    their program, status and dates from the cases opened one place in a 13 GB table for each (a year of "software" in
    PERM: 7.5 s for the page and 12.1 s for its count, 0.35 and 0.5 s from here). In one transaction, so no write lands
    between the fill and its triggers; one that holds every column is left alone, one that holds fewer is replaced."""
    values = slim_values(table, table)
    if set(values) <= table_columns(db, f"{table}_slim"):
        return
    t = time.time()
    columns = ", ".join(f"{c} {SLIM_TYPES.get(c, 'INTEGER')}" for c in values)
    run_stmts(db, [*(stmt(f"DROP TRIGGER IF EXISTS {table}_{name}") for name in SLIM_TRIGGERS),
                   stmt(f"DROP TABLE IF EXISTS {table}_slim"), stmt(f"DROP TABLE IF EXISTS {table}_statuses"),
                   stmt(f"CREATE TABLE {table}_statuses (id INTEGER PRIMARY KEY, status TEXT NOT NULL UNIQUE)"),
                   stmt(f"INSERT INTO {table}_statuses (status) SELECT DISTINCT status FROM {table} WHERE status IS NOT NULL"),
                   stmt(f"CREATE TABLE {table}_slim (id INTEGER PRIMARY KEY, {columns})"),
                   stmt(f"INSERT INTO {table}_slim (id, {', '.join(values)}) SELECT rowid, {', '.join(values.values())} "
                        f"FROM {table} ORDER BY rowid"),
                   *(stmt(s) for s in slim_ddl(table))], per_request=20, one_commit=True)
    log(f"  {time.time() - t:7.2f} s  {table}_slim made, filled and connected")


# Indexes a later one replaced (Dec 2 2026): dropped once their replacements exist.
RETIRED_INDEXES = ("filed", "decided", "soc_prog_grp", "visa_prog_grp")


# The two days a chart counts by: the filing day and the decision day.
DAILY_LENSES = (("filed", "filed_on"), ("decided", "decided_on"))
DAILY_TRIGGERS = ("day_ai", "day_ad", "day_au")


def daily_by(table: str) -> tuple[str, ...]:
    """What a day's cases are counted by: the program and status group, and a DOL case's visa class (Dec 27 2026: the
    PERM wage requests of a range, up to 12.6 s through the cases)."""
    return ("program", "status_group") if table == RECEIPT_TABLE else ("program", "status_group", "visa_class")


def daily_ddl(table: str) -> list[str]:
    """The table's cases counted by filing or decision day and daily_by, kept exact by three triggers (Dec 2 2026: the
    step pages chart a program by day, week, month, quarter or year from these few thousand rows). Each write is an
    UPSERT, so an update fires the update trigger."""
    by = daily_by(table)
    key = f"lens, day, {', '.join(by)}"

    def up(lens: str, col: str) -> str:
        day = column_of(table, col, "new")
        return (f"INSERT INTO {table}_daily ({key}, n) SELECT '{lens}', {day}, {tally_values(table, by, 'new')}, 1 "
                f"WHERE {day} IS NOT NULL ON CONFLICT({key}) DO UPDATE SET n = n + 1")

    def down(lens: str, col: str) -> str:
        return (f"UPDATE {table}_daily SET n = n - 1 WHERE lens = '{lens}' AND day = {column_of(table, col, 'old')} "
                f"AND ({', '.join(by)}) = ({tally_values(table, by, 'old')})")
    ups = "; ".join(up(lens, col) for lens, col in DAILY_LENSES)
    downs = "; ".join(down(lens, col) for lens, col in DAILY_LENSES)
    return tally_triggers(table, DAILY_TRIGGERS, (*by, *(col for _, col in DAILY_LENSES)), ups, downs)


def daily_table_ddl(table: str) -> str:
    by = daily_by(table)
    return (f"CREATE TABLE {table}_daily (lens TEXT NOT NULL, day TEXT NOT NULL, {', '.join(f'{c} TEXT NOT NULL' for c in by)}, "
            f"n INTEGER NOT NULL, PRIMARY KEY (program, lens, day, {', '.join(c for c in by if c != 'program')})) WITHOUT ROWID")


def build_daily(db, table: str, log=print) -> None:
    """Make, fill and connect the daily table, as build_counts does its own: in one transaction, a table that counts by
    fewer columns replaced in it, one that already counts by daily_by left alone."""
    by = daily_by(table)
    if set(by) <= table_columns(db, f"{table}_daily"):
        return
    t = time.time()
    rows = stored_in(table)
    days = [(lens, column_of(table, col, rows)) for lens, col in DAILY_LENSES]
    fills = [stmt(f"INSERT INTO {table}_daily (lens, day, {', '.join(by)}, n) SELECT '{lens}', {day}, "
                  f"{tally_values(table, by, rows)}, COUNT(*) FROM {rows} WHERE {day} IS NOT NULL "
                  f"GROUP BY {', '.join(str(i + 2) for i in range(len(by) + 1))}")
             for lens, day in days]
    run_stmts(db, [*(stmt(f"DROP TRIGGER IF EXISTS {table}_{name}") for name in DAILY_TRIGGERS),
                   stmt(f"DROP TABLE IF EXISTS {table}_daily"),
                   stmt(daily_table_ddl(table)),
                   *fills, *(stmt(s) for s in daily_ddl(table))], per_request=20, one_commit=True)
    log(f"  {time.time() - t:7.2f} s  {table}_daily made, filled and connected")


def index_name(sql: str) -> str:
    """The index a `CREATE INDEX IF NOT EXISTS <name> ON …` makes."""
    return sql.split(" EXISTS ", 1)[1].split(" ON ", 1)[0]


def make_index(db, sql: str) -> None:
    """Make an index, or make it again in one commit when its columns have changed since: a reader has the old one until
    the new one is whole."""
    name = index_name(sql)
    if made_with(db, name, sql.split(" ON ", 1)[1].split(" (", 1)[0]) == sql.replace(" IF NOT EXISTS", "", 1):
        return
    run_stmts(db, [stmt(f"DROP INDEX IF EXISTS {name}"), stmt(sql)], one_commit=True)


def build_index(db, name: str, log=print) -> bool:
    """One of the contract's indexes by its full name, with the planner's statistics for it, and nothing else. False
    when no index has that name. For the night, as build_indexes is."""
    ddl = {index_name(sql): sql
           for sql in [*index_ddl(MAIN_TABLE), *index_ddl(LCA_TABLE), *receipt_index_ddl()]}
    if name not in ddl:
        return False
    # Without its own statistics SQLite guesses a new index is narrow, and could pick it for searches it doesn't suit.
    for sql, run in ((ddl[name], make_index), (f"ANALYZE {name}", lambda d, s: d.execute(s))):
        t = time.time()
        run(db, sql)
        log(f"  {time.time() - t:7.2f} s  {sql[:110]}")
    return True


def build_indexes(db, log=print) -> None:
    """The contract's indexes, the words table and the counts table, one statement at a time, each one's time
    printed. For the night: an index over a big table holds the write lock while it builds."""
    def make(sql: str) -> None:
        check_room(db)
        t = time.time()
        if sql.startswith("CREATE INDEX"):
            make_index(db, sql)
        else:
            db.execute(sql)
        log(f"  {time.time() - t:7.2f} s  {sql[:110]}")
    for table in (MAIN_TABLE, LCA_TABLE):
        had_text = table_exists(db, f"{table}_text")
        if had_text and not text_is_current(db, table):
            rebuild_text(db, table, log)
        for sql in index_ddl(table) + text_ddl(table):
            make(sql)
        for name in RETIRED_INDEXES:
            db.execute(f"DROP INDEX IF EXISTS {table}_{name}")
        if not had_text:
            # The words table was just made over rows already loaded: fill it once from them.
            fill_text(db, table, log)
        build_counts(db, table, log)
        build_daily(db, table, log)
        build_slim(db, table, log)
        # The planner's statistics for this table (a sample of each index where the connection sets analysis_limit,
        # as lib_local_db.open_search_file does): its plans were measured with them (Dec 2 2026).
        make(f"ANALYZE {table}")
    # The receipts' table (Dec 9 2026): its indexes, its counts and daily counts, no words table (a receipt has none).
    for sql in receipt_index_ddl():
        make(sql)
    build_counts(db, RECEIPT_TABLE, log)
    build_daily(db, RECEIPT_TABLE, log)
    make(f"ANALYZE {packed.PACKED}")


# Where DOL's live record writes each move, a first sighting included, per family (changed_at in milliseconds). A
# DOL file's load changes cases without a move here; the load says so (lib_search_changes.py).
CHANGE_TABLES = ("perm_case_events", "pwd_case_events", "seasonal_case_events", "lca_case_events")


# A case DOL's live record first shows logs no move (Dec 2 2026: 226 PERM cases filed that day weren't in the index
# hours later), so the catch-up also reads each live table's numbers of its last RECENT_DAYS filing days (a DOL number
# carries its filing day: G-100-26336-... is Dec 2 2026) and keeps those seen in its window. fetched_at is milliseconds
# in every one; it has no index, but a few days of numbers by the primary key is a few thousand rows.
LIVE_TABLES = ("perm_case_status", "pwd_case_status", "seasonal_case_status", "lca_case_status")
RECENT_DAYS = 3
_DAY_CODED = re.compile(r"^(.*?-)\d{5}-\d+$")


def day_code(day: dt.date) -> str:
    """A DOL number's filing-day code: the year's last two digits and the day of the year (Dec 2 2026 is 26336)."""
    return f"{day.year % 100:02d}{day.timetuple().tm_yday:03d}"


def number_prefixes(db, table: str) -> list[str]:
    """The prefixes before a filing-day code in `table` ("G-100-", "P-203-"), found by stepping the primary key from
    one prefix past the next: a seek each, never a scan."""
    out: list[str] = []
    after = ""
    for _ in range(200):
        got = query_rows(db, f"SELECT MIN(case_number) FROM {table} WHERE case_number > ?", [after])
        number = got[0][0] if got else None
        if not number:
            break
        m = _DAY_CODED.match(str(number))
        if m:
            out.append(m.group(1))
            after = m.group(1) + "~"   # past every number with that prefix
        else:
            after = str(number)
    return out


def first_seen_since(db, since_ms: int, today: dt.date, days: int = RECENT_DAYS) -> list[str]:
    """The numbers of the last `days` filing days each live table first showed, or changed, at or after
    `since_ms`. A table that can't be read raises: a failed read is never "nothing new"."""
    start = day_code(today - dt.timedelta(days=days))
    out: set[str] = set()
    for table in LIVE_TABLES:
        for prefix in number_prefixes(db, table):
            out.update(str(r[0]) for r in query_rows(
                db, f"SELECT case_number FROM {table} WHERE case_number >= ? AND case_number < ? AND fetched_at >= ?",
                [prefix + start, prefix + "~", since_ms]))
    return sorted(out)


def changed_since(db, since_ms: int) -> list[str]:
    """Every case one of CHANGE_TABLES moved at or after `since_ms`. A table that can't be read raises: a failed
    read is never 'nothing moved'."""
    out: set[str] = set()
    for table in CHANGE_TABLES:
        out.update(r[0] for r in query_rows(db, f"SELECT DISTINCT case_number FROM {table} WHERE changed_at >= ?",
                                            [since_ms]))
    return sorted(out)


# ---------------------------------------------------------------------------
# The night run
# ---------------------------------------------------------------------------

STATE_KEY = "search_nightly_state"
ROTATION_NIGHTS = 13
FULL_START_BEFORE = 4           # Eastern hour; the longest whole read takes about 70 minutes
DAY_WORK_FROM = 5               # Eastern hour; the 4:10 AM sweep's page moves are written by then
LOOKBACK_DAYS = 60              # filing days read for numbers a sweep found late
OVERLAP_MS = 2 * 3600 * 1000
FIRST_WINDOW_MS = 36 * 3600 * 1000
MOVED_SLUGS_MAX = 20_000        # more than this and every DOL family is read whole instead
DOL_FAMILIES = ("perm", "pwd", "seasonal", "lca")
# A change to how a row is made reaches every row only by reading every row.
RULE_FILES = ("lib_case_index.py", "lib_wage.py", "lib_status_groups.py", "data/pay_periods.json")
# The receipts' night run (--nightly --family uscis): the ones lib_receipt_changes holds, and its share of all of them.
RECEIPT_STATE_KEY = "search_receipts_state"
RECEIPT_RULE_FILES = ("lib_case_index.py", "lib_status_groups.py", "lib_packed_receipts.py")
RECEIPT_BATCH = 5000            # some hundred thousand are said a day (Dec 30 2026)
WHOLE_CHUNK_SLICES = 200        # how often a whole read of the receipts saves where it is
RECEIPT_WHOLE_BUDGET_S = 120 * 60  # inside the unit's 150 minutes; the next night goes on from there


def rules_hash(files: tuple[str, ...] = RULE_FILES) -> str:
    here = pathlib.Path(__file__).resolve().parent
    return hashlib.sha256(b"".join((here / f).read_bytes() for f in files)).hexdigest()[:16]


def rules_applied(db, log=print) -> int:
    """Record the current rules in both night documents without reading a row, for a change whose rows were already
    rewritten with --cases-file: the next night then reads only what moved, instead of every row."""
    wanted = ((STATE_KEY, rules_hash()), (RECEIPT_STATE_KEY, rules_hash(RECEIPT_RULE_FILES)))
    states = {key: read_doc(db, key) for key, _ in wanted}
    missing = [key for key, state in states.items() if state is None]
    if missing:
        log(f"no state document at {', '.join(missing)}: nothing recorded")
        return 2
    for key, new in wanted:
        log(f"{key}: {states[key].get('rules')} -> {new}")
        write_doc(db, key, {**states[key], "rules": new})
    return 0


def eastern_hour() -> int:
    return dt.datetime.now(ET).hour


def cases_under(db, column: str, slugs: list[str]) -> list[str]:
    """The index's cases now filed under these page slugs (the emp_filed and firm_decided indexes)."""
    out: list[str] = []
    for table in (MAIN_TABLE, LCA_TABLE):
        for i in range(0, len(slugs), DELETE_CHUNK):
            chunk = slugs[i:i + DELETE_CHUNK]
            # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
            out += [str(r[0]) for r in query_rows(
                db, f"SELECT case_number FROM {table} WHERE {column} IN ({','.join('?' * len(chunk))})", chunk)]
    return out


def add_tallies(into: dict[str, Tally], more: dict[str, Tally]) -> None:
    for name, t in more.items():
        base = into.setdefault(name, Tally())
        for f in dataclasses.fields(Tally):
            if f.name != "next":
                setattr(base, f.name, getattr(base, f.name) + getattr(t, f.name))


def next_part(state: dict, name: str, read: Callable[..., Tally], limit: int) -> Tally:
    """The next `limit` slices of a family from where its lap stands; a lap that ends sets how many slices it took."""
    t = read(name, start=state["cursor"].get(name, ""), limit=limit)
    state["lap"][name] = state["lap"].get(name, 0) + t.slices
    state["cursor"][name] = t.next
    if not t.next:
        state["slices"][name], state["lap"][name] = state["lap"][name], 0
    return t


def nights_share(state: dict, name: str) -> int:
    return math.ceil(state["slices"][name] / ROTATION_NIGHTS)


def run_receipts_nightly(db, *, watched_from_ms: int, unknown: Counter, pause: float, force: bool = False,
                         log=print) -> tuple[dict[str, Tally], str]:
    """The receipts said to have changed, by key in bounded batches, then this night's share of all of them, so anything
    missed is caught within ROTATION_NIGHTS. A changed rule file reads all of them, over as many nights as it takes.
    Answers its tallies, and what's left for the next night in words."""
    began, started = time.monotonic(), int(time.time() * 1000)
    state = read_doc(db, RECEIPT_STATE_KEY) or {}
    for part in ("cursor", "slices", "lap"):
        state.setdefault(part, {})
    if state.get("rules") != rules_hash(RECEIPT_RULE_FILES):
        state.update(rules=rules_hash(RECEIPT_RULE_FILES), whole=True, cursor={}, lap={})
    check_room(db)
    fam = families()["uscis"]
    tallies: dict[str, Tally] = {}
    after, told, left = "", 0, ""
    while batch := receipts.waiting(db, started, after, RECEIPT_BATCH):
        add_tallies(tallies, run_cases(db, [r for r, _ in batch], dry_run=False, watched_from_ms=watched_from_ms,
                                       unknown=unknown))
        receipts.read_done(db, batch)
        after, told = batch[-1][0], told + len(batch)
        time.sleep(pause)
    log(f"uscis: {told:,} said to have changed, read by key")

    def read(name: str, **part) -> Tally:
        t = run_family(db, fam, dry_run=False, force=force, watched_from_ms=watched_from_ms, pause=pause,
                       unknown=unknown, log=log, **part)
        add_tallies(tallies, {name: t})
        log(f"{name}: {t.built:,} built, {t.written:,} written, {t.deleted:,} deleted in {t.slices} slices")
        return t

    if state.get("whole"):
        while next_part(state, "uscis", read, WHOLE_CHUNK_SLICES).next:
            write_doc(db, RECEIPT_STATE_KEY, state)
            if time.monotonic() - began > RECEIPT_WHOLE_BUDGET_S:
                left = f"stopped at its {RECEIPT_WHOLE_BUDGET_S // 60} minutes, the whole read goes on the next night"
                break
        else:
            state["whole"] = False
    else:
        next_part(state, "uscis", read, nights_share(state, "uscis"))
    write_doc(db, RECEIPT_STATE_KEY, state)
    return tallies, left


def run_nightly(db, *, watched_from_ms: int, unknown: Counter, pause: float, force: bool = False,
                log=print) -> tuple[dict[str, Tally], int] | None:
    """What could have changed since the last day's run (the module's docstring). None when the day's run is done and
    no whole read is waiting."""
    started = int(time.time() * 1000)
    today = today_et()
    state = read_doc(db, STATE_KEY) or {}
    cursor, per_lap, lap = state.setdefault("cursor", {}), state.setdefault("slices", {}), state.setdefault("lap", {})
    if state.get("rules") != rules_hash():
        state["rules"], state["due"] = rules_hash(), list(DOL_FAMILIES)
    news = said.waiting(db, started)
    slugs = {"employer_slug": news.get("employer", []), "firm_slug": news.get("firm", [])}
    due = set(state.get("due", [])) | set(news.get("file", []))
    if sum(map(len, slugs.values())) > MOVED_SLUGS_MAX:
        due |= set(DOL_FAMILIES)
    daily = state.get("day") != today.isoformat() and eastern_hour() >= DAY_WORK_FROM
    fams = families()
    tallies: dict[str, Tally] = {}

    def whole(name: str, **part) -> Tally:
        t = run_family(db, fams[name], dry_run=False, force=force, watched_from_ms=watched_from_ms, pause=pause,
                       unknown=unknown, log=log, **part)
        add_tallies(tallies, {name: t})
        log(f"{name}: {t.built:,} built, {t.written:,} written, {t.deleted:,} deleted in {t.slices} slices")
        return t

    read_whole: set[str] = set()
    for name in DOL_FAMILIES:
        if name not in due or eastern_hour() >= FULL_START_BEFORE:
            continue
        per_lap[name], cursor[name], lap[name] = whole(name).slices, "", 0
        read_whole.add(name)
        said.read_done(db, "file", [name], started)
    state["due"] = sorted(due - read_whole)
    if not daily and not read_whole:
        write_doc(db, STATE_KEY, state)
        return None
    since = int(state["at"]) - OVERLAP_MS if "at" in state else started - FIRST_WINDOW_MS
    if daily:
        numbers = set(changed_since(db, since)) | set(first_seen_since(db, since, today, LOOKBACK_DAYS))
        numbers |= set(news.get("case", []))
        for column, moved in slugs.items():
            numbers.update(cases_under(db, column, moved))
        numbers = [n for n in sorted(numbers) if family_of(n) not in read_whole]
        add_tallies(tallies, run_cases(db, numbers, dry_run=False, watched_from_ms=watched_from_ms, unknown=unknown))
        whole("report")
        for name in DOL_FAMILIES:
            if name in read_whole or not per_lap.get(name):
                continue
            next_part(state, name, whole, nights_share(state, name))
        for kind in ("case", "employer", "firm"):
            said.read_done(db, kind, news.get(kind, []), started)
        state["day"], state["at"] = today.isoformat(), started
    moved_rows = sync_moves(db, since, watched_from_ms)
    write_doc(db, STATE_KEY, state)
    return tallies, moved_rows


def main(argv: list[str] | None = None, db=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--family", help="comma-separated: " + ", ".join(FAMILY_ORDER))
    ap.add_argument("--cases", help="comma-separated case numbers or receipts to rebuild alone")
    ap.add_argument("--cases-file", help="a file of case numbers, one a line")
    ap.add_argument("--dry-run", action="store_true", help="read and compare, write nothing")
    ap.add_argument("--rules-applied", action="store_true",
                    help="record the current rules in both night documents without reading a row")
    ap.add_argument("--nightly", action="store_true", help="the server's night run: only what could have changed")
    ap.add_argument("--indexes", action="store_true", help="build the indexes, the words table and its triggers")
    ap.add_argument("--index", metavar="NAME", help="build one of those indexes alone, by its full name")
    ap.add_argument("--report-places", action="store_true",
                    help="add where a report is handled (office, center, consulate) and its premium to the main table")
    ap.add_argument("--force", action="store_true", help="delete even when more than half a family would go")
    ap.add_argument("--pause", type=float, default=WRITE_PAUSE_S, help="seconds between write requests")
    ap.add_argument("--from", dest="start", default="", help="the first case number of a part to build")
    ap.add_argument("--to", dest="stop", default=None, help="the case number a part stops before")
    ap.add_argument("--changed-since-hours", type=float, default=None,
                    help="rebuild the cases DOL's live record moved in the last N hours (the catch-up timer's run)")
    ap.add_argument("--local", default=None,
                    help="build from SQLite copies on this machine: DIR/main.db and DIR/lca.db in, DIR/search.db out "
                         "(lib_local_db.py), with no pause between writes")
    args = ap.parse_args(argv)

    from ingest_case_status_direct import WATCHED_FROM_MS  # noqa: PLC0415 - the PERM sweep's own catch-up line

    if args.local and db is None:
        d = pathlib.Path(args.local)
        missing = [n for n in ("main.db", "lca.db") if not (d / n).is_file()]
        if missing:
            print(f"--local {d}: no {' or '.join(missing)} there", file=sys.stderr)
            return 2
        db = LocalDatabase(d / "main.db", d / "lca.db", d / "search.db", fast_search_writes=True)
        args.pause = 0.0
    db = db or Database()
    started = time.time()
    unknown: Counter = Counter()
    if not args.dry_run:
        ensure_tables(db)
    if args.rules_applied:
        code = rules_applied(db)
        if code == 0:
            record_run(db, f"{SCRIPT} --rules-applied", status="ok", rows_written=0, note="the rules recorded", started_at=started)
        return code
    if args.report_places:
        add_report_places(db)
        record_run(db, f"{SCRIPT} --report-places", status="ok", rows_written=0, note="the reports' places", started_at=started)
        return 0
    if args.index:
        if not build_index(db, args.index):
            print(f"--index {args.index}: no index has that name", file=sys.stderr)
            return 2
        record_run(db, f"{SCRIPT} --index", status="ok", rows_written=0, note=args.index, started_at=started)
        return 0
    if args.indexes:
        build_indexes(db)
        record_run(db, SCRIPT, status="ok", rows_written=0, note="indexes and the words table", started_at=started)
        return 0

    # The catch-up's runs carry their own name, so the health check judges how fresh the index is by them alone. So do
    # the receipts' (Dec 9 2026): the search's "Statuses as of" reads DOL's runs, and a receipts' run moves no DOL case.
    script = SCRIPT if args.changed_since_hours is None else f"{SCRIPT} --changed-since-hours"
    if args.family == "uscis" and args.changed_since_hours is None:  # by hand or the night's, both its health check
        script = f"{SCRIPT} --family uscis"
    numbers: list[str] = []
    if args.changed_since_hours is not None:
        since = int((time.time() - args.changed_since_hours * 3600) * 1000)
        try:
            numbers += changed_since(db, since)
            numbers += [n for n in first_seen_since(db, since, today_et()) if n not in numbers]
        except Exception as exc:  # noqa: BLE001 - recorded red, then raised
            if not args.dry_run:
                record_run(db, script, status="error", rows_written=None,
                           note=f"the moves couldn't be read: {type(exc).__name__}: {exc}"[:500], started_at=started)
            raise
        if not numbers:
            print(f"nothing moved in the last {args.changed_since_hours:g} hours")
            if not args.dry_run:
                record_run(db, script, status="ok", rows_written=0,
                           note=f"nothing moved in the last {args.changed_since_hours:g} hours", started_at=started)
            return 0
    if args.cases:
        numbers += args.cases.split(",")
    if args.cases_file:
        numbers += pathlib.Path(args.cases_file).read_text().split()
    if args.nightly and (args.dry_run or numbers or args.family not in (None, "uscis") or args.start or args.stop):
        ap.error("--nightly runs alone, or with --family uscis")
    fams = families()
    wanted = args.family.split(",") if args.family else list(DEFAULT_FAMILIES)
    if [f for f in wanted if f not in fams]:
        ap.error(f"the families are {', '.join(FAMILY_ORDER)}")
    moved, left = 0, ""
    try:
        if "uscis" in wanted and not args.dry_run:
            receipts.ensure(db)
        if args.nightly and args.family:
            tallies, left = run_receipts_nightly(db, watched_from_ms=WATCHED_FROM_MS, unknown=unknown,
                                                 pause=args.pause, force=args.force)
        elif args.nightly:
            got = run_nightly(db, watched_from_ms=WATCHED_FROM_MS, unknown=unknown, pause=args.pause, force=args.force)
            if got is None:
                print("nothing waiting")
                return 0
            tallies, moved = got
        elif numbers:
            tallies = run_cases(db, numbers, dry_run=args.dry_run, watched_from_ms=WATCHED_FROM_MS, unknown=unknown)
        else:
            tallies = {}
            for name in wanted:
                t = time.time()
                tallies[name] = run_family(db, with_report_places(db, fams[name]), dry_run=args.dry_run, force=args.force,
                                           watched_from_ms=WATCHED_FROM_MS, pause=args.pause, unknown=unknown,
                                           start=args.start, stop=args.stop)
                tl = tallies[name]
                per_k = (time.time() - t) / max(tl.built, 1) * 1000
                print(f"{name}: {tl.built:,} cases in {tl.slices} slices, {tl.written:,} written, {tl.deleted:,} "
                      f"deleted (stored {tl.stored:,}); read {tl.read_s:.1f} s, merge {tl.merge_s:.1f} s, write "
                      f"{tl.write_s:.1f} s; {per_k:.2f} s per 1,000 cases"
                      + (f"; REFUSED deleting {tl.refused_deletes:,}" if tl.refused_deletes else ""), flush=True)
        if not args.nightly and not args.dry_run and not args.cases and not args.cases_file:
            # The catch-up copies the moves of its window; a full run every move, filling any gap the catch-ups left.
            moved = sync_moves(db, since if args.changed_since_hours is not None else 0, WATCHED_FROM_MS)
            if "uscis" in wanted and not (numbers or args.start or args.stop):
                receipts.forget(db, int(started * 1000), RECEIPT_BATCH)
    except Exception as exc:  # noqa: BLE001 - recorded red, then raised: a failed read is never "no record"
        if not args.dry_run:
            record_run(db, script, status="error", rows_written=None, note=f"{type(exc).__name__}: {exc}"[:500],
                       started_at=started)
        raise
    refused = {n: t.refused_deletes for n, t in tallies.items() if t.refused_deletes}
    note = "; ".join(f"{n} {t.built:,} built, {t.written:,} written, {t.deleted:,} deleted" for n, t in tallies.items())
    if not args.dry_run and not args.cases and not args.cases_file:
        more = left if args.nightly and args.family else f"{moved:,} moves added"
        note += f"; {more}" if more else ""
    if unknown:
        note += "; words the site doesn't list: " + ", ".join(f"{w} ({c:,})" for w, c in unknown.most_common(8))
    if refused:
        note += "; deletes refused (more than half a family): " + ", ".join(f"{n} {c:,}" for n, c in refused.items())
    print(note)
    if args.dry_run:
        return 0
    written = sum(t.written + t.deleted for t in tallies.values())
    folded = db.checkpoint_search() if hasattr(db, "checkpoint_search") else None
    if folded:
        print(folded)
        note += f"; {folded}"
    ok = record_run(db, script, status="error" if refused else "ok", rows_written=written, note=note[:2000],
                    started_at=started)
    return 1 if refused or not ok else 0


if __name__ == "__main__":
    sys.exit(main())
