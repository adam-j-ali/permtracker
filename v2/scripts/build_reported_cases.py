"""Build the reported-cases list: every imported source's cases, merged so each person is one case.

Reads what the loaders stored (the community sheets, VisaStats' tracker, and the Reddit and Telegram reports once
they're loaded), turns each row into a merge record, merges them (scripts/lib_reported_cases.py) and replaces
`reported_cases`. The pages read that table; the office pages whose cases changed are refreshed.

Run: python3 scripts/build_reported_cases.py [--from-convex] [--dry-run]

The server runs it hourly with --from-convex (permtracker-uscis reported-cases), the one writer of the table, and again
after each VisaStats load.

A row the merge can't read is left out and counted in the run's note, never allowed to stop the build. A build that
would shrink the stored list by more than half is refused (`--force` stores it), so one broken source can't empty
the pages.
"""
from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path
from typing import NamedTuple

import lib_asylum_posts as asylum_posts
import lib_protection_posts as protection_posts
import lib_listed_timelines
import lib_posts
import lib_reported_cases as rc
import lib_reported_steps as steps

# The name the server's job records a failure under (bin/permtracker-uscis), so a success clears it (Nov 20 2026: the
# successes went under the bare name and ingest-health kept reading one 2:35 AM failure as the newest run).
SCRIPT = "build_reported_cases.py"
TABLE = "reported_cases"
KEEP_SHARE = 0.5
COLUMNS = ("case_id", *rc.FIELDS, "as_of", "sources", "source_names", "checked", "shows", "possible_dupes",
           "adds_nothing", "conflicts", "built_at", *steps.DERIVED)
INTS = {"visa_available", "checked", "shows", "adds_nothing", "built_at", "listed"}
# A sheet's "visa availability": available, not available; "Approved" and "Unknown" say nothing about the number.
VISA_AVAILABLE = {"visa available": True, "available": True, "current": True, "not available": False,
                  "not current": False}
# Country codes and names the sources use, as the names the pages print.
COUNTRIES = {"in": "India", "india": "India", "cn": "China", "china": "China", "mx": "Mexico", "mexico": "Mexico",
             "ph": "Philippines", "philippines": "Philippines", "irn": "Iran", "ir": "Iran", "row": "ROW"}
# VisaStats' "RFE / NOID STATUS": what came, or that nothing did.
VISASTATS_RFE = {"rfe received": "rfe", "noid received": "noid", "never received": "none"}
# Petitions filed by the person themself: the priority date is the I-140's own filing day.
SELF_PETITIONS = {"EB-2 NIW", "EB-1A"}
GREEN_CARD = re.compile(r"^EB-?\d")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _country(v: str | None) -> str | None:
    v = (v or "").strip()
    return COUNTRIES.get(v.lower(), v) if v else None


def _day(v: str | None) -> str | None:
    return v if v and DAY.match(v) else None


def sheet_record(row: dict) -> dict:
    """A community sheet's stored row (community_case_reports) as a merge record."""
    approved = _day(row.get("approval_date"))
    rfe = re.search(r"(\d{4}-\d{2}-\d{2})", row.get("rfe") or "")
    return {
        "source": row["source"], "key": str(row["row_no"]), "as_of": row.get("valid_as_of"),
        "office": row.get("office") or None, "category": row.get("category"), "family_line": row.get("family_line"),
        "chargeability": _country(row.get("country")) or _country(row.get("chargeability")),
        "priority_date": row.get("priority_date"),
        "i485_receipt": row.get("receipt_date"), "biometrics": row.get("biometrics_date"),
        "transfer": row.get("transfer_date"), "i485_rfe_issued": rfe[1] if rfe else None,
        "i485_decided": approved, "i485_decision": "approved" if approved else None,
        "card": row.get("card_date"),
        # A consulate sheet's interview is the consular one; an I-485 sheet's is at the field office.
        "interview": None if row.get("post") else _day(row.get("interview_date")),
        "post": row.get("post") or None, "nvc_complete": _day(row.get("nvc_complete")),
        "consular_scheduled": _day(row.get("consular_scheduled")),
        "consular_interview": _day(row.get("interview_date")) if row.get("post") else None,
        "visa_issued": _day(row.get("visa_issued")),
        "consular_outcome": "issued" if _day(row.get("visa_issued")) else None,
        "ead": _day(row.get("ead_date")),
        "i140_receipt": _day(row.get("i140_receipt_date")), "i140_decided": _day(row.get("i140_approval_date")),
        "i140_decision": "approved" if _day(row.get("i140_approval_date")) else None,
        "visa_available": VISA_AVAILABLE.get((row.get("visa_availability") or "").strip().lower()),
        "nonimmigrant_status": (row.get("visa_status") or "").strip() or None,
        "priority_note": None if row.get("priority_date") else (row.get("priority_note") or None),
        # A consulate interviews family and employment cases alike: a consulate row that names no category counts in
        # neither group's own figures until another source gives it one (lib_reported_summary.case_basis).
        "basis": "unclear" if row.get("post") and not row.get("category") else None,
    }


def visastats_record(row: dict) -> dict | None:
    """A VisaStats tracker row (community_i140_reports) as a merge record; None for an O-1 or a row with no petition."""
    petition = (row.get("petition") or "").strip()
    if not GREEN_CARD.match(petition):
        return None
    decision = (row.get("decision") or "").strip().lower() or None
    decision = decision if decision in rc.DECISIONS else None
    rfe_days = sorted(json.loads(row.get("rfe_dates") or "[]"))
    premium = row.get("premium") if row.get("premium") in rc.PREMIUMS else None
    return {
        "source": "visastats", "key": str(row["row_no"]), "as_of": row.get("updated") or row.get("created"),
        "category": petition, "center": row.get("service_center"),
        "chargeability": _country(row.get("chargeability")), "premium": premium,
        "priority_date": _day(row.get("priority_date")),
        "i140_receipt": _day(row.get("priority_date")) if petition in SELF_PETITIONS else None,
        "i140_rfe_issued": rfe_days[0] if rfe_days else None,
        "i140_rfe_answered": _day((row.get("rfe_responded") or "").strip()),
        "i140_rfe": VISASTATS_RFE.get((row.get("rfe_status") or "").strip().lower()),
        "i140_decision": decision,
        "i140_decided": _day(row.get("decision_date")) if decision in ("approved", "denied") else None,
    }


# Our own forms' words, as the merge's.
# Family-based timelines (convex/lib/communityTimeline.ts CATEGORIES, Nov 26 2026) join as "Family", the category the
# group readers give a family case: the office figures keep them apart (lib_reported_summary.office_summaries).
# Which family category it is stays beside it (`family_line`), for the figures that tell them apart.
FAMILY_CATEGORIES = {"family-ir": "IR", "f1": "F1", "f2a": "F2A", "f2b": "F2B", "f3": "F3", "f4": "F4"}
TIMELINE_CATEGORIES = {"eb1": "EB-1", "eb2": "EB-2", "eb2-niw": "EB-2 NIW", "eb3": "EB-3", "eb3-other": "EB-3 EW",
                       **{k: "Family" for k in FAMILY_CATEGORIES}, "asylum": "Asylum"}
CONSULAR_LINES = {"eb1": "EB-1", "eb2": "EB-2", "eb3": "EB-3", "ew": "EB-3 EW", "eb4": "EB-4", "eb5": "EB-5"}
CENTERS_BY_NAME = {"nebraska": "NSC", "texas": "TSC"}
CONSULAR_OUTCOME = {"waiting": "pending", "approved": "approved", "issued": "issued", "passport-returned": "issued",
                    "221g": "221g", "refused": "refused", "cancelled": "pending", "rescheduled": "pending"}


def _et_day(ms) -> str | None:
    from lib_db import et_date
    return et_date(int(ms)) if ms else None


def _rfes_by_form(row: dict, noid: bool = False) -> dict[str, dict]:
    """A timeline's RFEs (its first, then `moreRfes`), one per form: the later one on a form, which the form's decision
    follows. Each as {"issuedOn", "respondedOn"}. A notice of intent to deny is never among them: `noid` asks for those
    instead, each with its "outcome" too."""
    first = {"notice": row.get("rfeNotice"), "outcome": row.get("rfeOutcome"),
             "form": row.get("rfeForm"), "issuedOn": row.get("rfeIssuedOn"), "respondedOn": row.get("rfeRespondedOn")}
    out: dict[str, dict] = {}
    for e in [first, *(row.get("moreRfes") or [])]:
        form = e.get("form")
        if form not in ("i140", "i485") or (e.get("notice") == "noid") != noid:
            continue
        held = out.get(form)
        if held is None or (e.get("issuedOn") or "") >= (held.get("issuedOn") or ""):
            out[form] = e
    return out


def _noid_end(notice: dict | None, approved: str | None, denied: str | None) -> str | None:
    """How a notice of intent to deny ended: what its author said, else the form's own decision; None without a notice."""
    if notice is None:
        return None
    return notice["outcome"] if notice.get("outcome") in ("approved", "denied") else "denied" if denied else "approved" if approved else "pending"


