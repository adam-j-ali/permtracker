#!/usr/bin/env python3
"""USCIS's newsroom, Policy Manual updates, policy memoranda, office closings and form editions, into the policy feed.

    python3 scripts/ingest_uscis_news.py                        # fetch and write
    python3 scripts/ingest_uscis_news.py --dry-run              # fetch and print, write nothing
    python3 scripts/ingest_uscis_news.py --from-file feed.rss   # parse a saved copy, then write

WHAT THIS IS. Five USCIS lists, the first three read whole, one request each:
- The All News feed, `www.uscis.gov/news/rss-feed/59144`, the RSS the newsroom
  page itself links to: its newest 250 news releases and alerts, back to late
  2024 when read on Oct 27 2026. If the feed is gone or reads as nothing, the
  newsroom page (`/newsroom/all-news`, ten a page) is read instead. Type "USCIS
  announcement", source `uscis-news`, action USCIS's own kind ("News release",
  "Alert").
- The Policy Manual's updates page, `www.uscis.gov/policy-manual/updates`,
  which lists every policy alert and technical update since January 2013 on one
  page (355 on Oct 27 2026). Type "Policy Manual update", source
  `uscis-policy-manual`, action "Policy alert" or "Technical update", the
  citation the affected sections (`1 USCIS-PM B.6`).
- The office closings page, `www.uscis.gov/about-us/uscis-office-closings`: four tables (field offices, application
  support centers, asylum offices, international offices). A row for "ALL" is a nationwide closing and becomes a
  notice, type "USCIS announcement", action "Office closing", in effect on the closing day and numbered
  `uscis-closing-<day>-<asc|field|asylum|international>`, so a day is one row however often the page is edited. One
  office's closing (weather, mostly) isn't a policy notice: those rows are held in `uscis_office_closings`, which is
  exactly what the page lists now.
- The form updates page, `www.uscis.gov/forms/forms-updates`, ten entries a page, newest first: each new edition of a
  form, the day it was posted, and from when USCIS takes only that edition. Read once an Eastern day, two pages and on
  back to what's already held (the first read goes back to January 2025). Every form's newest entry is kept in
  perm_docs['uscis_form_editions'], which the form pages read; the forms with a page here, G-28 and G-1055 become
  notices, type "Form update", source `uscis-form-updates`. An entry whose words aren't the ones `parse_form_updates`
  knows is marked unread and named in the run's note, so no page prints a day that was guessed.
- The policy memoranda page, `www.uscis.gov/laws-and-policy/policy-memoranda` (185 on Dec 29 2026, back to 1996): the
  memos USCIS hands its officers, each a PDF with its day and USCIS's own summary. Read whole once an Eastern day.
  Type "Policy memorandum", source `uscis-policy-memoranda`, citation the memo's number (PM-602-0201). One USCIS takes
  off the page keeps its row: being off the list doesn't say it was withdrawn.

Kept (`keep_news`, `keep_policy_manual`): anything that changes a case on a road
the site follows: work visas and employment-based green cards, family, asylum,
TPS, DACA, parole, naturalization, and the fees, forms and procedure they share.
USCIS's criminal cases, ceremonies and adoption-only items are left out.
A missed item is the cost of a rule; the rule is in the code and tested.

WHAT IT IS NOT. A summary. The abstract is USCIS's own summary from the list,
verbatim, cut at a word near 600 characters. A row links to USCIS's own page
(for a Policy Manual update, the alert's PDF or the first section it changed).

WHERE IT RUNS. The Oracle server: www.uscis.gov serves its residential and
datacenter addresses alike most days, and GitHub's runners are refused on some.
robots.txt asks for ten seconds between requests (Crawl-delay: 10), so the
lists are read ten seconds apart, and never one request per item.

TROUBLE. A refusal or an outage (403, 429, 5xx, a timeout) is a warning: that
list writes nothing, the run is recorded ok with the refusal in its note, and the
list's freshness row is the alarm. A list that reads as nothing, or whose shape
changed, writes nothing and exits 1 naming what was missing. A defect in this
code crashes.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html as htmllib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_db import Database, et_today, held_as_of, query_dicts, read_doc, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_gov_data import RobotsDisallowed, fetch as gov_fetch  # noqa: E402
from lib_policy_feed import ensure_table, eastern_day, expire_policy_page, record_quiet_run, topics_of, write_notices  # noqa: E402
from lib_warn import is_unreachable  # noqa: E402

SCRIPT = "ingest_uscis_news.py"
HOST = "https://www.uscis.gov"
FEED_URL = f"{HOST}/news/rss-feed/59144"
NEWS_URL = f"{HOST}/newsroom/all-news"
PM_URL = f"{HOST}/policy-manual/updates"
CLOSINGS_URL = f"{HOST}/about-us/uscis-office-closings"
FORMS_URL = f"{HOST}/forms/forms-updates"
MEMOS_URL = f"{HOST}/laws-and-policy/policy-memoranda"
FORM_PAGES_ROUTE = "/api/revalidate-form-pages"
AGENCIES = ["U.S. Citizenship and Immigration Services"]
CRAWL_DELAY_S = 10  # robots.txt, read Oct 27 2026
FETCH_ATTEMPTS = 2  # lib_gov_data waits 20 s before the second

NEWS_DATASET = "policy-notices-uscis"
PM_DATASET = "policy-notices-uscis-pm"
CLOSINGS_DATASET = "policy-notices-uscis-closings"
FORMS_DATASET = "policy-notices-uscis-forms"
MEMOS_DATASET = "policy-notices-uscis-memos"
NEWS_TYPE = "USCIS announcement"
PM_TYPE = "Policy Manual update"
FORM_TYPE = "Form update"
MEMO_TYPE = "Policy memorandum"
CADENCE = "Every 30 minutes"

# BUDGETS, FROM USCIS'S OWN POSTING GAPS (measured Oct 27 2026 on the lists
# above, the twelve months to Oct 26 2026). Each is the longest gap plus a week,
# and never under the newest item's age that day plus 14 days.
# - News: 94 posting days in the year; the longest gap 17 days (Mar 2 to Mar 19
#   2026), the next 15. 17 + 7 = 24 (the floor, 1 + 14 = 15, is lower).
# - Policy Manual: 26 update days in the year; the longest gap 94 days (Feb 3
#   to May 8 2026). 94 + 7 = 101 (the floor, 4 + 14 = 18, is lower).
NEWS_MAX_AGE_DAYS = 24
PM_MAX_AGE_DAYS = 101
# The closings page can stand for weeks with every office open, so its freshness is the day it was read, not its own date.
CLOSINGS_MAX_AGE_DAYS = 4
FORMS_MAX_AGE_DAYS = 4  # the same: weeks can pass with no new edition
MEMOS_MAX_AGE_DAYS = 4  # the same: months can pass with no new memo
MEMOS_A_PAGE = 100
MEMO_PAGES = 10  # far past the two it has, so a broken "last page" can't run on

ABSTRACT_CHARS = 600
# Nothing on the lists is older than April 1996 (a policy memo) or dated ahead of today by more
# than a day or two; a year outside that is a typo, dropped and named.
EARLIEST = dt.date(1990, 1, 1)
DATE_SLACK_DAYS = 3
# A list whose rows parse this badly has changed shape: write nothing.
MIN_PARSED_SHARE = 0.9


class LostStructure(ValueError):
    """A list read fine and didn't look like itself: no rows, or rows missing
    what every row has. Names what was missing."""


def log(msg: str) -> None:
    print(f"[uscis-news] {msg}", flush=True)


# ---------------------------------------------------------------------------
# Text helpers (the DOL reader uses these too)
# ---------------------------------------------------------------------------

def listing_text(fragment: str) -> str:
    """A list's HTML fragment as one line of text: tags dropped, entities
    decoded (twice, for a feed that escapes its HTML), spaces closed."""
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", fragment or "")
    s = re.sub(r"<[^>]+>", " ", s)
    s = htmllib.unescape(htmllib.unescape(s)) if "&amp;" in s else htmllib.unescape(s)
    s = re.sub(r"<[^>]+>", " ", s)  # a feed's escaped markup, now unescaped
    s = s.replace("\xa0", " ").replace("​", "")
    return re.sub(r"\s+", " ", s).strip()


def cut_at_word(text: str | None, limit: int = ABSTRACT_CHARS) -> str | None:
    """The text whole when it fits; else cut at the last space before `limit`,
    with " ..." to say so."""
    if not text:
        return None
    if len(text) <= limit:
        return text
    cut = text[:limit]
    space = cut.rfind(" ")
    return (cut[:space] if space > limit // 2 else cut).rstrip(" ,;:") + " ..."


def plausible_day(day: str | None, today: dt.date | None = None) -> bool:
    if not day:
        return False
    try:
        d = dt.date.fromisoformat(day)
    except ValueError:
        return False
    today = today or dt.date.fromisoformat(et_today())
    return EARLIEST <= d <= today + dt.timedelta(days=DATE_SLACK_DAYS)


def check_rows(found: int, parsed: list, what: str, needs: str) -> None:
    """Refuse a list that read as nothing or parsed badly (LostStructure)."""
    if found == 0:
        raise LostStructure(f"{what}: no rows at all (looked for {needs})")
    if not parsed:
        raise LostStructure(f"{what}: {found} rows, none with {needs}")
    if len(parsed) < MIN_PARSED_SHARE * found:
        raise LostStructure(f"{what}: only {len(parsed)} of {found} rows had {needs}")


def drop_implausible(items: list[dict], what: str) -> list[dict]:
    bad = [i for i in items if not plausible_day(i["day"])]
    if bad:
        print(f"::warning::{what}: dropped {len(bad)} with an implausible date: "
              + "; ".join(f"{i['day']} {i['title'][:60]!r}" for i in bad[:5]), flush=True)
    return [i for i in items if plausible_day(i["day"])]


# ---------------------------------------------------------------------------
# Parsers (pure)
# ---------------------------------------------------------------------------

def _kind_of(url: str) -> str:
    """USCIS's own kind, from the newsroom section the item sits in."""
    m = re.search(r"/newsroom/([^/]+)/[^/]+/?$", url)
    if not m:
        return "News"
    section = m.group(1)
    return {"alerts": "Alert", "news-releases": "News release"}.get(section, section.replace("-", " ").capitalize())


