#!/usr/bin/env python3
"""What is kept of a post about its writer's own asylum case, and when it may count. The Privacy Policy's "Posts people share
about their own cases" names the facts; anything more, a listed case, or a person counted twice fails here. Every post below
is made up."""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b  # noqa: E402
import ingest_community_posts as icp  # noqa: E402
import lib_asylum_posts as ap  # noqa: E402
import lib_reported_summary as rs  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

DAY = dt.date(2025, 4, 1)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def reads(text: str, **facts: str) -> None:
    got = ap.read(text, DAY, "mdy")
    check(got == facts, f"{text[:90]!r} gives {facts or 'nothing'}" + ("" if got == facts else f", got {got}"))


print("a post, read")
check(ap.OPEN is False, "closed until the policy's sentence is read back on the live page")
WHOLE = {"filed": "2019-03-14", "fingerprints": "2019-04-20", "interview": "2024-08-15", "decided": "2024-11-02", "outcome": "granted"}
reads("My asylum timeline: Filed I-589: 03/14/2019, Biometrics: 04/20/2019, Interview: 08/15/2024, Approved: 11/02/2024. Newark asylum office",
      **WHOLE, office="newark")
reads("Asylum timeline\nFiled: 03/14/2019\nFingerprints: 04/20/2019\nInterview: 08/15/2024 at Tustin\nGranted: 11/02/2024", **WHOLE, office="los-angeles")
reads("Filed asylum on March 3, 2016. Interview Jan 14 2025. Referred to immigration judge 02/20/2025. Master hearing 06/01/2027",
      filed="2016-03-03", interview="2025-01-14", decided="2025-02-20", outcome="referred")
reads("Asylum denied on 03/03/2025. Filed 02/02/2023, interview 01/05/2025", filed="2023-02-02", interview="2025-01-05", decided="2025-03-03", outcome="denied")
reads("Entered the US 01/05/2022. Filed asylum 06/05/2022, interview 01/06/2025 in New York", filed="2022-06-05", interview="2025-01-06")
reads("I-589 filed 01/10/2023, biometrics 02/01/2023, work permit approved 08/01/2023", filed="2023-01-10", fingerprints="2023-02-01")

print("what a post doesn't say for sure")
reads("Asylum denied and referred on 03/03/2025. Filed 02/02/2023, interview 01/05/2025", filed="2023-02-02", interview="2025-01-05")
reads("Asylum recommended approval 02/03/2025. Filed 02/02/2023, interview 01/05/2025", filed="2023-02-02", interview="2025-01-05")
reads("I-589 filed 01/10/2023, interview 01/05/2025, biometrics for EAD 07/07/2023", filed="2023-01-10", interview="2025-01-05")
reads("Asylum: filed 02/02/2023, biometrics 03/02/2023, interview 01/05/2025 cancelled, rescheduled to 03/05/2025", filed="2023-02-02", fingerprints="2023-03-02")
reads("Asylum filed 03/2023, interview 01/05/2025, approved 02/02/2025", interview="2025-01-05", decided="2025-02-02", outcome="granted")
reads("I-589 filed 02/02/2023, biometrics 03/02/2023, interview 05/05/2025", filed="2023-02-02", fingerprints="2023-03-02")

print("a post about anything else")
for text in ("Defensive asylum: filed 02/02/2021, approved 03/03/2025", "I-589 filed 02/02/2021. The judge granted it 03/03/2025", "My friend's asylum: filed 02/02/2023, interview 01/05/2025",
             "My client's asylum: filed 02/02/2023, interview 01/05/2025", "Asylum: credible fear interview 02/02/2023, filed 03/03/2023",
             "Asylum granted 02/02/2020. I-485 filed 02/02/2023, approved 01/05/2025", "Asylum pending. TPS filed 02/02/2023, approved 01/05/2025",
             "I-730 for my wife filed 02/02/2023, approved 01/05/2025, after my asylum", "I-485 filed 02/02/2023, approved 01/05/2025"):
    reads(text)

print("one record a person")
SALT = "salt"


def post(text: str, sender: str | None = "a", source: str = "reddit", posted: dt.date = DAY) -> dict:
    return {"source": source, "sender": sender, "posted": posted, "order": "mdy", "text": text}


BOTH = [post("Asylum filed 02/02/2023, biometrics 03/02/2023"), post("My asylum was approved today!", posted=dt.date(2025, 3, 3))]
one = ap.records(BOTH, SALT)
check([{k: v for k, v in r.items() if k != "key"} for r in one] == [{"source": "reddit", "filed": "2023-02-02", "fingerprints": "2023-03-02",
      "decided": "2025-03-03", "outcome": "granted"}], f"two posts of one person are one record: {one}")
