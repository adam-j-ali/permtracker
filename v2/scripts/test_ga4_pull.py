"""Tests for ga4_pull.py: the requests it makes, the doc it builds from a recorded answer (made-up figures in
fixtures/ga4_run_report.json), the Eastern day it reads, what a failure records, that no token is ever printed, and
where the server's unit runs it."""
from __future__ import annotations

import contextlib
import datetime as dt
import io
import json
import os
import re
import sys
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ga4_pull as g  # noqa: E402

FAILS: list[str] = []
with open(os.path.join(HERE, "fixtures", "ga4_run_report.json"), encoding="utf-8") as f:
    RECORDED = {k: v for k, v in json.load(f).items() if not k.startswith("_")}
DAY = "2026-12-20"
#: 6:25 AM Eastern on Monday Dec 21 2026, when the server's timer runs it.
MORNING = dt.datetime(2026, 12, 21, 11, 25, tzinfo=dt.timezone.utc)


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


class FakeDb:
    """Takes write_doc's and record_run's statements and keeps them."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, list]] = []

    def execute(self, sql: str, args=None, **_kw) -> dict:
        self.calls.append((sql, list(args or [])))
        return {}

    def doc(self, key: str) -> dict | None:
        got = [a for s, a in self.calls if "perm_docs" in s and a and a[0] == key]
        return json.loads(got[-1][1]) if got else None

    def runs(self) -> list[tuple[str, str]]:
        """(status, note) of each run recorded."""
        return [(a[1], a[3]) for s, a in self.calls if s.startswith("INSERT INTO ingest_runs")]


def recorded(body: dict) -> dict:
    """The recorded answer to one of requests_for(DAY)'s bodies, found by its dimension."""
    dim = body["dimensions"][0]["name"]
    return next(v for v in RECORDED.values() if v["dimensionHeaders"][0]["name"] == dim)