def _slug(url: str) -> str:
    return url.rstrip("/").rsplit("/", 1)[-1]


def _cdata(s: str) -> str:
    return re.sub(r"(?s)^\s*<!\[CDATA\[(.*)\]\]>\s*$", r"\1", s)


def parse_rss(text: str, link_part: str = "/newsroom/") -> list[dict]:
    """The All News feed's items: title, link, the day (Eastern), summary, kind. An item whose link doesn't hold
    `link_part` (the agency's own newsroom path; ICE's reader passes its own) is skipped."""
    if "<rss" not in text[:2000] and "<channel" not in text:
        raise LostStructure("feed: not an RSS document")
    blocks = re.findall(r"(?is)<item\b[^>]*>(.*?)</item>", text)
    items: list[dict] = []
    for b in blocks:
        title = re.search(r"(?is)<title>(.*?)</title>", b)
        link = re.search(r"(?is)<link>(.*?)</link>", b)
        when = re.search(r"(?is)<pubDate>(.*?)</pubDate>", b)
        if not (title and link and when):
            continue
        url = listing_text(link.group(1))
        if link_part not in url:
            continue
        desc = re.search(r"(?is)<description>(.*?)</description>", b)
        items.append({
            "title": listing_text(_cdata(title.group(1))),
            "url": url,
            "day": eastern_day(listing_text(when.group(1))),
            "summary": listing_text(_cdata(desc.group(1))) if desc else "",
            "kind": _kind_of(url),
        })
    items = drop_implausible(items, "feed")
    check_rows(len(blocks), items, "feed", "a title, a newsroom link and a plausible date")
    return items


def parse_listing_html(text: str) -> list[dict]:
    """The newsroom page (`/newsroom/all-news`): ten rows a page, the same fields."""
    blocks = re.split(r'<div class="views-row[ "]', text)[1:]
    items: list[dict] = []
    for b in blocks:
        a = re.search(r'(?is)<h3[^>]*>\s*<a href="([^"]+)"[^>]*>(.*?)</a>', b)
        when = re.search(r'<time datetime="([^"]+)"', b)
        if not (a and when):
            continue
        href = htmllib.unescape(a.group(1))
        url = href if href.startswith("http") else HOST + href
        if "/newsroom/" not in url:
            continue
        body = re.search(r'(?is)views-field-body">\s*<div class="field-content">(.*?)</div>', b)
        items.append({
            "title": listing_text(a.group(2)),
            "url": url,
            "day": eastern_day(when.group(1)),
            "summary": listing_text(body.group(1)) if body else "",
            "kind": _kind_of(url),
        })
    items = drop_implausible(items, "newsroom page")
    check_rows(len(blocks), items, "newsroom page", "a linked title and a plausible date")
    return items


# A memo's number as its file is named: PM-602-0201, and PM-602-201 on the November 4 2026 one.
MEMO_NUMBER = re.compile(r"PM-(\d{3})-0*(\d{1,4})(\.\d+)?(?!\d)", re.I)


def parse_memos(text: str) -> tuple[list[dict], bool]:
    """One page of the policy memoranda list, and whether another follows it."""
    blocks = re.split(r'<div class="views-row[ "]', text)[1:]
    items: list[dict] = []
    for b in blocks:
        a = re.search(r'(?is)<h3[^>]*>.*?<a href="([^"]+\.pdf)"[^>]*>(.*?)</a>', b)
        when = re.search(r'<time datetime="([^"]+)"', b)
        title = listing_text(re.sub(r'(?is)<span class="extra-info.*?</span>', "", a.group(2))) if a else ""
        if not (when and title):
            continue
        href = htmllib.unescape(a.group(1))
        name = re.sub(r"(?i)\.pdf$", "", urllib.parse.unquote(href.rsplit("/", 1)[-1]))
        m = MEMO_NUMBER.search(name)
        body = re.search(r'(?is)views-field-body">\s*<div class="field-content">(.*?)</div>', b)
        items.append({
            "title": title,
            "url": href if href.startswith("http") else HOST + href,
            "day": eastern_day(when.group(1)),
            "summary": listing_text(body.group(1)) if body else "",
            "number": f"PM-{m.group(1)}-{int(m.group(2)):04d}{m.group(3) or ''}" if m else None,
            "file": re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:80],
        })
    items = drop_implausible(items, "policy memoranda")
    check_rows(len(blocks), items, "policy memoranda", "a linked PDF, a title and a plausible date")
    if len(items) < len(blocks):
        log(f"policy memoranda: {len(blocks) - len(items)} left out, with no PDF or no day of their own")
    return items, 'rel="next"' in text


