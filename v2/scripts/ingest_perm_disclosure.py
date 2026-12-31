#!/usr/bin/env python3
"""Ingest DOL's quarterly PERM disclosure files.

One file is about 156 MB compressed and over 1 GB of XML, so the sheet is
streamed, never loaded whole. `--out` writes the aggregate payload; `--cases-out`
writes one line per decided case (case number, dates, employer, job, wage, law
firm: the same public record DOL publishes). db_migrate.py and
db_migrate_public.py load both into the database.

No contact data, ever. The source rows carry attorney, employer and preparer
emails, direct phone numbers and street addresses for real people. None of
those columns is in COLUMN_CANDIDATES, so nothing here can read them and
nothing downstream can print them.

Two things this refuses to guess:

1. The download URL. DOL moved the current-year file to `/media/` while the
archive stayed on `/sites/dolgov/files/ETA/oflc/pdfs/`, and a hardcoded path
returns a styled 404 that reads like a dead link. URLs are discovered from
DOL's performance page on every run.

2. Whether one file is enough. A file is a window on determinations, not a
record of a filing-month cohort: a case filed 2024-07 and decided 2025-08 is
in the FY2025 file and absent from FY2026, so one file shows an old cohort's
slow tail and a new cohort's fast head. Files are unioned and de-duplicated
by case number.

Usage:
python3 scripts/ingest_perm_disclosure.py --out /tmp/perm.json \
--cases-out /tmp/perm-cases.ndjson.gz
python3 scripts/ingest_perm_disclosure.py --out /tmp/perm.json --local a.xlsx b.xlsx
# What column names does this quarter's file actually use?
python3 scripts/ingest_perm_disclosure.py --dump-header --local a.xlsx
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import pathlib
import re
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from datetime import date, timedelta
from xml.etree.ElementTree import iterparse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_shares import denial_rate_pct
from lib_workers import one_country
from lib_wage import ANNUALIZE, PERM_BAND  # noqa: E402
from lib_recruitment import COLUMNS as RECRUITMENT_COLUMNS, recruitment_fields  # noqa: E402


PERFORMANCE_PAGE = "https://www.dol.gov/agencies/eta/foreign-labor/performance"
EXCEL_EPOCH = date(1899, 12, 30)  # 1900 date system, including its leap-year bug

# Columns are resolved BY HEADER NAME per file: indexes drift between fiscal
# years, and a silent shift would swap one state's numbers for another's.
# Candidates are tried in order. Deliberately excludes every contact field.
COLUMN_CANDIDATES: dict[str, list[str]] = {
    "case": ["CASE_NUMBER", "CASE_NO"],
    "status": ["CASE_STATUS", "STATUS"],
    "received": ["RECEIVED_DATE", "CASE_RECEIVED_DATE"],
    "decision": ["DECISION_DATE"],
    "employer": ["EMPLOYER_NAME", "EMP_BUSINESS_NAME"],
    # The new analytical dimensions. Aggregate-only in the payload.
    # Names verified against PERM_Record_Layout_FY2026_Q3.pdf (the new 9089
    # form, in effect since June 2023); legacy names kept as fallbacks.
    "state": ["PRIMARY_WORKSITE_STATE", "WORKSITE_STATE", "JOB_INFO_WORK_STATE", "EMPLOYER_STATE"],
    "soc_code": ["PWD_SOC_CODE", "PW_SOC_CODE", "SOC_CODE"],
    "soc_title": ["PWD_SOC_TITLE", "PW_SOC_TITLE", "SOC_TITLE"],
    # The employer's own wording for the role, which is what someone searches
    # for when the SOC title is too coarse to recognise.
    #
    # Not confirmed against a record layout. Safe anyway: `job_title` is not
    # in REQUIRED_FIELDS, so an unresolved name degrades to an empty column
    # and says so in the log, and every candidate contains the token
    # JOB_TITLE, so a match can't silently be some other field. Check with
    # `--dump-header`.
    "job_title": [
        "JOB_OPP_JOB_TITLE", "PWD_JOB_TITLE", "JOB_TITLE",
        "JOB_INFO_JOB_TITLE", "PW_JOB_TITLE_9089",
    ],
    "wage": [
        "JOB_OPP_WAGE_FROM",
        "WAGE_OFFER_FROM_9089", "WAGE_OFFERED_FROM_9089", "WAGE_OFFER_FROM",
        "PW_AMOUNT_9089", "PW_WAGE", "PW_AMOUNT",
    ],
    "wage_unit": [
        "JOB_OPP_WAGE_PER",
        "WAGE_OFFER_UNIT_OF_PAY_9089", "WAGE_UNIT_OF_PAY_9089",
        "WAGE_OFFER_UNIT_OF_PAY", "PW_UNIT_OF_PAY_9089", "PW_UNIT_OF_PAY",
    ],
    # The law firm on the filing. Names read off
    # PERM_Record_Layout_FY2026_Q3.pdf: a wrong column name degrades silently
    # to "no data" rather than erroring.
    "attorney": ["ATTY_AG_LAW_FIRM_NAME", "LAWFIRM_NAME_BUSINESS", "AGENT_ATTORNEY_FIRM_NAME"],
    "attorney_state": ["ATTY_AG_STATE", "AGENT_ATTORNEY_STATE"],
    # Risk factors DOL records on the form itself (Form 9089, Sections A & G).
    # A layoff in the job's occupation in the six months before filing: Form 9089
    # Section G Item 12 on the new form, Section I.e Item 26 on the old one (DOL's
    # record layouts: RI_ to FY2019, plain from FY2020, OTHER_REQ_ from FY2025).
    "layoff": ["OTHER_REQ_EMP_LAYOFF", "LAYOFF_IN_PAST_SIX_MONTHS", "RI_LAYOFF_IN_PAST_SIX_MONTHS",
               "EMP_LAYOFF_IN_PAST_SIX_MONTHS"],
    # The old form asked about ownership and a family tie in one question (Section C, Item 9); the new one asks each
    # (Section A, Items 16 and 17), so a family tie is its own answer on the new form alone.
    "ownership": ["EMP_WORKER_INTEREST", "FW_OWNERSHIP_INTEREST"],
    "family_tie": ["EMP_RELATIONSHIP_WORKER"],
    # Whether the worker already works for the employer: Section G, Item 4 (new), Section J, Item 23 (old, from FY2020).
    "employed_there": ["OTHER_REQ_IS_FW_CURRENTLY_WRK", "FOREIGN_WORKER_CURR_EMPLOYED"],
    "fulltime": ["OTHER_REQ_IS_FULLTIME_EMP", "JOB_OPP_FULL_TIME"],
    # The employer's industry and the city the job is in, read off
    # PERM_Record_Layout_FY2026_Q3.pdf. EMP_NAICS (Form 9089 Section A, Item
    # 13) is a bare code; its title comes from the Census Bureau's list
    # (lib_naics.py). The legacy names are the old form's, kept as fallbacks
    # for the FY2024 old-form file.
    "naics": ["EMP_NAICS", "NAICS_US_CODE", "NAICS_CODE"],
    "worksite_city": ["PRIMARY_WORKSITE_CITY", "WORKSITE_CITY", "JOB_INFO_WORK_CITY"],
    # The new form's link to the job's wage request and two facts about the
    # employer (PERM_Record_Layout_FY2026_Q3.pdf: Section E Item 1, Section A
    # Items 14 and 15). The old form carries none of them.
    "pwd_number": ["JOB_OPP_PWD_NUMBER"],
    "emp_payroll": ["EMP_NUM_PAYROLL"],
    "emp_year": ["EMP_YEAR_COMMENCED"],
    # The worker's side of the form. The current files carry citizenship, birth
    # country and visa for new-form cases too, and no education from FY2025
    # (counted on stored rows, Dec 30 2026). Names read off DOL's FY10,
    # FY16 and FY2020 record layouts; FY2008 to FY2014 spell citizenship
    # COUNTRY_OF_CITZENSHIP. Shared with ingest_perm_history.py.
    "citizenship": ["COUNTRY_OF_CITIZENSHIP", "COUNTRY_OF_CITZENSHIP"],
    "birth_country": ["FW_INFO_BIRTH_COUNTRY", "FOREIGN_WORKER_BIRTH_COUNTRY"],
    "visa_class": ["CLASS_OF_ADMISSION"],
    "education": ["FOREIGN_WORKER_INFO_EDUCATION", "FOREIGN_WORKER_EDUCATION"],
    "major": ["FOREIGN_WORKER_INFO_MAJOR"],
    "institution": ["FOREIGN_WORKER_INFO_INST", "FOREIGN_WORKER_INST_OF_ED"],
    "job_education": ["JOB_INFO_EDUCATION", "MINIMUM_EDUCATION"],
    # Form 9089 Section H, where and when the employer recruited (new form only):
    # scripts/lib_recruitment.py names the columns.
    **RECRUITMENT_COLUMNS,
}


def _clean(s: str | None, n: int) -> str:
    return " ".join((s or "").split())[:n]


def _upper(s: str | None, n: int) -> str:
    """Country and visa values in one case whatever the year used; "N/A" is no value."""
    v = _clean(s, n).upper()
    return "" if v in ("N/A", "NA", "NONE", "NULL", "-") else v


def worker_fields(rec: dict) -> dict:
    """The old form's worker fields from a parsed record, normalised once for
    both parsers (this one and ingest_perm_history.py)."""
    return {
        "citizenship": one_country(_upper(rec.get("citizenship"), 60)) or None,
        "birthCountry": one_country(_upper(rec.get("birth_country"), 60)) or None,
        "visaClass": _upper(rec.get("visa_class"), 40) or None,
        "education": _clean(rec.get("education"), 60) or None,
        "major": _clean(rec.get("major"), 80) or None,
        "institution": _clean(rec.get("institution"), 80) or None,
        "jobEducation": _clean(rec.get("job_education"), 60) or None,
    }
# case/status/received/decision must resolve or the file is unusable; the
# analytical dimensions degrade gracefully (their aggregates just go absent).
REQUIRED_FIELDS = ("case", "status", "received", "decision")

US_STATES = {
    "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
    "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
    "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
    "VA","WA","WV","WI","WY","DC","PR","GU","VI","MP",
}

# Full names map to codes; anything else is dropped, never prefix-guessed.
STATE_NAMES = {
    "ALABAMA": "AL", "ALASKA": "AK", "ARIZONA": "AZ", "ARKANSAS": "AR",
    "CALIFORNIA": "CA", "COLORADO": "CO", "CONNECTICUT": "CT", "DELAWARE": "DE",
    "FLORIDA": "FL", "GEORGIA": "GA", "HAWAII": "HI", "IDAHO": "ID",
    "ILLINOIS": "IL", "INDIANA": "IN", "IOWA": "IA", "KANSAS": "KS",
    "KENTUCKY": "KY", "LOUISIANA": "LA", "MAINE": "ME", "MARYLAND": "MD",
    "MASSACHUSETTS": "MA", "MICHIGAN": "MI", "MINNESOTA": "MN",
    "MISSISSIPPI": "MS", "MISSOURI": "MO", "MONTANA": "MT", "NEBRASKA": "NE",
    "NEVADA": "NV", "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ",
    "NEW MEXICO": "NM", "NEW YORK": "NY", "NORTH CAROLINA": "NC",
    "NORTH DAKOTA": "ND", "OHIO": "OH", "OKLAHOMA": "OK", "OREGON": "OR",
    "PENNSYLVANIA": "PA", "RHODE ISLAND": "RI", "SOUTH CAROLINA": "SC",
    "SOUTH DAKOTA": "SD", "TENNESSEE": "TN", "TEXAS": "TX", "UTAH": "UT",
    "VERMONT": "VT", "VIRGINIA": "VA", "WASHINGTON": "WA",
    "WEST VIRGINIA": "WV", "WISCONSIN": "WI", "WYOMING": "WY",
    "DISTRICT OF COLUMBIA": "DC", "PUERTO RICO": "PR", "GUAM": "GU",
    "VIRGIN ISLANDS": "VI", "U.S. VIRGIN ISLANDS": "VI",
    "NORTHERN MARIANA ISLANDS": "MP",
}



# The plausibility band. A value outside it is a typo or a unit mismatch, not a
# salary, and the policy is to EXCLUDE it rather than clamp or keep it.
#
# The exclusions are counted and reported, because silently dropping outliers
# and silently keeping them look identical from outside. Keeping them is how a
# $12 hourly wage read as an annual salary ends up as an occupation's P5.
WAGE_MIN, WAGE_MAX = PERM_BAND
WAGE_POLICY = "exclude-out-of-band"


def annual_wage_detail(raw: str, unit: str) -> tuple[int | None, str]:
    """Annualized offered wage, plus why it was refused when it was.

    The reason is what makes the policy auditable. `annual_wage` keeps its
    original signature and simply drops the reason, so every existing caller
    is unaffected.
    """
    try:
        amount = float(raw.replace("$", "").replace(",", "").strip())
    except (ValueError, AttributeError):
        return None, "unparseable"
    factor = ANNUALIZE.get(unit.strip().upper())
    if factor is None:
        return None, "unknown-unit"
    annual = amount * factor
    if annual < WAGE_MIN:
        return None, "below-band"
    if annual > WAGE_MAX:
        return None, "above-band"
    return round(annual), "ok"


def annual_wage(raw: str, unit: str) -> int | None:
    """Annualized offered wage, or None when it cannot be trusted."""
    return annual_wage_detail(raw, unit)[0]


# ONE set of bin edges for every histogram this script emits, so two
# distributions can be laid over each other and a chart axis is stable across
# occupations, states and years. Each number is a bin's LOWER bound; the last
# bin is open-ended. Bin 0 starts at WAGE_MIN in practice, because anything
# under it was excluded before it got here.
WAGE_BIN_EDGES = [
    0, 40_000, 60_000, 80_000, 100_000, 120_000, 140_000,
    160_000, 180_000, 200_000, 250_000, 300_000, 400_000, 500_000,
]

# How many certified wages a cell needs before its percentiles are published.
#
# 50 puts p10 and p90 on the 5th and 45th order statistics, which is thin but
# real. Below that a "10th percentile" is one or two people's salaries wearing
# a statistic's name. Pairs get a higher floor because that is the partition
# where the cell count lives: for ANY single partition the number of cells
# clearing a floor F is at most N/F, so 100 caps occupation-by-state at
# 259,489/100 = 2,594 cells however the data is shaped.
WAGE_STAT_FLOOR = 50
WAGE_PAIR_FLOOR = 100

WAGE_BANDS = [
    (60_000, "Under $60K"),
    (80_000, "$60K-$80K"),
    (100_000, "$80K-$100K"),
    (130_000, "$100K-$130K"),
    (float("inf"), "Over $130K"),
]


def wage_band(wage: int) -> str:
    """The band an annualized wage falls in. Same cut points as the field uses."""
    for ceiling, label in WAGE_BANDS:
        if wage < ceiling:
            return label
    return WAGE_BANDS[-1][1]


def fiscal_year(iso: str) -> str:
    """Federal fiscal year of a decision date: FY starts October 1."""
    y, m = int(iso[:4]), int(iso[5:7])
    return str(y + 1 if m >= 10 else y)


def yes(raw: str | None) -> bool:
    """DOL writes Y/N (and occasionally Yes/No) for its boolean fields."""
    return (raw or "").strip().upper()[:1] == "Y"


def yes_no(raw) -> str | None:
    """DOL's own Y or N for a yes-or-no field, kept as it answered. A blank, N/A or
    anything else is unknown: never counted as N."""
    if not isinstance(raw, str):
        return None
    v = raw.strip().upper()
    return "Y" if v in ("Y", "YES") else "N" if v in ("N", "NO") else None


def no(raw: str | None) -> bool:
    """Explicit N only. A BLANK is unknown, and unknown is not 'part time'."""
    return (raw or "").strip().upper()[:1] == "N"


# Legal suffixes and connectives. DOL prints whatever the filer typed, so one
# firm arrives as six spellings that differ only in punctuation, case and
# these words.
#
# Identity lives in `scripts/entity_identity.py`, with `src/lib/entitySlug.ts`
# mirroring it and one fixture file asserting both.
from entity_identity import entity_key, identity_aliases, legal_name  # noqa: E402

from lib_address_names import printed_employer, printed_firm  # noqa: E402
from lib_load_guard import Fingerprint  # noqa: E402
from lib_gov_data import (  # noqa: E402
    SPREADSHEET_NS, column_index, fetch, log, read_shared_strings,
)
from lib_soc import canonical_soc, job_name, most_filed  # noqa: E402
from lib_naics import normalize_naics  # noqa: E402
from lib_db import QUARTERLY_FILE_MAX_AGE_DAYS, Database, query_rows, stamp_freshness  # noqa: E402

# How old the newest quarter may get before the next is late: lib_db.QUARTERLY_FILE_MAX_AGE_DAYS, the one number
# every dataset built from a DOL quarterly file carries (DOL posts all its quarterly files together).
FRESHNESS_MAX_AGE_DAYS = QUARTERLY_FILE_MAX_AGE_DAYS


def merge_entities(bucket: dict, name_of, kind: str | None = None,
                   aliases_out: dict | None = None, trade: bool = True) -> list[dict]:
    """Pool rows that are one entity, keeping the busiest spelling's name.

    Medians are recomputed from the POOLED day and wage lists. Averaging the
    per-spelling medians would be a median of medians, which is not the
    median of the combined population and can sit outside it entirely.

    `kind` enables the alias pass (`identity_aliases`): a trade name or "(US)"
    beside its legal name (Rule F, employers), names that differ only
    in where the gaps fall (Rule D, every kind), then a single mistyped token
    (Rules B and C, attorneys only; `scripts/entity_identity.py` has the
    measurement behind that).

    Both passes read public rules alone: this output is published as an artifact, so nothing in it may depend on the
    withheld lists (the loaders check Rule F's joins against them, lib_withheld.without_crossing_joins).
    """
    alias: dict[str, str] = {}
    if kind:
        totals: dict[str, int] = {}
        legal: dict[str, str] = {}
        for d in bucket.values():
            name = name_of(d)
            k = entity_key(name)
            totals[k] = totals.get(k, 0) + d["certified"] + d["denied"] + d.get("withdrawn", 0)
            stated = entity_key(legal_name(name))
            if trade and stated != k:
                legal[k] = stated
        alias = identity_aliases(totals, kind, legal)
    # Published with the payload so every later join (case rows, old pages, the
    # employer map) finds a folded spelling's page from the spelling's own key.
    if aliases_out is not None:
        aliases_out.update(alias)

    merged: dict[str, dict] = {}
    for d in bucket.values():
        key = entity_key(name_of(d))
        key = alias.get(key, key)
        cur = merged.get(key)
        if cur is not None:
            cur["spellings"].append(name_of(d))
        if cur is None:
            merged[key] = {
                "spellings": [name_of(d)],
                "certified": d["certified"],
                "denied": d["denied"],
                "withdrawn": d.get("withdrawn", 0),
                "days": list(d["days"]),
                "wages": list(d.get("wages", [])),
                "name": d.get("name", ""),
                "title": d.get("title", ""),
                "state": d.get("state", ""),
                "_top": d["certified"] + d["denied"] + d.get("withdrawn", 0),
            }
            continue
        n = d["certified"] + d["denied"] + d.get("withdrawn", 0)
        cur["certified"] += d["certified"]
        cur["denied"] += d["denied"]
        cur["withdrawn"] += d.get("withdrawn", 0)
        cur["days"].extend(d["days"])
        cur["wages"].extend(d.get("wages", []))
        # The busiest spelling is the one people recognise, so it wins the
        # display name and carries the state with it.
        if n > cur["_top"]:
            cur["_top"] = n
            cur["name"] = d.get("name", "") or cur["name"]
            cur["title"] = d.get("title", "") or cur["title"]
            cur["state"] = d.get("state", "") or cur["state"]
        elif not cur["state"]:
            cur["state"] = d.get("state", "")
    return list(merged.values())


def trade_joins(joined: list[dict], apart: list[dict], apart_aliases: dict[str, str], row_of) -> list[dict]:
    """What Rule F changed, group by group, so a loader can take a group back (lib_withheld.without_crossing_joins).

    `joined` and `apart` are `merge_entities` with and without Rule F. A group is every spelling the two passes tie
    together where they differ: the names of its joined rows, every spelling in it, and the rows and aliases it has
    without the rule (`row_of` makes a published row, or None below the floor).
    """
    def keys_of(rows: list[dict]) -> list[frozenset[str]]:
        return [frozenset(entity_key(n) for n in r["spellings"]) for r in rows]

    joined_keys, apart_keys = keys_of(joined), keys_of(apart)
    at: dict[str, list[set[str]]] = defaultdict(list)
    for group in (*joined_keys, *apart_keys):
        for k in group:
            at[k].append(group)
    done: set[str] = set()
    out = []
    for changed in sorted(set(joined_keys) - set(apart_keys), key=sorted):
        if changed & done:
            continue
        keys, todo = set(), set(changed)
        while todo:
            k = todo.pop()
            keys.add(k)
            todo.update(*(g - keys for g in at[k]))
        done |= keys
        inside = [r for r, g in zip(joined, joined_keys) if g <= keys]
        out.append({
            "joined": [r["name"] for r in inside],
            "spellings": sorted(n for r in inside for n in r["spellings"]),
            "apart": [row for r, g in zip(apart, apart_keys) if g <= keys and (row := row_of(r))],
            "keys": sorted(keys),
            "aliases": {k: apart_aliases[k] for k in sorted(keys) if k in apart_aliases},
        })
    return out


def norm_status(raw: str) -> str | None:
    s = raw.strip().upper()
    if s.startswith("CERTIFIED"):
        return "certified"  # Certified and Certified-Expired both count
    if s.startswith("DENIED"):
        return "denied"
    if s.startswith("WITHDRAWN"):
        return "withdrawn"
    return None

# The columns the load guard watches on a PERM row. `visa_class` and
# `wage_unit` are not PERM columns (the wage is annualised by the parser), so
# tracking them would report a 100% blank share that means nothing.
PERM_TRACKED = (
    "case_status", "received_date", "decision_date", "employer_name",
    "job_title", "soc_code", "soc_title", "wage", "worksite_state", "attorney_name",
    "naics", "worksite_city", "paper1", "job_order_start", "layoff",
)


# A wage request's case number as FLAG prints it ("P-100-24339-516453").
PWD_NUMBER_RE = re.compile(r"^P-\d{3}-\d{5}-\d{6}$")
# The bounds a headcount and a founding year must fall in to be read at all. A headcount of 0 is the employer's
# own answer (a new company, a household, a firm of owners only: 1,061 decided applications in fiscal year 2025),
# so it's kept as DOL printed it; the readers' median outvotes a lone 0 among real counts. The year 20 is a typo.
PAYROLL_MAX = 5_000_000
YEAR_MIN = 1600


def pwd_number(raw) -> str | None:
    """The wage request's number, upper case without spaces, or None when it isn't one."""
    v = re.sub(r"\s+", "", str(raw or "")).upper()
    return v if PWD_NUMBER_RE.match(v) else None


def payroll_of(raw) -> int | None:
    """The employer's headcount as the form gives it, 0 included, or None for a blank, a word or a figure out of range."""
    return whole_in(raw, 0, PAYROLL_MAX)


def whole_in(raw, lo: int, hi: int | None) -> int | None:
    """A whole number from a cell, inside [lo, hi], or None (a blank, a word, or a figure out of range)."""
    try:
        n = float(str(raw).replace(",", "").strip())
    except (TypeError, ValueError):
        return None
    if n != int(n) or n < lo or (hi is not None and n > hi):
        return None
    return int(n)


class CaseWriter:
    """Streams one JSON line per decided case, and counts the facets as it goes.

    Streams rather than accumulates: a quarter of a million rows held as dicts
    is a lot of memory on a runner already parsing over a gigabyte of XML.

    The facet counters are counted in the same pass that writes the rows, so a
    count like "12,431 cases in California" is always the number of rows a
    reader can page through.

    Slugs are absent: an employer's slug depends on the merged entity ranking,
    which isn't known until the whole parse is done, so the loader joins them on
    with the same `entity_key` this file merges with.
    """

    def __init__(self, path: str):
        self.path = path
        self._fh = gzip.open(path, "wt", encoding="utf-8", compresslevel=6)
        self.total = 0
        self.by_status: Counter = Counter()
        # state -> Counter(status), fiscal year -> Counter(status)
        self.by_state: defaultdict[str, Counter] = defaultdict(Counter)
        self.by_fy: defaultdict[str, Counter] = defaultdict(Counter)
        self.first_decision = ""
        self.last_decision = ""
        self.first_received = ""
        self.last_received = ""
        # The load guard's view of the file: which columns resolved, per
        # fiscal year (a quarter's file replaces the previous quarter's under
        # the same year, so the year is the stable key), blank shares, the
        # median wage, and rows whose values cannot be right. Compared by
        # db_migrate.py against the previous load BEFORE it writes.
        self.guard = Fingerprint(tracked=PERM_TRACKED)
        self.resolved_by_fy: dict[str, list[str]] = {}

    def write(self, row: dict) -> None:
        self._fh.write(json.dumps(row, separators=(",", ":")) + "\n")
        self.total += 1
        status, decided, received = row["status"], row["decisionDate"], row["receivedDate"]
        wage = row.get("wage")
        self.guard.see({
            "case_status": status, "received_date": received, "decision_date": decided,
            "employer_name": row.get("employerName"), "job_title": row.get("jobTitle"),
            "soc_code": row.get("socCode"), "soc_title": row.get("socTitle"),
            "wage": wage, "wage_unit": "YEAR" if wage is not None else None,
            "worksite_state": row.get("state"), "attorney_name": row.get("attorneyName"),
            "naics": row.get("naics"), "worksite_city": row.get("worksiteCity"),
            "paper1": row.get("paper1"), "job_order_start": row.get("jobOrderStart"),
            "layoff": row.get("layoff"),
        })
        self.by_status[status] += 1
        # A row with no resolvable state still counts nationally; it just has
        # no state facet. Bucketing it under "" instead would put it in a
        # filter nobody picked.
        if row["state"]:
            self.by_state[row["state"]][status] += 1
        self.by_fy[row["fiscalYear"]][status] += 1
        # ISO dates compare correctly as strings, which is the whole reason
        # every date in this project is one.
        if not self.first_decision or decided < self.first_decision:
            self.first_decision = decided
        if decided > self.last_decision:
            self.last_decision = decided
        if not self.first_received or received < self.first_received:
            self.first_received = received
        if received > self.last_received:
            self.last_received = received

    def close(self) -> dict:
        self._fh.close()
        def rows(bucket: dict, key: str) -> list[dict]:
            out = []
            for name in sorted(bucket):
                c = bucket[name]
                out.append(
                    {
                        key: name,
                        "total": sum(c.values()),
                        "certified": c["certified"],
                        "denied": c["denied"],
                        "withdrawn": c["withdrawn"],
                    }
                )
            return out

        meta = {
            "totalCases": self.total,
            "firstDecisionDate": self.first_decision,
            "lastDecisionDate": self.last_decision,
            "firstReceivedDate": self.first_received,
            "lastReceivedDate": self.last_received,
            "byStatus": [
                {"status": st, "count": self.by_status[st]}
                for st in ("certified", "denied", "withdrawn")
                if self.by_status[st]
            ],
            "byFiscalYear": rows(self.by_fy, "fiscalYear"),
            "byState": rows(self.by_state, "state"),
        }
        body = json.dumps(meta, sort_keys=True, separators=(",", ":"))
        meta["contentHash"] = hashlib.sha256(body.encode()).hexdigest()
        return meta


# How many of the most recent files to union. Two quarterly files span enough
# determination history to close out every cohort DOL has worked through.
DEFAULT_FILE_COUNT = 2
# Every entity is stored, however small, so a search for a small sponsor finds
# it. Below three decided cases an approval rate is one or two coin flips, so
# MIN_TOTAL_FOR_PAGE (src/lib/entityPayload.ts) decides which entities get a
# page and a sitemap entry, and rates below MIN_DECIDED_FOR_RATE are withheld
# on the page regardless.
ENTITY_FLOOR = 1

MIN_COHORT_SIZE = 30
# Receipt-to-determination outside this range is a data error, not a case.
MAX_PLAUSIBLE_DAYS = 2500
# Determinations a month needs before its median filing month is trustworthy.
MIN_FRONTIER_DECISIONS = 1000


def file_fiscal_year(name: str) -> int:
    """The fiscal year a disclosure filename declares, or 0 if it declares none."""
    m = re.search(r"FY(\d{2,4})", name, re.I)
    if not m:
        return 0
    year = int(m.group(1))
    return year + 2000 if year < 100 else year


def file_sort_key(name: str) -> tuple:
    """Newest-last ordering key: (fiscal year, quarter, form generation).

    The third element is the one that matters and is not obvious. DOL replaced
    the ETA-9089 mid-FY2024 and published BOTH
    `PERM_Disclosure_Data_FY2024_Q4.xlsx` and
    `PERM_Disclosure_Data_New_Form_FY2024_Q4.xlsx`. They tie on year and
    quarter, so without this the two sort in whatever order the page happened
    to list them, and the file that wins a de-duplicated case number would
    vary run to run. New-form sorts later, so when a case appears in both, the
    record from the form DOL currently uses is the one kept.
    """
    q = re.search(r"Q(\d)", name, re.I)
    # A file with no quarter (FY2021, FY2020) covers the whole year, so it
    # sorts after that year's quarters rather than before them.
    quarter = int(q.group(1)) if q else 9
    return (file_fiscal_year(name), quarter, 1 if re.search(r"New_Form", name, re.I) else 0)


def select_files(
    found: dict[str, str],
    limit: int | None = None,
    since_fy: int | None = None,
) -> list[tuple[str, str]]:
    """Choose which discovered files to union, newest first.

    Pure, so the selection can be tested against a real filename list without
    touching DOL.

    `since_fy` is the safe control: it takes every file for every fiscal year at
    or above the floor, so a year published as two files can't be split.
    `limit` (newest N) can split a year (FY2024 is two files), which would
    undercount it plausibly, so it warns.
    """
    ordered = sorted(found.items(), key=lambda kv: file_sort_key(kv[0]), reverse=True)

    if since_fy is not None:
        picked = [(n, u) for n, u in ordered if file_fiscal_year(n) >= since_fy]
        if not picked:
            years = sorted({file_fiscal_year(n) for n in found}, reverse=True)
            raise SystemExit(
                f"FATAL: no disclosure file at or after FY{since_fy}. "
                f"The page lists {years[:8]}."
            )
        return picked

    take = len(ordered) if limit is None else limit
    picked = ordered[:take]
    dropped = ordered[take:]
    if picked and dropped:
        edge = file_fiscal_year(picked[-1][0])
        split = [n for n, _ in dropped if file_fiscal_year(n) == edge]
        if split:
            log(
                f"  WARNING: --files {take} cuts through FY{edge}. Leaving out "
                f"{split}, so FY{edge} will be undercounted. Use --since-fy "
                f"{edge} to take the whole year, or --files {take + len(split)}."
            )
    return picked


def discover_files(limit: int | None, since_fy: int | None = None) -> list[tuple[str, str]]:
    """Return [(filename, absolute_url)] newest-first, from DOL's own page."""
    log(f"Discovering disclosure files from {PERFORMANCE_PAGE}")
    html = fetch(PERFORMANCE_PAGE).decode("utf-8", "replace")

    found: dict[str, str] = {}
    for href in re.findall(r'href="([^"]+)"', html):
        href = href.replace("&amp;", "&")
        name = href.rsplit("/", 1)[-1]
        if not re.match(r"PERM_Disclosure_Data_.*\.xlsx$", name, re.I):
            continue
        url = href if href.startswith("http") else f"https://www.dol.gov{href}"
        found[name] = url

    if not found:
        raise SystemExit(
            "FATAL: no PERM disclosure links on DOL's performance page. The page "
            "layout changed or the fetch was blocked. Refusing to report success."
        )

    picked = select_files(found, limit, since_fy)
    log(f"  found {len(found)} PERM files; taking {len(picked)}")
    for name, _ in picked:
        log(f"    FY{file_fiscal_year(name)}  {name}")
    return picked


def to_iso(raw: str) -> str | None:
    """Excel serial or formatted date -> YYYY-MM-DD. None when unreadable."""
    if not raw:
        return None
    try:
        return (EXCEL_EPOCH + timedelta(days=int(float(raw)))).isoformat()
    except (ValueError, OverflowError):
        pass
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", raw)
    if m:
        return m.group(0)
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})$", raw)
    if m:
        return f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}"
    return None