# A shared timeline's papers beside its case (convex/lib/communityTimeline.ts PAPER_KINDS), as the merge names their
# days: filed, decided and the card, then what premium goes under. An I-539 says whose it is.
PAPER_COLUMNS = {
    "opt": ("opt_filed", "opt_approved", "opt_card", "opt_premium"),
    "stem-opt": ("stem_filed", "stem_approved", "stem_card", "stem_premium"),
    "i539-visitor": ("i539_filed", "i539_approved", None, None),
    "i539-student": ("i539_filed", "i539_approved", None, "i539_premium"),
    "i539-l2": ("i539_filed", "i539_approved", None, None),
    "i485j": ("i485j_filed", None, None, None),
    "perm-rfi": ("perm_rfi", "perm_rfi_answered", None, None),
    "i130-rfe": ("i130_rfe_issued", "i130_rfe_answered", None, None),
    "i129f": ("i129f_filed", "i129f_approved", None, None),
    "o1": ("o1_filed", "o1_approved", None, "o1_premium"),
    "i751": ("i751_filed", "i751_approved", None, None),
    "n400": ("n400_filed", "n400_oath", None, None),
    **{f"{k.replace('_', '-')}-{r}": (f"{k}_filed", f"{k}_approved", f"{k}_card", None)
       for k in rc.STATUS_EADS for r in rc.EAD_ROUNDS},
}


def paper_dates(row: dict) -> dict:
    """The papers a timeline lists beside its case. A kind this build doesn't know is left out."""
    out = {"i485j_approved": row.get("i485jApprovedOn")}
    for p in row.get("papers") or []:
        kind = p.get("kind") or ""
        if kind not in PAPER_COLUMNS:
            continue
        filed, decided, card, premium = PAPER_COLUMNS[kind]
        for column, value in ((filed, p.get("filedOn")), (decided, p.get("decidedOn")), (card, p.get("cardOn"))):
            if column and value:
                out[column] = value
        if premium and p.get("premium") is not None:
            out[premium] = "yes" if p["premium"] else "none"
        if kind.startswith("i539-"):
            out["i539_kind"] = kind.removeprefix("i539-")
        if kind.startswith("ead-"):
            out[filed.replace("_filed", "_round")] = kind.rsplit("-", 1)[1]
    return out


def timeline_record(row: dict) -> dict:
    """A timeline shared on this site (Convex's export) as a merge record: owner-reviewed, so checked. A private one
    only stops a repeat (`shows` false), and the merge keeps its dates off every page."""
    consular = row.get("route") == "consular"
    premium = None
    if row.get("premium") is not None:
        premium = "after filing" if row.get("premiumOn") else ("yes" if row["premium"] else "none")
    approved = row.get("greenCardOn")
    # A denial (communityTimeline.ts FIGURE_DATES): sent only while its switch is on, never beside the approval.
    i140_denied, i485_denied = row.get("i140DeniedOn"), row.get("i485DeniedOn")
    rfe = _rfes_by_form(row)
    i140_rfe, i485_rfe = rfe.get("i140", {}), rfe.get("i485", {})
    noid = _rfes_by_form(row, noid=True)
    held = None if consular else row.get("heldStatus")
    return {
        "source": "timeline", "key": str(row["id"]), "checked": True, "shows": bool(row.get("public")),
        "as_of": _et_day(row.get("updatedAt")),
        "category": TIMELINE_CATEGORIES.get(row.get("category") or ""),
        # A category this build doesn't know (the site shipped one first) counts in no group, never as employment.
        "basis": "unclear" if row.get("category") and row["category"] not in TIMELINE_CATEGORIES else None,
        "family_line": FAMILY_CATEGORIES.get(row.get("category") or ""),
        "chargeability": _country(row.get("country")),
        "office": row.get("fieldOffice"), "center": CENTERS_BY_NAME.get(row.get("i140Center") or ""),
        "premium": premium,
        # A family-based case's I-130, filed and approved (the form's own dates since Dec 11 2026).
        "i130_receipt": row.get("i130FiledOn"), "i130_decided": row.get("i130ApprovedOn"),
        "i130_decision": "approved" if row.get("i130ApprovedOn") else None,
        "perm_filed": row.get("permFiledOn"), "perm_decided": row.get("permCertifiedOn"),
        "perm_decision": "approved" if row.get("permCertifiedOn") else None,
        "i130_interview": row.get("i130InterviewOn"),
        "i140_receipt": row.get("i140FiledOn"), "i140_decided": row.get("i140ApprovedOn") or i140_denied,
        "i140_decision": "approved" if row.get("i140ApprovedOn") else "denied" if i140_denied else None,
        "i140_premium_on": row.get("premiumOn") if premium == "after filing" else None,
        "i140_rfe_issued": i140_rfe.get("issuedOn"),
        "i140_rfe": "noid" if "i140" in noid else "rfe" if "i140" in rfe else None,
        "i140_noid_end": _noid_end(noid.get("i140"), row.get("i140ApprovedOn"), row.get("i140DeniedOn")),
        "i485_noid_end": _noid_end(noid.get("i485"), row.get("greenCardOn"), row.get("i485DeniedOn")),
        "i140_rfe_answered": i140_rfe.get("respondedOn"),
        # A notice of intent to deny is dated as an evidence request is, on its own field.
        "i140_noid_issued": noid.get("i140", {}).get("issuedOn"), "i485_noid_issued": noid.get("i485", {}).get("issuedOn"),
        "i485_rfe_issued": i485_rfe.get("issuedOn"),
        "i485_rfe_answered": i485_rfe.get("respondedOn"),
        # A spouse's H-4 papers; the work permit's route as Convex resolved it (h4EadRoute), or None when nothing says.
        "h4_filed": row.get("h4FiledOn"), "h4_approved": row.get("h4ApprovedOn"),
        "h4_ead_filed": row.get("h4EadFiledOn"), "h4_ead_approved": row.get("h4EadApprovedOn"),
        "h4_ead_route": row.get("h4EadRoute"),
        "i485_receipt": None if consular else row.get("i485FiledOn"),
        "biometrics": None if consular else row.get("biometricsOn"),
        "ead": row.get("eadOn"), "ap": row.get("apOn"), "transfer": row.get("officeMovedOn"),
        "interview": None if consular else row.get("interviewOn"),
        # Waived, or held on a day the author didn't give; a day already says it was held.
        "interview_how": None if consular or row.get("interviewOn") else row.get("interview"),
        # The day the author was told of the interview, at an office or a consulate: for the notice figures alone.
        "interview_told": row.get("interviewScheduledOn"),
        "i485_decided": None if consular else approved or i485_denied,
        "i485_decision": None if consular else "approved" if approved else "denied" if i485_denied else None,
        "card": row.get("cardArrivedOn"),
        # The days the National Visa Center created the case (or sent its welcome letter), the DS-260 went in and the
        # case was documentarily complete: Convex's export sends them only once the Privacy Policy names them (convex/lib/communityTimeline.ts NVC_TIMELINE_OPEN), and only abroad.
        "nvc_case": row.get("nvcReceivedOn") if consular else None,
        "ds260_submitted": row.get("ds260SubmittedOn") if consular else None,
        "nvc_complete": row.get("nvcDocumentarilyCompleteOn") if consular else None,
        "consular_interview": row.get("interviewOn") if consular else None,
        "visa_issued": approved if consular else None,
        # The other NVC days time nothing alone: they help tell that two reports are one case.
        "nvc_welcome": row.get("nvcWelcomeLetterOn") if consular else None,
        "nvc_fees_paid": row.get("nvcFeesPaidOn") if consular else None,
        # After the interview (CONSULATE_STEPS_OPEN there): sent only while its switch is on.
        "consular_admin_processing": row.get("consularAdminProcessingOn") if consular else None,
        "hold_reason": row.get("holdReason") if consular else None,
        "consular_documents_sent": row.get("consularDocumentsSentOn") if consular else None,
        # The consulate its author picked from the site's list (CONSULATE_OPEN there), by its page's address segment, for
        # that consulate's own figures alone.
        "consulate": row.get("consulate") if consular else None,
        # The status its author holds while waiting in the US (HELD_STATUS_OPEN there), and whether they had an RFE, dated or
        # not, for the totals by status alone. Convex sends it on one timeline a person.
        "held_status": held, "held_rfe": ("yes" if rfe else "no") if held else None,
        # The month of the priority date its author gave (PRIORITY_DATE_OPEN there), for the totals by priority date alone.
        "priority_given": row.get("priorityMonth"),
        "passport_returned": row.get("passportReturnedOn") if consular else None,
        "us_entry": row.get("usEntryOn") if consular else None,
        "consular_outcome": None if not consular else "issued" if approved else "221g" if row.get("consularAdminProcessingOn") else None,
        **paper_dates(row),
    }


