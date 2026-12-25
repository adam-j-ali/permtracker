#!/usr/bin/env python3
"""Whether every place that shows a DOL case says the same status, checked right after a pass wrote new ones.

One status is shown on the case's own page, its filing day, its employer's page and in the case search, each from its
own copy. follow_changes.py moves them together; this reads them back and fails when one is behind:

  copy    the employer pages' copy (perm_live_recent) against the case itself, every row
  search  the case search's index against the case itself, for the last day's moves
  pages   the filing-day page, as the site serves it, for the newest moves

A case that moved in the last SETTLE_MIN minutes is left out: the next run reads it.

The sources beside DOL's cases are read the same way, once their own loads are done (--sources, twice a day after the
posted times): the receipt sample, the visa bulletin and the consulates. Each has one newest day or month in the
database, and every copy and page of it has to say that one.

    python3 scripts/check_in_step.py [--no-pages] [--sources]
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import os
import pathlib
import re
import sqlite3
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_case_index import canonical_status  # noqa: E402
from lib_db import Database, query_rows, record_run  # noqa: E402
from site_audit import BASE, Upstream, fetch_page  # noqa: E402 - the site's own front door, as the audit reads it

SCRIPT = "check_in_step.py"
SETTLE_MIN = 8
DAY_MS = 86_400_000
PAGES = 3
# A case and its status as a filing-day page carries them to the browser.
ON_PAGE = re.compile(r'caseNumber\\?":\\?"([A-Z]-\d{3}-\d{5}-\d+)\\?",\\?"status\\?":\\?"([^"\\]+)')


def copy_behind(db, before_ms: int) -> list[str]:
    """The cases whose employer-page copy says another status than the case."""
    return [str(r[0]) for r in query_rows(
        db, "SELECT l.case_number FROM perm_live_recent l JOIN perm_case_status s ON s.case_number = l.case_number "
            "WHERE (l.status <> s.current_status OR l.is_final <> s.is_final) AND s.fetched_at < ?", [before_ms])]


def newest_moves(db, since_ms: int, before_ms: int) -> list[tuple[str, str, str]]:
    """(case, status now, filing day) of the PERM cases that moved in the window and that no published file
    holds yet (a file's own word can stand for a decided case), newest move first."""
    rows = query_rows(
        db, "SELECT s.case_number, s.current_status, s.filing_date, MAX(e.changed_at) FROM perm_case_events e "
            "JOIN perm_case_status s ON s.case_number = e.case_number "
            "WHERE e.changed_at >= ? AND NOT EXISTS (SELECT 1 FROM perm_cases c WHERE c.case_number = s.case_number) GROUP BY s.case_number HAVING MAX(e.changed_at) < ? ORDER BY 4 DESC", [since_ms, before_ms])
    return [(str(r[0]), canonical_status(r[1]), str(r[2] or "")[:10]) for r in rows]


def search_behind(path: str, moves: list[tuple[str, str, str]]) -> list[str]:
    """The moved cases the search index holds under another status, or not at all."""
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=30)
    try:
        held: dict[str, str] = {}
        for i in range(0, len(moves), 400):
            part = [m[0] for m in moves[i:i + 400]]
            q = ",".join("?" * len(part))
            held.update((str(c), canonical_status(s)) for c, s in con.execute(
                f"SELECT case_number, status FROM case_search WHERE program = 'perm' AND case_number IN ({q})", part))
    finally:
        con.close()
    return [case for case, status, _ in moves if held.get(case) != status]


def pages_behind(read, moves: list[tuple[str, str, str]]) -> list[str]:
    """The newest moves whose filing-day page shows another status or doesn't list them, and a page that couldn't be
    read; one page a day."""
    out: list[str] = []
    days: dict[str, dict[str, str]] = {}
    for case, status, day in moves:
        if not day or (day not in days and len(days) >= PAGES):
            continue
        if day not in days:
            days[day] = {c: canonical_status(s) for c, s in ON_PAGE.findall(read(f"/perm-queue/{day[:7]}/{day[8:]}"))}
            if not days[day]:
                out.append(f"the page for {day} couldn't be read")
        if days[day] and days[day].get(case) != status:
            out.append(f"{case} on {day}: {days[day].get(case) or 'not listed'}, not {status}")
    return out


