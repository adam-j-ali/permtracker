#!/usr/bin/env python3
"""The careers-page check (ingest_careers_links.py): a site that refuses is never asked again, and a link that stops
being the employer's own stops being shown. Addresses are made up."""
from __future__ import annotations

import io
import pathlib
import sys
import urllib.error

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_careers_links as cl  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402
from lib_db import query_rows  # noqa: E402

fails: list[str] = []


def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        fails.append(msg)


class Page:
    def __init__(self, url, body):
        self.url, self.body = url, body.encode()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def geturl(self):
        return self.url

    def read(self, n):
        return self.body[:n]


asked: list[str] = []


def fake(req, timeout):
    url = req.full_url
    asked.append(url)
    for host, code in (("no.example", 403), ("slow.example", 429), ("gone.example", 404), ("down.example", 500)):
        if host in url:
            raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
    if "wall.example" in url:
        return Page(url, "<title>Just a moment...</title>")
    if "wall503.example" in url:
        raise urllib.error.HTTPError(url, 503, "x", {}, io.BytesIO(b"<title>Just a moment...</title>"))
    return Page(url, "<title>Careers</title>")


cl.urllib.request.urlopen, cl.robots_allowed, cl.PACE_S = fake, lambda url: True, 0
db = SqliteTurso()
db.execute(cl.DDL, [])
db.execute(cl.DDL_STOPPED, [])
entries = [{"slug": s, "url": u} for s, u in (
    ("a", "https://ok.example/careers"), ("b", "https://ok.example/careers"), ("c", "https://no.example/careers"),
    ("d", "https://no.example/jobs"), ("e", "https://wall.example/careers"), ("f", "https://slow.example/careers"),
    ("g", "https://gone.example/careers"), ("h", "https://down.example/careers"))]
got = cl.check_all(db, entries, "2026-12-26")
check(got == ["works", "works", "refused", "refused", "refused", "refused", "drop", "keep"], f"each answer: {got}")
check(asked.count("https://ok.example/careers") == 1, "a shared address is asked once")
check(sum("no.example" in u for u in asked) == 1, "a refusing site is asked once, not once an address")
check(sorted(r[0] for r in query_rows(db, "SELECT host FROM careers_stopped")) == ["no.example", "slow.example", "wall.example"],
      "a 403, a 429 and a bot check are recorded; a 404 and a 500 aren't")
asked.clear()
cl.check_all(db, entries, "2027-01-02")
check(not any(h in u for u in asked for h in ("no.example", "slow.example", "wall.example")), f"never asked again: {asked}")

check(cl.check("https://wall503.example/careers", {}) == "refused", "a bot check behind a 503 is a refusal too")
db.execute("DELETE FROM careers_stopped", [])

PAGE = "<h1>Careers at Acme</h1>"
for final, body, want, what in (
    ("https://careers.acme.example/", PAGE, "works", "another host of the same site"),
    ("https://acme.wd5.myworkdayjobs.com/careers", PAGE, "works", "its applicant system"),
    ("https://jobs.buyer.example/careers", PAGE, "drop", "another company's site"),
    ("https://acme.example/", PAGE, "drop", "sent to the home page"),
    ("https://acme.example/careers", "<h1>Page not found</h1>", "drop", "a page that says it's gone"),
    ("https://acme.example/careers", "<h1>Our products</h1>", "drop", "a page about something else"),
    ("https://acme.example/careers", "<title>Working at Acme</title>", "works", "careers in other words"),
):
    check(cl.judge("https://www.acme.example/careers", final, body) == want, f"{want}: {what}")


def shown():
    return {str(s): (str(u), str(d)) for s, u, d in query_rows(db, "SELECT employer_slug, url, seen_day FROM careers_links WHERE gone_day IS NULL")}


A, B, C = ({"slug": s, "url": f"https://{s}.example/careers"} for s in "abc")
cl.store(db, [A, B, C], ["works", "works", "works"], "2026-12-26")
cl.store(db, [A, B, C], ["drop", "keep", "refused"], "2027-01-02")
check(shown() == {"b": (B["url"], "2026-12-26")}, f"gone and refused are hidden, unanswered keeps its day: {shown()}")
cl.store(db, [A, {**B, "url": "https://b.example/jobs"}], ["works", "keep"], "2027-01-09")
check(shown() == {"a": (A["url"], "2027-01-09")}, f"found again is shown again; a corrected address isn't shown until it answers: {shown()}")
check(len(query_rows(db, "SELECT 1 FROM careers_links")) == 3, "and nothing was deleted")

sys.exit(1 if fails else 0)