def detail_row(row: dict) -> dict:
    """An NIW or EB-1 timeline's details (Convex's exportDetails) as lib_reported_summary.detail_view reads them: the
    category, the field of work, research or industry, who filed, whether it's a dependent's, and how the I-140 ended.
    Never a date: the export sends none. Approved when the I-140's approval or the green card is reported (no green
    card comes without an approved I-140); denied when an RFE on the I-140 ended in a denial; otherwise still waiting."""
    decision = ("approved" if row.get("i140Approved") or row.get("greenCard")
                else "denied" if row.get("i140RfeDenied") else None)
    return {"category": TIMELINE_CATEGORIES.get(row.get("category") or ""), "workField": row.get("workField"),
            "workSector": row.get("workSector"), "filedBy": row.get("filedBy"),
            "dependent": row.get("applicant") == "dependent", "decision": decision}


# The form an account update belongs to, and the timeline's filing day it's counted from: a work permit and a travel
# document are filed with the I-485, so their updates count from its filing.
EVENT_FILED = {"I-485": "i485FiledOn", "I-765": "i485FiledOn", "I-131": "i485FiledOn", "I-140": "i140FiledOn",
               "I-130": "i130FiledOn"}


def account_events(timelines: list[dict]) -> list[dict] | None:
    """The account updates people listed on the timelines they shared, each with its form's filing day, for the
    account codes' figures (lib_reported_summary.account_code_view). None when no row carries the field (a Convex
    deployment older than the export's accountEvents), so the stored figures stay as they were."""
    if not any("accountEvents" in r for r in timelines):
        return None
    out = []
    for r in timelines:
        if r.get("category") == "asylum":
            continue  # the account codes' figures are the green card cases' alone
        for e in r.get("accountEvents") or []:
            form = e.get("form") or "I-485"
            if not e.get("code") or not e.get("on") or form not in EVENT_FILED:
                continue
            out.append({"key": f"timeline:{r['id']}", "form": form, "code": str(e["code"]).upper(), "on": e["on"],
                        "filed": r.get(EVENT_FILED[form])})
    return out


def sheet_account_events(rows: list[dict]) -> list[dict]:
    """The community sheets' FTA1 column ("yes 2026-11-03"): the day the person saw FTA1 on the I-485, beside its
    filing day. The sheets' FTA0 column stays out: one sheet means the first FTA0 and another the third, so its day
    isn't one event."""
    out = []
    for r in rows:
        m = re.search(r"(\d{4}-\d{2}-\d{2})", str(r.get("fta1") or ""))
        if m:
            out.append({"key": f"{r['source']}:{r['row_no']}", "form": "I-485", "code": "FTA1", "on": m[1],
                        "filed": r.get("receipt_date")})
    return out


def sheet_silent_events(rows: list[dict]) -> list[dict]:
    """The community sheets' silent updates (stored as a list of days per row): each day one, keyed by its row."""
    out = []
    for r in rows:
        try:
            days = json.loads(r.get("silent_updates") or "[]")
        except ValueError:
            continue
        for d in days if isinstance(days, list) else []:
            m = re.match(r"(\d{4}-\d{2}-\d{2})", str(d))
            if m:
                out.append({"key": f"{r['source']}:{r['row_no']}", "on": m[1]})
    return out


def events_by_person(events: list[dict], cases: list[dict]) -> list[dict]:
    """Each event keyed by the merged case its record joined, so a person seen in a sheet and in a shared timeline
    counts once (account_code_view keeps each person's update per form and code), and marked `listed` when the search
    lists that case and the record the update came from is one it shows: a private timeline can sit in a listed case, and
    its updates are on no list."""
    owner = {f"{s['source']}:{s['key']}": (c, s) for c in cases for s in c["sources"]}
    said = lambda c, s: steps.listed(c) and s.get("shows", True) and s["source"] not in steps.OWN_SOURCES  # noqa: E731
    return [{**e, "key": str(m[0]["id"]), "listed": said(*m)} if (m := owner.get(e["key"])) else e for e in events]


APP_CATEGORIES = {"EB-1": "EB-1", "EB-1A": "EB-1A", "EB-1B": "EB-1B", "EB-1C": "EB-1C", "EB-2": "EB-2", "EB-2-NIW": "EB-2 NIW", "EB-3": "EB-3"}


# A saved case's own category words (convex/lib/perm/greenCard.ts EB_CATEGORIES and the older i140Category), as the merge's.
FACT_CATEGORIES = {**APP_CATEGORIES, "EB-3-professional": "EB-3", "EB-3-skilled": "EB-3", "EB-3-other": "EB-3 EW", "EB-4": "EB-4", "EB-5": "EB-5"}
# The countries with their own visa bulletin line, by the code a saved case keeps; every other is the rest of the world.
OWN_LINE = {"IN", "CN", "MX", "PH"}
YES_NO_PREMIUM = {"yes": "yes", "no": "none"}


def _latest(requests: list[dict], form: str) -> dict:
    """The newest request for evidence on one form, which the form's decision follows: {"issued", "answered"} or {}."""
    own = sorted((r for r in requests if r.get("form") == form), key=lambda r: r.get("issued") or "")
    return own[-1] if own else {}


def _status_permit(f: dict, kind: str) -> dict:
    """The work permit that rests on a pending asylum case or TPS. Whether it's a first card isn't saved, so it isn't said."""
    return {f"ead_{kind}_filed": f.get("eadFilingDate"), f"ead_{kind}_approved": f.get("eadApprovalDate"),
            f"ead_{kind}_card": f.get("eadReceivedDate")}


def _status_form(f: dict, form: str, fields: str) -> dict:
    """A TPS or DACA application's own days: filed, fingerprints, its latest request for evidence, and how it ended."""
    return {f"{fields}_filed": f.get(f"{fields}FilingDate"), f"{fields}_biometrics": f.get(f"{fields}BiometricsDate"),
            f"{fields}_rfe": _latest(f.get("requests") or [], form).get("issued"),
            f"{fields}_approved": f.get(f"{fields}ApprovalDate"), f"{fields}_denied": f.get(f"{fields}DenialDate")}


def _road_facts(f: dict) -> dict:
    """An employment or a family case's facts after its petition: the I-485 at an office, or the consulate."""
    card_ok, card_no = f.get("i485ApprovalDate"), f.get("i485DenialDate")
    rfe, issued = _latest(f.get("requests") or [], "I-485"), f.get("visaIssuedDate")
    return {
        "chargeability": _country(f["country"] if f["country"] in OWN_LINE else "row") if f.get("country") else None,
        "priority_date": f.get("priorityDate"), "office": f.get("i485FieldOffice"), "post": f.get("consularPost"),
        "i485_receipt": f.get("i485ReceiptDate") or f.get("i485FilingDate"), "biometrics": f.get("i485BiometricsDate"),
        "transfer": f.get("i485TransferDate"), "interview": f.get("i485InterviewDate"),
        "i485_rfe_issued": rfe.get("issued"), "i485_rfe_answered": rfe.get("answered"),
        "i485_decided": card_ok or card_no, "i485_decision": "approved" if card_ok else "denied" if card_no else None,
        "ead": f.get("eadApprovalDate"), "ap": f.get("apApprovalDate"), "card": f.get("cardReceivedDate"),
        "nvc_case": f.get("nvcReceivedDate"), "nvc_welcome": f.get("nvcWelcomeLetterDate"), "nvc_fees_paid": f.get("nvcFeesPaidDate"),
        "ds260_submitted": f.get("ds260SubmittedDate"), "nvc_complete": f.get("nvcDocumentarilyCompleteDate"),
        "consular_scheduled": f.get("consularInterviewLetterDate"), "consular_interview": f.get("consularInterviewDate"),
        "consular_admin_processing": f.get("consularAdminProcessingDate"), "visa_issued": issued, "us_entry": f.get("usEntryDate"),
        "consular_outcome": "issued" if issued else "221g" if f.get("consularAdminProcessingDate") else None,
    }


#: The three reviews of a prevailing wage, as the merge and the cases table name them.
WAGE_REVIEWS = (("redetermination", "Redetermination"), ("director", "Director"), ("balca", "Balca"))


def _perm_reviews(f: dict) -> dict:
    """The days a PERM's audit was answered, and a reconsideration or an appeal was asked for and answered, for an account
    that agreed to them by name (Convex's countsPermReviews; else they never come). DOL's decision after an audit is its
    first: a denial, even where a certification followed on review. A reconsideration is answered by the notice keeping the
    denial, or by the certification that came with no appeal asked for."""
    certified, denied = f.get("eta9089CertificationDate"), f.get("eta9089DenialDate")
    audited, asked, kept = f.get("eta9089AuditResponseDate"), f.get("eta9089ReconsiderationDate"), f.get("eta9089ReconsiderationDeniedDate")
    appealed = f.get("eta9089BalcaRequestDate")
    return {
        "perm_audit_answered": audited, "perm_audit_decided": (denied or certified) if audited else None,
        "perm_reconsideration_asked": asked,
        "perm_reconsideration_answered": kept or (certified if asked and not appealed else None),
        "perm_appeal_asked": appealed, "perm_appeal_answered": f.get("eta9089BalcaDecisionDate"),
    }


