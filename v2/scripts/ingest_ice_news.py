#!/usr/bin/env python3
"""ICE's news releases on students, worksite enforcement and work visas, into the policy feed.

    python3 scripts/ingest_ice_news.py                        # fetch and write
    python3 scripts/ingest_ice_news.py --dry-run              # fetch and print, write nothing
    python3 scripts/ingest_ice_news.py --from-file feed.xml   # parse a saved copy of a feed, then write

WHAT THIS IS. Two RSS feeds ICE lists on its own feeds page, `www.ice.gov/rss` (read Dec 21 2026):
- "Headline News - Top 25", `www.ice.gov/rss/ice-breaking-news`: ICE's 25 newest news releases, the same releases in
  the same order as its newsroom, `www.ice.gov/newsroom`.
- The category feed of the Student and Exchange Visitor Program, `www.ice.gov/rss/news/369`: every release ICE files
  under SEVP, back to 2019, which the 25 newest don't reach.
Each release this site's readers would want becomes a row in `policy_notices`: type "ICE news release", source
`ice-news`, the release's own day and title, and the first sentence of ICE's own summary (the release's opening
paragraph, without its dateline), verbatim, as the abstract.

WHAT'S KEPT (`keep_release`, a pure rule with its own test). A release that names students (SEVP, SEVIS, F-1, M-1,
OPT, STEM OPT, CPT), worksite enforcement or Form I-9 audits, or a work visa (H-1B, H-2A, H-2B, L-1, O-1, PERM),
anywhere in its title or summary. And one whose title names DACA, TPS or asylum, unless that title reports an
arrest, a removal or a prosecution. Everything else ICE posts (ordinary arrests and removals, drugs, smuggling, child
exploitation, voting cases) is left out: run over the newsroom's 200 releases of Jun 24 to Dec 18 2026 and three of its
category feeds (223 releases in all), the rule kept 7, every one about students or a worksite.

WHY. The feed read USCIS, State and DOL but not ICE, which runs SEVP and the Form I-9 inspections: ICE's STEM OPT
compliance operation of Dec 18 2026 (16 employers, nearly 700 Form I-9s) never reached the page.

PACE. ICE posted 200 releases from Jun 24 to Dec 18 2026 (eight newsroom pages, read Dec 21 2026), about 33 a month,
so the 25 newest reach back two to three weeks (Dec 3 to 18 on Dec 21) and a read every 30 minutes misses nothing.

TROUBLE. A refusal or an outage (403, 429, 5xx, a timeout) of the headline feed is a warning: nothing is written, the
run is recorded ok with the refusal in its note, and the dataset's freshness row is the alarm. A headline feed that
reads as nothing or changed shape (a challenge page in place of RSS) writes nothing and exits 1 naming what was
missing. The SEVP feed failing is a warning beside a good headline read. A defect here crashes.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_uscis_news import (  # noqa: E402
    CRIME, LostStructure, cut_at_word, describe, parse_rss, trouble,
)
from lib_db import Database, et_today, record_run, stamp_freshness  # noqa: E402
from lib_gov_data import fetch as gov_fetch  # noqa: E402
from lib_policy_feed import expire_policy_page, record_quiet_run, topics_of, write_notices  # noqa: E402

SCRIPT = "ingest_ice_news.py"
HOST = "https://www.ice.gov"
HEADLINES_URL = f"{HOST}/rss/ice-breaking-news"
SEVP_URL = f"{HOST}/rss/news/369"
RELEASES = "/news/releases/"
DATASET = "policy-notices-ice"
SOURCE = "ice-news"
TYPE = "ICE news release"
LABEL = "ICE newsroom"
CADENCE = "Every 30 minutes"
AGENCIES = ["Homeland Security Department", "U.S. Immigration and Customs Enforcement"]
FETCH_ATTEMPTS = 2  # lib_gov_data waits 20 s before the second
# A request's own limit: robots.txt (30 s) and two feeds of two tries each fit the runner's 4 minutes.
FETCH_TIMEOUT_S = 30
FEED_GAP_S = 3      # between the two feeds

# BUDGET. Measured on ICE's newsroom read Dec 21 2026 (200 releases, Jun 24 to Dec 18 2026, on 94 days): the longest
# gap is 7 days (three times: Jul 6 to 13, Jul 17 to 24, Aug 10 to 17). A week more is 14; the floor, the newest
# release's age that day (3 days) plus 14, is 17.
MAX_AGE_DAYS = 17


def log(msg: str) -> None:
    print(f"[ice-news] {msg}", flush=True)


# ---------------------------------------------------------------------------
# The keep rule (pure)
# ---------------------------------------------------------------------------

# ICE runs the Student and Exchange Visitor Program. An acronym matches in capitals only ("OPT", never "opt out").
STUDENTS = re.compile(
    r"\bSEVP\b|\bSEVIS\b|\b[FM]-1\b|\bOPT\b|\bCPT\b"
    r"|(?i:student and exchange visitor|optional practical training|curricular practical training"
    r"|(?:foreign|international) students?|student visas?)"
)
# Worksite enforcement: the Form I-9 inspections ICE serves on employers, and its worksite operations.
WORKSITE = re.compile(r"\bI-9s?\b|\bE-Verify\b|(?i:worksite|employment (?:eligibility )?verification|notices? of inspection)")
# A work visa or the employment-based road, by name: the visa fraud cases ICE investigates with USCIS and DOL.
WORK_VISAS = re.compile(
    r"\bH-?1B1?\b|\bH-?2[AB]\b|\bL-1[AB]?\b|\bO-1[AB]?\b|\bE-3\b|\bEB-[1-5]\b|\bPERM\b"
    r"|(?i:labor certification|employment-based|(?:work|employment) visas?)"
)
# The humanitarian programs the site covers: kept as enforcement or detention policy, named in the title, never as one
# person's case. A summary naming asylum is most often an arrest report's background ("had claimed asylum").
PROGRAMS = re.compile(r"\bDACA\b|\bTPS\b|(?i:deferred action for childhood arrivals|temporary protected status|\basylum\b|\basylees?\b)")
# A title that reports an arrest, a removal or a prosecution: USCIS's crime words, and ICE's own for a removal or a
# person sought.
REMOVAL = re.compile(r"(?i:\bdeport|\bremov(?:e|es|ed|al)\b|\bcustody\b|\bdetainers?\b|\bextradit|\bwanted\b)")


def keep_release(title: str, summary: str = "") -> bool:
    """A release is kept when its title or summary names students, worksite enforcement or a work visa, or its title
    names DACA, TPS or asylum and isn't an arrest, a removal or a prosecution."""
    text = f"{title}\n{summary or ''}"
    if STUDENTS.search(text) or WORKSITE.search(text) or WORK_VISAS.search(text):
        return True
    return bool(PROGRAMS.search(title)) and not (CRIME.search(title) or REMOVAL.search(title))


