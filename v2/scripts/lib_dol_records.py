"""What the DOL enforcement loaders share: finding a file in DOL's open data catalog, joining a record to a PERM
sponsor's page, and refreshing the pages whose records moved.

Used by ingest_whd.py (Wage and Hour cases), ingest_osha.py (OSHA inspections) and the other loaders whose records an
employer page prints (SAM, TAA, PPP); the debarment lists, the layoff notices and USCIS's H-1B hub call refresh_pages
too, each with its own join. Joining a record to a page is
where a wrong answer would hurt someone, so the rule is strict and shared, one place:

* the name's key (`program_key`) must lead to a PERM sponsor (`sponsor_matcher`, the layoff notices' rule);
* a national sponsor (`NATIONAL_SPONSOR` or more PERM cases) takes a record from any state. A caller whose records
  print only an establishment's name (OSHA) asks for `national_states` too: a company with 74 cases all in
  Tennessee isn't national there, and an Ohio inspection of the same name stays off its page (a cleaning company,
  measured Oct 31 2026). WHD's records print the legal name, and the 50-case test alone was measured right there:
  requiring five PERM states would have dropped 276 cases, nearly all real (Tyson's Texas plant, Delta in
  California), because PERM jobs sit at headquarters;
* any other sponsor takes a record only under a name of two words or more, and only from a state its own PERM
  filings name as a worksite (`lenient` waives the state for a record already tied to a visa program, a WHD H-1B
  case). A small restaurant in Ohio doesn't land on a namesake that files only in Texas, and a one-word name
  ("Linde Corporation", a contractor, against Linde Inc., the gas company) joins only a national sponsor;
* with `bare_needs_national`, a bare brand (no Inc., LLC or Corp.) joins only a national sponsor too: OSHA prints
  the establishment's name, and a franchisee's store is printed under the brand ("7 ELEVEN" in Michigan against
  7-Eleven, Inc., whose PERM filings are in Ohio and Texas);
* PERM jobs sit at a company's headquarters, so a big sponsor's PERM states undercount where it works (Costco's
  111 PERM cases name 2 states, Kroger's 54 name 1). With `spread` (how many states the record's own file holds that
  exact name in), a sponsor with `NATIONAL_SPONSOR` cases takes an out-of-state record whose name carries its legal
  form ("COSTCO WHOLESALE CORPORATION") when the file holds that name in `NATIONAL_STATES` or more states.
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import urllib.error
import urllib.request
from typing import Callable, Sequence

from entity_identity import program_key
from ingest_warn import FORM_WORD, sponsor_matcher
from lib_db import SLUG_WINDOWS, Database, canon_hash, query_rows, slug_window
from lib_gov_data import robots_allowed

HEADERS = {"User-Agent": "PERMTracker/1.0 (+https://permtracker.app; support@permtracker.app)"}
# A sponsor this big takes a record from any state: it works in many. NATIONAL_STATES is for callers that ask for it.
NATIONAL_SPONSOR = 50
NATIONAL_STATES = 5
# The most pages one refresh call takes (MAX_PATHS in src/app/api/revalidate-live-employers/route.ts).
MAX_REFRESH = 800


def catalog_url(dataset_id: int) -> str:
    """A dataset's file, from DOL's own catalog record: data-catalog/<agency>/<api path>/<table name>.zip."""
    req = urllib.request.Request(f"https://apiprod.dol.gov/v4/datasets/{dataset_id}", headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as res:
        meta = json.load(res)["dataset"]
    url = f"https://data.dol.gov/data-catalog/{meta['agency']['abbr']}/{meta['api_url']}/{meta['tablename']}.zip"
    if not robots_allowed(url):
        raise RuntimeError(f"robots.txt asks scripts off {url}")
    return url


def download(url: str, dest: pathlib.Path) -> None:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=900) as res, open(dest, "wb") as out:
        while chunk := res.read(1 << 20):
            out.write(chunk)


def file_date(names: Sequence[str]) -> str | None:
    """DOL names each chunk by the day it wrote the file: "2026-10-26_chunk_1.csv"."""
    for name in names:
        m = re.match(r"(\d{4}-\d{2}-\d{2})_", pathlib.PurePath(name).name)
        if m:
            return m.group(1)
    return None


# A sponsor's worksites in DOL's older PERM files (FY2008 to FY2023), counted once at the history load
# (ingest_perm_history.build_places_and_wages): perm_cases holds FY2024 on, and a state or a city a sponsor filed in
# before then is one it works in too. Read beside perm_cases' own by both tests below.
HISTORY_WORKSITES = "perm_history_worksites"


def has_history_worksites(db: Database) -> bool:
    """Whether the history load has built the older worksites' table. Said in the log when it hasn't, since the
    joins are then narrower."""
    if query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [HISTORY_WORKSITES]):
        return True
    print(f"[dol] {HISTORY_WORKSITES} isn't built yet: only the recent PERM worksites are matched", flush=True)
    return False


def load_sponsors(db: Database):
    """(merge_key, slug, total) busiest first, and each sponsor's PERM worksite states, FY2008 on."""
    sponsors = query_rows(
        db, "SELECT merge_key, slug, total FROM perm_entities WHERE kind = 'employer' AND merge_key IS NOT NULL "
            "ORDER BY total DESC")
    states: dict[str, set[str]] = {}

    def add(slug, state) -> None:
        # A blank state isn't a state, and would count toward NATIONAL_STATES.
        if slug and state is not None and str(state).strip():
            states.setdefault(str(slug), set()).add(str(state).strip().upper())

    # One pass over the PERM file's (employer, worksite state) index.
    for slug, state in query_rows(
            db, "SELECT employer_slug, state FROM perm_cases WHERE employer_slug IS NOT NULL AND state IS NOT NULL "
                "GROUP BY employer_slug, state"):
        add(slug, state)
    # The older files' worksites, a slug window at a time on the table's primary key (slug, state, city).
    if has_history_worksites(db):
        for lo, hi in SLUG_WINDOWS:
            where, args = slug_window("slug", lo, hi)
            for slug, state in query_rows(
                    db, f"SELECT slug, state FROM {HISTORY_WORKSITES} WHERE {where} AND state <> '' "
                        "GROUP BY slug, state", args):
                add(slug, state)
    if not sponsors:
        raise RuntimeError("the employer table read empty; a match against nothing would unlink every record")
    return sponsors, states


