#!/usr/bin/env python3
"""The case index's merge: every rule, every overlap the data map lists, every program.

One case in several sources becomes one row (scripts/lib_case_index.py). These are the cases the search design
names: a case only live, only in the file, in both and disagreeing, a seasonal case with only its job posting, a
USCIS receipt, a report with a DOL number, and the seven overlaps DATA-MAP-2026-12-01.md lists. Case numbers and
receipts here are made up.

    python3 scripts/test_lib_case_index.py
"""
from __future__ import annotations

import datetime as dt
import pathlib
import re
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import lib_case_index as ci  # noqa: E402

FAILURES: list[str] = []
SEEN_PROGRAMS: set[str] = set()
V2 = pathlib.Path(__file__).resolve().parent.parent
ET = ZoneInfo("America/New_York")


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def pick(row: dict | None, *cols: str) -> tuple:
    if row is not None:
        SEEN_PROGRAMS.add(row["program"])
    return tuple(None if row is None else row[c] for c in cols)


def ms(day: str, hour: int = 12) -> str:
    """A stamp at `hour` Eastern on `day`, as libSQL hands one back (a string)."""
    y, m, d = map(int, day.split("-"))
    return str(int(dt.datetime(y, m, d, hour, tzinfo=ET).timestamp() * 1000))


PAGES = {"acme-llc": "acme", "acme-inc": "acme", "zeta-farms": "zeta-farms"}
FIRMS = {"smith-law": "smith-and-co"}
G1 = "G-100-26001-000001"


def perm_file(**kw) -> dict:
    base = {"status": "certified", "received_date": "2025-01-02", "decision_date": "2026-04-24",
            "employer_name": "ACME LLC", "employer_slug": "acme-llc", "job_title": "Engineer",
            "soc_code": "15-1252.00", "state": "CA", "city": "San Jose", "wage": 150000.0, "wage_unit": None,
            "attorney_name": "Smith Law", "attorney_slug": "smith-law", "visa_class": "H-1B", "country": "INDIA"}
    return {**base, **kw}


def live(status: str, seen_day: str, *, final: int | str = 0, **kw) -> dict:
    base = {"status": status, "is_final": str(final), "filing_date": "2025-01-03", "employer_name": "Acme, Inc.",
            "employer_slug": "acme-inc", "job_title": "Software Engineer", "visa_type": None,
            "fetched_at": ms(seen_day)}
    return {**base, **kw}


# ---------------------------------------------------------------------------


def check_contract_shape() -> None:
    want = ("program case_number status status_group is_final filed_on decided_on decided_seen employer employer_slug "
            "job_title soc soc_group state city wage wage_unit wage_yearly firm firm_slug visa_class form category "
            "country sources status_from detail_from updated_at").split()
    check("the columns are the contract's, in its order", ci.COLUMNS, tuple(want))
    check("the diff leaves out only the write's stamp", set(ci.COLUMNS) - set(ci.DIFF_COLUMNS), {"updated_at"})
    check("sources keep the contract's order", ci.sources_tag(["live", "file", "report", "history"]),
          "file,history,live,report")
    check("no source, no row", ci.merge_dol("perm", G1), None)


def check_perm_file_only() -> None:
    r = ci.merge_dol("perm", G1, file=perm_file(), employer_pages=PAGES, firm_pages=FIRMS)
    check("file only: DOL's word in capitals, approved, final",
          pick(r, "status", "status_group", "is_final", "status_from"), ("CERTIFIED", "approved", 1, "file"))
    check("file only: filed and decided from the file, not seen",
          pick(r, "filed_on", "decided_on", "decided_seen"), ("2025-01-02", "2026-04-24", 0))
    check("file only: the detail is the file's",
          pick(r, "detail_from", "soc", "soc_group", "state", "city", "wage", "wage_unit", "wage_yearly"),
          ("file", "15-1252.00", "15-1252", "CA", "San Jose", 150000.0, None, 150000.0))
    check("file only: PERM's firm slug is the file's own, its employer the map's page",
          pick(r, "firm", "firm_slug", "employer", "employer_slug"), ("Smith Law", "smith-law", "ACME LLC", "acme"))
    check("file only: form, visa, country, sources",
          pick(r, "form", "visa_class", "country", "sources", "category"), ("ETA-9089", "H-1B", "INDIA", "file", None))


