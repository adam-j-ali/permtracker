#!/usr/bin/env python3
"""Ingest USCIS's quarterly performance data.

Four spreadsheets USCIS posts each quarter on its immigration-and-citizenship
data page, plus one static factsheet, none of which the site read before:

* `quarterly_all_forms_fy<FY>_q<Q>` - every form USCIS adjudicates: receipts,
  approvals, denials, completions, pending, and the MEDIAN months to complete
  in that quarter. This is the one place USCIS prints a median: the figure on
  egov.uscis.gov is the 80th percentile, and the two are routinely confused.
* `i485_performance_data_fy<FY>_q<Q>` - the I-485 by field office and service
  center, family / employment / humanitarian / other, received, approved,
  denied and pending. The only public answer to "which office is slowest".
* `eb_i140_i360_i526_performancedata_fy<FY>_q<Q>` - approved employment-based
  petitions whose beneficiary is waiting for a visa number, by preference and
  country of birth. The India wait, counted rather than guessed.
* `i140_rec_by_class_country_fy<FY>_q<Q>` - I-140 receipts by fiscal year
  received and current status, all countries and the top five, with approvals
  by class (E11, E12, E13, E21, NIW, E31, E32, EW3).
* `historical_pt_factsheet_fy16_to_fy24.pdf` - median months FY2016 to FY2024
  for sixteen form/basis rows, the only history USCIS publishes for medians.
  Not linked from the data page; fetched at its own URL.

Five more families from the same page (Nov 21 2026), each with its own table:

* `i765_application_for_employment_fy<FY>_q<Q>` - the I-765 by eligibility
  category ((c)(9) pending I-485, (c)(26) H-4, ...) and filing type (initial,
  renewal, replacement, card not requested), received, approved, denied and
  pending. Read from FY2025 Q1; the yearly files before it have no pending.
* `i765_p_allcat_c08_fy<FY>[_]q<Q>` (xlsx or csv) - pending I-765s by days
  waited, all categories and (c)(8) asylum, initial and renewal, as of the
  quarter's last day. A different system (NPD) from the category file
  (CLAIMS3 and ELIS), so the two never agree and are never compared.
* `net_backlog_frontlog_fy<FY>_q<Q>` (and the FY2023 Q4 pair of csv files) -
  USCIS's net backlog by form, rounded to hundreds, and the frontlog of
  applications not yet opened.
* `i907_premium_processing_fy<FY>_q<Q>` - premium processing requests by form,
  filed with the petition or as an upgrade. No decisions, no times.
* `n400_performance_data_fy<FY>_q<Q>` - the N-400 by field office, civilian
  and military, laid out like the I-485 office file (whose older
  `i485_performancedata_*` spelling is read too, for history).
* `i130_performance_data_fy<FY>_q<Q>` - the I-130 by field office, immediate
  relatives and the family preference relatives, in the same layout.
* `i130_awaiting_a_visa_availability_fy<FY>_q<Q>` - approved I-130s whose
  relative waits for a visa number, by preference category and country.

Ten more (Dec 22 2026), in one long table of their own, uscis_quarterly_figures (see FIGURE_FAMILIES
for how a row says what it counts):

* `active_daca_recipients_*` - people with DACA on the quarter's last day, by expiry month, birth country,
  state, metro area, sex, age and marital status, rounded to the ten.
* `daca_performance_data_*` - I-821D requests by year since 2012, by this year's quarters, and by country and state.
* `i821_radp_*` (TPS by country), `i918u_visastatistics_*` (U), `i914t_visastatistics_*` (T),
  `i360_vawa_performance_data_*`, `i360_sij_performance_data_*` and `waivers_*` - received, approved, denied, pending.
* `i360_sij_congressional_*` - special immigrant juvenile petitions by how long they've waited, decisions by month
  with the average days, days to a first look, and evidence requests and denial notices.
* `i526_i526E_r_cob_pref_*` - I-526 and I-526E receipts by month, investment category and country of birth, with
  one workbook of FY2022 to FY2024.

The quarterly PDFs of these are not read, so FY2022 and FY2023 quarters are missing; the U, T, VAWA, SIJ and DACA
request sheets still carry those years whole.

WHY THESE FILES ARE READ THE WAY THEY ARE, each a lesson from a sibling ingest:

* EVERY LISTED QUARTER IS LOADED, oldest first, and a file is identified by
  its FILENAME. The listing's first page carries the newest three or four
  quarters of each family and the older ones sit on later pages (back to
  2012), so every page is read, following the page's own "Next" link until
  there is none (at most LISTING_PAGE_CAP pages). USCIS re-issues a file
  under `_v2` when it corrects one, which is a new name and therefore a
  reload that replaces the quarter's rows. A quarter already recorded under
  the same name is skipped, so a monthly poll costs the listing pages alone
  on the months nothing changed.
* TEN SECONDS BETWEEN REQUESTS. www.uscis.gov's robots.txt asks for
  `Crawl-delay: 10` (read Nov 21 2026), so every request this ingest makes
  there waits until ten seconds have passed since the one before.
* ONE FILE'S REFUSAL IS THAT FILE'S. With every page read, a run walks some
  eighty files; a refused one is named, left unrecorded so the next run tries
  it again, and the run ends red, but the files after it still load. A newer
  quarter must never wait behind an old file USCIS laid out differently.
* A LOST ROW NEEDS A WITNESS. An all-forms or office file missing a row the
  quarter before carried is refused, unless the next quarter lacks it too:
  then USCIS retired it (I-924A in FY2024 Q4). Those kinds are parsed before
  anything is stored, so even a load into an empty database has the next
  quarter listed to ask. The newest quarter has none and waits for a person.
* DISCOVERED, NEVER CONSTRUCTED. FY2026 Q1 sits under `/document/reports/`
  while Q2 and Q3 sit under `/document/data/`, and FY2025 Q4's awaiting-visa
  file spells it `performance_data` where the later ones say
  `performancedata`. A guessed URL 404s in a styled page that reads exactly
  like a dead link.
* FOOTNOTE GLUE. USCIS types its footnote markers into the cell, so `I-600`
  with footnote 7 arrives as `I-6007`, `I-924` with footnote 10 as `I-92410`,
  and `Legalization` with 13 as `Legalization13`. A form number is a letter
  prefix, a hyphen and exactly three digits, optionally one letter; every
  digit after that is a footnote. The same glue puts `(E21)2` on a class
  label and `9.16` on a median that is 9.1 with footnote 6.
* PARSED MUST EQUAL STORED. `INSERT OR REPLACE` overwrites a primary-key
  collision silently and the only evidence is a smaller count, which is how
  the I-485 inventory lost 130 cells on its first run. Every store here
  counts back and refuses on a mismatch.
* THE FILE'S OWN TOTALS ARE THE RECONCILIATION. Each workbook carries a total
  the parts must sum to (the TOTAL row per category, the TOTAL column per
  year, approvals by class against approved), and a parse that does not add
  up is refused before a row is written. A renamed column or a shifted block
  cannot pass that; a plausible-looking wrong number is worse than none.
  Where two files count the same thing (the I-765 and N-400 totals in the
  all-forms file), the newer families are checked against it too, whenever
  that quarter's all-forms rows are held; `all_forms` sorts first, so they are.
* COLUMNS AND SHEETS BY THEIR TEXT. The newer families find their sheet, their
  header row and every column by the words USCIS prints there, never by
  position or sheet name (one sheet is called `I765_FY5Q1`), and a heading
  that isn't where the text says it should be is refused.
* THE QUARTER COMES FROM THE FILENAME. The date the sheet prints is read only
  to check its end date: the FY2026 Q3 N-400 file opens its range on
  "April 1, 2025".

The older printings (FY2013 to FY2023) are read by uscis_older.py from a local folder only (--local), checked
against their own totals. One never overwrites a quarter already held from a file in the current layout, and
their office lists are only logged when they change: offices open and close across those years.

www.uscis.gov serves residential addresses and 403s GitHub's datacenter
runners, so the server's timer is the only runner
(scripts/oracle/bin/permtracker-uscis quarterly); no workflow runs it.

Usage:
    python3 scripts/ingest_uscis_quarterly.py                  # discover, load what is new
    python3 scripts/ingest_uscis_quarterly.py --dry-run        # parse and reconcile, write nothing
    python3 scripts/ingest_uscis_quarterly.py --local DIR      # parse the files in DIR instead
    python3 scripts/ingest_uscis_quarterly.py --force          # reload files already recorded
"""
from __future__ import annotations

import argparse
import calendar
import datetime as dt
import http.client
import io
import os
import pathlib
import re
import sys
import time
import traceback
import urllib.parse
import zipfile
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_gov_data import (  # noqa: E402
    USCIS_CRAWL_DELAY_S, RobotsDisallowed, fetch, log, quarter_end,
)
import build_uscis_service_areas  # noqa: E402
import uscis_asylum  # noqa: E402
import uscis_i140_places  # noqa: E402
import uscis_fear  # noqa: E402
import uscis_i407  # noqa: E402
import uscis_older  # noqa: E402
from lib_uscis_sheets import (  # noqa: E402
    FORM_RE,
    I130_COLUMNS,
    I130_GROUP_HEADINGS,
    I130_MEASURE_HEADINGS,
    I485_GROUP_HEADINGS,
    Listed,
    MONTHS,
    N400_COLUMNS,
    N400_GROUP_HEADINGS,
    OFFICE_COLUMNS,
    OFFICE_MEASURES,
    OFFICE_MEASURE_HEADINGS,
    Parsed,
    ROUNDED,
    Refusal,
    cell_float,
    cell_int,
    csv_rows,
    heading,
    norm,
    quarter_bounds,
    reconcile_n400,
    reconcile_offices,
    reconcile_parts,
    drop_unreported_zeros,
    strict_count,
    strip_footnote,
    withheld,
    workbook_sheets,
)
from lib_db import (  # noqa: E402
    Database, et_today, held_as_of, insert_rows, note_pages_changed, query_rows, read_doc, record_run, rows_of, stamp_freshness,
    write_doc,
)

# THE FULL LISTING, NOT THE LANDING PAGE. The bare page shows ten items and
# the quarterly files push each other off it; `items_per_page=100` is the
# page's own control, and its "Next" link leads to the older pages.
DATA_PAGE = ("https://www.uscis.gov/tools/reports-and-studies/"
             "immigration-and-citizenship-data?items_per_page=100")
HOST = "https://www.uscis.gov"
FACTSHEET_URL = ("https://www.uscis.gov/sites/default/files/document/fact-sheets/"
                 "historical_pt_factsheet_fy16_to_fy24.pdf")
LOADS_DOC = "uscis_quarterly_loads"
FACTSHEET_DOC = "uscis_historical_pt"
# The listing ran to 18 pages of 100 on Nov 21 2026 (page 17 the last). A run
# that reaches this many stops reading pages, loads what it found, and says so.
LISTING_PAGE_CAP = 25

