"""Google Search Console's figures for permtracker.app, kept day by day, and the weekly read of what lost or gained.

Each run reads the last few days whose figures Google calls final (they settle about two to three days late): clicks,
impressions and the average position, by page and by query, into `gsc_pages` and `gsc_queries`, and each page's figures
split by country and by device into `gsc_page_segments`. Then it compares the last seven stored days with the seven
before them and writes perm_docs['gsc_weekly']: the pages that lost the most impressions and the ones that gained, the
queries that lost and gained, the queries grouped by what the person wants, and the pages on Google's first page that
few people click. The morning report reads that document.

Run by permtracker-gsc.timer on the server, the key handed over by systemd (lib_gsc.py). Runs on the Mac too.

Usage:
    python3 scripts/gsc_pull.py                 # the last 4 settled days, then the weekly read
    python3 scripts/gsc_pull.py --days 30       # a backfill
    python3 scripts/gsc_pull.py --dry-run       # read and print counts; no database

Tests: python3 scripts/test_gsc_pull.py
"""
from __future__ import annotations

import argparse
import datetime as dt
import os
import re
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_gsc  # noqa: E402
from lib_db import Database, et_today, nothing_read, query_dicts, read_doc, record_run, write_doc  # noqa: E402
from lib_reference import sync_rows  # noqa: E402

SCRIPT = "gsc_pull.py"
#: Google's final figures trail by about this many days.
SETTLE_DAYS = 3
WEEK = 7
#: Google keeps 16 months of figures; so do we (about 3 million rows a year across pages and queries).
KEEP_DAYS = 490
#: A page or query counts in the weekly read once it had this many impressions in either week.
MIN_IMPRESSIONS = 100
TOP = 20
#: A page's countries past its busiest COUNTRIES_PER_PAGE on a day are kept as one OTHER row, so a page holds at most
#: COUNTRIES_PER_PAGE + 1 country rows and 3 device rows (desktop, mobile, tablet) a day, however many countries saw it.
COUNTRIES_PER_PAGE = 5
OTHER = "other"
#: Google's first page: an average position of 10 or better.
PAGE_ONE = 10.0
#: A first-page page is named when its click-through is under this share of the typical one at its position.
LOW_CTR_SHARE = 0.5
#: The typical click-through at a position is the median of our own pages there that week, once this many share it.
MIN_PEERS = 5
#: What a person searching wants, first match wins: a "priority date calculator" wants a calculator, "how long does
#: PERM take" wants a time, not a how-to.
#: Our name as people type it, the one rule for it: "perm tracker", "permtracker.app", "prem tracker", "perm-traker". The
#: ending is needed: "perm track" and "perm tracking" are also things people look for by other names.
OUR_NAME = r"p(?:er|re)m[ ._-]?tra(?:ck|c|k)(?:er|or|r|et)"
INTENTS = tuple((name, re.compile(pattern)) for name, pattern in (
    ("our name", OUR_NAME),
    ("a calculator", r"calculat|estimator"),
    ("a date in the bulletin", r"bulletin|priority date|cut ?off|\bpd\b|final action|dates for filing|retrogress"),
    ("how long it takes", r"how long|processing time|wait(ing)? time|timeline|when will|queue|how much time"),
    ("my case's status", r"status|\btrack|my case|case check|check case|receipt number|\b[aig]-\d{3}-\d{5}"),
    ("how to", r"^(how|what|can|do|does|is|why|should)\b|how to|requirements|\bguide\b|meaning| vs\.? "),
    ("an employer's record", r"employer|company|sponsor|\bllc\b|\binc\b|\bcorp|law firm|attorney|lawyer|layoff|salar|\blca\b|filings"),
))
OTHER_INTENT = "something else"
#: The searches of someone ready to use the site: their case, a calculator, a time. (Ours by name already lands on us.)
READY = ("my case's status", "a calculator", "how long it takes")
#: Near the top but under it, where moving up a few places brings the most new clicks for the work.
NEAR = (4.0, 15.0)
NEAR_TOP = 10
#: The first three results: an average position of 3 or better.
TOP_THREE = 3.0
#: The admin's Google part (perm_docs['gsc_search']): a search has a place in a week once it was shown this often in it,
#: this many moves are named each way, and its lines run this many days.
PLACE_MIN = 10
MOVED_MOST = 5
SPLIT_DAYS = 90
SEARCH_DOC = "gsc_search"


def intent_of(query: str) -> str:
    """The group a search belongs to, by what the person wants."""
    q = query.lower()
    return next((name for name, pattern in INTENTS if pattern.search(q)), OTHER_INTENT)


