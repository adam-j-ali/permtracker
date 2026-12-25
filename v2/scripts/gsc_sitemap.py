"""Ask Google to read the sitemap index again, through Search Console's API (sitemaps.submit), and show what it holds.

A new sitemap family is resubmitted the same day it ships. The service account gsc-reader is a verified owner of
sc-domain:permtracker.app, so it may submit; only this command asks for the read-write scope. After submitting it reads
the sitemap back (sitemaps.get) and prints what Search Console now holds: when the sitemap was last submitted and last
read, whether Google's read is still pending, and the pages it lists. It fails when Search Console doesn't show the
submission.

`--keep-read` is the nightly half (permtracker-gsc.service). Google reads the index's lists each on its own clock: from
Nov 3 to Dec 24 2026 it never went back to pages.xml, the list naming every form, office, month and guide, while it read
the employer lists weekly, so pages made in between stayed "unknown to Google". It hands pages.xml and the index back to
Google when either was last read more than KEEP_DAYS ago, and keeps perm_docs['gsc_feeds'] for the morning report: when
each was read, how many addresses Google holds from it, and the index's lists it hasn't read for STALE_LIST_DAYS.

Usage:
    python3 scripts/gsc_sitemap.py                    # submit https://permtracker.app/sitemap.xml, then read it back
    python3 scripts/gsc_sitemap.py --check            # read it back only; submit nothing
    python3 scripts/gsc_sitemap.py --url https://permtracker.app/sitemaps/pages.xml
    python3 scripts/gsc_sitemap.py --keep-read        # the nightly check: hand back what Google hasn't read lately

Tests: python3 scripts/test_gsc_sitemap.py
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_gsc  # noqa: E402
from lib_days import ET  # noqa: E402

#: A list last read longer ago than this is handed back, at most once in the same number of days.
KEEP_DAYS = 4
#: One of the index's lists that Google hasn't read for this long is named in the morning report.
STALE_LIST_DAYS = 45
DOC = "gsc_feeds"

#: Search Console's stamp may sit this far behind our own clock and still count as this submission.
SKEW_S = 300


def parse_instant(stamp: str | None) -> dt.datetime | None:
    """Google's RFC 3339 instant ("2026-12-21T14:05:03.123Z") as a zoned datetime, or None."""
    if not stamp:
        return None
    return dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))


def as_et(at: dt.datetime) -> str:
    """An instant as an Eastern 12-hour time: "Mon Dec 21, 9:05 AM EST"."""
    return at.astimezone(ET).strftime("%a %b %-d, %-I:%M %p %Z")


def when_et(stamp: str | None) -> str:
    """Google's instant as an Eastern 12-hour time, or "never"."""
    at = parse_instant(stamp)
    return as_et(at) if at else "never"


def describe(feed: str, status: dict) -> list[str]:
    """What Search Console holds for the sitemap, in plain words. Errors, warnings and a pending read are named only
    when there are some."""
    kind = "sitemap index" if status.get("isSitemapsIndex") else "sitemap"
    lines = [f"{feed} ({kind}): last submitted {when_et(status.get('lastSubmitted'))}, "
             f"last read by Google {when_et(status.get('lastDownloaded'))}."]
    if status.get("isPending"):
        lines.append("Google hasn't read it since the last submission yet.")
    errors, warnings = int(status.get("errors") or 0), int(status.get("warnings") or 0)
    if errors or warnings:
        lines.append(f"Search Console counts {errors:,} error{'s' if errors != 1 else ''} and "
                     f"{warnings:,} warning{'s' if warnings != 1 else ''} in it.")
    for c in status.get("contents") or []:
        lines.append(f"{int(c.get('submitted') or 0):,} {c.get('type', 'web')} addresses listed.")
    return lines


def recorded(status: dict, since: float) -> bool:
    """Whether Search Console's last submission is the one made at `since` (a Unix time), allowing SKEW_S."""
    at = parse_instant(status.get("lastSubmitted"))
    return bool(at) and at.timestamp() >= since - SKEW_S


def refusal(exc: urllib.error.HTTPError) -> str:
    """Google's own reason for an HTTP error, from its JSON body when it sent one."""
    try:
        message = json.loads(exc.read() or b"{}").get("error", {}).get("message")
    except (ValueError, AttributeError):
        message = None
    return f"HTTP {exc.code}" + (f": {message}" if message else "")