def histogram(values: list[int]) -> list[int]:
    """Counts per WAGE_BIN_EDGES bin. Linear scan; the lists are short."""
    counts = [0] * len(WAGE_BIN_EDGES)
    for v in values:
        # Walk down from the top so the last edge is the open-ended bin.
        for i in range(len(WAGE_BIN_EDGES) - 1, -1, -1):
            if v >= WAGE_BIN_EDGES[i]:
                counts[i] += 1
                break
    return counts


def percentile(values: list[int], p: float) -> int | None:
    """The p-th percentile by LINEAR INTERPOLATION between closest ranks.

    This is numpy's default `linear` method, and every figure on the site uses
    it: rank `k = (n-1) * p/100`, interpolated between `floor(k)` and `ceil(k)`.
    Not nearest-rank, which can differ by a whole gap between neighbours.

    The result is rounded to a whole unit, a dollar for wages. Python rounds
    halves to even, so `percentile([1,2,3,4], 50)` is 2, not 3; a test asserting
    a hand-computed value has to know.
    """
    if not values:
        return None
    s = sorted(values)
    k = (len(s) - 1) * p / 100
    lo = int(k)
    hi = min(lo + 1, len(s) - 1)
    return round(s[lo] + (s[hi] - s[lo]) * (k - lo))


