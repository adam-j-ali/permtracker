"""The years of layoff notices a state has finished, read once.

ingest_warn.py reads each state's current file on a schedule. California's and
New York's current files hold only the newest months (California's starts with
July 2026, New York's dashboard with 2026), and the earlier years are printed
elsewhere:

* California posts one PDF a year on its WARN page, each July to June, back to
  July 2014. The addresses are read from that page.
* New York prints 2023, 2024 and January to March 2025 as three web lists
  (company, region, the day posted, the notice's day; no count of workers).
  April to December 2025 is in neither a list nor a download.

`python3 scripts/ingest_warn.py --state ca --history` (or `ny`) loads them, once;
a schedule never runs it. The rows go through the same `notice()`,
`assign_ids()`, employer matching and write as every other notice, and notices
from before `warn_states.SINCE` are left out, as for every other state. A notice
the current file also holds is never stored twice (`doubles`).
"""
from __future__ import annotations

import re
import urllib.parse

from lib_warn import (
    clean, finish, first_date, get, get_text, links, notice, parse_date, parse_int, pause, pdf_tables, tables,
)
from warn_states import SINCE

# The states whose current file holds only the newest months: their earlier years are here or nowhere, whole from these
# days. New York's 2023 list also prints a few notices dated 2022, so its first notice isn't where the list starts.
WHOLE_FROM = {"CA": SINCE, "NY": "2023-01-01"}
# New York's April to December 2025: in neither a list nor a download.
NY_MISSING = ("2025-04-01", "2025-12-31")
# Seconds between two files from edd.ca.gov.
CA_PDF_PAUSE_S = 10
CA_PDF_LINK = re.compile(r"/warn/[^/]*warn-?report[^/]*\.pdf$", re.I)

# The dashboard New York's current file is read from: every row it gives carries this address.
NY_PAGE = "https://dol.ny.gov/warn-dashboard"
NY_LIST_PAGES = (
    "https://dol.ny.gov/2023-warn-notices",
    "https://dol.ny.gov/2024-warn-notices",
    "https://dol.ny.gov/legacy-warn-notices",
)


def _day(v) -> str | None:
    """A PDF cell's date; some years print the digits spaced apart ("0 3 / 2 5 / 2 0 16")."""
    return parse_date(re.sub(r"\s", "", str(v or "")))


def _ca_columns(header: list) -> dict[str, int]:
    names = [clean(c).lower() for c in header]

    def find(*needles: str) -> int | None:
        return next((i for i, h in enumerate(names) if all(n in h for n in needles)), None)

    cols = {"notice": find("notice", "date"), "effective": find("effective"), "company": find("company"),
            "county": find("county"), "city": find("city"), "employees": find("employees"),
            "kind": find("layoff"), "address": find("address")}
    if cols["notice"] is None or cols["company"] is None:
        raise ValueError(f"company or notice-date column missing; header={names}")
    return {k: v for k, v in cols.items() if v is not None}


def parse_california_tables(found: list[list[list]], source_url: str) -> list[dict]:
    """One year's PDF as pdfplumber's tables, page by page, to rows without ids.

    Only the first page prints the header; every later page carries the same
    columns. The summary table at the end has a different width, and a row
    whose first cell is not a date is its own heading.
    """
    cols: dict[str, int] | None = None
    width = 0
    out: list[dict] = []
    for table in found:
        for r in table:
            if cols is None:
                if any("company" in clean(c).lower() for c in r):
                    cols, width = _ca_columns(r), len(r)
                continue
            if len(r) != width:
                continue
            date = _day(r[cols["notice"]])
            if not date:
                continue
            at = lambda key: clean(r[cols[key]]) if key in cols else ""  # noqa: E731
            out.append(notice(
                "CA", date, at("company"), source_url=source_url, effective_date=_day(at("effective")),
                kind=at("kind"), employees=parse_int(at("employees")), county=at("county"),
                site=at("address") or at("city"), extra=at("address") or at("city"),
            ))
    if cols is None:
        raise ValueError("no header row naming a company column")
    return out


