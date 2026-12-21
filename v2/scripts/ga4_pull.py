"""Google Analytics 4's figures for permtracker.app, read once a day for the morning report.

Each run reads yesterday, an Eastern day, from GA4's Data API (runReport) as the service account gsc-reader, an
Administrator on the property: people (active users), new people, sessions, page views, engaged sessions and engagement
time, for yesterday and for each of the seven days before it. Then yesterday alone by default channel group, by country
(the busiest COUNTRIES), by device, the PAGES most viewed page paths, and the key events. All of it goes in one
perm_docs['ga4_daily'] row, which the morning report reads (daily_monitor.py, ga_verdict).

Page paths only, never a query string: the site takes private parameters and identifiers out of every address it sends
Google (src/lib/analyticsRedact.ts), and GA4's own redaction is on too.

Every request asks for a fixed, small number of rows, waits at most TIMEOUT_S, and is tried once more after
RETRY_WAIT_S when Google is busy. Any failure, and a run that reads nothing for yesterday, records a failed run in
ingest_runs with the reason, which the morning report's ingest check turns red; nothing is written to the doc then, so
the doc keeps the last good day.

Run by permtracker-gsc.service on the server after the Search Console pull, with the same key, handed over by systemd
(lib_gsc.key_file). Runs on the Mac too.

Usage:
    python3 scripts/ga4_pull.py             # yesterday, and the seven days before it
    python3 scripts/ga4_pull.py --dry-run   # read and print the totals; no database

Tests: python3 scripts/test_ga4_pull.py
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_gsc  # noqa: E402
from lib_days import today_et  # noqa: E402
from lib_db import Database, record_run, write_doc  # noqa: E402

SCRIPT = "ga4_pull.py"
DOC_KEY = "ga4_daily"
#: The GA4 property of permtracker.app (its web stream's measurement ID is G-4CH8WH4Y3J).
PROPERTY = "571184757"
API = f"https://analyticsdata.googleapis.com/v1beta/properties/{PROPERTY}:runReport"
#: Read-only: this script never changes anything in GA4.
SCOPE = "https://www.googleapis.com/auth/analytics.readonly"
#: The days compared with yesterday.
WEEK = 7
#: Rows asked for in each breakdown. GA4's default channel group has under 20 values and its device category three.
CHANNELS = 20
COUNTRIES = 10
DEVICES = 5
PAGES = 15
KEY_EVENTS = 20
TIMEOUT_S = 60
#: Google's busy answers, tried once more after RETRY_WAIT_S; any other refusal fails the run at once.
RETRY_CODES = frozenset({429, 500, 502, 503, 504})
RETRY_WAIT_S = 20
#: A failure's reason is cut to this many characters for the run log.
NOTE_MAX = 300

#: The day's figures, in GA4's own names. The engagement rate and the average engagement time are worked out from
#: these sums, as GA4 does, so a week's figures are true sums and never averages of averages.
TOTALS = ("activeUsers", "newUsers", "sessions", "screenPageViews", "engagedSessions", "userEngagementDuration")


def report(dimension: str, metrics: tuple[str, ...], start: str, end: str, limit: int, order_by: str | None = None) -> dict:
    """One runReport body: one dimension, its metrics, the days start..end (inclusive), at most `limit` rows, the
    biggest `order_by` first."""
    body = {"dateRanges": [{"startDate": start, "endDate": end}], "dimensions": [{"name": dimension}],
            "metrics": [{"name": m} for m in metrics], "limit": limit}
    if order_by:
        body["orderBys"] = [{"metric": {"metricName": order_by}, "desc": True}]
    return body


def requests_for(day: str) -> dict[str, dict]:
    """Every request one run makes, by name: the totals for `day` and the WEEK days before it, one row a day, then
    `day` alone by channel, country, device, page path and key event."""
    first = (dt.date.fromisoformat(day) - dt.timedelta(days=WEEK)).isoformat()
    return {
        "days": report("date", TOTALS, first, day, WEEK + 1),
        "channels": report("sessionDefaultChannelGroup", ("sessions", "activeUsers", "engagedSessions"), day, day,
                           CHANNELS, "sessions"),
        "countries": report("country", ("activeUsers", "sessions"), day, day, COUNTRIES, "activeUsers"),
        "devices": report("deviceCategory", ("activeUsers", "sessions"), day, day, DEVICES, "activeUsers"),
        "pages": report("pagePath", ("screenPageViews", "activeUsers"), day, day, PAGES, "screenPageViews"),
        "keyEvents": report("eventName", ("keyEvents",), day, day, KEY_EVENTS, "keyEvents"),
    }


def run_report(token: str, body: dict, timeout: float = TIMEOUT_S, sleep=time.sleep) -> dict:
    """GA4's answer to one runReport body, tried once more after RETRY_WAIT_S when Google is busy or unreachable."""
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    for attempt in (1, 2):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if attempt == 2 or e.code not in RETRY_CODES:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        sleep(RETRY_WAIT_S)
    raise AssertionError("unreachable")