def check_perm_history() -> None:
    old = perm_file(status="denied", received_date=None, decision_date="2014-05-01", attorney_slug=None)
    r = ci.merge_dol("perm", "A-13001-00001", history=old, employer_pages=PAGES)
    check("the older file alone: its decision, no received day before FY2015",
          pick(r, "status", "status_group", "filed_on", "decided_on", "sources", "status_from", "detail_from"),
          ("DENIED", "denied", None, "2014-05-01", "history", "file", "file"))
    # Overlap 1: perm_cases over perm_cases_history, everywhere.
    r = ci.merge_dol("perm", "A-13001-00001", file=perm_file(status="withdrawn"), history=old, employer_pages=PAGES)
    check("current file over the older one, both tagged", pick(r, "status", "decided_on", "sources"),
          ("WITHDRAWN", "2026-04-24", "file,history"))


def check_perm_live_only() -> None:
    r = ci.merge_dol("perm", G1, live=live("ANALYST REVIEW", "2026-08-28"), employer_pages=PAGES)
    check("live only, pending: waiting, filed from the live date, nothing decided",
          pick(r, "status", "status_group", "is_final", "filed_on", "decided_on", "decided_seen", "status_from"),
          ("ANALYST REVIEW", "waiting", 0, "2025-01-03", None, 0, "live"))
    check("live only: employer and title from the live record, no detail",
          pick(r, "employer", "employer_slug", "job_title", "detail_from", "wage", "state", "sources"),
          ("Acme, Inc.", "acme", "Software Engineer", None, None, None, "live"))
    r = ci.merge_dol("perm", G1, live=live("CERTIFIED", "2026-10-02", final=1), seen_final_day="2026-10-02")
    check("live only, decided while we watched: decided on the day we saw it, labelled seen",
          pick(r, "status_group", "is_final", "decided_on", "decided_seen"), ("approved", 1, "2026-10-02", 1))
    r = ci.merge_dol("perm", G1, live=live("CERTIFIED", "2026-08-28", final=1))
    check("live only, already decided when first read: no decision day", pick(r, "decided_on", "decided_seen"),
          (None, 0))
    r = ci.merge_dol("perm", G1, live=live("ANALYST REVIEW", "2026-09-01"), seen_final_day="2026-09-03")
    check("a seen day on an open case is ignored", pick(r, "decided_on", "decided_seen"), (None, 0))
    r = ci.merge_dol("perm", G1, live=live("ANALYST REVIEW", "2026-09-01", employer_slug="unknown-co"))
    check("an employer spelling the map doesn't know has no page yet", pick(r, "employer", "employer_slug"),
          ("Acme, Inc.", None))
    r = ci.merge_dol("perm", G1, live=live("", "2026-09-01"))
    check("a blank live status says nothing", pick(r, "status", "status_group", "is_final"), (None, "other", 0))