def http_error(code: int, message: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(g.API, code, "refused", {}, io.BytesIO(json.dumps({"error": {"message": message}}).encode()))


def requests() -> None:
    asked = g.requests_for(DAY)
    check(sorted(asked) == ["channels", "countries", "days", "devices", "keyEvents", "pages"], f"six requests: {sorted(asked)}")
    days = asked["days"]
    check(days["dateRanges"] == [{"startDate": "2026-12-13", "endDate": DAY}] and days["limit"] == 8
          and days["dimensions"] == [{"name": "date"}] and [m["name"] for m in days["metrics"]] == list(g.TOTALS),
          f"the totals: one row a day for yesterday and the seven before: {days}")
    for name in ("channels", "countries", "devices", "pages", "keyEvents"):
        check(asked[name]["dateRanges"] == [{"startDate": DAY, "endDate": DAY}], f"{name}: yesterday alone")
    check(all(isinstance(b["limit"], int) and 0 < b["limit"] <= 20 for b in asked.values()),
          f"every request asks for 20 rows or fewer: {[b['limit'] for b in asked.values()]}")
    check(asked["countries"]["limit"] == 10 and asked["pages"]["limit"] == 15, "the busiest 10 countries and 15 pages")
    check(asked["pages"]["dimensions"] == [{"name": "pagePath"}], "page paths only, never the query string")
    check(asked["pages"]["orderBys"] == [{"metric": {"metricName": "screenPageViews"}, "desc": True}]
          and asked["countries"]["orderBys"] == [{"metric": {"metricName": "activeUsers"}, "desc": True}],
          "pages by views and countries by people, the biggest first")
    check(asked["channels"]["dimensions"] == [{"name": "sessionDefaultChannelGroup"}]
          and asked["devices"]["dimensions"] == [{"name": "deviceCategory"}]
          and asked["keyEvents"]["metrics"] == [{"name": "keyEvents"}], "channels, devices and key events by GA4's names")
    check(g.API.endswith("/v1beta/properties/571184757:runReport") and g.SCOPE.endswith("analytics.readonly"),
          "the property's runReport, with the read-only scope")


def calls() -> None:
    """run_report: one retry after a busy answer, none after a refusal, the token only in its header."""
    sent: list = []
    waits: list = []

    class Answer(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

    def busy_then_fine(req, timeout):
        sent.append((req, timeout))
        if len(sent) == 1:
            raise http_error(503, "busy")
        return Answer(b'{"rows": []}')
    real = g.urllib.request.urlopen
    try:
        g.urllib.request.urlopen = busy_then_fine
        try:
            got = g.run_report("tok", {"limit": 1}, sleep=waits.append)
        except urllib.error.HTTPError as e:
            got = f"raised HTTP {e.code}"
        check(got == {"rows": []} and len(sent) == 2 and waits == [g.RETRY_WAIT_S],
              f"a busy answer is tried once more after a wait: {len(sent)} calls, waits {waits}")
        req, timeout = sent[0]
        check(req.get_header("Authorization") == "Bearer tok" and req.get_method() == "POST" and timeout == g.TIMEOUT_S
              and json.loads(req.data) == {"limit": 1}, "posts the body with the token in its header, with a time limit")
        sent.clear()
        waits.clear()

        def refused(req, timeout):
            sent.append(req)
            raise http_error(403, "User does not have sufficient permissions for this property.")
        g.urllib.request.urlopen = refused
        try:
            g.run_report("tok", {}, sleep=waits.append)
            check(False, "a refusal raises")
        except urllib.error.HTTPError as e:
            check(e.code == 403 and len(sent) == 1 and waits == [], f"a refusal isn't tried again: {len(sent)} calls")
        sent.clear()

        def always_busy(req, timeout):
            sent.append(req)
            raise http_error(429, "quota")
        g.urllib.request.urlopen = always_busy
        try:
            g.run_report("tok", {}, sleep=waits.append)
            check(False, "a second busy answer raises")
        except urllib.error.HTTPError:
            check(len(sent) == 2, f"busy twice stops at two calls: {len(sent)}")
    finally:
        g.urllib.request.urlopen = real


def doc_shape() -> None:
    doc = g.build_doc(DAY, RECORDED)
    y, w = doc["yesterday"], doc["week"]
    check(doc["day"] == DAY and doc["property"] == "571184757" and doc["timeZone"] == "America/New_York"
          and doc["thresholded"] is False, f"names the day, the property and GA4's time zone: {doc['day']} {doc['timeZone']}")
    check(y == {"activeUsers": 168, "newUsers": 120, "sessions": 210, "screenPageViews": 330, "engagedSessions": 126,
                "userEngagementDuration": 7560, "engagementRate": 0.6, "averageEngagementTime": 45.0},
          f"yesterday's figures, with the engagement rate and time worked out as GA4 does: {y}")
    # The seven days before: 100 + 110 + ... + 160 people, 4,000 + ... + 6,400 seconds, 555 of 1,050 sessions engaged.
    check(w == {"from": "2026-12-13", "to": "2026-12-19", "daysWithData": 7, "activeUsers": 910, "newUsers": 665,
                "sessions": 1050, "screenPageViews": 2520, "engagedSessions": 555, "userEngagementDuration": 36400,
                "engagementRate": 0.5286, "averageEngagementTime": 40.0},
          f"the seven days before, summed, rates from the sums: {w}")
    check([d["day"] for d in doc["days"]] == [f"2026-12-{n}" for n in range(13, 21)],
          f"each day in order, whatever order GA4 sent: {[d['day'] for d in doc['days']]}")
    check(doc["channels"][0] == {"name": "Organic Search", "sessions": 150, "activeUsers": 120, "engagedSessions": 100}
          and len(doc["channels"]) == 4, f"channels by sessions: {doc['channels'][:1]}")
    check(doc["countries"][:2] == [{"name": "United States", "activeUsers": 90, "sessions": 110},
                                   {"name": "India", "activeUsers": 40, "sessions": 52}], f"countries: {doc['countries'][:2]}")
    check([d["name"] for d in doc["devices"]] == ["mobile", "desktop", "tablet"], f"devices: {doc['devices']}")
    check(doc["pages"][0] == {"path": "/", "screenPageViews": 120, "activeUsers": 90}, f"pages by views: {doc['pages'][:1]}")
    check(doc["keyEvents"] == [{"name": "sign_up", "keyEvents": 3}], f"key events that happened only: {doc['keyEvents']}")
    check(isinstance(doc["computedAt"], int) and doc["computedAt"] > 1_700_000_000_000, "stamped in milliseconds")

    gaps = json.loads(json.dumps(RECORDED))
    gaps["days"]["rows"] = [r for r in gaps["days"]["rows"] if r["dimensionValues"][0]["value"] not in ("20261213", "20261214")]
    w = g.build_doc(DAY, gaps)["week"]
    check(w["daysWithData"] == 5 and w["activeUsers"] == 700, f"a missing day is no day, never a zero: {w['daysWithData']}, {w['activeUsers']}")
    none = json.loads(json.dumps(RECORDED))
    none["days"]["rows"] = [r for r in none["days"]["rows"] if r["dimensionValues"][0]["value"] != "20261220"]
    check(g.build_doc(DAY, none) is None, "no row for yesterday: no doc")
    odd = json.loads(json.dumps(RECORDED))
    odd["pages"]["metadata"]["subjectToThresholding"] = True
    odd["days"]["metadata"]["timeZone"] = "America/Los_Angeles"
    got = g.build_doc(DAY, odd)
    check(got["thresholded"] is True and got["timeZone"] == "America/Los_Angeles", "keeps GA4's thresholding and time zone")


def runs() -> None:
    db = FakeDb()
    with contextlib.redirect_stdout(io.StringIO()):
        rc = g.main([], db=db, fetch=recorded, now=MORNING)
    doc = db.doc("ga4_daily")
    check(rc == 0 and doc and doc["day"] == DAY, f"a morning run writes perm_docs['ga4_daily'] for yesterday: rc {rc}")
    check(db.runs() == [("ok", "2026-12-20: 168 people, 210 sessions, 330 page views; 7 of the 7 days before read")],
          f"and records a clean run: {db.runs()}")

    # 10 PM Eastern on Dec 20 is already Dec 21 in UTC; yesterday is still the 19th.
    asked: list = []

    def late(body: dict) -> dict:
        asked.append(body["dateRanges"][0]["endDate"])
        return recorded(body)
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        g.main(["--dry-run"], fetch=late, now=dt.datetime(2026, 12, 21, 3, 0, tzinfo=dt.timezone.utc))
    check(set(asked) == {"2026-12-19"}, f"yesterday is the Eastern one: {sorted(set(asked))}")

    db = FakeDb()

    def refused(body: dict) -> dict:
        raise http_error(403, "User does not have sufficient permissions for this property.")
    with contextlib.redirect_stderr(io.StringIO()):
        rc = g.main([], db=db, fetch=refused, now=MORNING)
    check(rc == 1 and db.doc("ga4_daily") is None
          and db.runs() == [("failed", "the days report: HTTP 403: User does not have sufficient permissions for this property.")],
          f"a refusal records a failed run with Google's reason and writes no doc: rc {rc}, {db.runs()}")

    db = FakeDb()

    def empty(body: dict) -> dict:
        return {"metadata": {"timeZone": "America/New_York"}, "kind": "analyticsData#runReport"}
    with contextlib.redirect_stderr(io.StringIO()):
        rc = g.main([], db=db, fetch=empty, now=MORNING)
    check(rc == 1 and db.doc("ga4_daily") is None and db.runs() and db.runs()[0][0] == "failed"
          and db.runs()[0][1].startswith("GA4 had no figures for 2026-12-20"),
          f"a run that reads nothing records why: {db.runs()}")

    db = FakeDb()

    def broken(body: dict) -> dict:
        return {"rows": [{"metricValues": []}]}
    with contextlib.redirect_stderr(io.StringIO()):
        rc = g.main([], db=db, fetch=broken, now=MORNING)
    check(rc == 1 and db.runs() and db.runs()[0][1].startswith("reading GA4's answers: KeyError"),
          f"an answer it can't read is a failure too: {db.runs()}")

    db = FakeDb()
    with contextlib.redirect_stderr(io.StringIO()):
        rc = g.main(["--dry-run"], db=db, fetch=refused, now=MORNING)
    check(rc == 1 and db.calls == [], "a dry run writes nothing, even its failure")


def secrets() -> None:
    """The token never reaches the screen or the run log, whatever fails."""
    secret = "ya29.SECRET-TOKEN-VALUE"
    real_token, real_report = g.lib_gsc.access_token, g.run_report
    out, err = io.StringIO(), io.StringIO()
    db = FakeDb()
    try:
        g.lib_gsc.access_token = lambda **_kw: secret

        def refused(token: str, body: dict) -> dict:
            assert token == secret
            raise http_error(401, "Request had invalid authentication credentials.")
        g.run_report = refused
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            rc = g.main([], db=db, now=MORNING)
    finally:
        g.lib_gsc.access_token, g.run_report = real_token, real_report
    logged = out.getvalue() + err.getvalue() + json.dumps(db.calls)
    check(rc == 1 and secret not in logged and "HTTP 401" in logged, "a refused token is reported by its status, never printed")

    def no_key(**_kw):
        raise FileNotFoundError("no Search Console key: set GSC_KEY_FILE or install /etc/permtracker/gsc-service-account.json")
    db = FakeDb()
    try:
        g.lib_gsc.access_token = no_key
        with contextlib.redirect_stderr(io.StringIO()):
            rc = g.main([], db=db, now=MORNING)
    finally:
        g.lib_gsc.access_token = real_token
    check(rc == 1 and db.runs() and db.runs()[0][1].startswith("the service account's token: FileNotFoundError: no Search"),
          f"a missing key names the token step: {db.runs()}")


def unit() -> None:
    """The server runs it inside the Search Console unit, after the pull and before the index check and the sitemap
    hand-back, and a GA4 failure never stops either."""
    path = os.path.join(HERE, "oracle", "systemd", "permtracker-gsc.service")
    with open(path, encoding="utf-8") as f:
        starts = re.findall(r"^ExecStart=(.*)$", f.read(), re.M)
    check(starts == ["/usr/bin/python3 scripts/gsc_pull.py", "-/usr/bin/python3 scripts/ga4_pull.py",
                     "/usr/bin/python3 scripts/gsc_inspect.py", "/usr/bin/python3 scripts/gsc_sitemap.py --keep-read"],
          f"runs between the two Search Console steps: {starts}")


def main() -> int:
    requests()
    calls()
    doc_shape()
    runs()
    secrets()
    unit()
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
