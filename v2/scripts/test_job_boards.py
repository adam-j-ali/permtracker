#!/usr/bin/env python3
"""The job-board ingest (ingest_job_boards.py): what it says about sponsorship, and when it stops.

A wrong yes or no would change whether someone applies, so anything unclear says nothing. Every posting here is made up.
"""
from __future__ import annotations

import io
import pathlib
import sys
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


SENTENCES = [
    ("yes", "Visa sponsorship is available for this role."),
    ("yes", "We offer visa sponsorship."),
    ("yes", "<p>We will sponsor H-1B visas.</p>"),
    ("no", "We are not able to sponsor visas for this position."),
    ("no", "Visa sponsorship is not available."),
    ("no", "You must be authorized to work in the US without sponsorship."),
    ("no", "Candidates must not require sponsorship for employment visa status now or in the future."),
    (None, "The company may, but is not obligated to, sponsor a visa."),
    (None, "Visa sponsorship is not guaranteed."),
    (None, "We sponsor events and local meetups."),
    (None, "We offer visa sponsorship. We are unable to sponsor visas for this role."),
    (None, "Do you require visa sponsorship?"),
    (None, "We do not discriminate against applicants who need visa sponsorship."),
    (None, "You will not be denied visa sponsorship because of your nationality."),
    (None, "We don't just offer visa sponsorship, we also pay the fees."),
    (None, "This position does not require visa sponsorship."),
    (None, "We hire without regard to immigration status or need for sponsorship."),
    (None, "Green card sponsorship is available after one year, though not for interns."),
    (None, ""),
]
for want, words in SENTENCES:
    got = jb.sponsorship(words)
    check(got == want, f"{want!s:4} from {words!r}" + ("" if got == want else f" (got {got!r})"))

# A board that refuses its list is left alone until someone looks; any other failure is tried again.
db = SqliteTurso()
db.execute(jb.DDL, [])
db.execute(jb.DDL_STOPPED, [])
asked: list[str] = []
answers = {"refuses": urllib.error.HTTPError("u", 403, "Forbidden", {}, io.BytesIO(b"")),
           "checks": jb.Refused("a bot check"),
           "down": urllib.error.HTTPError("u", 500, "Server error", {}, io.BytesIO(b"")),
           "works": []}


def fake(system, board):
    asked.append(board)
    if isinstance(answers[board], Exception):
        raise answers[board]
    return answers[board]


jb.read_board, jb.PACE_S = fake, 0
boards = [{"system": "lever", "board": b, "employers": [b]} for b in answers]
total, failed, stopped = jb.read_all(db, boards, "2026-12-26")
check(failed == ["lever/refuses", "lever/checks", "lever/down"], f"each failure is named: {failed}")
check(sorted(r[0] for r in query_rows(db, "SELECT board FROM job_boards_stopped")) == ["checks", "refuses"],
      "a 403 and a check are stopped, a server error isn't")
asked.clear()
total, failed, stopped = jb.read_all(db, boards, "2026-12-27")
check(asked == ["down", "works"], f"a stopped board isn't asked again: {asked}")
check(stopped == ["lever/refuses", "lever/checks"], f"and the run says so: {stopped}")

sys.exit(1 if fails else 0)