def check_perm_both() -> None:
    # Overlap 2: published PERM vs live, one row.
    r = ci.merge_dol("perm", G1, file=perm_file(), live=live("CERTIFIED", "2026-08-28", final=1), employer_pages=PAGES)
    check("both agree: the file's reading, both tagged, the file's spelling",
          pick(r, "status", "status_from", "sources", "employer", "job_title"),
          ("CERTIFIED", "file", "file,live", "ACME LLC", "Engineer"))
    r = ci.merge_dol("perm", G1, file=perm_file(), live=live("CERTIFIED - EXPIRED", "2026-10-21", final=1))
    check("a later decision live is shown; DOL's decision day stays",
          pick(r, "status", "status_group", "is_final", "status_from", "decided_on", "decided_seen"),
          ("CERTIFIED - EXPIRED", "approved", 1, "live", "2026-04-24", 0))
    r = ci.merge_dol("perm", G1, file=perm_file(status="withdrawn", decision_date="2026-09-15"),
                     live=live("CERTIFIED", "2026-08-28", final=1))
    check("a file decision newer than the live reading wins", pick(r, "status", "status_from"), ("WITHDRAWN", "file"))
    r = ci.merge_dol("perm", G1, file=perm_file(), live=live("ANALYST REVIEW", "2026-03-01"))
    check("a stale open reading never undoes a published decision",
          pick(r, "status", "is_final", "status_from"), ("CERTIFIED", 1, "file"))
    r = ci.merge_dol("perm", G1, file=perm_file(status="denied", decision_date="2026-03-02"),
                     live=live("BALCA APPEALS", "2026-08-28"))
    check("an appeal read after the denial reopens the case, DOL's decision day kept",
          pick(r, "status", "status_group", "is_final", "status_from", "decided_on"),
          ("BALCA APPEALS", "waiting", 0, "live", "2026-03-02"))
    r = ci.merge_dol("perm", G1, file=perm_file(status="denied", decision_date="2026-09-02"),
                     live=live("RECONSIDERATION APPEALS", "2026-08-28"))
    check("an appeal read before the denial was published is older: the denial stands",
          pick(r, "status", "is_final"), ("DENIED", 1))
    r = ci.merge_dol("perm", G1, file=perm_file(), live=live("", "2026-10-01"))
    check("a blank live status leaves the file's", pick(r, "status", "sources"), ("CERTIFIED", "file,live"))
    r = ci.merge_dol("perm", G1, file=perm_file(decision_date=None), live=live("CERTIFIED - EXPIRED", "2026-10-01",
                                                                               final=1))
    check("a file decision with no day: the live reading is the newer", pick(r, "status", "decided_on"),
          ("CERTIFIED - EXPIRED", None))
    r = ci.merge_dol("perm", G1, file=perm_file(received_date=None), live=live("CERTIFIED", "2026-08-28", final=1))
    check("filed on falls back to the live date", pick(r, "filed_on"), ("2025-01-03",))


def check_reports() -> None:
    report = {"case_id": "timeline:1", "perm_filed": "2025-01-02", "perm_decided": "2026-04-20",
              "perm_decision": "approved", "shows": "1"}
    r = ci.merge_dol("perm", G1, file=perm_file(), reports=[report])
    check("a report with the DOL number joins its case; DOL's reading stands",
          pick(r, "status", "status_from", "sources", "decided_on"), ("CERTIFIED", "file", "file,report", "2026-04-24"))
    r = ci.merge_dol("perm", G1, reports=[report])
    check("a report with a DOL number DOL's tables don't hold: its own reading",
          pick(r, "status", "status_group", "is_final", "status_from", "filed_on", "decided_on", "sources"),
          ("APPROVED", "approved", 1, "report", "2025-01-02", "2026-04-20", "report"))
    r = ci.merge_uscis("TST0000000001", None, reports=[{"case_id": "x", "i485_receipt": "2025-05-01"}])
    check("a report with a receipt the sample hasn't read",
          pick(r, "program", "status", "status_group", "form", "filed_on", "sources", "status_from"),
          ("uscis", "PENDING", "waiting", "I-485", "2025-05-01", "report", "report"))


