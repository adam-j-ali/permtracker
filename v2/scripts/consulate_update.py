#!/usr/bin/env python3
"""State's IV scheduling table, sent to Convex, so the people who follow a consulate's month hear when the National Visa
Center reaches it (convex/monthAlerts.ts, POST /consulate-update). The newest reading's months only, as the consulate
pages read them; nothing about a person leaves or enters here.

permtracker-uscis runs it after each load of the table (iv-tool) and once a day after the posted times: State updates
the table about once a month, and the daily repeat sends what a spent pool held back. A month already told is never
told twice.

    python3 scripts/consulate_update.py          # send
    python3 scripts/consulate_update.py --dry    # print the body's size, send nothing
"""
from __future__ import annotations

import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import block_update as bu  # noqa: E402 - the one poster to Convex's server routes (its address and secret)
from lib_db import Database, query_rows  # noqa: E402

KINDS = ("employment", "family", "immediate")
MONTH = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def consulate_body(rows: list) -> dict | None:
    """The update's body from (as_of, post_key, category, month) rows of one reading; None when there are none."""
    kept = [[str(p), str(c), m if isinstance(m, str) and MONTH.match(m) else None] for _, p, c, m in rows if c in KINDS]
    return {"asOf": str(rows[0][0]), "rows": kept} if kept else None


def main(argv: list[str]) -> int:
    if argv not in ([], ["--dry"]):
        print("usage: consulate_update.py [--dry]")
        return 2
    rows = query_rows(Database(), "SELECT as_of, post_key, category, month FROM iv_scheduling "
                                  "WHERE as_of = (SELECT max(as_of) FROM iv_scheduling)")
    body = consulate_body(rows)
    if body is None:
        print("iv_scheduling holds no reading; nothing sent")
        return 1
    if argv == ["--dry"]:
        print(json.dumps({"asOf": body["asOf"], "rows": len(body["rows"])}))
        return 0
    got = bu.send(body, "/consulate-update")
    print(f"consulate update: State's table of {body['asOf']}, {int(got.get('stored', 0) or 0)} months stored, "
          f"{int(got.get('scheduled', 0) or 0)} with people to tell")
    return 0 if got.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