PM_KINDS = {"policy alert": "Policy alert", "technical update": "Technical update"}


def parse_policy_manual(text: str) -> list[dict]:
    """Every row of the updates page: kind, title, day, summary, the PDF if
    there is one, and the affected sections as (volume, part, citation, url)."""
    blocks = re.split(r'<div class="views-row[ "]', text)[1:]
    items: list[dict] = []
    for b in blocks:
        head = re.search(r'(?is)pm-resource__update_header">(.*?)</div>', b)
        when = re.search(r'<time datetime="([^"]+)"', b)
        if not (head and when):
            continue
        kind_raw, sep, title = listing_text(head.group(1)).partition(" - ")
        kind = PM_KINDS.get(kind_raw.strip().lower())
        if not sep or not kind or not title.strip():
            continue
        body = re.search(r'(?is)field--name-body field__item">(.*?)</div>', b)
        pdf = re.search(r'(?is)<a href="([^"]+\.pdf)"[^>]*>\s*Read More', b)
        sections = []
        for href, cit in re.findall(
                r'(?is)<a href="(/policy-manual/volume-[^"]+)"[^>]*>\s*<span class="citation">([^<]+)</span>', b):
            m = re.match(r"\s*(\d+) USCIS-PM ([A-Z]+)", cit)
            if m:
                sections.append((int(m.group(1)), m.group(2), cit.strip(), HOST + href))
        pdf_url = None
        if pdf:
            pdf_url = pdf.group(1) if pdf.group(1).startswith("http") else HOST + pdf.group(1)
        items.append({
            "title": title.strip(),
            "kind": kind,
            "day": eastern_day(when.group(1)),
            "summary": listing_text(body.group(1)) if body else "",
            "pdf_url": pdf_url,
            "sections": sections,
        })
    items = drop_implausible(items, "Policy Manual updates")
    check_rows(len(blocks), items, "Policy Manual updates", "a policy alert or technical update header and a plausible date")
    return items


# Each section's heading, its key in a notice's number, and the offices as a title names them.
CLOSING_KINDS = {
    "field offices": ("field", "field offices"),
    "application support centers": ("asc", "application support centers"),
    "asylum offices": ("asylum", "asylum offices"),
    "international offices": ("international", "international offices"),
}
MONTHS = {m: i + 1 for i, m in enumerate(("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"))}
MONTH_NAME = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
ONE_DAY = re.compile(rf"(?:(\d{{1,2}})/(\d{{1,2}})/(\d{{4}})|\b{MONTH_NAME}\.? (\d{{1,2}})\b(?:, (\d{{4}}))?)", re.I)
NEXT_DAY = re.compile(r"^(,? and |, | ?[-\u2013] ?| through | to )(?:" + MONTH_NAME + r"\.? )?(\d{1,2})\b(?![/:\d]| ?[ap]\.?m)(?:, (\d{4}))?", re.I)
PART_OF_DAY = re.compile(r"\bearly\b|\bdelay|\bnoon\b|\d ?[ap]\.?m\b|\bhalf\b|\bhours\b", re.I)
LONGEST_CLOSING_DAYS = 14


def _day(year: str | None, month: int, day: int, near: dt.date) -> dt.date | None:
    """A day as printed; with no year, the one nearest the day the page was updated."""
    try:
        if year:
            return dt.date(int(year), month, day)
        return min((dt.date(y, month, day) for y in (near.year - 1, near.year, near.year + 1)), key=lambda d: abs(d - near))
    except ValueError:
        return None


def closing_days(words: str, updated: str) -> list[str]:
    """The days a sentence says an office is closed: the first day it names after "closed", and the days joined to it
    ("Dec. 24 and 26", "Dec. 24-26"). A later date in the sentence is the order's or the reopening's."""
    near = dt.date.fromisoformat(updated)
    after = re.search(r"\bclos(?:ed|es|e|ing|ure)\b", words, re.I)
    m = ONE_DAY.search(words, after.end()) if after else None
    if not m or re.search(r"\b(?:re-?open|resum)", words[after.end():m.start()], re.I):
        return []
    month = int(m[1]) if m[1] else MONTHS[m[4].lower()]
    first = _day(m[3] or m[6], month, int(m[2] or m[5]), near)
    if not first:
        return []
    days = [first]
    rest = words[m.end():]
    while n := NEXT_DAY.match(rest):
        d = _day(n[4], MONTHS[n[2].lower()] if n[2] else days[-1].month, int(n[3]), days[-1])
        if not d or not 0 < (d - days[-1]).days <= LONGEST_CLOSING_DAYS:
            break
        if re.search(r"[-\u2013]|through|to", n[1]):
            days += [days[-1] + dt.timedelta(days=i) for i in range(1, (d - days[-1]).days)]
        days.append(d)
        rest = rest[n.end():]
    return [d.isoformat() for d in days]


def parse_closings(text: str) -> dict:
    """The office closings page: the day it says it was updated, the nationwide rows and the single offices' rows."""
    said = re.search(r"last updated this page on\s+(\w+ \d{1,2}, \d{4})", listing_text(text), re.I)
    if not said:
        raise LostStructure("office closings: no \"last updated this page on\" line")
    updated = dt.datetime.strptime(said.group(1), "%B %d, %Y").date().isoformat()
    parts = re.split(r'(?is)<h4 class="accordion__header"[^>]*>(.*?)</h4>', text)
    nationwide: list[dict] = []
    offices: list[dict] = []
    seen: set[str] = set()
    for heading, body in zip(parts[1::2], parts[2::2]):
        held = CLOSING_KINDS.get(listing_text(heading).lower())
        if not held:
            continue
        kind, _ = held
        lines = [re.findall(r"(?is)<td[^>]*>(.*?)</td>", tr) for tr in re.findall(r"(?is)<tr[^>]*>(.*?)</tr>", body)]
        lines = [cells for cells in lines if len(cells) == 2]
        if not lines:
            raise LostStructure(f"office closings: the {listing_text(heading)} section has no row of two cells")
        seen.add(kind)
        for place_html, words_html in lines:
            place, words = listing_text(place_html), listing_text(words_html)
            if not words:
                if not re.match(r"all open\b", place, re.I):
                    raise LostStructure(f"office closings: {place[:60]!r} has no words beside it")
                continue
            if re.fullmatch(r"all\b.*", place, re.I):
                nationwide.append({"kind": kind, "words": words})
                continue
            here: list[dict] = []
            for line in re.split(r"(?i)</p>|<br\s*/?>|</li>|</div>", words_html):
                line = listing_text(line)
                if not line:
                    continue
                named = re.match(r"([^:\d]{2,80}):\s*(.+)$", line)
                if named or not here:
                    here.append({"kind": kind, "state": place, "office": named[1].strip() if named else place,
                                 "words": named[2] if named else line})
                else:
                    here[-1]["words"] += f" {line}"
            offices += here
    if missing := {k for k, _ in CLOSING_KINDS.values()} - seen:
        raise LostStructure(f"office closings: no section for {', '.join(sorted(missing))}")
    return {"updated": updated, "nationwide": nationwide, "offices": offices}


# --- the form updates page

