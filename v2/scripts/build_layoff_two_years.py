#!/usr/bin/env python3
"""Who filed a PERM application within two years of a layoff notice: `/layoffs`.

THE QUESTION. DOL proposes (91 FR 73916, proposed 20 CFR 656.13(e)(1)) that an employer that laid off any U.S. worker in
the same or a similar job in the same area couldn't file a PERM application for two years. DOL says it doesn't have the
numbers. This counts the nearest thing public data holds: decided PERM applications filed since October 2024 whose
employer had filed a layoff notice (WARN) in the same area in the 730 days before the filing.

WHAT IT IS NOT. A notice rarely lists job titles and layoffs below the WARN thresholds file none, while the proposed
ban is by job, so no count here says how many applications the rule would stop. Temporary layoffs are left out.

WHICH APPLICATIONS. Only those whose whole two years before are in their state's list of notices: Ohio's starts in
January 2026, Tennessee's in 2025, some states publish none, and New York's lacks nine months. Counting an application
nobody could match would read as an employer with no layoffs. A state with no countable filing isn't listed, and is named.

AREAS. A state (the application's worksite state equals the notice's state), and, where a notice's county can be
placed, the San Francisco Bay Area's nine counties and each metro area with enough applications. A worksite city is
placed in its county and metro by `city_geo` and `census_counties` (Census); a notice by its printed county, or by the
city it prints where the state gives cities. A metro is shown only when nearly every notice of the states it draws on
can be placed, so a metro's count is never short because of where a notice was printed.

FILING DAY. The received day as stored: the PERM loader writes the real filing day for applications mailed while
DOL's filing system was closed in October 2025.

Stored in perm_docs['layoff_two_years']; ingest_warn.py rebuilds it after every layoff-notice load.

    python3 scripts/build_layoff_two_years.py            # rebuild the doc
    python3 scripts/build_layoff_two_years.py --dry-run  # read and report only
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import time
from collections import defaultdict
from typing import NamedTuple

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_entity_detail import city_key  # noqa: E402
from build_h1b_ranks import read_pages  # noqa: E402
from entity_identity import entity_key  # noqa: E402
from lib_db import Database, query_rows, record_run, write_doc  # noqa: E402
from lib_days import month_end, today_et  # noqa: E402
from lib_warn import legal_name  # noqa: E402
import warn_history  # noqa: E402
from warn_states import SINCE  # noqa: E402

SCRIPT = "build_layoff_two_years.py"
DOC_KEY = "layoff_two_years"
FILED_FROM = "2024-10-01"
WINDOW_DAYS = 730
# A metro is listed with at least this many applications, and only when this share of the matched notices can be
# placed in a county in each state giving a tenth of its applications.
METRO_MIN_APPLICATIONS = 1000
PLACED_SHARE = 0.9
STATE_WEIGHT = 0.1
# California's nine counties around the San Francisco Bay.
BAY_AREA = frozenset({"alameda", "contracosta", "marin", "napa", "sanfrancisco", "sanmateo", "santaclara", "solano",
                      "sonoma"})
BAY_KEY = "bay-area"
US_KEY = "us"


def log(msg: str) -> None:
    print(f"[layoff-two-years] {msg}", flush=True)


# --- the window ------------------------------------------------------------------------------------------------------

def within_window(notice_date: str | None, effective_date: str | None, filed: str) -> bool:
    """Whether the notice's day, or the day its layoff took effect, is within the 730 days up to the filing day.

    A month alone ("2026-10", the states that print no day) counts only when the whole month is inside: the day could
    be any in it, so a month that only touches the window proves nothing.
    """
    start = (dt.date.fromisoformat(filed) - dt.timedelta(days=WINDOW_DAYS)).isoformat()
    for day in (notice_date, effective_date):
        if not day:
            continue
        first, last = (f"{day}-01", month_end(day)) if len(day) == 7 else (day[:10], day[:10])
        if start <= first and last <= filed:
            return True
    return False


def is_temporary(kind: str | None) -> bool:
    """The site's own reading of a notice's kind (src/lib/warnStates.ts)."""
    return "temporar" in (kind or "").lower()


class Days(NamedTuple):
    """The filing days a count covers, both included; `until` None is no end."""
    since: str
    until: str | None

    def holds(self, filed: str) -> bool:
        return self.since <= filed and (self.until is None or filed <= self.until)


def days_covered(state: str, listed_from: str | None) -> Days | None:
    """The filing days from FILED_FROM whose whole window is in the state's list, or None when there are none."""
    if not listed_from:
        return None
    whole = dt.date.fromisoformat(f"{listed_from[:7]}-01") + dt.timedelta(days=WINDOW_DAYS)
    since = max(FILED_FROM, whole.isoformat())
    # A window that reaches the missing months can't be counted; one starting after them can, two years later.
    until = None
    if state == "NY":
        until = (dt.date.fromisoformat(warn_history.NY_MISSING[0]) - dt.timedelta(days=1)).isoformat()
    return Days(since, until) if (until or today_et().isoformat()) >= since else None


