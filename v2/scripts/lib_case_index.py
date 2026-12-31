"""One case, one row: the merge behind the case index (case_search, and lca_search for the LCAs).

Owns: turning the source rows of ONE case into its one index row, by the fixed order the search design sets
(.planning/build-2026-11-22/SEARCH-DESIGN-2026-12-01.md, "One case in several sources" and "The index contract").
Pure functions only: a builder reads the tables (scripts/build_case_index.py) and hands each case's rows in, already
aliased to the shapes below, so every program merges by the same few rules:

- Status: the newest reading. A live reading is dated by the Eastern day its status was written (fetched_at), DOL's
  file by its decision date. A decision DOL published stands against a live reading older than it, and against one
  the sweep itself marks settled by the file (an H-2B IN PROCESS DOL's live service never moved). A newer live
  reading wins: a later decision (CERTIFIED - EXPIRED, a withdrawal, a Board ruling) or an appeal, a reconsideration
  or a redetermination, which reopens the case (is_final 0, decided_on still DOL's date). On Dec 1 2026 every one of
  the 241 open live readings over a published decision was such a step, read after the decision.
- Filed on: DOL's date in its file, else the live date, else the job posting's submitted day.
- Decided on: the file's decision date, else the Eastern day our check first saw it move from open to final
  (decided_seen = 1), else none. A first sighting is never a decision we saw.
- Employer, title: the file's, else the posting's, else the live record's; the slug is the page employer_page_map
  gives the first of those spellings it knows. Wage, firm, state, occupation, city: the file's, else (seasonal) the
  posting's; the live record has none. The yearly wage is comparableWage's (scripts/lib_wage.py).
- Sources: every source holding the case, in SOURCE_ORDER. A report joins a case only by its number.

The status groups are the site's one rule (scripts/lib_status_groups.py). `index_norm` is the one normaliser both
sides of the builder's diff go through (libSQL returns integers as strings).
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence

from lib_days import real_day as day
from lib_db import canon, et_date
from lib_reported_cases import PREMIUM_FIELDS
from lib_status_groups import (
    FINAL_GROUPS, canonical_status, dol_final, dol_group, uscis_group,
)
from lib_wage import ranged_wage
from lib_workers import one_visa

COLUMNS: tuple[str, ...] = (
    "program", "case_number", "status", "status_group", "is_final", "filed_on", "decided_on", "decided_seen",
    "employer", "employer_slug", "job_title", "soc", "soc_group", "state", "city", "wage", "wage_unit", "wage_yearly",
    "firm", "firm_slug", "visa_class", "form", "category", "country", "sources", "status_from", "detail_from",
    "updated_at",
)
# Every column but the stamp of the write: a row whose values didn't change is never rewritten.
DIFF_COLUMNS: tuple[str, ...] = tuple(c for c in COLUMNS if c != "updated_at")
# Where a report is handled and whether a petition of it was premium (Dec 22 2026): people's reports alone have them. The
# table has them once `build_case_index.py --report-places` has added the columns, and a build writes them only then.
REPORT_PLACES: tuple[str, ...] = ("office", "center", "post", "premium")
SOURCE_ORDER: tuple[str, ...] = ("file", "history", "live", "posting", "sample", "report", "app")
PROGRAMS: tuple[str, ...] = ("perm", "pwd", "lca", "h2a", "h2b", "cw1", "uscis", "report")

# The DOL form behind each program, and the seasonal forms by the number's form code (src/lib/seasonalForms.ts,
# SEASONAL_FORMS; scripts/test_lib_case_index.py reads that file and holds the two equal).
DOL_FORMS = {"perm": "ETA-9089", "pwd": "ETA-9141", "lca": "ETA-9035"}
SEASONAL_FORMS: dict[str, tuple[str, str]] = {
    "H-300": ("h2a", "ETA-9142A"),
    "H-400": ("h2b", "ETA-9142B"),
    "P-400": ("h2b", "ETA-9141"),
    "P-500": ("cw1", "ETA-9141"),
    "JO-A-300": ("h2a", "ETA-790A"),
    "C-500": ("cw1", "ETA-9142C"),
}
_FORM_CODE = re.compile(r"^((?:JO-A|[A-Z])-\d{3})-")
# A SOC detail group as the site keys it (socGroup, convex/lib/socCode.ts, whose GROUP pattern the test holds this
# to): a SOC code's first seven characters, or nothing for a value that isn't one.
_SOC_GROUP = re.compile(r"^(\d{2}-\d{4})")


# ---------------------------------------------------------------------------
# Values, read the same whatever side they came from
# ---------------------------------------------------------------------------

def text(v) -> str | None:
    s = str(v).strip() if v is not None else ""
    return s or None


def number(v) -> float | None:
    if v is None or v == "":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def flag(v) -> int:
    """A stored 0/1 as an int: libSQL hands integers back as strings."""
    try:
        return 1 if int(float(v or 0)) else 0
    except (TypeError, ValueError):
        return 0


def soc_group(code) -> str | None:
    m = _SOC_GROUP.match(str(code or "").strip())
    return m.group(1) if m else None


def seasonal_program(case_number: str) -> str | None:
    """h2a, h2b or cw1 for a seasonal number by its form code; None for any other number."""
    m = _FORM_CODE.match(case_number or "")
    got = SEASONAL_FORMS.get(m.group(1)) if m else None
    return got[0] if got else None


def form_of(program: str, case_number: str) -> str | None:
    if program in DOL_FORMS:
        return DOL_FORMS[program]
    m = _FORM_CODE.match(case_number or "")
    got = SEASONAL_FORMS.get(m.group(1)) if m else None
    return got[1] if got else None


def sources_tag(present: Iterable[str]) -> str:
    have = set(present)
    return ",".join(s for s in SOURCE_ORDER if s in have)


def empty_row(program: str, case_number: str) -> dict:
    row = {c: None for c in COLUMNS}
    row.update(program=program, case_number=case_number, is_final=0, decided_seen=0, status_group="other")
    return row


# The earliest day a case in these records can carry: DOL's oldest files start in the 1990s (the PERM program itself in
# 2005), so anything before is a typing slip in a source, never a filing.
EARLIEST_DAY = "1990-01-01"


def plausible_days(row: dict, today: str) -> dict:
    """The row with a filing, received or decision day that can't be real (after `today`, the Eastern day, or before EARLIEST_DAY)
    left empty: a reader's timeline once said a case was filed on Oct 21, 2924, and it led every newest-first list."""
    for column in ("filed_on", "decided_on", "received_on"):
        d = row.get(column)
        if d and (d > today or d < EARLIEST_DAY):
            row[column] = None
    return row


