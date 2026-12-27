#!/usr/bin/env python3
"""When a figure over asylum cases, shared or saved, may show. Loosening any of the numbers, or working a figure out any
other way than the Privacy Policy's "Timelines You Share" says, fails here."""
from __future__ import annotations

import datetime as dt
import json
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b  # noqa: E402
import lib_reported_summary as rs  # noqa: E402

DAY = dt.date(2027, 1, 4)
WEEK = dt.timedelta(days=7)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def told_by(name: str, r: dict) -> dict:
    """The row with a mark of this name under everything a figure could use of it."""
    return {**r, "factMarks": {i: [f"{name}:{i}"] for i in (*rs.ASYLUM_WAITS, "office", "outcome") if i in r}}


def row(person: int, office: str | None = "newark", outcome: str | None = None, **waits: int) -> dict:
    return told_by(f"told-{person}", {"person": person, **({"office": office} if office else {}), **({"outcome": outcome} if outcome else {}), **waits})


def people(n: int, start: int = 1, **more) -> list[dict]:
    return [row(i, filedToInterview=700 + 7 * i, **more) for i in range(start, start + n)]


def shown(view: dict) -> dict:
    """A version's figures alone, without the marks each keeps of what it held."""
    bare = lambda f: {k: v for k, v in f.items() if k != "held"}  # noqa: E731
    return {"all": [bare(w) for w in view["all"]], "offices": [{**o, "waits": [bare(w) for w in o["waits"]]} for o in view["offices"]],
            "outcomes": view["outcomes"] and bare(view["outcomes"])}


def decided(granted: int, referred: int, denied: int) -> list[dict]:
    each = ["granted"] * granted + ["referred"] * referred + ["denied"] * denied
    return [row(i, office=None, outcome=o, filedToDecision=800 + i) for i, o in enumerate(each)]


print("the numbers, as approved")
check({k: v for k, v in rs.ASYLUM_RULES.items() if k != "_"} ==
      {"minPeople": 5, "minOutside": 4, "minDecisions": 20, "minDecisionsMoved": 5, "rebuildDays": 7, "countsTo": 5},
      "5 people, 4 of them outside any one account, 20 decisions, 5 decisions up or down, 7 days")

print("the waits")
four, five = rs.asylum_view(people(4), DAY, None), rs.asylum_view(people(5), DAY, None)
check(four["all"] == [] and four["offices"] == [], "4 people show nothing, together or by office")
check(shown(five)["all"] == [{"id": "filedToInterview", "weeks": 103, "people": 5}], "5 people show a median in whole weeks and their count")
check(shown(five)["offices"] == [{"id": "newark", "waits": [{"id": "filedToInterview", "weeks": 103}]}], "an office shows its median alone, with no count")
three_each = [row(p, filedToInterview=700 + 10 * p + k) for p in (1, 2) for k in range(3)]
check(rs.asylum_view(three_each, DAY, None)["all"] == [], "6 timelines from 2 connections are 2 people")
check(rs.asylum_view(people(4) + people(1, 9, office="miami"), DAY, None)["offices"] == [], "no office shows on another's people")
check(len(rs.asylum_view(people(4) + people(1, 9, office="miami"), DAY, None)["all"]) == 1, "while everyone together does")

print("one wait a person")
again = [told_by(f"again-{k}", row(1, filedToInterview=3000 + k)) for k in range(3)]
counted = rs.asylum_view([*people(5), *again], DAY, None)["all"][0]
check((counted["people"], counted["weeks"]) == (5, 103), f"a person's four tellings are one value in the median: {counted['weeks']} weeks over {counted['people']}")
check(all(f"again-{k}:filedToInterview" in counted["held"] for k in range(3)), "and all four are held, so taking any back takes the figure down")

print("one account alone")
outside = rs.ASYLUM_RULES["minOutside"]


def kept(cases: list[dict], *accounts: int) -> list[dict]:
    """The same cases, each held by these accounts."""
    return [{**c, "heldBy": list(accounts)} for c in cases]