def _employment_facts(f: dict) -> dict:
    certified, denied = f.get("eta9089CertificationDate"), f.get("eta9089DenialDate")
    approved, refused = f.get("i140ApprovalDate"), f.get("i140DenialDate")
    rfi, rfe, used = f.get("rfi") or {}, _latest(f.get("requests") or [], "I-140"), f.get("i140PremiumProcessing")
    added = f.get("i140I907ReceivedDate") if used else None
    h1b_ok, h1b_no, h1b_rfe = f.get("h1bApprovalDate"), f.get("h1bDenialDate"), _latest(f.get("requests") or [], "I-129")
    return {
        **_road_facts(f), "category": FACT_CATEGORIES.get(f.get("category") or ""),
        "pwd_filed": f.get("pwdFilingDate"), "pwd_issued": f.get("pwdDeterminationDate"),
        **{f"wage_{ours}_{what}": f.get(f"pwd{theirs}{what.title()}Date") for ours, theirs in WAGE_REVIEWS for what in ("asked", "answered")},
        "lca_certified": f.get("lcaCertificationDate"), "h1b_filed": f.get("h1bFilingDate"),
        "h1b_decided": h1b_ok or h1b_no, "h1b_decision": "approved" if h1b_ok else "denied" if h1b_no else None,
        "h1b_premium": "yes" if f.get("h1bFilingDate") and f.get("premiumStartDate") else None,
        "h1b_rfe_issued": h1b_rfe.get("issued"), "h1b_rfe_answered": h1b_rfe.get("answered"),
        "perm_filed": f.get("eta9089FilingDate"), "perm_audit": f.get("eta9089AuditDate"), **_perm_reviews(f),
        "perm_rfi": rfi.get("issued"), "perm_rfi_answered": rfi.get("answered"),
        "perm_decided": certified or denied, "perm_decision": "approved" if certified else "denied" if denied else None,
        "i140_receipt": f.get("i140FilingDate"), "i140_decided": approved or refused,
        "i140_decision": "approved" if approved else "denied" if refused else None,
        "i140_premium_on": added, "premium": None if used is None else "none" if not used else "after filing" if added else "yes",
        "i140_rfe": "rfe" if rfe else None, "i140_rfe_issued": rfe.get("issued"), "i140_rfe_answered": rfe.get("answered"),
        "center": CENTERS_BY_NAME.get((f.get("i140ServiceCenter") or "").lower()),
    }


def _family_facts(f: dict) -> dict:
    approved, refused, rfe = f.get("i130ApprovalDate"), f.get("i130DenialDate"), _latest(f.get("requests") or [], "I-130")
    return {
        **_road_facts(f), "category": "Family", "family_line": f.get("familyCategory"),
        "i130_receipt": f.get("i130ReceiptDate") or f.get("i130FilingDate"), "i130_interview": f.get("i130InterviewDate"),
        "i130_decided": approved or refused, "i130_decision": "approved" if approved else "denied" if refused else None,
        "i130_rfe_issued": rfe.get("issued"), "i130_rfe_answered": rfe.get("answered"),
    }


def _opt_facts(f: dict) -> dict:
    kind = "stem" if f.get("optCategory") == "c3c" else "opt"
    return {f"{kind}_filed": f.get("optFilingDate"), f"{kind}_approved": f.get("optApprovalDate"), f"{kind}_card": f.get("optCardReceivedDate"),
            f"{kind}_premium": "yes" if f.get("premiumStartDate") else None}


#: Each kind of saved case, as the merge names its facts. Everything here but an employment or a family case is papers beside a
#: green card case (lib_reported_cases.PAPER_DATES), so it counts in its own form's figures and in no green card one.
FACTS_OF = {
    "employment": _employment_facts,
    "family": _family_facts,
    # The interview and the decision go to the asylum totals alone, in a list of their own.
    "asylum": lambda f: {**_status_permit(f, "asylum"), "i730_filed": f.get("i730FilingDate"), "i730_approved": f.get("i730ApprovalDate")},
    "tps": lambda f: {**_status_form(f, "I-821", "i821"), **_status_permit(f, "tps")},
    "daca": lambda f: {**_status_form(f, "I-821D", "i821d"),
                       "i821d_round": {"initial": "first", "renewal": "renewal"}.get(f.get("dacaRequestType") or "")},
    "n400": lambda f: {"n400_filed": f.get("n400FilingDate"), "n400_biometrics": f.get("n400BiometricsDate"),
                       "n400_interview": f.get("n400InterviewDate"), "n400_approved": f.get("n400ApprovalDate"),
                       "n400_denied": f.get("n400DenialDate"), "n400_oath": f.get("n400OathDate")},
    "o1": lambda f: {"o1_filed": f.get("o1FilingDate"), "o1_approved": f.get("o1ApprovalDate"), "o1_premium": YES_NO_PREMIUM.get(f.get("o1Premium") or "")},
    "opt": _opt_facts,
    "i751": lambda f: {"i751_filed": f.get("i751FilingDate"), "i751_biometrics": f.get("i751BiometricsDate"),
                       "i751_interview": f.get("i751InterviewDate"), "i751_approved": f.get("i751ApprovalDate"),
                       "i751_denied": f.get("i751DenialDate")},
    # The status alone is the I-539; otherwise the work permit, whose way in isn't saved.
    "h4": lambda f: ({"h4_filed": f.get("i539FilingDate"), "h4_approved": f.get("i539ApprovalDate")} if f.get("h4StatusOnly")
                     else {"h4_ead_filed": f.get("h4FilingDate"), "h4_ead_approved": f.get("h4ApprovalDate")}),
    # A case on any other form counts in that form's figures, as one shared on its own does (_other_form).
    "other": lambda f: _other_form(f.get("otherForm") or "", {"visaClass": f.get("otherClass"), "filedOn": f.get("otherFilingDate"),
                                                             "biometricsOn": f.get("otherBiometricsDate"), "rfeOn": f.get("otherRfeDate"),
                                                             "interviewOn": f.get("otherInterviewDate"), "approvedOn": f.get("otherApprovalDate"),
                                                             "deniedOn": f.get("otherDenialDate")}),
    # Neither an employment case nor a family one: "unclear" keeps it out of both, and its consulate days still count there.
    "k1": lambda f: {"basis": "unclear", "i129f_filed": f.get("k1FilingDate"), "i129f_approved": f.get("k1ApprovalDate"),
                     "nvc_case": f.get("k1NvcReceivedDate"), "consular_interview": f.get("k1InterviewDate"),
                     "visa_issued": f.get("k1VisaIssuedDate"), "us_entry": f.get("k1EntryDate"),
                     "consular_outcome": "issued" if f.get("k1VisaIssuedDate") else None},
}


def fact_record(row: dict) -> dict | None:
    """A saved case of an account that agreed to the policy naming every counted fact (Convex's lib/countedFacts.ts), as a
    merge record: counted in the figures, never listed or named as a source. A kind this build doesn't know is left out."""
    f = row["facts"]
    facts = FACTS_OF.get(f.get("basis") or "")
    if facts is None:
        return None
    return _no_empty({"source": "app", "key": str(row["id"]), "checked": True, "shows": False,
                      "as_of": _et_day(row.get("updatedAt")), **facts(f)})


def _own_steps(form: str, row: dict, **more) -> dict:
    """The days every form shared on its own has, under that form's fields, and what else it holds."""
    return {f"{form}_filed": row.get("filedOn"), f"{form}_biometrics": row.get("biometricsOn"), f"{form}_approved": row.get("approvedOn"),
            f"{form}_denied": row.get("deniedOn"), **more}


#: The other forms shared on their own, and the classes that already have a figure of their own (`as`).
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "other_forms.json")) as _f:
    _OTHER = json.load(_f)
OTHER_FORMS = _OTHER["forms"]
CLASS_FIGURE = {c["id"]: c["as"] for classes in _OTHER["classes"].values() for c in classes if "as" in c}


def _other_form(form_id: str, r: dict) -> dict:
    """One of the other forms (scripts/data/other_forms.json): its days under the fields every such form shares, plus the
    fields of a figure that already exists for it (an I-129F, an I-730, an O-1, or an I-539 of a kind papers give)."""
    out = {"form_code": form_id, "form_class": r.get("visaClass"), "form_premium": YES_NO_PREMIUM.get(r.get("premium") or ""),
           **{f"form_{name}": r.get(f"{name}On") for name in ("filed", "biometrics", "rfe", "interview", "approved", "denied")}}
    kind = CLASS_FIGURE.get(r.get("visaClass") or "")
    existing = form_id if form_id in ("i129f", "i730") else "o1" if kind == "o1" else "i539" if kind else None
    if existing:
        out |= {f"{existing}_filed": r.get("filedOn"), f"{existing}_approved": r.get("approvedOn")}
        if existing == "i129f":
            out["i129f_rfe"] = r.get("rfeOn")
        if kind:
            out |= ({"o1_premium": out["form_premium"]} if kind == "o1" else {"i539_kind": kind, "i539_premium": out["form_premium"]})
    return out


