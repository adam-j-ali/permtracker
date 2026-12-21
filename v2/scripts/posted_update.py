#!/usr/bin/env python3
"""USCIS's newest posted processing times, sent to Convex after each posted-times load, so the people who follow a
form's or a field office's posted time hear when USCIS posts a different figure (convex/postedAlerts.ts,
POST /posted-update). permtracker-uscis runs it after ingest_uscis_posted_times.py. Figures only: the newest posting's
rows from perm_docs['uscis_posted_times'], as the pages read them.

It sends after every run, not only after a new posting: a posting Convex already holds tells nobody twice, and the
repeat sends what a spent pool or an address's one email a day held back.

    python3 scripts/posted_update.py          # send
    python3 scripts/posted_update.py --dry    # print the body's size, send nothing
"""
from __future__ import annotations

import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import block_update as bu  # noqa: E402 - the one poster to Convex's server routes (its address and secret)
from lib_db import Database, read_doc  # noqa: E402

DOC = "uscis_posted_times"
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FIELDS = ("form", "subtype", "office", "posted", "postedText", "label", "officeLabel")


def posted_body(doc: dict | None) -> dict | None:
    """The update's body: USCIS's posting date and each row of its newest posting that prints a figure. None when the
    doc holds no posting, or no row with a figure (a note in place of a figure is never news)."""
    if not isinstance(doc, dict) or not DAY.match(str(doc.get("published") or "")):
        return None
    rows = []
    for r in doc.get("newest") or []:
        if not isinstance(r, dict) or not all(isinstance(r.get(k), str) and r.get(k) for k in ("form", "subtype", "office")):
            continue
        posted = r.get("posted")
        if isinstance(posted, bool) or not isinstance(posted, (int, float)) or posted < 0:
            continue
        rows.append({k: r.get(k) for k in FIELDS})
    return {"published": doc["published"], "rows": rows} if rows else None


def main(argv: list[str]) -> int:
    if argv not in ([], ["--dry"]):
        print("usage: posted_update.py [--dry]")
        return 2
    body = posted_body(read_doc(Database(), DOC))
    if body is None:
        print(f"perm_docs['{DOC}'] holds no posting with a figure; nothing sent")
        return 1
    if argv == ["--dry"]:
        print(json.dumps({"published": body["published"], "rows": len(body["rows"])}))
        return 0
    got = bu.send(body, "/posted-update")
    print(f"posted update: posting {body['published']}, {len(body['rows'])} rows, "
          f"{int(got.get('stored', 0) or 0)} figures stored, {int(got.get('changed', 0) or 0)} changed")
    return 0 if got.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