def page_html(up: Upstream, path: str) -> str:
    """A page's HTML as the site's own front door serves it, or "" when it couldn't be read."""
    return fetch_page(up, path).get("html") or ""


SOURCES = "check_in_step.py:sources"
# The exit of a run that found something behind and wrote its own row naming it; a crash exits 1 and has no row.
RECORDED = 3
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
MONTH = rf"((?:{'|'.join(MONTHS)}) \d{{4}})"
DAY = rf"((?:{'|'.join(MONTHS)}) \d{{1,2}}, \d{{4}})"
# The history load (each receipt's steps and what comes next) follows the night's sample load, so it may be this far back.
HISTORY_DAYS = 2
NIGHTLY = ("uscis_sample_blocks", "uscis_sample_months", "uscis_sample_block_mix", "uscis_sample_eb_split")
HISTORY = ("uscis_sample_steps", "uscis_sample_next")
HISTORY_ROWS = "petitions"  # the one kind of block row the history load writes (PETITION_ROWS in ingest_uscis_sample.py)
# Where a reader sees each source's day or month, and the words it stands in there.
BULLETIN_PAGES = (("/visa-bulletin", rf"{MONTH} visa bulletin"), ("/visa-bulletin/family", rf"bulletins from [A-Z][a-z]+ \d{{4}} to {MONTH}"),
                  ("/embed/visa-bulletin", rf"published between [A-Z][a-z]+ \d{{4}} and {MONTH}"), ("/today", rf"in the {MONTH} bulletin"))
CONSULATE_PAGES = (("/consular-posts", rf"State.s update of {DAY}"), ("/consular-posts/mumbai", rf"State.s update of {DAY}"))
ISSUED_PAGES = (("/visa-issuances", rf"immigrant visas in {MONTH}"),)


def in_words(day: str) -> str:
    """2026-12-08 as a page prints it, "December 8, 2026"; 2026-12 as "December 2026"."""
    y, m, *d = day.split("-")
    return f"{MONTHS[int(m) - 1]} {int(d[0])}, {y}" if d else f"{MONTHS[int(m) - 1]} {y}"


def words_of(page: str) -> str:
    """The words a reader sees on a page, the scripts and markup left out."""
    page = re.sub(r"<(script|style)\b.*?</\1>|<!--.*?-->", "", page, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page)))


def day_behind(read, pages, newest: str) -> list[str]:
    """Each page that names another day or month than the source's newest, names none, or couldn't be read."""
    want = in_words(newest)
    out = []
    for path, pattern in pages:
        page = read(path)
        if not page:
            out.append(f"{path} couldn't be read")
            continue
        said = re.search(pattern, words_of(page))
        if not said:
            out.append(f"{path} doesn't say its day where this looks for it")
        elif said.group(1) != want:
            out.append(f"{path} says {said.group(1)}, not {want}")
    return out


def sample_copies_behind(db) -> list[str]:
    """The receipt sample's stored figures and block rows older than its newest load."""
    held = {str(k): str(d or "")[:10] for k, d in query_rows(
        db, "SELECT key, json_extract(json, '$.as_of') FROM perm_docs WHERE key IN (" + ",".join("?" * (1 + len(NIGHTLY) + len(HISTORY))) + ")",
        ["uscis_sample", *NIGHTLY, *HISTORY])}
    newest = held.get("uscis_sample", "")
    if not newest:
        return ["the sample's own figures aren't stored"]
    oldest_history = (dt.date.fromisoformat(newest) - dt.timedelta(days=HISTORY_DAYS)).isoformat()
    out = [f"{k} is from {held.get(k) or 'no load'}, not {newest}" for k in NIGHTLY if held.get(k, "") < newest]
    out += [f"{k} is from {held.get(k) or 'no load'}, more than {HISTORY_DAYS} days before {newest}" for k in HISTORY if held.get(k, "") < oldest_history]
    out += [f"{int(n):,} {kind} block rows are from before {oldest_history if kind == HISTORY_ROWS else newest}" for kind, n in query_rows(
        db, "SELECT kind, COUNT(*) FROM uscis_sample_block_rows WHERE as_of < CASE kind WHEN ? THEN ? ELSE ? END GROUP BY kind",
        [HISTORY_ROWS, oldest_history, newest])]
    return out


