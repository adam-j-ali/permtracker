"""The front door's request log, read one way by every job that counts from it.

nginx writes a line for each request to DEFEND_LOG (nginx/permtracker.conf, pt_defend):
  $msec $status $http_x_pt_asn $http_x_pt_verified_bot "$request_uri" "$http_user_agent" $http_next_router_prefetch $pt_audit
The pre-load flag is there since Oct 20 2026 and the audit key since Dec 8 2026; an older line lacks one or both. Each is
a field by place, never "the last one": the key went after the flag and a count of pre-loads read 0 for hours.

Installed as /usr/local/lib/permtracker/front_log.py.
"""
from __future__ import annotations

import os
import pathlib
import re

DEFEND_LOG = pathlib.Path(os.environ.get("PT_DEFEND_LOG", "/var/log/permtracker-busy/defend.log"))
DEFEND_LINE = re.compile(r'^(\d+(?:\.\d+)?) (\d{3}) (\S+) (\S+) "([^"]*)" "(.*)"(?: (\S+))?(?: (\S+))?$')
STATIC = re.compile(r"^/(_next/|images/|og/|lottie/|about/|agency/|favicon|icon-|apple-touch|badge-72|__pt/|sw\.js|manifest)")
# Crawlers and scripts, some of which render pages.
NOT_PERSON = re.compile(
    r"bot|crawl|spider|slurp|externalagent|externalhit|fetcher|headless|lighthouse|python|curl|wget|"
    r"httpclient|java/|go-http|node-fetch|axios|okhttp|scrapy|playwright|puppeteer|phantom", re.I)

SECTION_PATH = re.compile(r"/[a-z0-9-]*")


def tail_lines(path: pathlib.Path, max_bytes: int = 16 << 20) -> list[str]:
    """The end of a log (its last 16 MB is several times the 10 minutes read)."""
    try:
        with path.open("rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - max_bytes))
            data = f.read()
    except OSError:
        return []
    lines = data.decode("utf-8", "replace").splitlines()
    return lines[1:] if size > max_bytes else lines


def page_requests(lines: list[str], since: float) -> list[tuple[float, int, int | None, bool, str, str]]:
    """(time, status, asn, verified crawler, user agent, path) for each app page since `since`.

    The path is the one the visitor asked for, without its query: nginx logs
    $request_uri. It logged $uri until Oct 12 2026, which for a turned-away
    request is the busy page's own /503.html, so every alert named /503.html
    as the busiest section and no section could ever be found."""
    out = []
    for ln in lines:
        m = DEFEND_LINE.match(ln)
        if not m:
            continue
        t = float(m.group(1))
        path = m.group(5).split("?", 1)[0]
        # A pre-load is the browser fetching a link before anyone clicks it;
        # nginx refuses those past their own cap, and a refused one costs the
        # reader nothing, so it is neither a page nor a sign the app is full.
        # Analytics beacons go straight to PostHog and are counted apart.
        if t < since or STATIC.match(path) or path.startswith("/ingest") or m.group(7) == "1":
            continue
        asn = int(m.group(3)) if m.group(3).isdigit() else None
        # Our own page checks carry the audit key nginx verifies: counted like a verified crawler, never a source.
        ours = m.group(8) == "1"
        out.append((t, int(m.group(2)), asn, m.group(4) == "true" or ours, m.group(6), path))
    return out


def section_of(path: str) -> str | None:
    """The part of the site a path is in ("/perm-employers"), or None for a
    path that isn't plainly one (the value lands in a Cloudflare expression)."""
    sec = "/" + path.strip("/").split("/")[0]
    return sec if SECTION_PATH.fullmatch(sec) else None