# DOL's case status service stamps a case DOL typed in by hand with a day and no time: midnight Eastern, in UTC.
# Some stamps end in "Z" or in milliseconds, so only the clock's part is compared.
TYPED_BY_HAND = "substr(submitted_date, 11, 9) IN ('T04:00:00', 'T05:00:00')"


def hand_typed_filing_days(db: Database) -> dict[str, str]:
    """The filing day of each PERM application DOL typed in by hand, by case number.

    An application mailed to DOL counts as filed on its postmark day (over a thousand were mailed while FLAG was closed,
    October 1 to 30, 2025), but the disclosure file prints the day DOL typed it in, up to ten months later, so the middle
    wait of those read as 162 days when it was 309. The case status service keeps the real day (lib_flag_serials.queue_date).
    The stamp marked all 1,131 such cases in the file and none of the other 339,000 filed since June 2023 (Dec 30 2026).
    """
    return {str(n): str(day) for n, day in query_rows(
        db, f"SELECT case_number, filing_date FROM perm_case_status WHERE filing_date IS NOT NULL AND {TYPED_BY_HAND}")}


def empty_totals() -> dict:
    """What parse_file adds every file's rows into."""
    return {
        "cohorts": defaultdict(list),
        "clearance": Counter(),
        "frontier": defaultdict(Counter),
        "byState": defaultdict(lambda: {"certified": 0, "denied": 0, "withdrawn": 0, "days": [], "wages": []}),
        "stateMonths": defaultdict(lambda: [0, 0, 0]),
        "bySoc": defaultdict(lambda: {"certified": 0, "denied": 0, "withdrawn": 0, "days": [], "wages": [], "titles": Counter()}),
        "byEmployer": defaultdict(lambda: {"certified": 0, "denied": 0, "withdrawn": 0, "days": [], "wages": [], "name": ""}),
        "byAttorney": defaultdict(lambda: {"certified": 0, "denied": 0, "withdrawn": 0, "days": [], "wages": [], "name": "", "state": ""}),
        # Denial-risk dimensions. Each holds [decided, denied].
        "riskWage": defaultdict(lambda: [0, 0]),
        "riskYear": defaultdict(lambda: [0, 0]),
        "riskFlags": defaultdict(lambda: [0, 0]),
        "riskEmployed": defaultdict(lambda: [0, 0]),
        "riskByYear": defaultdict(year_counts),
        # Every certified wage, for the national percentile ladder.
        "allWages": [],
        # Certified wages per (partition key, fiscal year), for the salary
        # explorer. Keyed by year so a five-year ingest does not pool a 2022
        # salary with a 2026 one and call the result a market rate; the
        # pooled "all" row is derived from these at the end rather than
        # accumulated separately.
        "wageCells": {
            "occupation": defaultdict(list),
            "state": defaultdict(list),
            "occupationState": defaultdict(list),
        },
        # The audit trail for the outlier policy. Counted, never inferred.
        "wageReasons": Counter(),
    }


