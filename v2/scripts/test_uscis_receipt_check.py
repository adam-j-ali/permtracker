#!/usr/bin/env python3
"""The hand-run receipt check prints a success and an error, says nothing was sent, and never prints the secret."""
from __future__ import annotations

import contextlib
import datetime
import io
import os
import sys
import urllib.error

import uscis_receipt_check as m

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"{'ok  ' if ok else 'FAIL'} {name}{'' if ok else ': ' + detail}")
    if not ok:
        failures.append(name)


KNOWN = {"receipt": "TEST-ONE", "answer": "ok", "told": "Case Was Received", "decision": "alert",
         "result": {"status": "Case Was Approved", "form": "I-140"}}
UNKNOWN = {"receipt": "TEST-TWO", "answer": "not_found", "told": None, "decision": "no-case", "result": {"status": "", "form": None}}
DOWN = {"receipt": "TEST-ONE", "answer": "unavailable", "told": None, "decision": "retry", "result": None}
NOW = datetime.datetime(2026, 12, 28, 2, 30, tzinfo=datetime.timezone.utc)

text, both = m.report({"lines": [KNOWN, UNKNOWN], "sent": 0}, NOW)
check("a success and an error pass", both, text)
check("the success shows its form and status", "Form: I-140" in text and "Status: Case Was Approved" in text, text)
check("the error is named with its code", "no case under this number (404)" in text, text)
check("it says nothing was sent", "2 checked: 1 success, 1 error. Messages sent: 0." in text, text)
check("the time is Eastern, with its weekday", "Sunday Dec 27 2026, 9:30:00 PM EST" in text, text)

text, both = m.report({"lines": [DOWN, UNKNOWN], "sent": 0}, NOW)
check("no answer from USCIS isn't a pass", not both, text)
check("no answer says the next run asks again", "The next run asks again." in text, text)


def run(argv: list[str], env: dict[str, str], ask) -> tuple[int, str]:
    for k in ("REVALIDATE_BASE", "REVALIDATE_SECRET"):
        os.environ.pop(k, None)
    os.environ.update(env)
    m.ask = ask
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
        code = m.main(argv)
    return code, buf.getvalue()


ENV = {"REVALIDATE_BASE": "http://127.0.0.1:1", "REVALIDATE_SECRET": "do-not-print-me"}
seen: list = []


def good(base, secret, told):
    seen.append(told)
    return {"lines": [KNOWN, UNKNOWN], "sent": 0}


def closed(*_):
    raise urllib.error.HTTPError("u", 404, "x", {}, None)


def refused(*_):
    raise urllib.error.HTTPError("u", 401, "x", {}, None)


code, out = run(["Case Was Received"], ENV, good)
check("a good run exits 0", code == 0, out)
check("the status given by hand is passed on", seen == ["Case Was Received"], str(seen))
check("the secret is never printed", "do-not-print-me" not in out, "printed")
code, out = run([], ENV, closed)
check("a closed demo exits 2 and says so", code == 2 and "the demo is closed" in out, out)
code, out = run([], ENV, refused)
check("a refusal exits 2 without the secret", code == 2 and "answered 401" in out and "do-not-print-me" not in out, out)
code, out = run([], {}, good)
check("without the runner it doesn't run", code == 2 and "Not run" in out, out)

sys.exit(1 if failures else 0)