def check_report_rows() -> None:
    base = {"case_id": "sheet:7", "shows": "1", "listed": "1", "category": "EB-2", "chargeability": "India"}
    r = ci.report_row({**base, "i140_receipt": "2024-02-01", "i140_decided": "2024-03-01", "i140_decision": "approved",
                       "i485_receipt": "2024-06-01", "i485_decided": "2025-01-10", "i485_decision": "approved"})
    check("a report without a number is its own row at its furthest step",
          pick(r, "program", "case_number", "status", "status_group", "is_final", "form", "filed_on", "decided_on"),
          ("report", "report:sheet:7", "APPROVED", "approved", 1, "I-485", "2024-06-01", "2025-01-10"))
    check("its category and country, decided by the person, not seen",
          pick(r, "category", "country", "decided_seen", "sources", "status_from", "employer"),
          ("EB-2", "India", 0, "report", "report", None))
    r = ci.report_row({**base, "nvc_complete": "2025-02-01", "visa_issued": "2025-06-01", "consular_outcome": "issued"})
    check("the consulate's road: issued is approved, no USCIS form",
          pick(r, "status", "status_group", "form", "filed_on"), ("ISSUED", "approved", None, "2025-02-01"))
    r = ci.report_row({**base, "consular_interview": "2025-02-01", "consular_outcome": "221g"})
    check("a 221(g) still waits", pick(r, "status", "status_group", "is_final"), ("221G", "waiting", 0))
    r = ci.report_row({**base, "perm_filed": "2025-03"})
    check("a month alone is no day; pending", pick(r, "status", "filed_on", "form"), ("PENDING", None, "ETA-9089"))
    r = ci.report_row({**base, "i140_receipt": "2024-02-01", "i140_decided": "2024-03-01"})
    check("a decision day with no word: decided, outcome unknown",
          pick(r, "status", "status_group", "is_final", "decided_on"), ("DECIDED", "other", 1, "2024-03-01"))
    r = ci.report_row({**base, "opt_filed": "2026-03-01", "opt_approved": "2026-05-02"})
    check("a work permit on its own: its approval day is its decision",
          pick(r, "status", "is_final", "form", "filed_on", "decided_on"), ("APPROVED", 1, "I-765", "2026-03-01", "2026-05-02"))
    r = ci.report_row({**base, "pwd_filed": "2026-03-01"})
    check("a wage request on its own waits", pick(r, "status", "form"), ("PENDING", "ETA-9141"))
    r = ci.report_row({**base, "i130_receipt": "2024-01-05", "i130_decided": "2025-02-01", "i130_decision": "denied"})
    check("an I-130 on its own", pick(r, "status", "form", "decided_on"), ("DENIED", "I-130", "2025-02-01"))
    r = ci.report_row({**base, "opt_filed": "2026-03-01", "i140_receipt": "2024-02-01"})
    check("the road's own step stands before a filing beside it", pick(r, "status", "form"), ("PENDING", "I-140"))
    r = ci.report_row({**base, "i485_receipt": "2025-05-01", "office_name": "San Jose, California", "center": "NSC",
                       "premium": "with filing", "opt_premium": "none"})
    check("where it's handled, and premium on any of its petitions",
          pick(r, "office", "center", "post", "premium"), ("San Jose, California", "NSC", None, "yes"))
    r = ci.report_row({**base, "consular_interview": "2025-02-01", "post_name": "Mumbai", "premium": "none"})
    check("a consulate's name; premium said and not paid is a no", pick(r, "office", "post", "premium"), (None, "Mumbai", "no"))
    check("premium it never mentions is neither", ci.report_row({**base, "i140_receipt": "2024-02-01"})["premium"], None)
    check("a report that isn't listed is never a row", ci.report_row({**base, "listed": "0"}), None)
    check("nor is a listed one that doesn't show", ci.report_row({**base, "shows": "0"}), None)
    check("a report with no id is never listed", ci.report_row({"shows": "1", "listed": "1"}), None)
    check("a timeline or a consulate report shared on this site is never a row: the policy says a list never shows its "
          "exact dates", (ci.report_row({**base, "case_id": "timeline:1", "listed": "0", "i485_receipt": "2025-05-01"}),
                          ci.report_row({**base, "listed": None, "i485_receipt": "2025-05-01"})), (None, None))
    r = ci.report_row(base)
    check("a report with no step yet", pick(r, "status", "status_group", "is_final"), (None, "other", 0))


