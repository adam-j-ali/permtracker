"""The former-name reader: which part of a printed name is which, and which pairs are kept."""
from __future__ import annotations

import sys

from entity_identity import entity_key
from former_names import pairs, split_name

failed = 0


def check(ok: bool, what: str) -> None:
    global failed
    if not ok:
        failed += 1
        print(f"FAIL {what}")


check(split_name("X Corp. (formerly known as Twitter, Inc.)") == ("X Corp.", ["Twitter, Inc."]), "a name in brackets")
check(split_name("PETSMART LLC FKA PETSMART, INC.") == ("PETSMART LLC", ["PETSMART, INC."]), "FKA with no brackets")
check(split_name("Datavant, LLC (f/k/a Ciox Health, LLC d/b/a Datavant, Inc.)") == ("Datavant, LLC", ["Ciox Health, LLC"]), "a trade name is left out")
check(split_name("BDO USA, P.C. (FKA BDO USA, P.A. FKA BDO USA, LLP)") == ("BDO USA, P.C.", ["BDO USA, P.A.", "BDO USA, LLP"]), "two former names")
check(split_name("Google LLC") is None, "a plain name")

page = {entity_key(n): {"slug": s, "name": n} for n, s in (("X Corp.", "x-corp"), ("Twitter, Inc.", "twitter-inc"), ("PetSmart LLC", "petsmart-llc"))}
rows = [
    {"slug": "x-corp-formerly", "name": "X Corp. (formerly Twitter, Inc.)", "total": 9},
    {"slug": "x-corp-fka", "name": "X Corp. fka Twitter, Inc.", "total": 1},
    {"slug": "petsmart-fka", "name": "PETSMART LLC FKA PETSMART, INC.", "total": 4},
    {"slug": "gone", "name": "New Name Inc. fka No Page Inc.", "total": 2},
]
got = pairs(rows, page)
check([(p["now"], p["was"]) for p in got] == [("x-corp", "twitter-inc")], "one pair once, no self-pair, none without both pages")
check(got[0]["printed"] == "X Corp. (formerly Twitter, Inc.)", "quoted from the busiest name")

print("ok" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
