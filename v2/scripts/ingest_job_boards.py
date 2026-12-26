#!/usr/bin/env python3
"""Open jobs at employers that file PERM, from the job boards their own sites link to.

scripts/data/job_boards.json names each board and the employer pages it belongs to; a board is listed only where the
employer's own site links to it, never by a guess from its name. One request a board, through the board's public
JSON, after its robots.txt (lib_gov_data.robots_allowed). A board that answers replaces its own rows; one that
doesn't keeps its last list with the day it was read, and the pages show nothing older than three days. One that
refuses (401, 403 or a bot check) is never asked again until someone looks and deletes its job_boards_stopped row.

Only the title, place, day posted, link and the posting's own yes or no on visa sponsorship are kept.

    python3 scripts/ingest_job_boards.py
"""
from __future__ import annotations

import datetime
import html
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
from lib_db import Database, query_rows, record_run, run_stmts, stamp_freshness, stmt  # noqa: E402
from lib_dol_records import NOT_REFRESHED, refresh_pages, refresh_refused  # noqa: E402
from lib_gov_data import robots_allowed  # noqa: E402

SCRIPT = "ingest_job_boards.py"
DATASET = "job-openings"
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
DDL = (
    f"CREATE TABLE IF NOT EXISTS {TABLE} (employer_slug TEXT NOT NULL, system TEXT NOT NULL, board TEXT NOT NULL, "
    "job_id TEXT NOT NULL, title TEXT NOT NULL, place TEXT, us INTEGER NOT NULL, posted TEXT, url TEXT NOT NULL, sponsor TEXT, "
    "read_day TEXT NOT NULL, read_at INTEGER NOT NULL, PRIMARY KEY (employer_slug, system, job_id))"
)

DDL_STOPPED = ("CREATE TABLE IF NOT EXISTS job_boards_stopped (system TEXT NOT NULL, board TEXT NOT NULL, day TEXT NOT NULL, "
               "why TEXT NOT NULL, PRIMARY KEY (system, board))")
CHECK = re.compile(r"cf-challenge|challenge-platform/h/|Just a moment\.\.\.|captcha-delivery|px-captcha|Access Denied</")


class Refused(Exception):
    """A board that answered with a bot check in place of its list."""


# Sponsorship is said only when a sentence about visas or work authorisation says it. A posting that says both, or
# only that it isn't promised, says nothing here.
ABOUT_VISAS = re.compile(r"visa|immigration|green card|work authori[sz]|employment authori[sz]|(?:authori[sz]ed|eligible) to work|H-?1B|employment sponsorship", re.I)
SPONSOR = re.compile(r"sponsor", re.I)
NO = re.compile(
    r"(?:\bnot\b|\bunable\b|\bcannot\b|n't\b|\bno\b)[^.]{0,60}?\bsponsor(?:ship)?\b(?![^.]{0,30}guarantee)"
    r"|sponsorship[^.]{0,60}?(?:\bis not\b|\bisn't\b|\bnot\b)\s+(?:be\s+)?(?:available|offered|provided|possible)"
    r"|without[^.]{0,80}?sponsorship", re.I)
YES = re.compile(
    r"\bwe (?:do |can |will )?(?:offer|provide|sponsor)\b[^.]{0,60}?(?:visa|green card|sponsorship)"
    r"|\b(?:visa|immigration|green card) sponsorship (?:is )?(?:available|offered|provided)"
    r"|\bwill (?:provide|offer)\b[^.]{0,40}?(?:visa|green card|immigration) sponsorship", re.I)
UNSURE = re.compile(r"guarantee|obligat|every role|every candidate|not all|case[- ]by[- ]case|\bmay\b|\bmight\b"
                    r"|discriminat|regard(?:less)?\b|\bdenied\b|(?<!must )(?:\bnot|n't) (?:just|only|require)", re.I)
LIMITED = re.compile(r"\bonly\b|\bexcept|\bnot for\b", re.I)  # a yes with an exception isn't a plain yes


# A place that names the US or one of its states. Only for putting those first: nothing is left out by it.
STATE_CODES = ("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA "
               "RI SC SD TN TX UT VT VA WA WV WI WY DC").split()
STATE_NAMES = ("Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|"
               "Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|"
               "Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|"
               "Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|"
               "Wisconsin|Wyoming|San Francisco|Seattle|Boston|Chicago|Austin|Palo Alto|Mountain View|Sunnyvale|San Jose|Santa Clara|"
               "Menlo Park|Redwood City|Los Angeles|San Diego|Denver|Atlanta|NYC")
US = re.compile(rf"\b(?:United States|USA|U\.S\.|US)\b|,\s*(?:{'|'.join(STATE_CODES)})\b|\b(?:{STATE_NAMES})\b")


def plain(text: str) -> str:
    """A posting's HTML or text as sentences on lines."""
    text = html.unescape(text or "")
    text = re.sub(r"</(?:p|li|div|h\d)>|<br\s*/?>", "\n", text, flags=re.I)
    return re.sub(r"<[^>]+>", " ", text).replace("\u2019", "'").replace("\xa0", " ")