def check_flag_programs() -> None:
    # Overlap 3: wage request file vs live. Live status, the file's wage.
    pwd_file = {"status": "DETERMINATION ISSUED", "received_date": "2025-11-03", "decision_date": "2026-05-01",
                "employer_name": "Zeta Farms", "employer_slug": "zeta-farms", "job_title": "Analyst",
                "soc_code": "13-1111", "state": "TX", "city": "Austin", "wage": 45.5, "wage_unit": "Hour",
                "attorney_name": "Smith Law", "attorney_slug": "smith-law", "visa_class": "PERM"}
    p1 = "P-100-25307-000002"
    r = ci.merge_dol("pwd", p1, file=pwd_file, live=live("PENDING REDETERMINATION", "2026-09-10",
                                                          employer_slug="zeta-farms"),
                     employer_pages=PAGES, firm_pages=FIRMS)
    check("a redetermination asked since the determination reopens the request",
          pick(r, "status", "status_group", "is_final", "status_from", "decided_on", "sources"),
          ("PENDING REDETERMINATION", "waiting", 0, "live", "2026-05-01", "file,live"))
    check("the wage request's wage, yearly by its unit, and the firm through the firm map",
          pick(r, "wage", "wage_unit", "wage_yearly", "firm_slug", "form", "visa_class"),
          (45.5, "Hour", 94640.0, "smith-and-co", "ETA-9141", "PERM"))
    r = ci.merge_dol("pwd", p1, file={**pwd_file, "attorney_slug": "nobody-llp"}, firm_pages=FIRMS)
    check("a firm spelling no page claims has no firm page", pick(r, "firm", "firm_slug"), ("Smith Law", None))
    r = ci.merge_dol("pwd", p1, file={**pwd_file, "wage": 95000, "wage_unit": "HOUR"})
    check("a yearly salary under an hourly unit has no yearly figure", pick(r, "wage", "wage_yearly"), (95000.0, None))
    for wage, unit, yearly in ((4_500_055_000, "YEAR", None), (45, None, None), (1_500_000, "YEAR", 1_500_000.0), (10_000, "YEAR", 10_000.0)):
        r = ci.merge_dol("pwd", p1, file={**pwd_file, "wage": wage, "wage_unit": unit})
        check(f"{wage} {unit}: a figure outside the range wages are compared in has no yearly figure",
              pick(r, "wage", "wage_yearly"), (float(wage), yearly))

    # LCAs: live CERTIFIED - WITHDRAWN after the file's certification is a later decision.
    i1 = "I-200-25100-000003"
    lca_file = {**pwd_file, "status": "CERTIFIED", "decision_date": "2025-04-17", "wage": 120000, "wage_unit": "Year"}
    r = ci.merge_dol("lca", i1, file=lca_file, live=live("CERTIFIED - WITHDRAWN", "2026-02-01", final=1))
    check("an LCA withdrawn after its certification", pick(r, "status", "status_group", "is_final", "decided_on", "form"),
          ("CERTIFIED - WITHDRAWN", "withdrawn", 1, "2025-04-17", "ETA-9035"))
    old_lca = {**lca_file, "status": "PENDING QUALITY AND COMPLIANCE REVIEW - UNASSIGNED", "decision_date": None}
    r = ci.merge_dol("lca", "I-07135-0000004", history=old_lca)
    check("the older LCA file's one case in review stays open", pick(r, "status_group", "is_final", "decided_on"),
          ("waiting", 0, None))
    r = ci.merge_dol("lca", "I-200-19300-000005", history=old_lca, live=live("CERTIFIED", "2026-09-10", final=1),
                     seen_final_day="2026-09-10")
    check("a live decision over a file row still in review", pick(r, "status", "is_final", "decided_on", "decided_seen"),
          ("CERTIFIED", 1, "2026-09-10", 1))

    # Seasonal: the program by the number's form, and DOL's live IN PROCESS that never moves.
    sea_file = {**pwd_file, "status": "DETERMINATION ISSUED - CERTIFICATION", "wage": 16.5, "wage_unit": "Hour"}
    h4 = "H-400-25300-000006"
    r = ci.merge_dol(ci.seasonal_program(h4), h4, file=sea_file, live=live("IN PROCESS", "2026-10-01", final=1))
    check("H-2B: a live IN PROCESS the sweep marks settled by the file never undoes the file",
          pick(r, "program", "status", "status_group", "is_final", "status_from", "form"),
          ("h2b", "DETERMINATION ISSUED - CERTIFICATION", "approved", 1, "file", "ETA-9142B"))
    r = ci.merge_dol("h2b", h4, file={**sea_file, "status": "DETERMINATION ISSUED - DENIED"},
                     live=live("PENDING APPEAL", "2026-10-01"))
    check("H-2B: a denial in DOL's file words is a denial, and its appeal reopens it",
          pick(r, "status", "status_group", "is_final"), ("PENDING APPEAL", "waiting", 0))
    r = ci.merge_dol("h2b", h4, file={**sea_file, "status": "DETERMINATION ISSUED - DENIED"})
    check("H-2B: DOL's file denial alone", pick(r, "status_group", "is_final"), ("denied", 1))
    p4 = "P-400-26001-000007"
    r = ci.merge_dol(ci.seasonal_program(p4), p4, file=pwd_file)
    check("an H-2B wage request decided in the wage request file is H-2B's", pick(r, "program", "form"),
          ("h2b", "ETA-9141"))
    check("CW-1 and the H-2A job order by their form codes",
          (ci.seasonal_program("P-500-26001-000008"), ci.form_of("cw1", "C-500-26001-000009"),
           ci.seasonal_program("JO-A-300-26001-000010"), ci.form_of("h2a", "JO-A-300-26001-000010"),
           ci.seasonal_program(G1)),
          ("cw1", "ETA-9142C", "h2a", "ETA-790A", None))
    r = ci.merge_dol("cw1", "C-500-26001-000009", live=live("IN PROCESS", "2026-10-01"))
    check("CW-1 live only", pick(r, "program", "status_group", "form"), ("cw1", "waiting", "ETA-9142C"))

    # Overlap 4: a seasonal case with only its job posting.
    post = {"employer_name": "Zeta Farms", "employer_slug": "zeta-farms", "job_title": "Farmworker",
            "soc_code": "45-2092.02", "state": "GA", "city": "Tifton", "wage": 15.5, "wage_unit": "Hour",
            "submitted_date": "2026-11-02T14:00:00Z", "visa": "H-2A"}
    h3 = "H-300-26306-000011"
    r = ci.merge_dol("h2a", h3, posting=post, employer_pages=PAGES)
    check("posting only: no status yet, its detail stands in",
          pick(r, "status", "status_group", "is_final", "status_from", "detail_from", "sources"),
          (None, "other", 0, None, "posting", "posting"))
    check("posting only: filed on its submitted day, its wage yearly, its page",
          pick(r, "filed_on", "wage_yearly", "state", "soc_group", "employer_slug", "visa_class"),
          ("2026-11-02", 32240.0, "GA", "45-2092", "zeta-farms", "H-2A"))
    r = ci.merge_dol("h2a", h3, posting=post, live=live("ACCEPTED - PENDING RECRUITMENT", "2026-11-03"))
    check("posting and live: live's status, the posting's detail",
          pick(r, "status", "status_group", "detail_from", "wage", "sources"),
          ("ACCEPTED - PENDING RECRUITMENT", "waiting", "posting", 15.5, "live,posting"))
    r = ci.merge_dol("h2a", h3, file={**sea_file, "wage": 17.0}, posting=post, live=live("IN PROCESS", "2026-11-03",
                                                                                       final=1))
    check("once DOL's file holds it, the file's detail replaces the posting's",
          pick(r, "detail_from", "wage", "sources"), ("file", 17.0, "file,live,posting"))


