"""Which of our pages Google has indexed, from Search Console's URL Inspection API, up to 1,900 pages a day.

Each run inspects the pages that are due: every page in the page record (scripts/known-routes.json) and the pages
Google showed most over the last 28 days (gsc_pages), each at most once a week, never-inspected ones first. One row per
page is kept in `gsc_index` (its verdict, coverage, last crawl and both canonicals, plus the verdict before), and
perm_docs['gsc_index'] holds the summary the morning report reads: how many of our own pages are indexed, the ones that
aren't, any that left the index since their last inspection, and any Google files under a different address.

The API allows 2,000 inspections a day and 600 a minute per property; a run takes at most BUDGET, so a person can still
inspect by hand, starts its calls at least PACE_S apart, and stops itself after RUN_MINUTES. Its token is renewed before
the hour it lives runs out. Run after gsc_pull.py by permtracker-gsc.service on the server (the same key). Runs on the
Mac too.

Usage:
    python3 scripts/gsc_inspect.py                # the pages due today
    python3 scripts/gsc_inspect.py --budget 20    # fewer
    python3 scripts/gsc_inspect.py --dry-run      # list what's due; no API calls, no writes

Tests: python3 scripts/test_gsc_inspect.py
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_gsc  # noqa: E402
from lib_db import Database, et_today, query_dicts, query_rows, record_run, write_doc  # noqa: E402

SCRIPT = "gsc_inspect.py"
ORIGIN = lib_gsc.ORIGIN
#: Inspections a run may use: Google's URL Inspection quota is 2,000 a day and 600 a minute per property
#: (developers.google.com/webmaster-tools/limits, read Dec 21 2026), and 100 a day are left for a person inspecting by
#: hand. A 429 answer ends the run as the daily limit.
BUDGET = 1900
#: Calls start at least this many seconds apart: at most 400 a minute, two thirds of the per-minute quota.
PACE_S = 0.15
#: A run stops itself after this long, names the cap and records ok. permtracker-gsc.service's TimeoutStartSec sits
#: above it (test_gsc_inspect.py holds that), so systemd never kills a run before its summary is written.
RUN_MINUTES = 100
#: A page is inspected again once its last inspection is this old.
EVERY_DAYS = 7
#: Google's busiest pages over this many days join the list, up to TOP_PAGES of them: with our own ~240 pages, about
#: what a week of BUDGET covers, so each page on the list is inspected about once a week.
WINDOW_DAYS = 28
TOP_PAGES = 13000
#: This many failed calls in a row ends the run (the key, the network or the API is down, not one page).
MAX_FAILS_IN_A_ROW = 5
ROUTES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "known-routes.json")

DDL = [
    """CREATE TABLE IF NOT EXISTS gsc_index (
        url TEXT PRIMARY KEY, day TEXT NOT NULL, verdict TEXT NOT NULL, prev_verdict TEXT, coverage TEXT,
        indexing_state TEXT, robots TEXT, fetch_state TEXT, last_crawl TEXT, google_canonical TEXT,
        user_canonical TEXT, crawled_as TEXT)""",
]
COLUMNS = ("url", "day", "verdict", "coverage", "indexing_state", "robots", "fetch_state", "last_crawl",
           "google_canonical", "user_canonical", "crawled_as")


def candidates(routes: list[str], top_pages: list[str]) -> list[str]:
    """Our own pages first, as full addresses, then Google's busiest; each once, and only pages on the site."""
    out: list[str] = []
    seen: set[str] = set()
    for url in [ORIGIN + r for r in routes] + list(top_pages):
        if not url.startswith(ORIGIN + "/") or url in seen:
            continue
        seen.add(url)
        out.append(url)
    return out


def due(urls: list[str], last: dict[str, str], today: str, budget: int = BUDGET) -> list[str]:
    """The pages to inspect today: never-inspected ones in list order, then those a week old or more, oldest first."""
    cutoff = (dt.date.fromisoformat(today) - dt.timedelta(days=EVERY_DAYS)).isoformat()
    fresh = [u for u in urls if u not in last]
    stale = sorted((u for u in urls if u in last and last[u] <= cutoff), key=lambda u: last[u])
    return (fresh + stale)[:budget]


def as_record(url: str, day: str, result: dict) -> dict:
    """One inspection as a row of gsc_index. An answer with no index result is kept as UNKNOWN, never as a pass."""
    r = result.get("indexStatusResult") or {}
    return {"url": url, "day": day, "verdict": r.get("verdict") or "UNKNOWN", "coverage": r.get("coverageState"),
            "indexing_state": r.get("indexingState"), "robots": r.get("robotsTxtState"),
            "fetch_state": r.get("pageFetchState"), "last_crawl": r.get("lastCrawlTime"),
            "google_canonical": r.get("googleCanonical"), "user_canonical": r.get("userCanonical"),
            "crawled_as": r.get("crawledAs")}