#: Each form shared on its own (convex/lib/formTimeline.ts FORM_TIMELINES), as the merge names what it holds. A re-registration's
#: work permit counts as a renewal: USCIS decides it with the whole TPS case.
SHARED_FORMS = {
    **{f["id"]: lambda r, fid=f["id"]: _other_form(fid, r) for f in OTHER_FORMS},
    "i751": lambda r: _own_steps("i751", r, i751_interview=r.get("interviewOn")),
    "n400": lambda r: _own_steps("n400", r, n400_interview=r.get("interviewOn"), n400_oath=r.get("oathOn")),
    "tps": lambda r: _own_steps("i821", r, i821_rfe=r.get("rfeOn"), i821_round=r.get("round"), tps_country=r.get("country"),
                                ead_tps_filed=r.get("permitFiledOn"), ead_tps_approved=r.get("permitApprovedOn"),
                                ead_tps_round=r.get("round")),
    "daca": lambda r: _own_steps("i821d", r, i821d_rfe=r.get("rfeOn"), i821d_round=r.get("round"), i821d_ead=r.get("permitApprovedOn")),
}


def form_record(row: dict) -> dict | None:
    """A form shared on its own (Convex's exportForms), as a merge record: it counts in that form's figures
    and is never listed. Papers alone (PAPER_DATES), so no green card figure counts it. A source of its own, so the merge can
    see that the same I-751 also sits beside someone's green card timeline or in a saved case, and count it once."""
    held = SHARED_FORMS.get(row.get("form"))
    if held is None:
        return None
    return _no_empty({"source": "after-card", "key": str(row["id"]), "checked": True, "shows": False,
                      "as_of": _et_day(row.get("updatedAt")), **held(row)})


def app_record(row: dict) -> dict | None:
    """A case saved in the app by an account that chose to count its cases in the public figures (Settings; Convex's
    caseFigures.exportForMerge): its dates, the I-140's category and premium processing, nothing else. It counts in
    the figures and is never listed or named as a source (`shows` false). Each case is its own person: an attorney's
    account holds many people's cases. An account that agreed to every counted fact sends those instead (`facts`)."""
    if row.get("facts") is not None:
        return fact_record(row)
    premium = None
    if row.get("i140PremiumProcessing") is not None:
        premium = "yes" if row["i140PremiumProcessing"] else "none"
    certified, denied = row.get("eta9089CertificationDate"), row.get("eta9089DenialDate")
    approved, refused = row.get("i140ApprovalDate"), row.get("i140DenialDate")
    # The steps after the I-140 come only for an account that accepted the policy naming them (Convex's
    # caseFigures.laterDates); absent, these stay None. An I-485 approval wins over a denial, as in the app.
    card_ok, card_no = row.get("i485ApprovalDate"), row.get("i485DenialDate")
    # A field the app saved empty ("") is no date: the merge refused the whole record over it ("perm_audit must be
    # YYYY-MM-DD or YYYY-MM, got ''", Dec 20 2026).
    return _no_empty({
        "source": "app", "key": str(row["id"]), "checked": True, "shows": False,
        "as_of": _et_day(row.get("updatedAt")),
        "category": APP_CATEGORIES.get(row.get("i140Category") or ""),
        "premium": premium,
        "pwd_filed": row.get("pwdFilingDate"), "pwd_issued": row.get("pwdDeterminationDate"),
        "perm_filed": row.get("eta9089FilingDate"), "perm_audit": row.get("eta9089AuditDate"),
        "perm_decided": certified or denied,
        "perm_decision": "approved" if certified else ("denied" if denied else None),
        "i140_receipt": row.get("i140FilingDate"), "i140_decided": approved or refused,
        "i140_decision": "approved" if approved else ("denied" if refused else None),
        "i485_receipt": row.get("i485ReceiptDate") or row.get("i485FilingDate"),
        "biometrics": row.get("i485BiometricsDate"), "interview": row.get("i485InterviewDate"),
        "i485_decided": card_ok or card_no,
        "i485_decision": "approved" if card_ok else ("denied" if card_no else None),
        "ead": row.get("eadApprovalDate"), "ap": row.get("apApprovalDate"), "card": row.get("cardReceivedDate"),
        "consular_interview": row.get("consularInterviewDate"),
    })


def _no_empty(rec: dict) -> dict:
    """The record with each empty string as no value."""
    return {k: (None if v == "" else v) for k, v in rec.items()}


def consular_record(row: dict) -> dict:
    """A consulate report shared on this site as a merge record. Reports post at once and are moderated after, so
    they aren't counted as checked."""
    outcome = CONSULAR_OUTCOME.get(row.get("outcome") or "")
    # The form's one day beside the outcome: the visa issued, or, for "Passport back with the visa", the passport back.
    back = row.get("outcome") == "passport-returned"
    return {
        "source": "consular-report", "key": str(row["id"]), "checked": False, "shows": True,
        "as_of": _et_day(row.get("updatedAt")),
        "post": row.get("post"), "category": CONSULAR_LINES.get(row.get("line") or ""),
        "nvc_complete": row.get("nvcCompleteMonth"), "consular_scheduled": row.get("scheduledOn"),
        "consular_interview": row.get("interviewOn"), "consular_outcome": outcome,
        "visa_issued": row.get("resolvedOn") if outcome == "issued" and not back else None,
        "passport_returned": row.get("resolvedOn") if back else None,
    }


def report_row(row: dict) -> dict:
    """A consulate report of any kind of visa (Convex's `reports` list) as the reports' own figures read it
    (lib_reported_summary.report_view): never a merge record, because only the employment ones are green card cases."""
    return {
        "post": lib_posts.post_page(row["post"]), "category": row.get("category"), "mode": row.get("mode"), "line": row.get("line"),
        "outcome": row.get("outcome"), "nvc_month": row.get("nvcCompleteMonth"), "scheduled": row.get("scheduledOn"),
        "interview": row.get("interviewOn"), "approved": row.get("approvedOn"), "resolved": row.get("resolvedOn"),
        "hold_reason": row.get("holdReason"), "cancelled_by": row.get("cancelledBy"), "saved": _et_day(row.get("updatedAt")),
        "refusal_ground": row.get("refusalGround"), "slip": row.get("slipColor"), "email_docs": row.get("askedToEmailDocs"),
        # Sent only while Convex's CONSULAR_REPORT_EXTRAS_OPEN is on: an open slot seen, an expedite request.
        "slot_seen": row.get("slotSeenOn"), "expedite_asked": row.get("expediteAskedOn"),
        "expedite_answer": row.get("expediteAnswer"),
        # A K-1's I-129F, sent only while Convex's K1_PETITION_DATES_OPEN is on.
        "petition_filed": row.get("petitionFiledOn"), "petition_approved": row.get("petitionApprovedOn"),
    }


#: What a stored post carries of a merge record.
POSTED_COLUMNS = frozenset((*rc.FIELDS, *rc.META_FIELDS, *rc.POST_FORM_FIELDS))


def post_record(row: dict) -> dict:
    """A Reddit, Telegram or Facebook report (community_post_reports) is stored in the merge's own shape."""
    out = {k: v for k, v in row.items() if v is not None and k in POSTED_COLUMNS}
    for k in ("checked", "shows", "visa_available"):
        if k in out:
            out[k] = bool(int(out[k]))
    return out


def records_of(sources: dict[str, list[dict]]) -> tuple[list[dict], int]:
    """Every source's rows as merge records, and how many were left out. `sources`: "sheets", "visastats" and "posts",
    each a list of stored rows."""
    makers = {"sheets": sheet_record, "visastats": visastats_record, "posts": post_record,
              "timelines": timeline_record, "consular": consular_record, "app": app_record,
              "after_card": form_record}
    records, left_out = [], 0
    for name, rows in sources.items():
        for row in rows:
            r = makers[name](row)
            if r is None:
                left_out += 1
                continue
            r = {k: v for k, v in r.items() if v is not None}
            if "post" in r:
                r["post"] = lib_posts.post_page(r["post"])  # rows stored under State's other spelling count at the same page
            try:
                rc.check_record(r)
            except ValueError as e:
                print(f"::warning::{name} row {row.get('row_no') or row.get('key')}: {str(e)[:160]}", flush=True)
                left_out += 1
                continue
            records.append(r)
    return records, left_out


def build_cases(sources: dict[str, list[dict]]) -> tuple[list[dict], dict]:
    """Merge every source's rows."""
    return merge_records(*records_of(sources))