FORMS_KEY = "uscis_form_editions"
FORMS_FIRST_PAGES = 13  # back to January 2025, read Dec 25 2026; our pages' typed editions were read after that
FORMS_PAGES = 2
ALERTS_KEY = "uscis_watched_alerts"
WATCHED_ALERTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "watched_alerts.json")
# The forms with a page here (FORM_FACTS in src/lib/uscisFormFacts.ts; test_uscis_news.py holds the two together), and
# the two every filer meets: the attorney's notice of appearance and the fee schedule.
FEED_FORMS = frozenset("""I-140 I-485 I-765 I-131 I-129 I-539 I-130 I-192 I-360 I-526 I-824 I-290B I-751 I-90 I-129F N-400 I-821
    I-821D I-129CW I-212 I-407 I-600A I-601 I-612 I-765V I-800A N-600K I-829 I-526E I-601A I-730 I-914 I-918 N-565 N-600
    I-102 I-600 I-800 I-817 I-929 I-956 I-956F G-325A G-28 G-1055 I-589 N-336 N-648""".split())
FORM_NAME = re.compile(r"^Updates? to (?:the )?Form ([A-Z]{1,4}-\d+[A-Z]*(?: Supplement(?: [A-Z\d]+)?)?)(?=[,.\s]|$)")
EDITION = r"\d{1,2}/\d{1,2}/\d{2}"
LONG_DAY = rf"{MONTH_NAME}\.? \d{{1,2}}, \d{{4}}"
ONLY_FROM = re.compile(rf"Starting ({LONG_DAY}), we will (?:accept only|only accept) the ({EDITION}) edition\.", re.I)
UNTIL_THEN = re.compile(
    rf"Until (?:then|that date), (?:you can (?:also )?use|we will (?:continue to|also|still) accept) the "
    rf"(?:({EDITION}(?:(?:, and|,| and) {EDITION})*) editions?|(prior edition\(s\)|prior editions?))\.", re.I)
# Sentences that say nothing about which edition is taken when.
FORM_ASIDE = re.compile(rf"(?:You can find the edition date|The edition date is) at the bottom of the page[^.]*\."
                        rf"|As of {LONG_DAY}, the currently effective version is the {EDITION} edition\."
                        r"|We will also accept (?:the \d+/\d+/\d+ edition|prior editions(?: \(or a written request\))?)\.", re.I)
# An only-this-edition day further from the posting day than this is a typing slip.
ONLY_FROM_WITHIN = (-31, 400)


def edition_day(printed: str | None) -> dt.date | None:
    """An edition's date as USCIS prints it (mm/dd/yy)."""
    try:
        return dt.datetime.strptime(printed or "", "%m/%d/%y").date()
    except ValueError:
        return None


def _edition(printed: str) -> str | None:
    d = edition_day(printed)
    return f"{d:%m/%d/%y}" if d else None


def acceptance(words: str, edition: str, posted: dt.date) -> dict:
    """What an entry's words say about older editions: the day USCIS starts taking only this one, the older ones it takes
    until then (`until`, or `until_prior` when it only says "prior edition(s)"). `unread` when any of it isn't a sentence
    this knows, or its days don't fit: then none of it is used."""
    none = {"only_from": None, "until": [], "until_prior": False}
    only, until = ONLY_FROM.search(words), UNTIL_THEN.search(words)
    rest = FORM_ASIDE.sub(" ", UNTIL_THEN.sub(" ", ONLY_FROM.sub(" ", words, count=1), count=1)).strip()
    if rest or (until and not only):
        return {**none, "unread": True}
    if not only:
        return {**none, "unread": False}
    m = ONE_DAY.fullmatch(only[1])
    day = _day(m[6], MONTHS[m[4].lower()], int(m[5]), posted) if m else None
    older = [_edition(e) for e in re.findall(EDITION, until[1])] if until and until[1] else []
    if (not day or not ONLY_FROM_WITHIN[0] <= (day - posted).days <= ONLY_FROM_WITHIN[1]
            or _edition(only[only.lastindex]) != edition or None in older or edition in older):
        return {**none, "unread": True}
    return {"only_from": day.isoformat(), "until": older, "until_prior": bool(until and until[2]), "unread": False}


def parse_form_updates(text: str) -> tuple[list[dict], list[str]]:
    """The page's entries, newest first, and the titles of those that name no form. An entry whose edition can't be read,
    or reads two ways, keeps its form with `edition` None: it's newer than what's held, so what's held isn't current."""
    blocks = re.split(r'<div class="views-row[ "]', text)[1:]
    items: list[dict] = []
    nameless: list[str] = []
    for b in blocks:
        head = re.search(r'(?is)views-field-title">.*?<a href="([^"]+)"[^>]*>(.*?)</a>', b)
        when = re.search(r'<time datetime="([^"]+)"', b)
        day = eastern_day(when.group(1)) if when else None
        if not (head and plausible_day(day)):
            continue
        title = listing_text(head.group(2)).rstrip(".")
        body = re.search(r'(?is)views-field-field-description">\s*<div class="field-content">(.*?)</div>', b)
        said = listing_text(body.group(1)) if body else ""
        name = FORM_NAME.match(title)
        if not name:
            nameless.append(title)
        printed = re.match(rf"Edition Date: ({EDITION})\.", said)
        in_title = re.search(rf"New Edition Dated ({EDITION})$", title)
        edition = _edition(printed[1]) if printed else None
        if in_title and _edition(in_title[1]) != edition:
            edition = None
        words = said[printed.end():].strip() if printed else said
        href = htmllib.unescape(head.group(1))
        items.append({
            "form": name[1] if name else None, "title": title, "href": href if href.startswith("http") else HOST + href,
            "posted": when.group(1), "day": day, "edition": edition, "words": words,
            **(acceptance(words, edition, dt.date.fromisoformat(day)) if edition
               else {"only_from": None, "until": [], "until_prior": False, "unread": True}),
        })
    check_rows(len(blocks), items, "form updates", "a linked title and a plausible date")
    return items, nameless


def newest_by_form(items: list[dict]) -> dict[str, dict]:
    """Each form's newest entry, as the document keeps it."""
    out: dict[str, dict] = {}
    for i in items:
        if i["form"] and (i["form"] not in out or i["posted"] > out[i["form"]]["posted"]):
            out[i["form"]] = {k: v for k, v in i.items() if k not in ("form", "words")}
    return out


def form_rows(items: list[dict]) -> list[dict]:
    rows = []
    for i in items:
        if i["form"] not in FEED_FORMS:
            continue
        rows.append({
            "document_number": f"uscis-form-{i['form'].lower()}-{i['posted'][:10]}",
            "publication_date": i["day"],
            "type": FORM_TYPE,
            "title": i["title"],
            "abstract": cut_at_word(i["words"]),
            "html_url": i["href"],
            "agencies": AGENCIES,
            "topics": topics_of(i["title"]),
            "action": "New edition",
            "effective_on": i["only_from"],
        })
    return rows


ONLY_LINE_DAYS = 60  # how long a form page says "only this edition" once it's true (src/lib/formEditions.ts)