def is_ours(query: str) -> bool:
    """Whether a search holds our name."""
    return re.search(OUR_NAME, query.lower()) is not None


def name_split(queries) -> list[int]:
    """(query, clicks, impressions) rows as [clicks, impressions] on our name, then [clicks, impressions] on the rest."""
    out = [0, 0, 0, 0]
    for query, clicks, shown in queries:
        at = 0 if is_ours(query) else 2
        out[at] += int(clicks)
        out[at + 1] += int(shown)
    return out


def search_week(queries: list[dict], end: str) -> dict:
    """The week ending on `end` beside the one before it, over the searches Google names: clicks and impressions on our
    name and on the rest, how many searches we averaged a place on the first page for, and the ones whose place moved
    most. A search needs PLACE_MIN impressions in a week to have a place in it, and in both weeks to have moved."""
    end_day = dt.date.fromisoformat(end)
    this_from = (end_day - dt.timedelta(days=WEEK - 1)).isoformat()
    last_from = (end_day - dt.timedelta(days=2 * WEEK - 1)).isoformat()
    weeks = _weeks(queries, "query", this_from, last_from, end)
    split = [name_split((q, clicks, shown) for q, (shown, clicks, _) in w.items()) for w in weeks]
    places = [{q: round(weighted / shown, 1) for q, (shown, _, weighted) in w.items() if shown >= PLACE_MIN} for w in weeks]
    before, now = places
    moves = [{"query": q, "from": before[q], "to": now[q], "impressions": weeks[1][q][0], "clicks": weeks[1][q][1]}
             for q in now if q in before and now[q] != before[q]]
    moves.sort(key=lambda m: (m["to"] - m["from"], -m["impressions"], m["query"]))
    read = {str(r["day"]) for r in queries}
    return {
        "week": [this_from, end], "daysRead": [sum(last_from <= d < this_from for d in read), sum(this_from <= d <= end for d in read)],
        "ours": {"clicks": [w[0] for w in split], "impressions": [w[1] for w in split]},
        "rest": {"clicks": [w[2] for w in split], "impressions": [w[3] for w in split]},
        "topThree": [sum(1 for v in w.values() if v <= TOP_THREE) for w in places],
        "restOfPageOne": [sum(1 for v in w.values() if TOP_THREE < v <= PAGE_ONE) for w in places],
        "up": [m for m in moves if m["to"] < m["from"]][:MOVED_MOST],
        "down": [m for m in reversed(moves) if m["to"] > m["from"]][:MOVED_MOST],
    }


def split_days(db, held: dict | None, read_days: list[str]) -> list[list]:
    """The newest SPLIT_DAYS days as [day, our clicks, our impressions, the rest's clicks, the rest's impressions],
    oldest first. A day is read once, one short read each, then kept: the days just pulled are read again, and every day
    is when the rule for our name has changed."""
    newest = dt.date.fromisoformat(max(read_days))
    wanted = [(newest - dt.timedelta(days=i)).isoformat() for i in range(SPLIT_DAYS - 1, -1, -1)]
    kept = {r[0]: r for r in (held or {}).get("days") or []} if (held or {}).get("rule") == OUR_NAME else {}
    out = []
    for day in wanted:
        if day in kept and day not in read_days:
            out.append(kept[day])
            continue
        rows = query_dicts(db, "SELECT query, clicks, impressions FROM gsc_queries WHERE day = ?", [day])
        if rows:
            out.append([day, *name_split((str(r["query"]), r["clicks"], r["impressions"]) for r in rows)])
    return out


def intent_groups(before: dict, now: dict) -> list[dict]:
    """Every query's week, summed by intent: clicks, impressions and the position averaged over impressions, this week
    beside the week before. `before` and `now` are _weeks' per-query totals."""
    groups: dict[str, list] = {}
    for week, totals in enumerate((before, now)):
        for query, (shown, clicks, weighted) in totals.items():
            got = groups.setdefault(intent_of(query), [[0, 0, 0.0], [0, 0, 0.0]])[week]
            got[0] += shown
            got[1] += clicks
            got[2] += weighted
    out = []
    for name, (a, b) in groups.items():
        out.append({"intent": name, "impressions": [a[0], b[0]], "clicks": [a[1], b[1]],
                    "position": [round(w[2] / w[0], 1) if w[0] and w[2] else None for w in (a, b)]})
    out.sort(key=lambda g: (-g["impressions"][1], g["intent"]))
    return out