def parse_file(
    path: str,
    seen: set[str],
    acc: dict,
    cases: "CaseWriter | None" = None,
    dump_header: bool = False,
    filed: dict[str, str] | None = None,
) -> int:
    """Stream one workbook into `acc`. Returns the count of new cases.

    When `cases` is given, every row that carries a usable outcome is also
    written to it, one JSON line each. That is a superset of the work either
    way, so the case artifact costs one extra `json.dumps` per row and no
    second pass over 1.2 GB of XML.

    `filed` holds the filing days the file gets wrong (hand_typed_filing_days).
    """
    filed = filed or {}
    z = zipfile.ZipFile(path)

    shared = read_shared_strings(z)

    rows = kept = 0
    colmap: dict[int, str] = {}
    with z.open("xl/worksheets/sheet1.xml") as f:
        for _, el in iterparse(f, events=("end",)):
            if el.tag != SPREADSHEET_NS + "row":
                continue
            cells: dict[int, str] = {}
            for c in el.findall(SPREADSHEET_NS + "c"):
                ci = column_index(c.get("r", "A1"))
                if rows > 0 and ci not in colmap:
                    continue
                v = c.find(SPREADSHEET_NS + "v")
                if v is None or v.text is None:
                    val = ""
                elif c.get("t") == "s":
                    i = int(v.text)
                    val = shared[i] if i < len(shared) else ""
                elif c.get("t") == "inlineStr":
                    val = "".join(t.text or "" for t in c.iter(SPREADSHEET_NS + "t"))
                else:
                    val = v.text
                cells[ci] = val
            el.clear()

            rows += 1
            if rows == 1:
                # Resolve every field from the header names, first candidate
                # that exists wins. Indexes drift between fiscal years.
                header = {v.strip().upper(): k for k, v in cells.items() if v}
                for field, names in COLUMN_CANDIDATES.items():
                    for name in names:
                        if name in header:
                            colmap[header[name]] = field
                            break
                resolved = set(colmap.values())
                missing = [f for f in REQUIRED_FIELDS if f not in resolved]
                if missing:
                    raise SystemExit(
                        f"FATAL: {os.path.basename(path)} header resolves none of "
                        f"{missing}. Header was: {sorted(header)[:40]}"
                    )
                absent = [f for f in COLUMN_CANDIDATES if f not in resolved]
                if absent:
                    log(f"    (no column for {absent}; those aggregates degrade)")
                # The multi-year trap, guarded. An older file uses older column
                # names, and a name that doesn't resolve degrades to an empty value:
                # right for a field DOL stopped publishing, wrong for a mapping we got
                # wrong, which would land every case with no state, occupation or wage
                # and dilute every aggregate. No real PERM file lacks all three, so
                # losing all three fails the run and names the file.
                core = {"state", "soc_code", "wage"}
                if not (core & resolved):
                    raise SystemExit(
                        f"FATAL: {os.path.basename(path)} resolved NONE of "
                        f"{sorted(core)}. That is a column-mapping failure, not a "
                        "file without those fields. Run --dump-header on it and add "
                        "the real names to COLUMN_CANDIDATES before trusting this run."
                    )
                if cases is not None:
                    fy_key = str(file_fiscal_year(os.path.basename(path)) or os.path.basename(path))
                    cases.resolved_by_fy[fy_key] = sorted(resolved)
                if dump_header:
                    # The primary source for what a column is really called.
                    # A guessed name degrades to an empty column, which reads
                    # exactly like DOL not publishing the field at all.
                    log(f"    resolved: {sorted((v, k) for k, v in colmap.items())}")
                    log(f"    all {len(header)} header names:")
                    for name in sorted(header):
                        log(f"      {name}")
                    return 0
                continue
            rec = {colmap[ci]: val for ci, val in cells.items()}

            case_no = (rec.get("case") or "").strip()
            if not case_no or case_no in seen:
                continue
            received = filed.get(case_no) or to_iso(rec.get("received", ""))
            decided = to_iso(rec.get("decision", ""))
            if not received or not decided:
                continue

            days = (date.fromisoformat(decided) - date.fromisoformat(received)).days
            if not 0 <= days <= MAX_PLAUSIBLE_DAYS:
                continue

            seen.add(case_no)
            kept += 1
            acc["cohorts"][received[:7]].append(days)
            acc["clearance"][decided[:7]] += 1
            acc["frontier"][decided[:7]][received[:7]] += 1

            # The analytical dimensions. Aggregate-only; no row survives.
            outcome = norm_status(rec.get("status", ""))
            raw_wage = rec.get("wage", "")
            wage, wage_reason = annual_wage_detail(raw_wage, rec.get("wage_unit", ""))
            raw_state = (rec.get("state") or "").strip().upper()
            state = raw_state if raw_state in US_STATES else STATE_NAMES.get(raw_state, "")
            if outcome and state:
                acc["stateMonths"][(state, decided[:7])][("certified", "denied", "withdrawn").index(outcome)] += 1
                st = acc["byState"][state]
                st[outcome] += 1
                st["days"].append(days)
                if wage is not None:
                    st["wages"].append(wage)
            soc = canonical_soc(rec.get("soc_code"))
            soc_name = job_name(rec.get("soc_title"))
            if outcome and soc:
                so = acc["bySoc"][soc]
                so[outcome] += 1
                so["days"].append(days)
                if wage is not None:
                    so["wages"].append(wage)
                if soc_name:
                    so["titles"][soc_name] += 1
            # Denial-risk dimensions. Only DECIDED cases carry a rate, and
            # "denied" is the numerator: withdrawals are neither approvals nor
            # denials, so they stay out of both.
            if outcome in ("certified", "denied"):
                is_denied = 1 if outcome == "denied" else 0
                if wage is not None:
                    band = wage_band(wage)
                    acc["riskWage"][band][0] += 1
                    acc["riskWage"][band][1] += is_denied
                fy = fiscal_year(decided)
                acc["riskYear"][fy][0] += 1
                acc["riskYear"][fy][1] += is_denied
                flags = declared_flags(rec)
                for flag, present in flags:
                    if present:
                        acc["riskFlags"][flag][0] += 1
                        acc["riskFlags"][flag][1] += is_denied
                there = yes_no(rec.get("employed_there"))
                if there:
                    acc["riskEmployed"][there][0] += 1
                    acc["riskEmployed"][there][1] += is_denied
                if outcome == "certified" and wage is not None:
                    acc["allWages"].append(wage)
                count_year(acc, fy, decided, is_denied, state, soc, flags)

            # The salary explorer's raw material. Certified cases only: a
            # denied case's offered wage is what an employer proposed and DOL
            # rejected, which is not what the job pays, and pooling the two
            # would answer a different question than the one the page asks.
            if outcome == "certified" and str(raw_wage).strip():
                acc["wageReasons"][wage_reason] += 1
                if wage is not None:
                    fy = fiscal_year(decided)
                    cells = acc["wageCells"]
                    if soc:
                        cells["occupation"][(soc, fy)].append(wage)
                    if state:
                        cells["state"][(state, fy)].append(wage)
                    if soc and state:
                        cells["occupationState"][(f"{soc}|{state}", fy)].append(wage)

            # An email address in a name's field names nobody (lib_address_names.py).
            attorney = (printed_firm(" ".join((rec.get("attorney") or "").split())) or "")[:80]
            if outcome and attorney and attorney.lower() not in ("n/a", "na", "none"):
                at = acc["byAttorney"][attorney.upper()]
                at[outcome] += 1
                at["days"].append(days)
                if wage is not None:
                    at["wages"].append(wage)
                if not at["name"]:
                    at["name"] = attorney
                if not at["state"]:
                    ast = (rec.get("attorney_state") or "").strip().upper()
                    at["state"] = ast if ast in US_STATES else STATE_NAMES.get(ast, "")

            employer = (printed_employer(" ".join((rec.get("employer") or "").split())) or "")[:80]
            if outcome and employer:
                em = acc["byEmployer"][employer.upper()]
                em[outcome] += 1
                em["days"].append(days)
                if wage is not None:
                    em["wages"].append(wage)
                if not em["name"]:
                    em["name"] = employer

            # The case-level row. Gated on `outcome` so the browser's corpus is
            # exactly the population every rate on the site is computed over: a
            # row DOL gave no readable status is in no facet and must not be in
            # the table either, or the header count and the pages disagree.
            #
            # Truncations match the aggregates field for field (80 chars for
            # names and titles), and the SOC code is spelled the one way
            # (lib_soc.canonical_soc), or a row wouldn't match the occupation
            # entity it is supposed to slice by.
            if cases is not None and outcome:
                cases.write(
                    {
                        "caseNumber": case_no,
                        "status": outcome,
                        "receivedDate": received,
                        "decisionDate": decided,
                        "days": days,
                        "fiscalYear": fiscal_year(decided),
                        "employerName": employer,
                        "state": state,
                        "jobTitle": " ".join((rec.get("job_title") or "").split())[:80],
                        "socCode": soc,
                        "socTitle": " ".join((rec.get("soc_title") or "").split())[:80],
                        "attorneyName": attorney,
                        "wage": wage,
                        "naics": normalize_naics(rec.get("naics")),
                        "worksiteCity": " ".join((rec.get("worksite_city") or "").split())[:60] or None,
                        "pwdNumber": pwd_number(rec.get("pwd_number")),
                        "empPayroll": payroll_of(rec.get("emp_payroll")),
                        "empYear": whole_in(rec.get("emp_year"), YEAR_MIN, int(decided[:4]) if decided else None),
                        "layoff": yes_no(rec.get("layoff")),
                        **worker_fields(rec),
                        **recruitment_fields(rec, to_iso),
                    }
                )

    log(f"  {os.path.basename(path)}: {rows - 1:,} sheet rows, {kept:,} new cases")
    return kept