def sponsor_rule(sponsors, states, *, bare_needs_national: bool = False, national_states: int = 0) -> Callable[..., str | None]:
    """name, state -> the PERM sponsor's slug under the strict rule above, or None."""
    sponsor = sponsor_matcher(sponsors)
    totals = {str(s): int(t or 0) for _, s, t in sponsors}

    def national(slug: str) -> bool:
        return totals.get(slug, 0) >= NATIONAL_SPONSOR and len(states.get(slug, ())) >= national_states

    def match(name: str, state: str, *, lenient: bool = False, spread: dict[str, int] | None = None) -> str | None:
        key = program_key(name)
        if not key:
            return None
        slug = sponsor(key)
        if not slug:
            return None
        if national(slug):
            return slug
        bare = not FORM_WORD.search(name)
        if bare_needs_national and bare:
            return None
        if (spread is not None and not bare and totals.get(slug, 0) >= NATIONAL_SPONSOR
                and spread.get(key, 0) >= NATIONAL_STATES):
            return slug
        in_state = (state or "").strip().upper() in states.get(slug, ())
        return slug if len(key.split()) > 1 and (lenient or in_state) else None

    # The sponsor a name's key leads to, before any rule: what a caller counts `spread` over.
    match.slug_of = lambda key: sponsor(key)  # type: ignore[attr-defined]
    return match


# The city test, for records whose name alone is too weak a join (SAM.gov's exclusions, DOL's TAA petitions): unless
# the sponsor is national, the record's city must be one the sponsor's own PERM filings name as a worksite.
def city_key(city: str | None) -> str:
    """A city's first word, upper case: "Dania" and "DANIA BEACH" (renamed in 1998) are one place."""
    words = re.sub(r"[^A-Za-z ]", " ", city or "").upper().split()
    return words[0] if words else ""


def same_city(cities: dict[str, set[str]], totals: dict[str, int]):
    def ok(slug: str, city: str | None) -> bool:
        if totals.get(slug, 0) >= NATIONAL_SPONSOR:
            return True
        key = city_key(city)
        return bool(key) and key in cities.get(slug, set())
    return ok


