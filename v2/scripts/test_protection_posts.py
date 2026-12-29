#!/usr/bin/env python3
"""What is kept of a post about its writer's own TPS or DACA case. The Privacy Policy names the program, the filing day, the
approval or denial day and which; anything more, or a record that reaches the listed cases, fails here. Every post is made up."""
from __future__ import annotations

import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b  # noqa: E402
import ingest_community_posts as icp  # noqa: E402
import lib_protection_posts as pp  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

DAY = dt.date(2025, 4, 1)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def reads(text: str, **facts: str) -> None:
    got = pp.read(text, DAY, "mdy")
    check(got == facts, f"{text[:80]!r} gives {facts or 'nothing'}" + ("" if got == facts else f", got {got}"))


def post(text: str, sender: str = "a") -> dict:
    return {"source": "reddit", "sender": sender, "posted": DAY, "order": "mdy", "text": text}


def refused(what: str, go) -> None:
    try:
        go()
    except (ValueError, RuntimeError):
        return check(True, what)
    check(False, what)


print("a post, read")
reads("I filed my DACA renewal on 01/06/2025 and it was approved 03/03/2025. Texas", program="daca", filed="2025-01-06",
      decided="2025-03-03", outcome="approved")
reads("My TPS: filed 02/02/2024, denied 03/03/2025", program="tps", filed="2024-02-02", decided="2025-03-03", outcome="denied")
reads("I filed I-821D on 01/06/2025", program="daca", filed="2025-01-06")

print("what it doesn't say for sure, or says of something else")
for text in ("My DACA and TPS were filed 02/02/2024", "DACA approved? My EAD was approved 03/03/2025",
             "I filed TPS 02/02/2023 and asylum 03/03/2023", "My DACA was filed 02/02/2024 and my I-485 approved 03/03/2025",
             "TPS holder here. AOS filed 02/02/2024, RD 02/06/2024", "DACA. My I 485 receipt date is 02/02/2024",
             "My client's TPS was filed 02/02/2024", "I filed for a work permit under TPS, card received 03/03/2025"):
    reads(text)

reads("My DACA/EAD filed 01/23/2025", program="daca", filed="2025-01-23")
reads("I filed my I-821D and I-765 on 01/03/2025", program="daca", filed="2025-01-03")
reads("DACA: the receipt notice was sent all on 02/25/2025", program="daca", filed="2025-02-25")
reads("I renewed my DACA back in Feb 3, 2025", program="daca", filed="2025-02-03")
reads("I renewed my I-821D and I-765 application back in Feb 3, 2025", program="daca", filed="2025-02-03")
reads("I filed the EAD under TPS, card received 03/03/2025")

print("what's kept")
SALT = "salt"
two = [post("I filed DACA on 01/06/2025"), post("My DACA was approved 03/03/2025")]
kept = pp.records(two, SALT)
check(len(kept) == 1 and set(kept[0]) <= set(pp.COLUMNS) and kept[0]["filed"] == "2025-01-06", "one record a person and program")
check(kept[0]["key"] != icp.person_link("a", SALT), "with a code of its own")
check(pp.records([post("I filed DACA 01/06/2025", sender=None)], SALT) == [], "a post with no sender counts for nobody")
good = {"source": "reddit", "key": "k", "program": "daca", "filed": "2025-01-06"}
pp.check(good)
for field in ("office", "country", "text", "person", "category", "renewal"):
    refused(f"a record can't carry {field}", lambda field=field: pp.check({**good, field: "x"}))
refused("nor be of another program", lambda: pp.check({**good, "program": "asylum"}))

print("apart from every list")
db = SqliteTurso()
check(icp.load_protection(db, [good]) == 1, "stored in its own table")
check(pp.TABLE not in (icp.TABLE,) and "daca" not in json.dumps(b.read_sources(db)), "the listed reports never read it")
print("totals alone")
rows = [{"source": "reddit", "key": str(n), "program": "tps", "filed": "2025-01-06", "decided": "2025-03-03",
         "outcome": "approved"} for n in range(25)]
posted = pp.counted([], rows)
check(all(set(c["figures"]) == {"i821_filed", "i821_approved", "posted_from"} and not c["shows"] and not c["sources"] for c in posted),
      "a post gives a form's two days and can't be listed")
check(b.public_cases(posted) == [], "no list takes one")
side = {f["id"]: f for f in json.loads(b.summary_rows(posted, DAY)["all"])["side"]}
check(side["i821"]["median"] == 56, "the form's own total reads them")
daca = json.loads(b.summary_rows(pp.counted([], [{**r, "program": "daca"} for r in rows]), DAY)["all"])["side"]
check({f["id"]: f for f in daca}["i821d"]["median"] == 56, "and DACA's")
check("i821" not in {f["id"] for f in json.loads(b.summary_rows(pp.counted([], rows[:4]), DAY)["all"])["side"]},
      "and prints nothing under the floor")
told = [{"figures": {"i821_filed": "2025-01-06", "i821_approved": "2025-03-03"}}]
check(pp.counted(told, rows[:1]) == [], "a case already shared is that person, counted once")
twice = [rows[0], {**rows[0], "source": "telegram"}]
check(len(pp.counted([], twice)) == 1, "one person on two sources is counted once")
check(len(pp.counted([], rows[:2])) == 2, "two posters of one source stay two")


def spread(per_source: dict[str, int]) -> set[str]:
    """The TPS figures shown for that many posters on each source, no two filed the same day."""
    many = [{**rows[0], "source": source, "key": f"{source}{n}", "filed": f"2025-01-{n + 1 + 10 * i:02d}"}
            for i, (source, count) in enumerate(per_source.items()) for n in range(count)]
    return {f["id"] for f in json.loads(b.summary_rows(pp.counted([], many), DAY)["all"])["side"] if f["median"] is not None}


check("i821" not in spread({"reddit": 4, "telegram": 4}), "a sum across sources alone prints nothing")
check("i821" in spread({"reddit": 5, "telegram": 4}), "one source at the floor prints, and the rest join")
pp.OPEN = False
refused("nothing is stored while it's closed", lambda: icp.load_protection(db, [good]))
sys.exit(f"{failures} failed" if failures else 0)