def near_wins(now: dict) -> list[dict]:
    """The week's searches by people ready to use the site that we rank 4th to 15th for, most seen first."""
    out = []
    for query, (shown, clicks, weighted) in now.items():
        position = round(weighted / shown, 1) if shown else 0.0
        if shown >= MIN_IMPRESSIONS and NEAR[0] <= position <= NEAR[1] and intent_of(query) in READY:
            out.append({"query": query, "impressions": shown, "clicks": clicks, "position": position})
    return sorted(out, key=lambda q: (-q["impressions"], q["query"]))[:NEAR_TOP]


DDL = [
    """CREATE TABLE IF NOT EXISTS gsc_pages (
        day TEXT NOT NULL, page TEXT NOT NULL, clicks INTEGER NOT NULL, impressions INTEGER NOT NULL,
        position REAL NOT NULL, PRIMARY KEY (day, page))""",
    """CREATE TABLE IF NOT EXISTS gsc_queries (
        day TEXT NOT NULL, query TEXT NOT NULL, clicks INTEGER NOT NULL, impressions INTEGER NOT NULL,
        position REAL NOT NULL, PRIMARY KEY (day, query))""",
    """CREATE TABLE IF NOT EXISTS gsc_page_segments (
        day TEXT NOT NULL, page TEXT NOT NULL, kind TEXT NOT NULL, segment TEXT NOT NULL, clicks INTEGER NOT NULL,
        impressions INTEGER NOT NULL, position REAL NOT NULL, PRIMARY KEY (day, page, kind, segment))""",
    """CREATE TABLE IF NOT EXISTS gsc_days (
        day TEXT PRIMARY KEY, clicks INTEGER NOT NULL, impressions INTEGER NOT NULL)""",
]
SEGMENT_COLS = ("day", "page", "kind", "segment", "clicks", "impressions", "position")
#: Each split the API is asked for: the kind stored, its dimensions, and how many of a page's rows are kept by name.
SEGMENTS = (("country", ["page", "country"], COUNTRIES_PER_PAGE), ("device", ["page", "device"], None))
TABLES = ("gsc_pages", "gsc_queries", "gsc_page_segments", "gsc_days")
#: Older days given their total in one run, one short read each, so a page never adds up a hundred thousand rows.
TOTALS_PER_RUN = 120


