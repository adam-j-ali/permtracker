#!/usr/bin/env python3
"""The weekly check of employers' careers pages (scripts/data/careers_pages.json).

Each entry is the page of the employer's own jobs that its site links to, on its domain or its applicant system. A page
that answers as one gets today as the day it was checked. One that is gone (404, 410, sent to a home page or to another
company's site) or that robots.txt closes is marked gone, and the site stops showing it; a later check that finds it
working brings it back. A site that refuses (401, 403, 429 or a bot check) is never asked again until someone looks and
deletes its careers_stopped row. A timeout or server error keeps the old day, and the site shows no link unchecked for
fourteen days. Nothing is deleted. Each address is asked once a run, one request at a time to a host, a second apart.

    python3 scripts/ingest_careers_links.py
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import pathlib
import re
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import purge_edge  # noqa: E402
from lib_days import today_et  # noqa: E402
from lib_db import Database, query_rows, record_run, run_stmts, stmt  # noqa: E402
from lib_dol_records import MAX_REFRESH, NOT_REFRESHED, refresh_pages, refresh_refused  # noqa: E402
from lib_gov_data import robots_allowed  # noqa: E402

SCRIPT = "ingest_careers_links.py"
PAGES = pathlib.Path(__file__).resolve().parent / "data" / "careers_pages.json"
USER_AGENT = "permtracker-ingest/1.0 (+https://permtracker.app)"
PACE_S = 1.05
TABLE = "careers_links"
DDL = f"CREATE TABLE IF NOT EXISTS {TABLE} (employer_slug TEXT PRIMARY KEY, url TEXT NOT NULL, seen_day TEXT NOT NULL, gone_day TEXT)"
DDL_STOPPED = "CREATE TABLE IF NOT EXISTS careers_stopped (host TEXT PRIMARY KEY, day TEXT NOT NULL, why TEXT NOT NULL)"
CHECK = re.compile(r"cf-challenge|challenge-platform/h/|Just a moment\.\.\.|captcha-delivery|px-captcha|Access Denied</")

WORKS, DROP, KEEP, REFUSED = "works", "drop", "keep", "refused"
CAREERS = re.compile(r"careers?\b|\bjobs?\b|\bwork(?:ing)? (?:with|for|at|here)\b|\bjoin (?:us|our|the|a)\b|employment|opportunit|recruit|\bapply\b|openings", re.I)
GONE = re.compile(r"not found|\b404\b", re.I)
JOBS_HOST = re.compile(r"^(?:www\.)?(?:\w+-)?(?:careers?|jobs?|join|work|talent|employment|recruiting)[\w-]*\.", re.I)
# Where an employer's jobs live when they aren't on its own domain.
APPLICANT_SYSTEMS = re.compile(
    r"(?:^|\.)(?:adp|applicantpro|applitrack|applytojob|ashbyhq|avature|bamboohr|breezy|catsone|csod|dayforcehcm|eightfold|governmentjobs|greenhouse|"
    r"gusto|hrmdirect|icims|isolvedhire|jazzhr|jobvite|lever|myworkdayjobs|myworkdaysite|oraclecloud|pageuppeople|paycomonline|paycor|paylocity|"
    r"peopleadmin|phenompeople|recruitee|rippling|schoolspring|smartrecruiters|successfactors|taleo|teamtailor|ukg|ultipro|workable|zohorecruit)\."
    r"(?:com|co|io|net|eu|hr|ai)$", re.I)

_hosts: dict[str, list] = {}
_hosts_lock = threading.Lock()


def judge(asked: str, final: str, body: str) -> str:
    """What a page that answered 200 is: still the careers page, or gone."""
    p = urllib.parse.urlsplit(final)
    there = p.netloc.split(":")[0]
    own_jobs = JOBS_HOST.search(there) or APPLICANT_SYSTEMS.search(there)
    if p.path.rstrip("/") == "" and urllib.parse.urlsplit(asked).path.rstrip("/") != "" and not own_jobs:
        return DROP  # sent to a home page
    heads = re.findall(r"<title[^>]*>(.{0,200}?)</title>|<h1[^>]*>(.{0,200}?)</h1>", body, re.I | re.S)
    words = " ".join(" ".join(re.sub("<[^>]+>", " ", a or b).split()) for a, b in heads)
    if GONE.search(words):
        return DROP
    if site_of(there) != site_of(host_of(asked)) and not APPLICANT_SYSTEMS.search(there):
        return DROP  # another company's site: the domain was sold, or the company was
    return WORKS if CAREERS.search(words) else DROP


def site_of(host: str) -> str:
    """The part of a host its owner registered: careers.acme.com and www.acme.com are both acme.com."""
    bits = host.lower().split(".")
    return ".".join(bits[-3:] if len(bits) > 2 and len(bits[-1]) == 2 and bits[-2] in ("co", "com", "org", "ac", "net", "k12", "gov") else bits[-2:])


def host_of(url: str) -> str:
    return urllib.parse.urlsplit(url).netloc.lower()


def check(url: str, stopped: dict[str, str]) -> str:
    """Ask one address. A refusal is added to `stopped`, and no address on that host is asked after it."""
    host = host_of(url)
    with _hosts_lock:
        held = _hosts.setdefault(host, [threading.Lock(), 0.0])
    with held[0]:
        if host in stopped:
            return REFUSED
        time.sleep(max(0.0, held[1] + PACE_S - time.time()))
        try:
            if not robots_allowed(url):
                return DROP
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read(2_000_000).decode("utf-8", "replace")
                if len(body) < 60_000 and CHECK.search(body):
                    stopped[host] = "a bot check"
                    return REFUSED
                return judge(url, r.geturl(), body)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 429) or CHECK.search(e.read(200_000).decode("utf-8", "replace")):
                stopped[host] = f"refused {e.code}"
                return REFUSED
            return DROP if e.code in (404, 410) else KEEP
        except Exception:  # noqa: BLE001 - a dropped connection says nothing about the page
            return KEEP
        finally:
            held[1] = time.time()


def check_all(db, entries: list[dict], day: str) -> list[str]:
    """Every listed address asked once, hosts that refused before left alone, new refusals recorded."""
    stopped = {str(h): str(w) for h, w in query_rows(db, "SELECT host, why FROM careers_stopped")}
    before = set(stopped)
    urls = sorted({e["url"] for e in entries})
    with cf.ThreadPoolExecutor(16) as pool:
        got = dict(zip(urls, pool.map(lambda u: check(u, stopped), urls)))
    for host in sorted(set(stopped) - before):
        db.execute("INSERT OR REPLACE INTO careers_stopped (host, day, why) VALUES (?, ?, ?)", [host, day, stopped[host]])
    return [got[e["url"]] for e in entries]


def store(db, entries: list[dict], results: list[str], day: str) -> None:
    works = [stmt(f"INSERT OR REPLACE INTO {TABLE} (employer_slug, url, seen_day, gone_day) VALUES (?, ?, ?, NULL)", [e["slug"], e["url"], day])
             for e, got in zip(entries, results) if got == WORKS]
    gone = f"UPDATE {TABLE} SET gone_day = ? WHERE employer_slug = ? AND gone_day IS NULL"
    drops = [stmt(gone, [day, e["slug"]]) for e, got in zip(entries, results) if got in (DROP, REFUSED)]
    # An address corrected in the file: the old one is no longer shown, whatever the new one answers.
    moved = [stmt(f"{gone} AND url <> ?", [day, e["slug"], e["url"]]) for e in entries]
    run_stmts(db, iter(moved + works + drops), per_request=200)
    listed = {e["slug"] for e in entries}
    for (slug,) in query_rows(db, f"SELECT employer_slug FROM {TABLE} WHERE gone_day IS NULL"):
        if str(slug) not in listed:
            db.execute(gone, [day, slug])


def refresh(db, slugs: list[str]) -> str:
    """Each listed employer's page prints the day its link was last seen."""
    page_of: dict[str, str] = {}
    for i in range(0, len(slugs), 200):
        chunk = slugs[i:i + 200]
        for s, p in query_rows(db, f"SELECT source_slug, page_slug FROM employer_page_map WHERE source_slug IN ({','.join('?' * len(chunk))})", chunk):
            page_of[str(s)] = str(p)
    pages = sorted({page_of.get(s, s) for s in slugs})
    for i in range(0, len(pages), MAX_REFRESH):
        note = refresh_pages(pages[i:i + MAX_REFRESH], SCRIPT)
        if refresh_refused(note):
            return note
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump({"paths": [f"/perm-employers/{s}" for s in pages]}, f)
        f.flush()
        return f"{NOT_REFRESHED}Cloudflare refused the purge" if purge_edge.main([f.name]) else f"{len(pages):,} pages refreshed"


def main() -> int:
    started = time.time()
    db = Database()
    db.execute(DDL, [])
    db.execute(DDL_STOPPED, [])
    entries = json.loads(PAGES.read_text())
    today = today_et().isoformat()
    results = check_all(db, entries, today)
    works, dropped, refused = results.count(WORKS), results.count(DROP), results.count(REFUSED)
    note = (f"{works:,} of {len(entries):,} careers pages working, {dropped:,} gone, {refused:,} refused, "
            f"{len(entries) - works - dropped - refused:,} unanswered")
    # Half the list failing at once is this check's fault (the network, a block on the server), not the employers'.
    bad = works < len(entries) / 2
    if not bad:
        store(db, entries, results, today)
    try:
        refreshed = refresh(db, sorted({e["slug"] for e in entries}))
    except Exception as e:  # noqa: BLE001 - the rows are stored; the run says the pages weren't told
        refreshed = f"{NOT_REFRESHED}{type(e).__name__}"
    note += f"; {refreshed}"
    bad = bad or refresh_refused(refreshed)
    record_run(db, SCRIPT, status="partial" if bad else "ok", rows_written=works, note=note, started_at=started)
    print(note, flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