def forms_to_refresh(held: dict | None, doc: dict, today: str) -> list[str]:
    """The forms whose page prints something else now: a new or changed entry, or a day passed since the last read on
    which the page's own line changes."""
    before = (held or {}).get("forms") or {}
    since = (held or {}).get("read_on") or ""

    def turned(e: dict) -> bool:
        if not e["only_from"]:
            return False
        first = dt.date.fromisoformat(e["only_from"])
        return any(since < d.isoformat() <= today for d in (first, first + dt.timedelta(days=ONLY_LINE_DAYS)))
    return sorted(f for f, e in doc["forms"].items() if f in FEED_FORMS and (before.get(f) != e or turned(e)))


# ---------------------------------------------------------------------------
# What's kept (pure)
# ---------------------------------------------------------------------------

# USCIS's fraud, voting and removal cases: always out, whatever program they name.
CRIME = re.compile(
    r"\bcharged\b|\bcharges (?:for|against)\b|\bindict|\bconvict|\bsentenc|\bguilty\b|\badmits\b|\barrest|denaturaliz"
    r"|strip (?:u\.s\. )?citizenship|revoke (?:u\.s\. )?citizenship|apprehend|racketeering|smuggl|traffick"
    r"|unlawful(?:ly)? vot|illegal(?:ly)? vot|\bvoter\b|\bvoting\b|takedown|\bfugitive\b|terroris"
    r"|fraud (?:ring|scheme|operation|investigation)s?\b|crackdown|removal proceedings",
    re.I,
)
# A term that's only about work-based immigration: kept even beside a
# humanitarian word ("International Entrepreneur Parole").
SPECIFIC_WORK = re.compile(
    r"\bH-?1B1?\b|\bH-?2[AB]?\b|\bH-?4\b|\bCW-?1\b|\bE-[1-3]\b|\bL-[12][AB]?\b|\bO-1[AB]?\b|\bEB-?[1-5]\b"
    r"|employment-based|national interest waiver|\bPERM\b|labor certification|prevailing wage"
    r"|premium processing|nonimmigrant workers?|religious workers?|\bathletes?\b|international entrepreneur"
    r"|specialty occupation|cap[- ]subject|immigrant investor"
    r"|\bI-(?:129|140|907|526|956)\b|agricultural workers?|returning workers?|visa bulletin|Child Status Protection Act|\bCSPA\b",
    re.I,
)
# Work-based too, but shared with family and humanitarian filings.
BROAD_WORK = re.compile(
    r"adjustment of status|adjust(?:ing)? status|green cards?|employment authori[sz]ation|\bEADs?\b"
    r"|work permits?|public charge|\bI-(?:485|765|131|693|539)\b|priority date|medical exam",
    re.I,
)
# Procedure every filer meets.
GENERAL = re.compile(
    r"\bfees?\b|\bfiling\b|electronic|e-?filing|\bpayments?\b|biometrics|\bevidence\b|offices? (?:are )?closed"
    r"|\boutage\b|\bphotos?\b|screening and vetting|online account|processing times?|\bforms?\b",
    re.I,
)
# The other roads the site follows (Dec 21 2026; until then these were left out): family, asylum and refugees, TPS,
# DACA, parole, the visa lottery and naturalization.
OTHER_ROADS = re.compile(
    r"\bTPS\b|temporary protected status|asylum|asylee|refugee|\bparole|\bVAWA\b|\b[UT] visas?\b"
    r"|\b[UT] nonimmigrant|special immigrant juvenile|\bSIJ\b|diversity (?:immigrant )?visa|naturaliz"
    r"|citizenship (?:test|interview|standards|application)|family-based|family reunification|chain migration|\bCHNV\b"
    r"|deferred action|\bDACA\b|\bCBP One\b|\bAfghan|\bUkrain|humanitarian|\bI-(?:130|730|134A?|821D?|751|589)\b|\bN-400\b"
    r"|\bspousal\b|marriage-based|optional practical training|\bOPT\b|foreign students?|certificates? of citizenship"
    r"|U\.S\. citizens? at birth|children born in the United States",
    re.I,
)
# What a court or the agency did to cases already filed, whichever road they're on.
CASE_HANDLING = re.compile(
    r"court orders?|litigation[- ]related|\bhold polic|\bclass members?\b|address (?:change|reporting)|\bguidance\b"
    r"|(?:field|asylum|application support) (?:office|center)|(?:announces|proposes|issues|publishes) (?:\w+ ){0,3}rule\b"
    r"|updates? policy|benefit requests?|social media|immigration (?:levels|screening)",
    re.I,
)
# Ceremonies and anniversaries: news about USCIS that changes nothing for anyone.
CEREMONY = re.compile(r"\bceremon|\bcelebrat|\bwelcom(?:e|es|ing)\b|\bcommemorat|\banniversary\b|oath of allegiance"
                      r"|(?:constitution|independence|citizenship) day|first 100 days", re.I)


def keep_news(title: str, summary: str = "") -> bool:
    """A newsroom item is kept when it changes something for a person with an immigration case, on any road the site
    follows. USCIS's criminal cases and ceremonies are out, whatever program they name."""
    if CRIME.search(title) or CEREMONY.search(title):
        return False
    if any(rule.search(title) for rule in (SPECIFIC_WORK, BROAD_WORK, OTHER_ROADS, CASE_HANDLING, GENERAL)):
        return True
    return any(rule.search(summary or "") for rule in (SPECIFIC_WORK, BROAD_WORK, OTHER_ROADS)) and not CRIME.search(summary or "")


# The one Policy Manual volume about no road the site follows: 5, adoptions.
PM_LEFT_OUT = {5}


def keep_policy_manual(title: str, summary: str = "", sections: list | None = None) -> bool:
    """A Policy Manual update is kept when it changed any part of the manual but adoptions, or names a road the site
    follows."""
    if sections:
        return any(vol not in PM_LEFT_OUT for vol, *_ in sections)
    return any(rule.search(text or "") for rule in (SPECIFIC_WORK, BROAD_WORK, OTHER_ROADS) for text in (title, summary))


# ---------------------------------------------------------------------------
# Rows for the shared writer
# ---------------------------------------------------------------------------

def news_rows(items: list[dict]) -> list[dict]:
    rows = []
    for i in items:
        if not keep_news(i["title"], i["summary"]):
            continue
        abstract = cut_at_word(i["summary"])
        rows.append({
            "document_number": f"uscis-{_slug(i['url'])}",
            "publication_date": i["day"],
            "type": NEWS_TYPE,
            "title": i["title"],
            "abstract": abstract,
            "html_url": i["url"],
            "agencies": AGENCIES,
            "topics": topics_of(i["title"], i["summary"]),
            "action": i["kind"],
        })
    return rows


def pm_rows(items: list[dict]) -> list[dict]:
    rows = []
    for i in items:
        if not keep_policy_manual(i["title"], i["summary"], i["sections"]):
            continue
        # A stable id for a public notice, not a security hash; another hash would re-key every held row.
        # nosemgrep: python.lang.security.insecure-hash-algorithms.insecure-hash-algorithm-sha1
        digest = hashlib.sha1(f"{i['kind']}|{i['title']}".encode(), usedforsecurity=False).hexdigest()[:8]
        citations = list(dict.fromkeys(s[2] for s in i["sections"]))
        url = i["pdf_url"] or (i["sections"][0][3] if i["sections"] else PM_URL)
        rows.append({
            "document_number": f"uscis-pm-{i['day']}-{digest}",
            "publication_date": i["day"],
            "type": PM_TYPE,
            "title": i["title"],
            "abstract": cut_at_word(i["summary"]),
            "html_url": url,
            "agencies": AGENCIES,
            "topics": topics_of(i["title"], i["summary"]),
            "action": i["kind"],
            "citation": "; ".join(citations) or None,
            "pdf_url": i["pdf_url"],
        })
    return rows