def settled_days(today: dt.date, days: int) -> list[str]:
    """The `days` newest days Google has settled, oldest first."""
    last = today - dt.timedelta(days=SETTLE_DAYS)
    return [(last - dt.timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]


def as_rows(day: str, api_rows: list[dict]) -> list[tuple]:
    """The API's rows for one day as (day, key, clicks, impressions, position)."""
    return [(day, r["keys"][0], int(r["clicks"]), int(r["impressions"]), round(float(r["position"]), 2)) for r in api_rows]


def segment_rows(day: str, kind: str, api_rows: list[dict], keep: int | None = None) -> list[tuple]:
    """The API's (page, segment) rows for one day as (day, page, kind, segment, clicks, impressions, position). With
    `keep`, a page's segments past its `keep` busiest (by impressions, then clicks) become one OTHER row: clicks and
    impressions summed, the position averaged over impressions, as Google averages it. One segment past `keep` stays
    as itself, since folding it saves no row."""
    by_page: dict[str, list[tuple]] = {}
    for r in api_rows:
        page, segment = r["keys"][0], r["keys"][1]
        by_page.setdefault(page, []).append((segment, int(r["clicks"]), int(r["impressions"]), float(r["position"])))
    out: list[tuple] = []
    for page, segs in by_page.items():
        segs.sort(key=lambda s: (-s[2], -s[1], s[0]))
        named, rest = (segs, []) if keep is None or len(segs) <= keep + 1 else (segs[:keep], segs[keep:])
        out.extend((day, page, kind, s, c, i, round(p, 2)) for s, c, i, p in named)
        if rest:
            shown = sum(s[2] for s in rest)
            position = sum(s[3] * s[2] for s in rest) / shown if shown else sum(s[3] for s in rest) / len(rest)
            out.append((day, page, kind, OTHER, sum(s[1] for s in rest), shown, round(position, 2)))
    return out


def store_totals(db, read_days: list[str]) -> int:
    """Each day's clicks and impressions over every page, into gsc_days: the days just read, then the newest older days
    still without one."""
    newest = dt.date.fromisoformat(max(read_days))
    held = {str(r["day"]) for r in query_dicts(db, "SELECT day FROM gsc_days", [])}
    older = [d for d in ((newest - dt.timedelta(days=i)).isoformat() for i in range(KEEP_DAYS)) if d not in held and d not in read_days]
    done = 0
    for day in [*read_days, *older[:TOTALS_PER_RUN]]:
        [got] = query_dicts(db, "SELECT COUNT(*) AS n, SUM(clicks) AS clicks, SUM(impressions) AS shown FROM gsc_pages WHERE day = ?", [day])
        if not int(got["n"]):
            continue
        db.execute("INSERT OR REPLACE INTO gsc_days (day, clicks, impressions) VALUES (?, ?, ?)",
                   [day, int(got["clicks"]), int(got["shown"])])
        done += 1
    return done


def top_three(totals: dict) -> int:
    """How many searches, each seen MIN_IMPRESSIONS times or more in the week, we averaged a place in the first three for."""
    return sum(1 for shown, _, weighted in totals.values() if shown >= MIN_IMPRESSIONS and 0 < weighted / shown <= TOP_THREE)


def _weeks(rows: list[dict], key: str, this_from: str, last_from: str, end: str) -> tuple[dict, dict]:
    """Each key's [impressions, clicks, impressions times position] in the week before and in this week."""
    before: dict[str, list] = {}
    now: dict[str, list] = {}
    for r in rows:
        day = str(r["day"])
        if day < last_from or day > end:
            continue
        got = (now if day >= this_from else before).setdefault(str(r[key]), [0, 0, 0.0])
        shown = int(r["impressions"])
        got[0] += shown
        got[1] += int(r["clicks"])
        got[2] += shown * float(r.get("position") or 0)
    return before, now


def _moves(before: dict, now: dict, key: str) -> tuple[list[dict], list[dict]]:
    """The keys that lost the most impressions and the ones that gained the most, each over the floor in either week."""
    moves = []
    for k in set(now) | set(before):
        a, b = before.get(k, [0, 0, 0.0]), now.get(k, [0, 0, 0.0])
        if max(a[0], b[0]) < MIN_IMPRESSIONS:
            continue
        moves.append({key: k, "before": a[0], "after": b[0], "change": b[0] - a[0], "clicksBefore": a[1], "clicksAfter": b[1]})
    moves.sort(key=lambda m: (m["change"], m[key]))
    return [m for m in moves if m["change"] < 0][:TOP], [m for m in reversed(moves) if m["change"] > 0][:TOP]


def low_click_through(now: dict) -> list[dict]:
    """This week's pages on Google's first page whose click-through is under LOW_CTR_SHARE of the typical one at their
    position. Typical is our own pages' median at the same whole position, so no outside table of click rates is
    assumed. A page Google shows as a sitelink under a search for the site's own name reads this way too: read its
    queries before changing it."""
    pages = []
    for page, (shown, clicks, weighted) in now.items():
        position = weighted / shown if shown else 0.0
        if shown >= MIN_IMPRESSIONS and 0 < position <= PAGE_ONE:
            pages.append((page, shown, clicks, position, clicks / shown))
    spots: dict[int, list[float]] = {}
    for p in pages:
        spots.setdefault(int(p[3] + 0.5), []).append(p[4])
    typical = {spot: statistics.median(rates) for spot, rates in spots.items() if len(rates) >= MIN_PEERS}
    out = []
    for page, shown, clicks, position, rate in pages:
        usual = typical.get(int(position + 0.5))
        if usual is None or rate >= LOW_CTR_SHARE * usual:
            continue
        out.append({"page": page, "position": round(position, 1), "impressions": shown, "clicks": clicks,
                    "ctr": round(rate, 4), "typicalCtr": round(usual, 4), "missedClicks": round(usual * shown - clicks)})
    out.sort(key=lambda m: (-m["missedClicks"], m["page"]))
    return out[:TOP]


def weekly(pages: list[dict], end: str, queries: list[dict] = ()) -> dict:
    """Last seven days against the seven before, ending on `end` (an Eastern day): the pages and queries that lost the
    most impressions and those that gained, and the first-page pages few people click."""
    end_day = dt.date.fromisoformat(end)
    this_from = (end_day - dt.timedelta(days=WEEK - 1)).isoformat()
    last_from = (end_day - dt.timedelta(days=2 * WEEK - 1)).isoformat()
    before, now = _weeks(pages, "page", this_from, last_from, end)
    lost, gained = _moves(before, now, "page")
    queries_before, queries_now = _weeks(list(queries), "query", this_from, last_from, end)
    queries_lost, queries_gained = _moves(queries_before, queries_now, "query")
    total = lambda d, i: sum(v[i] for v in d.values())  # noqa: E731
    return {
        "week": [this_from, end], "weekBefore": [last_from, (end_day - dt.timedelta(days=WEEK)).isoformat()],
        "impressions": [total(before, 0), total(now, 0)], "clicks": [total(before, 1), total(now, 1)],
        "lost": lost, "gained": gained, "queriesLost": queries_lost, "queriesGained": queries_gained,
        "intents": intent_groups(queries_before, queries_now), "nearWins": near_wins(queries_now),
        "lowClickThrough": low_click_through(now), "topThree": [top_three(queries_before), top_three(queries_now)],
    }


def main(argv: list[str] | None = None, db=None, fetch=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--days", type=int, default=4)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    started = time.time()
    days = settled_days(dt.date.fromisoformat(et_today()), args.days)
    if fetch is None:
        token = lib_gsc.access_token()
        fetch = lambda day, dims: lib_gsc.all_rows(token, day, day, dims)  # noqa: E731
    read = {}
    for day in days:
        segments = [r for kind, dims, keep in SEGMENTS for r in segment_rows(day, kind, fetch(day, dims), keep)]
        read[day] = (as_rows(day, fetch(day, ["page"])), as_rows(day, fetch(day, ["query"])), segments)
    for day, (p, q, s) in read.items():
        print(f"{day}: {len(p):,} pages, {len(q):,} queries, {len(s):,} page rows by country and device, "
              f"{sum(r[2] for r in p):,} clicks")
    if args.dry_run:
        return 0
    # These days are settled, so one with no page at all is an answer that failed. Written, it would empty that day.
    empty = [day for day, (p, _q, _s) in read.items() if not p]
    if len(empty) == len(read):
        nothing_read(db or Database(), SCRIPT, 0, f"no page on any of {len(empty)} settled days", started_at=started)
        return 1
    read = {day: got for day, got in read.items() if day not in empty}
    db = db or Database()
    db.script(DDL)
    written = 0
    for day, (p, q, s) in read.items():
        for table, key, rows in (("gsc_pages", "page", p), ("gsc_queries", "query", q)):
            got = sync_rows(db, table, ("day", key), ("day", key, "clicks", "impressions", "position"), rows,
                            scope_sql="day = ?", scope_args=[day])
            written += got["written"] + got["deleted"]
        got = sync_rows(db, "gsc_page_segments", SEGMENT_COLS[:4], SEGMENT_COLS, s, scope_sql="day = ?", scope_args=[day])
        written += got["written"] + got["deleted"]
    written += store_totals(db, list(read))
    horizon = (dt.date.fromisoformat(days[-1]) - dt.timedelta(days=KEEP_DAYS)).isoformat()
    for table in TABLES:
        db.execute(f"DELETE FROM {table} WHERE day < ?", [horizon])
    end = days[-1]
    since = (dt.date.fromisoformat(end) - dt.timedelta(days=2 * WEEK - 1)).isoformat()
    pages = query_dicts(db, "SELECT day, page, clicks, impressions, position FROM gsc_pages WHERE day >= ? AND day <= ?",
                        [since, end])
    queries = query_dicts(db, "SELECT day, query, clicks, impressions, position FROM gsc_queries WHERE day >= ? AND day <= ?",
                          [since, end])
    doc = {**weekly(pages, end, queries), "computedAt": int(time.time() * 1000)}
    write_doc(db, "gsc_weekly", doc)
    write_doc(db, SEARCH_DOC, {**search_week(queries, end), "rule": OUR_NAME,
                               "days": split_days(db, read_doc(db, SEARCH_DOC), list(read)), "computedAt": doc["computedAt"]})
    note = (f"{days[0]} to {end}; week {doc['week'][0]} to {end}: {doc['impressions'][1]:,} impressions "
            f"({doc['impressions'][1] - doc['impressions'][0]:+,}), {len(doc['lost'])} pages lost, {len(doc['gained'])} gained")
    if doc["queriesLost"]:
        note += f", {len(doc['queriesLost'])} queries lost"
    if doc["lowClickThrough"]:
        note += f", {len(doc['lowClickThrough'])} first-page pages with few clicks"
    if empty:
        note += f"; read nothing for {', '.join(empty)}, left as stored"
    print(note)
    record_run(db, SCRIPT, status="partial" if empty else "ok", rows_written=written, note=note, started_at=started)
    return 1 if empty else 0


if __name__ == "__main__":
    sys.exit(main())