def check_uscis() -> None:
    sample = {"status": "Case Was Approved", "grp": "approved", "form": "I-485", "checked_on": "2026-11-29",
              "since_on": "2026-11-29"}
    r = ci.merge_uscis("TST0000000002", sample, seen_final_day="2026-11-29")
    check("a receipt in the sample: USCIS's words as printed, decided the day the sample saw it",
          pick(r, "program", "status", "status_group", "is_final", "decided_on", "decided_seen", "form", "sources",
               "status_from", "filed_on"),
          ("uscis", "Case Was Approved", "approved", 1, "2026-11-29", 1, "I-485", "sample", "sample", None))
    r = ci.merge_uscis("TST0000000003", {**sample, "status": "Request for Additional Evidence Was Sent", "grp": "rfe"})
    check("an evidence request waits", pick(r, "status_group", "is_final", "decided_on"), ("waiting", 0, None))
    r = ci.merge_uscis("TST0000000004", {**sample, "status": "A Wording Nobody Listed", "grp": "other"},
                       seen_final_day="2026-11-29")
    check("a title nobody listed says nothing", pick(r, "status_group", "is_final", "decided_on"), ("other", 0, None))
    check("no sample, no report, no row", ci.merge_uscis("TST0000000005", None), None)


def check_first_final_day() -> None:
    watched = int(dt.datetime(2026, 8, 30, tzinfo=ET).timestamp() * 1000)
    evs = [
        {"changed_at": ms("2026-08-28"), "from_status": "ANALYST REVIEW", "to_status": "CERTIFIED", "to_final": "1"},
        {"changed_at": ms("2026-09-05"), "from_status": "CERTIFIED", "to_status": "CERTIFIED - EXPIRED",
         "to_final": "1"},
    ]
    check("a catch-up sighting and an expiry are no decision we saw", ci.first_final_day("perm", evs, watched), None)
    evs.append({"changed_at": ms("2026-09-03", 21), "from_status": "RFI ISSUED", "to_status": "DENIED",
                "to_final": "1"})
    evs.append({"changed_at": ms("2026-09-10"), "from_status": "ANALYST REVIEW", "to_status": "WITHDRAWN",
                "to_final": "1"})
    check("the first watched decision, on its Eastern day (9 PM is still that day)",
          ci.first_final_day("perm", evs, watched), "2026-09-03")
    check("a move to an open status is no decision", ci.first_final_day("perm", [
        {"changed_at": ms("2026-09-03"), "from_status": "ANALYST REVIEW", "to_status": "RFI ISSUED", "to_final": "0"}],
        watched), None)
    check("from a blank status is a first reading", ci.first_final_day("pwd", [
        {"changed_at": ms("2026-09-03"), "from_status": "", "to_status": "DETERMINATION ISSUED", "to_final": "1"}]),
        None)
    check("another program, no catch-up to skip", ci.first_final_day("lca", [
        {"changed_at": ms("2026-09-04"), "from_status": "IN PROCESS", "to_status": "CERTIFIED", "to_final": 1}]),
        "2026-09-04")
    u = [{"on_day": "2026-11-30", "from_grp": "waiting", "to_grp": "approved", "from_status": "Case Was Received",
          "to_status": "Case Was Approved"},
         {"on_day": "2026-12-01", "from_grp": "approved", "to_grp": "approved", "from_status": "Case Was Approved",
          "to_status": "Card Was Mailed To Me"},
         {"on_day": "2026-11-29", "from_grp": "waiting", "to_grp": "rfe", "from_status": "Case Was Received",
          "to_status": "Request for Additional Evidence Was Sent"}]
    check("the sample's first move from open to final", ci.first_final_day_uscis(u), "2026-11-30")
    check("the sample: approved to a card mailed is no decision", ci.first_final_day_uscis(u[1:]), None)