def load_california(from_file: str | None = None) -> list[dict]:
    """Every finished year's PDF, oldest address last, discovered on the WARN page."""
    from ingest_warn import CA_PAGE

    if from_file:
        return finish(parse_california_tables(pdf_tables(open(from_file, "rb").read()), CA_PAGE), SINCE)
    found = [u for u, _ in links(get_text(CA_PAGE), CA_PAGE) if CA_PDF_LINK.search(urllib.parse.unquote(u))]
    # A year that ended before SINCE's first July holds nothing to keep.
    first = int(SINCE[:4])
    wanted = [u for u in dict.fromkeys(found) if _ends_in(u) >= first]
    if not wanted:
        raise ValueError(f"no yearly PDF found on {CA_PAGE}")
    out: list[dict] = []
    for url in wanted:
        pause(CA_PDF_PAUSE_S)
        out.extend(parse_california_tables(pdf_tables(get(url, referer=CA_PAGE)), url))
    return finish(out, SINCE)


def _ends_in(url: str) -> int:
    """The calendar year a yearly PDF's name ends in ("...-to-06-30-2025", "...-to-6-30-26")."""
    m = re.search(r"-(\d{4}|\d{2})\.pdf$", url)
    if not m:
        raise ValueError(f"a yearly PDF whose name ends in no year: {url}")
    year = int(m[1])
    return year if year > 99 else 2000 + year


def parse_new_york_list(page_html: str, page_url: str) -> list[dict]:
    """One year's list: Company Name, Region, Date Posted, Notice Dated. New York prints no worker count, so none."""
    out: list[dict] = []
    for table in tables(page_html):
        if not table or [clean(c.text).lower() for c in table[0]][:4] != ["company name", "region", "date posted", "notice dated"]:
            continue
        for row in table[1:]:
            if len(row) < 4:
                continue
            company, region = clean(row[0].text), clean(row[1].text)
            # "7/9/2024 (Amended 10/28/2024)": the notice is dated by its first day.
            day = first_date(row[3].text)
            if not company or not day:
                continue
            href = urllib.parse.urljoin(page_url, row[0].links[0]) if row[0].links else page_url
            # The region is where the list puts a notice; it prints no address.
            out.append(notice("NY", day, company, source_url=href, county=region, extra=f"{row[2].text}|{href}"))
    if not out:
        raise ValueError(f"no notice table on {page_url}")
    return out


def load_new_york(from_file: str | None = None) -> list[dict]:
    if from_file:
        return finish(parse_new_york_list(open(from_file, encoding="utf8").read(), NY_LIST_PAGES[0]), SINCE)
    out: list[dict] = []
    for url in NY_LIST_PAGES:
        out.extend(parse_new_york_list(get_text(url), url))
        pause()
    return finish(out, SINCE)


def is_history(state: str, source_url: str) -> bool:
    """Whether a stored row came from a finished year and not the state's current file."""
    if state == "CA":
        return source_url.lower().endswith(".pdf")
    return state == "NY" and source_url != NY_PAGE


def _letters(v) -> str:
    return re.sub(r"[^a-z0-9]", "", str(v or "").lower())


def same_notice(a: dict, b: dict) -> bool:
    """One notice as two files print it: the same company and notice day (`cover_key`), and no disagreement on the
    day it takes effect or the address. A file that prints only a city agrees with the full address holding it, and
    a list that prints neither (New York's) agrees with any."""
    x, y = a.get("effective_date"), b.get("effective_date")
    if x and y and x != y:
        return False
    x, y = _letters(a.get("site")), _letters(b.get("site"))
    return not x or not y or x in y or y in x


def doubles(history: list[dict], current: list[dict], key) -> set[str]:
    """The ids of history rows that the current file's rows already hold. `key` is ingest_warn.cover_key."""
    held: dict[tuple, list[dict]] = {}
    for row in current:
        held.setdefault(key(row["company"], row["notice_date"]), []).append(row)
    return {h["id"] for h in history
            if any(same_notice(h, c) for c in held.get(key(h["company"], h["notice_date"]), []))}