def index_norm(row: Mapping, columns: Sequence[str] = DIFF_COLUMNS) -> tuple:
    """One row as comparable values, a built dict or a stored one: every DIFF column (of the table `columns` names)
    through lib_db.canon, so '0' and 0, 93205.0 and 93205, None and '' compare equal and the diff writes only what
    changed."""
    return tuple(canon(row.get(c)) for c in columns)


# ---------------------------------------------------------------------------
# When our check first saw a case decided
# ---------------------------------------------------------------------------

def first_final_day(program: str, events: Sequence[Mapping], watched_from_ms: int = 0) -> str | None:
    """The Eastern day of the first move our sweep watched from an open status into a final one, or None.

    `events` are the case's rows from its program's events table (changed_at, from_status, to_status, to_final).
    A move before `watched_from_ms` is a first sighting during a catch-up, not a decision we saw (PERM's sweep read
    every case anew on Aug 28 and 29 2026; ingest_case_status_direct.WATCHED_FROM_MS). A move out of a status already
    final (an expiry, a Board ruling after a denial) is no decision either.
    """
    best: int | None = None
    for e in events:
        at = int(number(e.get("changed_at")) or 0)
        if at < watched_from_ms or not flag(e.get("to_final")):
            continue
        # From a blank status is the first word we read for it, not a move; from a final one is no decision.
        if not canonical_status(e.get("from_status")) or dol_final(program, e.get("from_status")):
            continue
        best = at if best is None else min(best, at)
    return et_date(best) if best is not None else None


def first_final_day_uscis(events: Sequence[Mapping]) -> str | None:
    """The first day the sample saw a receipt move from an open status into a final one (uscis_sample_events)."""
    days = []
    for e in events:
        _, was_final = uscis_group(e.get("from_status"), e.get("from_grp"))
        _, now_final = uscis_group(e.get("to_status"), e.get("to_grp"))
        d = day(e.get("on_day"))
        if d and now_final and not was_final and e.get("from_status"):
            days.append(d)
    return min(days) if days else None


# ---------------------------------------------------------------------------
# DOL programs
# ---------------------------------------------------------------------------