def memo_rows(items: list[dict]) -> list[dict]:
    """Every memo on the list: it's USCIS's own short list of what its officers follow, so nothing is left out."""
    return [{
        "document_number": f"uscis-memo-{(i['number'] or i['file']).lower()}",
        "publication_date": i["day"],
        "type": MEMO_TYPE,
        "title": i["title"],
        "abstract": cut_at_word(i["summary"]),
        "html_url": i["url"],
        "agencies": AGENCIES,
        "topics": topics_of(i["title"], i["summary"]),
        "citation": i["number"],
        "pdf_url": i["url"],
    } for i in items]


def closing_rows(page: dict) -> tuple[list[dict], list[str]]:
    """A notice for each day of each nationwide closing, and the ones whose day couldn't be read."""
    names = dict(CLOSING_KINDS.values())
    rows, unread = [], []
    for n in page["nationwide"]:
        days = closing_days(n["words"], page["updated"])
        if not days:
            unread.append(n["words"])
        for day in days:
            d = dt.date.fromisoformat(day)
            verb = "close for part of" if PART_OF_DAY.search(n["words"]) else "are closed on"
            rows.append({
                "document_number": f"uscis-closing-{day}-{n['kind']}",
                "publication_date": page["updated"],
                "type": NEWS_TYPE,
                "title": f"All USCIS {names[n['kind']]} {verb} {d:%B} {d.day}, {d.year}",
                "abstract": cut_at_word(n["words"]),
                "html_url": CLOSINGS_URL,
                "agencies": AGENCIES,
                "topics": topics_of(n["words"]),
                "action": "Office closing",
                "effective_on": day,
            })
    return rows, unread


# ---------------------------------------------------------------------------
# Reading, with trouble sorted
# ---------------------------------------------------------------------------

def fetch_url(url: str) -> str:
    return gov_fetch(url, attempts=FETCH_ATTEMPTS).decode("utf-8", errors="replace")


def trouble(exc: BaseException) -> str | None:
    """'refused' (the host's bad day or its robots.txt: a warning), 'broken'
    (an answer that says the page moved: exit 1), None (our own defect)."""
    if isinstance(exc, RobotsDisallowed) or is_unreachable(exc):
        return "refused"
    if isinstance(exc, urllib.error.HTTPError):
        return "broken"
    return None


def describe(exc: BaseException) -> str:
    if isinstance(exc, urllib.error.HTTPError):
        return f"HTTP {exc.code}"
    if isinstance(exc, RobotsDisallowed):
        return "robots.txt disallows it"
    return f"{type(exc).__name__}: {str(exc)[:120]}"


@dataclass
class Outcome:
    name: str            # how the note names this list
    dataset: str
    status: str = "ok"   # ok, refused, broken
    note: str = ""
    items: list[dict] = field(default_factory=list)  # everything parsed
    rows: list[dict] = field(default_factory=list)   # what's kept
    offices: list[dict] = field(default_factory=list)  # the closings page's single offices
    written: int = 0
    doc: dict | None = None  # the form editions, as they'll be stored
    refresh: list[str] = field(default_factory=list)  # the forms whose pages changed


def read_news(fetch=fetch_url, sleep=time.sleep) -> Outcome:
    out = Outcome("news", NEWS_DATASET)
    problems: list[str] = []
    try:
        out.items = parse_rss(fetch(FEED_URL))
        return out
    except LostStructure as e:
        problems.append(str(e))
    except Exception as e:  # noqa: BLE001 - sorted below; a defect re-raises
        kind = trouble(e)
        if kind is None:
            raise
        if kind == "refused":
            out.status, out.note = "refused", f"news feed unread ({describe(e)})"
            return out
        problems.append(f"feed answered {describe(e)}")
    # The feed is gone or reads as nothing: the newsroom page has the newest ten.
    log(f"::warning::{problems[-1]}; reading the newsroom page instead")
    sleep(CRAWL_DELAY_S)
    try:
        out.items = parse_listing_html(fetch(NEWS_URL))
        out.note = f"feed unread ({problems[-1]}), newsroom page read"
        return out
    except LostStructure as e:
        problems.append(str(e))
    except Exception as e:  # noqa: BLE001
        kind = trouble(e)
        if kind is None:
            raise
        problems.append(f"newsroom page answered {describe(e)}")
        if kind == "refused":
            out.status, out.note = "refused", "; ".join(problems)
            return out
    out.status, out.note = "broken", "; ".join(problems)
    return out


def read_pm(fetch=fetch_url) -> Outcome:
    out = Outcome("Policy Manual", PM_DATASET)
    try:
        out.items = parse_policy_manual(fetch(PM_URL))
    except LostStructure as e:
        out.status, out.note = "broken", str(e)
    except Exception as e:  # noqa: BLE001
        kind = trouble(e)
        if kind is None:
            raise
        out.status = "refused" if kind == "refused" else "broken"
        out.note = f"Policy Manual updates unread ({describe(e)})"
    return out


def read_closings(fetch=fetch_url) -> Outcome:
    out = Outcome("office closings", CLOSINGS_DATASET)
    try:
        take_closings(out, parse_closings(fetch(CLOSINGS_URL)))
    except LostStructure as e:
        out.status, out.note = "broken", str(e)
    except Exception as e:  # noqa: BLE001
        kind = trouble(e)
        if kind is None:
            raise
        out.status = "refused" if kind == "refused" else "broken"
        out.note = f"office closings unread ({describe(e)})"
    return out


def read_forms(held: dict | None, fetch=fetch_url, sleep=time.sleep, *, most: int = FORMS_FIRST_PAGES) -> Outcome:
    """The form updates page: its newest entries, back to one already held (all of FORMS_FIRST_PAGES the first time, and
    when an entry we hold has gone from the page). One page unread leaves the whole list for the next run."""
    out = Outcome("form updates", FORMS_DATASET)
    before = (held or {}).get("forms") or {}
    newest_held = max((e["posted"] for e in before.values()), default=None)
    nameless: list[str] = []
    page = 0
    try:
        while page < most:
            if page:
                sleep(CRAWL_DELAY_S)
            items, odd = parse_form_updates(fetch(f"{FORMS_URL}?page={page}"))
            out.items += items
            nameless += odd
            page += 1
            oldest = min(i["posted"] for i in out.items)
            read = newest_by_form(out.items)
            gone = [f for f, e in before.items() if e["posted"] >= oldest and f not in read]
            if newest_held and page >= FORMS_PAGES and oldest <= newest_held and not gone:
                break
    except LostStructure as e:
        out.status, out.note, out.items = "broken", str(e), []
        return out
    except Exception as e:  # noqa: BLE001
        kind = trouble(e)
        if kind is None:
            raise
        out.status, out.items = "refused" if kind == "refused" else "broken", []
        out.note = f"form updates unread ({describe(e)})"
        return out
    today = et_today()
    # What an earlier run couldn't have the site refresh is still owed.
    out.doc = {"read_on": today, "forms": {**{f: e for f, e in before.items() if e["posted"] < oldest}, **read}}
    out.rows = form_rows(out.items)
    out.refresh = sorted({*forms_to_refresh(held, out.doc, today), *((held or {}).get("owed") or [])})
    unread = nameless + [i["title"] for i in out.items if i["form"] and i["unread"]]
    if unread:
        out.note = f"{len(unread)} not fully read: " + "; ".join(re.sub(r"^Update to ", "", t)[:60] for t in unread)
    return out