def merge_records(records: list[dict], left_out: int) -> tuple[list[dict], dict]:
    cases = rc.merge(records)
    # A single step read from a post, with no later post to join it: stored, never listed and in no count or wait.
    posted = {(r["source"], r["key"]) for r in records if r["source"] in rc.POSTED_SOURCES}
    lone = 0
    for case in cases:
        if rc.lone_step(case, posted):
            case.update(shows=False, adds_nothing=True)
            lone += 1
    counts = {
        "records": len(records), "left_out": left_out, "cases": len(cases), "people": rc.count_people(cases),
        "merged": sum(1 for c in cases if len(c["sources"]) > 1 and not all(m["likely"] for m in c["sources"][1:])),
        "likely": sum(1 for c in cases for m in c["sources"] if m["likely"]),
        "possible_dupes": sum(1 for c in cases if c["possible_dupes"]),
        "lone": lone,
    }
    return cases, counts


def case_row(case: dict, built_at: int) -> dict:
    """A merged case as `reported_cases` stores it."""
    row = {"case_id": case["id"]}
    for f in rc.FIELDS:
        v = case.get(f)
        row[f] = (1 if v else 0) if f == "visa_available" and v is not None else v
    row.update({
        "as_of": case.get("as_of"),
        "sources": json.dumps(case["sources"]),
        # A private timeline's source is never named: the case it joined shows only where its public reports came from.
        "source_names": json.dumps(sorted({m["source"] for m in case["sources"] if m.get("shows", True)})),
        "checked": int(case["checked"]),
        # The lists are of green card cases: papers alone (an OPT work permit) count in their own figures only.
        "shows": int(case["shows"] and rc.on_the_road(case)),
        "possible_dupes": json.dumps(case["possible_dupes"]), "adds_nothing": int(case["adds_nothing"]),
        "conflicts": json.dumps(case["conflicts"]), "built_at": built_at,
    })
    row.update(steps.derived(case))
    return row


def ensure_table(db) -> None:
    cols = ", ".join(f"{c} {'INTEGER' if c in INTS else 'TEXT'}" for c in COLUMNS if c != "case_id")
    # Table and column names are this module's constants, never input.
    # nosemgrep: python.lang.security.audit.formatted-sql-query.formatted-sql-query
    db.execute(f"CREATE TABLE IF NOT EXISTS {TABLE} (case_id TEXT PRIMARY KEY, {cols})")
    # CREATE ... IF NOT EXISTS never adds a column to a table an older build made: the merge's fields grow.
    from lib_db import add_missing_columns
    add_missing_columns(db, TABLE, {c: ("INTEGER" if c in INTS else "TEXT") for c in COLUMNS if c != "case_id"})
    db.execute(f"CREATE INDEX IF NOT EXISTS {TABLE}_office ON {TABLE} (office, transfer)")  # nosemgrep
    db.execute(f"CREATE INDEX IF NOT EXISTS {TABLE}_category ON {TABLE} (category, i140_decided)")  # nosemgrep


def table_exists(db, name: str) -> bool:
    from lib_db import query_rows
    return bool(query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [name]))


def export_lists(doc: dict) -> dict[str, list[dict]]:
    """The lists in Convex's export: the merge's sources ("timelines", "consular", "app") and every consulate report
    ("reports", for the reports' own figures). A list a Convex deployment is too old to send is left out, never made
    up as empty: no reports list means the stored reports' figures stay as they are."""
    if not doc.get("ok") or not isinstance(doc.get("timelines"), list) or not isinstance(doc.get("consular"), list):
        raise RuntimeError(f"Convex's export answered without its lists: {str(doc)[:200]}")
    out = {"timelines": doc["timelines"], "consular": doc["consular"]}
    # The cases counted from the app: absent from a Convex deployment older than the setting (Nov 20 2026).
    out["app"] = doc.get("cases", [])
    if "reports" in doc:  # every consulate report, from Nov 25 2026 (D7)
        out["reports"] = doc["reports"]
    if "details" in doc:  # the NIW and EB-1 details, apart from every date, from Dec 21 2026
        out["details"] = doc["details"]
    if "asylum" in doc:  # shared asylum timelines as day counts, for their totals only; sent only while they're open
        out["asylum"] = doc["asylum"]
    if "afterCard" in doc:  # the forms shared on their own, an I-751 or an N-400 first; sent only while one is open
        out["after_card"] = doc["afterCard"]
    if "listed" in doc:  # the public list's own rows, for the master search (lib_listed_timelines)
        out["listed"], out["listed_columns"] = doc["listed"], doc.get("listedColumns")
    for name, rows in out.items():
        if not isinstance(rows, list):
            raise RuntimeError(f"Convex's export answered with a {name} list that isn't one: {str(rows)[:200]}")
    return out


def read_convex() -> dict[str, list[dict]]:
    """Our own timelines and consulate reports, from Convex's GET /reported-export (the server's secret). A read that
    fails raises: a build without them would drop every shared timeline and let a private one's repeat show."""
    from check_watched_cases import convex_call
    return export_lists(convex_call("/reported-export"))


# What the last good build read and when: a run whose inputs are the same as that build's does nothing.
SHARED_DOC = "reported_cases_shared"
# The ten-minute runs join a change that only adds something into one build at most this often. Anything taken back
# (hidden, deleted, made private, a value changed) is built at once.
JOIN_SECONDS = 30 * 60
# The lists whose items people see one by one. A saved case or a form shared on its own only counts in totals.
SHOWN_LISTS = ("timelines", "consular", "reports")


def shown_facts(shared: dict[str, list[dict]]) -> list[str]:
    """A short hash of each value each shared item shows (not when it was last saved), so a later run can tell something
    added from something taken back. An item with no id is one value."""
    from lib_db import canon_hash
    facts = []
    for name in SHOWN_LISTS:
        for item in shared.get(name) or []:
            held = {k: v for k, v in item.items() if k != "updatedAt" and v is not None}
            pairs = [(item["id"], k, v) for k, v in held.items()] if "id" in item else [(held,)]
            facts += [canon_hash([name, json.dumps(p, sort_keys=True, default=str)]) for p in pairs]
    return sorted(facts)


def code_stamp() -> str:
    """A fingerprint of the scripts and their data files: new code builds again though its inputs are the same."""
    here = Path(__file__).resolve().parent
    files = sorted([p for p in here.glob("*.py") if not p.name.startswith("test_")] + list(here.glob("data/*.json")))
    digest = hashlib.sha256()
    for p in files:
        digest.update(p.name.encode() + b"\0" + p.read_bytes())
    return digest.hexdigest()


def inputs_digest(*parts) -> str:
    return hashlib.sha256(json.dumps([code_stamp(), *parts], sort_keys=True, default=str).encode()).hexdigest()


def shared_digest(shared: dict[str, list[dict]]) -> str:
    """A fingerprint of everything shared on this site as it stands: a report or timeline added, edited, hidden or
    deleted changes it."""
    return hashlib.sha256(json.dumps(shared, sort_keys=True, default=str).encode()).hexdigest()


def read_sources(db, shared: dict[str, list[dict]] | None = None) -> dict[str, list[dict]]:
    """Every source's rows; `shared` is what read_convex sent, for the server's run."""
    from lib_db import query_dicts
    out: dict[str, list[dict]] = dict(shared or {})
    for name, table in (("sheets", "community_case_reports"), ("visastats", "community_i140_reports"),
                        ("posts", "community_post_reports")):
        if table_exists(db, table):
            # Typed: libSQL hands integers back as strings, and "0" is true in Python.
            out[name] = query_dicts(db, f"SELECT * FROM {table}", typed=True)  # nosemgrep: a constant table name
    return out


def read_asylum_posts(db) -> list[dict]:
    """What people's posts say of their own asylum cases, for the asylum totals alone; none while they're closed."""
    from lib_db import query_dicts
    if not asylum_posts.OPEN or not table_exists(db, asylum_posts.TABLE):
        return []
    return query_dicts(db, f"SELECT {', '.join(asylum_posts.COLUMNS)} FROM {asylum_posts.TABLE}")  # nosemgrep: constant names


def _fingerprint(r: dict) -> str:
    # Every value through `canon`, so a row read back from the database (integers as strings) matches the row this
    # build wrote.
    from lib_db import canon
    return "\x1e".join(canon(r.get(c)) for c in COLUMNS if c != "built_at")


def office_digests(rows: list[dict], prints: list[str] | None = None) -> dict[str, str]:
    """A fingerprint of each office's shown cases, to refresh only the offices that changed. `prints`: each row's own,
    when the caller has them."""
    from lib_db import canon_hash
    per: dict[str, list[str]] = {}
    for r, p in zip(rows, prints or map(_fingerprint, rows)):
        if r.get("office") and int(r.get("shows") or 0):
            per.setdefault(r["office"], []).append(p)
    return {o: canon_hash(sorted(v)) for o, v in per.items()}


def list_digest(rows: list[dict], prints: list[str] | None = None) -> str:
    """A fingerprint of every shown case, office or not: the overview and the I-140 page read the whole list."""
    from lib_db import canon_hash
    return canon_hash(sorted(p for r, p in zip(rows, prints or map(_fingerprint, rows)) if int(r.get("shows") or 0)))