# ---------------------------------------------------------------------------
# The summary and the rows (pure)
# ---------------------------------------------------------------------------

# A period after one of these ends a word, not a sentence: a month ("Nov. 30"), a title, a company, or a single
# capital ("U.S.", "D.C.", an initial).
NOT_AN_END = re.compile(
    r"(?:\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Mr|Mrs|Ms|Dr|Jr|Sr|St|No|Gov|Gen|Sen|Rep|Lt|Sgt|Inc|Co"
    r"|Corp|Ltd|vs)|\b[A-Z])\.$"
)
# A release's opening sometimes carries its dateline ("WASHINGTON —").
DATELINE = re.compile(r"^[A-Z][A-Z .,'’-]{2,40}\s*[—–-]\s*")


def first_sentence(text: str | None) -> str | None:
    """The first sentence of ICE's summary, verbatim, without a leading dateline. None for no summary."""
    s = DATELINE.sub("", (text or "").strip())
    if not s:
        return None
    for m in re.finditer(r"[.?!][\"”’)]?(?=\s+[\"“‘(]?[A-Z0-9])", s):
        if s[m.start()] == "." and NOT_AN_END.search(s[:m.start() + 1]):
            continue
        return s[:m.end()]
    return s


def release_rows(items: list[dict]) -> list[dict]:
    rows = []
    for i in items:
        if not keep_release(i["title"], i["summary"]):
            continue
        summary = first_sentence(i["summary"])
        rows.append({
            "document_number": "ice-" + i["url"].rstrip("/").rsplit("/", 1)[-1],
            "publication_date": i["day"],
            "type": TYPE,
            "title": i["title"],
            "abstract": cut_at_word(summary),
            "html_url": i["url"],
            "agencies": AGENCIES,
            "topics": topics_of(i["title"], i["summary"]),
        })
    return rows