def pick_status(program: str, published: Mapping | None, live: Mapping | None) -> tuple[str | None, str | None, int]:
    """(status, where it came from, is_final) for a DOL case by the index's order. See the module's first rule."""
    pub = canonical_status(published.get("status")) if published else ""
    now = canonical_status(live.get("status")) if live else ""
    pub_decided = bool(pub) and dol_group(pub) in FINAL_GROUPS
    if not now:
        return (pub or None), ("file" if pub else None), (1 if pub_decided else 0)
    if not pub:
        return now, "live", flag(live.get("is_final"))
    if now == pub:
        return pub, "file", (1 if pub_decided else 0)
    if not pub_decided:
        # A file row still in review (the older LCA file holds one): any live reading is newer.
        return now, "live", flag(live.get("is_final")) or (1 if dol_group(now) in FINAL_GROUPS else 0)
    pub_day = day(published.get("decision_date"))
    seen = et_date(live.get("fetched_at")) if number(live.get("fetched_at")) else None
    after = bool(seen) and (pub_day is None or seen >= pub_day)
    if dol_group(now) in FINAL_GROUPS:
        # Both decided: the newer reading. A live reading with no day, or one older than DOL's decision, loses.
        return (now, "live", 1) if after else (pub, "file", 1)
    if after and not flag(live.get("is_final")):
        # An open reading taken since the decision: an appeal or a redetermination reopened the case.
        return now, "live", 0
    return pub, "file", 1


def _first_page(slugs: Iterable, pages: Mapping[str, str]) -> str | None:
    for s in slugs:
        s = text(s)
        if s and s in pages:
            return pages[s]
    return None


def merge_dol(program: str, case_number: str, *, file: Mapping | None = None, history: Mapping | None = None,
              live: Mapping | None = None, posting: Mapping | None = None, seen_final_day: str | None = None,
              reports: Sequence[Mapping] = (), employer_pages: Mapping[str, str] | None = None,
              firm_pages: Mapping[str, str] | None = None) -> dict | None:
    """One DOL case's index row from its sources, each a dict in the common shape or None:

    file / history: status, received_date, decision_date, employer_name, employer_slug, job_title, soc_code, state,
      city, wage, wage_unit, attorney_name, attorney_slug, visa_class, country
    live: status, is_final, filing_date, employer_name, employer_slug, job_title, visa_type, fetched_at (ms)
    posting: employer_name, employer_slug, job_title, soc_code, state, city, wage, wage_unit, submitted_date, visa

    `file` is DOL's current file and `history` its older one; a case in both is the current file's (the older is
    still tagged). None when no source holds the case.
    """
    if not (file or history or live or posting or reports):
        return None
    employer_pages = employer_pages or {}
    firm_pages = firm_pages or {}
    row = empty_row(program, case_number)
    published = file or history
    status, status_from, is_final = pick_status(program, published, live)
    group = dol_group(status)
    rep = report_reading(reports[0]) if reports and status is None else None
    if rep is not None:
        # Only a person's word for it: the report's reading stands until DOL's does.
        status, status_from, is_final, group = rep["status"], "report", rep["is_final"], rep["group"]
    row.update(status=status, status_from=status_from, is_final=is_final, status_group=group)

    pub_decided = bool(published) and dol_group(published.get("status")) in FINAL_GROUPS
    decided = day(published.get("decision_date")) if pub_decided else None
    if decided:
        row["decided_on"], row["decided_seen"] = decided, 0
    elif is_final and seen_final_day:
        row["decided_on"], row["decided_seen"] = day(seen_final_day), 1
    elif rep is not None:
        row["decided_on"] = rep["decided_on"]
    row["filed_on"] = (day(published.get("received_date")) if published else None) \
        or (day(live.get("filing_date")) if live else None) \
        or (day(posting.get("submitted_date")) if posting else None) \
        or (rep["filed_on"] if rep is not None else None)

    named = [s for s in (published, posting, live) if s]
    row["employer"] = next((text(s.get("employer_name")) for s in named if text(s.get("employer_name"))), None)
    row["employer_slug"] = _first_page((s.get("employer_slug") for s in named), employer_pages)
    row["job_title"] = next((text(s.get("job_title")) for s in named if text(s.get("job_title"))), None)

    detail, row["detail_from"] = (published, "file") if published else ((posting, "posting") if posting else (None, None))
    if detail:
        row["soc"] = text(detail.get("soc_code"))
        row["soc_group"] = soc_group(detail.get("soc_code"))
        row["state"] = text(detail.get("state"))
        row["city"] = text(detail.get("city"))
        row["wage"] = number(detail.get("wage"))
        row["wage_unit"] = text(detail.get("wage_unit"))
        row["wage_yearly"] = ranged_wage(program, row["wage"], row["wage_unit"])
        row["firm"] = text(detail.get("attorney_name"))
        firm_src = text(detail.get("attorney_slug"))
        # PERM's firm pages key its cases by the file's own slug; the other files' spellings reach a page through
        # firm_page_map, and one that reaches none has no page.
        row["firm_slug"] = firm_src if program == "perm" else (firm_pages.get(firm_src) if firm_src else None)
        row["country"] = text(detail.get("country"))
    row["visa_class"] = one_visa((text(published.get("visa_class")) if published else None) \
        or (text(live.get("visa_type")) if live else None) or (text(posting.get("visa")) if posting else None))
    row["form"] = form_of(program, case_number)
    row["sources"] = sources_tag(
        [t for t, s in (("file", file), ("history", history), ("live", live), ("posting", posting)) if s]
        + (["report"] if reports else []))
    return row