class Changes(NamedTuple):
    offices: set[str]   # the offices whose shown cases changed: their own pages are refreshed
    anything: bool      # any shown case changed: the pages reading the whole list are refreshed


def write(db, rows: list[dict], force: bool = False) -> Changes:
    """Bring the stored list to this build: the cases that are new or changed are written, the ones gone are deleted
    by id, and one case carries this build's stamp: the pages' "last built" is the newest stamp of all, so the other 26,000
    rows aren't rewritten for it every ten minutes. Returns what changed: the
    offices whose shown cases changed, and whether any shown case did.

    Only the changes go over the wire: rewriting all of them each hour (20,000 cases by Nov 20 2026) took the build
    from 80 seconds to past its 5-minute limit."""
    from lib_db import query_dicts, query_rows, stmt
    stored = int(query_rows(db, f"SELECT count(*) FROM {TABLE}")[0][0] or 0)  # nosemgrep
    if stored and len(rows) < stored * KEEP_SHARE and not force:
        raise RuntimeError(f"{len(rows)} cases against {stored} stored, more than half gone: the stored list stays")
    stored_rows = query_dicts(db, f"SELECT * FROM {TABLE}")  # nosemgrep
    # One fingerprint a row, both sides: working it out is a fifth of a build, so never twice for the same row.
    was, now = [_fingerprint(r) for r in stored_rows], [_fingerprint(r) for r in rows]
    before, before_all = office_digests(stored_rows, was), list_digest(stored_rows, was)
    held = {r["case_id"]: p for r, p in zip(stored_rows, was)}
    ids = {r["case_id"] for r in rows}
    stamp = rows[0]["built_at"] if rows else int(time.time() * 1000)
    sql = f"INSERT OR REPLACE INTO {TABLE} ({', '.join(COLUMNS)}) VALUES ({', '.join('?' * len(COLUMNS))})"  # nosemgrep
    reqs = [stmt(sql, [r[c] for c in COLUMNS]) for r, p in zip(rows, now) if held.get(r["case_id"]) != p]
    reqs += [stmt(f"DELETE FROM {TABLE} WHERE case_id = ?", [cid]) for cid in held if cid not in ids]  # nosemgrep
    if rows:
        reqs.append(stmt(f"UPDATE {TABLE} SET built_at = ? WHERE case_id = ?", [stamp, rows[0]["case_id"]]))  # nosemgrep
    for i in range(0, len(reqs), 200):
        db.pipeline(reqs[i:i + 200])
    after = office_digests(rows, now)
    return Changes({o for o in set(before) | set(after) if before.get(o) != after.get(o)},
                   before_all != list_digest(rows, now))


SUMMARY_TABLE = "reported_summary"
# The interviews people report since the pause, every consulate in one (lib_reported_summary.SINCE_PAUSE_KEY).
SINCE_PAUSE = "since-pause"
# The account updates' figures (lib_reported_summary.ACCOUNT_CODES_KEY).
ACCOUNT_CODES = "account-codes"
# The NIW and EB-1 details' totals (lib_reported_summary.DETAILS_KEY).
DETAIL_TOTALS = "niw-eb1-details"
# The shared asylum timelines' totals (lib_reported_summary.ASYLUM_KEY).
ASYLUM_TOTALS = "asylum"


def public_cases(cases: list[dict]) -> list[dict]:
    """The cases the search lists (lib_reported_steps.listed), by the dates it lists and nothing a private timeline
    added to them: the only ones a figure counts singly, and all a reader's own time frame counts."""
    from lib_reported_cases import FIELDS
    return [{**{f: c.get(f) for f in FIELDS}, "as_of": c.get("as_of"), "sources": steps.shown_sources(c)}
            for c in cases if steps.listed(c)]


def quiet_cases(cases: list[dict]) -> list[dict]:
    """Every other case that counts: a timeline or a consulate report shared on this site, on a list here or not, and a
    saved case. Our lists never give their dates, so a figure takes them five at a time (lib_reported_summary.fives)."""
    return [c["figures"] for c in cases if not c["adds_nothing"] and not steps.listed(c)]


def read_protection_posts(db) -> list[dict]:
    """What people's posts say of their own TPS or DACA cases; none while the switch is off."""
    from lib_db import query_dicts
    if not protection_posts.OPEN or not table_exists(db, protection_posts.TABLE):
        return []
    return query_dicts(db, f"SELECT {', '.join(protection_posts.COLUMNS)} FROM {protection_posts.TABLE}")  # nosemgrep: constant names


def summary_rows(cases: list[dict], today, reports: list[dict] | None = None,
                 events: list[dict] | None = None, silent: list[dict] | None = None,
                 details: list[dict] | None = None) -> dict[str, str]:
    """Every summary the pages read (scripts/lib_reported_summary.py), by key, as stored JSON: the listed cases one by
    one, every other five at a time. `reports`: the consulate reports as report rows, or None when the export didn't
    send them (no "reports:" or "since-pause" summary is made). A case that adds nothing to a possible repeat is that
    person again, so it's left out, as count_people leaves it out."""
    import lib_reported_summary as rs
    from lib_step_peers import step_peers
    listed = public_cases(cases)
    return {k: json.dumps(v, sort_keys=True, separators=(",", ":"))
            for k, v in {**rs.all_summaries(listed, today, reports=reports, events=events, silent=silent,
                                           details=details, quiet=quiet_cases(cases)),
                         **rs.step_days(rs.prepared(listed), today),
                         **rs.place_days(rs.prepared(listed), today),
                         **step_peers(rs.prepared(rs.green_card_cases(listed)), today)}.items()}


def stored_summary(db, key: str) -> dict | None:
    """One stored summary, or None when there isn't one yet."""
    from lib_db import query_rows
    if not table_exists(db, SUMMARY_TABLE):
        return None
    got = query_rows(db, f"SELECT body FROM {SUMMARY_TABLE} WHERE key = ?", [key])  # nosemgrep: a constant table name
    return json.loads(got[0][0]) if got else None


def write_summaries(db, bodies: dict[str, str], keep: tuple[str, ...] = ()) -> set[str]:
    """Store the summaries that changed (and "all", whose stamp says when the figures were last built) and drop the ones no longer made, except those whose key starts with one of `keep` (a part
    this build didn't make, which stays as it was). Returns the keys whose figures changed."""
    from lib_db import query_rows, stmt
    db.execute(f"CREATE TABLE IF NOT EXISTS {SUMMARY_TABLE} (key TEXT PRIMARY KEY, body TEXT NOT NULL, built_at INTEGER NOT NULL)")
    stored = {k: b for k, b in query_rows(db, f"SELECT key, body FROM {SUMMARY_TABLE}")}  # nosemgrep
    built = int(time.time() * 1000)
    reqs = [stmt(f"INSERT OR REPLACE INTO {SUMMARY_TABLE} (key, body, built_at) VALUES (?, ?, ?)", [k, b, built])  # nosemgrep
            for k, b in bodies.items() if k == "all" or stored.get(k) != b]
    reqs += [stmt(f"DELETE FROM {SUMMARY_TABLE} WHERE key = ?", [k])  # nosemgrep
             for k in stored if k not in bodies and not k.startswith(keep or ("\x00",))]
    for i in range(0, len(reqs), 200):
        db.pipeline(reqs[i:i + 200])
    kept = {k: stored[k] for k in stored if k not in bodies and k.startswith(keep or ("\x00",))}
    after = {**kept, **bodies}
    return {k for k in set(stored) | set(after) if stored.get(k) != after.get(k)}


def refreshed_posts(moved: set[str], bodies: dict[str, str] | None = None) -> list[str]:
    """The consulates whose pages show a summary that moved: their steps ("post:") or their reports ("reports:"),
    never the reports of every consulate or of none, which the index page and no one consulate's page carry. When
    the interviews since the pause moved, every consulate that list names: each one's page carries its line."""
    out = set()
    for k in moved:
        kind, _, slug = k.partition(":")
        if kind in ("post", "reports") and slug not in ("all", "_none"):
            out.add(slug)
    if SINCE_PAUSE in moved and (bodies or {}).get(SINCE_PAUSE):
        out |= {p["post"] for p in json.loads(bodies[SINCE_PAUSE])["posts"]}
    return sorted(out)


def chunks(items: list, size: int) -> list[list]:
    """A list in pieces of at most `size`: the refresh route takes at most 120 offices and 200 consulates a call."""
    return [items[i:i + size] for i in range(0, len(items), size)] or [[]]


# The pages a build couldn't refresh, owed until a refresh succeeds: one may hold a figure that has to come down.
OWED_DOC = "reported_cases_owed"
OWED_RED_SECONDS = 3600