for n in (5, 30):
    firm = kept(people(n, outcome="granted"), 1)
    alone = rs.asylum_view(firm, DAY, None)
    check((alone["all"], alone["offices"], alone["outcomes"]) == ([], [], None), f"a firm's {n} cases show nothing: no wait, no office, no outcome")
    short = rs.asylum_view(firm + kept(people(outside - 1, 101), 2), DAY, None) if outside > 1 else alone
    check(short["all"] == [], "nor one person short of enough outside it")
    enough = rs.asylum_view(firm + [c for i in range(outside) for c in kept(people(1, 101 + i), 2 + i)], DAY, None)
    check(enough["all"][0]["people"] == (n + outside) // 5 * 5 and len(enough["offices"]) == 1, "with enough people outside it, every one of its cases counts")
check(shown(rs.asylum_view(kept(people(4), 1) + kept(people(1, 101), 2), DAY, None)) == {"all": [], "offices": [], "outcomes": None}, "4 cases of one account and 1 stranger's show nothing")
shared_out = [{**c, "heldBy": [1, 2 + i]} for i, c in enumerate(people(5))]
check(rs.asylum_view(shared_out, DAY, None)["all"] == [], "nor when each of its clients keeps the case too")
# A connection's three timelines are one person's, so a firm that also shares from its own needs as many others as before.
clients = kept(people(30, outcome="granted"), 1)
connections = [[{**told_by(f"told-{i}-{k}", row(200 + i, outcome="granted", filedToInterview=500 + 10 * i + k)), "heldBy": [200 + i]} for k in range(3)] for i in range(outside)]
short_of = rs.asylum_view(clients + sum(connections[:-1], []), DAY, None)
check(shown(short_of) == {"all": [], "offices": [], "outcomes": None}, f"a firm's cases with {3 * (outside - 1)} timelines from {outside - 1} connections show nothing")
check(len(rs.asylum_view(clients + sum(connections, []), DAY, None)["all"]) == 1, "and show with one connection more")
elsewhere = kept(people(5), 1) + kept(people(outside, 101, office="miami"), 2)
check(rs.asylum_view(elsewhere, DAY, None)["offices"] == [], "an office's figure needs its own people outside the account")
check(rs.asylum_view([{**c, "heldBy": [c["person"]]} for c in people(5)], DAY, None) == five, "five people who each hold their own show as before")

print("once a week")
check(rs.asylum_view(people(9), DAY + WEEK - dt.timedelta(days=1), five) == five, "six days on, nothing moves whatever came in")
later = rs.asylum_view(people(9), DAY + WEEK, five)
check(later["builtOn"] == (DAY + WEEK).isoformat() and later["all"][0]["people"] == 5 and later["all"][0]["held"] != five["all"][0]["held"], "on the seventh day it's worked out again")
nine = rs.asylum_view(people(9), DAY, None)
gone = rs.asylum_view(people(8), DAY + WEEK, nine)
check(gone == rs.asylum_view(people(8), DAY + WEEK, None) and shown(gone)["all"] != shown(nine)["all"], "a removed timeline is in no wait's median or count by then")
check(rs.asylum_view(people(4), DAY + WEEK, five)["all"] == [], "and goes when it's under the floor")

print("taken down as soon as a case it held has left")
NEXT_DAY = DAY + dt.timedelta(days=1)
NONE = {"all": [], "offices": [], "outcomes": None}
# Twenty people who told every step, five of them at Miami, and one more who told only an interview.
whole = [row(i, "miami" if i <= 5 else "newark", ("granted", "referred", "denied")[i % 3], filedToInterview=700 + i, filedToDecision=800 + i) for i in range(1, 21)]
only_interview = row(21, filedToInterview=900)
full = rs.asylum_view([*whole, only_interview], DAY, None)
check([w["people"] for w in full["all"]] == [20, 20] and len(full["offices"]) == 2 and full["outcomes"] is not None, "the version published holds every kind of figure")
check(shown(rs.asylum_view([only_interview, *whole], NEXT_DAY, full)) == shown(full), "all of it stays while everything it held is here")
left = rs.asylum_view(whole, NEXT_DAY, full)
check([w["id"] for w in left["all"]] == ["filedToDecision"], "a case that told one wait takes down that wait and no other")
check([(o["id"], [w["id"] for w in o["waits"]]) for o in left["offices"]] == [("miami", ["filedToInterview", "filedToDecision"]), ("newark", ["filedToDecision"])], "at its own office, and at no other")
check(left["outcomes"] == full["outcomes"], "and leaves the decisions, which it wasn't in")
check(left["builtOn"] == full["builtOn"] and not any(m.startswith("told-21:") for f in left["all"] for m in f["held"]), "nothing is worked out again, and its mark is kept nowhere")
gone_all = rs.asylum_view([*whole[1:], only_interview], NEXT_DAY, full)
check(shown(gone_all) == {**NONE, "offices": [o for o in shown(full)["offices"] if o["id"] == "newark"]}, "a case in every figure takes down every one that held it, the decisions too")
joined = rs.asylum_view([*whole, row(30, filedToInterview=1), row(31, filedToInterview=1)], NEXT_DAY, full)
check(shown(joined) == shown(left), "two that came in the same day don't bring it back")
check(shown(rs.asylum_view([*whole, only_interview], NEXT_DAY, left)) == shown(left), "nor does the case itself, counted again")
check([w["people"] for w in rs.asylum_view(whole, DAY + WEEK, left)["all"]] == [20, 20], "the next version shows it again without the case")
two_copies = [*whole, told_by("a second copy", whole[0])]
copied = rs.asylum_view(two_copies, DAY, None)
check(shown(rs.asylum_view(whole, NEXT_DAY, copied)) == shown(gone_all), "one of a case's two copies taken back takes down what the case was in")
twins = [*whole, told_by("a twin", whole[0])]
check([w["people"] for w in rs.asylum_view(twins, DAY, None)["all"]] == [20, 20]
      and shown(rs.asylum_view(whole, NEXT_DAY, rs.asylum_view(twins, DAY, None))) == shown(gone_all), "nor can one of two alike from one connection leave unseen")
check(shown(rs.asylum_view(two_copies, NEXT_DAY, rs.asylum_view(whole, DAY, None))) == shown(copied), "a second copy coming in takes down nothing")
check(shown(rs.asylum_view([], NEXT_DAY, full)) == NONE, "everybody gone leaves nothing")
unmarked = [{k: v for k, v in r.items() if k != "factMarks"} for r in whole]
check(shown(rs.asylum_view(unmarked, DAY, None)) == NONE, "a case with no mark, from an older Convex, is in no figure")
older = {**full, "all": [{k: v for k, v in w.items() if k != "held"} for w in full["all"]]}
check(rs.asylum_view([*whole, only_interview], NEXT_DAY, older)["all"] == [], "nor does a figure stay that can't say what it held")

print("each fact on its own")
later_step = [*whole[1:], only_interview, told_by("told-1", {**whole[0], "interviewToDecision": 100})]
check(shown(rs.asylum_view(later_step, NEXT_DAY, full)) == shown(full), "a step added later takes nothing down")
moved_day = [{**whole[0], "factMarks": {**whole[0]["factMarks"], "filedToDecision": ["told-1:a new decision day"]}}, *whole[1:], only_interview]
changed = rs.asylum_view(moved_day, NEXT_DAY, full)
check([w["id"] for w in changed["all"]] == ["filedToInterview"] and [(o["id"], [w["id"] for w in o["waits"]]) for o in changed["offices"]] == [("miami", ["filedToInterview"]), ("newark", ["filedToInterview", "filedToDecision"])]
      and changed["outcomes"] == full["outcomes"], "a date changed takes down the figures that used it, and no other")
moved_office = [{**whole[0], "factMarks": {**whole[0]["factMarks"], "office": ["told-1:another office"]}}, *whole[1:], only_interview]
office_changed = rs.asylum_view(moved_office, NEXT_DAY, full)
check(shown(office_changed)["all"] == shown(full)["all"] and [o["id"] for o in office_changed["offices"]] == ["newark"], "an office changed takes down that office alone")

print("a guess shared and taken back")


def fallen(after: dict, before: dict) -> list:
    """Which figures of `before` the next day's version no longer has."""
    names = lambda v: {("all", w["id"]) for w in v["all"]} | {(o["id"], w["id"]) for o in v["offices"] for w in o["waits"]} | ({("outcomes",)} if v["outcomes"] else set())  # noqa: E731
    return sorted(names(before) - names(after))


def guessing(person) -> list:
    guess = told_by("guess", row(99, outcome="granted", filedToInterview=707, filedToDecision=801))
    base = [*whole, only_interview]
    held = rs.asylum_view([*base, {**guess, "person": person}], DAY, None)
    return fallen(rs.asylum_view(base, NEXT_DAY, held), held)


check(guessing(1) == guessing(99) and len(guessing(1)) == 5, f"a guess matched to a person takes down what one matched to nobody does: {guessing(1)}")

print("rounded down to fives")


def alike(n: int) -> list[dict]:
    return [row(i, filedToInterview=700, filedToDecision=800, outcome="granted") for i in range(n)]


def numbers(x) -> list[int]:
    """Every count a stored version holds: all its numbers but the weeks."""
    if isinstance(x, dict):
        return [n for k, v in x.items() if k not in ("weeks", "held") for n in numbers(v)]
    if isinstance(x, list):
        return [n for v in x for n in numbers(v)]
    return [x] if isinstance(x, int) else []


ten, eleven = (rs.asylum_view(alike(n), DAY, None) for n in (21, 22))
check(shown(ten) == shown(eleven) and ten["lastDecisions"] == eleven["lastDecisions"], "one report more under an edge changes nothing that's published")
check(numbers(eleven) and all(n % 5 == 0 for n in numbers(eleven)), f"and no exact count is stored: {sorted(set(numbers(eleven)))}")
odd = rs.asylum_view(decided(12, 7, 4), DAY, None)
check((odd["outcomes"]["granted"], odd["outcomes"]["referred"], odd["outcomes"]["denied"], odd["outcomes"]["total"], odd["lastDecisions"]) == (10, 5, 0, 20, 20)
      and odd["all"][0]["people"] == 20, "12, 7 and 4 of 23 are stored as 10, 5, 0 of 20")

print("how cases ended")
check(rs.asylum_view(decided(10, 5, 4), DAY, None)["outcomes"] is None, "19 decisions show nothing")
first = rs.asylum_view(decided(10, 6, 4), DAY, None)
check(shown(first)["outcomes"] == {"asOf": DAY.isoformat(), "granted": 10, "referred": 5, "denied": 0, "total": 20}, "20 show as counts, each rounded down to fives")
check(not any("outcome" in json.dumps(o) for o in first["offices"]), "never by office")
second = rs.asylum_view(decided(14, 6, 4), DAY + WEEK, first)
check(second["outcomes"] == first["outcomes"] and second["builtOn"] != first["builtOn"], "4 more a week later leave the published counts as they were")
twenty_four = rs.asylum_view(decided(14, 6, 4), DAY, None)
one_more = rs.asylum_view(decided(15, 6, 4), DAY + WEEK, twenty_four)
check(one_more["outcomes"] == twenty_four["outcomes"], "24 to 25 is one report, so it shows no new version though the rounded total would move")
check(rs.asylum_view(decided(14, 6, 4), DAY + WEEK, rs.asylum_view(decided(15, 6, 4), DAY, None))["outcomes"] is None, "25 to 24 is one removal, so the counts go and don't come back a step lower")
check(rs.asylum_view(decided(18, 6, 4), DAY + WEEK, twenty_four)["outcomes"] == twenty_four["outcomes"], "4 more than 24 don't either")
third = rs.asylum_view(decided(18, 7, 4), DAY + 2 * WEEK, second)
check((third["outcomes"]["total"], third["outcomes"]["granted"], third["outcomes"]["referred"]) == (25, 15, 5), "5 more than the most the published version could hold make a new one")
many = rs.asylum_view(decided(24, 6, 4), DAY, None)
check(rs.asylum_view(decided(16, 6, 4), DAY + WEEK, many)["outcomes"] is None, "removals short of 5 under the total published keep the counts away past the week")
check(rs.asylum_view(decided(15, 6, 4), DAY + WEEK, many)["outcomes"]["granted"] == 15, "5 under it, a new version goes without them")
under = rs.asylum_view(decided(9, 6, 4), DAY + WEEK, first)
check(under["outcomes"] is None, "removals under 20 take the counts away")
back = rs.asylum_view(decided(11, 6, 4), DAY + 2 * WEEK, under)
check(back["outcomes"] is None, "and one more report doesn't bring them back beside the old version")
check(rs.asylum_view(decided(19, 6, 4), DAY + 2 * WEEK, under)["outcomes"] is not None, "5 more than the last version could hold does")
three = [told_by(f"another-{o}", row(0, office=None, outcome=o, filedToDecision=900)) for o in rs.ASYLUM_OUTCOMES]
check(rs.asylum_view(decided(10, 6, 3) + three, DAY, None)["outcomes"] is None, "one person's four decisions are one of the 20, so 19 people still show nothing")
fullest = [told_by("the fullest", row(0, office=None, outcome="denied", filedToInterview=500, filedToDecision=900)), *three]
one_each = rs.asylum_view(decided(10, 6, 4) + fullest, DAY, None)["outcomes"]
check((one_each["granted"], one_each["referred"], one_each["denied"]) == (5, 5, 5), "and it's the one that tells most")
check({"the fullest:outcome", *(f"another-{o}:outcome" for o in rs.ASYLUM_OUTCOMES)} <= set(one_each["held"]),
      "and every telling of theirs is held, so taking any back takes the counts down, counted or not")


print("apart from every other case")
doc = {"ok": True, "timelines": [], "consular": [], "asylum": people(5)}
check(b.export_lists(doc)["asylum"] == people(5) and "asylum" not in b.export_lists({k: v for k, v in doc.items() if k != "asylum"}), "the export's list is read when it's sent")


class Db:
    """A local database with the two calls the summary writer makes."""
    def __init__(self) -> None:
        self.c = sqlite3.connect(":memory:")

    def execute(self, sql, args=None):
        return self.pipeline([{"sql": sql, "args": args or []}])[0]

    def pipeline(self, reqs):
        return [self.c.execute(r["sql"], r["args"]).fetchall() for r in reqs]


import lib_db  # noqa: E402

lib_db.query_rows = lambda db, sql, args=None: [list(r) for r in db.execute(sql, args)]
lib_db.stmt = lambda sql, args=None: {"sql": sql, "args": args or []}
db = Db()
check(b.stored_summary(db, b.ASYLUM_TOTALS) is None, "no table yet reads as no version")
b.write_summaries(db, {"all": "{}", b.ASYLUM_TOTALS: json.dumps(first)})
check(b.stored_summary(db, b.ASYLUM_TOTALS) == first, "the version published is read back")
b.write_summaries(db, {"all": "{}"}, keep=(b.ASYLUM_TOTALS,))
check(b.stored_summary(db, b.ASYLUM_TOTALS) == first, "a build that didn't read Convex keeps it")
b.write_summaries(db, {"all": "{}"})
check(b.stored_summary(db, b.ASYLUM_TOTALS) is None, "one that did, and was sent no asylum list, drops it")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)