def check_normaliser() -> None:
    built = ci.merge_dol("perm", G1, file=perm_file(), live=live("CERTIFIED", "2026-08-28", final=1),
                         employer_pages=PAGES)
    stored = {k: (None if v is None else (str(v) if isinstance(v, (int, float)) else v)) for k, v in built.items()}
    stored["wage"] = "150000"
    stored["updated_at"] = "1790000000000"
    check("a row read back from libSQL (integers as strings) equals the built one",
          ci.index_norm(stored), ci.index_norm(built))
    moved = dict(stored, status="CERTIFIED - EXPIRED")
    check("a changed status is a change", ci.index_norm(moved) != ci.index_norm(built), True)
    check("an empty string and a null agree", ci.index_norm({**stored, "category": ""}), ci.index_norm(built))


def check_value_rules() -> None:
    check("soc groups", (ci.soc_group("15-1252.00"), ci.soc_group(" 15-1252 "), ci.soc_group("n/a"), ci.soc_group(None)),
          ("15-1252", "15-1252", None, None))
    check("flags read strings", (ci.flag("1"), ci.flag("0"), ci.flag(None), ci.flag("x"), ci.flag(1.0)), (1, 0, 0, 0, 1))
    check("numbers read strings", (ci.number("1.5"), ci.number(""), ci.number(None), ci.number("x")),
          (1.5, None, None, None))


