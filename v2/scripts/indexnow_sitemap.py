#!/usr/bin/env python3
"""Tell IndexNow about the sitemap's new and re-dated pages, once a day: the catch-all behind the other two senders.

The deploy tells IndexNow the pages a release changed (oracle-deploy.yml), and each sweep the pages the data moved
(indexnow_submit.py). A page neither names, such as a new employer's page or one re-dated by a nightly load, still
reached Bing only by its crawl, and Bing Webmaster said so on Dec 1 2026 ("Some of your recently published pages were
not submitted via IndexNow"). This reads every child sitemap through nginx on this machine, compares each page's date
with the last run's, and hands the new pages, then the re-dated ones, to indexnow_submit.py, whose rules decide
what goes (robots.txt, withheld names, once in four hours a page, the day's cap shared with the other senders).

A page the sender didn't tell (over the cap, a refused batch) keeps its old date here, so the next run names it again.
The first run records the dates and sends nothing: every page would otherwise count as new. An unreadable sitemap
sends nothing and keeps the dates. It never fails its timer; each outcome is in ingest_runs through the sender.

    python3 scripts/indexnow_sitemap.py      # permtracker-indexnow-sitemap.timer, 7:20 AM Eastern

State: PT_INDEXNOW_SITEMAP_STATE (default /srv/permtracker/health/indexnow-sitemap.json), each page's sitemap date.
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import sys
import tempfile
import time
import urllib.request
from typing import Callable

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import indexnow_submit  # noqa: E402

SITE = "https://permtracker.app"
LOCAL = "http://127.0.0.1:8081"
DEFAULT_STATE = "/srv/permtracker/health/indexnow-sitemap.json"
# A run's share of the sender's daily cap: the sweeps and the deploy keep the rest.
RUN_MAX = indexnow_submit.DAILY_CAP // 2

LOC = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>")
URL = re.compile(r"<url>(.*?)</url>", re.S)
LASTMOD = re.compile(r"<lastmod>\s*([^<\s]+)\s*</lastmod>")


def _path(url: str) -> str | None:
    """The path of a URL on this site, or None for any other host."""
    if url == SITE or url == SITE + "/":
        return "/"
    return url[len(SITE):] if url.startswith(SITE + "/") else None


def child_sitemaps(index_xml: str) -> list[str]:
    return [p for p in (_path(u) for u in LOC.findall(index_xml)) if p]


def pages(sitemap_xml: str) -> dict[str, str]:
    """Each page on this site in one sitemap, with its date (the day only, or "" when it has none)."""
    out: dict[str, str] = {}
    for block in URL.findall(sitemap_xml):
        loc = LOC.search(block)
        path = _path(loc.group(1)) if loc else None
        if path is None:
            continue
        mod = LASTMOD.search(block)
        out[path] = mod.group(1)[:10] if mod else ""
    return out


def changed(before: dict[str, str], now: dict[str, str]) -> list[str]:
    """The pages new since `before`, then the re-dated ones, each newest date first (a tie keeps the sitemap's order).

    New pages lead because a run sends a share of them all: on Dec 24 to 26 2026 each run filled its share, and a new
    employer page, dated by its last filing, waited behind pages that had only been re-dated.
    """
    fresh = [p for p, day in now.items() if before.get(p) != day]
    return sorted(sorted(fresh, key=lambda p: now[p], reverse=True), key=lambda p: p in before)


def _fetch(path: str) -> str:
    req = urllib.request.Request(LOCAL + path, headers={"Host": "permtracker.app", "User-Agent": indexnow_submit.UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read().decode()


def _submit(paths: list[str]) -> set[str]:
    """Hands the paths to indexnow_submit.py and returns the ones it told IndexNow (or had told within its gap)."""
    start = time.time()
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
        f.write("\n".join(paths) + "\n")
        name = f.name
    try:
        indexnow_submit.main(["--paths", name])
    finally:
        os.unlink(name)
    ledger = pathlib.Path(os.environ.get("PT_INDEXNOW_STATE", indexnow_submit.DEFAULT_STATE))
    try:
        last = json.loads(ledger.read_text()).get("last", {})
    except (OSError, ValueError):
        return set()
    told_since = start - indexnow_submit.MIN_GAP_S
    return {p for p in paths if float(last.get(p, 0)) >= told_since}


def main(
    *,
    fetch: Callable[[str], str] = _fetch,
    submit: Callable[[list[str]], set[str]] = _submit,
    state_path: pathlib.Path | None = None,
) -> int:
    ledger = state_path or pathlib.Path(os.environ.get("PT_INDEXNOW_SITEMAP_STATE", DEFAULT_STATE))
    try:
        now: dict[str, str] = {}
        for child in child_sitemaps(fetch("/sitemap.xml")):
            now.update(pages(fetch(child)))
    except Exception as exc:  # noqa: BLE001
        print(f"indexnow-sitemap: the sitemap couldn't be read ({type(exc).__name__}); nothing sent, dates kept")
        return 0
    if not now:
        print("indexnow-sitemap: the sitemap named no pages; nothing sent, dates kept")
        return 0
    try:
        before: dict[str, str] | None = json.loads(ledger.read_text())
    except (OSError, ValueError):
        before = None
    if before is None:
        ledger.write_text(json.dumps(now))
        print(f"indexnow-sitemap: first run, {len(now):,} pages' dates recorded; nothing sent")
        return 0

    fresh = changed(before, now)
    todo = fresh[:RUN_MAX]
    told = submit(todo) if todo else set()
    # A page new or re-dated and not told (past this run's share, over the day's cap, refused) keeps its old date, or
    # stays out when it had none, so the next run names it again. Pages gone from the sitemap drop out.
    untold = set(fresh) - told
    kept = {p: (before[p] if p in untold else day) for p, day in now.items() if p not in untold or p in before}
    ledger.write_text(json.dumps(kept))
    new = sum(p not in before for p in fresh)
    print(f"indexnow-sitemap: {len(now):,} pages, {new:,} new and {len(fresh) - new:,} re-dated, {len(told):,} told, "
          f"{len(fresh) - len(told):,} left for the next run")
    return 0


if __name__ == "__main__":
    sys.exit(main())
