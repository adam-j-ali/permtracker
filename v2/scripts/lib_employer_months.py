"""perm_employer_months: one row an employer, its PERM cases by month, so a page reads them in one lookup by key.

Each row holds, as JSON:
  filed   {"2026-09": n}                  cases filed that month, each counted once (the published file's row wins)
  waits   {"2026-09": {"431": n}}         first decisions we watched that month, by their days from filing
  moves   {"2026-09": [certified, denied, withdrawn, other]}   status changes we watched that month
  recent  {"431": n}                      the decisions of the last RECENT_DAYS, the page's standing comparison

Days are kept as a histogram because a median can't be added across months and a histogram can. Months start at
FIRST_MONTH, the first whole one of the event log (real moves start Aug 30 2026; Aug 28 and 29 are first sightings).
A month with nothing in it has no key, and an employer with nothing has no row: neither is a zero.

Only rows whose value changed are written, and a row is deleted only when nothing is left under its slug (a merged
name), never the table refilled.
"""
from __future__ import annotations

import json
from collections import Counter, defaultdict

from lib_db import SLUG_WINDOWS, et_date, slug_window

TABLE = "perm_employer_months"
FIRST_MONTH = "2026-09"
RECENT_DAYS = 90
# Past this many changes under one stamp, a run wrote them in bulk and none is a move (BULK_WRITE_ROWS in
# src/lib/employerCaseMoves.ts).
BULK_WRITE_ROWS = 5000
EVENT_SLICE = 20_000
WRITE_BATCH = 200
COLS = ["slug", "filed", "waits", "moves", "recent"]

DDL = f"""CREATE TABLE IF NOT EXISTS {TABLE} (
     slug   TEXT PRIMARY KEY,
     filed  TEXT NOT NULL,
     waits  TEXT NOT NULL,
     moves  TEXT NOT NULL,
     recent TEXT NOT NULL)"""

ALIASES_SQL = "SELECT slug, target_slug FROM perm_entity_alias WHERE kind = 'employer'"
EVENTS_END_SQL = "SELECT MAX(rowid) FROM perm_case_events"
# The log has no employer, so it's read by slices of its own rows, each case joined by its number.
EVENTS_SQL = (
    "SELECT e.changed_at, e.case_number, e.from_status, e.to_status, e.to_final, e.source, s.filing_date, "
    "COALESCE(p.employer_slug, l.employer_slug) "
    "FROM perm_case_events e "
    "LEFT JOIN perm_case_status s ON s.case_number = e.case_number "
    "LEFT JOIN perm_cases p ON p.case_number = e.case_number "
    "LEFT JOIN perm_live_recent l ON l.case_number = e.case_number "
    "WHERE e.rowid > ? AND e.rowid <= ? AND e.changed_at >= ?")


def filed_sql(window: str, *, live: bool) -> str:
    """Cases filed by employer and month over one slug window: the published file's, or the live list's cases the file
    doesn't hold, so a case in both is counted once, from the file."""
    if not live:
        return ("SELECT employer_slug, substr(received_date, 1, 7), COUNT(*) FROM perm_cases INDEXED BY idx_pc_emp_dec_recv "
                f"WHERE {window} AND received_date >= ? GROUP BY 1, 2")
    return ("SELECT l.employer_slug, substr(l.filing_date, 1, 7), COUNT(*) "
            "FROM perm_live_recent l INDEXED BY perm_live_recent_emp_case "
            f"WHERE {window} AND l.filing_date >= ? "
            "AND NOT EXISTS (SELECT 1 FROM perm_cases c WHERE c.case_number = l.case_number) GROUP BY 1, 2")


def stored_sql(window: str) -> str:
    return f"SELECT {', '.join(COLS)} FROM {TABLE} WHERE {window}"


def decisions_of(events: list, since_ms: int) -> dict[str, tuple[int, str | None, str | None]]:
    """case -> (stamp, filing day, slug) of its first decision we watched: open to certified or denied. Withdrawals
    and expiries are nobody deciding. `events` are EVENTS_SQL's rows from DOL's own answers."""
    first: dict[str, tuple[int, str | None, str | None]] = {}
    for at, case, was, now, final, _source, filed, slug in events:
        at = int(at)
        was, now = str(was or "").upper(), str(now or "").upper()
        if at < since_ms or not int(final or 0) or was.startswith(("CERTIFIED", "DENIED", "WITHDRAWN")) \
                or now.startswith("WITHDRAWN"):
            continue
        if case not in first or at < first[case][0]:
            first[case] = (at, filed, slug)
    return first