def narrowest(parts: list[Days]) -> Days:
    """The filing days every one of an area's states covers."""
    ends = [p.until for p in parts if p.until]
    return Days(max(p.since for p in parts), min(ends) if ends else None)


# --- places -----------------------------------------------------------------------------------------------------------

def county_name(v: str) -> str:
    """"Santa Clara County" and "DU PAGE" and "DuPage County" as one word."""
    v = re.sub(r"\b(county|parish|borough|city and county)\b", " ", v.lower())
    return re.sub(r"[^a-z]", "", v)


class Places(NamedTuple):
    cities: dict[str, tuple[str, str]]  # city_key -> (county name, cbsa title)
    counties: dict[tuple[str, str], str]  # (state, county name) -> cbsa title

    def of_application(self, city: str | None, state: str) -> tuple[str, str]:
        county, metro = self.cities.get(city_key(city, state) or "", ("", ""))
        return county_name(county), metro

    def of_notice(self, printed: str | None, state: str) -> tuple[set[str], set[str]]:
        """The counties and metros a notice's printed place names; a list of counties or cities gives each."""
        counties: set[str] = set()
        metros: set[str] = set()
        for part in re.split(r"[/,;]", printed or ""):
            name = county_name(part)
            if (state, name) in self.counties:
                counties.add(name)
                metros.add(self.counties[(state, name)])
                continue
            county, metro = self.cities.get(city_key(part.strip(), state) or "", ("", ""))
            if county:
                counties.add(county_name(county))
                metros.add(metro)
        metros.discard("")
        return counties, metros


# --- reading ----------------------------------------------------------------------------------------------------------

