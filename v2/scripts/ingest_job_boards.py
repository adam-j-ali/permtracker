#!/usr/bin/env python3
"""Open jobs at employers that file PERM, from the job lists their own sites link to.

scripts/data/job_boards.json names each list, its own name, and the employers it belongs to, the main one first. A list
is there only where the employer's own site links to it, never by a guess from its name. One request a list, through
its public JSON, after its robots.txt (lib_gov_data.robots_allowed).

A job a list stops showing is marked closed; nothing is deleted. A list that doesn't answer keeps its jobs and the day
they were read, and the pages show nothing older than three days. A refusal (401, 403 or a bot check) is the whole
system's, so none of its lists is asked again until someone looks and deletes its job_boards_stopped row; a 429 stops
that system for the day.

Kept: the title, place, day posted, link, and the posting's own yes or no on visa sponsorship (lib_job_postings.py).

    python3 scripts/ingest_job_boards.py
"""
from __future__ import annotations

import datetime
import json
import pathlib
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import purge_edge  # noqa: E402
from lib_days import today_et  # noqa: E402
from lib_db import Database, query_rows, record_run, run_stmts, stmt  # noqa: E402
from lib_dol_records import NOT_REFRESHED, refresh_pages, refresh_refused  # noqa: E402
from lib_gov_data import robots_allowed  # noqa: E402
from lib_job_postings import pairs_of, read_place, sponsorship  # noqa: E402

SCRIPT = "ingest_job_boards.py"
BOARDS = pathlib.Path(__file__).resolve().parent / "data" / "job_boards.json"
USER_AGENT = "permtracker-ingest/1.0 (+https://permtracker.app)"
ET = ZoneInfo("America/New_York")
PACE_S = 1.1  # Lever's robots.txt asks a second between requests
URLS = {
    "greenhouse": "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
    "lever": "https://api.lever.co/v0/postings/{}?mode=json",
    "ashby": "https://api.ashbyhq.com/posting-api/job-board/{}",
}

TABLE = "job_openings"
DDL = [
    f"CREATE TABLE IF NOT EXISTS {TABLE} (system TEXT NOT NULL, board TEXT NOT NULL, job_id TEXT NOT NULL, title TEXT NOT NULL, "
    "place TEXT, states TEXT NOT NULL, us INTEGER, posted TEXT, url TEXT NOT NULL, sponsor TEXT, open INTEGER NOT NULL, "
    "first_day TEXT NOT NULL, read_day TEXT NOT NULL, read_at INTEGER NOT NULL, first_at INTEGER, PRIMARY KEY (system, board, job_id))",
    # Only the open ones, in the order the list of open jobs shows them.
    f"CREATE INDEX IF NOT EXISTS job_openings_open ON {TABLE} (posted DESC, title, system, board, job_id, states, us, sponsor, read_day) WHERE open = 1",
    "CREATE TABLE IF NOT EXISTS job_lists (employer_slug TEXT NOT NULL, system TEXT NOT NULL, board TEXT NOT NULL, name TEXT NOT NULL, "
    "main INTEGER NOT NULL, listed INTEGER NOT NULL, first_read_at INTEGER, read_at INTEGER, PRIMARY KEY (employer_slug, system, board))",
    "CREATE INDEX IF NOT EXISTS job_lists_board ON job_lists (system, board, main, listed, employer_slug)",
    "CREATE TABLE IF NOT EXISTS job_boards_stopped (system TEXT NOT NULL, board TEXT NOT NULL, day TEXT NOT NULL, why TEXT NOT NULL, "
    "PRIMARY KEY (system, board))",
]
# Times in milliseconds, for the emails that follow an employer's jobs (convex/jobFollows.ts). `first_at`: when a job
# first reached this table; a job held before the column has none, which reads as never new. `first_read_at`: a list's
# first whole read, whose jobs are what was already there; `read_at`: its newest.
ADDED = {TABLE: ("first_at",), "job_lists": ("first_read_at", "read_at")}


def ensure_tables(db) -> None:
    for sql in DDL:
        db.execute(sql, [])
    for table, columns in ADDED.items():
        held = {str(r[1]) for r in query_rows(db, f"PRAGMA table_info({table})")}
        for column in columns:
            if column not in held:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {column} INTEGER", [])
WHOLE = "*"  # a refusal is the system's, not one list's
CHECK = re.compile(r"cf-challenge|challenge-platform/h/|Just a moment\.\.\.|captcha-delivery|px-captcha|Access Denied</")
# An invitation to leave your details, or a page the employer made for itself: no job is open behind it.
NOT_A_JOB = re.compile(r"talent (?:community|pool|pipeline)|(?:join .*|emerging |our )talent network|general (?:application|interest)|open application|"
                       r"future (?:opportunit|opening)|interested in joining|job (?:posting )?template|\(pooling\)|don.t see (?:a|the|your)|"
                       r"expression of interest|(?:spontaneous|speculative|unsolicited) application", re.I)