def rows_of(answer: dict) -> list[tuple[str, dict[str, float]]]:
    """An answer's rows as (dimension value, {metric name: value}), the metrics named by the answer's own headers."""
    names = [h.get("name") for h in answer.get("metricHeaders") or []]
    out = []
    for r in answer.get("rows") or []:
        values = [float(m.get("value") or 0) for m in r.get("metricValues") or []]
        out.append((str(r["dimensionValues"][0]["value"]), dict(zip(names, values))))
    return out


def figures(sums: dict[str, float]) -> dict:
    """A day's or a week's totals, with the engagement rate (engaged sessions over sessions) and the average engagement
    time in seconds (engagement time over active users), GA4's own definitions."""
    out = {m: int(round(sums.get(m, 0))) for m in TOTALS}
    out["engagementRate"] = round(out["engagedSessions"] / out["sessions"], 4) if out["sessions"] else 0.0
    out["averageEngagementTime"] = (round(sums.get("userEngagementDuration", 0) / out["activeUsers"], 1)
                                    if out["activeUsers"] else 0.0)
    return out


def breakdown(answer: dict, key: str, keep: tuple[str, ...]) -> list[dict]:
    """A breakdown's rows as {key: value, metric: count, ...}, in GA4's order (biggest first)."""
    return [{key: name, **{m: int(round(vals.get(m, 0))) for m in keep}} for name, vals in rows_of(answer)]


def build_doc(day: str, answers: dict[str, dict]) -> dict | None:
    """perm_docs['ga4_daily'] from GA4's answers to requests_for(day), or None when GA4 had no figures for `day`.
    A day of the week before with no row counts as no day: the week's average is over the days GA4 has."""
    by_day = {f"{d[:4]}-{d[4:6]}-{d[6:8]}": vals for d, vals in rows_of(answers["days"])}
    if day not in by_day:
        return None
    end = dt.date.fromisoformat(day)
    before = [(end - dt.timedelta(days=n)).isoformat() for n in range(WEEK, 0, -1)]
    had = [d for d in before if d in by_day]
    week_sums = {m: sum(by_day[d].get(m, 0) for d in had) for m in TOTALS}
    meta = [a.get("metadata") or {} for a in answers.values()]
    return {
        "day": day,
        "property": PROPERTY,
        "timeZone": next((m["timeZone"] for m in meta if m.get("timeZone")), None),
        "thresholded": any(bool(m.get("subjectToThresholding")) for m in meta),
        "yesterday": figures(by_day[day]),
        "week": {"from": before[0], "to": before[-1], "daysWithData": len(had), **figures(week_sums)},
        "days": [{"day": d, **figures(by_day[d])} for d in before + [day] if d in by_day],
        "channels": breakdown(answers["channels"], "name", ("sessions", "activeUsers", "engagedSessions")),
        "countries": breakdown(answers["countries"], "name", ("activeUsers", "sessions")),
        "devices": breakdown(answers["devices"], "name", ("activeUsers", "sessions")),
        "pages": breakdown(answers["pages"], "path", ("screenPageViews", "activeUsers")),
        "keyEvents": [e for e in breakdown(answers["keyEvents"], "name", ("keyEvents",)) if e["keyEvents"] > 0],
        "computedAt": int(time.time() * 1000),
    }