# Filename -> (kind, fiscal year, quarter). The version suffix is optional and
# a re-issued `_v2` is a NEW name on purpose (see the module docstring). A
# two-digit year (`net_backlog_fy23_q4.csv`) is in this century.
KINDS: dict[str, tuple[re.Pattern[str], ...]] = {
    "all_forms": (re.compile(
        r"^quarterly_all_forms_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    # `i485_performancedata_fy2024_q1.xlsx` is the same layout under the older
    # spelling: seven quarters of history (FY2024 Q1 to FY2025 Q3).
    "i485_offices": (re.compile(
        r"^i485_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "eb_awaiting": (re.compile(
        r"^eb_i140_i360_i526_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "i140_class_country": (re.compile(
        r"^i140_rec_by_class_country_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    # Quarterly from FY2025 Q1. The yearly files (`..._fy24.xlsx`,
    # `i-765_..._fy23.csv`) have no pending column and are not read.
    "i765_categories": (re.compile(
        r"^i765_application_for_employment_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    # `I765_P_AllCat_C08_FY2023Q1.csv`, `..._fy2023q3.csv`, `..._fy2024_q1.xlsx`, `..._fy2025_q4_v1.xlsx`.
    "i765_pending_days": (re.compile(
        r"^i765_p_allcat_c08_fy(?P<fy>\d{4})_?q(?P<q>[1-4])(?:_v[\d.]+)?\.(?:xlsx|csv)$", re.I),),
    # One workbook a quarter from FY2024 Q1; FY2023 Q4 is two csv files.
    "net_backlog": (
        re.compile(r"^net_backlog_frontlog_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),
        re.compile(r"^net_(?:backlog|frontlog)_fy(?P<fy>\d{2})_q(?P<q>[1-4])\.csv$", re.I),
    ),
    "i907_premium": (re.compile(
        r"^i907_premium_processing_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "n400_offices": (re.compile(
        r"^n400_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "i130_offices": (re.compile(
        r"^i130_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    # `form_i130_awaiting_..._fy2024_q1.xlsx` is the same sheet under the older spelling, and the first two of its
    # history name the month instead of the quarter (`..._as_of_june_2023.csv`).
    "family_awaiting": (
        re.compile(r"^(?:form_)?i130_awaiting_a_visa_availability_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.(?:xlsx|csv)$", re.I),
        re.compile(r"^form_i130_awaiting_a_visa_availability_as_of_(?P<month>march|june|september|december)_(?P<year>\d{4})\.csv$", re.I),
    ),
    "daca_active": (re.compile(
        r"^active_daca_recipients_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "daca_requests": (re.compile(
        r"^daca_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "tps": (re.compile(r"^i821_radp_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "u_visa": (re.compile(r"^i918u_visastatistics_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "t_visa": (re.compile(r"^i914t_visastatistics_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "vawa": (re.compile(
        r"^i360_vawa_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "sij": (re.compile(
        r"^i360_sij_performance_?data_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    "sij_timing": (re.compile(
        r"^i360_sij_congressional_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    # `waivers_fy25_q1.xlsx`, then `waivers_fy2025_q3.xlsx`.
    "waivers": (re.compile(r"^waivers_fy(?P<fy>\d{4}|\d{2})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),),
    # The second is one workbook of three whole years, read as the report for the last of them.
    "eb5_receipts": (
        re.compile(r"^i526_i526e_r_cob_pref_fy(?P<fy>\d{4})_q(?P<q>[1-4])(?:_v[\d.]+)?\.xlsx$", re.I),
        re.compile(r"^i526_i526e_cob_pref_r_fy22_fy23_fy(?P<fy>24)(?:_v[\d.]+)?\.xlsx$", re.I),
    ),
}

# What each kind stamps in data_freshness. The as-of is the quarter's last
# day and USCIS posts a quarter roughly 80 to 90 days after it ends, so at
# the moment the next file lands the newest as-of is about 175 days old. A
# 200-day budget is therefore "the next quarter is late", not ordinary lag;
# the health check warns on a paused source up to three times that before it
# fails, so a quarter USCIS skips is visible without crying wolf monthly.
FRESHNESS: dict[str, dict[str, str]] = {
    "all_forms": dict(dataset="uscis-form-quarters",
                      source="USCIS quarterly all-forms performance data (uscis.gov)"),
    "i485_offices": dict(dataset="uscis-i485-offices",
                         source="USCIS quarterly I-485 by field office (uscis.gov)"),
    "eb_awaiting": dict(dataset="uscis-eb-awaiting-visa",
                        source="USCIS approved employment-based petitions awaiting a visa (uscis.gov)"),
    "i140_class_country": dict(dataset="uscis-i140-class-country",
                               source="USCIS I-140 receipts by class and country of birth (uscis.gov)"),
    "i765_categories": dict(dataset="uscis-i765-categories",
                            source="USCIS quarterly I-765 by eligibility category (uscis.gov)"),
    "i765_pending_days": dict(dataset="uscis-i765-pending-days",
                              source="USCIS pending I-765s by days pending (uscis.gov)"),
    "net_backlog": dict(dataset="uscis-net-backlog",
                        source="USCIS net backlog and frontlog by form (uscis.gov)"),
    "i907_premium": dict(dataset="uscis-i907-premium",
                         source="USCIS I-907 premium processing requests by form (uscis.gov)"),
    "n400_offices": dict(dataset="uscis-n400-offices",
                         source="USCIS quarterly N-400 by field office (uscis.gov)"),
    "i130_offices": dict(dataset="uscis-i130-offices",
                         source="USCIS quarterly I-130 by field office (uscis.gov)"),
    "family_awaiting": dict(dataset="uscis-family-awaiting-visa",
                            source="USCIS approved family petitions awaiting a visa (uscis.gov)"),
    "daca_active": dict(dataset="uscis-daca-active", source="USCIS active DACA recipients (uscis.gov)"),
    "daca_requests": dict(dataset="uscis-daca-requests", source="USCIS quarterly DACA requests, Form I-821D (uscis.gov)"),
    "tps": dict(dataset="uscis-tps", source="USCIS quarterly I-821 by country of designation (uscis.gov)"),
    "u_visa": dict(dataset="uscis-u-visa", source="USCIS quarterly I-918, U nonimmigrant status (uscis.gov)"),
    "t_visa": dict(dataset="uscis-t-visa", source="USCIS quarterly I-914, T nonimmigrant status (uscis.gov)"),
    "vawa": dict(dataset="uscis-vawa", source="USCIS quarterly I-360 VAWA self-petitions (uscis.gov)"),
    "sij": dict(dataset="uscis-sij", source="USCIS quarterly I-360 special immigrant juvenile petitions (uscis.gov)"),
    "sij_timing": dict(dataset="uscis-sij-timing",
                       source="USCIS I-360 special immigrant juvenile petitions, waits and decisions by month (uscis.gov)"),
    "waivers": dict(dataset="uscis-waivers", source="USCIS quarterly waiver applications by form (uscis.gov)"),
    "eb5_receipts": dict(dataset="uscis-eb5-receipts",
                         source="USCIS I-526 and I-526E receipts by month, category and country (uscis.gov)"),
}
MAX_AGE_DAYS = 200

# Kinds whose quarter-to-quarter loss of a key is refused until a person reads
# the list (see drift_findings). The others lose and gain keys as USCIS splits
# and adds rows (I-130 into two, I-526 into three, I-765 codes that come and
# go), so their changes are logged and loaded.
DRIFT_REFUSES = frozenset({"all_forms", "i485_offices", "n400_offices", "i130_offices",
                            "tps", "u_visa", "t_visa", "vawa", "sij", "sij_timing", "waivers"})


CLASS_CODE_RE = re.compile(r"\(([A-Z]{1,2}\d{1,2}|NIW)\)\s*\d{0,2}\s*$")
PREFERENCE_RE = re.compile(r"\((EB\d)\)\s*$")
YEAR_RE = re.compile(r"^(\d{4})(?:\.0)?$")

# Awaiting-visa column headings, normalised (whitespace collapsed) and matched
# in this order; the two-part ones must precede their one-part siblings.
AWAITING_CATEGORIES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^1st\b", re.I), "EB1"),
    (re.compile(r"^2nd\b", re.I), "EB2"),
    (re.compile(r"^3rd\b.*Other", re.I), "EW3"),
    (re.compile(r"^3rd\b", re.I), "EB3"),
    (re.compile(r"^4th\b.*Religious", re.I), "EB4R"),
    (re.compile(r"^4th\b", re.I), "EB4"),
    (re.compile(r"^5th\b.*Set", re.I), "EB5S"),
    (re.compile(r"^5th\b", re.I), "EB5U"),
    (re.compile(r"^TOTAL$", re.I), "TOTAL"),
]
# The I-130 sheet's own columns: "F1\nUnmarried\nSons and\nDaughters of\nUSC".
FAMILY_AWAITING_CATEGORIES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(rf"^{code}\b", re.I), code) for code in ("F1", "F2A", "F2B", "F3", "F4", "TOTAL")
]
AWAITING_COUNTRIES = {"TOTAL", "China", "India", "Mexico", "Philippines", "Rest of the World"}


# The I-765 category sheet: four filing types and their total, four measures each.
I765_FILINGS = ("initial", "renewal", "replacement", "not_requested", "all")
I765_COLUMNS = [f"{f}_{m}" for f in I765_FILINGS for m in OFFICE_MEASURES]
I765_FILING_HEADINGS = {"initial": r"EAD-Initial$", "renewal": r"EAD-Renewal$",
                        "replacement": r"EAD-Replacement$", "not_requested": r"EAD-Not Requested$",
                        "all": r"^TOTAL$"}
I765_MEASURE_HEADINGS = {"received": r"^Receipt$", "approved": r"^Approval$",
                         "denied": r"^Denial$", "pending": r"^Pending$"}
# An eligibility code: a letter, two digits and at most one more letter or
# digit (C03B, C09P, C031), or the sheet's own UNKNOWN, or NONE (FY2026 Q4 on: "NO ELIGIBILITY CODE INDICATED", a
# real row of pending cases USCIS prints with its own description).
I765_CODE_RE = re.compile(r"^([AC]\d{2}[A-Z0-9]?|UNKNOWN|NONE)$")
# The codes that really end in a digit. Any other four-character code ending
# in one is a footnote marker the file's references don't explain, and is
# refused rather than stored as a code that doesn't exist.
I765_DIGIT_CODES = frozenset({"C011", "C031", "C032", "C033", "C091", "C171", "C172", "C173"})
I765_MARKER_RE = re.compile(
    r"^(\d+)\s+I-765 EAD Eligibility Category where .* is (mandatory|discretionary)\b", re.I)
# The all-forms file's I-765 rows, by the words in their title, and the codes
# each is the sum of. The four rows together are the category file's total.
I765_ALL_FORMS_ROWS = (("(Asylum)", ("C08",)),
                       ("(Adjustment Of Status)", ("C09", "C09P", "C091")),
                       ("(DACA)", ("C33",)))
# Between the codes and the printed Total: the codes add up to 1 to 4 less in
# the pending columns (FY2026 Q3). Never more, and never more than this.
I765_TOTAL_SLACK = 25

# Two of USCIS's files counting the same thing may disagree by this much (the
# larger of the two) where they aren't held exact; see compare_files.
CROSS_FILE_FLOOR = 25
CROSS_FILE_SHARE = 0.02

# Net backlog: the total is the sum of rounded parts, so it's off by a few
# hundred (500 of 7,736,000 in FY2026 Q3; 3,100 of 4,114,000 in FY2024 Q1).
BACKLOG_TOTAL_SLACK = 0.005

AS_OF_RE = re.compile(r"\bas of ([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th)?,\s*(\d{4})\b", re.I)


# ---------------------------------------------------------------------------
# Cells and labels
# ---------------------------------------------------------------------------


def as_of_date(text: str) -> str | None:
    """`As of September 30th, 2023` or `... as of June 30, 2026` -> the ISO day."""
    m = AS_OF_RE.search(norm(text))
    if not m or m.group(1).capitalize() not in MONTHS:
        return None
    return f"{m.group(3)}-{MONTHS[m.group(1).capitalize()]:02d}-{int(m.group(2)):02d}"


def check_quarter_end(name: str, printed: str | None, fy: int, quarter: int, *, snapshot: bool = False) -> None:
    """The quarter is the filename's; the date the sheet prints must end that quarter.

    A `snapshot` date ("As of ...") may also be the next morning: the FY2023 Q2
    days-pending file says "As of April 1, 2023" for the quarter that ended March 31.
    """
    want = quarter_end(fy, quarter)
    morning = (dt.date.fromisoformat(want) + dt.timedelta(days=1)).isoformat()
    if printed != want and not (snapshot and printed == morning):
        raise Refusal(f"{name}: the sheet's date ends {printed}, not {want} as its name says")


def sheets_of(listed: Listed, blob: bytes) -> list[tuple[str, list[dict[int, str]]]]:
    if listed.name.lower().endswith(".csv"):
        return [(listed.name, csv_rows(blob))]
    return workbook_sheets(blob)


def find_sheet(sheets: list[tuple[str, list[dict[int, str]]]], name: str, what: str,
               test) -> tuple[list[dict[int, str]], int]:
    """The sheet holding a row `test` accepts, and that row's index. Refuses when no sheet does."""
    for _, rows in sheets:
        for i, r in enumerate(rows):
            if test(r):
                return rows, i
    raise Refusal(f"{name}: no sheet holds {what}")


def identify(name: str) -> tuple[str, int, int] | None:
    for kind, patterns in KINDS.items():
        for rx in patterns:
            m = rx.match(name)
            if m and "month" in rx.groupindex:
                month, year = MONTHS[m.group("month").capitalize()], int(m.group("year"))
                return kind, year + (month == 12), {12: 1, 3: 2, 6: 3, 9: 4}[month]
            if m:
                fy = int(m.group("fy"))
                return kind, (2000 + fy if fy < 100 else fy), int(m.group("q")) if "q" in rx.groupindex else 4
    return None


FILE_LINK_RE = re.compile(r'href="([^"]+\.(?:xlsx|csv))"', re.I)
# Every document the listing links, PDFs included: what the daily check of the agencies' own lists compares.
DOCUMENT_RE = re.compile(r'href="[^"]*/sites/default/files/document/[^"]*?([^"/]+\.(?:xlsx|csv|pdf|pptx|zip))"', re.I)
NAMES_DOC = "uscis_data_files"


def on_uscis(url: str) -> bool:
    """Whether an address is on https://www.uscis.gov itself. A `//host/` link, another host, a host behind
    a user name (`www.uscis.gov@elsewhere`), plain http or another port is not, and nothing is fetched from it."""
    parts = urllib.parse.urlsplit(url)
    return parts.scheme == "https" and parts.netloc.lower() == "www.uscis.gov"


VERSION_RE = re.compile(r"(?:_v(\d+(?:\.\d+)*))?(\.\w+)$", re.I)


def newer_version_held(name: str, held) -> str | None:
    """The corrected issue of this same file already held (`_v2` for `_v1`), or None.

    A correction replaces the quarter's rows. An older issue still unrecorded, because it was refused the month it
    came out, would be tried again on a later run and put the figures USCIS corrected back over the right ones.
    """
    def split(n: str) -> tuple[str, tuple[int, ...]]:
        m = VERSION_RE.search(n)
        return (VERSION_RE.sub("", n).lower(), tuple(int(x) for x in (m.group(1) or "0").split("."))) if m else (n.lower(), (0,))
    base, version = split(name)
    return next((h for h in held if split(h)[0] == base and split(h)[1] > version), None)


def discover(html: str, page: str = DATA_PAGE) -> list[Listed]:
    """Every quarterly file the page lists on www.uscis.gov, one per filename, oldest first.

    Each link is read against `page`, the address the HTML came from, as a browser reads it. A link
    that leads anywhere else (on_uscis) is left out and named in the log.
    """
    seen: dict[str, Listed] = {}
    for href in FILE_LINK_RE.findall(html):
        name = href.rsplit("/", 1)[-1]
        ident = identify(name)
        if not ident or name in seen:
            continue
        url = urllib.parse.urljoin(page, href.replace("&amp;", "&"))
        if not on_uscis(url):
            log(f"  ignored a file link not on {HOST}: {url}")
            continue
        kind, fy, q = ident
        seen[name] = Listed(kind, fy, q, name, url)
    return sort_listed(seen.values())


# ---------------------------------------------------------------------------
# The listing's pages, read at USCIS's pace
# ---------------------------------------------------------------------------

class Pacer:
    """At least `gap` seconds between the starts of two requests to one host."""

    def __init__(self, gap: float, clock=time.monotonic, sleep=time.sleep) -> None:
        self.gap, self.clock, self.sleep = gap, clock, sleep
        self.last: float | None = None

    def wait(self) -> None:
        if self.last is not None:
            left = self.gap - (self.clock() - self.last)
            if left > 0:
                self.sleep(left)
        self.last = self.clock()


USCIS_PACE = Pacer(USCIS_CRAWL_DELAY_S)


def fetch_uscis(url: str, referer: str | None = None) -> bytes:
    """`fetch`, never sooner than USCIS's crawl delay after the previous request."""
    USCIS_PACE.wait()
    return fetch(url, referer=referer)


# What a request to the agency can fail with: refused by robots.txt, an HTTP
# error, a dropped or cut-off connection. A styled 404 page in place of a
# workbook is a BadZipFile when it's opened.
READ_ERRORS = (OSError, http.client.HTTPException, RobotsDisallowed, zipfile.BadZipFile)


def page_number(url: str) -> int:
    got = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).get("page", ["0"])
    return int(got[0]) if got[0].isdigit() else -1


def next_page_link(html: str, page: str = DATA_PAGE) -> str | None:
    """The listing's own "Next" link (`<a ... rel="next">`), made absolute against `page`, or None on the last page.

    A query-only link (`?items_per_page=100&page=2`) belongs to the page it's on: joined to the
    host instead, it would be the homepage, which lists nothing and has no Next.
    """
    for tag in re.findall(r"<a\b[^>]*>", html, re.I):
        if re.search(r'\brel="next"', tag, re.I):
            m = re.search(r'\bhref="([^"]+)"', tag)
            if m:
                return urllib.parse.urljoin(page, m.group(1).replace("&amp;", "&"))
    return None


@dataclass
class Listing:
    files: list[Listed]
    pages: int
    stopped: str = ""      # why the walk stopped before the last page, when it did
    failed: str = ""       # a page that couldn't be read, which the run must end red on
    names: list[str] = field(default_factory=list)  # every spreadsheet linked, read by us or not
    documents: list[str] = field(default_factory=list)  # every document linked, for NAMES_DOC


def read_listing(get, first: str = DATA_PAGE, cap: int | None = None) -> Listing:
    """Every file the listing carries, following its "Next" link page by page.

    The first page must read, or there's nothing to load and the run fails. A
    later page that can't be read, a "Next" link that doesn't lead to the
    following page, or a following page with no file links at all (every real
    one has dozens, the sidebar's among them) ends the walk with what was found
    and `failed` saying why: the newest files are on the first page, so they
    still load, and the run ends red. Reaching `cap` pages (LISTING_PAGE_CAP)
    ends it with `stopped` saying so.
    """
    cap = LISTING_PAGE_CAP if cap is None else cap
    seen: dict[str, Listed] = {}
    names: set[str] = set()
    documents: set[str] = set()
    url, pages, had_links = first, 0, False

    def end(**why: str) -> Listing:
        return Listing(sort_listed(seen.values()), pages, names=sorted(names), documents=sorted(documents), **why)

    while True:
        try:
            html = get(url).decode("utf8", "ignore")
        except READ_ERRORS as exc:
            if pages == 0:
                raise
            return end(failed=f"listing page {page_number(url)} not read ({exc})")
        on_page = {href.rsplit("/", 1)[-1] for href in FILE_LINK_RE.findall(html)}
        names |= on_page
        documents |= set(DOCUMENT_RE.findall(html))
        links = bool(on_page)
        if pages and had_links and not links:
            return end(failed=f"listing page {page_number(url)} ({url}) holds no file links, "
                                  "though the page before it did")
        pages += 1
        had_links = links
        for item in discover(html, url):
            seen.setdefault(item.name, item)
        nxt = next_page_link(html, url)
        if nxt is None:
            return end()
        if pages >= cap:
            return end(stopped=f"stopped at the cap of {cap} listing pages; page {page_number(nxt)} on not read")
        if not on_uscis(nxt):
            return end(failed=f"page {page_number(url)}'s Next link leads off {HOST}, to {nxt}; not followed")
        if page_number(nxt) != page_number(url) + 1:
            return end(failed=f"page {page_number(url)}'s Next link leads to {nxt}, not the following page")
        url = nxt


# What else reads this page's spreadsheets, and what nothing reads on purpose. A recent file that neither KINDS nor
# this list knows is a report nobody loads: the run names it (unread_reports) and the morning check warns.
OTHER_REPORTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"^appropriation_requirement", re.I), "ingest_uscis_monthly_forms.py"),
    (re.compile(r"^eb_inventory_", re.I), "ingest_i485_inventory.py"),
    (re.compile(r"^i129_quarterly_request_for_evidence", re.I), "ingest_uscis_rfe.py"),
    (re.compile(r"^i140_fy\d{4}_q\d", re.I), "ingest_uscis_i140.py"),
    (re.compile(r"^i485_lrif_performance_?data", re.I), "not read: a closed program for Liberians, last posted for FY2025 Q4"),
    (re.compile(r"benefit_state_save", re.I), "not read: benefit agencies' status checks, no immigration case in it"),
    (re.compile(r"^asylumfiscalyear\d{4}todatestats", re.I), "not read: monthly asylum counts, last posted for December 2024"),
)
UNREAD_NOTE = "UNREAD REPORTS:"


def unread_reports(names: list[str], newest_fy: int) -> list[str]:
    """The listing's spreadsheets from this fiscal year or the last that nothing of ours reads.

    A new report, or an old one USCIS renamed past its pattern, which would otherwise go quiet until its freshness
    runs out. The year is the one in the name; the few names with none are from 2019 and before.
    """
    out = []
    for name in names:
        plain = urllib.parse.unquote(name)
        years = [int(y) if len(y) == 4 else 2000 + int(y)
                 for y in re.findall(r"(?<!\d)(20\d\d)(?!\d)|", plain) + re.findall(r"fy(\d\d)(?!\d)", plain, re.I) if y]
        if years and max(years) >= newest_fy - 1 and not identify(plain) and not any(rx.search(plain) for rx, _ in OTHER_REPORTS):
            out.append(plain)
    return sorted(out)


def sort_listed(items) -> list[Listed]:
    # `all_forms` sorts first, so the families checked against it find its quarter held.
    return sorted(items, key=lambda x: (x.kind, x.fy, x.quarter, x.name))


# ---------------------------------------------------------------------------
# all_forms
# ---------------------------------------------------------------------------

# USCIS "does not break down Approvals and Denials, only Completions" for these (note 4 on the sheet). From FY2024 Q2 to
# FY2025 Q4 its files print the completions a second time under Approved, with 0 denied: no split, as the N/A is.
COMPLETIONS_ONLY = {"N-648"}


def drop_repeated_completions(row: dict) -> dict:
    """The row without approvals and denials USCIS didn't count, where its completions are printed in their place."""
    if row["form"] in COMPLETIONS_ONLY and row["completed"] is not None and row["approved"] == row["completed"] and not row["denied"]:
        return {**row, "approved": None, "denied": None, "ytd_approved": None, "ytd_denied": None}
    return row


# The footnote on a file whose military N-400 row repeats the median of every N-400.
ALL_N400_TIMES = "Processing Times shown are for all N-400 Applications"


def median_of(months: float | None) -> float | None:
    """A printed median, or None where USCIS prints 0 (a dash in Excel): there's no time, never a time of nothing."""
    return months or None


def parse_all_forms(rows: list[dict[int, str]], listed: Listed) -> Parsed:
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    header_at = None
    for i, r in enumerate(rows):
        first = norm(r.get(0))
        if p.quarter_start is None:
            qb = quarter_bounds(first)
            if qb:
                p.quarter_start, p.quarter_end = qb
        if first == "Category and Form Number":
            header_at = i
            break
    if header_at is None or not p.quarter_end:
        raise Refusal(f"{listed.name}: no header row or quarter range found")
    one_n400_time = any(ALL_N400_TIMES in norm(v) for r in rows for v in r.values())
    category = ""
    for r in rows[header_at + 1:]:
        first = norm(r.get(0))
        if not first:
            continue
        if first.startswith(("Table Key", "References", "Notes", "Source")):
            break
        numbers = [r.get(c) for c in range(2, 13)]
        has_numbers = any(v not in (None, "") for v in numbers)
        title = norm(r.get(1))
        if not has_numbers and not title:
            category = strip_footnote(first)
            continue
        if first == "TOTAL":
            form, title, cat = "TOTAL", "All forms", ""
        else:
            form, cat = strip_footnote(first), category
            if not title:
                raise Refusal(f"{listed.name}: form {first!r} has no title")
        military = one_n400_time and form == "N-400" and "Military" in title
        p.rows.append(drop_unreported_zeros(drop_repeated_completions({
            "form": form, "title": title, "category": cat,
            "received": cell_int(r.get(2)), "approved": cell_int(r.get(3)),
            "denied": cell_int(r.get(4)), "completed": cell_int(r.get(5)),
            "pending": cell_int(r.get(6)), "median_months": None if military else median_of(cell_float(r.get(7))),
            "ytd_received": cell_int(r.get(8)), "ytd_approved": cell_int(r.get(9)),
            "ytd_denied": cell_int(r.get(10)), "ytd_completed": cell_int(r.get(11)),
            "ytd_pending": cell_int(r.get(12)),
        })))
    reconcile_all_forms(p)
    return p


def reconcile_all_forms(p: Parsed) -> None:
    forms = {r["form"] for r in p.rows}
    for must in ("TOTAL", "I-140", "I-485", "I-765", "I-131", "N-400"):
        if must not in forms:
            raise Refusal(f"{p.name}: {must} missing from the all-forms sheet")
    if len(p.rows) < 50:
        raise Refusal(f"{p.name}: only {len(p.rows)} form rows; expected 50 or more")
    keys = [(r["form"], r["title"]) for r in p.rows]
    dupes = sorted({k for k in keys if keys.count(k) > 1})
    if dupes:
        raise Refusal(f"{p.name}: duplicate form/title keys {dupes[:3]}")
    for r in p.rows:
        for k in ("received", "approved", "denied", "completed", "pending"):
            v = r[k]
            if v is not None and v < 0:
                raise Refusal(f"{p.name}: {r['form']} {k} is negative")
        m = r["median_months"]
        if m is not None and not (0 <= m <= 240):
            raise Refusal(f"{p.name}: {r['form']} median {m} months is implausible")
    total = next(r for r in p.rows if r["form"] == "TOTAL")
    # The six I-485 rows and the four I-765 rows sum to their form's total
    # (note 6 on the sheet); the TOTAL row is the whole service, so every
    # form's pending must be inside it. A shifted column fails this at once.
    for r in p.rows:
        if r["form"] != "TOTAL" and r["pending"] is not None and total["pending"] is not None:
            if r["pending"] > total["pending"]:
                raise Refusal(f"{p.name}: {r['form']} pending exceeds the TOTAL row")
    i485 = sum(r["pending"] or 0 for r in p.rows if r["form"] == "I-485")
    if i485 < 100_000:
        raise Refusal(f"{p.name}: I-485 pending sums to {i485:,}; a column has shifted")


# ---------------------------------------------------------------------------
# i485_offices
# ---------------------------------------------------------------------------

def parse_i485_offices(rows: list[dict[int, str]], listed: Listed) -> Parsed:
    """The I-485 by field office, read strictly (parse_offices).

    USCIS's eleven files, FY2024 Q1 to FY2026 Q3, hold no word or blank in a count cell.
    """
    p = parse_offices(rows, listed, I485_GROUP_HEADINGS, OFFICE_COLUMNS, strict=True)
    reconcile_offices(p)
    return p


def parse_n400_offices(rows: list[dict[int, str]], listed: Listed) -> Parsed:
    """The N-400 by field office: the I-485 office file's layout, three groups of four.

    Its date range opened on the wrong year in FY2026 Q3 ("April 1, 2025 -
    June 30, 2026"), so only the end is checked, against the filename's
    quarter. A second block, `Field Office by Territory`, holds Guam, the U.S.
    Virgin Islands and Puerto Rico, each read like a state.
    """
    p = parse_offices(rows, listed, N400_GROUP_HEADINGS, N400_COLUMNS, strict=True)
    check_quarter_end(listed.name, p.quarter_end, listed.fy, listed.quarter)
    reconcile_offices(p, N400_COLUMNS)
    reconcile_n400(p)
    return p


def parse_i130_offices(rows: list[dict[int, str]], listed: Listed) -> Parsed:
    """The I-130 by field office and service center: the N-400 file's layout, three groups of four.

    The word Total over the third group sits one row above the other two headings, and the total row is `Grand Total`.
    """
    p = parse_offices(rows, listed, I130_GROUP_HEADINGS, I130_COLUMNS, strict=True, measures=I130_MEASURE_HEADINGS)
    check_quarter_end(listed.name, p.quarter_end, listed.fy, listed.quarter)
    # USCIS's own pending total is one more than its offices add up to in FY2024 Q2 and Q3 (773,494 and 787,399).
    reconcile_offices(p, I130_COLUMNS, slack=1)
    reconcile_parts(p, ("imm", "oth"), "immediate relatives and other relatives")
    return p


def parse_offices(rows: list[dict[int, str]], listed: Listed, groups: tuple[str, ...],
                  columns: list[str], *, strict: bool = False,
                  measures: tuple[str, ...] = OFFICE_MEASURE_HEADINGS) -> Parsed:
    """One office file: a Total row, state (or territory) label rows, and an office per row with its code.

    `strict` (the N-400 and the I-485) reads each cell with strict_count: a word or a blank where
    a count belongs is refused. The office totals can't catch one in a cell whose
    true value is 0 to 9, since a NULL there leaves the same room a D does.
    """
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    header_at = None
    for i, r in enumerate(rows):
        first = norm(r.get(0))
        if p.quarter_start is None:
            qb = quarter_bounds(first)
            if qb:
                p.quarter_start, p.quarter_end = qb
        if first.startswith("Field Office by State"):
            header_at = i
            break
    if header_at is None or not p.quarter_end:
        raise Refusal(f"{listed.name}: no header row or quarter range found")
    group_row, header = rows[header_at - 1], rows[header_at]
    for k, want in enumerate(groups):
        got = heading(group_row.get(2 + 4 * k)) or heading(rows[header_at - 2].get(2 + 4 * k))
        if not re.search(want, got):
            raise Refusal(f"{listed.name}: column group {want!r} not where expected (got {got!r})")
    for c in range(2, 2 + len(columns)):
        want = measures[(c - 2) % 4]
        got = heading(header.get(c))
        if not re.search(want, got):
            raise Refusal(f"{listed.name}: column {c} is headed {got!r}, not {want!r}")
    state = ""
    for r in rows[header_at + 1:]:
        first = norm(r.get(0))
        if not first:
            continue
        if first.startswith(("Table Key", "References", "Notes", "Source", "- Represents", "D ")):
            break
        code = norm(r.get(1))
        values = [r.get(c) for c in range(2, 2 + len(columns))]
        # A state's own row prints a single space in each number cell (the N-400 file).
        has_numbers = any(str(v or "").strip() for v in values)
        if not code and not has_numbers:
            if not first.startswith("Field Office by"):   # the territories' block heading
                state = first
            continue
        if first.lower() in ("total", "grand total") and not code:
            row = {"state": "", "office": "Total", "code": "ALL"}
        else:
            if not code:
                raise Refusal(f"{listed.name}: office {first!r} has no code")
            row = {"state": state, "office": first, "code": code}
        # Chula Vista is listed with every cell blank from FY2024 Q4 to FY2025 Q4 of the I-130 file: an office the
        # quarter has no figures for, never a row of zeros. A row blank only in part is still refused below.
        if code and not has_numbers and listed.kind == "i130_offices":
            p.blank.add(code)
            continue
        row["suppressed"] = sum(1 for v in values if withheld(v))
        for col, v in zip(columns, values):
            row[col] = strict_count(v, f"{listed.name} {row['code']} {col}") if strict else cell_int(v)
        p.rows.append(row)
    return p


# ---------------------------------------------------------------------------
# eb_awaiting
# ---------------------------------------------------------------------------

def parse_eb_awaiting(rows: list[dict[int, str]], listed: Listed,
                      categories: list[tuple[re.Pattern[str], str]] = AWAITING_CATEGORIES) -> Parsed:
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    header_at = None
    for i, r in enumerate(rows):
        first = norm(r.get(0))
        m = re.match(r"^As of ([A-Z][a-z]+) (\d{4})$", first)
        if m and m.group(1) in MONTHS:
            p.as_of = f"{m.group(2)}-{MONTHS[m.group(1)]:02d}"
        if first == "Country":
            header_at = i
            break
    if header_at is None or not p.as_of:
        raise Refusal(f"{listed.name}: no Country header or 'As of' line")
    read_awaiting(p, rows, header_at, categories)
    return p


def printed_categories(rows: list[dict[int, str]]) -> list[tuple[re.Pattern[str], str]]:
    """The categories an older sheet heads a column with: the 4th and 5th split in two only from 2022 on."""
    heads = [norm(v) for r in rows if norm(r.get(0)) == "Country" for c, v in r.items() if c]
    return [(rx, code) for rx, code in AWAITING_CATEGORIES if any(rx.search(h) for h in heads)]


def parse_family_awaiting(rows: list[dict[int, str]], listed: Listed) -> Parsed:
    """Approved I-130s waiting for a visa number, by preference category and country of birth.

    The country heading's own row carries the categories; the same words in the sheet's title have none beside them.
    Two date lines are misprinted: FY2024 Q2 still says December 2023 and FY2026 Q2 says March 31, 2025, each over
    counts no other quarter holds. The sheet's own stamp says when USCIS pulled them ("queried 04/2024"): a date line
    that disagrees with the filename passes only when that stamp falls in the three months after the named quarter.
    """
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    header_at = None
    for i, r in enumerate(rows):
        first = norm(r.get(0))
        # `Through September 30, 2026`, and until FY2025 Q3 `As of June 2025`: that month's last day.
        m = re.match(r"^(?:Through|As of) ([A-Z][a-z]+)(?: (\d{1,2}),)? (\d{4})$", first)
        if m and m.group(1) in MONTHS:
            year, month = int(m.group(3)), MONTHS[m.group(1)]
            p.as_of = f"{year}-{month:02d}-{int(m.group(2) or calendar.monthrange(year, month)[1]):02d}"
        # The two 2022 lists leave the country heading blank over the same columns.
        if re.match(r"^(?:Beneficiary.s Country of Birth)?$", first) and norm(r.get(1)).startswith("F1"):
            header_at = i
            break
    if header_at is None or not p.as_of:
        raise Refusal(f"{listed.name}: no country heading beside F1, or no date line")
    end = quarter_end(listed.fy, listed.quarter)
    stamp = next((m for r in rows[header_at:] if (m := re.search(r"\bqueried (\d{1,2})/(\d{4})\b", norm(r.get(0))))), None)
    if p.as_of != end and stamp:
        after = (int(stamp.group(2)) - int(end[:4])) * 12 + int(stamp.group(1)) - int(end[5:7])
        if 1 <= after <= 3:
            p.as_of = end
    check_quarter_end(listed.name, p.as_of, listed.fy, listed.quarter)
    read_awaiting(p, rows, header_at, FAMILY_AWAITING_CATEGORIES)
    return p


def read_awaiting(p: Parsed, rows: list[dict[int, str]], header_at: int,
                  categories: list[tuple[re.Pattern[str], str]]) -> None:
    """The table under an awaiting-a-visa sheet's heading row, every category for every country, checked by its totals."""
    header = rows[header_at]
    columns: list[tuple[int, str]] = []
    for c in sorted(k for k in header if k > 0):
        label = norm(header[c])
        if not label:
            continue
        code = next((code for rx, code in categories if rx.search(label)), None)
        if not code:
            raise Refusal(f"{p.name}: unrecognised category heading {label!r}")
        columns.append((c, code))
    if {code for _, code in columns} != {c for _, c in categories} or len(columns) != len(categories):
        raise Refusal(f"{p.name}: category columns are {[c for _, c in columns]}")
    for r in rows[header_at + 1:]:
        country = norm(r.get(0))
        if not country:
            continue
        if country.startswith(("Table Key", "Notes", "Source", "- Represents")):
            break
        if country not in AWAITING_COUNTRIES:
            raise Refusal(f"{p.name}: unexpected country row {country!r}")
        for c, code in columns:
            n = cell_int(r.get(c))
            if n is None:
                raise Refusal(f"{p.name}: {country} {code} is blank")
            p.rows.append({"country": country, "category": code, "count": n})
    reconcile_awaiting(p, [code for _, code in categories])


def reconcile_awaiting(p: Parsed, codes: list[str] | None = None) -> None:
    codes = codes or [code for _, code in AWAITING_CATEGORIES]
    countries = {r["country"] for r in p.rows}
    if countries != AWAITING_COUNTRIES:
        raise Refusal(f"{p.name}: countries are {sorted(countries)}")
    by = {(r["country"], r["category"]): r["count"] for r in p.rows}
    parts = sorted(AWAITING_COUNTRIES - {"TOTAL"})
    for code in codes:
        summed = sum(by[(c, code)] for c in parts)
        if summed != by[("TOTAL", code)]:
            raise Refusal(f"{p.name}: {code} countries sum to {summed:,} against a "
                          f"TOTAL row of {by[('TOTAL', code)]:,}")
    for c in AWAITING_COUNTRIES:
        summed = sum(by[(c, code)] for code in codes if code != "TOTAL")
        if summed != by[(c, "TOTAL")]:
            raise Refusal(f"{p.name}: {c} categories sum to {summed:,} against a "
                          f"TOTAL column of {by[(c, 'TOTAL')]:,}")


# ---------------------------------------------------------------------------
# i140_class_country
# ---------------------------------------------------------------------------

def sheet_country(name: str) -> str:
    """`India FY26` -> India, `Vietnam 2026` -> Vietnam, `All Countries FY26` -> All Countries, and FY2024's
    `All_Countries_FY24` -> All Countries."""
    return re.sub(r"\s+(FY\s?\d{2,4}|\d{4})$", "", name.strip().replace("_", " "), flags=re.I).strip()


# USCIS's own tables sometimes miss their total by a count (FY2024 Q4: China's 2016 preferences sum to 16,987 against
# 16,988). A misread column is off by thousands; a gap this small is the file's own rounding, kept as printed with a note.
OWN_ROUNDING = 0.0005


def parse_i140_class_country(sheets: list[tuple[str, list[dict[int, str]]]],
                             listed: Listed) -> Parsed:
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    p.as_of = f"{listed.fy}-Q{listed.quarter}"
    for name, rows in sheets:
        country = sheet_country(name)
        header_at = None
        for i, r in enumerate(rows):
            if norm(r.get(0)).startswith("Petitions by Employment Preference"):
                header_at = i
                break
        if header_at is None:
            raise Refusal(f"{listed.name}: sheet {name!r} has no year header")
        header = rows[header_at]
        years: list[tuple[int, int]] = []
        total_col = None
        for c in sorted(k for k in header if k > 0):
            label = norm(header[c])
            m = YEAR_RE.match(label)
            if m:
                years.append((c, int(m.group(1))))
            elif label.upper() == "TOTAL":
                total_col = c
        fys = [fy for _, fy in years]
        if len(years) < 3 or total_col is None or fys != list(range(fys[0], fys[0] + len(fys))):
            raise Refusal(f"{listed.name}: sheet {name!r} header years are {fys} (TOTAL column: {total_col})")
        preference, approvals_block = "ALL", False
        for r in rows[header_at + 1:]:
            label = norm(r.get(0))
            if not label:
                continue
            if label.startswith(("Table Key", "References", "Notes", "Source")):
                break
            has_numbers = any(r.get(c) not in (None, "") for c, _ in years)
            pm = PREFERENCE_RE.search(label)
            if pm:
                preference, approvals_block = pm.group(1), False
                if has_numbers:
                    p.rows += measure_rows(country, preference, "total", r, years, total_col, p)
                continue
            if label.lower().startswith("other and unknown"):
                preference, approvals_block = "OTHER", False
                if has_numbers:
                    p.rows += measure_rows(country, preference, "total", r, years, total_col, p)
                continue
            if label.lower().startswith("approvals by category"):
                approvals_block = True
                continue
            if not has_numbers:
                continue
            if approvals_block:
                cm = CLASS_CODE_RE.search(label)
                if not cm:
                    raise Refusal(f"{listed.name}: no class code in {label!r}")
                measure = f"approved_{cm.group(1)}"
            else:
                low = label.lower()
                if low in ("total", "total petitions"):
                    measure = "total"
                elif low == "approved":
                    measure = "approved"
                elif low == "denied":
                    measure = "denied"
                elif low.startswith("pending"):
                    measure = "pending"
                else:
                    raise Refusal(f"{listed.name}: unrecognised row {label!r} in {name!r}")
            p.rows += measure_rows(country, preference, measure, r, years, total_col, p)
    reconcile_class_country(p)
    return p


def measure_rows(country: str, preference: str, measure: str, r: dict[int, str],
                 years: list[tuple[int, int]], total_col: int, p: Parsed) -> list[dict]:
    out = []
    summed = 0
    for c, fy in years:
        n = cell_int(r.get(c))
        if n is None:
            # USCIS leaves a class-approval cell EMPTY where nothing was
            # approved (Philippines E12 in 2018, for one). Read as zero, and
            # let the TOTAL column below say whether that was right.
            p.notes.append(f"{country} {preference} {measure} {fy} blank, read as 0")
            n = 0
        summed += n
        out.append({"country": country, "preference": preference,
                    "measure": measure, "fy": fy, "count": n})
    published = cell_int(r.get(total_col))
    # The TOTAL column is the sum of the years, printed by USCIS. A parse that
    # read the wrong columns cannot reproduce it.
    if published is not None and published != summed:
        raise Refusal(f"{p.name}: {country} {preference} {measure} years sum to "
                      f"{summed:,} against a TOTAL column of {published:,}")
    return out


def reconcile_class_country(p: Parsed) -> None:
    by: dict[tuple[str, str, str, int], int] = {
        (r["country"], r["preference"], r["measure"], r["fy"]): r["count"] for r in p.rows}
    countries = {r["country"] for r in p.rows}
    if "All Countries" not in countries or len(countries) < 2:
        raise Refusal(f"{p.name}: sheets held {sorted(countries)}")
    years = sorted({r["fy"] for r in p.rows})
    for country in countries:
        for fy in years:
            for pref in ("ALL", "EB1", "EB2", "EB3", "OTHER"):
                t = by.get((country, pref, "total", fy))
                if t is None:
                    raise Refusal(f"{p.name}: {country} {pref} has no total for {fy}")
                parts = sum(by.get((country, pref, m, fy), 0)
                            for m in ("approved", "denied", "pending"))
                if parts != t:
                    raise Refusal(f"{p.name}: {country} {pref} {fy}: approved+denied+pending "
                                  f"{parts:,} against a total of {t:,}")
            prefs = sum(by[(country, pr, "total", fy)] for pr in ("EB1", "EB2", "EB3", "OTHER"))
            printed = by[(country, "ALL", "total", fy)]
            if prefs != printed:
                if abs(prefs - printed) > max(1, round(printed * OWN_ROUNDING)):
                    raise Refusal(f"{p.name}: {country} {fy}: preferences sum to {prefs:,} against {printed:,}")
                p.notes.append(f"{country} {fy}: preferences sum to {prefs:,} against {printed:,} in USCIS's own "
                               "file; kept as printed")
            # Approvals by class must sum to the preference's approvals.
            for pref in ("EB1", "EB2", "EB3"):
                classes = sum(v for (c, pr, m, y), v in by.items()
                              if c == country and pr == pref and y == fy
                              and m.startswith("approved_"))
                if classes != by[(country, pref, "approved", fy)]:
                    raise Refusal(f"{p.name}: {country} {pref} {fy}: classes sum to "
                                  f"{classes:,} against approved {by[(country, pref, 'approved', fy)]:,}")


# ---------------------------------------------------------------------------
# i765_categories
# ---------------------------------------------------------------------------

def i765_markers(rows: list[dict[int, str]]) -> dict[str, str]:
    """The footnote markers this file glues to its codes, from its own reference lines.

    FY2026 Q3: `5 I-765 EAD Eligibility Category where the statutory or
    regulatory basis is mandatory.` and 6 for discretionary. FY2025 Q1 has
    none; the yearly FY24 file used 4 and 5. Read, never assumed.
    """
    out: dict[str, str] = {}
    for r in rows:
        m = I765_MARKER_RE.match(norm(r.get(0)))
        if m:
            out[m.group(1)] = m.group(2).lower()
    return out


def i765_code(raw: str, markers: dict[str, str], name: str) -> tuple[str, str | None]:
    """`A025` -> ('A02', 'mandatory') when 5 marks mandatory; `C031`, `C09P` unchanged; junk refused.

    A final digit is a marker only when the file names it as one and what's
    left is a letter and two digits. Codes that really end in a digit (C011,
    C031 to C033, C091, C171 to C173) are taken as they are.
    """
    s = norm(raw).upper()
    if s in I765_DIGIT_CODES:
        return s, None
    for marker, discretion in markers.items():
        if s.endswith(marker) and re.fullmatch(r"[AC]\d{2}", s[:-len(marker)]):
            return s[:-len(marker)], discretion
    if not I765_CODE_RE.match(s):
        raise Refusal(f"{name}: {raw!r} is not an eligibility code")
    if len(s) == 4 and s[-1].isdigit():
        raise Refusal(f"{name}: {raw!r} ends in a digit no reference line explains (a footnote marker?)")
    return s, None


def heading_columns(groups: dict[int, str], header: dict[int, str], first: int, name: str,
                    group_rx: dict[str, str], measure_rx: dict[str, str]) -> dict[str, int]:
    """`{group}_{measure}` -> column, read from a two-row heading by its words.

    A measure sits under the nearest group heading at or left of its column. A
    heading that names no known group or measure, or a pair named twice, is
    refused, so a moved or renamed column stops the load.
    """
    starts = sorted((c, heading(v)) for c, v in groups.items() if c >= first and heading(v))
    out: dict[str, int] = {}
    for c in sorted(k for k in header if k >= first):
        label = heading(header[c])
        if not label:
            continue
        measure = next((m for m, rx in measure_rx.items() if re.search(rx, label, re.I)), None)
        over = next((g for gc, g in reversed(starts) if gc <= c), "")
        group = next((g for g, rx in group_rx.items() if re.search(rx, over, re.I)), None)
        if measure is None or group is None:
            raise Refusal(f"{name}: column {c} is headed {over!r} / {label!r}, which this reader doesn't know")
        key = f"{group}_{measure}"
        if key in out:
            raise Refusal(f"{name}: two columns are headed {over!r} / {label!r}")
        out[key] = c
    return out


def parse_i765_categories(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    rows, header_at = find_sheet(sheets, listed.name, "an 'EAD Eligibility Category' header",
                                 lambda r: norm(r.get(0)) == "EAD Eligibility Category")
    for r in rows[:header_at]:
        qb = quarter_bounds(norm(r.get(0)))
        if qb:
            p.quarter_start, p.quarter_end = qb
            break
    check_quarter_end(listed.name, p.quarter_end, listed.fy, listed.quarter)
    header = rows[header_at]
    if heading(header.get(1)) != "EAD Category Description":
        raise Refusal(f"{listed.name}: column 1 is headed {norm(header.get(1))!r}, not the category description")
    cols = heading_columns(rows[header_at - 1], header, 2, listed.name,
                           I765_FILING_HEADINGS, I765_MEASURE_HEADINGS)
    if set(cols) != set(I765_COLUMNS):
        raise Refusal(f"{listed.name}: columns {sorted(set(I765_COLUMNS) - set(cols))} are missing")
    markers = i765_markers(rows[header_at + 1:])
    if markers:
        p.notes.append("footnote markers " + ", ".join(f"{k} {v}" for k, v in sorted(markers.items())))
    for r in rows[header_at + 1:]:
        first = norm(r.get(0))
        if not first:
            continue
        if first.startswith(("Table Key", "Reference", "Note", "Source")):
            break
        if first.lower() == "total":
            code, discretion, description = "ALL", None, "All eligibility categories"
        else:
            code, discretion = i765_code(first, markers, listed.name)
            description = norm(r.get(1))
            if not description:
                raise Refusal(f"{listed.name}: code {first!r} has no description")
        row: dict = {"code": code, "description": description, "discretion": discretion,
                     "withheld": {k: str(r.get(c)).strip() for k, c in cols.items() if withheld(r.get(c))}}
        row["suppressed"] = len(row["withheld"])
        for k, c in cols.items():
            row[k] = strict_count(r.get(c), f"{listed.name} {code} {k}")
        p.rows.append(row)
    reconcile_i765(p)
    return p


def reconcile_i765(p: Parsed) -> None:
    codes = [r["code"] for r in p.rows]
    dupes = sorted({c for c in codes if codes.count(c) > 1})
    if dupes:
        raise Refusal(f"{p.name}: codes {dupes} appear twice (a footnote marker read as part of a code?)")
    by = {r["code"]: r for r in p.rows}
    for must in ("ALL", "C08", "C09", "C26", "C33"):
        if must not in by:
            raise Refusal(f"{p.name}: no {must} row")
    parts = [r for r in p.rows if r["code"] != "ALL"]
    if len(parts) < 40:
        raise Refusal(f"{p.name}: only {len(parts)} eligibility codes; expected 40 or more")
    # Each row's TOTAL group is its four filing types added up, exactly.
    for r in p.rows:
        for m in OFFICE_MEASURES:
            types = [r[f"{f}_{m}"] for f in I765_FILINGS[:-1]]
            whole = r[f"all_{m}"]
            if whole is None or any(v is None for v in types):
                continue
            if sum(types) != whole:
                raise Refusal(f"{p.name}: {r['code']} {m}: the filing types add up to {sum(types):,} "
                              f"against a total of {whole:,}")
    # The codes against the printed Total row: never more, and at most a few
    # less (1 to 4 in the pending columns in FY2026 Q3). Each D is 1 to 9 more
    # room; an H hides a value of any size, so it leaves only the floor.
    total = by["ALL"]
    for col in I765_COLUMNS:
        published = total[col]
        if published is None:
            continue
        held = sum(r[col] for r in parts if r[col] is not None)
        marks = [r["withheld"].get(col) for r in parts if r[col] is None]
        gap = published - held
        if gap < 0:
            raise Refusal(f"{p.name}: {col}: the codes add up to {held:,}, more than the printed Total {published:,}")
        room = I765_TOTAL_SLACK + 9 * sum(1 for m in marks if m == "D")
        if "H" not in marks and gap > room:
            raise Refusal(f"{p.name}: {col}: the codes add up to {held:,}, {gap:,} below the printed "
                          f"Total {published:,} (at most {room} allowed)")
        if gap:
            p.notes.append(f"{col}: codes {gap:,} below the Total")


#: Figures USCIS's own two files give further apart than the room allows, read by eye on Dec 29 2026: each office file adds
#: up to its own total, so it loads and the pair is noted. Held to both figures: any other reading is still refused.
KNOWN_APART: dict[tuple[str, str], tuple[int, int]] = {
    ("N400_performancedata_fy2014qtr2.csv", "Total mil_pending"): (3472, 3680),
    ("N400_performancedata_fy2018_qtr3.csv", "Total mil_received"): (705, 644),
    ("N400_performancedata_fy2019_qtr1.csv", "Total mil_received"): (648, 715),
    ("N400_performancedata_fy2019_qtr2.csv", "Total mil_received"): (734, 0),
    ("N400_performancedata_fy2020_qtr2.pdf", "Total civ_pending"): (697232, 675050),
    ("N400_performancedata_fy2020_qtr2.pdf", "Total mil_received"): (1280, 1226),
}


def compare_files(p: Parsed, what: str, mine: int | None, theirs: int | None, found: list[str],
                  *, exact: bool) -> None:
    """One figure against the all-forms file's: equal, or (unless `exact`) within CROSS_FILE_ROOM, noted.

    USCIS queries its files at different moments, and two of eighteen quarters
    read Nov 21 2026 disagree: FY2025 Q2's I-765 total by 2 received and 5
    pending, and FY2024 Q3's N-400 totals by up to 7,560 pending (1.6%), while
    each file's own totals add up. A figure from the wrong column or another
    quarter is further off than that; a disagreement inside it is put on the record.
    """
    if mine is None or theirs is None or mine == theirs:
        return
    room = 0 if exact else max(CROSS_FILE_FLOOR, round(CROSS_FILE_SHARE * theirs))
    if abs(mine - theirs) > room and KNOWN_APART.get((p.name, what)) != (mine, theirs):
        raise Refusal(f"{p.name}: {what} is {mine:,}; the all-forms file says {theirs:,}"
                      + (f" (more than {room:,} apart)" if room else ""))
    found.append(f"{what} {mine:,}, the all-forms file {theirs:,}")


def check_i765_against_all_forms(p: Parsed, forms: list[dict]) -> list[str]:
    """The all-forms file's four I-765 rows, against the codes they count; the disagreements allowed.

    Asylum is (c)(8), adjustment of status is (c)(9) with (c)(9)P (and (c)(9)1
    when listed), DACA is (c)(33): exact on all four measures in every quarter
    from FY2025 Q1 to FY2026 Q3, so held exact. The four rows together are the
    Total, which FY2025 Q2's all-forms file put 2 and 5 higher.
    """
    rows = [f for f in forms if f["form"] == "I-765"]
    by = {r["code"]: r for r in p.rows}
    found: list[str] = []
    for words, codes in I765_ALL_FORMS_ROWS:
        row = next((f for f in rows if words.lower() in f["title"].lower()), None)
        if row is None:
            raise Refusal(f"{p.name}: the all-forms file has no I-765 {words} row to check against")
        for m in OFFICE_MEASURES:
            parts = [by[c][f"all_{m}"] for c in codes if c in by]
            mine = None if any(v is None for v in parts) else sum(parts)
            compare_files(p, f"{'+'.join(c for c in codes if c in by)} {m} ({words})", mine, row[m], found, exact=True)
    for m in OFFICE_MEASURES:
        values = [f[m] for f in rows]
        theirs = None if any(v is None for v in values) else sum(values)
        compare_files(p, f"Total {m}", by["ALL"][f"all_{m}"], theirs, found, exact=False)
    return found


# ---------------------------------------------------------------------------
# i765_pending_days
# ---------------------------------------------------------------------------

def bucket_range(label: str, name: str) -> tuple[int, int | None]:
    """`60 or fewer` -> (0, 60), `61 - 90 days` -> (61, 90), `180 to 540 days` -> (180, 540), `541 or more days` -> (541, None).

    FY2023 Q1 and Q2 word them `60 Days or Fewer`, `Between 61 and 90 Days`
    and `180 Days or More`.
    """
    s = re.sub(r"\s+", " ", re.sub(r"\bdays?\b", " ", norm(label), flags=re.I)).strip().lower()
    m = re.fullmatch(r"(\d+) or fewer", s)
    if m:
        return 0, int(m.group(1))
    m = re.fullmatch(r"(\d+) ?(?:-|to) ?(\d+)", s) or re.fullmatch(r"between (\d+) and (\d+)", s)
    if m and int(m.group(1)) <= int(m.group(2)):
        return int(m.group(1)), int(m.group(2))
    m = re.fullmatch(r"(\d+) or more", s)
    if m:
        return int(m.group(1)), None
    raise Refusal(f"{name}: {label!r} is not a range of days this reader knows")


PENDING_SCOPES = {"c8": r"^\(c\)\(8\) Pending Asylum$", "all": r"^All Categories$"}
PENDING_FILINGS = {"initial": r"^Initial Applications$", "renewal": r"^Renewal Applications$"}


def parse_i765_pending_days(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """Pending I-765s by days waited, as of the quarter's last day.

    Five ranges through FY2025 Q4 (60 or fewer, 61-90, 91-121, 121-179 or
    122-179, 180 or more) and seven in FY2026 Q3 (30 or fewer up to 541 or
    more). The ranges are stored as printed, with their bounds; USCIS's own
    `91 - 121` and `121 - 179` share a day, which is allowed and nothing more.
    """
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    rows, header_at = find_sheet(sheets, listed.name, "a 'Number of Days Pending' header",
                                 lambda r: norm(r.get(0)) == "Number of Days Pending")
    printed = next((d for d in (as_of_date(norm(r.get(0))) for r in rows[:header_at]) if d), None)
    check_quarter_end(listed.name, printed, listed.fy, listed.quarter, snapshot=True)
    p.as_of = quarter_end(listed.fy, listed.quarter)
    cols = heading_columns(rows[header_at - 1], rows[header_at], 1, listed.name, PENDING_FILINGS, PENDING_SCOPES)
    if len(cols) != 4:
        raise Refusal(f"{listed.name}: columns {sorted(cols)}; expected initial and renewal, (c)(8) and all")
    total: dict[str, int] | None = None
    buckets: list[tuple[str, int, int | None, dict[str, int]]] = []
    for r in rows[header_at + 1:]:
        first = norm(r.get(0))
        if not first:
            continue
        if first.startswith(("Note", "Source", "Table Key", "Reference")):
            break
        counts: dict[str, int] = {}
        for k, c in cols.items():
            n = strict_count(r.get(c), f"{listed.name} {first!r} {k}")
            if n is None:
                raise Refusal(f"{listed.name}: {first!r} {k} is withheld; this file never withholds")
            counts[k] = n
        if first.lower() == "grand total":
            total = counts
            continue
        lo, hi = bucket_range(first, listed.name)
        buckets.append((first, lo, hi, counts))
    reconcile_pending_days(listed.name, total, buckets)
    for label, lo, hi, counts in buckets:
        for k, n in counts.items():
            filing, scope = k.split("_", 1)
            p.rows.append({"filing": filing, "scope": scope, "bucket": label,
                           "days_min": lo, "days_max": hi, "count": n})
    return p


def reconcile_pending_days(name: str, total: dict[str, int] | None,
                           buckets: list[tuple[str, int, int | None, dict[str, int]]]) -> None:
    if total is None:
        raise Refusal(f"{name}: no Grand Total row")
    if len(buckets) < 3:
        raise Refusal(f"{name}: only {len(buckets)} ranges of days")
    if buckets[0][1] != 0:
        raise Refusal(f"{name}: the first range starts at {buckets[0][1]} days, not 0")
    for (label, lo, hi, _), (nlabel, nlo, _, _) in zip(buckets, buckets[1:]):
        if hi is None:
            raise Refusal(f"{name}: {label!r} is open-ended but {nlabel!r} follows it")
        if nlo not in (hi, hi + 1):
            raise Refusal(f"{name}: {label!r} then {nlabel!r} leaves a gap or an overlap")
    if buckets[-1][2] is not None:
        raise Refusal(f"{name}: the last range {buckets[-1][0]!r} has an end; nothing counts the longest waits")
    for k, want in total.items():
        got = sum(counts[k] for _, _, _, counts in buckets)
        if got != want:
            raise Refusal(f"{name}: {k}: the ranges add up to {got:,} against a Grand Total of {want:,}")


# ---------------------------------------------------------------------------
# net_backlog
# ---------------------------------------------------------------------------

def backlog_value(v: object, where: str) -> int | None:
    """A net backlog figure: N/A is None, `-` is 0, and anything not a multiple of 100 is refused."""
    n = strict_count(v, where)
    if n is not None and n % 100:
        raise Refusal(f"{where}: {n:,} isn't rounded to the hundred, as every figure here is")
    return n


def parse_net_backlog(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """The net backlog by form and the frontlog, from one workbook or (FY2023 Q4) one csv file each.

    Net backlog: cases pending past USCIS's target time, less the delays the
    applicant caused (evidence requests, intents to deny) and cases waiting on
    a visa number. Frontlog: applications not yet opened at the quarter's end,
    with no breakdown by form. Every backlog figure is rounded to the hundred;
    the frontlog often isn't (77,291 in FY2024 Q2, 247,974 in FY2025 Q4).
    """
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name, as_of=quarter_end(listed.fy, listed.quarter))
    name = listed.name.lower()
    if "backlog" in name:
        p.rows += parse_backlog_sheet(sheets, listed)
    if "frontlog" in name:
        p.rows += parse_frontlog_sheet(sheets, listed)
    reconcile_backlog(p)
    return p


def parse_backlog_sheet(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> list[dict]:
    rows, header_at = find_sheet(
        sheets, listed.name, "a 'Category and Form Number' / 'Net Backlog' header",
        lambda r: norm(r.get(0)) == "Category and Form Number" and heading(r.get(2)).startswith("Net Backlog"))
    printed = next((d for d in (as_of_date(norm(r.get(0))) for r in rows[:header_at]) if d), None)
    check_quarter_end(listed.name, printed, listed.fy, listed.quarter, snapshot=True)
    if heading(rows[header_at].get(1)) != "Description":
        raise Refusal(f"{listed.name}: column 1 is headed {norm(rows[header_at].get(1))!r}, not Description")
    out: list[dict] = []
    category = ""
    for r in rows[header_at + 1:]:
        first = norm(r.get(0))
        if not first:
            continue
        if first.startswith(("Table Key", "References", "Notes", "Source")):
            break
        title, raw = norm(r.get(1)), norm(r.get(2))
        if not title and not raw:
            category = strip_footnote(first)
            continue
        if first == "TOTAL":
            form, title, cat = "TOTAL", "All forms", ""
        else:
            form, cat = strip_footnote(first), category
            if not title:
                raise Refusal(f"{listed.name}: form {first!r} has no title")
        out.append({"measure": "net_backlog", "form": form, "title": title, "category": cat,
                    "value": backlog_value(r.get(2), f"{listed.name} {form} {title}")})
    return out


def parse_frontlog_sheet(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> list[dict]:
    rows, at = find_sheet(sheets, listed.name, "an 'All Forms Frontlog' row",
                          lambda r: heading(r.get(0)) == "All Forms Frontlog")
    # The workbook prints the date in its title ("Frontlog for All Forms as of
    # June 30, 2026"); the csv on a line of its own ("As of September 30,2023").
    printed = next((d for d in (as_of_date(norm(r.get(0))) for r in rows[:at]) if d), None)
    check_quarter_end(listed.name, printed, listed.fy, listed.quarter, snapshot=True)
    col = next((c for r in reversed(rows[:at]) for c, v in r.items() if norm(v) == "Total"), None)
    if col is None:
        raise Refusal(f"{listed.name}: no 'Total' heading over the frontlog")
    # The one figure here USCIS doesn't always round: FY2024 Q2 printed 77,291
    # under a note saying it rounds to the hundred, and four quarters since are
    # unrounded too. It has no parts to add up, so it's taken as printed.
    return [{"measure": "frontlog", "form": "ALL", "title": "All forms", "category": "",
             "value": strict_count(rows[at].get(col), f"{listed.name} frontlog")}]


def reconcile_backlog(p: Parsed) -> None:
    keys = [(r["measure"], r["form"], r["title"]) for r in p.rows]
    dupes = sorted({k for k in keys if keys.count(k) > 1})
    if dupes:
        raise Refusal(f"{p.name}: duplicate rows {dupes[:3]}")
    backlog = [r for r in p.rows if r["measure"] == "net_backlog"]
    if not backlog:
        return
    forms = {r["form"] for r in backlog}
    for must in ("TOTAL", "I-140", "I-485", "I-765", "N-400"):
        if must not in forms:
            raise Refusal(f"{p.name}: {must} missing from the net backlog sheet")
    if len(backlog) < 40:
        raise Refusal(f"{p.name}: only {len(backlog)} net backlog rows; expected 40 or more")
    total = next(r["value"] for r in backlog if r["form"] == "TOTAL")
    if total is None:
        raise Refusal(f"{p.name}: the TOTAL row prints N/A, so the forms can't be checked against it")
    held = sum(r["value"] or 0 for r in backlog if r["form"] != "TOTAL")
    gap = total - held
    # Rounding each form to the hundred leaves a total a few hundred off its
    # parts; a dropped row or a shifted column is far more.
    if abs(gap) > BACKLOG_TOTAL_SLACK * total:
        raise Refusal(f"{p.name}: the forms add up to {held:,} against a total of {total:,} "
                      f"({gap:+,}, over {BACKLOG_TOTAL_SLACK:.1%})")
    if gap:
        p.notes.append(f"the forms add up to {gap:+,} off the total of {total:,}")


# ---------------------------------------------------------------------------
# i907_premium
# ---------------------------------------------------------------------------

I907_COLUMNS = {"concurrent": "Concurrent", "upgrade": "Upgrade", "total": "Total"}


def parse_i907_premium(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """Premium processing requests by form: with the petition ("concurrent") or added to a pending one ("upgrade")."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    rows, header_at = find_sheet(sheets, listed.name, "a 'Form Number' header",
                                 lambda r: norm(r.get(0)) == "Form Number")
    for r in rows[:header_at]:
        qb = quarter_bounds(norm(r.get(0)))
        if qb:
            p.quarter_start, p.quarter_end = qb
            break
    check_quarter_end(listed.name, p.quarter_end, listed.fy, listed.quarter)
    header = rows[header_at]
    if heading(header.get(1)) != "Description":
        raise Refusal(f"{listed.name}: column 1 is headed {norm(header.get(1))!r}, not Description")
    cols = {k: c for k, label in I907_COLUMNS.items() for c, v in header.items() if heading(v) == label}
    if set(cols) != set(I907_COLUMNS) or len(set(cols.values())) != 3:
        raise Refusal(f"{listed.name}: headings {[norm(v) for v in header.values()]}; "
                      "expected Concurrent, Upgrade and Total")
    for r in rows[header_at + 1:]:
        first = norm(r.get(0))
        if not first:
            continue
        if first.startswith(("References", "Notes", "Source", "Table Key")):
            break
        if first.lower() == "grand total":
            form, title = "ALL", "All forms"
        else:
            form, title = strip_footnote(first), norm(r.get(1))
            if not FORM_RE.match(form) or not title:
                raise Refusal(f"{listed.name}: {first!r} / {title!r} is not a form and its title")
        row = {"form": form, "title": title}
        for k, c in cols.items():
            n = strict_count(r.get(c), f"{listed.name} {form} {k}")
            if n is None:
                raise Refusal(f"{listed.name}: {form} {k} is withheld; this file never withholds")
            row[k] = n
        p.rows.append(row)
    reconcile_i907(p)
    return p


def reconcile_i907(p: Parsed) -> None:
    forms = [r["form"] for r in p.rows]
    if len(set(forms)) != len(forms):
        raise Refusal(f"{p.name}: a form appears twice")
    for must in ("ALL", "I-129", "I-140"):
        if must not in forms:
            raise Refusal(f"{p.name}: no {must} row")
    for r in p.rows:
        if r["concurrent"] + r["upgrade"] != r["total"]:
            raise Refusal(f"{p.name}: {r['form']}: concurrent {r['concurrent']:,} and upgrade "
                          f"{r['upgrade']:,} against a total of {r['total']:,}")
    total = next(r for r in p.rows if r["form"] == "ALL")
    for k in I907_COLUMNS:
        held = sum(r[k] for r in p.rows if r["form"] != "ALL")
        if held != total[k]:
            raise Refusal(f"{p.name}: {k}: the forms add up to {held:,} against a Grand Total of {total[k]:,}")


# ---------------------------------------------------------------------------
# n400_offices against the all-forms file
# ---------------------------------------------------------------------------

#: How the all-forms file names the military's N-400 row: "Application for Naturalization (Military)" since FY2020,
#: "Military Naturalization" beside "Non-Military Naturalization" from FY2014 to FY2019.
_MILITARY_N400 = re.compile(r"(?<!non-)military", re.I)


def check_n400_against_all_forms(p: Parsed, forms: list[dict]) -> list[str]:
    """The office file's Total row against the all-forms file's two N-400 rows, civilian and military.

    Equal in ten of the eleven quarters from FY2024 Q1; FY2024 Q3's differ on
    every measure, by up to 1.6%, while the office file's offices add up to its own Total.
    """
    total = next(r for r in p.rows if r["code"] == "ALL")
    n400 = [f for f in forms if f["form"] == "N-400"]
    mil = next((f for f in n400 if _MILITARY_N400.search(f["title"])), None)
    civ = next((f for f in n400 if not _MILITARY_N400.search(f["title"])), None)
    if civ is None or mil is None:
        raise Refusal(f"{p.name}: the all-forms file lacks an N-400 civilian or military row to check against")
    found: list[str] = []
    for group, row in (("civ", civ), ("mil", mil)):
        for m in OFFICE_MEASURES:
            compare_files(p, f"Total {group}_{m}", total[f"{group}_{m}"], row[m], found, exact=False)
    return found


def check_i130_against_all_forms(p: Parsed, forms: list[dict]) -> list[str]:
    """The office file's Grand Total against the all-forms file's two I-130 rows, immediate relatives and the rest."""
    total = next(r for r in p.rows if r["code"] == "ALL")
    i130 = [f for f in forms if f["form"] == "I-130"]
    imm = next((f for f in i130 if "immediate relative" in f["title"].lower()), None)
    oth = next((f for f in i130 if f is not imm), None)
    if imm is None or oth is None:
        return []   # one I-130 row before USCIS split it: nothing to set the two groups against
    found: list[str] = []
    for group, row in (("imm", imm), ("oth", oth)):
        for m in OFFICE_MEASURES:
            compare_files(p, f"Total {group}_{m}", total[f"{group}_{m}"], row[m], found, exact=False)
    return found


CROSS_CHECKS = {"i765_categories": check_i765_against_all_forms,
                "n400_offices": check_n400_against_all_forms,
                "i130_offices": check_i130_against_all_forms}


def cross_check(p: Parsed, forms: list[dict] | None) -> str:
    """Check a parse against the all-forms file's quarter where one is held; say what happened."""
    check = CROSS_CHECKS.get(p.kind)
    if check is None:
        return ""
    if forms is None:
        return f"not checked against the all-forms file (its FY{p.fy} Q{p.quarter} rows aren't held)"
    found = check(p, forms)
    if not found:
        return "matches the all-forms file"
    return "DIFFERS from the all-forms file, within the room allowed: " + "; ".join(found)


# ---------------------------------------------------------------------------
# The ten figure reports: DACA, TPS, U, T, VAWA, SIJ, the waivers and EB-5
# ---------------------------------------------------------------------------

# Each prints a small grid of its own shape, so all of them land in one long table (uscis_quarterly_figures), one
# figure a row. A row says which report printed it (family, fy, quarter), which of its tables (breakdown), who or
# what it counts (item, and item2 where the grid has a second side), the days it covers (span and period), and what
# was counted (measure).
#
# THE SPAN IS PART OF THE FIGURE. One sheet prints whole years, this year's quarters and the year so far side by side,
# so a reader who sums a column counts the same petition three times. A period is written as:
#   month          2026-09        the calendar month
#   quarter        2026Q3         the fiscal quarter, which is the report's own only when the two match
#   fiscal_year    2025           a whole fiscal year
#   year_to_date   2026           this fiscal year up to the report's quarter
#   cumulative     2026-09-30     since the program's first day, up to this one
#   snapshot       2026-09-30     how many there were on this day
# `pending` counts what's waiting on the span's last day whatever the span, so it's never added across periods.
#
# EVERY REPORT'S OWN PRINTING IS KEPT. USCIS restates earlier periods: the VAWA receipts for October to December 2025
# were 12,496 in that quarter's file and 18,518 one file later. A page reads each period from the newest report.
FIGURE_FAMILIES = frozenset({"daca_active", "daca_requests", "tps", "u_visa", "t_visa", "vawa", "sij", "sij_timing",
                             "waivers", "eb5_receipts"})
# The families whose sheet carries a row for every year since the first.
FIGURE_HISTORIES = frozenset({"u_visa", "t_visa", "vawa", "sij"})
FIGURE_COLUMNS = ["quarter_end", "breakdown", "item", "item2", "span", "period", "measure", "value", "withheld"]
FIGURES_TABLE = "uscis_quarterly_figures"
# Why a cell holds no count, as USCIS's table keys put it: D "Disclosure standards not met", H "Replaces the value
# from which one could deduce the value of D", NA "Not available" (a parent's VAWA petition before the form had the
# box). Stored as the mark with an empty value, because a zero would be a claim USCIS didn't make.
WITHHELD_MARKS = {"D": "D", "H": "H", "NA": "NA", "N/A": "NA", "n/a": "NA"}
NOTES_START = re.compile(r"^(?:Table Key|References?|Notes?(?:\(s\))?|Sources?(?:\(s\))?)\b", re.I)
FLOW_MEASURES = {"received": r"^(?:(?:Petitions|Applications|Forms) )?Received$", "approved": r"^Approved$",
                 "denied": r"^Denied$", "pending": r"^Pending$"}
BFD_MEASURES = {"bfd_granted": r"^BFD Granted$", "bfd_ineligible": r"^BFD Ineligible$"}
DACA_MEASURES = {"accepted": r"^Requests Accepted$", "rejected": r"^Requests Rejected$",
                 "received": r"^Total Requests Received$", "approved": r"^Approved$", "denied": r"^Denied$",
                 "pending": r"^Pending$"}
# The people each sheet counts, by the words over their columns. "all" is the sum of the others.
FAMILY_GROUPS = {"principal": r"^Victims of ", "family": r"^Family Members", "all": r"^Fiscal Year Total"}
VAWA_GROUPS = {"spouse": r"^Self-Petitioning Spouse", "child": r"^Self-Petitioning Child",
               "parent": r"^Self-Petitioning Parent", "all": r"^Fiscal Year Total"}
# Two metro-area tables add up to about 40,000 more people than the report's own total (every other quarter is
# within rounding). There's no telling which rows are wrong, so those two tables are left out, by name.
DACA_METRO_FAULT = frozenset({(2024, 2), (2024, 3)})
# The FY2024 Q3 file's 2019 row has 39,409 requests pending, and its own first requests and renewals come to 39,613.
# Nothing says which is wrong, so that row's pending is left out; every other file's 2019 row adds up.
DACA_ROW_FAULTS = {(2024, 3): ("2019", "pending")}
EB5_MONTHS = ("October", "November", "December", "January", "February", "March",
              "April", "May", "June", "July", "August", "September")


def marked_count(v: object, where: str) -> tuple[int | None, str]:
    """A count and "", or None and USCIS's mark for a cell it held back. Anything else, a blank included, is refused."""
    s = norm(v)
    if s in WITHHELD_MARKS:
        return None, WITHHELD_MARKS[s]
    return strict_count("-" if s in ("\u2212", "\u2013", "\u2014") else s, where), ""


def figure_row(breakdown: str, item: str, span: str, period: str, measure: str, got: tuple[int | float | None, str],
               item2: str = "") -> dict:
    return {"breakdown": breakdown, "item": item, "item2": item2, "span": span, "period": period,
            "measure": measure, "value": got[0], "withheld": got[1]}


def measure_columns(header: dict[int, str], measures: dict[str, str], name: str, first: int = 1) -> dict[int, str]:
    """Which measure each column holds, by its heading. A heading that matches none of them is refused."""
    out = {}
    for c, v in header.items():
        if c < first or not norm(v):
            continue
        hit = next((m for m, rx in measures.items() if re.search(rx, heading(v))), None)
        if hit is None:
            raise Refusal(f"{name}: unknown heading {norm(v)!r}")
        out[c] = hit
    return out


def grouped_columns(over: dict[int, str], header: dict[int, str], groups: dict[str, str], measures: dict[str, str],
                    name: str) -> dict[int, tuple[str, str]]:
    """Column -> (item, measure) for a grid with a heading over each block of measures. Every block must be whole."""
    cols = measure_columns(header, measures, name)
    starts = []
    for c, v in sorted(over.items()):
        if c == 0 or not norm(v):
            continue
        hit = next((g for g, rx in groups.items() if re.search(rx, heading(v))), None)
        if hit is None:
            raise Refusal(f"{name}: unknown group heading {norm(v)[:80]!r}")
        starts.append((c, hit))
    out = {c: (next((g for at, g in reversed(starts) if at <= c), ""), m) for c, m in cols.items()}
    want = {(g, m) for g in groups for m in measures}
    if set(out.values()) != want or len(out) != len(want):
        raise Refusal(f"{name}: the columns read as {sorted(set(out.values()))}, not one of each measure in each group")
    return out


def body_rows(rows: list[dict[int, str]], start: int):
    """The grid's rows, up to the table key and notes under it, blank rows left out."""
    for r in rows[start:]:
        if NOTES_START.match(norm(r.get(0))):
            return
        if any(norm(v) for v in r.values()):
            yield r


def has_figures(r: dict[int, str]) -> bool:
    return any(norm(v) for c, v in r.items() if c)


def reconcile_sum(where: str, parts: list[dict], total: dict, *, slack: int = 0, notes: list[str] | None = None) -> None:
    """The parts must add up to the total USCIS printed. With cells held back they may fall short of it, by at most
    9 for each D (a count of 1 to 9); an H can hide any number.

    `slack` is for a sheet that is itself a little off. Given `notes`, a difference inside it is written there.
    """
    if total["value"] is None:
        return
    got = sum(r["value"] or 0 for r in parts)
    marks = [r["withheld"] for r in parts if r["withheld"]]
    hidden = float("inf") if "H" in marks else 9 * marks.count("D")
    if got > total["value"] + slack or got + hidden < total["value"] - slack:
        raise Refusal(f"{where}: the parts add up to {got:,}, not the {total['value']:,} USCIS printed")
    if notes is not None and (got > total["value"] or (not hidden and got < total["value"])):
        notes.append(f"{where}: the parts add up to {got:,}, USCIS's total is {total['value']:,}")


def check_figure_keys(p: Parsed) -> None:
    seen = set()
    for r in p.rows:
        key = tuple(r[c] for c in ("breakdown", "item", "item2", "period", "measure"))
        if not r["item"]:
            raise Refusal(f"{p.name}: a {r['breakdown']} row has figures and no name")
        if key in seen:
            raise Refusal(f"{p.name}: {' / '.join(k for k in key if k)} is printed twice")
        seen.add(key)


def period_of(label: str, listed: Listed) -> tuple[str, str] | None:
    """A period table's row label -> (span, period). The year's total is the year so far until its last quarter."""
    if re.fullmatch(r"\d{4}", label):
        year = int(label)
        if year > listed.fy:
            raise Refusal(f"{listed.name}: a row for {year}, after the report's own year")
        return ("year_to_date" if year == listed.fy and listed.quarter < 4 else "fiscal_year"), label
    m = re.match(r"^Q([1-4])\.? [A-Z][a-z]+ ?- ?[A-Z][a-z]+$", label)
    if m:
        return "quarter", f"{listed.fy}Q{m.group(1)}"
    m = re.fullmatch(r"(?:TOTAL|Total|(?:Receipt )?Fiscal Year (\d{4}) ?- ?Total)", label)
    if m:
        if m.group(1) and int(m.group(1)) != listed.fy:
            raise Refusal(f"{listed.name}: its total is for fiscal year {m.group(1)}")
        return ("fiscal_year" if listed.quarter == 4 else "year_to_date"), str(listed.fy)
    return None


def parse_periods(rows: list[dict[int, str]], header_at: int, listed: Listed, breakdown: str,
                  cols: dict[int, tuple[str, str]]) -> list[dict]:
    """A grid with a row a year, a row for each quarter of this one and the year's total."""
    name, out = listed.name, []
    for r in rows[:header_at]:
        m = re.search(r"\bFiscal Years? \d{4} ?- ?(\d{4})\b", norm(r.get(0)))
        if m and int(m.group(1)) != listed.fy:
            raise Refusal(f"{name}: the sheet runs to fiscal year {m.group(1)}, not {listed.fy} as its name says")
    quarters = set()
    for r in body_rows(rows, header_at + 1):
        label = norm(r.get(0))
        at = period_of(label, listed)
        if not has_figures(r):
            if at and at[0] == "quarter" and int(at[1][-1]) <= listed.quarter:
                raise Refusal(f"{name}: {label} is blank, and the report covers it")
            continue
        if at is None:
            raise Refusal(f"{name}: {label!r} is not a period")
        if at[0] == "quarter":
            quarters.add(int(at[1][-1]))
        out += [figure_row(breakdown, item, *at, m, marked_count(r.get(c), f"{name} {label} {item} {m}"))
                for c, (item, m) in cols.items()]
    if quarters != set(range(1, listed.quarter + 1)):
        raise Refusal(f"{name}: figures for quarters {sorted(quarters)}, not 1 to {listed.quarter} as its name says")
    return out


def reconcile_periods(name: str, rows: list[dict], fy: int, quarter: int) -> None:
    """The groups add up to "all", and the quarters to the year's total. Pending is the last quarter's, never a sum."""
    by = {(r["item"], r["period"], r["measure"]): r for r in rows}
    items = {r["item"] for r in rows}
    for (item, period, m), total in by.items():
        if item == "all" and len(items) > 1:
            reconcile_sum(f"{name} {period} {m}", [by[(i, period, m)] for i in sorted(items - {"all"})], total)
        if period == str(fy):
            parts = [by[(item, f"{fy}Q{q}", m)] for q in range(1, quarter + 1)]
            reconcile_sum(f"{name} {item} {m} by quarter", parts[-1:] if m == "pending" else parts, total)


def period_kind(sheets_wanted: tuple[tuple[str, dict[str, str], dict[str, str]], ...]):
    """A parser for a report made of period grids: (breakdown, groups, measures) for each of its sheets."""
    def parse(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
        p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
        for breakdown, groups, measures in sheets_wanted:
            first = next(iter(measures.values()))
            rows, at = find_sheet(sheets, listed.name, f"a {breakdown} table",
                                  lambda r, rx=first: norm(r.get(0)) == "Period" and bool(re.search(rx, heading(r.get(1)))))
            got = parse_periods(rows, at, listed, breakdown,
                                grouped_columns(rows[at - 1], rows[at], groups, measures, listed.name))
            reconcile_periods(f"{listed.name} {breakdown}", got, listed.fy, listed.quarter)
            p.rows += got
        check_figure_keys(p)
        return p
    return parse


def parse_tps(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """The I-821 by country of designation: a block of four measures a quarter, then the year so far."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    name = listed.name
    rows, at = find_sheet(sheets, name, "a 'Country of Designation' header",
                          lambda r: norm(r.get(0)) == "Country of Designation")
    printed = [c for c, v in rows[at - 1].items() if c and norm(v)]
    groups = {f"{listed.fy}Q{n}": rf"^{o} Quarter$" for n, o in enumerate(("1st", "2nd", "3rd", "4th"), 1)}
    groups = dict(list(groups.items())[:max(0, len(printed) - 1)]) | {str(listed.fy): r"^Fiscal Year Total$"}
    cols = grouped_columns(rows[at - 1], rows[at], groups, FLOW_MEASURES, name)
    if f"{listed.fy}Q{listed.quarter}" not in groups:
        raise Refusal(f"{name}: no block for quarter {listed.quarter}, which its name says it covers")
    for r in body_rows(rows, at + 1):
        country = heading(r.get(0))
        country = "Total" if country.lower() == "total" else country
        for c, (period, m) in cols.items():
            ahead = "Q" in period and int(period[-1]) > listed.quarter
            got = (0, "") if ahead and not norm(r.get(c)) else marked_count(r.get(c), f"{name} {country} {period} {m}")
            if ahead:
                # Blank in most files; the FY2026 Q3 one prints a fourth quarter of zeros. It hadn't happened.
                if got != (0, ""):
                    raise Refusal(f"{name}: {country} has {m} for {period}, after the quarter its name says")
                continue
            span = "quarter" if "Q" in period else ("fiscal_year" if listed.quarter == 4 else "year_to_date")
            p.rows.append(figure_row("country", country, span, period, m, got))
    check_figure_keys(p)
    by = {(r["item"], r["period"], r["measure"]): r for r in p.rows}
    if not any(r["item"] == "Total" for r in p.rows):
        raise Refusal(f"{name}: no TOTAL row")
    countries = sorted({r["item"] for r in p.rows} - {"Total"})
    for (item, period, m), total in by.items():
        if item == "Total":
            reconcile_sum(f"{name} {period} {m}", [by[(c, period, m)] for c in countries], total)
        if period == str(listed.fy):
            parts = [by[(item, f"{listed.fy}Q{n}", m)] for n in range(1, listed.quarter + 1)]
            # The FY2026 Q2 file's own quarters come to 3 more denials than its year so far.
            reconcile_sum(f"{name} {item} {m} by quarter", parts[-1:] if m == "pending" else parts, total,
                          slack=0 if m == "pending" else 5, notes=p.notes)
    return p


def parse_waivers(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """Waiver applications by form, the quarter's own."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    name, period = listed.name, f"{listed.fy}Q{listed.quarter}"
    rows, at = find_sheet(sheets, name, "a 'Form Number' header", lambda r: norm(r.get(0)) == "Form Number")
    bounds = next((qb for r in rows[:at] if (qb := quarter_bounds(norm(r.get(0))))), None)
    p.quarter_start, p.quarter_end = bounds or (None, None)
    check_quarter_end(name, p.quarter_end, listed.fy, listed.quarter)
    cols = measure_columns(rows[at], FLOW_MEASURES, name, first=2)
    if sorted(cols.values()) != sorted(FLOW_MEASURES):
        raise Refusal(f"{name}: the columns read as {sorted(cols.values())}")
    for r in body_rows(rows, at + 1):
        form = heading(r.get(0))
        if form.lower() == "grand total":
            form = "Total"
        elif not FORM_RE.match(form):
            raise Refusal(f"{name}: {form!r} is not a form")
        p.rows += [figure_row("form", form, "quarter", period, m, marked_count(r.get(c), f"{name} {form} {m}"))
                   for c, m in cols.items()]
    check_figure_keys(p)
    reconcile_total(p, "form")
    return p


DECISION_NAMES = {"approvals": "approved", "approved": "approved", "denials": "denied", "denied": "denied"}


def average_of(v: object, where: str) -> tuple[float, str]:
    """An average number of days or months, kept to a tenth (USCIS stores fourteen decimals)."""
    try:
        n = float(norm(v))
    except ValueError:
        raise Refusal(f"{where}: {norm(v)!r} is not an average") from None
    if not 0 <= n <= 4000:
        raise Refusal(f"{where}: an average of {n}")
    return round(n, 1), ""


def parse_sij_timing(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """The report Congress asks for on juvenile petitions: waits, decisions, first looks and notices, by month.

    A file covers its quarter alone in FY2024 and the year so far since, by the dates each sheet prints. The FY2024 Q1
    one is thinner: no months for decisions, and its first look is one average in months.
    """
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    name, end = listed.name, quarter_end(listed.fy, listed.quarter)
    seen = set()
    for sheet, rows in sheets:
        at = next((i for i, r in enumerate(rows) if norm(r.get(0)) in (
            "Length of Time Pending", "Month", "Adjudications", "Average Processing Time Months")), None)
        if at is None:
            raise Refusal(f"{name}: {sheet} is a table this doesn't know")
        head = [norm(rows[at].get(c)) for c in range(5)]
        body = list(body_rows(rows, at + 1))
        if head[0] == "Length of Time Pending":
            printed = next((d for r in rows[:at] if (d := as_of_date(norm(r.get(0))))), None)
            check_quarter_end(name, printed, listed.fy, listed.quarter, snapshot=True)
            for r in body:
                item = "Total" if norm(r.get(0)) == "TOTAL" else norm(r.get(0))
                if item != "Total" and not re.search(r"\d+ .*days$", item):
                    raise Refusal(f"{name}: {item!r} is not a length of time")
                p.rows.append(figure_row("pending_by_wait", item, "snapshot", end, "pending",
                                         marked_count(r.get(1), f"{name} {item}")))
            reconcile_total(p, "pending_by_wait")
            seen.add("pending_by_wait")
            continue
        start, stop = next((qb for r in rows[:at] if (qb := quarter_bounds(norm(r.get(0))))), (None, None))
        check_quarter_end(name, stop, listed.fy, listed.quarter)
        first = dt.date.fromisoformat(start)
        count = (int(stop[:4]) - first.year) * 12 + int(stop[5:7]) - first.month + 1
        if count == 3:
            whole = ("quarter", f"{listed.fy}Q{listed.quarter}")
        elif count == 3 * listed.quarter:
            whole = ("fiscal_year" if count == 12 else "year_to_date", str(listed.fy))
        else:
            raise Refusal(f"{name}: {sheet} covers {count} months")
        months = [f"{first.year + (first.month + i - 1) // 12}-{(first.month + i - 1) % 12 + 1:02d}" for i in range(count)]

        def when(label: str) -> tuple[str, str]:
            if label in ("TOTAL", "Overall"):
                return whole
            hit = [m for m in months if label in MONTHS and MONTHS[label] == int(m[5:])]
            if len(hit) != 1:
                raise Refusal(f"{name}: {sheet} has a row for {label!r}, outside {start} to {stop}")
            return "month", hit[0]

        by_month = True
        if head[:2] == ["Average Processing Time Months", ""]:
            breakdown, by_month = "first_touch", False
            p.rows.append(figure_row(breakdown, "all", *whole, "average_months", average_of(body[0].get(0), name)))
        elif head[:2] == ["Month", "Average Days from Receipt to First Touch"]:
            breakdown = "first_touch"
            p.rows += [figure_row(breakdown, "all", *when(norm(r.get(0))), "average_days", average_of(r.get(1), name)) for r in body]
        elif head[:2] == ["Adjudications", "Petitions"]:
            breakdown, by_month = "decisions", False
            counts = {norm(r.get(0)).lower(): marked_count(r.get(1), name) for r in body}
            if set(counts) != {"total", "approvals", "denials"} or counts["total"][0] != counts["approvals"][0] + counts["denials"][0]:
                raise Refusal(f"{name}: {sheet} reads {counts}")
            p.rows += [figure_row(breakdown, DECISION_NAMES[k], *whole, "decided", counts[k]) for k in ("approvals", "denials")]
        elif head[:4] == ["Month", "Adjudications", "Petitions", "Average Processing Time in Days"]:
            breakdown, label = "decisions", ""
            for r in body:
                label = norm(r.get(0)) or label
                item = DECISION_NAMES.get(norm(r.get(1)).lower())
                if item is None:
                    raise Refusal(f"{name}: {sheet} has a decision {norm(r.get(1))!r}")
                where = f"{name} {label} {item}"
                p.rows += [figure_row(breakdown, item, *when(label), "decided", marked_count(r.get(2), where)),
                           figure_row(breakdown, item, *when(label), "average_days", average_of(r.get(3), where))]
        elif head in (["Month", "Requests for Evidence", "Notices of Intent to Deny", "", ""],
                      ["Month", "Requests for Evidence", "Average Days from Receipt to RFE",
                       "Notices of Intent to Deny", "Average Days from Receipt to NOID"]):
            breakdown, wide = "notices", bool(head[4])
            for r in body:
                at_when = when(norm(r.get(0)))
                for item, c in (("rfe", 1), ("noid", 3 if wide else 2)):
                    where = f"{name} {norm(r.get(0))} {item}"
                    p.rows.append(figure_row(breakdown, item, *at_when, "issued", marked_count(r.get(c), where)))
                    if wide:
                        p.rows.append(figure_row(breakdown, item, *at_when, "average_days", average_of(r.get(c + 1), where)))
        else:
            raise Refusal(f"{name}: {sheet} is headed {head}")
        seen.add(breakdown)
        got = [r for r in p.rows if r["breakdown"] == breakdown]
        if by_month and {r["period"] for r in got} != {*months, whole[1]}:
            raise Refusal(f"{name}: {sheet} lacks a month or its total")
        for total in [r for r in got if by_month and r["span"] != "month" and r["measure"] in ("decided", "issued")]:
            parts = [r for r in got if r["span"] == "month" and r["item"] == total["item"]]
            counts = [r for r in parts if r["measure"] == total["measure"]]
            # A petition sent a notice in two months counts once in each and once in the total, so the months of
            # notices come to a little more than it. They're never added up on a page.
            repeats = breakdown == "notices"
            reconcile_sum(f"{name} {breakdown} {total['item']}", counts, total,
                          slack=max(5, int((total["value"] or 0) * 0.05)) if repeats else 5, notes=p.notes)
            days = {r["period"]: r["value"] for r in parts if r["measure"] == "average_days"}
            said = next((r["value"] for r in got if r["measure"] == "average_days" and r["item"] == total["item"]
                         and r["period"] == whole[1]), None)
            if days and total["value"]:
                worked = sum(r["value"] * days[r["period"]] for r in counts) / total["value"]
                if abs(worked - said) > (6 if repeats else 2):
                    raise Refusal(f"{name} {breakdown} {total['item']}: the months average {worked:.1f} days, not the {said} printed")
    if seen != {"pending_by_wait", "decisions", "first_touch", "notices"}:
        raise Refusal(f"{name}: holds only {sorted(seen)}")
    check_figure_keys(p)
    return p


def reconcile_total(p: Parsed, breakdown: str, *, slack: int = 0, share: float = 0, notes: list[str] | None = None) -> None:
    """One breakdown's rows against its "Total" row, for each period, second side and measure. The room for a
    difference is `slack`, or `share` of the total when that's more."""
    groups: dict[tuple, list[dict]] = {}
    for r in p.rows:
        if r["breakdown"] == breakdown:
            groups.setdefault((r["item2"], r["period"], r["measure"]), []).append(r)
    for key, got in groups.items():
        total = [r for r in got if r["item"] == "Total"]
        if len(total) != 1:
            raise Refusal(f"{p.name}: {breakdown} has {len(total)} total rows")
        reconcile_sum(f"{p.name} {breakdown} {' '.join(k for k in key if k)}",
                      [r for r in got if r["item"] != "Total"], total[0],
                      slack=max(slack, int((total[0]["value"] or 0) * share)), notes=notes)


DACA_FILINGS = {"": "all", "Initial": "initial", "Renewal": "renewal"}


def parse_daca_requests(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """I-821D requests: by year since 2012, by this year's quarters, and by country and state since the start."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    name, end = listed.name, quarter_end(listed.fy, listed.quarter)
    for _, rows in sheets:
        printed = next((qb for r in rows[:6] if (qb := quarter_bounds(norm(r.get(0))))), None)
        if printed:
            check_quarter_end(name, printed[1], listed.fy, listed.quarter)
    grids = [(rows, i) for _, rows in sheets for i, r in enumerate(rows)
             if norm(r.get(0)) == "Period" and heading(r.get(1)) == "Requests Accepted"]
    if len(grids) != 2:
        raise Refusal(f"{name}: {len(grids)} tables of requests by period, not two")
    year_total: dict[str, dict] = {}
    for rows, at in grids:
        cols = measure_columns(rows[at], DACA_MEASURES, name)
        if sorted(cols.values()) != sorted(DACA_MEASURES):
            raise Refusal(f"{name}: the columns read as {sorted(cols.values())}")
        for r in body_rows(rows, at + 1):
            label = norm(r.get(0))
            if not has_figures(r):
                continue
            m = re.fullmatch(r"(.*?)(?: (Initial|Renewal))?", label)
            base, filing = m.group(1), DACA_FILINGS[m.group(2) or ""]
            whole = base == "Total Cumulative"
            where = ("cumulative", end) if whole else period_of(base, listed)
            if where is None:
                raise Refusal(f"{name}: {label!r} is not a period")
            got = [figure_row("period", filing, *where, k, marked_count(r.get(c), f"{name} {label} {k}"))
                   for c, k in cols.items()]
            if base.lower() == "total":
                year_total |= {g["measure"]: g for g in got}
            else:
                p.rows += got
    check_figure_keys(p)
    by = {(r["item"], r["period"], r["measure"]): r for r in p.rows}
    fy = str(listed.fy)
    quarters = {r["period"] for r in p.rows if r["span"] == "quarter"}
    if quarters != {f"{fy}Q{n}" for n in range(1, listed.quarter + 1)}:
        raise Refusal(f"{name}: figures for {sorted(quarters)}, not quarters 1 to {listed.quarter} as its name says")
    if not year_total or ("all", fy, "received") not in by or ("all", end, "received") not in by:
        raise Refusal(f"{name}: a total row is missing")
    fault = DACA_ROW_FAULTS.get((listed.fy, listed.quarter))
    if fault:
        p.rows = [r for r in p.rows if (r["period"], r["measure"]) != fault]
        by = {key: r for key, r in by.items() if key[1:] != fault}
        p.notes.append(f"the {fault[0]} row's {fault[1]} doesn't match its own parts, so it's left out")
    for (item, period, k), r in by.items():
        if item == "all" and ("initial", period, k) in by and ("renewal", period, k) in by:
            reconcile_sum(f"{name} {period} {k}", [by[("initial", period, k)], by[("renewal", period, k)]], r,
                          slack=5, notes=p.notes)
        if period == fy:
            parts = [by[(item, f"{fy}Q{n}", k)] for n in range(1, listed.quarter + 1)]
            reconcile_sum(f"{name} {item} {k} by quarter", parts[-1:] if k == "pending" else parts, r,
                          slack=0 if k == "pending" else 5, notes=p.notes)
        if period == end and k != "pending":
            # 2012 and 2013 have first requests only, so their one row stands for the year.
            years = {q["period"] for q in p.rows if q["span"] in ("fiscal_year", "year_to_date")}
            parts = [by.get((item, y, k)) or (by[("initial", y, k)] if item == "all" else None) for y in years]
            reconcile_sum(f"{name} {item} {k} since 2012", [q for q in parts if q], r, slack=5, notes=p.notes)
    # The quarters' own Total row repeats the year's row above, so it's checked and not stored. Two files (FY2024 Q3
    # and Q4) add the quarters' pending counts together there, 445,906 for the 139,653 really waiting.
    for k, r in year_total.items():
        if r["value"] != by[("all", fy, k)]["value"]:
            if k != "pending":
                raise Refusal(f"{name}: the quarters' total has {r['value']} {k}, the year's row {by[('all', fy, k)]['value']}")
            p.notes.append(f"the quarters' Total row says {r['value']:,} pending; the year's own row says "
                           f"{by[('all', fy, k)]['value']:,}, which is the last quarter's and the one kept")
    for breakdown, first in (("country", "Top Countries of Birth"), ("state", "Residence")):
        rows, at = find_sheet(sheets, name, f"a {first!r} header", lambda r, f=first: heading(r.get(0)) == f)
        cols = grouped_columns(rows[at - 1], rows[at], {"accepted": r"^Accepted to Date$", "approved": r"^Approved to Date$"},
                               {"initial": r"^Initials$", "renewal": r"^Renewals$", "all": r"^Total$"}, name)
        start = len(p.rows)
        for r in body_rows(rows, at + 1):
            place = heading(r.get(0))
            if not has_figures(r):
                continue
            place = "Total" if place.lower() in ("total", "grand total") else place
            p.rows += [figure_row(breakdown, place, "cumulative", end, m, marked_count(r.get(c), f"{name} {place} {m}"), filing)
                       for c, (m, filing) in cols.items()]
        # From FY2025 Q1 the states often come to 4 to 8 fewer than the total, and FY2026 Q1's countries to 343 more of
        # 4.6 million: loaded as printed, with the difference in the run's log.
        reconcile_total(p, breakdown, slack=10, share=0.0001, notes=p.notes)
        for r in p.rows[start:]:
            if r["item"] == "Total" and abs(r["value"] - by[(r["item2"], end, r["measure"])]["value"]) > 10:
                raise Refusal(f"{name}: {breakdown} totals {r['value']} {r['item2']} {r['measure']}, "
                              f"the yearly table {by[(r['item2'], end, r['measure'])]['value']}")
    check_figure_keys(p)
    return p


DACA_ACTIVE_TABLES = {"By Month of Current DACA Expiration": "expiration_month", "By Country of Birth": "country",
                      "By State or Territory": "state", "By Core Based Statistical Area": "metro_area",
                      "By Sex": "sex", "By Gender": "sex", "By Marital Status": "marital_status"}


def expiry_month(serial: str, name: str) -> str:
    """The month an expiry row is for, as `2026-09`.

    USCIS types "Mar-24" for March 2024, and in seven of its first twelve files Excel took that for March 24 of the
    year it was typed: the cell holds 2024-03-24, and "Feb-27" is held as 2025-02-27. So a day other than the 1st
    is the year. The FY2022 and FY2023 csv files write it out, "Mar-24" or "24-Mar".
    """
    if typed := re.fullmatch(r"(?:(?P<a>[A-Z][a-z]{2})-(?P<b>\d\d)|(?P<c>\d\d)-(?P<d>[A-Z][a-z]{2}))", serial):
        month = next((n for full, n in MONTHS.items() if full.startswith(typed["a"] or typed["d"])), None)
        if month:
            return f"20{typed['b'] or typed['c']}-{month:02d}"
    if not re.fullmatch(r"\d{5}", serial):
        raise Refusal(f"{name}: {serial!r} is not a month")
    d = dt.date(1899, 12, 30) + dt.timedelta(days=int(serial))
    return f"{d.year if d.day == 1 else 2000 + d.day}-{d.month:02d}"


def check_expiry_months(months: list[str], listed: Listed) -> None:
    """The months run on without a gap, from the quarter's last month (its last day) or the one after it."""
    at = [int(m[:4]) * 12 + int(m[5:]) for m in months]
    end = quarter_end(listed.fy, listed.quarter)
    first = int(end[:4]) * 12 + int(end[5:7])
    if not at or at[0] not in (first, first + 1) or at != list(range(at[0], at[0] + len(at))):
        raise Refusal(f"{listed.name}: the expiry months read {months[:3]} to {months[-1:]}, not a run from the quarter's end")


def parse_older_daca(listed: Listed, rows: list[dict[int, str]]) -> Parsed:
    """FY2022 and FY2023 came as a csv a table (or a few), each laid out as the workbook's sheets are. The quarter is
    the day the file prints, since the names mislead (a "FY22" file can be any of the year's quarters).
    """
    starts = [i for i, r in enumerate(rows) if norm(r.get(0)).startswith("Count of Active DACA Recipients")]
    printed = next((d for r in rows[:6] if (d := as_of_date(norm(r.get(0))))), None)
    if not starts or not printed:
        raise Refusal(f"{listed.name}: no count of active recipients with its day")
    end = dt.date.fromisoformat(printed)
    fy, quarter = end.year + (end.month >= 10), (end.month + 2) % 12 // 3 + 1
    sections = [(f"table {n + 1}", rows[a:b]) for n, (a, b) in enumerate(zip(starts, [*starts[1:], len(rows)]))]
    return parse_daca_active(sections, Listed(listed.kind, fy, quarter, listed.name, listed.url), whole=False)


def parse_daca_active(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed, *, whole: bool = True) -> Parsed:
    """People with DACA on the quarter's last day, rounded to the ten, each way USCIS counts them."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    name, end = listed.name, quarter_end(listed.fy, listed.quarter)
    totals: dict[str, int | None] = {}
    for sheet, rows in sheets:
        title = heading(rows[1].get(0)) if len(rows) > 1 else ""
        breakdown = "age" if re.match(r"^By Age\b", norm(rows[1].get(0) if len(rows) > 1 else "")) else DACA_ACTIVE_TABLES.get(title)
        if breakdown is None:
            raise Refusal(f"{name}: {sheet} is headed {title!r}, a table this doesn't know")
        printed = next((d for r in rows[:4] if norm(r.get(0)).startswith("As of") and (d := as_of_date(norm(r.get(0))))), None)
        check_quarter_end(name, printed, listed.fy, listed.quarter, snapshot=True)
        at = next((i for i, r in enumerate(rows) if re.search(r"\(Rounded\)$", heading(r.get(1)))), None)
        if at is None:
            raise Refusal(f"{name}: {sheet} has no rounded count column")
        got: list[dict] = []
        for r in body_rows(rows, at + 1):
            label = heading(r.get(0))
            if label.lower() in ("total", "total 1"):
                # Its one figure sits in the last column, whichever that is on this sheet.
                cells = [v for c, v in r.items() if c and norm(v)]
                if len(cells) != 1:
                    raise Refusal(f"{name}: {breakdown} total row holds {len(cells)} figures")
                got.append(figure_row(breakdown, "Total", "snapshot", end, "active", marked_count(cells[0], f"{name} total")))
                continue
            if breakdown == "age" and label in ("Average Age", "Median Age", "Interquartile Range"):
                ages = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", norm(r.get(1)))]
                keys = {"Average Age": ["average_age"], "Median Age": ["median_age"],
                        "Interquartile Range": ["age_25th_percentile", "age_75th_percentile"]}[label]
                if len(ages) != len(keys) or not all(10 <= a <= 70 for a in ages):
                    raise Refusal(f"{name}: {label} reads {norm(r.get(1))!r}")
                p.rows += [figure_row("age_summary", "Total", "snapshot", end, k, (a, "")) for k, a in zip(keys, ages)]
                continue
            for c in (0, 2):
                item = norm(r.get(c))
                if not item:
                    if norm(r.get(c + 1)):
                        raise Refusal(f"{name}: {breakdown} has a count with no label")
                    continue
                if breakdown == "expiration_month":
                    item = expiry_month(item, name)
                got.append(figure_row(breakdown, item, "snapshot", end, "active",
                                      marked_count(r.get(c + 1), f"{name} {breakdown} {item}")))
        if breakdown == "metro_area" and (listed.fy, listed.quarter) in DACA_METRO_FAULT:
            p.notes.append("the metro areas add up to about 40,000 more than the report's total, so that table is left out")
            continue
        if breakdown == "expiration_month":
            check_expiry_months([r["item"] for r in got if r["item"] != "Total"], listed)
        p.rows += got
        totals[breakdown] = next((r["value"] for r in got if r["item"] == "Total"), None)
        # Each row is rounded to the ten, so the sum may be off by five a row, plus the few people behind each D.
        # The expiry table sets its total's footnote apart ("TOTAL 1"), so both spellings are the total.
        reconcile_total(p, breakdown, slack=5 * len(got))
    want = {"expiration_month", "age", *DACA_ACTIVE_TABLES.values()} if whole else set(totals)
    missing = want - set(totals) - ({"metro_area"} if (listed.fy, listed.quarter) in DACA_METRO_FAULT else set())
    # FY2024 Q4's ages total 537,726 where every other table prints it rounded, 537,730.
    if missing or None in totals.values() or max(totals.values()) - min(totals.values()) > 5:
        raise Refusal(f"{name}: tables missing {sorted(missing)}, totals {totals}")
    check_figure_keys(p)
    return p


def parse_eb5_receipts(sheets: list[tuple[str, list[dict[int, str]]]], listed: Listed) -> Parsed:
    """I-526 and I-526E receipts by month, investment category and country of birth. One old file holds three years."""
    p = Parsed(listed.kind, listed.fy, listed.quarter, listed.name)
    name = listed.name
    years: dict[str, set[int]] = {}
    for sheet, rows in sheets:
        at = next((i for i, r in enumerate(rows) if norm(r.get(1)) == "Country of Birth"), None)
        form = re.match(r"^(I-526E?),", norm(rows[0].get(0)) if rows else "")
        year = next((int(m.group(1)) for r in rows[:at or 0] if (m := re.search(r"\bFor Fiscal Year (\d{4})$", norm(r.get(0))))), None)
        if at is None or not form or year is None or year > listed.fy:
            raise Refusal(f"{name}: {sheet} is not a table of I-526 receipts up to fiscal year {listed.fy}")
        form = form.group(1)
        years.setdefault(form, set()).add(year)
        want = [f"{m} - Quarter {i // 3 + 1}" for i, m in enumerate(EB5_MONTHS)] + ["Total"]
        if [norm(rows[at].get(c)) for c in range(2, 15)] != want:
            raise Refusal(f"{name}: {sheet} isn't headed October to September and Total")
        done = 12 if year < listed.fy else 3 * listed.quarter
        out: list[dict] = []
        for r in body_rows(rows, at + 1):
            first, country = norm(r.get(0)), norm(r.get(1))
            if first == "TOTAL":
                item, country = "Total", "Total"
            elif not country and first.endswith(" Total"):
                item, country = first.removesuffix(" Total"), "Total"
            elif country:
                item = first
            else:
                raise Refusal(f"{name}: {first!r} is neither a country's row nor a total")
            for i in range(12):
                got = marked_count(r.get(i + 2), f"{name} {sheet} {item} {country} {EB5_MONTHS[i]}")
                if i >= done:
                    # Months still ahead are printed as zeros.
                    if got != (0, ""):
                        raise Refusal(f"{name}: {sheet} has receipts for {EB5_MONTHS[i]}, after its quarter")
                    continue
                month = f"{year - (i < 3)}-{(i + 9) % 12 + 1:02d}"
                out.append(figure_row(form, item, "month", month, "received", got, country))
            out.append(figure_row(form, item, "fiscal_year" if done == 12 else "year_to_date", str(year), "received",
                                  marked_count(r.get(14), f"{name} {sheet} {item} {country} total"), country))
        by = {(r["item"], r["item2"], r["period"]): r for r in out}
        items = {r["item"] for r in out} - {"Total"}
        if len(by) != len(out) or ("Total", "Total", str(year)) not in by or any((i, "Total", str(year)) not in by for i in items):
            raise Refusal(f"{name}: {sheet} repeats a row or lacks a total")
        for (item, country, period), r in by.items():
            where = f"{name} {sheet} {item} {country} {period}"
            if country == "Total":
                parts = ([by[(i, "Total", period)] for i in items] if item == "Total"
                         else [x for x in out if x["item"] == item and x["item2"] != "Total" and x["period"] == period])
                reconcile_sum(where, parts, r)
            if period == str(year):
                reconcile_sum(f"{where} by month", [x for x in out if x["span"] == "month" and x["item"] == item
                                                    and x["item2"] == country], r)
        p.rows += out
    if set(years) != {"I-526", "I-526E"} or any(listed.fy not in y for y in years.values()):
        raise Refusal(f"{name}: holds {years}, not both forms for fiscal year {listed.fy}")
    check_figure_keys(p)
    return p


# ---------------------------------------------------------------------------
# The historical factsheet (PDF)
# ---------------------------------------------------------------------------

FACTSHEET_ROW_RE = re.compile(r"^([A-Z]-\d{2,3}) (.+?) ((?:\d+(?:\.\d+)? ?){9})$")


def parse_factsheet_text(text: str) -> dict:
    """Table 1 of the factsheet, from its extracted text.

    One value per year per row, and two kinds of footnote glue: a
    classification ending in a marker ("Advance Parole Document3") and a
    median with the marker fused to its decimals ("9.16" is 9.1 with
    footnote 6 - the table never prints more than one decimal place).
    """
    m = re.search(r"Data as of (\d{2})/(\d{2})/(\d{4})", text)
    if not m:
        raise Refusal("factsheet: no 'Data as of' line")
    as_of = f"{m.group(3)}-{m.group(1)}-{m.group(2)}"
    ym = re.search(r"Basis for Filing ((?:\d{4}\d? ?){9})", text)
    if not ym:
        raise Refusal("factsheet: no year header")
    years = [int(y[:4]) for y in ym.group(1).split()]
    rows: list[dict] = []
    glued: list[str] = []
    for line in text.splitlines():
        if "%" in line:
            continue          # Table 2 is percent change and repeats the labels
        rm = FACTSHEET_ROW_RE.match(line.strip())
        if not rm:
            continue
        form, basis, values = rm.groups()
        basis = strip_footnote(basis)
        months: list[float] = []
        for v in values.split():
            if "." in v and len(v.split(".")[1]) > 1:
                glued.append(f"{form} {basis}: {v}")
                v = v[:v.index(".") + 2]
            months.append(float(v))
        if len(months) != len(years):
            raise Refusal(f"factsheet: {form} {basis} has {len(months)} values for {len(years)} years")
        rows.append({"form": form, "basis": basis, "months": months})
    if len(rows) < 12:
        raise Refusal(f"factsheet: only {len(rows)} rows parsed")
    if not any(r["form"] == "I-485" and "Employment" in r["basis"] for r in rows):
        raise Refusal("factsheet: the employment-based I-485 row is missing")
    return {"asOf": as_of, "years": years, "rows": rows, "glued": glued,
            "note": "FY2024 covers October 1, 2023 to January 31, 2024 (USCIS footnote 2).",
            "source": FACTSHEET_URL}


def fetch_factsheet() -> dict:
    import pdfplumber  # imported here: the workbooks need no PDF library
    blob = fetch_uscis(FACTSHEET_URL, referer=DATA_PAGE)
    with pdfplumber.open(io.BytesIO(blob)) as pdf:
        text = "\n".join(page.extract_text() or "" for page in pdf.pages)
    return parse_factsheet_text(text)


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------

DDL = [
    """CREATE TABLE IF NOT EXISTS uscis_form_quarters (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, form TEXT NOT NULL, title TEXT NOT NULL,
        category TEXT NOT NULL, quarter_start TEXT NOT NULL, quarter_end TEXT NOT NULL,
        received INTEGER, approved INTEGER, denied INTEGER, completed INTEGER, pending INTEGER,
        median_months REAL,
        ytd_received INTEGER, ytd_approved INTEGER, ytd_denied INTEGER, ytd_completed INTEGER,
        ytd_pending INTEGER, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, form, title))""",
    """CREATE INDEX IF NOT EXISTS idx_ufq_form ON uscis_form_quarters (form, fy, quarter)""",
    """CREATE TABLE IF NOT EXISTS uscis_i485_offices (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
        state TEXT NOT NULL, office TEXT NOT NULL, code TEXT NOT NULL,
        """ + ", ".join(f"{c} INTEGER" for c in OFFICE_COLUMNS) + """,
        suppressed INTEGER NOT NULL DEFAULT 0, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, code))""",
    """CREATE TABLE IF NOT EXISTS uscis_eb_awaiting_visa (
        as_of TEXT NOT NULL, country TEXT NOT NULL, category TEXT NOT NULL,
        count INTEGER NOT NULL, source_file TEXT NOT NULL,
        PRIMARY KEY (as_of, country, category))""",
    """CREATE TABLE IF NOT EXISTS uscis_family_awaiting_visa (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, as_of TEXT NOT NULL,
        country TEXT NOT NULL, category TEXT NOT NULL,
        count INTEGER NOT NULL, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, country, category))""",
    """CREATE TABLE IF NOT EXISTS uscis_i140_class_country (
        as_of TEXT NOT NULL, country TEXT NOT NULL, preference TEXT NOT NULL,
        measure TEXT NOT NULL, fy INTEGER NOT NULL, count INTEGER NOT NULL,
        source_file TEXT NOT NULL,
        PRIMARY KEY (as_of, country, preference, measure, fy))""",
    # One row per eligibility code per quarter, wide like the office table:
    # `ALL` is the printed Total row; `discretion` is NULL where the file marks none.
    """CREATE TABLE IF NOT EXISTS uscis_i765_categories (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
        code TEXT NOT NULL, description TEXT NOT NULL, discretion TEXT,
        """ + ", ".join(f"{c} INTEGER" for c in I765_COLUMNS) + """,
        suppressed INTEGER NOT NULL DEFAULT 0, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, code))""",
    # `days_max` NULL is open-ended ("180 or more"); the bucket is the label as printed.
    """CREATE TABLE IF NOT EXISTS uscis_i765_pending_days (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, as_of TEXT NOT NULL,
        filing TEXT NOT NULL, scope TEXT NOT NULL, bucket TEXT NOT NULL,
        days_min INTEGER NOT NULL, days_max INTEGER, count INTEGER NOT NULL, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, filing, scope, days_min))""",
    # `measure` net_backlog (form TOTAL is the total row) or frontlog (one row, form ALL).
    # `value` NULL where USCIS prints N/A (the backlog isn't tracked).
    """CREATE TABLE IF NOT EXISTS uscis_net_backlog (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, as_of TEXT NOT NULL,
        measure TEXT NOT NULL, form TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL,
        value INTEGER, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, measure, form, title))""",
    """CREATE TABLE IF NOT EXISTS uscis_i907_premium (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
        form TEXT NOT NULL, title TEXT NOT NULL,
        concurrent INTEGER NOT NULL, upgrade INTEGER NOT NULL, total INTEGER NOT NULL,
        source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, form))""",
    """CREATE TABLE IF NOT EXISTS uscis_n400_offices (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
        state TEXT NOT NULL, office TEXT NOT NULL, code TEXT NOT NULL,
        """ + ", ".join(f"{c} INTEGER" for c in N400_COLUMNS) + """,
        suppressed INTEGER NOT NULL DEFAULT 0, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, code))""",
    """CREATE TABLE IF NOT EXISTS uscis_i130_offices (
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
        state TEXT NOT NULL, office TEXT NOT NULL, code TEXT NOT NULL,
        """ + ", ".join(f"{c} INTEGER" for c in I130_COLUMNS) + """,
        suppressed INTEGER NOT NULL DEFAULT 0, source_file TEXT NOT NULL,
        PRIMARY KEY (fy, quarter, code))""",
    # One figure a row for the ten reports in FIGURE_FAMILIES; the spans and marks are explained above parse_tps.
    """CREATE TABLE IF NOT EXISTS uscis_quarterly_figures (
        family TEXT NOT NULL, fy INTEGER NOT NULL, quarter INTEGER NOT NULL, quarter_end TEXT NOT NULL,
        breakdown TEXT NOT NULL, item TEXT NOT NULL, item2 TEXT NOT NULL DEFAULT '',
        span TEXT NOT NULL, period TEXT NOT NULL, measure TEXT NOT NULL,
        value NUMERIC, withheld TEXT NOT NULL DEFAULT '', source_file TEXT NOT NULL,
        PRIMARY KEY (family, fy, quarter, breakdown, period, item, item2, measure),
        CHECK ((value IS NULL) = (withheld <> '')))""",
    # Which report printed each period last, so a page reads that printing by key (see note_newest_printings).
    """CREATE TABLE IF NOT EXISTS uscis_figure_periods (
        family TEXT NOT NULL, breakdown TEXT NOT NULL, period TEXT NOT NULL,
        fy INTEGER NOT NULL, quarter INTEGER NOT NULL,
        PRIMARY KEY (family, breakdown, period))""",
    """CREATE TABLE IF NOT EXISTS perm_docs (
        key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER NOT NULL)""",
]

# Each kind's table, the columns it writes (after fy and quarter), and how a
# row of the parse fills them. One file replaces its own quarter's rows.
TABLES: dict[str, tuple[str, list[str]]] = {
    "i765_categories": ("uscis_i765_categories",
                        ["quarter_end", "code", "description", "discretion", *I765_COLUMNS, "suppressed"]),
    "i765_pending_days": ("uscis_i765_pending_days",
                          ["as_of", "filing", "scope", "bucket", "days_min", "days_max", "count"]),
    "net_backlog": ("uscis_net_backlog", ["as_of", "measure", "form", "title", "category", "value"]),
    "i907_premium": ("uscis_i907_premium", ["quarter_end", "form", "title", "concurrent", "upgrade", "total"]),
    "n400_offices": ("uscis_n400_offices", ["quarter_end", "state", "office", "code", *N400_COLUMNS, "suppressed"]),
    "family_awaiting": ("uscis_family_awaiting_visa", ["as_of", "country", "category", "count"]),
    "i130_offices": ("uscis_i130_offices", ["quarter_end", "state", "office", "code", *I130_COLUMNS, "suppressed"]),
    **{kind: (FIGURES_TABLE, FIGURE_COLUMNS) for kind in sorted(FIGURE_FAMILIES)},
}


# Historical records kept in tables of their own, one module each: read with --local only, replaced by their own key
# (never by quarter), and stamped with the newest period they hold and no age limit, since USCIS adds nothing to them.
RECORD_FAMILIES = {family.KIND: family for family in (uscis_asylum, uscis_fear, uscis_i407, uscis_i140_places)}


def records_identify(name: str) -> list[tuple[str, int, int]]:
    """Every record family a file belongs to: a year-to-date workbook carries two families' sheets."""
    return [got for family in RECORD_FAMILIES.values() if (got := family.identify(name))]


def load_key(item: Listed) -> str:
    """A file's name in the record of what's loaded; a second family read from the same file is kept beside it."""
    families = records_identify(item.name)
    return f"{item.name}#{item.kind}" if item.kind in RECORD_FAMILIES and families[0][0] != item.kind else item.name


def ensure_tables(db: Database) -> None:
    for ddl in [*DDL, *(ddl for family in RECORD_FAMILIES.values() for ddl in family.DDL)]:
        db.execute(ddl)


OFFICE_PAGES = pathlib.Path(__file__).resolve().parent.parent / "src" / "lib" / "uscisOffices.json"


def offices_without_a_page(rows: list[dict], path: pathlib.Path | None = None) -> list[str]:
    """Offices USCIS's file lists that the site holds no page for, each as "CODE Office (State)".

    The site gives every office a page of its own from a fixed list (src/lib/uscisOffices.json), which the sitemap
    and the search box read too. An office USCIS adds, or gives a new code, would sit on the index page with no
    page of its own and nothing would say so. The run that finds one ends red and names it.
    """
    import json
    held = {o["code"] for o in json.loads((path or OFFICE_PAGES).read_text())}
    return sorted(f'{r["code"]} {r["office"]} ({r["state"]})'
                  for r in rows if r["code"] != "ALL" and r["code"] not in held)


def newest_office_rows(db: Database, table: str = "uscis_i485_offices") -> list[dict]:
    """The offices of the newest quarter held, whatever this run loaded."""
    return [{"code": str(r[0]), "office": str(r[1]), "state": str(r[2] or "")} for r in query_rows(
        db, f"SELECT code, office, state FROM {table} WHERE (fy, quarter) = "
            f"(SELECT fy, quarter FROM {table} ORDER BY fy DESC, quarter DESC LIMIT 1)", [])]


def count_where(db: Database, table: str, where: str, args: list) -> int:
    return int(db.scalar(f"SELECT count(*) FROM {table} WHERE {where}", args) or 0)


def store(db: Database, p: Parsed) -> int:
    """Replace one file's rows wholesale, then count back. Refuses on loss."""
    if p.kind == "all_forms":
        cols = ["fy", "quarter", "form", "title", "category", "quarter_start", "quarter_end",
                "received", "approved", "denied", "completed", "pending", "median_months",
                "ytd_received", "ytd_approved", "ytd_denied", "ytd_completed", "ytd_pending",
                "source_file"]
        db.execute("DELETE FROM uscis_form_quarters WHERE fy = ? AND quarter = ?", [p.fy, p.quarter])
        insert_rows(db, "uscis_form_quarters", cols, [
            [p.fy, p.quarter, r["form"], r["title"], r["category"], p.quarter_start, p.quarter_end,
             r["received"], r["approved"], r["denied"], r["completed"], r["pending"],
             r["median_months"], r["ytd_received"], r["ytd_approved"], r["ytd_denied"],
             r["ytd_completed"], r["ytd_pending"], p.name] for r in p.rows])
        n = count_where(db, "uscis_form_quarters", "fy = ? AND quarter = ?", [p.fy, p.quarter])
    elif p.kind == "i485_offices":
        cols = ["fy", "quarter", "quarter_end", "state", "office", "code", *OFFICE_COLUMNS,
                "suppressed", "source_file"]
        db.execute("DELETE FROM uscis_i485_offices WHERE fy = ? AND quarter = ?", [p.fy, p.quarter])
        insert_rows(db, "uscis_i485_offices", cols, [
            [p.fy, p.quarter, p.quarter_end, r["state"], r["office"], r["code"],
             *[r[c] for c in OFFICE_COLUMNS], r["suppressed"], p.name] for r in p.rows])
        n = count_where(db, "uscis_i485_offices", "fy = ? AND quarter = ?", [p.fy, p.quarter])
    elif p.kind == "eb_awaiting":
        cols = ["as_of", "country", "category", "count", "source_file"]
        db.execute("DELETE FROM uscis_eb_awaiting_visa WHERE as_of = ?", [p.as_of])
        insert_rows(db, "uscis_eb_awaiting_visa", cols, [
            [p.as_of, r["country"], r["category"], r["count"], p.name] for r in p.rows])
        n = count_where(db, "uscis_eb_awaiting_visa", "as_of = ?", [p.as_of])
    elif p.kind == "i140_class_country":
        cols = ["as_of", "country", "preference", "measure", "fy", "count", "source_file"]
        db.execute("DELETE FROM uscis_i140_class_country WHERE as_of = ?", [p.as_of])
        insert_rows(db, "uscis_i140_class_country", cols, [
            [p.as_of, r["country"], r["preference"], r["measure"], r["fy"], r["count"], p.name]
            for r in p.rows])
        n = count_where(db, "uscis_i140_class_country", "as_of = ?", [p.as_of])
    elif p.kind in TABLES:
        table, cols = TABLES[p.kind]
        # The quarter's own day for every row: the filename's quarter, which
        # the parse has checked against the date the sheet prints.
        end = quarter_end(p.fy, p.quarter)
        filled = [[p.fy, p.quarter, *[end if c in ("quarter_end", "as_of") else r[c] for c in cols], p.name]
                  for r in p.rows]
        where, args = "fy = ? AND quarter = ?", [p.fy, p.quarter]
        if p.kind == "net_backlog":
            # FY2023 Q4 came as two files, one per measure: each replaces only its own.
            measures = sorted({r["measure"] for r in p.rows})
            where += f" AND measure IN ({', '.join('?' for _ in measures)})"
            args += measures
        named = ["fy", "quarter", *cols, "source_file"]
        if p.kind in FIGURE_FAMILIES:
            # One table for ten reports: each replaces only its own family's quarter.
            where, args = where + " AND family = ?", [*args, p.kind]
            if uscis_older.identify(p.name):
                # An older quarter came a file a table: each replaces only its own.
                tables = sorted({r["breakdown"] for r in p.rows})
                where += f" AND breakdown IN ({', '.join('?' for _ in tables)})"
                args += tables
            named, filled = ["family", *named], [[p.kind, *row] for row in filled]
        db.execute(f"DELETE FROM {table} WHERE {where}", args)
        insert_rows(db, table, named, filled)
        n = count_where(db, table, where, args)
    elif p.kind in RECORD_FAMILIES:
        family = RECORD_FAMILIES[p.kind]
        where = " AND ".join(f"{c} = ?" for c in family.REPLACE_BY)
        for key in sorted({tuple(r[c] for c in family.REPLACE_BY) for r in p.rows}):
            db.execute(f"DELETE FROM {family.TABLE} WHERE {where}", list(key))
        insert_rows(db, family.TABLE, [*family.COLUMNS, "source_file"],
                    [[*[r[c] for c in family.COLUMNS], p.name] for r in p.rows])
        n = count_where(db, family.TABLE, "source_file = ?", [p.name])
    else:
        raise Refusal(f"unknown kind {p.kind}")
    if n != len(p.rows):
        raise Refusal(f"REFUSING {p.name}: parsed {len(p.rows):,} rows but stored {n:,} - "
                      f"{len(p.rows) - n:,} collided on the primary key")
    if p.kind in FIGURE_FAMILIES:
        note_newest_printings(db, p.kind)
    return n


def note_newest_printings(db: Database, family: str) -> None:
    """Record, for each period of each of a family's tables, the newest report that printed it.

    USCIS restates earlier periods, so a page wants each period's newest printing, whole: mixing two reports'
    rows would put one report's country beside another's total. Working that out in a page's query means reading
    every report held; kept here it's one row a period, and the figures are read by their key.
    """
    db.execute("INSERT OR REPLACE INTO uscis_figure_periods (family, breakdown, period, fy, quarter) "
               "SELECT family, breakdown, period, MAX(fy * 10 + quarter) / 10, MAX(fy * 10 + quarter) % 10 "
               f"FROM {FIGURES_TABLE} WHERE family = ? GROUP BY family, breakdown, period", [family])
    db.execute("DELETE FROM uscis_figure_periods WHERE family = ? AND NOT EXISTS (SELECT 1 "
               f"FROM {FIGURES_TABLE} f WHERE f.family = uscis_figure_periods.family AND f.fy = uscis_figure_periods.fy "
               "AND f.quarter = uscis_figure_periods.quarter AND f.breakdown = uscis_figure_periods.breakdown "
               "AND f.period = uscis_figure_periods.period)", [family])


def read_loads(db: Database) -> dict:
    return read_doc(db, LOADS_DOC) or {}


# Each kind's identifying key for drift, as SQL over its table and from a parsed row.
DRIFT_KEYS: dict[str, tuple[str, str]] = {
    "all_forms": ("uscis_form_quarters", "form || '|' || title"),
    "i485_offices": ("uscis_i485_offices", "code"),
    "n400_offices": ("uscis_n400_offices", "code"),
    "i130_offices": ("uscis_i130_offices", "code"),
    "i765_categories": ("uscis_i765_categories", "code"),
    "i907_premium": ("uscis_i907_premium", "form"),
    "net_backlog": ("uscis_net_backlog", "measure || '|' || form || '|' || title"),
    # A family's own rows. Where the sheet carries every year since the first, a year that drops out is a lost row too.
    **{kind: ("(SELECT DISTINCT fy, quarter, breakdown || '|' || item"
              + (" || CASE span WHEN 'fiscal_year' THEN '|' || period ELSE '' END" if kind in FIGURE_HISTORIES else "")
              + f" AS key FROM {FIGURES_TABLE} WHERE family = '{kind}')", "key")
       for kind in sorted(FIGURE_FAMILIES)},
}


def row_key(p: Parsed, r: dict) -> str:
    if p.kind == "all_forms":
        return f"{r['form']}|{r['title']}"
    if p.kind == "net_backlog":
        return f"{r['measure']}|{r['form']}|{r['title']}"
    if p.kind == "i907_premium":
        return r["form"]
    if p.kind in FIGURE_FAMILIES:
        return f"{r['breakdown']}|{r['item']}" + (f"|{r['period']}" if p.kind in FIGURE_HISTORIES
                                                    and r["span"] == "fiscal_year" else "")
    return r["code"]


def keys_on_measures(p: Parsed, keys: set[str]) -> set[str]:
    """`keys` as this parse can be compared on them: a net-backlog file holding one measure
    (the FY2023 Q4 csv pair) is compared on that measure alone."""
    if p.kind != "net_backlog":
        return keys
    measures = {r["measure"] for r in p.rows}
    return {k for k in keys if k.split("|", 1)[0] in measures}


def neighbour(db: Database, p: Parsed) -> tuple[tuple[int, int], set[str]] | None:
    """The nearest quarter held before this one and its identifying keys."""
    if p.kind not in DRIFT_KEYS:
        return None
    table, expr = DRIFT_KEYS[p.kind]
    rows = rows_of(db.execute(f"SELECT fy, quarter FROM {table} WHERE (fy < ?) OR (fy = ? AND quarter < ?) "
                              "ORDER BY fy DESC, quarter DESC LIMIT 1", [p.fy, p.fy, p.quarter]))
    if not rows:
        return None
    fy, q = int(rows[0][0]), int(rows[0][1])
    keys = {str(r[0]) for r in query_rows(
        db, f"SELECT {expr} FROM {table} WHERE fy = ? AND quarter = ?", [fy, q])}
    return (fy, q), keys_on_measures(p, keys)


def previous_keys(db: Database, p: Parsed) -> set[str] | None:
    """The identifying keys of the newest quarter held BEFORE this one, for drift."""
    got = neighbour(db, p)
    return got[1] if got else None


def held_after(db: Database, p: Parsed) -> dict[tuple[int, int], set[str]]:
    """Every quarter held AFTER this one, each with its identifying keys; empty when this is the newest."""
    if p.kind not in DRIFT_KEYS:
        return {}
    table, expr = DRIFT_KEYS[p.kind]
    out: dict[tuple[int, int], set[str]] = {}
    for fy, q, key in query_rows(db, f"SELECT fy, quarter, {expr} FROM {table} "
                                     "WHERE (fy > ?) OR (fy = ? AND quarter > ?)", [p.fy, p.fy, p.quarter]):
        out.setdefault((int(fy), int(q)), set()).add(str(key))
    return {quarter: keys_on_measures(p, keys) for quarter, keys in out.items()}


# A file read ahead (see read_ahead): its parse, or whatever stopped it, raised at the file's own turn.
Ahead = dict[str, "Parsed | BaseException"]


def drift_witnesses(db: Database | None, p: Parsed, ahead: Ahead | None) -> dict[tuple[int, int], set[str]]:
    """Every quarter after this one known to the run, read ahead or held, each with its keys; empty when none.

    A history load into a database that holds no later quarter has nothing held
    to witness a retirement, so the files of the kinds that refuse a loss are
    all parsed before any is stored (read_ahead) and the quarters listed after
    this one stand in. Each later quarter counts, not only the next: a row
    misread in two quarters running is missing from the next one too, and comes
    back only in the one after. For a quarter read ahead and held, the file this
    run is about to store stands over the held rows it replaces; for a quarter
    listed twice, the last file listed (a `_v2` after its `_v1`), whose rows are
    the ones that end up held. A file that couldn't be read or parsed is no witness.
    """
    if p.kind not in DRIFT_REFUSES:
        return {}
    out = held_after(db, p) if db is not None else {}
    for o in (ahead or {}).values():
        if isinstance(o, Parsed) and o.kind == p.kind and (o.fy, o.quarter) > (p.fy, p.quarter):
            out[(o.fy, o.quarter)] = {row_key(o, r) for r in o.rows}
    return out


def quarters_named(quarters) -> str:
    """How many quarters and their span: `1 later quarter, FY2025 Q4`, `11 later quarters, FY2024 Q2 to FY2026 Q3`."""
    got = sorted(quarters)
    (f1, q1), (f2, q2) = got[0], got[-1]
    span = f"FY{f1} Q{q1}" + (f" to FY{f2} Q{q2}" if (f1, q1) != (f2, q2) else "")
    return f"{len(got)} later quarter{'s' if len(got) > 1 else ''}, {span}"


def tps_total_vouches(p: Parsed) -> bool:
    """Whether the TPS file's own TOTAL rules out a misread country, so one that's gone was taken off USCIS's list.

    Designations end, so a country leaving is ordinary and only logged. parse_tps has already added the countries up
    to the TOTAL, but a cell marked H can hide any number and would hide a missing row too. The petitions pending
    on the quarter's last day have never had one: with none there, a lost row can hold no more than the D cells allow.
    """
    pending = [r for r in p.rows if r["period"] == f"{p.fy}Q{p.quarter}" and r["measure"] == "pending"]
    total = [r for r in pending if r["item"] == "Total"]
    return bool(total) and total[0]["value"] is not None and not any(r["withheld"] == "H" for r in pending)


def drift_findings(previous: set[str] | None, p: Parsed, later: set[str] | None = None) -> list[str]:
    """Keys the previous quarter carried and this one does not, for the kinds that refuse a loss.

    A form USCIS retires is legitimate (I-924 is decommissioned and still
    listed); a form that vanishes because its row was misread is not, and
    the parser cannot tell them apart. So a loss is refused unless a human
    passes --accept-drift after reading the list. No baseline, no findings.

    A quarter with later ones held or read ahead has witnesses
    (drift_witnesses), and `later` is every key any of them carries: a key
    none of them carries was retired by then, as the I-924A was in FY2024 Q4
    and the single I-130 row in FY2025 Q1, and only a key that comes back in
    any later quarter is a finding. The newest quarter has no witness, so any
    loss there waits for a person, except a TPS country the file's own total
    shows wasn't misread (tps_total_vouches). The kinds outside DRIFT_REFUSES report their
    changes through drift_notes.
    """
    if previous is None or p.kind not in DRIFT_REFUSES or (p.kind == "tps" and tps_total_vouches(p)):
        return []
    lost = previous - {row_key(p, r) for r in p.rows} - p.blank
    if later is not None:
        lost &= later
    lost_list = sorted(lost)
    return [f"{p.kind}: keys held last quarter and not now: {lost_list}"] if lost_list else []


def drift_notes(previous: set[str] | None, p: Parsed) -> list[str]:
    """What this quarter dropped and added against the one before, for the log. Never refuses."""
    if previous is None:
        return []
    now = {row_key(p, r) for r in p.rows}
    out = []
    if previous - now:
        out.append(f"held last quarter and not now: {sorted(previous - now)}")
    if now - previous:
        out.append(f"new this quarter: {sorted(now - previous)}")
    return out


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

SHEET_PARSERS = {
    "i765_categories": parse_i765_categories,
    "i765_pending_days": parse_i765_pending_days,
    "net_backlog": parse_net_backlog,
    "i907_premium": parse_i907_premium,
    "daca_active": parse_daca_active,
    "daca_requests": parse_daca_requests,
    "tps": parse_tps,
    "u_visa": period_kind((("petitions", FAMILY_GROUPS, FLOW_MEASURES), ("bona_fide", FAMILY_GROUPS, BFD_MEASURES))),
    "t_visa": period_kind((("applications", FAMILY_GROUPS, FLOW_MEASURES),)),
    "vawa": period_kind((("petitions", VAWA_GROUPS, FLOW_MEASURES),)),
    "sij": period_kind((("petitions", {"all": r"^Special Immigrant Juvenile"}, FLOW_MEASURES),)),
    "sij_timing": parse_sij_timing,
    "waivers": parse_waivers,
    "eb5_receipts": parse_eb5_receipts,
}


def parse_counted(listed: Listed, blob: bytes) -> Parsed:
    """`parse_blob`, with what this file stored with a fraction counted on the parse."""
    before = dict(ROUNDED)
    p = parse_blob(listed, blob)
    p.rounded = (ROUNDED["counts"] - before["counts"], ROUNDED["medians"] - before["medians"])
    return p


def read_ahead(items: list[Listed], read) -> Ahead:
    """Read and parse each file now, keeping its parse or what stopped it, for load_one to take in turn.

    Each is read once: load_one uses the parse kept here rather than reading the file again. Whatever
    stops a file is kept, a refusal, a read error or anything else (a workbook cut off mid-sheet fails as
    XML), and raised at that file's own turn, so the files listed before it are stored first.
    """
    out: Ahead = {}
    for item in items:
        log(f"  {item.name}: reading ahead")
        try:
            out[item.name] = parse_counted(item, read(item))
        except (Refusal, Exception) as exc:  # noqa: BLE001 - kept for the file's own turn, where main records it
            out[item.name] = exc
    return out


def parse_older(listed: Listed, blob: bytes) -> Parsed:
    """A file in an older layout (uscis_older). FY2022 and FY2023's all-forms csv is the current layout."""
    path = pathlib.Path(listed.url)
    if listed.kind == "daca_active":
        rows = (uscis_older.daca_pdf_rows(uscis_older.pdf_text(path)) if path.suffix.lower() == ".pdf"
                else csv_rows(blob))
        return parse_older_daca(listed, rows)
    if listed.kind == "eb_awaiting":
        if path.suffix.lower() == ".pdf":
            raise Refusal(f"{listed.name}: the awaiting-a-visa table is read from its csv only")
        rows = uscis_older.tidy_awaiting(csv_rows(blob), listed)
        return parse_eb_awaiting(rows, listed, printed_categories(rows))
    if listed.kind != "all_forms":
        return uscis_older.parse_offices_file(listed, path)
    rows = None if listed.name.lower().endswith(".pdf") else csv_rows(blob)
    if rows is not None and uscis_older.is_current_layout(rows):
        parsed = parse_all_forms(uscis_older.tidy_current_layout(rows, listed), listed)
        uscis_older.check_quarter(parsed)
        return parsed
    return uscis_older.parse_all_forms_file(listed, path, rows)


def parse_blob(listed: Listed, blob: bytes) -> Parsed:
    if listed.kind in RECORD_FAMILIES:
        return RECORD_FAMILIES[listed.kind].parse(listed, blob)
    if uscis_older.identify(listed.name) and listed.kind not in uscis_older.SAME_LAYOUT:
        return parse_older(listed, blob)
    sheets = sheets_of(listed, blob)
    if not sheets:
        raise Refusal(f"{listed.name}: no worksheets")
    if listed.kind in SHEET_PARSERS:
        return SHEET_PARSERS[listed.kind](sheets, listed)
    if listed.kind in ("n400_offices", "i130_offices"):
        rows, _ = find_sheet(sheets, listed.name, "a 'Field Office by State' header",
                             lambda r: norm(r.get(0)).startswith("Field Office by State"))
        return (parse_n400_offices if listed.kind == "n400_offices" else parse_i130_offices)(rows, listed)
    if listed.kind == "all_forms":
        return parse_all_forms(sheets[0][1], listed)
    if listed.kind == "i485_offices":
        return parse_i485_offices(sheets[0][1], listed)
    if listed.kind == "eb_awaiting":
        return parse_eb_awaiting(sheets[0][1], listed)
    if listed.kind == "family_awaiting":
        return parse_family_awaiting(sheets[0][1], listed)
    return parse_i140_class_country(sheets, listed)


def local_listing(directory: pathlib.Path) -> list[Listed]:
    """The files in a folder: the current layouts and the older ones (uscis_older), which are read no other way. A pdf
    beside a spreadsheet of the same name is left alone: the spreadsheet is the one read."""
    out = []
    spreadsheets = {path.stem.lower() for path in directory.iterdir() if path.suffix.lower() != ".pdf"}
    for path in sorted(directory.iterdir()):
        if path.suffix.lower() == ".pdf" and path.stem.lower() in spreadsheets:
            continue
        ident = identify(path.name) or uscis_older.identify(path.name)
        for kind, fy, q in [ident] if ident else records_identify(path.name):
            out.append(Listed(kind, fy, q, path.name, str(path)))
    return sort_listed(out)


def all_forms_rows(db: Database | None, cache: dict[tuple[int, int], list[dict]],
                   fy: int, quarter: int) -> list[dict] | None:
    """The all-forms file's rows for a quarter: parsed in this run, or held in the table; None when neither."""
    if (fy, quarter) in cache:
        return cache[(fy, quarter)]
    if db is None:
        return None
    try:
        got = query_rows(db, "SELECT form, title, received, approved, denied, pending "
                             "FROM uscis_form_quarters WHERE fy = ? AND quarter = ?", [fy, quarter])
    except Exception as exc:  # noqa: BLE001 - only "no such table" is an honest empty
        if "no such table" in str(exc).lower():
            return None
        raise
    if not got:
        return None
    return [{"form": str(r[0]), "title": str(r[1]),
             **{m: (None if v is None else int(v)) for m, v in zip(OFFICE_MEASURES, r[2:])}} for r in got]


def figure(v: int | float | None) -> str:
    """A figure for the log: with its commas, or N/A where USCIS withheld it or printed N/A."""
    return "N/A" if v is None else f"{v:,}"


def describe(p: Parsed) -> str:
    """One line on what a parse holds, for the log. Every figure goes through `figure`: any of them may be None."""
    if p.kind in RECORD_FAMILIES:
        key = RECORD_FAMILIES[p.kind].LATEST
        return f"{len(p.rows)} rows, {min(r[key] for r in p.rows)} to {max(r[key] for r in p.rows)}"
    if p.kind == "all_forms":
        i140 = next((r for r in p.rows if r["form"] == "I-140"), None)
        return (f"{len(p.rows)} forms, {p.quarter_start}..{p.quarter_end}; "
                f"I-140 median {figure(i140['median_months'])} months, pending {figure(i140['pending'])}" if i140 else
                f"{len(p.rows)} forms")
    if p.kind == "i485_offices":
        total = next(r for r in p.rows if r["code"] == "ALL")
        return (f"{len(p.rows) - 1} offices; employment pending {figure(total['emp_pending'])}; "
                f"{sum(r['suppressed'] for r in p.rows)} suppressed cells")
    if p.kind == "eb_awaiting":
        total = next(r["count"] for r in p.rows if r["country"] == "TOTAL" and r["category"] == "TOTAL")
        india = next(r["count"] for r in p.rows if r["country"] == "India" and r["category"] == "TOTAL")
        return f"as of {p.as_of}: {figure(total)} awaiting a visa, India {figure(india)}"
    if p.kind == "i765_categories":
        c9 = next(r for r in p.rows if r["code"] == "C09")
        return (f"{len(p.rows) - 1} codes; (c)(9) pending {figure(c9['all_pending'])} "
                f"({figure(c9['initial_pending'])} initial); {sum(r['suppressed'] for r in p.rows)} withheld cells")
    if p.kind == "i765_pending_days":
        top = next(r for r in reversed(p.rows) if r["filing"] == "initial" and r["scope"] == "all")
        return (f"as of {p.as_of}: {len({r['days_min'] for r in p.rows})} ranges; "
                f"{figure(top['count'])} initial applications pending {top['bucket']}")
    if p.kind == "net_backlog":
        by = {(r["measure"], r["form"]): r["value"] for r in p.rows}
        parts = []
        if ("net_backlog", "TOTAL") in by:
            forms = sum(1 for r in p.rows if r["measure"] == "net_backlog" and r["form"] != "TOTAL")
            parts.append(f"net backlog {figure(by[('net_backlog', 'TOTAL')])} across {forms} rows")
        if ("frontlog", "ALL") in by:
            parts.append(f"frontlog {figure(by[('frontlog', 'ALL')])}")
        return "; ".join(parts)
    if p.kind == "i907_premium":
        total = next(r for r in p.rows if r["form"] == "ALL")
        i140 = next(r for r in p.rows if r["form"] == "I-140")
        return f"{figure(total['total'])} premium requests, I-140 {figure(i140['total'])}"
    if p.kind == "n400_offices":
        total = next(r for r in p.rows if r["code"] == "ALL")
        return (f"{len(p.rows) - 1} offices; civilian pending {figure(total['civ_pending'])}, "
                f"all {figure(total['all_pending'])}; {sum(r['suppressed'] for r in p.rows)} suppressed cells")
    if p.kind == "family_awaiting":
        by = {(r["country"], r["category"]): r["count"] for r in p.rows}
        return f"{figure(by[('TOTAL', 'TOTAL')])} approved I-130s waiting for a visa, {figure(by[('TOTAL', 'F4')])} in F4"
    if p.kind == "i130_offices":
        total = next(r for r in p.rows if r["code"] == "ALL")
        return (f"{len(p.rows) - 1} offices; immediate relatives pending {figure(total['imm_pending'])}, "
                f"all {figure(total['all_pending'])}; {sum(r['suppressed'] for r in p.rows)} suppressed cells")
    if p.kind in FIGURE_FAMILIES:
        marks = sum(1 for r in p.rows if r["withheld"])
        return (f"{len(p.rows)} figures ({', '.join(sorted({r['breakdown'] for r in p.rows}))})"
                + (f", {marks} held back by USCIS" if marks else ""))
    countries = sorted({r["country"] for r in p.rows})
    return f"{len(p.rows)} cells across {len(countries)} sheets ({', '.join(countries)})"


def stamp_moves_forward(held: str | None, run: str) -> bool:
    """Whether a run's newest quarter may be stamped: never over a newer stamp already held."""
    return held is None or run >= held


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--local", help="Parse the quarterly workbooks in this directory instead of discovering")
    ap.add_argument("--dry-run", action="store_true", help="Parse and reconcile; write nothing")
    ap.add_argument("--force", action="store_true", help="Reload files already recorded as loaded")
    ap.add_argument("--accept-drift", action="store_true",
                    help="Load a quarter that lost keys the previous one carried")
    ap.add_argument("--skip-factsheet", action="store_true", help="Do not fetch the historical PDF")
    args = ap.parse_args(argv)
    started = time.time()

    listing_note, listing_failed, unread, documents = "", "", [], []
    if args.local:
        listed = local_listing(pathlib.Path(args.local))
        read = lambda item: pathlib.Path(item.url).read_bytes()  # noqa: E731
    else:
        log(f"Discovering the quarterly files from {DATA_PAGE} and the pages after it")
        listing = read_listing(fetch_uscis)
        listed = listing.files
        # A walk that stopped short would make every report past the stop read as gone.
        documents = [] if listing.stopped or listing.failed else listing.documents
        listing_note, listing_failed = listing.stopped, listing.failed
        log(f"  {listing.pages} listing page(s) read")
        for line in (listing_note, listing_failed):
            if line:
                log(f"  {line}")
        unread = unread_reports(listing.names, max((i.fy for i in listed), default=0))
        for name in unread:
            log(f"  WARNING: {name}: a report nothing of ours reads")
        read = lambda item: fetch_uscis(item.url, referer=DATA_PAGE)  # noqa: E731
    if not listed:
        raise SystemExit("no quarterly file found on the USCIS data page")
    by_kind: dict[str, list[Listed]] = {}
    for item in listed:
        by_kind.setdefault(item.kind, []).append(item)
    for kind, items in sorted(by_kind.items()):
        log(f"  {kind}: " + ", ".join(f"FY{i.fy} Q{i.quarter}" for i in items))
    for kind in KINDS:
        if kind not in by_kind:
            log(f"  WARNING: no {kind} file listed")

    db = None if args.dry_run else Database()
    if db is not None:
        ensure_tables(db)
    loads = {} if db is None else read_loads(db)
    if db is not None and documents:
        write_doc(db, NAMES_DOC, {"readOn": et_today(), "names": documents})

    written = 0
    loaded_names: list[str] = []
    refused: list[str] = []
    remarks: list[str] = []
    newest_as_of: dict[str, str] = {}
    forms_cache: dict[tuple[int, int], list[dict]] = {}
    if not args.force:
        for item in [i for i in listed if load_key(i) not in loads]:
            newer = newer_version_held(item.name, loads)
            if newer:
                log(f"  {item.name}: {newer}, which corrects it, is already loaded; left alone")
                listed.remove(item)
    due = [item for item in listed if args.force or load_key(item) not in loads]
    # The kinds that refuse a lost row are parsed before anything is stored, so each quarter's next one
    # can witness a retirement even in a database that holds no later quarter (drift_witness).
    ahead = read_ahead([item for item in due if item.kind in DRIFT_REFUSES], read)
    for item in listed:
        if not args.force and load_key(item) in loads:
            log(f"  {item.name}: already loaded {loads[load_key(item)].get('loadedOn', '')}; skipping")
            prior = "" if item.kind in RECORD_FAMILIES else quarter_end(item.fy, item.quarter)
            if prior > newest_as_of.get(item.kind, ""):
                newest_as_of[item.kind] = prior
            continue
        log(f"  {item.name}: {'loading, read ahead above' if item.name in ahead else 'fetching'}")
        try:
            n = load_one(db, item, read, forms_cache, remarks, accept_drift=args.accept_drift, ahead=ahead)
        except (Refusal, *READ_ERRORS) as exc:
            # This file's alone: it isn't recorded, so the next run tries it again, and this run ends red.
            log(f"    REFUSED: {exc}")
            refused.append(f"{item.name} ({str(exc)[:160]})")
            continue
        except Exception as exc:  # noqa: BLE001 - anything else a file trips (a sheet cut off mid-XML) is its alone too
            log(f"    FAILED: {type(exc).__name__}: {exc}")
            for line in traceback.format_exc().rstrip().splitlines():
                log(f"      {line}")
            refused.append(f"{item.name} ({type(exc).__name__}: {str(exc)[:160]})")
            continue
        # The freshness stamp is the quarter's last day for every kind. The
        # awaiting-visa sheet says "As of June 2026" and the class sheet names
        # a quarter, and neither is a date the health check can age.
        as_of = "" if item.kind in RECORD_FAMILIES else quarter_end(item.fy, item.quarter)
        if as_of > newest_as_of.get(item.kind, ""):
            newest_as_of[item.kind] = as_of
        if db is None:
            continue
        written += n
        loaded_names.append(item.name)
        loads[load_key(item)] = {"kind": item.kind, "fy": item.fy, "quarter": item.quarter,
                            "rows": n, "asOf": as_of, "loadedOn": et_today()}
        write_doc(db, LOADS_DOC, loads)
        log(f"    stored {n:,} rows")

    factsheet_note = ""
    factsheet_moved = False
    if not args.skip_factsheet:
        try:
            doc = fetch_factsheet()
            factsheet_note = f"; factsheet as of {doc['asOf']} ({len(doc['rows'])} rows)"
            for g in doc["glued"]:
                log(f"  factsheet footnote glue read past: {g}")
            if db is not None:
                if read_doc(db, FACTSHEET_DOC) != doc:
                    factsheet_moved = True
                write_doc(db, FACTSHEET_DOC, doc)
            log(f"  factsheet: {len(doc['rows'])} rows, data as of {doc['asOf']}")
        except (Exception, SystemExit) as exc:  # noqa: BLE001 - optional step, named in the run note
            # The factsheet is static and optional: a refusal here must not
            # fail the quarterly load it rides with. It is named in the run
            # note so the miss is on the record.
            factsheet_note = f"; factsheet NOT read ({exc})"
            log(f"  factsheet: not read ({exc})")

    trouble = ""
    if refused:
        trouble += f"; REFUSED {len(refused)} file(s): {'; '.join(refused)}"
    if listing_failed:
        trouble += f"; LISTING NOT READ TO THE END: {listing_failed}"
    if db is None:
        log(f"dry run: {len(listed) - len(refused)} of {len(listed)} file(s) parsed and reconciled, "
            f"nothing written{trouble}")
        return 1 if trouble else 0

    for kind, fresh in FRESHNESS.items():
        dataset, source = fresh["dataset"], fresh["source"]
        as_of = newest_as_of.get(kind)
        if not as_of:
            log(f"  {dataset}: nothing held, not stamped")
            continue
        held = held_as_of(db, dataset)
        if not stamp_moves_forward(held, as_of):
            # A history load (older quarters from the Internet Archive, through --local) describes the past:
            # stamping it would tell the health check the dataset is as old as the quarters it just read.
            log(f"  {dataset}: this run's newest quarter ends {as_of}, before the {held} already held; not stamped")
            continue
        stamp_freshness(db, dataset, as_of=as_of, source=source, cadence="Quarterly",
                        note=f"{len(by_kind.get(kind, []))} quarter(s) listed by USCIS; "
                             f"newest as of {as_of}",
                        max_age_days=MAX_AGE_DAYS)
    for kind, family in RECORD_FAMILIES.items():
        if kind in by_kind and (latest := db.scalar(f"SELECT MAX({family.LATEST}) FROM {family.TABLE}")):
            stamp_freshness(db, family.DATASET, as_of=family.last_day(str(latest)), source=family.SOURCE,
                            cadence="A record that ends here: USCIS publishes nothing later",
                            note=f"held to {latest}", max_age_days=None)
    note = (f"loaded {', '.join(loaded_names)}" if loaded_names
            else f"nothing new among {len(listed)} listed file(s)") + factsheet_note
    if unread:
        # Read by check_ingest_health.check_unread_uscis_reports. The run itself stays green: nothing failed.
        note += f"; {UNREAD_NOTE} {', '.join(unread)}"
    if listing_note:
        note += f"; {listing_note}"
    for remark in remarks:
        note += f"; {remark}"
    note += trouble
    # Checked on every run against what's held, so the run stays red until the list is fixed.
    unpaged = offices_without_a_page(newest_office_rows(db))
    if unpaged:
        note += f"; NO PAGE on the site for {len(unpaged)} office(s): {', '.join(unpaged)}"
    # The N-400 offices share the I-485 offices' codes and pages, and each office's page prints its N-400 figures, so
    # an N-400 office the list lacks turns the run red the same way.
    unpaged_n400 = [o for o in offices_without_a_page(newest_office_rows(db, "uscis_n400_offices")) if o not in unpaged]
    if unpaged_n400:
        note += f"; NO PAGE on the site for {len(unpaged_n400)} N-400 office(s): {', '.join(unpaged_n400)}"
    unpaged += unpaged_n400
    unpaged_i130 = [o for o in offices_without_a_page(newest_office_rows(db, "uscis_i130_offices")) if o not in unpaged]
    if unpaged_i130:
        note += f"; NO PAGE on the site for {len(unpaged_i130)} I-130 office(s): {', '.join(unpaged_i130)}"
    unpaged += unpaged_i130
    # The state pages read USCIS's list of offices by ZIP code, committed as a file: a newer list turns the run red.
    areas = ""
    if not args.local:
        try:
            if build_uscis_service_areas.main(["--check"]):
                areas = "USCIS's list of offices by ZIP code is newer than the state pages' copy"
        except (OSError, RuntimeError) as exc:
            areas = f"USCIS's list of offices by ZIP code could not be checked ({exc})"
        if areas:
            note += f"; {areas}"
    # The pages that print these figures are rebuilt only after a run that changed them (permtracker-uscis quarterly).
    if loaded_names or factsheet_moved:
        note_pages_changed(f"uscis quarterly: {', '.join(loaded_names) or 'the historical times factsheet'}")
    record_run(db, "ingest_uscis_quarterly.py", status="failed" if trouble else "ok",
               rows_written=written, note=note, started_at=started)
    log(f"done: {note}")
    if unpaged:
        # The quarter is loaded and stamped. The run still ends red: an office with no page is work for a person.
        log("FAILED: add each office above to src/lib/uscisOffices.json (code, name, state, slug), then rerun")
    if trouble:
        log("FAILED: the files named above were not loaded; the next run tries them again")
    if areas:
        log(f"FAILED: {areas}; see scripts/build_uscis_service_areas.py")
    return 1 if unpaged or trouble or areas else 0


def newer_printing_held(db: Database, p: Parsed) -> str | None:
    """The file in the current layout that already filled this quarter, which an older printing never overwrites."""
    if p.kind not in DRIFT_KEYS:
        return None
    table = TABLES[p.kind][0] if p.kind in TABLES else {"all_forms": "uscis_form_quarters",
                                                        "i485_offices": "uscis_i485_offices"}[p.kind]
    # The families share a table, so another family's file says nothing about this one's quarter.
    family = " AND family = ?" if p.kind in FIGURE_FAMILIES else ""
    held = db.scalar(f"SELECT source_file FROM {table} WHERE fy = ? AND quarter = ?{family} LIMIT 1",
                     [p.fy, p.quarter, *([p.kind] if family else [])])
    return str(held) if held and identify(str(held)) else None


def load_one(db: Database | None, item: Listed, read, forms_cache: dict[tuple[int, int], list[dict]],
             remarks: list[str], *, accept_drift: bool, ahead: Ahead | None = None) -> int:
    """Read, parse, check and (unless a dry run) store one file. Returns the rows parsed or stored; raises Refusal.

    A file read ahead (see read_ahead) is taken from `ahead`, whatever stopped it raised here as its own.
    A disagreement with the all-forms file inside the room allowed goes in `remarks`, for the run's note,
    and so does each row judged retired (drift_witnesses), with the quarter it went in.
    """
    got = (ahead or {}).get(item.name)
    if isinstance(got, BaseException):
        raise got
    p = got if got is not None else parse_counted(item, read(item))
    log(f"    parsed: {describe(p)}")
    counts, medians = p.rounded
    if counts or medians:
        log(f"    read as the sheet shows them: {counts} counts stored with a fraction, "
            f"{medians} medians stored unrounded")
    for note in p.notes:
        log(f"    note: {note}")
    if p.kind == "all_forms":
        forms_cache[(p.fy, p.quarter)] = [
            {"form": r["form"], "title": r["title"], **{m: r[m] for m in OFFICE_MEASURES}} for r in p.rows]
    checked = cross_check(p, all_forms_rows(db, forms_cache, p.fy, p.quarter))
    if checked:
        log(f"    {checked}")
    if checked.startswith("DIFFERS"):
        remarks.append(f"{item.name}: {checked}")
    if db is None:
        return len(p.rows)
    if p.kind in RECORD_FAMILIES:
        return store(db, p)
    older = uscis_older.identify(item.name) is not None
    if older and (newer := newer_printing_held(db, p)):
        log(f"    FY{p.fy} Q{p.quarter} is held from {newer}, a newer printing; left alone")
        return 0
    if older:
        # Titles and the form list changed many times across these years, so a quarter-on-quarter key check says nothing.
        return store(db, p)
    previous = previous_keys(db, p)
    for line in drift_notes(previous, p):
        log(f"    changed against the previous quarter: {line}")
    witnesses = drift_witnesses(db, p, ahead)
    later = set().union(*witnesses.values()) if witnesses else None
    lost_now = previous - {row_key(p, r) for r in p.rows} if previous is not None else set()
    lost = lost_now if witnesses else set()
    retired = sorted(lost - later) if lost else []
    if lost:
        if retired:
            log(f"    gone from every later quarter known too ({quarters_named(witnesses)}), "
                f"so retired rather than misread: {retired}")
        for key in sorted(lost & later):
            back = sorted(quarter for quarter, keys in witnesses.items() if key in keys)
            log(f"    {key!r} is back in FY{back[0][0]} Q{back[0][1]}"
                + (f" and {len(back) - 1} quarter(s) after it" if len(back) > 1 else "")
                + ", so its loss here isn't a retirement")
    findings = drift_findings(previous, p, later)
    if findings and not accept_drift:
        for f in findings:
            log(f"    DRIFT: {f}")
        raise Refusal(f"REFUSING {item.name}: keys were lost against the previous quarter; "
                      "read the list and re-run with --accept-drift if USCIS retired them")
    for f in findings:
        log(f"    drift accepted: {f}")
    n = store(db, p)
    if p.kind == "tps" and lost_now - set(retired):
        remarks.append(f"tps FY{p.fy} Q{p.quarter} no longer lists: {sorted(lost_now - set(retired))}")
    if retired:
        # Named in the run's note too, each with the quarter it went in, once the quarter is stored.
        remarks.append(f"{p.kind} FY{p.fy} Q{p.quarter} retired (gone from every later quarter known): {retired}")
    return n


if __name__ == "__main__":
    sys.exit(main())