class Refused(Exception):
    """The system said no: 401, 403, or a bot check in place of the list."""


class TooFast(Exception):
    """429: enough for today."""


def eastern_day(value) -> str | None:
    """A board's posted stamp (milliseconds, or ISO with its offset) as the Eastern day."""
    try:
        if isinstance(value, (int, float)):
            at = datetime.datetime.fromtimestamp(value / 1000, ET)
        else:
            at = datetime.datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone(ET)
    except (ValueError, OverflowError, OSError):
        return None
    return at.date().isoformat()


def one_line(value, limit: int = 160) -> str | None:
    s = " ".join(str(value or "").split())
    return s[:limit] or None


def parse(system: str, data, name: str = "") -> list[dict]:
    """A list's answer as openings. Raises when it isn't the shape expected, so a changed list keeps its last one."""
    out = []
    for j in data if system == "lever" else data["jobs"]:
        if system == "greenhouse":
            job_id, title, url, posted = j["id"], j["title"], j["absolute_url"], j.get("first_published")
            words = j.get("content") or ""
        elif system == "lever":
            job_id, title, url, posted = j["id"], j["text"], j["hostedUrl"], j.get("createdAt")
            words = "\n".join([j.get("descriptionPlain") or "", *(x.get("content") or "" for x in j.get("lists") or []),
                               j.get("additionalPlain") or ""])
        else:
            if j.get("isListed") is False:
                continue
            job_id, title, url, posted = j["id"], j["title"], j["jobUrl"], j.get("publishedAt")
            words = j.get("descriptionHtml") or j.get("descriptionPlain") or ""
        title = one_line(title)
        if not title or NOT_A_JOB.search(title) or not str(url).startswith("https://"):
            continue
        out.append({"job_id": str(job_id), "title": title, "posted": eastern_day(posted) if posted else None, "url": str(url),
                    "sponsor": sponsorship(words, title, name), "raw": j})
    return out


def read_board(system: str, board: str, name: str = "") -> list[dict]:
    url = URLS[system].format(board)
    if not robots_allowed(url):
        raise RuntimeError("robots.txt says no")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise Refused(f"refused {e.code}") from None
        if e.code == 429:
            raise TooFast("429") from None
        if CHECK.search(e.read(200_000).decode("utf-8", "replace")):
            raise Refused("a bot check") from None
        raise
    try:
        data = json.loads(body)
    except ValueError:
        if CHECK.search(body.decode("utf-8", "replace")):
            raise Refused("a bot check") from None
        raise
    return parse(system, data, name)


def known_cities(db, wanted: set[tuple[str, str]]) -> set[tuple[str, str]]:
    """The (state, CITY) pairs DOL's PERM filings have a worksite in: what tells "Newark, CA" from "Amsterdam, NH"."""
    ask = sorted(wanted)
    found: set[tuple[str, str]] = set()
    for i in range(0, len(ask), 100):
        chunk = ask[i:i + 100]
        found |= {(str(s), str(c)) for s, c in query_rows(
            db, f"WITH want(state, city) AS (VALUES {', '.join(['(?, ?)'] * len(chunk))}) SELECT state, city FROM want WHERE EXISTS "
                "(SELECT 1 FROM sponsor_cities s WHERE s.soc = '' AND s.state = want.state AND s.city = want.city)",
            [x for pair in chunk for x in pair])}
    return found


def placed(db, system: str, openings: list[dict]) -> list[dict]:
    """Each opening with its place read. Sponsorship is a question about the United States, so a job elsewhere says nothing on it."""
    known = known_cities(db, set().union(*(pairs_of(system, o["raw"], o["title"]) for o in openings), set()))
    out = []
    for o in openings:
        at = read_place(system, o["raw"], known, o["title"])
        marks = [*at["states"], *(["remote"] if at["remote"] and at["us"] is not False else [])]
        out.append({**{k: v for k, v in o.items() if k != "raw"}, "place": one_line(at["place"], 400),
                    "states": f",{','.join(marks)}," if marks else "", "us": None if at["us"] is None else int(at["us"]),
                    "sponsor": None if at["us"] is False else o["sponsor"]})
    return out


def store_lists(db, boards: list[dict]) -> None:
    """Which employers each list belongs to, as the file has it now. An upsert, so a list keeps the times it was read."""
    run_stmts(db, (stmt("INSERT INTO job_lists (employer_slug, system, board, name, main, listed) VALUES (?, ?, ?, ?, ?, 1) "
                        "ON CONFLICT (employer_slug, system, board) DO UPDATE SET name = excluded.name, main = excluded.main, listed = 1",
                        [slug, e["system"], e["board"], e["name"], int(i == 0)]) for e in boards for i, slug in enumerate(e["employers"])), per_request=200)
    here = {(slug, e["system"], e["board"]) for e in boards for slug in e["employers"]}
    for row in query_rows(db, "SELECT employer_slug, system, board FROM job_lists WHERE listed = 1"):
        if tuple(map(str, row)) not in here:
            db.execute("UPDATE job_lists SET listed = 0 WHERE employer_slug = ? AND system = ? AND board = ?", list(row))


