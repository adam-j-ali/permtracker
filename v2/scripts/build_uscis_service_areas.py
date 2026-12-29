#!/usr/bin/env python3
"""Which USCIS field office and asylum office serve each state, from USCIS's own list of ZIP codes.

The field office locator on USCIS's field offices page loads a CSV with one row a ZIP code: its state and county, the
field office that serves it, and the asylum office. This reads that page, takes the CSV it names, and writes
src/lib/uscisServiceAreas.json: each state's field offices with the counties each serves, and its asylum offices. The
state pages (/immigration-by-state) read the file. Retired ZIP codes are left out.

    python3 scripts/build_uscis_service_areas.py           # read USCIS's page and rewrite the JSON
    python3 scripts/build_uscis_service_areas.py --check   # exit 1 when the page names a newer file than the JSON

The quarterly USCIS job runs the check (scripts/ingest_uscis_quarterly.py).
"""
from __future__ import annotations

import argparse
import collections
import csv
import io
import json
import pathlib
import re
import sys
import time
from urllib.parse import urljoin

import lib_gov_data as gov

PAGE = "https://www.uscis.gov/about-us/find-a-uscis-office/field-offices"
CSV_RE = re.compile(r'csvUrl\s*=\s*"([^"]*field_office_by_zip-(\d\d)-(\d\d)-(\d{4})\.csv)"')
OUT = pathlib.Path(__file__).resolve().parent.parent / "src/lib/uscisServiceAreas.json"
# The states and territories the site has a page for. USCIS also lists American Samoa and the Pacific island states,
# which have no office of their own.
STATES = ("AK AL AR AZ CA CO CT DC DE FL GA GU HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV "
          "NY OH OK OR PA PR RI SC SD TN TX UT VA VI VT WA WI WV WY").split()
# USCIS's asylum office codes, as the CSV writes them, to the ids in src/lib/asylumOffices.ts.
ASYLUM = {"ZAN": "atlanta", "ZAR": "arlington", "ZBO": "boston", "ZCH": "chicago", "ZHN": "houston",
          "ZLA": "los-angeles", "ZMI": "miami", "ZNK": "newark", "ZNY": "new-york", "ZOL": "new-orleans",
          "ZSF": "san-francisco", "ZTB": "tampa"}
# The file held 40,961 live ZIP codes on Aug 28 2026; far fewer is a cut-off or changed file.
MIN_ROWS = 35_000
# A county name the file doesn't have (Connecticut's are all "None").
NO_COUNTY = {"", "none"}


def discover() -> tuple[str, str]:
    """(the CSV's address, its day as YYYY-MM-DD), from USCIS's own page."""
    time.sleep(gov.USCIS_CRAWL_DELAY_S)
    html = gov.fetch(PAGE).decode("utf-8", "replace")
    found = CSV_RE.search(html)
    if not found:
        raise RuntimeError(f"{PAGE} names no field_office_by_zip file any more")
    path, month, day, year = found.groups()
    return urljoin(PAGE, path), f"{year}-{month}-{day}"


def build(text: str) -> dict:
    """The areas from the CSV's text. An office or asylum code that isn't known raises, never a guess."""
    live = [r for r in csv.DictReader(io.StringIO(text)) if r["IsRetired"].upper() == "FALSE"]
    if len(live) < MIN_ROWS:
        raise RuntimeError(f"only {len(live):,} live ZIP codes, expected {MIN_ROWS:,} or more")
    offices: dict[str, dict] = {}
    zips: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    asylum: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    # state -> county -> office codes serving part of it
    counties: dict[str, dict[str, set[str]]] = collections.defaultdict(lambda: collections.defaultdict(set))
    for r in live:
        state, code = r["State"], r["FieldOfficeDesignation"]
        if state not in STATES:
            continue
        offices[code] = {"name": r["FieldOfficeName"], "city": r["FieldOfficeCity"], "state": r["FieldOfficeState"]}
        zips[state][code] += 1
        asylum[state][ASYLUM[r["ASYDesignation"]]] += 1
        county = r["County"].strip()
        if county.lower() not in NO_COUNTY:
            counties[state][county].add(code)
    missing = sorted(set(STATES) - set(zips))
    if missing:
        raise RuntimeError(f"no ZIP codes for {', '.join(missing)}")
    states = {}
    for state in STATES:
        rows = []
        for code, _ in sorted(zips[state].items(), key=lambda kv: (-kv[1], kv[0])):
            held = counties[state].items()
            rows.append({"code": code,
                         "counties": sorted(c for c, o in held if o == {code}),
                         "parts": sorted(c for c, o in held if code in o and len(o) > 1)})
        states[state] = {"offices": rows, "asylum": [a for a, _ in asylum[state].most_common()]}
    return {"offices": dict(sorted(offices.items())), "states": states}


def main(argv: list[str] | None = None) -> int:
    args = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    args.add_argument("--check", action="store_true", help="only compare USCIS's file name with the JSON's")
    opts = args.parse_args(argv)
    url, as_of = discover()
    if opts.check:
        held = json.loads(OUT.read_text())["asOf"]
        if held != as_of:
            gov.log(f"USCIS's list of offices by ZIP code is now dated {as_of}; {OUT.name} was built from {held}. "
                    "Run scripts/build_uscis_service_areas.py and commit the file.")
            return 1
        return 0
    time.sleep(gov.USCIS_CRAWL_DELAY_S)
    doc = {"asOf": as_of, "page": PAGE, **build(gov.fetch(url, referer=PAGE).decode("utf-8-sig"))}
    OUT.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    gov.log(f"wrote {OUT.name}: {len(doc['states'])} states, {len(doc['offices'])} offices, dated {as_of}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