def days_since(stamp: str | None, now: float) -> int | None:
    """Whole days since Google's instant, or None for never."""
    at = parse_instant(stamp)
    return int((now - at.timestamp()) // 86400) if at else None


def keep_read(tok: str, submit, read, children, now: float) -> dict:
    """Hand back each of our two sitemaps Google hasn't read in KEEP_DAYS, unless it was handed back in that time already,
    and say what Search Console holds. A sitemap Search Console has never been given answers 404: it's handed over."""
    out: dict = {"checkedAt": int(now * 1000), "feeds": [], "stale": [], "lists": 0}
    for feed in (lib_gsc.PAGES_SITEMAP, lib_gsc.SITEMAP_INDEX):
        try:
            status = read(tok, feed)
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                raise
            status = {}
        read_ago, given_ago = days_since(status.get("lastDownloaded"), now), days_since(status.get("lastSubmitted"), now)
        due = (read_ago is None or read_ago >= KEEP_DAYS) and (given_ago is None or given_ago >= KEEP_DAYS)
        if due:
            submit(tok, feed)
        out["feeds"].append({"url": feed, "lastRead": status.get("lastDownloaded"), "readDaysAgo": read_ago, "handedBack": due,
                             "addresses": sum(int(c.get("submitted") or 0) for c in status.get("contents") or [])})
    lists = children(tok)
    out["lists"] = len(lists)
    for c in lists:
        ago = days_since(c.get("lastDownloaded"), now)
        if ago is None or ago >= STALE_LIST_DAYS:
            out["stale"].append({"url": c.get("path"), "readDaysAgo": ago})
    out["stale"].sort(key=lambda d: (d["readDaysAgo"] is not None, -(d["readDaysAgo"] or 0), d["url"] or ""))
    return out


def nightly(tok: str, submit, read, children, now: float, db=None) -> int:
    from lib_db import Database, record_run, write_doc  # noqa: PLC0415 - the by-hand modes need no database

    db = db or Database()
    try:
        doc = keep_read(tok, submit, read, children, now)
    except urllib.error.HTTPError as exc:
        note = f"Search Console refused: {refusal(exc)}"
        print("FAIL " + note)
        record_run(db, "gsc_sitemap.py", status="failed", rows_written=0, note=note, started_at=now)
        return 1
    write_doc(db, DOC, doc)
    ago = lambda n: "never" if n is None else f"{n} days ago"  # noqa: E731
    note = "; ".join(f"{f['url'][len(lib_gsc.ORIGIN):]} read {ago(f['readDaysAgo'])}, {f['addresses']:,} addresses"
                     + (", handed back" if f["handedBack"] else "") for f in doc["feeds"])
    note += f"; {len(doc['stale'])} of {doc['lists']} lists unread for {STALE_LIST_DAYS} days"
    print(note)
    record_run(db, "gsc_sitemap.py", status="ok", rows_written=len(doc["feeds"]), note=note, started_at=now)
    return 0


def main(argv: list[str] | None = None, token=None, submit=lib_gsc.submit_sitemap, read=lib_gsc.sitemap_status,
         clock=time.time, children=lib_gsc.index_children, db=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--url", default=lib_gsc.SITEMAP_INDEX, help="the sitemap's full address on the site")
    ap.add_argument("--check", action="store_true", help="read what Search Console holds; submit nothing")
    ap.add_argument("--keep-read", action="store_true", help="the nightly check: hand back what Google hasn't read lately")
    args = ap.parse_args(argv)
    if not args.url.startswith(lib_gsc.ORIGIN + "/"):
        ap.error(f"--url must be an address on {lib_gsc.ORIGIN}")
    scope = lib_gsc.SCOPE if args.check else lib_gsc.WRITE_SCOPE
    tok = (token or (lambda s: lib_gsc.access_token(scope=s)))(scope)
    started = clock()
    if args.keep_read:
        return nightly(tok, submit, read, children, started, db)
    step = "read"
    try:
        if not args.check:
            step = "submission"
            submit(tok, args.url)
            print(f"Submitted {args.url} to Search Console at {as_et(dt.datetime.fromtimestamp(started, dt.timezone.utc))}.")
            step = "read back"
        status = read(tok, args.url)
    except urllib.error.HTTPError as exc:
        print(f"FAIL Search Console refused the {step}: {refusal(exc)}")
        return 1
    for line in describe(args.url, status):
        print(line)
    if not args.check and not recorded(status, started):
        print("FAIL Search Console doesn't show this submission: its last submission is older than the request.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