def months_from(start: str, end: str) -> list[tuple[str, str]]:
    """[first day, first day of the next month) for every month from start's to end's."""
    out = []
    day = dt.date.fromisoformat(start[:8] + "01")
    while day.isoformat() <= end:
        nxt = (day.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        out.append((day.isoformat(), nxt.isoformat()))
        day = nxt
    return out


def read_applications(db: Database) -> list[tuple]:
    """(employer_slug, employer_name, state, worksite_city, received_date, decision_date) of every decided
    application received since FILED_FROM, a decision month at a time (one short read each, on the decision index)."""
    out: list[tuple] = []
    for lo, hi in months_from(FILED_FROM, today_et().isoformat()):
        out.extend(tuple(r) for r in query_rows(
            db, "SELECT employer_slug, employer_name, state, worksite_city, received_date, decision_date "
                "FROM perm_cases INDEXED BY idx_pc_decision "
                "WHERE decision_date >= ? AND decision_date < ? AND received_date >= ?", [lo, hi, FILED_FROM]))
    return out


def read_notices(db: Database) -> list[dict]:
    cols = ("employer_slug", "state", "county", "notice_date", "effective_date", "employees", "kind", "id")
    return [dict(zip(cols, r)) for r in query_rows(
        db, f"SELECT {', '.join(cols)} FROM warn_notices WHERE employer_slug IS NOT NULL")]


def read_starts(db: Database) -> dict[str, str]:
    """state -> the day its list starts: its earliest notice since SINCE, or, for a state whose current file holds only
    the newest months, the day its finished years start, and no start until they're loaded."""
    first: dict[str, str] = {}
    for state, url, day in query_rows(
            db, "SELECT state, source_url, MIN(notice_date) FROM warn_notices WHERE notice_date >= ? GROUP BY 1, 2", [SINCE]):
        if state not in warn_history.WHOLE_FROM:
            first[state] = min(first.get(state, day), day)
        elif warn_history.is_history(state, str(url or "")):
            first[state] = warn_history.WHOLE_FROM[state]
    return first


def read_places(db: Database) -> Places:
    cities = {str(k): (str(c or ""), str(m or "")) for k, c, m in query_rows(
        db, "SELECT city_key, county_name, cbsa_title FROM city_geo WHERE county_name IS NOT NULL")}
    counties = {(str(s), county_name(str(n))): str(m or "") for s, n, m in query_rows(
        db, "SELECT state_ab, name, cbsa_title FROM census_counties")}
    return Places(cities, counties)


# --- counting ---------------------------------------------------------------------------------------------------------

def family(page: str, names: dict[str, str]) -> str:
    """One company's pages share this: the legal name its page prints, without a trade name or a trailing "(US)", so
    a notice linked to "Maplebear dba Instacart" also counts what "Maplebear Inc" filed."""
    # A page with no printed name stands alone ("/" keeps its slug from reading as a name).
    return (entity_key(legal_name(names[page])) or "/" + page) if page in names else "/" + page


def area_counts(apps: list[tuple[str, str, str]], notices: dict[str, list[dict]], names: dict[str, str]) -> dict:
    """One area: `apps` is (employer key, printed name, filing day), `notices` the area's notices by family."""
    total: dict[str, list] = {}
    for key, printed, filed in apps:
        theirs = notices.get(family(key, names), ())
        row = total.setdefault(key, [0, 0, set(), printed])
        row[0] += 1
        held = [n for n in theirs if within_window(n["notice_date"], n["effective_date"], filed)]
        if held:
            row[1] += 1
            row[2].update(n["id"] for n in held)
    by_id = {n["id"]: n for group in notices.values() for n in group}
    rows = []
    for key, (count, within, ids, printed) in total.items():
        if not within:
            continue
        mine = [by_id[i] for i in ids]
        days = sorted(n["notice_date"] for n in mine)
        # A state that prints no count (New York's earlier years) names no jobs: None, never 0.
        counted = [int(n["employees"]) for n in mine if n["employees"] not in (None, "")]
        jobs = sum(counted) if counted else None
        rows.append([key if key in names else None, names.get(key, printed), count, within, len(mine), jobs,
                     days[0], days[-1]])
    rows.sort(key=lambda r: (-r[3], -r[2], r[1]))
    return {"applications": len(apps), "within": sum(r[3] for r in rows), "companies": len(rows), "rows": rows}


def plan(applications: list[tuple], notices: list[dict], places: Places, page_of: dict[str, str],
         names: dict[str, str], starts: dict[str, str]) -> dict:
    """The stored document. `starts` is `read_starts`' answer."""
    page = lambda slug: page_of.get(str(slug or ""), str(slug or ""))  # noqa: E731
    apps = []  # (employer key, printed name, state, county, metro, filing day)
    through = ""
    covered = {state: days_covered(state, starts.get(state)) for state in {a[2] for a in applications if a[2]}}
    uncounted: dict[str, int] = defaultdict(int)
    for slug, printed, state, city, received, decided in applications:
        filed = str(received or "")[:10]
        if not filed or not state:
            continue
        through = max(through, str(decided or "")[:10])
        if not (covered[state] and covered[state].holds(filed)):
            uncounted[state] += 1
            continue
        key = page(slug) or " ".join(str(printed or "").lower().split())
        county, metro = places.of_application(city, state)
        apps.append((key, " ".join(str(printed or "").split()), state, county, metro, filed))

    placed = defaultdict(lambda: [0, 0])  # state -> [notices, with a county]
    kept = []
    for n in notices:
        if is_temporary(n["kind"]):
            continue
        counties, metros = places.of_notice(n["county"], n["state"])
        placed[n["state"]][0] += 1
        placed[n["state"]][1] += bool(counties)
        linked = page(n["employer_slug"])  # a notice linked to no page is no company's
        kept.append((family(linked, names) if linked else "", n["state"], counties, metros, n))

    def select(app_match, notice_match, days: Days) -> dict:
        by: dict[str, list] = defaultdict(list)
        for key, state, counties, metros, n in kept:
            if notice_match(state, counties, metros):
                by[key].append(n)
        return {"since": days.since, "until": days.until,
                **area_counts([(a[0], a[1], a[5]) for a in apps if app_match(a) and days.holds(a[5])], by, names)}

    states = sorted({a[2] for a in apps})
    by_state = {s: select(lambda a, s=s: a[2] == s, lambda st, c, m, s=s: st == s, covered[s]) for s in states}
    areas = [{"key": US_KEY, "kind": "all", "label": "Every state counted, each in its own",
              "since": FILED_FROM, "until": None, **_union(list(by_state.values()))}]
    if "CA" in by_state:
        areas.append({"key": BAY_KEY, "kind": "region", "label": "San Francisco Bay Area (nine counties)", **select(
            lambda a: a[2] == "CA" and a[3] in BAY_AREA, lambda st, c, m: st == "CA" and bool(c & BAY_AREA),
            covered["CA"])})
    areas += [{"key": s, "kind": "state", "label": s, **one} for s, one in by_state.items() if one["within"]]

    metro_states: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for a in apps:
        if a[4]:
            metro_states[a[4]][a[2]] += 1
    for metro, counts in sorted(metro_states.items()):
        count = sum(counts.values())
        weighty = [s for s, n in counts.items() if n >= STATE_WEIGHT * count]
        if count < METRO_MIN_APPLICATIONS or any(
                not placed[s][0] or placed[s][1] / placed[s][0] < PLACED_SHARE for s in weighty):
            continue
        one = select(lambda a, m=metro: a[4] == m, lambda st, c, ms, m=metro: m in ms,
                     narrowest([covered[s] for s in weighty]))
        if one["within"]:
            areas.append({"key": re.sub(r"[^a-z]+", "-", metro.lower()).strip("-"), "kind": "metro",
                          "label": metro, **one})

    return {"from": FILED_FROM, "through": through, "windowDays": WINDOW_DAYS, "areas": areas,
            "uncounted": sorted(([s, n] for s, n in uncounted.items()), key=lambda r: (-r[1], r[0]))}


def _union(parts: list[dict]) -> dict:
    """The states' counts added up: a company with rows in several states is one company, its figures summed."""
    rows: dict = {}
    for part in parts:
        for r in part["rows"]:
            k = r[0] or r[1].lower()
            held = rows.get(k)
            if not held:
                rows[k] = list(r)
                continue
            held[2] += r[2]
            held[3] += r[3]
            held[4] += r[4]
            held[5] = r[5] if held[5] is None else held[5] + (r[5] or 0)
            held[6] = min(held[6], r[6])
            held[7] = max(held[7], r[7])
    out = sorted(rows.values(), key=lambda r: (-r[3], -r[2], r[1]))
    return {"applications": sum(p["applications"] for p in parts), "within": sum(p["within"] for p in parts),
            "companies": len(out), "rows": out}


def build(db: Database) -> dict:
    page_of, names = read_pages(db)
    doc = plan(read_applications(db), read_notices(db), read_places(db), page_of, names, read_starts(db))
    doc["builtOn"] = today_et().isoformat()
    return doc


def write_two_years(db: Database) -> str:
    """Build and store the doc; returns the line a run note prints."""
    doc = build(db)
    write_doc(db, DOC_KEY, doc)
    top = doc["areas"][0]
    return f"two-year match: {top['within']:,} of {top['applications']:,} applications, {len(doc['areas'])} areas"


def report(doc: dict) -> None:
    for a in doc["areas"]:
        share = a["within"] / a["applications"] if a["applications"] else 0
        log(f"{a['key']:55} {a['within']:>6,} of {a['applications']:>7,} ({share:.1%}), {a['companies']:>4} companies")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    started = time.time()
    db = Database()
    if args.dry_run:
        doc = build(db)
        report(doc)
        log(f"{len(json.dumps(doc)):,} bytes, decided through {doc['through']}")
        return 0
    note = write_two_years(db)
    record_run(db, SCRIPT, status="ok", rows_written=1, note=note, started_at=started)
    log(note)
    return 0


if __name__ == "__main__":
    sys.exit(main())