def failure_reason(e: BaseException) -> str:
    """What went wrong, in words safe for the run log: Google's own error message, never a token or a key."""
    if isinstance(e, urllib.error.HTTPError):
        try:
            message = str((json.loads(e.read() or b"{}").get("error") or {}).get("message") or "")
        except Exception:  # noqa: BLE001 - an unreadable body still has its status code
            message = ""
        return f"HTTP {e.code}" + (f": {message}" if message else "")
    if isinstance(e, urllib.error.URLError):
        return f"couldn't reach Google ({e.reason})"
    if isinstance(e, TimeoutError):
        return f"no answer within {TIMEOUT_S} seconds"
    return f"{type(e).__name__}: {e}"


def note_for(doc: dict) -> str:
    """The run log's line for a good run."""
    y, w = doc["yesterday"], doc["week"]
    return (f"{doc['day']}: {y['activeUsers']:,} people, {y['sessions']:,} sessions, {y['screenPageViews']:,} page views; "
            f"{w['daysWithData']} of the {WEEK} days before read")


def failed(db, dry_run: bool, started: float, reason: str) -> int:
    """Record a failed run with its reason (never on a dry run) and answer 1."""
    reason = reason[:NOTE_MAX]
    print(f"GA4 pull failed: {reason}", file=sys.stderr)
    if dry_run:
        return 1
    try:
        db = db or Database()
    except Exception as e:  # noqa: BLE001 - the reason above is still in the journal
        print(f"  and the failure couldn't be recorded ({type(e).__name__})", file=sys.stderr)
        return 1
    record_run(db, SCRIPT, status="failed", note=reason, started_at=started)
    return 1


def main(argv: list[str] | None = None, db=None, fetch=None, now: dt.datetime | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dry-run", action="store_true", help="read and print yesterday's totals; write nothing")
    args = ap.parse_args(argv)
    started = time.time()
    day = (today_et(now) - dt.timedelta(days=1)).isoformat()
    stage = "the service account's token"
    answers: dict[str, dict] = {}
    try:
        if fetch is None:
            token = lib_gsc.access_token(scope=SCOPE)
            fetch = lambda body: run_report(token, body)  # noqa: E731
        for name, body in requests_for(day).items():
            stage = f"the {name} report"
            answers[name] = fetch(body)
        stage = "reading GA4's answers"
        doc = build_doc(day, answers)
    except Exception as e:  # noqa: BLE001 - every failure is recorded with its reason
        return failed(db, args.dry_run, started, f"{stage}: {failure_reason(e)}")
    if doc is None:
        empty = (answers["days"].get("metadata") or {}).get("emptyReason")
        return failed(db, args.dry_run, started,
                      f"GA4 had no figures for {day}" + (f" ({empty})" if empty else "")
                      + ": check that the site's GA4 tag is live (NEXT_PUBLIC_GA4_ID at build)")
    note = note_for(doc)
    print(note)
    if args.dry_run:
        return 0
    try:
        db = db or Database()
        write_doc(db, DOC_KEY, doc)
    except Exception as e:  # noqa: BLE001 - every failure is recorded with its reason
        return failed(db, args.dry_run, started, f"writing perm_docs['{DOC_KEY}']: {failure_reason(e)}")
    # A run row that never landed would hide this run from the health check, so the run goes red.
    return 0 if record_run(db, SCRIPT, status="ok", rows_written=1, note=note, started_at=started) else 1


if __name__ == "__main__":
    sys.exit(main())