check(set(one[0]) <= set(ap.COLUMNS) and "a" not in one[0].values(), "with no name, no text and no day it was posted")
check(ap.records(BOTH, "other")[0]["key"] != one[0]["key"], "the poster's code needs the salt")
check(ap.records([post(BOTH[0]["text"], source="telegram")], SALT)[0]["key"] != one[0]["key"], "and says nothing across two places")
check(one[0]["key"] != icp.person_link("a", SALT), "nor beside the code on the same person's other posts")
two = [post("Asylum filed 02/02/2023, biometrics 03/02/2023"), post("Asylum filed 05/05/2024, biometrics 06/06/2024")]
check(ap.records(two, SALT) == [], "two filing days are two cases, and neither is guessed at")
torn = [post("Asylum filed 02/02/2023, interview 01/05/2025, approved 02/02/2025"), post("Asylum filed 02/02/2023, interview 01/05/2025, denied 02/02/2025")]
check(ap.records(torn, SALT) == [{"source": "reddit", "key": one[0]["key"], "filed": "2023-02-02", "interview": "2025-01-05"}], "a decision told two ways is left out")
check(ap.records([post(BOTH[0]["text"], sender=None)], SALT) == [], "a post with no sender counts for nobody")
check(ap.records([post("My asylum was approved today!")], SALT) == [], "a decision with no filing day is no record")
try:
    ap.records(BOTH, "")
    check(False, "no salt, no records")
except ValueError:
    check(True, "no salt, no records")


def refused(what: str, run) -> None:
    try:
        run()
        check(False, what)
    except (ValueError, RuntimeError):
        check(True, what)


def told(i: int, source: str = "reddit", **more: str) -> dict:
    """One stored record, its days like nobody else's."""
    filed = dt.date(2022, 1, 3) + dt.timedelta(days=11 * i)
    return {"source": source, "key": f"{source}-{i}", "filed": filed.isoformat(),
            "interview": (filed + dt.timedelta(days=700 + 7 * i)).isoformat(), "office": "newark", **more}


full = ap.records([post("My name is Jordan Example, from Eritrea, persecuted for my religion. Asylum filed 02/02/2023, interview 01/05/2025 at the Newark office")], SALT)
check([{k: v for k, v in r.items() if k != "key"} for r in full] == [{"source": "reddit", "filed": "2023-02-02", "interview": "2025-01-05", "office": "newark"}],
      f"a name, a country and a reason in a post leave no trace: {full}")

print("stored apart, and only once open")
db = SqliteTurso()
FIVE = [told(i) for i in range(5)]
refused("nothing is stored while it's closed", lambda: icp.load_asylum(db, FIVE))
check(not b.table_exists(db, ap.TABLE) and b.read_asylum_posts(db) == [], "and no table is made")
ap.OPEN = True
check(icp.load_asylum(db, FIVE) == 5, "open, the records are stored")
stored = b.read_asylum_posts(db)
check([{k: v for k, v in r.items() if v is not None} for r in sorted(stored, key=lambda r: r["key"])] == FIVE, "and read back as they were")
check("asylum" not in json.dumps(b.read_sources(db)) and ap.TABLE != icp.TABLE, "the green card reports never read them")
refused("a load that lost more than half is refused", lambda: icp.load_asylum(db, FIVE[:2]))
time.sleep(0.002)  # a load is told from the one before by its millisecond
check(icp.load_asylum(db, FIVE[:4]) == 4 and len(b.read_asylum_posts(db)) == 4, "a person whose posts are gone leaves at the next load")
for what, bad in (("a fact the policy doesn't name", {"country": "x"}), ("a record of any other case", {"i485_receipt": "2024-01-01"}), ("a month for a day", {"interview": "2024-01"}),
                  ("an office the site doesn't list", {"office": "springfield"}), ("an outcome it doesn't list", {"outcome": "removed"})):
    refused(what, lambda bad=bad: icp.load_asylum(db, [{**told(0), **bad}, *FIVE[1:4]]))
ap.OPEN = False
check(b.read_asylum_posts(db) == [], "closed again, nothing stored counts")

print("in the totals")
TODAY = dt.date(2027, 1, 4)


def site(i: int, **more) -> dict:
    """A case shared or saved on the site, as Convex sends one."""
    r = {"person": i, "heldBy": [i], "office": "newark", "filedToInterview": 900 + 7 * i, **more}
    return {**r, "factMarks": {used: [f"site-{i}:{used}"] for used in (*rs.ASYLUM_WAITS, "office") if used in r}}


def waits(rows: list[dict]) -> list[tuple[str, int]]:
    return [(w["id"], w["people"]) for w in rs.asylum_view(rows, TODAY, None)["all"]]


