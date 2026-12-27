#!/usr/bin/env python3
"""The policy record's newest items, sent to Convex after each read of the sources, so the people who follow policy
changes hear when one is recorded (convex/policyAlerts.ts, POST /policy-update). permtracker-uscis runs it at the end of
the pass that reads them.

Only what's new in both senses goes: first held here in the last few days, and published within FRESH_DAYS of that. A
source read for the first time brings years of its past with it, and an old document is never news. A document withdrawn
before it was published is left out.

USCIS's newest counts of pending I-485s go with them, from the days it posted them (perm_docs['i485_releases']): the
people who follow only those hear when one comes out.

It sends after every pass: an item Convex already holds tells nobody twice, and the repeat sends what a spent pool or an
address's one email a day held back.

    python3 scripts/policy_update.py          # send
    python3 scripts/policy_update.py --dry    # print what would go, send nothing
"""
from __future__ import annotations

import datetime as dt
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import block_update as bu  # noqa: E402 - the one poster to Convex's server routes (its address and secret)
from lib_days import days_between, today_et  # noqa: E402
from lib_db import Database, et_date, query_rows, read_doc  # noqa: E402
from lib_policy_feed import HIDDEN  # noqa: E402

SEEN_DAYS = 5
FRESH_DAYS = 14
MAX_ITEMS = 200
DAY_MS = 86_400_000
# A new count of pending I-485s, as convex/lib/policyAlerts.ts names it, and the page that answers it.
COUNT_TYPE = "I-485 inventory"
COUNT_PAGE = "https://permtracker.app/tools/i485-queue-position"


def news_items(rows: list[list], now_ms: int) -> list[dict]:
    """The rows (document_number, type, title, html_url, publication_date, status, first_seen_at) that are news now, the
    newest first. A filed document's publication day may be ahead; one published long before we first held it is not."""
    out = []
    for number, kind, title, url, day, status, seen in rows:
        if not (number and kind and title and url and day) or seen in (None, "") or status in ("withdrawn", HIDDEN):
            continue
        seen_ms = int(seen)
        if seen_ms < now_ms - SEEN_DAYS * DAY_MS:
            continue
        try:
            published = dt.date.fromisoformat(str(day)[:10])
            held = et_date(seen_ms)
        except ValueError:
            continue
        if (dt.date.fromisoformat(str(held)) - published).days > FRESH_DAYS:
            continue
        out.append({"documentNumber": number, "type": kind, "title": title, "url": url, "day": str(day)[:10], "seen": seen_ms})
    out.sort(key=lambda i: -i["seen"])
    return [{k: v for k, v in i.items() if k != "seen"} for i in out[:MAX_ITEMS]]


def printed(day: str) -> str:
    """"2026-11-09" as a sentence says it: "November 9, 2026"."""
    d = dt.date.fromisoformat(day)
    return f"{d:%B} {d.day}, {d.year}"


def count_items(releases: dict, totals: dict[str, int], today: str) -> list[dict]:
    """USCIS's counts of pending I-485s it posted in the last FRESH_DAYS, each against the last whole count before it: a
    count whose file came short (short_counts, scripts/ingest_i485_inventory.py) is compared with nothing."""
    short = releases.get("short", {})
    whole = [d for d in sorted(totals) if d not in short]
    out = []
    for as_of, day in releases.get("posted", {}).items():
        age = days_between(day, today)
        if as_of not in totals or age is None or not 0 <= age <= FRESH_DAYS:
            continue
        before = max((d for d in whole if d < as_of), default=None) if as_of in whole else None
        title = f"{totals[as_of]:,} employment-based I-485s were pending on {printed(as_of)}"
        if before:
            way = "up" if totals[as_of] >= totals[before] else "down"
            title += f", {way} from {totals[before]:,} on {printed(before)}"
        out.append({"documentNumber": f"i485-inventory-{as_of}", "type": COUNT_TYPE, "title": title, "url": COUNT_PAGE, "day": day})
    return out


def main(argv: list[str]) -> int:
    if argv not in ([], ["--dry"]):
        print("usage: policy_update.py [--dry]")
        return 2
    now_ms = int(time.time() * 1000)
    db = Database()
    rows = query_rows(
        db,
        "SELECT document_number, type, title, html_url, publication_date, status, first_seen_at FROM policy_notices "
        "WHERE first_seen_at >= ?", [now_ms - SEEN_DAYS * DAY_MS])
    totals = {str(a): int(n) for a, n in query_rows(db, "SELECT as_of, sum(count) FROM i485_inventory GROUP BY as_of")}
    items = news_items(rows, now_ms) + count_items(read_doc(db, "i485_releases") or {}, totals, today_et().isoformat())
    if argv == ["--dry"]:
        for i in items:
            print(f"{i['day']} {i['type']}: {i['title'][:90]}")
        print(f"{len(items)} to send, from {len(rows)} rows first held in {SEEN_DAYS} days and {len(totals)} I-485 counts")
        return 0
    got = bu.send({"items": items}, "/policy-update")
    print(f"policy update: {len(items)} items, {int(got.get('stored', 0) or 0)} new")
    return 0 if got.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
