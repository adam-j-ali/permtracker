"""Keep how many sites link to us, as Search Console's Links page showed it on a day.

    python3 scripts/keep_link_count.py --sites 83 --links 363 --day 2026-12-24

Google gives this count on that page alone (the Search Console API has no links report), so it's read there by hand and
kept in perm_docs['gsc_links']: {"reads": [{"day", "sites", "links"}, ...]}, oldest first, one a day. The daily report's
nine figures print the newest beside the one before it.
"""

from __future__ import annotations

import argparse
import datetime as dt

from lib_db import Database, read_doc, write_doc

DOC = "gsc_links"


def with_read(doc: dict | None, day: str, sites: int, links: int) -> dict:
    """The kept reads with this one in its place: a second read of a day replaces the first."""
    reads = [r for r in (doc or {}).get("reads") or [] if r["day"] != day]
    return {"reads": sorted([*reads, {"day": day, "sites": sites, "links": links}], key=lambda r: r["day"])}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--sites", type=int, required=True, help="linking sites")
    ap.add_argument("--links", type=int, required=True, help="external links in all")
    ap.add_argument("--day", type=lambda s: dt.date.fromisoformat(s).isoformat(), required=True, help="the day it was read")
    a = ap.parse_args()
    db = Database()
    doc = with_read(read_doc(db, DOC), a.day, a.sites, a.links)
    write_doc(db, DOC, doc)
    kept = read_doc(db, DOC)
    if kept != doc:
        raise SystemExit("the stored count doesn't read back as written")
    print(f"kept: {len(doc['reads'])} reads, newest {doc['reads'][-1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
