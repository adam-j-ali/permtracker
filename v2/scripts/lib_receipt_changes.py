"""Which USCIS receipts changed since the case index's night run last read them (build_case_index.py --nightly).

Triggers on the sample's three tables say it, so a change and its saying are one commit whatever wrote it, and a load
stopped part way leaves nothing unsaid. A receipt is said when a column the index's row is made from differs. The day it
was last checked isn't one of them: a page reads that from the sample's table as it's shown (getCheckedDays,
src/lib/db/uscisSample.ts), so a receipt checked again with the same answer is never said. Nor is a move's decided day, which the row doesn't read.

The night run deletes the sayings it read, each by its own time: one said again while it reads stays, even by a load
whose commit came after the read and whose time is earlier than the run's start.
"""
from __future__ import annotations

from lib_db import query_rows, run_stmts, stmt

TABLE = "receipt_changes"
DDL = f"CREATE TABLE IF NOT EXISTS {TABLE} (receipt TEXT NOT NULL PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID"
DELETE_CHUNK = 500

# What the index's row is made from, the night run's own reads (build_case_index.families).
CASE_COLUMNS = ("status", "grp", "form", "since_on", "block", "month", "kind")
EVENT_COLUMNS = ("on_day", "from_grp", "to_grp", "from_status", "to_status")
HISTORY_COLUMNS = ("status", "usc_on")
# The history rows the index's received day is read from (lib_case_index.received_day).
RECEIVED = "{}status LIKE 'Case Was Received%'"

_NOW_MS = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)"


def _say(row: str) -> str:
    # An upsert, never INSERT OR REPLACE: the writing statement's own OR IGNORE would override that inside a trigger.
    return (f"INSERT INTO {TABLE} (receipt, at) VALUES ({row}.receipt, {_NOW_MS}) "
            "ON CONFLICT(receipt) DO UPDATE SET at = excluded.at")


def _differs(columns: tuple[str, ...]) -> str:
    return " OR ".join(f"OLD.{c} IS NOT NEW.{c}" for c in columns)


def triggers(table: str, columns: tuple[str, ...], inserted: str = "", removed: str = "",
             changed: str = "") -> dict[str, str]:
    """The three triggers on `table`, by name. `inserted`, `removed` and `changed` are the rows that count."""
    when_changed = f"({_differs(columns)})" + (f" AND {changed}" if changed else "")
    parts = (("ai", "INSERT", inserted, "NEW"), ("ad", "DELETE", removed, "OLD"),
             ("au", f"UPDATE OF {', '.join(columns)}", when_changed, "NEW"))
    return {f"said_{table}_{tag}": (f"CREATE TRIGGER said_{table}_{tag} AFTER {event} ON {table} "
                                    + (f"WHEN {when} " if when else "") + f"BEGIN {_say(row)}; END")
            for tag, event, when, row in parts}


TRIGGERS = {
    "uscis_sample_cases": triggers("uscis_sample_cases", CASE_COLUMNS),
    "uscis_sample_events": triggers("uscis_sample_events", EVENT_COLUMNS),
    "uscis_sample_history": triggers(
        "uscis_sample_history", HISTORY_COLUMNS, inserted=RECEIVED.format("NEW."), removed=RECEIVED.format("OLD."),
        changed=f"({RECEIVED.format('NEW.')} OR {RECEIVED.format('OLD.')})"),
}


def ensure(db) -> None:
    """The table, and the triggers on whichever of the sample's tables exist; a trigger whose words changed is made
    again, in one commit, so no write lands between."""
    db.execute(DDL)
    held = {str(n): str(s) for n, s in query_rows(db, "SELECT name, sql FROM sqlite_master WHERE type = 'trigger'")}
    for table, wanted in TRIGGERS.items():
        if not query_rows(db, f"PRAGMA table_info({table})"):
            continue
        stmts = [s for name, sql in wanted.items() if held.get(name) != sql
                 for s in ([stmt(f"DROP TRIGGER {name}")] if name in held else []) + [stmt(sql)]]
        if stmts:
            run_stmts(db, stmts, per_request=len(stmts), one_commit=True)


def waiting(db, before_ms: int, after: str, limit: int) -> list[tuple[str, int]]:
    """The next receipts said before `before_ms` and when, in receipt order after `after`. A table that can't be read
    raises."""
    return [(str(r), int(at)) for r, at in query_rows(
        db, f"SELECT receipt, at FROM {TABLE} WHERE receipt > ? AND at < ? ORDER BY receipt LIMIT ?", [after, before_ms, limit])]


def read_done(db, said: list[tuple[str, int]]) -> None:
    for i in range(0, len(said), DELETE_CHUNK):
        chunk = said[i:i + DELETE_CHUNK]
        db.execute(f"DELETE FROM {TABLE} WHERE (receipt, at) IN (VALUES {','.join(['(?, ?)'] * len(chunk))})",
                   [v for pair in chunk for v in pair])


def forget(db, before_ms: int, batch: int) -> None:
    """A whole read of the receipts covers everything said before it started."""
    after = ""
    while got := waiting(db, before_ms, after, batch):
        read_done(db, got)
        after = got[-1][0]