def store(db, entry: dict, openings: list[dict], read_day: str, read_at: int) -> None:
    """One list as it reads now: its jobs open, and the ones it no longer shows closed."""
    cols = ("title", "place", "states", "us", "posted", "url", "sponsor", "read_day", "read_at")
    sql = (f"INSERT INTO {TABLE} (system, board, job_id, open, first_day, first_at, {', '.join(cols)}) VALUES (?, ?, ?, 1, ?, ?, {', '.join('?' * len(cols))}) "
           f"ON CONFLICT (system, board, job_id) DO UPDATE SET open = 1, {', '.join(f'{c} = excluded.{c}' for c in cols)}")
    key = [entry["system"], entry["board"]]
    rows = [{**o, "read_day": read_day, "read_at": read_at} for o in openings]
    run_stmts(db, (stmt(sql, [*key, r["job_id"], read_day, read_at, *(r[c] for c in cols)]) for r in rows), per_request=200)
    db.execute(f"UPDATE {TABLE} SET open = 0 WHERE system = ? AND board = ? AND open = 1 AND read_at < ?", [*key, read_at])
    # Last, so a first read that broke off halfway is still the first read when it runs again.
    db.execute("UPDATE job_lists SET first_read_at = COALESCE(first_read_at, ?), read_at = ? WHERE system = ? AND board = ?", [read_at, read_at, *key])


def refresh(db, slugs: list[str]) -> str:
    """Every listed employer's page, every run: each prints the day its list was read."""
    page_of = {str(s): str(p) for s, p in query_rows(
        db, f"SELECT source_slug, page_slug FROM employer_page_map WHERE source_slug IN ({','.join('?' * len(slugs))})", slugs)}
    pages = sorted({page_of.get(s, s) for s in slugs})
    note = refresh_pages(pages, SCRIPT)
    if refresh_refused(note):
        return note
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump({"paths": [f"/perm-employers/{s}" for s in pages]}, f)
        f.flush()
        return f"{NOT_REFRESHED}Cloudflare refused the purge" if purge_edge.main([f.name]) else note


def read_all(db, boards: list[dict], today: str) -> tuple[int, list[str], list[str]]:
    """Every list read and stored: the openings, the lists not read today, and those left alone since an earlier refusal."""
    held = {(str(s), str(b)) for s, b in query_rows(db, "SELECT system, board FROM job_boards_stopped")}
    resting: set[str] = set()
    failed: list[str] = []
    stopped: list[str] = []
    total = 0
    for entry in boards:
        system, name = entry["system"], f"{entry['system']}/{entry['board']}"
        if (system, WHOLE) in held or (system, entry["board"]) in held:
            stopped.append(name)
            continue
        if system in resting:
            failed.append(name)
            continue
        try:
            openings = placed(db, system, read_board(system, entry["board"], entry["name"]))
            store(db, entry, openings, today, int(time.time() * 1000))
            total += len(openings)
            print(f"  {name}: {len(openings):,}", flush=True)
        except Exception as e:  # noqa: BLE001 - one list's failure keeps its last answer and the others are read
            failed.append(name)
            print(f"::warning::{name}: {type(e).__name__}: {str(e)[:150]}", flush=True)
            if isinstance(e, (Refused, TooFast)):
                resting.add(system)
            if isinstance(e, Refused):
                db.execute("INSERT OR REPLACE INTO job_boards_stopped (system, board, day, why) VALUES (?, ?, ?, ?)",
                           [system, WHOLE, today, f"{entry['board']}: {str(e)[:120]}"])
        time.sleep(PACE_S)
    return total, failed, stopped


def main() -> int:
    started = time.time()
    db = Database()
    ensure_tables(db)
    boards = json.loads(BOARDS.read_text())
    today = today_et().isoformat()
    store_lists(db, boards)
    total, failed, stopped = read_all(db, boards, today)
    read = len(boards) - len(failed) - len(stopped)
    note = f"{total:,} openings from {read} of {len(boards)} lists"
    if failed:
        note += f"; not read: {', '.join(failed)}"
    if stopped:
        note += f"; refused before and left alone until someone looks: {', '.join(stopped)}"
    try:
        refreshed = refresh(db, sorted({s for b in boards for s in b["employers"]}))
    except Exception as e:  # noqa: BLE001 - the lists are stored; the run says the pages weren't told
        refreshed = f"{NOT_REFRESHED}{type(e).__name__}"
    note += f"; {refreshed}"
    # A list that stays stopped was reported the day it stopped; it's news again only when many are unread.
    bad = bool(failed) or read < 0.9 * len(boards) or refresh_refused(refreshed)
    record_run(db, SCRIPT, status="partial" if bad else "ok", rows_written=total, note=note, started_at=started)
    print(note, flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