def read_memos(fetch=fetch_url, sleep=time.sleep) -> Outcome:
    """The policy memoranda, every page of them. One page unread leaves the whole list for the next run."""
    out = Outcome("policy memoranda", MEMOS_DATASET)
    try:
        for page in range(MEMO_PAGES):
            if page:
                sleep(CRAWL_DELAY_S)
            items, more = parse_memos(fetch(f"{MEMOS_URL}?items_per_page={MEMOS_A_PAGE}&page={page}"))
            out.items += items
            if not more:
                break
    except LostStructure as e:
        out.status, out.note, out.items = "broken", str(e), []
    except Exception as e:  # noqa: BLE001
        kind = trouble(e)
        if kind is None:
            raise
        out.status, out.items = "refused" if kind == "refused" else "broken", []
        out.note = f"policy memoranda unread ({describe(e)})"
    out.rows = memo_rows(out.items)
    return out


def take_closings(out: Outcome, page: dict) -> None:
    out.rows, unread = closing_rows(page)
    out.items = [{"day": page["updated"], **x} for x in page["nationwide"] + page["offices"]]
    out.offices = page["offices"]
    if unread:
        out.note = "no closing day read in: " + "; ".join(w[:120] for w in unread)
        log(f"::warning::office closings: {out.note}")


def build_rows(o: Outcome) -> None:
    if o.status == "ok" and o.dataset in (NEWS_DATASET, PM_DATASET):  # the others' rows are made as they're read
        o.rows = news_rows(o.items) if o.dataset == NEWS_DATASET else pm_rows(o.items)


def alert_text(page: str, words: str) -> str:
    """The text of every alert box on a USCIS page that holds these words, in page order; "" when none does."""
    found = []
    for box in re.split(r'<div class="alert-message">', page)[1:]:
        box = re.split(r"</div>\s*</div>\s*</div>", box, maxsplit=1)[0]
        text = re.sub(r"^Alert Type \w+\s*", "", listing_text(box))
        if words in text:
            found.append(re.sub(r"\s+([:.,])", r"\1", text))
    return " | ".join(found)


def sentence_text(page: str, words: str) -> str:
    """Every sentence of a page that holds these words, in page order; "" when none does."""
    sentences = re.split(r"(?<=[.!?])\s+", re.sub(r"\s+", " ", listing_text(page)))
    return " | ".join(s[s.index(words):] for s in sentences if words in s)


def read_alerts(held: dict | None, fetch=fetch_url, sleep=time.sleep, watched: list[dict] | None = None) -> Outcome:
    """The official words our own copy rests on, as they read today (scripts/data/watched_alerts.json).
    check_ingest_health.py says when one stops matching the wording a person read."""
    out = Outcome("watched alerts", ALERTS_KEY)
    today, before = et_today(), (held or {}).get("alerts") or {}
    out.doc = {"read_on": today, "alerts": {}}
    try:
        for i, w in enumerate(watched_alerts() if watched is None else watched):
            if i:
                sleep(CRAWL_DELAY_S)
            page = fetch(w["url"])
            if w["title"] not in listing_text(" ".join(re.findall(r"(?is)<h1.*?</h1>", page))):
                raise LostStructure(f"{w['url']} isn't headed {w['title']}")
            text = (sentence_text if w.get("sentence") else alert_text)(page, w["holds"])
            was = before.get(w["key"]) or {}
            out.doc["alerts"][w["key"]] = {"text": text, "since": was["since"] if was.get("text") == text else today}
            out.items.append({"day": today, "title": w["key"]})
    except LostStructure as e:
        out.status, out.note = "broken", str(e)
    except Exception as e:  # noqa: BLE001
        kind = trouble(e)
        if kind is None:
            raise
        out.status = "refused" if kind == "refused" else "broken"
        out.note = f"watched alerts unread ({describe(e)})"
    return out


def watched_alerts() -> list[dict]:
    with open(WATCHED_ALERTS, encoding="utf-8") as f:
        return json.load(f)["alerts"]


def store_alerts(db, o: Outcome) -> None:
    write_doc(db, ALERTS_KEY, o.doc)


def detect(raw: str) -> str:
    """Which list a saved copy is: 'feed', 'page' (the newsroom page), 'pm' or 'closings'."""
    head = raw[:3000]
    if "<rss" in head or ("<channel" in raw and "<item" in raw):
        return "feed"
    if re.search(r"last updated this page on", raw) and "Application Support Center" in raw:
        return "closings"
    if "pm-resource__update_header" in raw:
        return "pm"
    if "views-field-title" in raw or "/newsroom/" in raw:
        return "page"
    raise LostStructure("the file is not the USCIS feed, newsroom page, Policy Manual updates page or office closings page")


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------

SOURCE_OF = {NEWS_DATASET: "uscis-news", PM_DATASET: "uscis-policy-manual", CLOSINGS_DATASET: "uscis-news",
             FORMS_DATASET: "uscis-form-updates", MEMOS_DATASET: "uscis-policy-memoranda"}
LABEL_OF = {NEWS_DATASET: "USCIS newsroom", PM_DATASET: "USCIS Policy Manual updates",
            CLOSINGS_DATASET: "USCIS office closings", FORMS_DATASET: "USCIS form updates",
            MEMOS_DATASET: "USCIS policy memoranda"}
BUDGET_OF = {NEWS_DATASET: NEWS_MAX_AGE_DAYS, PM_DATASET: PM_MAX_AGE_DAYS, CLOSINGS_DATASET: CLOSINGS_MAX_AGE_DAYS}


CLOSINGS_DDL = """CREATE TABLE IF NOT EXISTS uscis_office_closings (
    kind TEXT NOT NULL, state TEXT NOT NULL, office TEXT NOT NULL, words TEXT NOT NULL,
    read_on TEXT NOT NULL, read_at INTEGER NOT NULL, PRIMARY KEY (kind, state, office))"""


def store_closings(db, o: Outcome) -> None:
    """The nationwide notices, then the single offices as the page lists them now: one it dropped is deleted."""
    ensure_table(db)
    nums = [r["document_number"] for r in o.rows]
    held = {r["document_number"] for r in query_dicts(
        db, f"SELECT document_number FROM policy_notices WHERE document_number IN ({', '.join('?' * len(nums))})", nums)} if nums else set()
    # A closing already held keeps its title and the day it was first published: the page's own date moves with every edit.
    rows = [{k: r[k] for k in ("document_number", "abstract")} if r["document_number"] in held else r for r in o.rows]
    o.written = write_notices(db, rows, source=SOURCE_OF[o.dataset]).written
    db.execute(CLOSINGS_DDL)
    today, now = et_today(), int(time.time() * 1000)
    for x in o.offices:
        db.execute("INSERT INTO uscis_office_closings (kind, state, office, words, read_on, read_at) VALUES (?, ?, ?, ?, ?, ?) "
                   "ON CONFLICT(kind, state, office) DO UPDATE SET words = excluded.words, read_on = excluded.read_on, "
                   "read_at = excluded.read_at", [x["kind"], x["state"], x["office"], x["words"], today, now])
    listed = {(x["kind"], x["state"], x["office"]) for x in o.offices}
    for r in query_dicts(db, "SELECT kind, state, office FROM uscis_office_closings"):
        if (r["kind"], r["state"], r["office"]) not in listed:
            db.execute("DELETE FROM uscis_office_closings WHERE kind = ? AND state = ? AND office = ?", [r["kind"], r["state"], r["office"]])
    stamp_freshness(db, o.dataset, as_of=today, source=LABEL_OF[o.dataset], cadence=CADENCE,
                    note=f"{len(o.rows)} nationwide closing days, {len(o.offices)} single offices",
                    max_age_days=BUDGET_OF[o.dataset])