def refresh_pages(db, offices: list[str], posts: list[str]) -> tuple[str, bool]:
    """Ask the site to refresh the pages the list is on, with these offices' and consulates' and any still owed. What to
    note, and whether the debt is old enough that the run must end red."""
    from itertools import zip_longest
    from lib_db import read_doc, write_doc
    from lib_policy_feed import expire_policy_page
    owed = read_doc(db, OWED_DOC) or {}
    offices = sorted({*offices, *owed.get("offices", [])})
    posts = sorted({*posts, *owed.get("posts", [])})
    since = owed.get("since") or int(time.time())
    # Written first, so a run stopped partway still owes it.
    write_doc(db, OWED_DOC, {"since": since, "offices": offices, "posts": posts})
    ok = True
    # One call unless more offices or consulates moved than the route takes in one (MAX_OFFICES, MAX_POSTS).
    for o, p in zip_longest(chunks(offices, 120), chunks(posts, 200), fillvalue=[]):
        ok = expire_policy_page(print, route="/api/revalidate-timelines", body={"offices": o, "posts": p}) is not False and ok
    if not ok:
        return "the pages weren't refreshed; the next run asks again", time.time() - since >= OWED_RED_SECONDS
    write_doc(db, OWED_DOC, {})
    return f"refreshed the list's pages{' and ' + ', '.join(offices) if offices else ''}", False


@contextlib.contextmanager
def one_build_at_a_time():
    """Wait for a build already running on this machine: two at once, each from its own caller, only slowed each other,
    and the one that read first could write last."""
    with open(os.path.join(tempfile.gettempdir(), f"reported-cases-build-{os.getuid()}.lock"), "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="read and merge; write nothing")
    ap.add_argument("--force", action="store_true", help="store a list that lost more than half its cases")
    ap.add_argument("--from-convex", action="store_true",
                    help="also merge the timelines and consulate reports shared on this site (the server's run)")
    ap.add_argument("--if-shared-changed", action="store_true",
                    help="build only when something shared on this site was added, edited, hidden or deleted since the last build")
    a = ap.parse_args()
    if a.dry_run:
        return build(a)
    with one_build_at_a_time():
        return build(a)


def stamp(db, line: str) -> None:
    from lib_db import stamp_freshness
    stamp_freshness(db, "reported-cases", source="https://permtracker.app/green-card-timelines",
                    cadence="hourly", note=line, max_age_days=3)


def nothing_to_build(db, started: float, line: str | None) -> int:
    """A run that reads the same things as the last build: it asks again for any pages still owed a refresh. `line`: the
    last build's, for a whole run, which also says the dataset is current; None for a ten-minute look."""
    from lib_db import read_doc, record_run
    note, late = "nothing it reads changed since the last build", False
    owed = read_doc(db, OWED_DOC)
    if owed:
        note, late = refresh_pages(db, [], [])
    if line is not None:
        stamp(db, line)
    if owed or line is not None:
        record_run(db, SCRIPT, status="failed" if late else "ok", rows_written=0, note=note, started_at=started)
    return int(late)


def build(a: argparse.Namespace) -> int:
    started = time.time()
    from lib_db import Database, read_doc, record_run, write_doc
    db = Database()
    try:
        shared = read_convex() if a.from_convex or a.if_shared_changed else None
        digest = shared_digest(shared) if shared is not None else ""
        last = (read_doc(db, SHARED_DOC) or {}) if not a.dry_run else {}
        if a.if_shared_changed:
            why = None
            if last.get("digest") == digest:
                why = "nothing shared on the site changed since the last build"
            elif "shown" in last and time.time() - last["built"] < JOIN_SECONDS and set(last["shown"]) <= set(shown_facts(shared)):
                why = "only additions since a build minutes ago: they join the next one"
            if why:
                print(why, flush=True)
                return nothing_to_build(db, started, None)
        sources = read_sources(db, shared)
        # Every consulate report, for the reports' own figures; None without Convex's list (a local run, an older Convex).
        raw_reports = sources.pop("reports", None)
        reports = [report_row(r) for r in raw_reports] if raw_reports is not None else None
        # The NIW and EB-1 details: never merged with the dated sources; None without Convex's list.
        raw_details = sources.pop("details", None)
        details = [detail_row(r) for r in raw_details] if raw_details is not None else None
        # The asylum timelines, never merged with anything; None when Convex sent none, open or not.
        asylum = sources.pop("asylum", None)
        # The listed timelines, their own table and merged with nothing; None when the site sends none.
        listed, columns = sources.pop("listed", None), sources.pop("listed_columns", None)
        # The timelines' account updates, for the account codes' figures; None without Convex's timelines.
        events = account_events(sources["timelines"]) if sources.get("timelines") else None
        if events is not None:
            events += sheet_account_events(sources.get("sheets") or [])
        # The parts made only with Convex's lists stay as they were when it didn't send them. The asylum totals stay only
        # when Convex wasn't read at all: read and with no asylum list, asylum timelines are closed, and the totals go.
        keep = ((() if reports is not None else ("reports:", SINCE_PAUSE)) + (() if events is not None else (ACCOUNT_CODES,))
                + (() if details is not None else (DETAIL_TOTALS,)) + (() if shared is not None else (ASYLUM_TOTALS,)))
        silent = sheet_silent_events(sources.get("sheets") or [])
        from lib_db import et_today
        today = dt.date.fromisoformat(et_today())
        records, left_out = records_of(sources)
        asylum_said, protection_said = read_asylum_posts(db), read_protection_posts(db)
        # Everything the outputs are made from. The day is one of them (the figures look back from it), so the first run
        # of each day builds whatever else is the same.
        inputs = inputs_digest(today, records, left_out, reports, details, events, silent, asylum, listed, columns,
                               asylum_said, protection_said)
        kept = {"digest": digest or last.get("digest"), "shown": shown_facts(shared) if shared is not None else last.get("shown")}
        if not a.dry_run and not a.force and last.get("inputs") == inputs:
            print("nothing this list is made from changed since the last build", flush=True)
            write_doc(db, SHARED_DOC, {**last, **kept})
            return nothing_to_build(db, started, last["line"])
        cases, counts = merge_records(records, left_out)
        if events is not None:
            events = events_by_person(events, cases)
        silent = events_by_person(silent, cases)
        line = (f"{counts['cases']} cases ({counts['people']} people) from {counts['records']} records: "
                f"{counts['merged']} merged across sources, {counts['likely']} likely repeats joined, "
                f"{counts['possible_dupes']} possible repeats kept apart, {counts['left_out']} rows left out, "
                f"{counts['lone']} single steps held")
        print(line, flush=True)
        if a.dry_run:
            bodies = summary_rows(cases, today, reports, events, silent, details)
            whole = json.loads(bodies["all"])
            print(f"summaries: {len(bodies)} ({sum(k.startswith('office:') for k in bodies)} offices, "
                  f"{sum(k.startswith('post:') for k in bodies)} consulates, "
                  f"{sum(k.startswith('reports:') for k in bodies)} consulate report sets); {whole['headline']}", flush=True)
            for f in whole["steps"] + whole["side"]:
                print(f"  {f['label']}: n={f['n']} window={f['windowDays']} median={f['median']} before={f['before']}", flush=True)
            return 0
        # Forgotten before the first write, so a build that stops partway is done again.
        write_doc(db, SHARED_DOC, {**last, "inputs": None})
        ensure_table(db)
        built = int(time.time() * 1000)
        changed = write(db, [case_row(c, built) for c in cases], force=a.force)
        steps.write_steps(db, steps.step_rows(cases, today))
        if listed is not None:
            lib_listed_timelines.write(db, columns, listed)
        elif shared is not None:  # the site sends none while the search is closed: nothing stays behind
            lib_listed_timelines.drop(db)
        # Posts about TPS or DACA join the totals alone, after the rows are written: they are never a case of their own.
        posted = protection_posts.counted(cases, protection_said)
        bodies = summary_rows(cases + posted, today, reports, events, silent, details)
        if asylum is not None:
            import lib_reported_summary as rs
            totals = rs.asylum_view(asylum_posts.joined(asylum, asylum_said), today, stored_summary(db, ASYLUM_TOTALS))
            bodies[ASYLUM_TOTALS] = json.dumps(totals, sort_keys=True, separators=(",", ":"))
        moved = write_summaries(db, bodies, keep=keep)
        stamp(db, line)
        notes = [line] if reports is not None else [line, "Convex sent no consulate reports: their figures kept"]
        offices = sorted(changed.offices | {k.split(":", 1)[1] for k in moved if k.startswith("office:")})
        posts = refreshed_posts(moved, bodies)
        late = False
        if changed.anything or offices or moved or read_doc(db, OWED_DOC):
            note, late = refresh_pages(db, offices, posts)
            notes.append(note)
        write_doc(db, SHARED_DOC, {**kept, "inputs": inputs, "line": line, "built": int(time.time())})
        record_run(db, SCRIPT, status="failed" if late else "ok", rows_written=len(cases), note="; ".join(notes), started_at=started)
        return int(late)
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {str(e)[:300]}"
        print(f"::error::{msg}", flush=True)
        if not a.dry_run:
            record_run(db, SCRIPT, status="failed", rows_written=None, note=msg, started_at=started)
        return 1


if __name__ == "__main__":
    sys.exit(main())