check(waits(ap.joined([], FIVE)) == [("filedToInterview", 5)], "five people's posts make a figure")
check(waits(ap.joined([], FIVE[:4])) == [], "four don't")
mixed = ap.joined([site(i) for i in range(4)], [told(i) for i in range(4)] + [told(i, "telegram") for i in range(5, 9)])
check(len(mixed) == 12 and waits(mixed) == [], "four from each of three places don't: they could be the same four people")
check(waits(ap.joined([site(i) for i in range(5)], [told(9)])) == [("filedToInterview", 6)], "once one place is enough alone, the rest join it")
same_days = [told(i) for i in range(5)] + [{**told(i, "telegram"), "office": None} for i in range(5)]
check(len({r["person"] for r in ap.joined([], same_days)}) == 5, "a case posted in two places is one person's")
row = ap.joined([], [told(0)])[0]
check({k: row[k] for k in ("filedToInterview", "office", "from")} == {"filedToInterview": 700, "office": "newark", "from": "reddit"}
      and not any(told(0)[d] in json.dumps(row) for d in ("filed", "interview")), "a posted case reaches the totals as day counts, with no date")
decided = told(0, decided="2024-12-30", outcome="granted")
both = {"filedToInterview": 700, "filedToDecision": 1092}
people_in = lambda rows: len({r["person"] for r in rows})  # noqa: E731
shared_too = ap.joined([site(0, **both), site(1)], [decided])
check(people_in(shared_too) == 2 and len(shared_too) == 3, "a case also shared here is one person's")
alone = ap.joined([], [decided])[0]
check(shared_too[0] == site(0, **both) and shared_too[2]["factMarks"] == alone["factMarks"], "and neither takes a mark from the other, so a guess that matched leaves as one that didn't")
check(people_in(ap.joined([site(0, **both, office="miami")], [decided])) == 2, "the same waits at another office are another person's")
check(people_in(ap.joined([site(0, filedToInterview=700)], [told(0)])) == 2, "one wait the same joins nothing")
check(people_in(ap.joined([], [told(0), {**told(0, "telegram"), "interview": "2024-02-02"}])) == 2, "nor do two posts with one day the same and another that differs")
one_day = {k: v for k, v in told(0, "telegram", fingerprints="2022-03-01").items() if k != "interview"}
linked = ap.joined([], [told(0), one_day])
check(people_in(linked) == 1 and [set(r) - {"person", "from"} for r in linked] == [{"factMarks", "filedToInterview", "office"}, {"factMarks", "filedToFingerprints", "office"}],
      "one day the same and nothing that differs is one person, and neither takes a fact from the other")
corrected = ap.joined([], [{**decided, "decided": "2024-12-29"}])[0]["factMarks"]
check(corrected["filedToInterview"] == alone["factMarks"]["filedToInterview"] and corrected["filedToDecision"] != alone["factMarks"]["filedToDecision"],
      "a post's mark is each fact's own")
fourteen = {"filed": "2020-02-02", "interview": "2024-05-06", "decided": "2024-05-20", "outcome": "granted"}
check(len({r["person"] for r in ap.joined([{"person": 1, "factMarks": {"interviewToDecision": ["m"]}, "interviewToDecision": 14}], [{**told(0), **fourteen}])}) == 2,
      "two weeks from interview to decision, as most have, isn't enough to call two people one")
before = [site(i) for i in range(5)]
check(ap.joined(before, [told(0)]) and before == [site(i) for i in range(5)], "the site's own rows aren't changed in place")

print("a guess posted and taken back")


def fallen_after(guess: dict) -> list:
    """Which figures go once a posted guess that a published version held has left."""
    people = [told(i, decided="2024-12-30", outcome="granted") for i in range(6)]
    held = rs.asylum_view(ap.joined([], [*people, guess]), TODAY, None)
    left = rs.asylum_view(ap.joined([], people), TODAY + dt.timedelta(days=1), held)
    names = lambda v: {("all", w["id"]) for w in v["all"]} | {(o["id"], w["id"]) for o in v["offices"] for w in o["waits"]}  # noqa: E731
    return sorted(names(held) - names(left))


right = {"source": "telegram", "key": "guess", "filed": told(0)["filed"], "fingerprints": "2022-03-01", "office": "newark"}
wrong = {**right, "filed": "2021-06-06"}
full_guess = {"decided": "2024-12-30", "outcome": "granted"}
took_right, took_wrong = fallen_after({**right, **full_guess}), fallen_after({**wrong, **full_guess})
check(took_right == took_wrong and took_wrong != [], f"a right guess and a wrong one take down the same figures: {took_right} and {took_wrong}")

print("taken down once a poster has left")
first = rs.asylum_view(ap.joined([], [told(i) for i in range(6)]), TODAY, None)
later = TODAY + dt.timedelta(days=1)
check(rs.asylum_view(ap.joined([], [told(i) for i in range(1, 6)]), later, first)["all"] == [], "a figure that held them goes at the next build")
moved = [told(0, decided="2026-12-30", outcome="granted"), *(told(i) for i in range(1, 6))]
check(rs.asylum_view(ap.joined([], moved), later, first)["all"] == first["all"], "a later post of theirs waits for the next weekly version")
check(rs.asylum_view(ap.joined([site(9, filedToInterview=700)], [told(i) for i in range(6)]), later, first)["all"] == first["all"],
      "and so does one who then shares the case here")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)