def build_wage_stats(acc: dict, files: list[tuple[str, str]]) -> dict:
    """Percentile and histogram cells for the salary explorer.

    Three partitions - occupation, state, and occupation-by-state - each
    emitted PER FISCAL YEAR and once more pooled as `"all"`. Per-year matters
    once the ingest reaches back five years: pooling 2022 and 2026 salaries
    into one median reports a number that was never the market rate in any
    year of it.

    ## How many rows this can produce

    For any single partition, a cell needs F values to be published and every
    case lands in exactly one cell, so the cells clearing the floor number at
    most N/F. That is arithmetic, not an estimate. At N = 259,489:

        occupation    F=50   <= 5,189 cells   (really ~800, one per SOC)
        state         F=50   <= 5,189 cells   (really ~55)
        occ x state   F=100  <= 2,594 cells

    Per-year rows are bounded the same way in aggregate, because a case is in
    exactly one year, so the year-split rows total no more than the pooled
    ones. Worst case is therefore about 26,000 rows and realistically a
    fraction of that: fine for a table, and too many for the aggregate
    document, which is why they are written to their own file (--wages-out).
    """
    reasons = acc["wageReasons"]
    considered = sum(reasons.values())
    kept = reasons.get("ok", 0)
    policy = {
        "rule": WAGE_POLICY,
        "min": WAGE_MIN,
        "max": WAGE_MAX,
        "considered": considered,
        "kept": kept,
        "excluded": considered - kept,
        # A list of {reason, count}, so it renders in a stable order. "ok" is
        # deliberately not in it: summing a list called `excludedByReason`
        # must give `excluded`. The kept count has its own field.
        "excludedByReason": [
            {"reason": r, "count": n}
            for r, n in sorted(reasons.items())
            if r != "ok"
        ],
        "population": "certified cases with a published wage",
        "percentileMethod": "linear-interpolation",
    }

    rows: list[dict] = []
    for kind, cells in acc["wageCells"].items():
        floor = WAGE_PAIR_FLOOR if kind == "occupationState" else WAGE_STAT_FLOOR
        pooled: dict[str, list[int]] = defaultdict(list)
        for (key, fy), values in cells.items():
            pooled[key].extend(values)
            if len(values) >= floor:
                rows.append(wage_row(kind, key, fy, values, acc))
        for key, values in pooled.items():
            if len(values) >= floor:
                rows.append(wage_row(kind, key, "all", values, acc))

    rows.sort(key=lambda r: (r["kind"], r["fiscalYear"], -r["count"]))
    payload = {
        "sourceFiles": [name for name, _ in files],
        "fiscalYears": sorted({r["fiscalYear"] for r in rows if r["fiscalYear"] != "all"}),
        "cells": len(rows),
        "binEdges": WAGE_BIN_EDGES,
        "floors": {"single": WAGE_STAT_FLOOR, "pair": WAGE_PAIR_FLOOR},
        "policy": policy,
        "rows": rows,
    }
    body = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    payload["contentHash"] = hashlib.sha256(body.encode()).hexdigest()
    return payload


