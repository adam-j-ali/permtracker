#!/usr/bin/env python3
"""The job-list ingest (ingest_job_boards.py): when it stops, and what happens to a job a list stops showing.

What a posting is taken to say is in test_job_postings.py. Every list and posting here is made up.
"""
from __future__ import annotations

import io
import json
import pathlib
import sys
import time
import urllib.error

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_job_boards as jb  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402
from lib_db import query_rows  # noqa: E402

fails: list[str] = []


def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        fails.append(msg)


db = SqliteTurso()
jb.ensure_tables(db)
db.execute("CREATE TABLE sponsor_cities (soc TEXT, state TEXT, city TEXT, slug TEXT, PRIMARY KEY (soc, state, city, slug))", [])
db.execute("INSERT INTO sponsor_cities VALUES ('', 'CA', 'NEWARK', 'acme')", [])
jb.PACE_S, jb.robots_allowed = 0, lambda url: True

# A refusal is the whole system's and is kept; a 429 rests it for the day; anything else is one list's bad day.
asked: list[str] = []
answers: dict[str, object] = {}


def fake(req, timeout):
    name = next(n for n in answers if f"/{n}" in req.full_url)
    asked.append(name)
    got = answers[name]
    if isinstance(got, int):
        raise urllib.error.HTTPError(req.full_url, got, "x", {}, io.BytesIO(b"<title>Just a moment...</title>" if got == 503 else b""))
    return io.BytesIO(got if isinstance(got, bytes) else json.dumps(got).encode())


jb.urllib.request.urlopen = fake


def run(day, lists):
    asked.clear()
    time.sleep(0.005)  # a run is told from the last by its own clock
    return jb.read_all(db, [{"system": s, "board": b, "name": b, "employers": [b]} for s, b in lists], day)


def stopped():
    return sorted((str(s), str(b)) for s, b in query_rows(db, "SELECT system, board FROM job_boards_stopped"))


LEVER = [("lever", "one"), ("lever", "two"), ("ashby", "three")]
answers.update(one=500, two=404, three={"jobs": []})
check(run("2026-12-26", LEVER)[1] == ["lever/one", "lever/two"] and asked == ["one", "two", "three"] and not stopped(),
      "a server error and a missing list are that list's alone")
answers["one"] = 429
check(run("2026-12-26", LEVER)[1] == ["lever/one", "lever/two"] and asked == ["one", "three"] and not stopped(), "a 429 ends that system's day")
for code, what in ((503, "a bot check"), (403, "a 403")):
    answers["one"] = code
    run("2026-12-27", LEVER)
    check(asked == ["one", "three"] and stopped() == [("lever", "*")], f"{what} stops the whole system")
    _, failed, left = run("2026-12-28", LEVER)
    check(asked == ["three"] and left == ["lever/one", "lever/two"] and not failed, "and it isn't asked again")
    db.execute("DELETE FROM job_boards_stopped", [])

# A job the list stops showing is closed, never deleted, and keeps the day it was first seen.
def job(i, title="Engineer", place="Newark, CA", words=""):
    return {"id": i, "title": title, "absolute_url": f"https://jobs.example/{i}", "location": {"name": place}, "content": words}


def rows():
    return [(str(i), int(o), a, b) for i, o, a, b in query_rows(db, "SELECT job_id, open, first_day, read_day FROM job_openings ORDER BY job_id")]


G = [("greenhouse", "acme")]
answers["acme"] = {"jobs": [job(1), job(2), job(3, "Join our Talent Community"), job(4, place="Hilversum, NH", words="We offer visa sponsorship."),
                            job(5, place="Paris, France", words="We offer visa sponsorship.")]}