def check_rules_held_to_the_site() -> None:
    forms = (V2 / "src" / "lib" / "seasonalForms.ts").read_text()
    pairs = re.findall(r'"([A-Z-]+-\d{3})": \{ form: "([^"]+)", label: "[^"]*", visa: "([^"]+)" \}', forms)
    site = {code: (visa.lower().replace("-", ""), form) for code, form, visa in pairs}
    check("the seasonal forms are seasonalForms.ts's", (len(site) >= 6, site), (True, ci.SEASONAL_FORMS))
    soc = (V2 / "convex" / "lib" / "socCode.ts").read_text()
    m = re.search(r"const GROUP = /(.+)/;", soc)
    check("the SOC group is socGroup's pattern", m.group(1) if m else None, ci._SOC_GROUP.pattern)


def check_plausible_days() -> None:
    """A day no case can have (after today, or before the PERM program's records begin) is left empty, never listed."""
    from lib_case_index import plausible_days
    row = {"filed_on": "2924-10-21", "decided_on": "2026-06-01"}
    check("a filing day after today is dropped", plausible_days(row, "2026-12-01"),
          {"filed_on": None, "decided_on": "2026-06-01"})
    check("a decision day after today is dropped",
          plausible_days({"filed_on": "2026-01-02", "decided_on": "2027-01-05"}, "2026-12-01"),
          {"filed_on": "2026-01-02", "decided_on": None})
    check("a day before 1990 is dropped", plausible_days({"filed_on": "1925-03-01", "decided_on": None}, "2026-12-01"),
          {"filed_on": None, "decided_on": None})
    check("today and real past days stay", plausible_days({"filed_on": "2005-03-28", "decided_on": "2026-12-01"}, "2026-12-01"),
          {"filed_on": "2005-03-28", "decided_on": "2026-12-01"})


def main() -> int:
    check_contract_shape()
    check_perm_file_only()
    check_perm_history()
    check_perm_live_only()
    check_perm_both()
    check_reports()
    check_report_rows()
    check_flag_programs()
    check_uscis()
    check_first_final_day()
    check_normaliser()
    check_value_rules()
    check_rules_held_to_the_site()
    check_plausible_days()
    check("every program has a case here", sorted(SEEN_PROGRAMS), sorted(ci.PROGRAMS))
    print()
    if FAILURES:
        print(f"{len(FAILURES)} failure(s): {', '.join(FAILURES)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
