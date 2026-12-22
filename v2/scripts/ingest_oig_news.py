#!/usr/bin/env python3
"""DOL's Office of Inspector General's press releases on foreign labor and work visas, into the policy feed.

    python3 scripts/ingest_oig_news.py                          # fetch and write
    python3 scripts/ingest_oig_news.py --dry-run                # fetch and print, write nothing
    python3 scripts/ingest_oig_news.py --from-file list.html    # parse a saved list, then write

WHAT THIS IS. The Inspector General is DOL's own watchdog, apart from the department's newsroom: its releases sit on
`www.oig.dol.gov/oigpressreleases.htm`, every release of the year on one page, newest first, each an `<article>`
marked "oig" (the Inspector General's own) or "iu" (an investigation's update, often a US Attorney's release). The ones
this site's readers would want (H-1B, PERM, H-2A, H-2B, visa fraud, foreign labor) become rows in `policy_notices`:
type "DOL OIG release", source `dol-oig`, the release's own date and title, and its opening paragraph, verbatim, as the
abstract. Pandemic unemployment fraud, union embezzlement and benefit cases are left out by `keep_release`, a pure
rule with its own test.

WHY. Until Dec 7 2026 the feed read DOL's newsroom but not OIG's, and every OIG foreign-labor release of 2026 passed
it by: the H-1B fraud investigation of July 8, the Dallas H-1B operation of Aug 13, and the H-1B and PERM audit of
Dec 4, which the feed's readers asked about first.

The list is read every run (one request). A kept release's own page is read once, for its opening paragraph, only when
the feed doesn't hold the release yet; a page that won't load gives the row without a summary, and the next run asks
again (a row with no abstract counts as not held).

TROUBLE. A refusal or an outage (403, 429, 5xx, a timeout) is a warning: nothing is written, the run is recorded ok
with the refusal in its note, and the dataset's freshness row is the alarm. A list that reads as nothing or changed
shape writes nothing and exits 1 naming what was missing. A defect here crashes.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_dol_news import WORK, describe, trouble  # noqa: E402
from ingest_oflc_news import BROWSER_HEADERS  # noqa: E402
from ingest_uscis_news import LostStructure, check_rows, cut_at_word, drop_implausible, listing_text  # noqa: E402
from lib_db import Database, et_today, missing_table, query_dicts, record_run, stamp_freshness  # noqa: E402
from lib_gov_data import RobotsDisallowed, robots_allowed  # noqa: E402
from lib_policy_feed import expire_policy_page, record_quiet_run, topics_of, write_notices  # noqa: E402

SCRIPT = "ingest_oig_news.py"
HOST = "https://www.oig.dol.gov"
LIST_URL = f"{HOST}/oigpressreleases.htm"
DATASET = "policy-notices-oig"
SOURCE = "dol-oig"
TYPE = "DOL OIG release"
LABEL = "DOL Inspector General's press releases"
CADENCE = "Hourly"
PAGE_GAP_S = 3      # between release pages on a catch-up
RETRY_WAITS = (20,)  # a 429 or 503 is asked once more, 20 s later

# BUDGET. OIG's 178 releases of 2026 (Jan 6 to Dec 4) fall on 104 days; the longest quiet stretch is 36 days (Jan 6 to
# Feb 11), measured on the list read Dec 7 2026. Two weeks more: 50.
MAX_AGE_DAYS = 50

MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"

# A release is kept when its title names a work-visa program or DOL's foreign labor work (the DOL newsroom's own rule),
# or any visa: OIG's titles say "Farmworker Visa Scam" and "Visa Abuse Probe" where DOL's would name the program.
VISA = re.compile(r"\bvisas?\b", re.I)


def log(msg: str) -> None:
    print(f"[oig-news] {msg}", flush=True)


# ---------------------------------------------------------------------------
# Parsers and the keep rule (pure)
# ---------------------------------------------------------------------------

def _day(text: str) -> str | None:
    m = re.fullmatch(rf"\s*({MONTHS})\.? (\d{{1,2}}), (\d{{4}})\s*", text or "")
    if not m:
        return None
    try:
        return dt.datetime.strptime(f"{m.group(1)} {m.group(2)} {m.group(3)}", "%B %d %Y").date().isoformat()
    except ValueError:
        return None


def parse_list(text: str) -> list[dict]:
    """Every release on the list: its kind, id, address, day and title."""
    blocks = re.findall(r'(?is)<article data-article="(\w+)"[^>]*>(.*?)</article>', text)
    items: list[dict] = []
    for kind, block in blocks:
        link = re.search(r'(?is)<a\b[^>]*href="([^"]*Press(?:%20| )Releases/([^"/]+?)\.html?)"[^>]*>(.*?)</a>', block)
        day = re.search(r"(?is)<p>(.*?)</p>", block)
        if not (link and day):
            continue
        path = link.group(1).replace(" ", "%20")
        items.append({
            "kind": kind,
            "id": link.group(2).replace("%20", " "),
            "url": HOST + "/" + path.lstrip("/"),
            "day": _day(listing_text(day.group(1))),
            "title": listing_text(link.group(3)),
        })
    items = drop_implausible(items, "OIG releases")
    check_rows(len(blocks), items, "OIG releases", "a link, a title and a date")
    return items


def keep_release(title: str) -> bool:
    return bool(WORK.search(title or "") or VISA.search(title or ""))


def release_summary(page: str) -> str | None:
    """The release's opening paragraph, verbatim, with its dateline ("WASHINGTON —") dropped. None when the page holds
    no paragraph of a sentence's length after the release's heading block."""
    for p in re.findall(r"(?is)<p\b[^>]*>(.*?)</p>", page or ""):
        text = listing_text(p)
        if "FOR IMMEDIATE RELEASE" in text or len(text) < 80:
            continue
        return re.sub(r"^[A-Z][A-Z .,'’-]{2,40}\s*[—–-]\s*", "", text).strip() or None
    return None


def release_rows(items: list[dict], summaries: dict[str, str | None]) -> list[dict]:
    rows = []
    for i in items:
        if not keep_release(i["title"]):
            continue
        summary = summaries.get(i["id"])
        rows.append({
            "document_number": f"oig-{i['id']}",
            "publication_date": i["day"],
            "type": TYPE,
            "title": i["title"],
            "abstract": cut_at_word(summary),
            "html_url": i["url"],
            "agencies": ["Labor Department", "Office of Inspector General"],
            "topics": topics_of(i["title"], summary or ""),
        })
    return rows


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------

def fetch_url(url: str, sleep=time.sleep) -> str:
    """GET with the OFLC reader's browser header set, after robots.txt."""
    if not robots_allowed(url):
        raise RobotsDisallowed(f"{url} is a path the host's robots.txt asks automated clients not to read")
    for attempt in range(len(RETRY_WAITS) + 1):
        try:
            req = urllib.request.Request(url, headers=dict(BROWSER_HEADERS))
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or attempt == len(RETRY_WAITS):
                raise
            log(f"HTTP {e.code}; asking again in {RETRY_WAITS[attempt]} s")
            sleep(RETRY_WAITS[attempt])
    raise AssertionError("unreachable")