def wage_row(kind: str, key: str, fy: str, values: list[int], acc: dict) -> dict:
    """One published cell. Percentiles by the convention `percentile` states."""
    code, state = ("", "")
    if kind == "occupation":
        code = key
    elif kind == "state":
        state = key
    else:
        code, state = key.split("|", 1)
    ps = {p: percentile(values, p) for p in (5, 10, 25, 50, 75, 90, 95)}
    if any(v is None for v in ps.values()):
        raise SystemExit(
            f"FATAL: {kind}/{key}/{fy} has {len(values)} values but a percentile "
            "came back None. A published cell must never carry a null percentile."
        )
    return {
        "kind": kind,
        "key": key,
        "socCode": code,
        "socTitle": most_filed(acc["bySoc"][code]["titles"]) if code else "",
        "state": state,
        "fiscalYear": fy,
        "count": len(values),
        "p5": ps[5],
        "p10": ps[10],
        "p25": ps[25],
        "p50": ps[50],
        "p75": ps[75],
        "p90": ps[90],
        "p95": ps[95],
        "mean": round(sum(values) / len(values)),
        "histogram": histogram(values),
    }


def build_payload(files: list[tuple[str, str]], acc: dict, unique: int) -> dict:
    cohorts = [
        {
            "cohortMonth": month,
            "decided": len(days),
            "p25": percentile(days, 25),
            "p50": percentile(days, 50),
            "p75": percentile(days, 75),
            "p90": percentile(days, 90),
        }
        for month, days in sorted(acc["cohorts"].items())
        if len(days) >= MIN_COHORT_SIZE
    ]

    # Reconstruct the frontier DOL does not publish: for each month of
    # determinations, the filing month at the median of those determinations.
    frontier = []
    for decision_month, counter in sorted(acc["frontier"].items()):
        total = sum(counter.values())
        # A partial month at a file boundary produces a median from a handful of
        # cases: October 2025 held 21 decisions and its median filing month
        # jumped five months and back. Too few cases to locate a median is not a
        # data point, it is noise that would corrupt the measured rate.
        if total < MIN_FRONTIER_DECISIONS:
            continue
        running = 0
        for filing_month in sorted(counter):
            running += counter[filing_month]
            if running >= total / 2:
                frontier.append(
                    {
                        "decisionMonth": decision_month,
                        "medianFilingMonth": filing_month,
                        "decisions": total,
                    }
                )
                break

    def tot(d: dict) -> int:
        return d["certified"] + d["denied"] + d["withdrawn"]

    by_state = [
        {
            "state": st,
            "total": tot(d),
            "certified": d["certified"],
            "denied": d["denied"],
            "withdrawn": d["withdrawn"],
            "medianDays": percentile(d["days"], 50),
            "medianAnnualWage": percentile(d["wages"], 50),
        }
        for st, d in sorted(acc["byState"].items())
        if tot(d) >= 25  # a state with a handful of rows is noise, not a rate
    ]

    top_socs = [
        {
            "code": code,
            "title": most_filed(d["titles"]) or code,
            "total": tot(d),
            "certified": d["certified"],
            "denied": d["denied"],
            "medianDays": percentile(d["days"], 50),
            "medianAnnualWage": percentile(d["wages"], 50),
        }
        for code, d in sorted(
            acc["bySoc"].items(), key=lambda kv: -tot(kv[1])
        )
        if tot(d) >= ENTITY_FLOOR
    ]

    # Every employer that clears the floor, not a top-N. A page for a
    # one-case filer is noise -- a 100% approval rate over a single decision
    # is not a rate -- so ENTITY_FLOOR is the smallest N where the numbers
    # mean anything, and everything below it still counts toward the
    # national totals, it just does not get its own row.
    employer_aliases: dict[str, str] = {}
    attorney_aliases: dict[str, str] = {}
    def employer_row(d: dict) -> dict | None:
        if tot(d) < ENTITY_FLOOR:
            return None
        return {
            "name": d["name"],
            "total": tot(d),
            "certified": d["certified"],
            "denied": d["denied"],
            "medianDays": percentile(d["days"], 50),
            "medianAnnualWage": percentile(d.get("wages", []), 50),
        }

    merged_employers = merge_entities(acc["byEmployer"], lambda x: x["name"], "employer", employer_aliases)
    top_employers = [row for d in sorted(merged_employers, key=lambda d: -tot(d)) if (row := employer_row(d))]
    apart_aliases: dict[str, str] = {}
    apart = merge_entities(acc["byEmployer"], lambda x: x["name"], "employer", apart_aliases, trade=False)
    employer_trade_joins = trade_joins(merged_employers, apart, apart_aliases, employer_row)

    top_attorneys = [
        {
            "name": d["name"],
            "state": d["state"],
            "total": tot(d),
            "certified": d["certified"],
            "denied": d["denied"],
            "medianDays": percentile(d["days"], 50),
            "medianAnnualWage": percentile(d.get("wages", []), 50),
        }
        for d in sorted(
            merge_entities(acc["byAttorney"], lambda x: x["name"], "attorney", attorney_aliases),
            key=lambda d: -tot(d),
        )
        if tot(d) >= ENTITY_FLOOR
    ]

    # The national wage ladder over certified cases. A lone median hides the
    # spread that makes a wage figure usable; the percentiles are the product.
    wages = acc["allWages"]
    wage_ladder = (
        {
            "count": len(wages),
            "p10": percentile(wages, 10),
            "p25": percentile(wages, 25),
            "p50": percentile(wages, 50),
            "p75": percentile(wages, 75),
            "p90": percentile(wages, 90),
        }
        if len(wages) >= 1000
        else None
    )

    def rate_rows(bucket: dict, order: list[str] | None = None) -> list[dict]:
        keys = order or sorted(bucket)
        out = []
        for k in keys:
            if k not in bucket:
                continue
            decided, denied = bucket[k]
            if decided < 100:  # too few decisions to carry a rate
                continue
            out.append(
                {
                    "bucket": k,
                    "decided": decided,
                    "denied": denied,
                    "denialRate": denial_rate_pct(denied, decided),
                }
            )
        return out

    risk = {
        "byWage": rate_rows(acc["riskWage"], [label for _, label in WAGE_BANDS]),
        "byYear": rate_rows(acc["riskYear"]),
        "byFlag": rate_rows(acc["riskFlags"], RISK_FLAGS),
        # Not a hazard but a split of nearly every case: the worker already works there (Y), or doesn't yet (N).
        "byEmployed": rate_rows(acc["riskEmployed"], ["Y", "N"]),
    }
    # The baseline every rate is read against: denials over decided cases.
    decided_total = sum(v[0] for v in acc["riskYear"].values())
    denied_total = sum(v[1] for v in acc["riskYear"].values())
    risk["baseline"] = {
        "decided": decided_total,
        "denied": denied_total,
        "denialRate": denial_rate_pct(denied_total, decided_total) if decided_total else 0.0,
    }

    payload = {
        "sourceFiles": [name for name, _ in files],
        "uniqueCases": unique,
        "cohorts": cohorts,
        "clearanceByMonth": [
            {"month": m, "decisions": n} for m, n in sorted(acc["clearance"].items())
        ],
        "frontierHistory": frontier,
        "byState": by_state,
        "topAttorneys": top_attorneys,
        "wageLadder": wage_ladder,
        "risk": risk,
        "topOccupations": top_socs,
        "topEmployers": top_employers,
        # A spelling's key -> the key it merged under, per kind (db_migrate*.py).
        "keyAliases": {"employer": employer_aliases, "attorney": attorney_aliases},
        "tradeJoins": employer_trade_joins,
    }
    body = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    payload["contentHash"] = hashlib.sha256(body.encode()).hexdigest()
    return payload


