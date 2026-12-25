#!/usr/bin/env python3
"""The policy record's newest items, sent to Convex after each read of the sources, so the people who follow policy
changes hear when one is recorded (convex/policyAlerts.ts, POST /policy-update). permtracker-uscis runs it at the end of
the pass that reads them.

Only what's new in both senses goes: first held here in the last few days, and published within FRESH_DAYS of that. A
source read for the first time brings years of its past with it, and an old document is never news. A document withdrawn
before it was published is left out.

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
from lib_db import Database, et_date, query_rows  # noqa: E402
from lib_policy_feed import HIDDEN  # noqa: E402

SEEN_DAYS = 5
FRESH_DAYS = 14
MAX_ITEMS = 200
DAY_MS = 86_400_000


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


def main(argv: list[str]) -> int:
    if argv not in ([], ["--dry"]):
        print("usage: policy_update.py [--dry]")
        return 2
    now_ms = int(time.time() * 1000)
    rows = query_rows(
        Database(),
        "SELECT document_number, type, title, html_url, publication_date, status, first_seen_at FROM policy_notices "
        "WHERE first_seen_at >= ?", [now_ms - SEEN_DAYS * DAY_MS])
    items = news_items(rows, now_ms)
    if argv == ["--dry"]:
        for i in items:
            print(f"{i['day']} {i['type']}: {i['title'][:90]}")
        print(f"{len(items)} of {len(rows)} rows first held in {SEEN_DAYS} days are news")
        return 0
    got = bu.send({"items": items}, "/policy-update")
    print(f"policy update: {len(items)} items, {int(got.get('stored', 0) or 0)} new")
    return 0 if got.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