def days_from(filed: str | None, stamp: int) -> int | None:
    from datetime import date  # noqa: PLC0415
    if not filed:
        return None
    d = (date.fromisoformat(et_date(stamp)) - date.fromisoformat(str(filed)[:10])).days
    return d if d >= 0 else None


def build_rows(filed: list, events: list, aliases: dict[str, str], source: str, now_ms: int, since_ms: int) -> dict[str, dict]:
    """slug -> its four values as dicts. `filed` is (slug, month, n) rows; pure, so the test pins the counting."""
    rows: dict[str, dict] = defaultdict(lambda: {"filed": Counter(), "waits": defaultdict(Counter),
                                                 "moves": defaultdict(lambda: [0, 0, 0, 0]), "recent": Counter()})
    for slug, month, n in filed:
        if slug and month and str(month) >= FIRST_MONTH:
            rows[aliases.get(slug, slug)]["filed"][str(month)] += int(n)
    stamps = Counter(int(e[0]) for e in events)
    ours = [e for e in events if e[5] == source]
    for at, _case, was, now, _final, _source, _filed, slug in ours:
        at = int(at)
        was, now = str(was or "").upper(), str(now or "").upper()
        if not slug or not was or not now or was == now or (was, now) == ("CERTIFIED", "CERTIFIED - EXPIRED") \
                or stamps[at] > BULK_WRITE_ROWS:
            continue
        month = et_date(at)[:7]
        if month >= FIRST_MONTH:
            kind = next((i for i, name in enumerate(("CERTIFIED", "DENIED", "WITHDRAWN")) if now.startswith(name)), 3)
            rows[aliases.get(slug, slug)]["moves"][month][kind] += 1
    cutoff = now_ms - RECENT_DAYS * 86_400_000
    for stamp, filed_day, slug in decisions_of(ours, since_ms).values():
        d = days_from(filed_day, stamp)
        if not slug or d is None:
            continue
        row = rows[aliases.get(slug, slug)]
        month = et_date(stamp)[:7]
        if month >= FIRST_MONTH:
            row["waits"][month][str(d)] += 1
        if stamp >= cutoff:
            row["recent"][str(d)] += 1
    return dict(rows)


def as_text(row: dict) -> tuple[str, ...]:
    """The stored form: one spelling for one value, so an unchanged row is never rewritten."""
    return tuple(json.dumps(row[c], sort_keys=True, separators=(",", ":")) for c in COLS[1:])


def changes(want: dict[str, tuple[str, ...]], stored: dict[str, tuple[str, ...]]) -> tuple[list, list[str]]:
    """(rows to write, slugs to delete). Nothing built means a read came back empty, so nothing is touched."""
    if not want:
        return [], []
    return ([[slug, *v] for slug, v in sorted(want.items()) if stored.get(slug) != v],
            sorted(set(stored) - set(want)))


def write(db, source: str, since_ms: int, now_ms: int) -> tuple[int, int]:
    """Build the table and write what changed; (rows written, rows deleted)."""
    from lib_db import insert_rows, query_rows  # noqa: PLC0415
    db.execute(DDL)
    aliases = {str(a): str(b) for a, b in query_rows(db, ALIASES_SQL)}
    filed: list = []
    first_day = f"{FIRST_MONTH}-01"
    for live, col in ((False, "employer_slug"), (True, "l.employer_slug")):
        for lo, hi in SLUG_WINDOWS:
            window, args = slug_window(col, lo, hi)
            filed += query_rows(db, filed_sql(window, live=live), [*args, first_day])
    events: list = []
    end = int(db.scalar(EVENTS_END_SQL) or 0)
    for lo in range(0, end, EVENT_SLICE):
        events += query_rows(db, EVENTS_SQL, [lo, lo + EVENT_SLICE, since_ms])
    want = {slug: as_text(row) for slug, row in build_rows(filed, events, aliases, source, now_ms, since_ms).items()}
    stored: dict[str, tuple[str, ...]] = {}
    for lo, hi in SLUG_WINDOWS:
        window, args = slug_window("slug", lo, hi)
        for r in query_rows(db, stored_sql(window), args):
            stored[str(r[0])] = tuple(str(x) for x in r[1:])
    changed, gone = changes(want, stored)
    for i in range(0, len(changed), WRITE_BATCH):
        insert_rows(db, TABLE, COLS, changed[i:i + WRITE_BATCH], per_stmt=WRITE_BATCH)
    for i in range(0, len(gone), WRITE_BATCH):
        chunk = gone[i:i + WRITE_BATCH]
        db.execute(f"DELETE FROM {TABLE} WHERE slug IN ({','.join('?' for _ in chunk)})", chunk)
    return len(changed), len(gone)
