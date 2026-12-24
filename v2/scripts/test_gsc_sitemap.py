"""Tests for gsc_sitemap.py and lib_gsc's sitemap calls: the request Search Console gets, the scope each mode asks for,
what the command prints, and that it fails when Search Console doesn't show the submission. Nothing here calls Google."""
from __future__ import annotations

import contextlib
import datetime as dt
import io
import json
import os
import sys
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gsc_sitemap as g  # noqa: E402
import lib_gsc  # noqa: E402

FAILS: list[str] = []
INDEX = "https://permtracker.app/sitemap.xml"
ENCODED = ("https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Apermtracker.app/sitemaps/"
           "https%3A%2F%2Fpermtracker.app%2Fsitemap.xml")
#: 2:05:03 PM UTC on Dec 21 2026 is 9:05 AM Eastern (EST).
NOW = 1797861903.0
STATUS = {"path": INDEX, "lastSubmitted": "2026-12-21T14:05:03.120Z", "lastDownloaded": "2026-12-20T08:00:00Z",
          "isPending": True, "isSitemapsIndex": True, "warnings": "0", "errors": "0",
          "contents": [{"type": "web", "submitted": "537770"}]}


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


class Answer(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def requests() -> None:
    sent = []
    real = lib_gsc.urllib.request.urlopen
    lib_gsc.urllib.request.urlopen = lambda req, timeout=None: (sent.append(req), Answer(json.dumps(STATUS).encode()))[1]
    try:
        lib_gsc.submit_sitemap("tok")
        got = lib_gsc.sitemap_status("tok")
    finally:
        lib_gsc.urllib.request.urlopen = real
    put, get = sent
    check(put.get_method() == "PUT" and put.full_url == ENCODED and put.data is None,
          f"submits the sitemap index by a PUT with no body, the property and the sitemap each encoded: {put.get_method()} {put.full_url}")
    check(put.get_header("Authorization") == "Bearer tok", "sends the token as a bearer header")
    check(get.get_method() == "GET" and get.full_url == ENCODED and got == STATUS, "reads the same sitemap back")


def run(argv: list[str], status: dict, submit_error: Exception | None = None) -> tuple[int, str, list, list]:
    scopes, submitted = [], []

    def submit(tok: str, feed: str) -> None:
        if submit_error:
            raise submit_error
        submitted.append((tok, feed))
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        rc = g.main(argv, token=lambda s: (scopes.append(s), "tok")[1], submit=submit,
                    read=lambda tok, feed: status, clock=lambda: NOW)
    return rc, out.getvalue(), scopes, submitted


def command() -> None:
    check(g.when_et("2026-12-21T14:05:03.120Z") == "Mon Dec 21, 9:05 AM EST" and g.when_et(None) == "never",
          f"Google's instants read as Eastern 12-hour times: {g.when_et('2026-12-21T14:05:03.120Z')}")

    rc, out, scopes, submitted = run([], STATUS)
    check(rc == 0 and submitted == [("tok", INDEX)] and scopes == [lib_gsc.WRITE_SCOPE],
          f"submits the index with the read-write scope: {rc} {submitted} {scopes}")
    check("Submitted https://permtracker.app/sitemap.xml to Search Console at Mon Dec 21, 9:05 AM EST." in out
          and "(sitemap index): last submitted Mon Dec 21, 9:05 AM EST, last read by Google Sun Dec 20, 3:00 AM EST." in out
          and "Google hasn't read it since the last submission yet." in out and "537,770 web addresses listed." in out,
          f"says what it did and what Search Console now holds:\n{out}")
    check("error" not in out, "no errors or warnings, no line about them")

    rc, out, scopes, submitted = run([], {**STATUS, "lastSubmitted": "2026-12-01T10:00:00Z"})
    check(rc == 1 and "FAIL" in out, f"fails when Search Console's last submission is older than the request: {rc}")

    rc, out, scopes, submitted = run(["--check"], {**STATUS, "isPending": False, "errors": "2"})
    check(rc == 0 and submitted == [] and scopes == [lib_gsc.SCOPE] and "Submitted" not in out
          and "2 errors and 0 warnings" in out and "hasn't read" not in out,
          f"--check reads with the read-only scope and submits nothing:\n{out}")

    refused = urllib.error.HTTPError(ENCODED, 403, "Forbidden", {},
                                     io.BytesIO(b'{"error": {"code": 403, "message": "User does not have sufficient permission"}}'))
    rc, out, scopes, submitted = run([], STATUS, refused)
    check(rc == 1 and "refused the submission: HTTP 403: User does not have sufficient permission" in out,
          f"a refusal fails with Google's reason: {out.strip()}")

    with contextlib.redirect_stderr(io.StringIO()):
        try:
            g.main(["--url", "https://elsewhere.example/sitemap.xml"], token=lambda s: "tok")
            off_site = False
        except SystemExit as exc:
            off_site = exc.code == 2
    check(off_site, "refuses a sitemap off the site")


def nightly() -> None:
    """Hand back only what Google hasn't read lately, once per KEEP_DAYS, and name the index's lists it left alone."""
    day = lambda n: dt.datetime.fromtimestamp(NOW - n * 86400 - 60, dt.timezone.utc).isoformat().replace("+00:00", "Z")  # noqa: E731

    def held(pages: dict | None, index: dict, lists: list[dict]) -> tuple[dict, list]:
        given: list = []

        def read(tok: str, feed: str) -> dict:
            if feed == lib_gsc.PAGES_SITEMAP and pages is None:
                raise urllib.error.HTTPError(feed, 404, "Not Found", {}, io.BytesIO(b"{}"))
            return pages if feed == lib_gsc.PAGES_SITEMAP else index
        return g.keep_read("tok", lambda tok, feed: given.append(feed), read, lambda tok: lists, NOW), given

    fresh = {"lastDownloaded": day(1), "lastSubmitted": day(40), "contents": [{"submitted": "7604"}]}
    old = {"lastDownloaded": day(51), "lastSubmitted": day(51)}
    doc, given = held(old, fresh, [])
    check(given == [lib_gsc.PAGES_SITEMAP] and doc["feeds"][0]["handedBack"] and not doc["feeds"][1]["handedBack"],
          f"hands back the list unread for 51 days and leaves the one read yesterday: {given}")
    doc, given = held({**old, "lastSubmitted": day(1)}, fresh, [])
    check(given == [] and doc["feeds"][0]["readDaysAgo"] == 51, "never twice inside KEEP_DAYS, however long it's unread")
    doc, given = held(None, fresh, [])
    check(given == [lib_gsc.PAGES_SITEMAP], "a sitemap Search Console was never given is handed over")
    doc, _ = held(fresh, fresh, [{"path": "a", "lastDownloaded": day(3)}, {"path": "b", "lastDownloaded": day(60)}, {"path": "c"}])
    check([s["url"] for s in doc["stale"]] == ["c", "b"] and doc["lists"] == 3, f"names the lists it left alone, never read first: {doc['stale']}")


def main() -> int:
    requests()
    command()
    nightly()
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