def sources_behind(db, read) -> dict[str, list[str]]:
    """What's behind, by source. A source with nothing stored is behind: every one of them has been loaded."""
    def newest(sql: str) -> str:
        got = query_rows(db, sql)
        return str(got[0][0] or "") if got else ""
    out = {"the receipt sample's copies": sample_copies_behind(db)}
    sample = newest("SELECT json_extract(json, '$.as_of') FROM perm_docs WHERE key = 'uscis_sample'")[:10]
    # A block in the middle of the online ones, whose page every load rebuilds with the rest.
    block = newest("SELECT block FROM uscis_sample_block_rows WHERE kind = 'online' ORDER BY block "
                   "LIMIT 1 OFFSET (SELECT COUNT(*) / 2 FROM uscis_sample_block_rows WHERE kind = 'online')")
    receipts = [("/uscis-receipt-blocks", rf"sees approvals, {DAY}")]
    if block:
        receipts.append((f"/uscis-receipt-blocks/{block}", rf"that start {re.escape(block)} are moving, {DAY}"))
    for name, day, pages in (
        ("the receipt pages", sample, receipts),
        ("the bulletin pages", newest("SELECT MAX(bulletin_month) FROM visa_bulletins")[:7], BULLETIN_PAGES),
        ("the consulate pages", newest("SELECT MAX(as_of) FROM iv_scheduling")[:10], CONSULATE_PAGES),
        ("the visas issued page", newest("SELECT MAX(month) FROM visa_issuances WHERE dim = 'post'")[:7], ISSUED_PAGES),
    ):
        out[name] = day_behind(read, pages, day) if day else ["the database holds no newest day for it"]
    return out


def check_sources(base: str) -> int:
    db = Database()
    started = time.time()
    upstream = Upstream(base)
    bad = {k: v for k, v in sources_behind(db, lambda path: page_html(upstream, path)).items() if v}
    note = "; ".join(f"{k}: {'; '.join(v)}" for k, v in bad.items()) or "the receipts, the bulletin and the consulates, every copy in step"
    print(note)
    record_run(db, SOURCES, status="error" if bad else "ok", rows_written=0, note=note[:500], started_at=started)
    return RECORDED if bad else 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--base", default=BASE, help="the front door to read through (nginx on the server)")
    ap.add_argument("--no-pages", action="store_true", help="the stored copies only")
    ap.add_argument("--sources", action="store_true", help="the receipts, the bulletin and the consulates, not DOL's cases")
    a = ap.parse_args(argv)
    if a.sources:
        return check_sources(a.base)
    db = Database()
    started = time.time()
    now = int(started * 1000)
    before = now - SETTLE_MIN * 60_000
    moves = newest_moves(db, now - DAY_MS, before)
    behind = {"the employer pages' copy": copy_behind(db, before)}
    index = os.environ.get("DATABASE_SEARCH_LOCAL_PATH", "")
    if index:
        behind["the case search"] = search_behind(index, moves)
    if not a.no_pages:
        upstream = Upstream(a.base)
        behind["the filing-day pages"] = pages_behind(lambda path: page_html(upstream, path), moves)
    bad = {k: v for k, v in behind.items() if v}
    note = "; ".join(f"{k}: {len(v):,} behind, e.g. {v[0]}" for k, v in bad.items()) or f"{len(moves):,} moves in a day, every copy in step"
    print(note)
    record_run(db, SCRIPT, status="error" if bad else "ok", rows_written=0, note=note[:500], started_at=started)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