def sponsorship(posting: str) -> str | None:
    """'yes', 'no' or None, from the posting's own sentences."""
    said: set[str] = set()
    for sentence in re.split(r"(?<=[.!?])\s+|\n", plain(posting)):
        if not (SPONSOR.search(sentence) and ABOUT_VISAS.search(sentence)):
            continue
        if UNSURE.search(sentence):  # first: "may but isn't obliged to sponsor" is no refusal
            said.add("unsure")
        elif NO.search(sentence):
            said.add("no")
        elif YES.search(sentence):
            said.add("unsure" if LIMITED.search(sentence) else "yes")
    return said.pop() if len(said) == 1 and said <= {"yes", "no"} else None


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


def parse(system: str, data) -> list[dict]:
    """A board's answer as openings. Raises when it isn't the shape expected, so a changed board keeps its last list."""
    out = []
    for j in data if system == "lever" else data["jobs"]:
        if system == "greenhouse":
            job_id, title, url = j["id"], j["title"], j["absolute_url"]
            place, posted = (j.get("location") or {}).get("name"), j.get("first_published")
            words = j.get("content") or ""
        elif system == "lever":
            job_id, title, url = j["id"], j["text"], j["hostedUrl"]
            place, posted = (j.get("categories") or {}).get("location"), j.get("createdAt")
            words = "\n".join([j.get("descriptionPlain") or "", *(x.get("content") or "" for x in j.get("lists") or []),
                               j.get("additionalPlain") or ""])
        else:
            if j.get("isListed") is False:
                continue
            job_id, title, url = j["id"], j["title"], j["jobUrl"]
            place, posted = j.get("location"), j.get("publishedAt")
            words = j.get("descriptionPlain") or j.get("descriptionHtml") or ""
        if not (one_line(title) and str(url).startswith("https://")):
            continue
        out.append({"job_id": str(job_id), "title": one_line(title), "place": one_line(place),
                    "us": int(bool(US.search(str(place or "")))),
                    "posted": eastern_day(posted) if posted else None, "url": str(url), "sponsor": sponsorship(words)})
    return out


def read_board(system: str, board: str) -> list[dict]:
    url = URLS[system].format(board)
    if not robots_allowed(url):
        raise RuntimeError("robots.txt says no")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        body = r.read()
    try:
        data = json.loads(body)
    except ValueError:
        if CHECK.search(body.decode("utf-8", "replace")):
            raise Refused("a bot check") from None
        raise
    return parse(system, data)


def store(db, entry: dict, openings: list[dict], read_day: str, read_at: int) -> None:
    """One board's list in place of its last one."""
    cols = ("employer_slug", "system", "board", "job_id", "title", "place", "us", "posted", "url", "sponsor", "read_day", "read_at")
    sql = f"INSERT OR REPLACE INTO {TABLE} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})"
    rows = [{**o, "employer_slug": slug, "system": entry["system"], "board": entry["board"],
             "read_day": read_day, "read_at": read_at} for slug in entry["employers"] for o in openings]
    run_stmts(db, (stmt(sql, [r[c] for c in cols]) for r in rows), per_request=200)
    db.execute(f"DELETE FROM {TABLE} WHERE system = ? AND board = ? AND read_at < ?",
               [entry["system"], entry["board"], read_at])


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
    """Every listed board read and stored: the openings, the boards not read, and those left alone for good."""
    held = {(str(s), str(b)) for s, b in query_rows(db, "SELECT system, board FROM job_boards_stopped")}
    failed: list[str] = []
    stopped: list[str] = []
    total = 0
    for entry in boards:
        name = f"{entry['system']}/{entry['board']}"
        if (entry["system"], entry["board"]) in held:
            stopped.append(name)
            continue
        try:
            openings = read_board(entry["system"], entry["board"])
            store(db, entry, openings, today, int(time.time() * 1000))
            total += len(openings)
            print(f"  {name}: {len(openings):,}", flush=True)
        except Exception as e:  # noqa: BLE001 - one board's failure keeps its last list and the others are read
            failed.append(name)
            print(f"::warning::{name}: {type(e).__name__}: {str(e)[:150]}", flush=True)
            if isinstance(e, Refused) or (isinstance(e, urllib.error.HTTPError) and e.code in (401, 403)):
                db.execute("INSERT OR REPLACE INTO job_boards_stopped (system, board, day, why) VALUES (?, ?, ?, ?)",
                           [entry["system"], entry["board"], today, str(e)[:150]])
        time.sleep(PACE_S)
    return total, failed, stopped


def main() -> int:
    started = time.time()
    db = Database()
    db.execute(DDL, [])
    db.execute(DDL_STOPPED, [])
    boards = json.loads(BOARDS.read_text())
    today = today_et().isoformat()
    total, failed, stopped = read_all(db, boards, today)
    read = len(boards) - len(failed) - len(stopped)
    note = f"{total:,} openings from {read} of {len(boards)} boards"
    if failed:
        note += f"; not read: {', '.join(failed)}"
    if stopped:
        note += f"; refused before and left alone until someone looks: {', '.join(stopped)}"
    if read:
        stamp_freshness(db, DATASET, as_of=today, source="Employers' own job lists", cadence="Daily", note=note, max_age_days=3)
    try:
        refreshed = refresh(db, sorted({s for b in boards for s in b["employers"]}))
    except Exception as e:  # noqa: BLE001 - the lists are stored; the run says the pages weren't told
        refreshed = f"{NOT_REFRESHED}{type(e).__name__}"
    note += f"; {refreshed}"
    bad = bool(failed or stopped) or refresh_refused(refreshed)
    record_run(db, SCRIPT, status="partial" if bad else "ok", rows_written=total, note=note, started_at=started)
    print(note, flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