#: How many of the most-filed occupations keep their years: the head the site's ranking reads (STATS_ENTITY_HEAD).
YEAR_JOBS = 250
RISK_FLAGS = ["layoff", "ownership", "familyTie", "partTime"]


def declared_flags(rec: dict) -> tuple[tuple[str, bool], ...]:
    """Each of RISK_FLAGS as one filing's form answers it. A blank is unknown, and unknown is never counted as a yes."""
    return (
        ("layoff", yes(rec.get("layoff"))),
        ("ownership", yes(rec.get("ownership"))),
        ("familyTie", yes(rec.get("family_tie"))),
        ("partTime", no(rec.get("fulltime"))),
    )


#: A rate from fewer decisions than this is left out, pooled and by year alike.
RISK_MIN = 100


def year_counts() -> dict:
    """One fiscal year's decided cases: the flags' [decided, denied], and [certified, denied] a state and a job."""
    return {"flags": defaultdict(lambda: [0, 0]), "states": defaultdict(lambda: [0, 0]),
            "jobs": defaultdict(lambda: [0, 0]), "decided": 0, "denied": 0, "last": ""}


def count_year(acc: dict, fy: str, decided: str, is_denied: int, state: str, soc: str, flags) -> None:
    """Add one certified or denied case to its fiscal year, in the pass that adds it to the pooled cuts."""
    y = acc["riskByYear"][fy]
    y["decided"] += 1
    y["denied"] += is_denied
    y["last"] = max(y["last"], decided[:10])
    for flag, present in flags:
        if present:
            y["flags"][flag][0] += 1
            y["flags"][flag][1] += is_denied
    if state:
        y["states"][state][is_denied] += 1
    if soc:
        y["jobs"][soc][is_denied] += 1


def denial_years(acc: dict, jobs: list[str]) -> dict:
    """perm_docs['denial_years']: the pooled cuts again for each fiscal year with enough decisions to carry a rate.
    A year whose decisions stop before its last week of September is unfinished, and says so."""
    out = {}
    for fy, y in sorted(acc["riskByYear"].items()):
        if y["decided"] < RISK_MIN:
            continue
        rated = [{"bucket": k, "decided": d, "denied": n, "denialRate": denial_rate_pct(n, d)}
                 for k in RISK_FLAGS for d, n in [y["flags"].get(k, [0, 0])] if d >= RISK_MIN]
        out[fy] = {
            "baseline": {"decided": y["decided"], "denied": y["denied"],
                         "denialRate": denial_rate_pct(y["denied"], y["decided"])},
            "byFlag": rated,
            "finished": y["last"] >= f"{fy}-09-24",
            "through": y["last"],
            "states": {s: v for s, v in sorted(y["states"].items())},
            "jobs": {c: y["jobs"][c] for c in jobs if c in y["jobs"]},
        }
    return {"years": out}


def state_months(acc: dict, since_fy: int) -> dict:
    """Outcomes per state per decision month, `[certified, denied, withdrawn]`, from the first month this run's files
    cover whole: October before `since_fy`. An earlier month in these files is only a stray row of it, never a count."""
    first = f"{since_fy - 1}-10"
    states: dict[str, dict[str, list[int]]] = {}
    for (state, month), counts in sorted(acc["stateMonths"].items()):
        if month >= first:
            states.setdefault(state, {})[month] = counts
    months = [m for by_month in states.values() for m in by_month]
    return {"from": first, "to": max(months, default=first), "states": states}


def merge_state_months(prior: dict | None, new: dict) -> dict:
    """The stored counts after a run: every month the run read is replaced for every state, and every other month is
    kept, so a run over fewer years, or one missing the newest file, never erases or shortens what it didn't read.
    `usual` names the months this run's own figures cover."""
    read = {month for by_month in new["states"].values() for month in by_month}
    states: dict[str, dict] = {}
    for state, by_month in ((prior or {}).get("states") or {}).items():
        states[state] = {m: c for m, c in by_month.items() if m not in read}
    for state, by_month in new["states"].items():
        states.setdefault(state, {}).update(by_month)
    return {"usual": {"from": new["from"], "to": new["to"]},
            "states": {state: dict(sorted(by_month.items())) for state, by_month in sorted(states.items()) if by_month}}