def held_ids(db) -> set[str]:
    """The releases the feed holds with their summary; one held without it is asked for again."""
    if db is None:
        return set()
    try:
        rows = query_dicts(db, "SELECT document_number FROM policy_notices WHERE source = ? AND abstract IS NOT NULL "
                               "AND abstract != ''", [SOURCE])
    except Exception as exc:  # noqa: BLE001 - no table yet: a first run
        if not missing_table(exc):
            raise
        return set()
    return {str(r["document_number"]).removeprefix("oig-") for r in rows}


@dataclass
class Read:
    status: str = "ok"   # ok, refused, broken
    note: str = ""
    items: list[dict] = field(default_factory=list)
    summaries: dict[str, str | None] = field(default_factory=dict)


def read(fetch=fetch_url, sleep=time.sleep, held: set[str] | None = None) -> Read:
    out = Read()
    try:
        out.items = parse_list(fetch(LIST_URL))
    except LostStructure as e:
        out.status, out.note = "broken", str(e)
        return out
    except Exception as e:  # noqa: BLE001 - sorted below; a defect re-raises
        kind = trouble(e)
        if kind is None:
            raise
        out.status = "refused" if kind == "refused" else "broken"
        out.note = f"www.oig.dol.gov unread ({describe(e)})"
        return out
    held = held or set()
    unread = 0
    asked = 0
    for i in out.items:
        if not keep_release(i["title"]) or i["id"] in held:
            continue
        if asked:
            sleep(PAGE_GAP_S)
        asked += 1
        try:
            out.summaries[i["id"]] = release_summary(fetch(i["url"]))
        except Exception as e:  # noqa: BLE001 - the row goes without its summary; the next run asks again
            if trouble(e) is None and not isinstance(e, (TimeoutError, OSError)):
                raise
            unread += 1
    if unread:
        out.note = f"{unread} release page(s) unread, kept without a summary"
    return out


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------