def store_forms(db, o: Outcome) -> None:
    """The notices, then the editions document, then its freshness: the day it was read, since weeks pass with no new one."""
    o.written = write_notices(db, o.rows, source=SOURCE_OF[o.dataset]).written
    write_doc(db, FORMS_KEY, o.doc)
    stamp_freshness(db, o.dataset, as_of=o.doc["read_on"], source=LABEL_OF[o.dataset], cadence="Daily",
                    note=f"{len(o.items)} entries read, {len(o.doc['forms'])} forms held, {o.written} written",
                    max_age_days=FORMS_MAX_AGE_DAYS)
    if o.refresh and expire_policy_page(log, route=FORM_PAGES_ROUTE, body={"forms": o.refresh}) is False:
        write_doc(db, FORMS_KEY, {**o.doc, "owed": o.refresh})
        o.note = "; ".join(x for x in (o.note, "form pages refresh refused") if x)


def store_memos(db, o: Outcome) -> None:
    """Stamped with the day the list was read: months pass with no new memo."""
    o.written = write_notices(db, o.rows, source=SOURCE_OF[o.dataset]).written
    stamp_freshness(db, o.dataset, as_of=et_today(), source=LABEL_OF[o.dataset], cadence="Daily",
                    note=f"{len(o.items)} on the list, {o.written} written", max_age_days=MEMOS_MAX_AGE_DAYS)


def store(db, o: Outcome) -> None:
    """Write one list's kept rows and stamp its freshness from the newest item
    on the whole list (the source is alive whatever this site keeps)."""
    res = write_notices(db, o.rows, source=SOURCE_OF[o.dataset])
    o.written = res.written
    newest = max((i["day"] for i in o.items), default=None)
    if newest:
        stamp_freshness(
            db, o.dataset, as_of=min(newest, et_today()), source=LABEL_OF[o.dataset], cadence=CADENCE,
            note=f"{len(o.items)} on the list, {len(o.rows)} kept, {res.written} written",
            max_age_days=BUDGET_OF[o.dataset],
        )


def finish(db, outcomes: list[Outcome], started: float, dry_run: bool) -> int:
    for o in outcomes:
        if o.status == "refused":
            log(f"::warning::{o.note}")
        elif o.status == "broken":
            print(f"::error::{o.name}: {o.note}. Nothing from it was written.", flush=True)
        else:
            log(f"{o.name}: {len(o.items)} on the list, {len(o.rows)} kept"
                + (f", newest {max(i['day'] for i in o.items)}" if o.items else ""))
    if dry_run:
        for o in outcomes:
            for r in o.rows[:5]:
                print(json.dumps(r, indent=2)[:900])
        return 1 if any(o.status == "broken" for o in outcomes) else 0

    for o in outcomes:
        if o.status == "ok":
            {CLOSINGS_DATASET: store_closings, FORMS_DATASET: store_forms, MEMOS_DATASET: store_memos,
             ALERTS_KEY: store_alerts}.get(o.dataset, store)(db, o)
    written = sum(o.written for o in outcomes)
    parts = [f"{o.name}: {len(o.rows)} kept of {len(o.items)}, {o.written} written" + (f" ({o.note})" if o.note else "")
             if o.status == "ok" else f"{o.name}: {o.note}" for o in outcomes]
    if written:
        if expire_policy_page(log) is False:
            parts.append("policy page refresh refused")
    note = "; ".join(parts)
    broken = [o for o in outcomes if o.status == "broken"]
    refused = [o for o in outcomes if o.status == "refused"]
    if broken:
        status = "partial" if any(o.status == "ok" for o in outcomes) else "failed"
        record_run(db, SCRIPT, status=status, rows_written=written, note=note, started_at=started)
        return 1
    if refused:
        record_run(db, SCRIPT, status="ok", rows_written=written, note=note, started_at=started)
    else:
        record_quiet_run(db, SCRIPT, written=written, note=note, started_at=started)
    log(f"wrote {written}")
    return 0


def run(db=None, *, fetch=fetch_url, sleep=time.sleep, dry_run: bool = False,
        from_file: str | None = None, only: str | None = None) -> int:
    started = time.time()
    outcomes: list[Outcome] = []
    if db is None and not dry_run:
        db = Database()
    if from_file:
        raw = open(from_file, encoding="utf-8", errors="replace").read()
        kind = detect(raw)
        o = Outcome(*{"pm": ("Policy Manual", PM_DATASET), "closings": ("office closings", CLOSINGS_DATASET)}.get(
            kind, ("news", NEWS_DATASET)))
        try:
            if kind == "closings":
                take_closings(o, parse_closings(raw))
            else:
                o.items = {"feed": parse_rss, "page": parse_listing_html, "pm": parse_policy_manual}[kind](raw)
        except LostStructure as e:
            o.status, o.note = "broken", str(e)
        outcomes.append(o)
    else:
        if only in (None, "news"):
            outcomes.append(read_news(fetch, sleep))
        if only in (None, "pm"):
            if outcomes:
                sleep(CRAWL_DELAY_S)
            outcomes.append(read_pm(fetch))
        if only in (None, "closings"):
            if outcomes:
                sleep(CRAWL_DELAY_S)
            outcomes.append(read_closings(fetch))
        held = read_doc(db, FORMS_KEY) if db is not None else None
        # Once an Eastern day: a run that couldn't read it stores nothing, so the next one tries again.
        if only == "forms" or (only is None and (held or {}).get("read_on") != et_today()):
            if outcomes:
                sleep(CRAWL_DELAY_S)
            outcomes.append(read_forms(held, fetch, sleep, most=FORMS_PAGES if dry_run else FORMS_FIRST_PAGES))
        if only == "memos" or (only is None and (db is None or held_as_of(db, MEMOS_DATASET) != et_today())):
            if outcomes:
                sleep(CRAWL_DELAY_S)
            outcomes.append(read_memos(fetch, sleep))
        held = read_doc(db, ALERTS_KEY) if db is not None else None
        if only == "alerts" or (only is None and (held or {}).get("read_on") != et_today()):
            if outcomes:
                sleep(CRAWL_DELAY_S)
            outcomes.append(read_alerts(held, fetch, sleep))
    for o in outcomes:
        build_rows(o)
    return finish(None if dry_run else db, outcomes, started, dry_run)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="fetch and print, write nothing")
    ap.add_argument("--from-file", help="a saved copy of the feed, the newsroom page, the Policy Manual updates page or the office closings page")
    ap.add_argument("--only", choices=["news", "pm", "closings", "forms", "memos", "alerts"], help="read one list")
    a = ap.parse_args()
    return run(dry_run=a.dry_run, from_file=a.from_file, only=a.only)


if __name__ == "__main__":
    sys.exit(main())