run("2026-12-26", G)
check([r[0] for r in rows()] == ["1", "2", "4", "5"], "an invitation to a talent community isn't an open job")
got = {str(i): (s, None if u is None else int(u), y) for i, s, u, y in query_rows(db, "SELECT job_id, states, us, sponsor FROM job_openings")}
check(got["1"][:2] == (",CA,", 1) and got["4"][:2] == ("", None), f"a state counts only for a city DOL has there: {got}")
check(got["4"][2] == "yes" and got["5"][1:] == (0, None), "a job abroad says nothing about a US visa")
answers["acme"] = {"jobs": [job(1)]}
run("2026-12-27", G)
check(rows() == [("1", 1, "2026-12-26", "2026-12-27"), ("2", 0, "2026-12-26", "2026-12-26"), ("4", 0, "2026-12-26", "2026-12-26"),
                 ("5", 0, "2026-12-26", "2026-12-26")], f"gone from the list is closed: {rows()}")
answers["acme"] = {"nothing": "expected"}
run("2026-12-28", G)
check(rows()[0] == ("1", 1, "2026-12-26", "2026-12-27"), "a list that changed its shape keeps its last answer and that day")

# When each job first reached us, and what was on a list the first time it was read (the emails about an employer's new
# jobs, convex/jobFollows.ts).
def times():
    jobs = {str(i): None if t is None else int(t) for i, t in query_rows(db, "SELECT job_id, first_at FROM job_openings WHERE board = 'first'")}
    first, last = (None if t is None else int(t) for t in query_rows(db, "SELECT first_read_at, read_at FROM job_lists WHERE board = 'first'")[0])
    return jobs, first, last


F = [{"system": "greenhouse", "board": "first", "name": "First", "employers": ["first"]}]
jb.store_lists(db, F)
answers["first"] = 500
run("2026-12-26", [("greenhouse", "first")])
check(times() == ({}, None, None), "a list that has never answered has no first read")
answers["first"] = {"jobs": [job(1), job(2)]}
run("2026-12-27", [("greenhouse", "first")])
seen, first, last = times()
check(first is not None and first == last and set(seen.values()) == {first}, "everything on a list's first read carries that read's own time")
answers["first"] = {"jobs": [job(1), job(3)]}
jb.store_lists(db, F)
run("2026-12-28", [("greenhouse", "first")])
now, first2, last2 = times()
check(first2 == first and last2 > first and now == {"1": first, "2": first, "3": last2}, f"a job keeps the time it first came, and a list its first read: {now}")
answers["first"] = {"jobs": [job(1), job(2), job(3)]}
run("2026-12-29", [("greenhouse", "first")])
check(times()[0] == now, "a job that comes back isn't a new one")

# A table made before the columns existed gets them, and what it held is never new.
old = SqliteTurso()
old.script([d.replace(", first_at INTEGER", "").replace(", first_read_at INTEGER, read_at INTEGER", "") for d in jb.DDL])
old.execute("INSERT INTO job_openings VALUES ('lever', 'x', '1', 'Engineer', NULL, '', 1, NULL, 'https://jobs.example/1', NULL, 1, '2026-12-26', '2026-12-26', 1)", [])
jb.ensure_tables(old)
jb.ensure_tables(old)
check([tuple(r) for r in query_rows(old, "SELECT job_id, first_at FROM job_openings")] == [("1", None)], "a job held before the column has no first time")
check([str(r[1]) for r in query_rows(old, "PRAGMA table_info(job_lists)")][-2:] == ["first_read_at", "read_at"], "and the lists gain their two")

# The file itself.
lists = json.loads(jb.BOARDS.read_text())
check(len({(e["system"], e["board"]) for e in lists}) == len(lists) and all(e["name"].strip() and e["employers"] and e["system"] in jb.URLS for e in lists),
      "every list is named once, with its own name and an employer")
mains = [e["employers"][0] for e in lists]
jb.store_lists(db, lists)
jb.store_lists(db, lists[1:])
off = [tuple(r) for r in query_rows(db, "SELECT system, board FROM job_lists WHERE listed = 0 AND board <> 'first'")]
check(off == [(lists[0]["system"], lists[0]["board"])] * len(lists[0]["employers"]), "a list taken out of the file is no longer anyone's")

sys.exit(1 if fails else 0)