# ---------------------------------------------------------------------------
# USCIS receipts in our sample
# ---------------------------------------------------------------------------

def merge_uscis(receipt: str, sample: Mapping | None, *, seen_final_day: str | None = None,
                reports: Sequence[Mapping] = ()) -> dict | None:
    """One receipt's row from the sample's reading (uscis_sample_cases: status, grp, form, checked_on, since_on).
    USCIS's words stay as it prints them. The sample knows no receipt day, so filed_on stays empty."""
    if not sample and not reports:
        return None
    row = empty_row("uscis", receipt)
    if sample:
        row["status"] = text(sample.get("status"))
        row["status_group"], final = uscis_group(sample.get("status"), sample.get("grp"))
        row["is_final"] = 1 if final else 0
        row["status_from"] = "sample"
        row["form"] = text(sample.get("form"))
        if final and seen_final_day:
            row["decided_on"], row["decided_seen"] = day(seen_final_day), 1
    else:
        rep = report_reading(reports[0])
        row.update(status=rep["status"], status_group=rep["group"], is_final=rep["is_final"], status_from="report",
                   form=rep["form"], filed_on=rep["filed_on"], decided_on=rep["decided_on"])
    row["sources"] = sources_tag((["sample"] if sample else []) + (["report"] if reports else []))
    return row


# The receipts' own table (Dec 9 2026; build_case_index.py RECEIPT_TABLE): what a receipt has in place of an employer,
# a job, a worksite and a wage. filed_on is the first day of the month USCIS received it (the sample knows the month,
# never the day), so a filing range and the bars by filing month read a receipt by its month. moved_on is the newest
# day the sample saw its status change; since_on the day it first saw the status it holds; checked_on its newest check,
# which no row is built with (a page reads it from the sample's table); received_on the day USCIS received it, where its own page once gave it.
RECEIPT_COLUMNS: tuple[str, ...] = (
    "program", "case_number", "status", "status_group", "is_final", "filed_on", "decided_on", "decided_seen", "form",
    "block", "moved_on", "since_on", "checked_on", "kind", "sources", "updated_at", "received_on",
)
# USCIS's own words for a filing that came in. "Case Was Received At My Local Office" is a move, never the filing.
_WAS_RECEIVED = re.compile(r"^case was received(?: and a receipt notice was sent)?\W*$", re.I)
_MONTH = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def received_day(history: Sequence[Mapping]) -> str | None:
    """The day USCIS's own page gave under "Case Was Received", the earliest one; None when no check read that status."""
    return min((d for d in (day(h.get("usc_on")) for h in history if _WAS_RECEIVED.match(str(h.get("status") or "").strip()))
                if d), default=None)


def receipt_row(receipt: str, sample: Mapping | None, events: Sequence[Mapping] = (),
                history: Sequence[Mapping] = ()) -> dict | None:
    """One receipt's row in the receipts' table, from the sample's reading (uscis_sample_cases: status, grp, form,
    since_on, block, month, kind) and the moves it logged (uscis_sample_events: on_day, from_grp, to_grp,
    from_status, to_status); `history` is what received_day reads. USCIS's words stay as it prints them. A first sighting (no status before it) is never a
    move. USCIS publishes no employer, job, worksite or wage for a receipt, and the row has no place for one."""
    if not sample:
        return None
    group, final = uscis_group(sample.get("status"), sample.get("grp"))
    month = text(sample.get("month"))
    moves = [d for d in (day(e.get("on_day")) for e in events if text(e.get("from_status"))) if d]
    seen_final = first_final_day_uscis(events) if final else None
    return {
        "program": "uscis",
        "case_number": receipt,
        "status": text(sample.get("status")),
        "status_group": group,
        "is_final": 1 if final else 0,
        "filed_on": f"{month}-01" if month and _MONTH.match(month) else None,
        "decided_on": day(seen_final) if seen_final else None,
        "decided_seen": 1 if seen_final else 0,
        "form": text(sample.get("form")),
        "block": text(sample.get("block")),
        "moved_on": max(moves) if moves else None,
        "since_on": day(sample.get("since_on")),
        "kind": text(sample.get("kind")),
        "sources": "sample",
        "updated_at": None,
        "received_on": received_day(history),
    }