def sponsor_cities(db: Database, slugs: set[str]) -> dict[str, set[str]]:
    """Each candidate sponsor's PERM worksite cities, FY2008 on, as city keys."""
    out: dict[str, set[str]] = {}
    items = sorted(slugs)
    older = has_history_worksites(db) if items else False
    for i in range(0, len(items), 200):
        part = items[i:i + 200]
        marks = ",".join("?" for _ in part)
        rows = query_rows(db, f"SELECT employer_slug, worksite_city FROM perm_cases WHERE employer_slug IN ({marks}) "
                              "AND worksite_city IS NOT NULL GROUP BY 1, 2", part)
        if older:
            # The older files' cities: a primary-key seek per slug.
            rows += query_rows(db, f"SELECT slug, city FROM {HISTORY_WORKSITES} WHERE slug IN ({marks}) "
                                   "AND city <> '' GROUP BY 1, 2", part)
        for slug, city in rows:
            if city_key(city):
                out.setdefault(str(slug), set()).add(city_key(city))
    return out


def moved_pages(db: Database, table: str, cols: Sequence[str], keep: list[list]) -> list[str]:
    """The employer pages whose records changed: a record new, changed or gone, under its old page and its new one,
    the busiest first. `cols` starts with the key and ends with `employer_slug`. Read before the write, so a removed
    record still names the page it has to leave."""
    stored: dict[str, tuple[str, str | None]] = {}
    try:
        for r in query_rows(db, f"SELECT {', '.join(cols)} FROM {table}"):
            stored[str(r[0])] = (canon_hash(r), r[-1])
    except RuntimeError as exc:
        if "no such table" not in str(exc).lower():
            raise
    counts: dict[str, int] = {}

    def bump(slug):
        if slug:
            counts[str(slug)] = counts.get(str(slug), 0) + 1

    seen = set()
    for row in keep:
        rid = str(row[0])
        seen.add(rid)
        old = stored.get(rid)
        if old is None or old[0] != canon_hash(row):
            bump(row[-1])
            bump(old[1] if old else None)
    for rid, (_, slug) in stored.items():
        if rid not in seen:
            bump(slug)
    return sorted(counts, key=lambda k: (-counts[k], k))[:MAX_REFRESH]


# How a refresh that didn't happen starts its note, so a loader can record its run as partial (refresh_refused): the
# records are stored, but the pages keep printing the old ones for up to their 30-day window, and someone must hear.
NOT_REFRESHED = "pages not refreshed: "


def refresh_pages(slugs: Sequence[str], agent: str, *, attorneys: Sequence[str] = ()) -> str:
    """Ask the site to rebuild the employer pages (and the attorney pages) whose records moved; their own window is
    30 days. At most MAX_REFRESH pages, employers first, in the order given (the busiest first, by each caller).
    Returns a note for the run's row: how many were refreshed, or why none were (starting NOT_REFRESHED)."""
    employers = list(dict.fromkeys(s for s in slugs if s))[:MAX_REFRESH]
    lawyers = list(dict.fromkeys(s for s in attorneys if s))[:max(0, MAX_REFRESH - len(employers))]
    if not employers and not lawyers:
        return "no pages to refresh"
    secret = os.environ.get("REVALIDATE_SECRET", "").strip()
    if not secret:
        return NOT_REFRESHED + "no REVALIDATE_SECRET"
    base = os.environ.get("REVALIDATE_BASE", "https://permtracker.app").rstrip("/")
    headers = {"x-revalidate-secret": secret, "Content-Type": "application/json", "User-Agent": f"permtracker {agent}"}
    if "127.0.0.1" in base or "localhost" in base:
        headers["Host"] = "permtracker.app"
    body: dict[str, list[str]] = {"slugs": employers}
    if lawyers:
        body["attorneys"] = lawyers
    req = urllib.request.Request(base + "/api/revalidate-live-employers", data=json.dumps(body).encode(),
                                 method="POST", headers=headers)
    n = len(employers) + len(lawyers)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            if r.status == 200:
                return f"{n:,} pages refreshed"
            note = f"{NOT_REFRESHED}the refresh answered {r.status}"
    except urllib.error.HTTPError as e:
        note = f"{NOT_REFRESHED}the refresh answered {e.code}"
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        # The records are already stored: a refresh that couldn't be asked is said, never raised past the write.
        note = f"{NOT_REFRESHED}the refresh couldn't be asked ({type(e).__name__})"
    print(f"::warning::{agent}: {note}", flush=True)
    return note


def refresh_refused(note: str) -> bool:
    """Whether a refresh_pages note says the pages weren't refreshed: the run is then recorded `partial`."""
    return NOT_REFRESHED in note