def self_test() -> int:
    """Assert the numeric conventions against hand-computed values.

    These exist because "close enough" percentiles disagree at small n in ways
    nobody notices until a published number looks wrong, and because there is
    no pytest in this repo to put them in. Run in CI with one line:

        python3 scripts/ingest_perm_disclosure.py --self-test
    """
    checks: list[tuple[str, object, object]] = []

    def eq(label, got, want):
        checks.append((label, got, want))

    # --- percentiles: LINEAR INTERPOLATION between closest ranks -----------
    # k = (n-1) * p/100, then interpolate between floor(k) and ceil(k).
    # Nearest-rank would return an observed value and disagrees on the first
    # two of these, which is exactly why the convention is written down.
    eq("p50 of [1,2,3,4] -> 2.5, halves round to even", percentile([1, 2, 3, 4], 50), 2)
    eq("p25 of [1,2,3,4] -> 1.75", percentile([1, 2, 3, 4], 25), 2)
    eq("p75 of [1,2,3,4] -> 3.25", percentile([1, 2, 3, 4], 75), 3)
    eq("p50 of [10..50] -> exact middle", percentile([10, 20, 30, 40, 50], 50), 30)
    eq("p10 of [10..50] -> 10 + 10*0.4", percentile([10, 20, 30, 40, 50], 10), 14)
    eq("p90 of [10..50] -> 50 - 10*0.4", percentile([10, 20, 30, 40, 50], 90), 46)
    eq("a single value is every percentile of itself", percentile([100], 90), 100)
    eq("no values -> None, never 0", percentile([], 50), None)
    eq("unsorted input is sorted first", percentile([50, 10, 30, 20, 40], 50), 30)

    # --- histogram: lower-bound edges, last bin open-ended -----------------
    probe = [0, 39_999, 40_000, 99_999, 100_000, 499_999, 500_000, 2_000_000]
    h = histogram(probe)
    eq("every value lands in exactly one bin", sum(h), len(probe))
    eq("bin count matches the declared edges", len(h), len(WAGE_BIN_EDGES))
    eq("39,999 sits below the 40k edge", h[0], 2)
    eq("40,000 sits on the 40k edge", h[1], 1)
    eq("the top bin is open-ended", h[-1], 2)
    eq("an empty series is all zeroes, not an error", sum(histogram([])), 0)

    # --- wage annualisation and the outlier policy ------------------------
    eq("hourly annualises at 2080", annual_wage_detail("50.00", "Hour")[0], 104_000)
    eq("weekly annualises at 52", annual_wage_detail("2000", "Week")[0], 104_000)
    eq("bi-weekly annualises at 26", annual_wage_detail("4000", "Bi-Weekly")[0], 104_000)
    eq("monthly annualises at 12", annual_wage_detail("8666.67", "Month")[0], 104_000)
    eq("yearly passes through", annual_wage_detail("104000", "Year")[0], 104_000)
    eq("dollar signs and commas are stripped", annual_wage_detail("$104,000.00", "Year")[0], 104_000)
    # An hourly rate entered with unit Year must be excluded, and say why.
    eq("an hourly rate typed as annual is refused", annual_wage_detail("30.00", "Year"), (None, "below-band"))
    eq("an absurd figure is refused", annual_wage_detail("4500000", "Year"), (None, "above-band"))
    eq("an unknown unit is refused", annual_wage_detail("95000", "Fortnight"), (None, "unknown-unit"))
    eq("a non-number is refused", annual_wage_detail("n/a", "Year"), (None, "unparseable"))
    eq("the band edges are inclusive", annual_wage_detail(str(WAGE_MIN), "Year")[0], WAGE_MIN)
    eq("the upper band edge is inclusive", annual_wage_detail(str(WAGE_MAX), "Year")[0], WAGE_MAX)

    # --- fiscal years ------------------------------------------------------
    eq("October starts the next fiscal year", fiscal_year("2025-10-01"), "2026")
    eq("September ends the current one", fiscal_year("2025-09-30"), "2025")
    eq("FY parsed from a quarterly filename", file_fiscal_year("PERM_Disclosure_Data_FY2024_Q4.xlsx"), 2024)
    eq("FY parsed from the new-form filename", file_fiscal_year("PERM_Disclosure_Data_New_Form_FY2024_Q4.xlsx"), 2024)
    eq("a two-digit FY is 2000-based", file_fiscal_year("PERM_Disclosure_Data_FY17.xlsx"), 2017)
    eq("a filename with no FY is 0, not a guess", file_fiscal_year("PERM_Disclosure_Data.xlsx"), 0)

    # --- file selection: the FY2024 pair must never be split --------------
    pair = {
        "PERM_Disclosure_Data_FY2026_Q3.xlsx": "u",
        "PERM_Disclosure_Data_FY2025_Q4.xlsx": "u",
        "PERM_Disclosure_Data_New_Form_FY2024_Q4.xlsx": "u",
        "PERM_Disclosure_Data_FY2024_Q4.xlsx": "u",
        "PERM_Disclosure_Data_FY2023_Q4.xlsx": "u",
    }
    picked = [n for n, _ in select_files(pair, since_fy=2024)]
    fy24 = [n for n in picked if file_fiscal_year(n) == 2024]
    eq("--since-fy takes both FY2024 files", len(fy24), 2)
    # Within FY2024 the new form must be parsed FIRST, because de-duplication
    # is first-wins on case number and the current form is the record to keep.
    eq("the new form sorts ahead of the old one", "New_Form" in fy24[0], True)
    eq("the old form is still taken, just second", "New_Form" in fy24[1], False)
    eq("--files 2 is unchanged", len(select_files(pair, limit=2)), 2)

    failed = [(l, g, w) for l, g, w in checks if g != w]
    # Counts before the verdict: a self-test that asserted nothing must be
    # loud rather than print a clean pass.
    log(f"self-test: {len(checks)} assertions")
    if not checks:
        raise SystemExit("FATAL: the self-test asserted nothing.")
    for label, got, want in failed:
        log(f"  FAIL  {label}: got {got!r}, want {want!r}")
    if failed:
        raise SystemExit(f"FATAL: {len(failed)} of {len(checks)} assertions failed.")
    log("self-test: all passed")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--files",
        type=int,
        default=None,
        help=(
            "Union the newest N disclosure files. Can split a fiscal year that "
            "DOL published as two files (FY2024 is two), so it warns when it "
            "does. Prefer --since-fy."
        ),
    )
    ap.add_argument(
        "--since-fy",
        type=int,
        default=None,
        help=(
            "Union every file for fiscal year N and later. The safe multi-year "
            "control: a year published as two files can never be split."
        ),
    )
    ap.add_argument("--out", help="Write the aggregate payload here")
    ap.add_argument("--local", nargs="*", help="Parse these local files instead of downloading")
    ap.add_argument(
        "--cases-out",
        help=(
            "Also write one gzipped JSON line per decided case here, plus a "
            "sibling <path>.meta.json holding the coverage statement and the "
            "exact facet counts. Kept out of --out, which stays small."
        ),
    )
    ap.add_argument(
        "--wages-out",
        help=(
            "Also write the salary-explorer percentile cells here as JSON. "
            "Kept out of --out because the cell list runs to thousands of rows."
        ),
    )
    ap.add_argument(
        "--self-test",
        action="store_true",
        help="Assert the percentile, histogram, wage and file-selection conventions, then stop.",
    )
    ap.add_argument(
        "--dump-header",
        action="store_true",
        help="Print the first file's resolved and raw column names, then stop.",
    )
    args = ap.parse_args()
    if args.self_test:
        return self_test()
    if not args.out and not args.dump_header:
        ap.error("--out is required unless --dump-header is given")
    if args.files is not None and args.since_fy is not None:
        ap.error("--files and --since-fy pick files two different ways; give one")
    # Neither given keeps the historical behaviour, so an existing caller that
    # passes nothing gets exactly what it got before.
    if args.files is None and args.since_fy is None:
        args.files = DEFAULT_FILE_COUNT

    # Read before the files, so a run that can't reach the database stops before the downloads.
    db = None if args.dump_header else Database()
    filed = hand_typed_filing_days(db) if db else {}
    log(f"{len(filed):,} applications DOL typed in by hand take their filing day from its case status service")

    if args.local:
        files = [(os.path.basename(p), p) for p in args.local]
        log(f"Using {len(files)} local file(s)")
    else:
        files = discover_files(args.files, args.since_fy)

    acc = empty_totals()
    seen: set[str] = set()
    cases = CaseWriter(args.cases_out) if args.cases_out else None

    with tempfile.TemporaryDirectory() as tmp:
        for name, url in files:
            if args.local:
                path = url
            else:
                path = os.path.join(tmp, name)
                log(f"Downloading {name}")
                data = fetch(url, referer=PERFORMANCE_PAGE)
                if not data.startswith(b"PK"):
                    raise SystemExit(
                        f"FATAL: {name} is not a workbook ({len(data):,} bytes). "
                        "DOL served an error page. Refusing to report success."
                    )
                with open(path, "wb") as fh:
                    fh.write(data)
                log(f"  {len(data) / 1e6:.1f} MB")
            parse_file(path, seen, acc, cases, args.dump_header, filed)
            if args.dump_header:
                return 0

    payload = build_payload(files, acc, len(seen))
    payload["denialYears"] = denial_years(acc, [r["code"] for r in payload["topOccupations"][:YEAR_JOBS]])
    # Only a run that takes whole fiscal years knows which months it read whole.
    if args.since_fy is not None:
        payload["stateMonths"] = state_months(acc, args.since_fy)

    if args.wages_out:
        wages = build_wage_stats(acc, files)
        with open(args.wages_out, "w") as fh:
            json.dump(wages, fh, separators=(",", ":"))
        pol = wages["policy"]
        by_kind = Counter(r["kind"] for r in wages["rows"])
        log("")
        log(f"wage cells        {len(wages['rows']):,}")
        for kind in ("occupation", "state", "occupationState"):
            log(f"  {kind:16s} {by_kind.get(kind, 0):,}")
        log(f"wages considered  {pol['considered']:,} (certified, with a published wage)")
        log(f"  kept            {pol['kept']:,}")
        log(f"  excluded        {pol['excluded']:,}  {pol['excludedByReason']}")
        log(f"wrote {args.wages_out} ({os.path.getsize(args.wages_out) / 1e6:.2f} MB)")
        # Same rule as everywhere else here: a run that inspected nothing must
        # be loud rather than quietly publish an empty salary explorer.
        if not wages["rows"]:
            raise SystemExit(
                "FATAL: --wages-out produced no cells. Either no wage column "
                "resolved or every value was excluded. Refusing to report success."
            )

    if cases is not None:
        meta = cases.close()
        meta["sourceFiles"] = [name for name, _ in files]
        # Resolved columns are keyed "<fy>::<column>" so the generic drift
        # check ("resolved last time and not now") works per fiscal year.
        cases.guard.resolved = [
            f"{fy}::{col}" for fy, cols in sorted(cases.resolved_by_fy.items()) for col in cols
        ]
        meta["fingerprint"] = cases.guard.to_doc()
        meta_path = args.cases_out + ".meta.json"
        with open(meta_path, "w") as fh:
            json.dump(meta, fh, separators=(",", ":"))
        size = os.path.getsize(args.cases_out) / 1e6
        log("")
        log(f"case rows         {meta['totalCases']:,}")
        log(f"  by status       {meta['byStatus']}")
        log(f"  decisions from  {meta['firstDecisionDate']} to {meta['lastDecisionDate']}")
        log(f"  states          {len(meta['byState'])}")
        log(f"  fiscal years    {[r['fiscalYear'] for r in meta['byFiscalYear']]}")
        log(f"wrote {args.cases_out} ({size:.1f} MB gzipped)")
        log(f"wrote {meta_path}")
        # A run that wrote the file and no rows is a broken run, not an empty
        # quarter, and must fail before a loader replaces good rows with none.
        if meta["totalCases"] == 0:
            raise SystemExit("FATAL: --cases-out wrote no rows. Refusing to report success.")

    # Counts before the verdict. A run that inspected nothing must be loud, not
    # a clean zero.
    log("")
    log(f"unique cases      {payload['uniqueCases']:,}")
    log(f"cohorts           {len(payload['cohorts'])}")
    log(f"clearance months  {len(payload['clearanceByMonth'])}")
    log(f"frontier points   {len(payload['frontierHistory'])}")
    if not payload["cohorts"] or not payload["frontierHistory"]:
        raise SystemExit("FATAL: parsed no usable cohorts. Refusing to write.")

    with open(args.out, "w") as fh:
        json.dump(payload, fh, separators=(",", ":"))
    log(f"wrote {args.out} ({os.path.getsize(args.out) / 1024:.1f} KB)")

    # This run's own freshness row, which the site's provenance lines render
    # and the health check alerts on; a row no run refreshes would freeze and
    # end in a false alarm.
    stamp_freshness(db, "perm-cases",
                    as_of=str(db.scalar("SELECT max(decision_date) FROM perm_cases"))[:10],
                    source="DOL quarterly disclosure files (flag.dol.gov)", cadence="Quarterly",
                    note=f"{len(seen):,} decided cases", max_age_days=FRESHNESS_MAX_AGE_DAYS)

    return 0


if __name__ == "__main__":
    sys.exit(main())