# ---------------------------------------------------------------------------
# People's reports (reported_cases)
# ---------------------------------------------------------------------------

# Each filing a report can hold: (form, filed field(s), decided field, decision field, the word its decided day means
# where a report gives no decision). A row shows the last one it has a date for, so the filings beside the road come
# first and the road's own steps after them, in order.
REPORT_STEPS: tuple[tuple[str | None, tuple[str, ...], str, str | None, str | None], ...] = (
    ("I-129", ("h1b_filed",), "h1b_decided", "h1b_decision", None),
    ("I-765", ("opt_filed",), "opt_approved", None, "approved"),
    ("I-765", ("stem_filed",), "stem_approved", None, "approved"),
    ("I-539", ("h4_filed",), "h4_approved", None, "approved"),
    ("I-539", ("i539_filed",), "i539_approved", None, "approved"),
    ("ETA-9141", ("pwd_filed",), "pwd_issued", None, "issued"),
    ("ETA-9089", ("perm_filed",), "perm_decided", "perm_decision", None),
    ("I-130", ("i130_receipt",), "i130_decided", "i130_decision", None),
    ("I-140", ("i140_receipt",), "i140_decided", "i140_decision", None),
    (None, ("nvc_complete", "consular_scheduled", "consular_interview"), "visa_issued", "consular_outcome", None),
    ("I-485", ("i485_receipt",), "i485_decided", "i485_decision", None),
)
# A report's own words (lib_reported_cases.DECISIONS and CONSULAR_OUTCOMES), as a status and its group.
REPORT_WORDS: dict[str, tuple[str, str]] = {
    "approved": ("APPROVED", "approved"), "issued": ("ISSUED", "approved"),
    "denied": ("DENIED", "denied"), "refused": ("REFUSED", "denied"),
    "withdrawn": ("WITHDRAWN", "withdrawn"),
    "pending": ("PENDING", "waiting"), "221g": ("221G", "waiting"),
}


def report_reading(report: Mapping) -> dict:
    """The furthest step a report has a date for, as a status: its decision word, PENDING with no decision yet, or
    DECIDED when only a decision date was given. Dates are the person's own (decided_seen stays 0)."""
    chosen = None
    for form, filed_fields, decided_field, decision_field, implied in REPORT_STEPS:
        filed = next((report.get(f) for f in filed_fields if report.get(f)), None)
        decided = report.get(decided_field)
        decision = report.get(decision_field) if decision_field else (implied if decided else None)
        if filed or decided or decision:
            chosen = (form, filed, decided, decision)
    if chosen is None:
        return {"status": None, "group": "other", "is_final": 0, "form": None, "filed_on": None, "decided_on": None}
    form, filed, decided, decision = chosen
    word = REPORT_WORDS.get(str(decision or "").strip().lower())
    if word is None:
        word = ("DECIDED", "other") if decided else ("PENDING", "waiting")
    status, group = word
    final = 1 if group in FINAL_GROUPS or status == "DECIDED" else 0
    return {"status": status, "group": group, "is_final": final, "form": form, "filed_on": day(filed),
            "decided_on": day(decided) if final else None}


def report_premium(report: Mapping) -> str | None:
    """"yes" when any petition of the case was premium, "no" when the report says none was, None when it doesn't say."""
    said = {str(v).strip().lower() for v in (report.get(f) for f in PREMIUM_FIELDS) if v}
    return "yes" if said - {"none"} else "no" if said else None


def report_row(report: Mapping) -> dict | None:
    """A listed report with no DOL number or receipt, as its own row: "report:<case_id>". `listed`
    (lib_reported_steps.listed) is the one rule for which report may be a row with its dates: shown, no repeat, and
    nothing in it shared on this site, whose exact dates the Privacy Policy says a list never shows. `shows` as stored
    also leaves out a public post with no step on a road this search has."""
    case_id = text(report.get("case_id"))
    if not case_id or not flag(report.get("shows")) or not flag(report.get("listed")):
        return None
    rep = report_reading(report)
    row = empty_row("report", f"report:{case_id}")
    row.update(status=rep["status"], status_group=rep["group"], is_final=rep["is_final"], filed_on=rep["filed_on"],
               decided_on=rep["decided_on"], form=rep["form"], category=text(report.get("category")),
               country=text(report.get("chargeability")), sources="report", status_from="report",
               office=text(report.get("office_name")), center=text(report.get("center")),
               post=text(report.get("post_name")), premium=report_premium(report))
    return row