def parse_feed(text: str) -> list[dict]:
    """One of ICE's feeds: each release's title, address, Eastern day and summary (the USCIS feed's parser)."""
    return parse_rss(text, link_part=RELEASES)


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------

def fetch_url(url: str) -> str:
    """GET after robots.txt, with lib_gov_data's header set and backoff."""
    return gov_fetch(url, attempts=FETCH_ATTEMPTS, timeout=FETCH_TIMEOUT_S).decode("utf-8", errors="replace")


@dataclass
class Read:
    status: str = "ok"    # ok, refused, broken: the headline feed's
    note: str = ""
    warned: bool = False  # the SEVP feed unread: the headline feed still counts
    items: list[dict] = field(default_factory=list)
    newest: str | None = None  # the headline feed's newest day: ICE's own clock


def read(fetch=fetch_url, sleep=time.sleep) -> Read:
    out = Read()
    try:
        out.items = parse_feed(fetch(HEADLINES_URL))
    except LostStructure as e:
        out.status, out.note = "broken", f"headline feed: {e}"
        return out
    except Exception as e:  # noqa: BLE001 - sorted below; a defect re-raises
        kind = trouble(e)
        if kind is None:
            raise
        out.status = "refused" if kind == "refused" else "broken"
        out.note = f"www.ice.gov headline feed unread ({describe(e)})"
        return out
    out.newest = max(i["day"] for i in out.items)
    sleep(FEED_GAP_S)
    try:
        seen = {i["url"] for i in out.items}
        out.items += [i for i in parse_feed(fetch(SEVP_URL)) if i["url"] not in seen]
    except LostStructure as e:
        out.note, out.warned = f"SEVP feed unread ({e})", True
    except Exception as e:  # noqa: BLE001
        if trouble(e) is None:
            raise
        out.note, out.warned = f"SEVP feed unread ({describe(e)})", True
    return out


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------

def finish(db, got: Read, started: float, dry_run: bool) -> int:
    rows = release_rows(got.items) if got.status == "ok" else []
    if got.status == "refused":
        log(f"::warning::{got.note}")
    elif got.status == "broken":
        print(f"::error::ICE releases: {got.note}. Nothing was written.", flush=True)
    else:
        log(f"{len(got.items)} releases read, {len(rows)} kept, newest {got.newest}")
    if dry_run:
        for r in rows[:5]:
            print(json.dumps(r, indent=2)[:900])
        return 1 if got.status == "broken" else 0

    written = 0
    if got.status == "ok":
        res = write_notices(db, rows, source=SOURCE)
        written = res.written
        stamp_freshness(
            db, DATASET, as_of=min(got.newest, et_today()), source=LABEL, cadence=CADENCE,
            note=f"{len(got.items)} releases read, {len(rows)} kept, {written} written",
            max_age_days=MAX_AGE_DAYS,
        )
        note = f"{len(rows)} kept of {len(got.items)}, {written} written" + (f"; {got.note}" if got.note else "")
    else:
        note = got.note
    if written and expire_policy_page(log) is False:
        note += "; policy page refresh refused"
    if got.status == "broken":
        record_run(db, SCRIPT, status="failed", rows_written=0, note=note, started_at=started)
        return 1
    if got.status == "refused" or got.warned:
        if got.warned:
            log(f"::warning::{got.note}")
        record_run(db, SCRIPT, status="ok", rows_written=written, note=note, started_at=started)
        return 0
    record_quiet_run(db, SCRIPT, written=written, note=note, started_at=started)
    log(f"wrote {written}")
    return 0


def run(db=None, *, fetch=fetch_url, sleep=time.sleep, dry_run: bool = False, from_file: str | None = None) -> int:
    started = time.time()
    if not dry_run and db is None:
        db = Database()
    if from_file:
        got = Read()
        try:
            got.items = parse_feed(open(from_file, encoding="utf-8", errors="replace").read())
            got.newest = max(i["day"] for i in got.items)
        except LostStructure as e:
            got.status, got.note = "broken", str(e)
    else:
        got = read(fetch, sleep)
    return finish(None if dry_run else db, got, started, dry_run)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="fetch and print, write nothing")
    ap.add_argument("--from-file", help="a saved copy of one of ICE's feeds")
    a = ap.parse_args()
    return run(dry_run=a.dry_run, from_file=a.from_file)


if __name__ == "__main__":
    sys.exit(main())