def summary(rows: list[dict], route_urls: list[str], today: str) -> dict:
    """What the morning report names: our own pages indexed, the ones that aren't, pages that left the index on their
    latest inspection, and pages Google files under another address."""
    ours = set(route_urls)
    mine = [r for r in rows if r["url"] in ours]
    brief = lambda r: {"url": r["url"], "coverage": r.get("coverage"), "day": r["day"]}  # noqa: E731
    return {
        "routes": {"inspected": len(mine), "indexed": sum(1 for r in mine if r["verdict"] == "PASS")},
        "pages": len(rows),
        "notIndexed": sorted((brief(r) for r in mine if r["verdict"] != "PASS"), key=lambda d: d["url"]),
        "dropped": sorted((brief(r) for r in rows if r.get("prev_verdict") == "PASS" and r["verdict"] != "PASS"
                           and r["day"] == today), key=lambda d: d["url"]),
        "canonical": sorted(({**brief(r), "google": r["google_canonical"]} for r in rows
                             if r.get("google_canonical") and r.get("user_canonical")
                             and r["google_canonical"] != r["user_canonical"]), key=lambda d: d["url"]),
    }


def store(db, rec: dict) -> None:
    """Write one inspection, keeping the verdict it replaces in prev_verdict."""
    cols = ", ".join(COLUMNS)
    marks = ", ".join("?" for _ in COLUMNS)
    updates = ", ".join(f"{c} = excluded.{c}" for c in COLUMNS if c != "url")
    db.execute(f"INSERT INTO gsc_index ({cols}) VALUES ({marks}) ON CONFLICT(url) DO UPDATE SET "
               f"prev_verdict = gsc_index.verdict, {updates}", [rec[c] for c in COLUMNS])


def run(todo: list[str], inspect, keep, clock=time.monotonic, sleep=time.sleep, pace_s: float = PACE_S,
        max_s: float = RUN_MINUTES * 60) -> tuple[int, int, str]:
    """Inspect each page in turn, the calls at least pace_s apart, handing each answer to keep(url, result). Stops at
    Google's daily limit (a 429), after MAX_FAILS_IN_A_ROW failed calls in a row, or once the run has taken max_s.
    Returns (inspected, failed, why it stopped early or "")."""
    done = failed = in_a_row = 0
    began = clock()
    last = None
    for url in todo:
        now = clock()
        if now - began >= max_s:
            return done, failed, f"the run's {max_s / 60:.0f}-minute cap"
        if last is not None and now - last < pace_s:
            sleep(pace_s - (now - last))
        last = clock()
        try:
            keep(url, inspect(url))
            done += 1
            in_a_row = 0
        except urllib.error.HTTPError as exc:
            failed += 1
            in_a_row += 1
            if exc.code == 429:
                return done, failed, "Google's daily inspection limit reached"
        except (urllib.error.URLError, TimeoutError, ValueError):
            failed += 1
            in_a_row += 1
        if in_a_row >= MAX_FAILS_IN_A_ROW:
            return done, failed, f"{MAX_FAILS_IN_A_ROW} failed calls in a row"
    return done, failed, ""


def main(argv: list[str] | None = None, db=None, inspect=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--budget", type=int, default=BUDGET)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    started = time.time()
    today = et_today()
    with open(ROUTES_FILE, encoding="utf-8") as f:
        routes = json.load(f)
    db = db or Database()
    db.script(DDL)
    since = (dt.date.fromisoformat(today) - dt.timedelta(days=WINDOW_DAYS)).isoformat()
    top = [r[0] for r in query_rows(db, "SELECT page FROM gsc_pages WHERE day >= ? GROUP BY page "
                                        "ORDER BY SUM(impressions) DESC LIMIT ?", [since, TOP_PAGES])]
    urls = candidates(routes, top)
    last = {str(r[0]): str(r[1]) for r in query_rows(db, "SELECT url, day FROM gsc_index")}
    # A second run on one day spends only what the first left of the day's allowance.
    already = sum(1 for day in last.values() if day == today)
    todo = due(urls, last, today, max(0, args.budget - already))
    print(f"{len(urls):,} pages on the list, {already:,} inspected earlier today, {len(todo):,} due now")
    if args.dry_run:
        return 0
    if inspect is None:
        tokens = lib_gsc.Tokens()
        inspect = lambda url: lib_gsc.inspect(tokens.get(), url)  # noqa: E731
    done, failed, stopped = run(todo, inspect, lambda url, result: store(db, as_record(url, today, result)))
    rows = query_dicts(db, "SELECT url, day, verdict, prev_verdict, coverage, google_canonical, user_canonical FROM gsc_index")
    doc = {**summary(rows, candidates(routes, []), today), "inspectedToday": done, "failedToday": failed,
           "computedAt": int(time.time() * 1000)}
    write_doc(db, "gsc_index", doc)
    note = (f"{done} inspected, {failed} failed; our pages indexed {doc['routes']['indexed']} of "
            f"{doc['routes']['inspected']}; {len(doc['dropped'])} left the index today" + (f"; stopped: {stopped}" if stopped else ""))
    print(note)
    # A run that stopped on Google's daily limit or its own time cap did its job; calls that kept failing are a fault.
    bad = (stopped and "in a row" in stopped) or (todo and done == 0)
    record_run(db, SCRIPT, status="failed" if bad else "ok", rows_written=done, note=note, started_at=started)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