def finish(db, got: Read, started: float, dry_run: bool) -> int:
    rows = release_rows(got.items, got.summaries) if got.status == "ok" else []
    # A release the feed holds already, and whose page wasn't read again, keeps what it has: send only the rows read.
    rows = [r for r in rows if r["document_number"].removeprefix("oig-") in got.summaries]
    if got.status == "refused":
        log(f"::warning::{got.note}")
    elif got.status == "broken":
        print(f"::error::OIG releases: {got.note}. Nothing was written.", flush=True)
    else:
        kept = sum(1 for i in got.items if keep_release(i["title"]))
        log(f"{len(got.items)} releases, {kept} kept, {len(rows)} new or refreshed"
            + (f", newest {max(i['day'] for i in got.items)}" if got.items else ""))
    if dry_run:
        for r in rows[:5]:
            print(json.dumps(r, indent=2)[:900])
        return 1 if got.status == "broken" else 0

    written = 0
    if got.status == "ok":
        res = write_notices(db, rows, source=SOURCE)
        written = res.written
        newest = max(i["day"] for i in got.items)
        stamp_freshness(
            db, DATASET, as_of=min(newest, et_today()), source=LABEL, cadence=CADENCE,
            note=f"{len(got.items)} releases read, {len(rows)} new or refreshed, {written} written",
            max_age_days=MAX_AGE_DAYS,
        )
    note = (f"{len(rows)} new or refreshed of {len(got.items)}, {written} written" if got.status == "ok" else got.note)
    if got.status == "ok" and got.note:
        note += f"; {got.note}"
    if written and expire_policy_page(log) is False:
        note += "; policy page refresh refused"
    if got.status == "broken":
        record_run(db, SCRIPT, status="failed", rows_written=0, note=note, started_at=started)
        return 1
    if got.status == "refused":
        record_run(db, SCRIPT, status="ok", rows_written=0, note=note, started_at=started)
        return 0
    record_quiet_run(db, SCRIPT, written=written, note=note, started_at=started)
    log(f"wrote {written}")
    return 0


def run(db=None, *, fetch=fetch_url, sleep=time.sleep, dry_run: bool = False, from_file: str | None = None) -> int:
    started = time.time()
    if not dry_run and db is None:
        db = Database()
    held = held_ids(None if dry_run else db)
    if from_file:
        text = open(from_file, encoding="utf-8", errors="replace").read()
        got = read(lambda url: text if url == LIST_URL else fetch(url), sleep, held)
    else:
        got = read(fetch, sleep, held)
    return finish(None if dry_run else db, got, started, dry_run)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="fetch and print, write nothing")
    ap.add_argument("--from-file", help="a saved copy of the press release list")
    a = ap.parse_args()
    return run(dry_run=a.dry_run, from_file=a.from_file)


if __name__ == "__main__":
    sys.exit(main())
