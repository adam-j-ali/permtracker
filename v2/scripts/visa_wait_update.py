#!/usr/bin/env python3
"""State's newest visa interview wait table, sent to Convex, so the people who follow a consulate's wait hear when
State prints a different figure (convex/postedAlerts.ts, POST /visa-wait-update). The newest reading's cells only,
as the site's pages read them; nothing about a person leaves or enters here.

permtracker-uscis runs it after a table is loaded from a browser (state-page wait-times) and once a run after the
posted times, so a table GitHub's daily read loaded is sent the same day and the repeat sends what a spent pool held
back. A figure already told is never told twice.

    python3 scripts/visa_wait_update.py          # send
    python3 scripts/visa_wait_update.py --dry    # print the body's size, send nothing
"""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import block_update as bu  # noqa: E402 - the one poster to Convex's server routes (its address and secret)
from lib_db import Database, query_rows  # noqa: E402

# The rows State prints for no consulate (waitPosts.ts DEPARTMENT_KEY).
DEPARTMENT_KEY = "department"
SQL = ("SELECT reading, post, visa_class, measure, wait_text, kind, amount, unit, bound, days FROM visa_wait_times "
       "WHERE reading = (SELECT max(reading) FROM visa_wait_times) AND post_key <> ?")


def wait_body(rows: list) -> dict | None:
    """The update's body from the newest reading's rows (the SQL's column order); None when there are none. libSQL
    hands numbers back as strings, and the route reads numbers."""
    if not rows:
        return None
    number = lambda x: None if x in (None, "") else float(x)  # noqa: E731
    cells = [[*r[1:6], number(r[6]), r[7], r[8], number(r[9])] for r in rows]
    return {"reading": str(rows[0][0]), "rows": cells}


def main(argv: list[str]) -> int:
    if argv not in ([], ["--dry"]):
        print("usage: visa_wait_update.py [--dry]")
        return 2
    body = wait_body(query_rows(Database(), SQL, [DEPARTMENT_KEY]))
    if body is None:
        print("visa_wait_times holds no reading; nothing sent")
        return 1
    if argv == ["--dry"]:
        print(json.dumps({"reading": body["reading"], "rows": len(body["rows"])}))
        return 0
    got = bu.send(body, "/visa-wait-update")
    print(f"visa wait update: reading {body['reading']}, {len(body['rows'])} cells, "
          f"{int(got.get('stored', 0) or 0)} figures stored, {int(got.get('changed', 0) or 0)} changed")
    return 0 if got.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
