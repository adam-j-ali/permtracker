#!/usr/bin/env python3
"""Store how long a 221(g) lasted, as people report it, in perm_docs['visa_holds'].

The file holds counts and shares only (lib_reported_summary.hold_view), worked out where the posts are read. No post, no
person and no one's days are in it, and `checked` refuses a file with anything beside those figures.

Nothing is stored until the live Privacy Policy says work and visitor visas are read too: `policy_live` looks for
its sentence on the site itself, so the figures can't go up before the words that cover them.

    python3 scripts/load_visa_holds.py holds.json [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request

import lib_reported_summary as summary
from lib_db import Database, note_pages_changed, read_doc, record_run, write_doc

SCRIPT = "load_visa_holds.py"
KEY = "visa_holds"
POLICY = "https://permtracker.app/privacy"
#: The words of the policy's line that cover these figures (the draft of Dec 22 2026, line 20).
POLICY_WORDS = "posts about a visa held under section 221(g)"
FIGURES = {"people", "approved", "approvedMedian", "median", "byDay"}
TOP = FIGURES | {"asOf", "since", "floor", "passport", "groups"}
KEEP_SHARE = 0.5  # a file with under half the people the stored one has is a broken read


class Refused(Exception):
    """The file or the policy isn't what a load needs."""


def _figures(got: dict, where: str, extra: set[str] = frozenset()) -> None:
    if set(got) != FIGURES | extra:
        raise Refused(f"{where} holds {sorted(set(got) ^ (FIGURES | extra))}, which these figures don't")
    if not isinstance(got["people"], int) or got["people"] < summary.FLOOR:
        raise Refused(f"{where} counts under {summary.FLOOR} people")
    if got["approved"] is None and (got["byDay"] or got["approvedMedian"] is not None):
        raise Refused(f"{where} shows a figure from under {summary.FLOOR} approvals")


def checked(doc: dict) -> dict:
    """The file, once every part is a figure over enough people and nothing else is in it."""
    if not isinstance(doc, dict) or set(doc) != TOP:
        raise Refused("the file isn't the 221(g) figures")
    _figures({k: doc[k] for k in FIGURES}, "the whole")
    if set(doc["groups"]) != set(summary.HOLD_GROUPS):
        raise Refused("the groups aren't the visa, the consulate and the reason")
    for field, rows in doc["groups"].items():
        for g in rows:
            if not re.fullmatch(r"[a-z0-9-]{1,40}", str(g.get("id"))):
                raise Refused(f"a {field} isn't one of the fixed names")
            _figures(g, f"{field} {g['id']}", {"id"})
    if doc["passport"] and doc["passport"]["people"] < summary.FLOOR:
        raise Refused("too few passports for a figure")
    return doc


def policy_live(html: str) -> bool:
    """Whether the policy as served carries the line that covers these figures."""
    text = re.sub(r"\s+", " ", re.sub(r"<!--.*?-->|<[^>]+>", "", html))
    return POLICY_WORDS in text


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("file")
    ap.add_argument("--dry-run", action="store_true", help="check the file and the policy; store nothing")
    args = ap.parse_args()
    started = time.time()
    try:
        with open(args.file, encoding="utf-8") as f:
            doc = checked(json.load(f))
        with urllib.request.urlopen(urllib.request.Request(POLICY, headers={"User-Agent": "permtracker-loader"}), timeout=30) as r:
            if not policy_live(r.read().decode("utf-8", "replace")):
                raise Refused("the live Privacy Policy doesn't cover these figures yet")
        print(f"{doc['people']} holds since {doc['since']}, {doc['approved']} approved")
        if args.dry_run:
            return 0
        db = Database()
        old = read_doc(db, KEY)
        if old and doc["people"] < KEEP_SHARE * int(old.get("people") or 0):
            raise Refused(f"{doc['people']} people where {old['people']} are stored")
    except (Refused, OSError, ValueError, KeyError, TypeError) as e:
        print(f"REFUSED {e}")
        return 1
    if write_doc(db, KEY, doc) != json.dumps(read_doc(db, KEY), separators=(",", ":")):
        print("FAILED the stored figures don't read back as written")
        return 1
    record_run(db, SCRIPT, status="ok", rows_written=1, note=f"{doc['people']} holds as of {doc['asOf']}", started_at=started)
    note_pages_changed("221(g) times people report")
    return 0


if __name__ == "__main__":
    sys.exit(main())
