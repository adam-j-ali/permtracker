"""Figures over every case people reported (the merged list, scripts/lib_reported_cases.py), worked out once a build
and stored for the pages: how long each step took, a line by month, who's waiting, and the I-140s by category and
premium. One summary for every source together, and one for each USCIS office with enough cases.

A step's days count over the cases that FINISHED it recently: the last 6 months when that holds at least PREFER cases,
else the last 12 months, and no figure under FLOOR cases. An all-time median would mostly describe past years (on Nov
19 2026 the I-140's was 21 days all time and 148 over the last 6 months). Each figure says its window.

Who's waiting counts the people heard from in the last year, at the furthest step they reported: a post from 2023
saying "I-485 filed", with nothing since, isn't someone still waiting. A private timeline counts in the figures over
everyone, and is never listed or counted beside a place.
"""
from __future__ import annotations

import datetime as dt
import functools
import json
import os
import re
import statistics
import unicodedata
from collections import Counter

from lib_floors import MEDIAN_MIN
from lib_reported_cases import HELD_STATUSES, on_the_road
from lib_shares import approved_share_of_decisions
from lib_wilson import wilson_interval

FLOOR = 5           # no figure from fewer cases (the board's METRIC_MIN_N)
NINE_IN_TEN_FLOOR = 10  # under ten cases, "nine in ten" is the one longest wait (NINE_IN_TEN_FLOOR in stepTimes.ts)
PREFER = 20          # the 6-month window is used once it holds this many
RECENT_DAYS = 183
WIDE_DAYS = 365
HEARD_DAYS = 365     # who's waiting: heard from within a year
MAX_DAYS = 3650      # a span past ten years is a typo
# Of the people who started a step this long ago (6 to 18 months), how many report its end; said from OF_FLOOR people.
DONE_SHARE_DAYS = (RECENT_DAYS, WIDE_DAYS + RECENT_DAYS)
DONE_SHARE_FLOOR = 10
MONTHS = 12          # the line by month
# The time frames a reader can pick on a figure the build stores ready-made (the figures that count timelines the search
# doesn't list can't be counted from a reader's own two days): the months, and any time. LAST_DAYS in src/lib/timeFrame.ts.
FRAME_DAYS = {"1": 31, "2": 62, "3": 92, "6": 183, "12": WIDE_DAYS, "all": None}
STANDING_FRAME = "12"  # the frame the stored figure itself covers
OFFICE_FLOOR = FLOOR  # an office or a consulate gets its own summary from this many cases (each step keeps its own floor)

# Every step people report, in the order a case goes, each in its group (the page that shows it). This module is the
# one place a figure over people's reports is worked out (D7, Nov 25 2026): Convex and the pages read what it stores.
def _s(sid, label, a, b, group, premium=None, employment=False, **more):
    return {"id": sid, "label": label, "from": a, "to": b, "group": group, "premium": premium, "verified": False,
            "employment": employment, **more}


# The I-140 categories filed on a certified PERM, whose premium clock is 15 business days (the NIW's and the EB-1C's is
# 45), so a longer wait that doesn't say can only have run regular from filing.
PERM_BASED_I140 = ("EB-2", "EB-3", "EB-3 EW")
# 15 business days is 21 calendar days at most; 70 leaves room for a holiday week and a slow notice without letting a
# premium case through.
INFERRED_REGULAR_DAYS = 70
# Premium on an OPT work permit or a change to student status is 30 business days, 42 to 45 calendar days; 100 leaves
# room for a holiday month and a slow notice.
INFERRED_REGULAR_30_DAYS = 100
PAPER_REGULAR_NOTE = ("Counted as regular when the report says so, or doesn't say and took longer than premium allows "
                      "(30 business days).")


STEPS = (
    # A family-based case's petition (Dec 14 2026), shown only with the family-based figures (`family_only`): the
    # employment-based summary never lists a step its cases can't hold.
    _s("i130", "I-130 filed to approved", "i130_receipt", "i130_decided", "i130", family_only=True),
    _s("i130-nvc", "I-130 approved to NVC documents accepted", "i130_decided", "nvc_complete", "i130", family_only=True),
    _s("lca-h1b", "LCA certified to H-1B filed", "lca_certified", "h1b_filed", "h1b"),
    # One kind of case a row (Dec 14 2026): premium processing answers an H-1B within 15 business days and regular takes
    # months, so one "filed to decided" row was neither. A report that doesn't say and took longer than premium allows,
    # with no evidence request, can only have run regular.
    _s("h1b-premium", "H-1B filed to approved, premium", "h1b_filed", "h1b_decided", "h1b", "premium",
       premium_field="h1b_premium", premium_since=None),
    _s("h1b-regular", "H-1B filed to approved, regular", "h1b_filed", "h1b_decided", "h1b", "regular",
       premium_field="h1b_premium", premium_since=None, infer_regular="h1b",
       note="Counted as regular when the report says so, or doesn't say and took longer than premium allows (15 "
            "business days) with no evidence request."),
    _s("pwd", "Wage request filed to the wage issued", "pwd_filed", "pwd_issued", "pwd"),
    _s("pwd-to-perm", "Wage issued to PERM filed", "pwd_issued", "perm_filed", "pwd"),
    _s("perm-audit", "PERM filed to an audit", "perm_filed", "perm_audit", "perm"),
    _s("perm-rfi", "PERM filed to a request for information (RFI)", "perm_filed", "perm_rfi", "perm"),
    _s("perm-rfi-decided", "PERM request for information (RFI) to decided", "perm_rfi", "perm_decided", "perm"),
    _s("perm", "PERM filed to decided", "perm_filed", "perm_decided", "perm"),
    _s("cert-to-i140", "PERM certified to I-140 filed", "perm_decided", "i140_receipt", "i140"),
    # Premium asked for after filing starts its own clock, on the day it was asked for when the report gives it.
    # One kind of case a row (Dec 8 2026): the NIW's premium clock is 45 business days and a PERM-based case's 15, and
    # one premium row read 63 days for PERM-based cases that took 12 to 29. EB-1 cases are in the table by category.
    _s("i140-premium", "I-140 filed to decided, premium, PERM-based EB-2 and EB-3", "i140_receipt", "i140_decided",
       "i140", "premium", from_first="i140_premium_on", categories=PERM_BASED_I140),
    _s("i140-premium-niw", "I-140 filed to decided, NIW with premium", "i140_receipt", "i140_decided", "i140",
       "premium", from_first="i140_premium_on", categories=("EB-2 NIW",)),
    # Regular is one kind of case (Dec 8 2026: the row held 8 NIW self-petitions at 440 days, and PERM-based readers took
    # it for their own wait): PERM-based EB-2 and EB-3 here, the NIW apart, each label saying which.
    _s("i140-regular", "I-140 filed to decided, regular, PERM-based EB-2 and EB-3", "i140_receipt", "i140_decided", "i140",
       "regular", categories=PERM_BASED_I140, infer_regular=True,
       note="Counted as regular when the report says so, or doesn't say and took longer than premium allows (15 "
            "business days) with no evidence request."),
    _s("i140-regular-niw", "I-140 filed to decided, NIW without premium", "i140_receipt", "i140_decided", "i140",
       "regular", categories=("EB-2 NIW",)),
    _s("i140-rfe", "I-140 RFE issued to answered", "i140_rfe_issued", "i140_rfe_answered", "i140"),
    # First biometrics comes weeks after filing; a span past 300 days is a sheet's year slip (Dec 21 2026: 14 rows of
    # 384 to 405 days, "12/5" typed in 2026 for a December 2025 appointment), so it's left out of the figure.
    _s("i485-bio", "I-485 filed to biometrics", "i485_receipt", "biometrics", "i485", max_days=300),
    _s("i485-ead", "I-485 filed to work permit", "i485_receipt", "ead", "i485"),
    _s("i485-ap", "I-485 filed to travel document", "i485_receipt", "ap", "i485"),
    _s("i485-office", "I-485 filed to the move to a field office", "i485_receipt", "transfer", "i485"),
    _s("i485-notice", "I-485 filed to the interview notice", "i485_receipt", "interview_scheduled", "i485"),
    _s("i485-interview", "I-485 filed to interview", "i485_receipt", "interview", "i485"),
    _s("notice-interview", "Interview notice to the interview", "interview_scheduled", "interview", "i485", told=True),
    _s("i485-gc", "I-485 filed to green card", "i485_receipt", "i485_decided", "i485"),
    _s("office-gc", "Move to a field office to green card", "transfer", "i485_decided", "i485"),
    _s("interview-gc", "Interview to green card", "interview", "i485_decided", "i485"),
    _s("gc-card", "Green card approved to the card in the mail", "i485_decided", "card", "i485"),
    _s("nvc-complete", "NVC case created to documents accepted", "nvc_case", "nvc_complete", "consular"),
    _s("nvc-letter", "NVC case created to its welcome letter", "nvc_case", "nvc_welcome", "consular"),
    _s("fees-complete", "NVC fees paid to documents accepted", "nvc_fees_paid", "nvc_complete", "consular"),
    _s("ds260-complete", "DS-260 submitted to NVC documents accepted", "ds260_submitted", "nvc_complete", "consular"),
    _s("nvc-interview", "NVC documents accepted to the consulate interview", "nvc_complete", "consular_interview", "consular"),
    # Employment cases only (an EB category), for the green card planner: the step above is mostly family visas.
    _s("nvc-interview-eb", "NVC documents accepted to the interview, employment cases", "nvc_complete",
       "consular_interview", "consular", employment=True),
    _s("consular-visa", "Consulate interview to visa issued", "consular_interview", "visa_issued", "consular"),
)
GROUPS = ("i130", "h1b", "pwd", "perm", "i140", "i485", "consular")
# Beside the case, never a step of it: each form's own RFEs (the two were one figure until Dec 22 2026, and every
# employment RFE in it was an I-140's), and a spouse's H-4 papers, which can come before PERM or after the I-485.
# A work permit that rests on a pending asylum case, TPS or parole, only from timelines shared here
# (STATUS_PAPERS_OPEN in convex/lib/communityTimeline.ts). Each says a person's footing here, so these count in the one
# median over everyone and nowhere finer: no office, no reader's own time frame (PLACED_SIDE), no row or step of the
# search (scripts/data/reported_steps.json). A first card and a renewal run at different speeds, so each is apart.
STATUS_STEPS = tuple(
    x for k, name in (("asylum", "Work permit from a pending asylum case, (c)(8)"), ("tps", "Work permit from TPS"),
                      ("parole", "Work permit from parole, (c)(11)"))
    for x in (
        *(_s(f"ead-{k}-{r}", f"{name}, {words}, filed to approved", f"ead_{k}_filed", f"ead_{k}_approved", "side",
             round=(f"ead_{k}_round", r)) for r, words in (("first", "first card"), ("renewal", "renewal"))),
        _s(f"ead-{k}-card", f"{name}, approved to the card in hand", f"ead_{k}_approved", f"ead_{k}_card", "side"),
    )
)
# Steps only saved cases that count (convex/lib/countedFacts.ts), or a form shared on its own
# (convex/lib/formTimeline.ts), give: a figure over everyone, under the floor unnamed, in no row or step of the search.
SAVED_STEPS = (
    # What comes after the green card counts from whichever case holds it (`every`): how the card came changes neither wait.
    _s("i751-bio", "I-751, filed to biometrics", "i751_filed", "i751_biometrics", "side", every=True),
    _s("i751-interview", "I-751, filed to the interview", "i751_filed", "i751_interview", "side", every=True),
    _s("i751-denied", "I-751, filed to denied", "i751_filed", "i751_denied", "side", every=True),
    _s("n400-bio", "N-400, filed to biometrics", "n400_filed", "n400_biometrics", "side", every=True),
    _s("n400-interview", "N-400, filed to the interview", "n400_filed", "n400_interview", "side", every=True),
    _s("n400-approved", "N-400, filed to approved", "n400_filed", "n400_approved", "side", every=True),
    _s("n400-denied", "N-400, filed to denied", "n400_filed", "n400_denied", "side", every=True),
    _s("i821", "TPS on Form I-821, filed to approved", "i821_filed", "i821_approved", "side"),
    _s("i821-first", "TPS on Form I-821, a first time, filed to approved", "i821_filed", "i821_approved", "side", round=("i821_round", "first")),
    _s("i821-renewal", "TPS on Form I-821, a re-registration, filed to approved", "i821_filed", "i821_approved", "side",
       round=("i821_round", "renewal")),
    _s("i821-bio", "TPS on Form I-821, filed to biometrics", "i821_filed", "i821_biometrics", "side"),
    _s("i821-rfe", "TPS on Form I-821, filed to a request for evidence", "i821_filed", "i821_rfe", "side"),
    _s("i821-denied", "TPS on Form I-821, filed to denied", "i821_filed", "i821_denied", "side"),
    _s("i821d-bio", "DACA on Form I-821D, filed to biometrics", "i821d_filed", "i821d_biometrics", "side"),
    # Any request: a post gives the two days without saying whether it was a first request or a renewal.
    _s("i821d", "DACA on Form I-821D, filed to approved", "i821d_filed", "i821d_approved", "side"),
    _s("i821d-first", "DACA on Form I-821D, a first request, filed to approved", "i821d_filed", "i821d_approved", "side",
       round=("i821d_round", "first")),
    _s("i821d-renewal", "DACA on Form I-821D, a renewal, filed to approved", "i821d_filed", "i821d_approved", "side",
       round=("i821d_round", "renewal")),
    # Its I-765 goes in with it, so the permit's wait starts the same day. USCIS isn't processing first requests.
    _s("i821d-ead", "DACA on Form I-821D, a renewal, filed to the work permit", "i821d_filed", "i821d_ead", "side",
       round=("i821d_round", "renewal")),
    _s("i821d-rfe", "DACA on Form I-821D, filed to a request for evidence", "i821d_filed", "i821d_rfe", "side"),
    _s("i821d-denied", "DACA on Form I-821D, filed to denied", "i821d_filed", "i821d_denied", "side"),
    _s("i730", "I-730 for an asylee's spouse or child, filed to approved", "i730_filed", "i730_approved", "side"),
    _s("wage-redetermination", "Prevailing wage redetermination, asked to answered", "wage_redetermination_asked",
       "wage_redetermination_answered", "side"),
    _s("wage-director", "Center Director review of a prevailing wage, asked to answered", "wage_director_asked",
       "wage_director_answered", "side"),
    _s("wage-balca", "BALCA review of a prevailing wage, asked to answered", "wage_balca_asked", "wage_balca_answered", "side"),
    _s("perm-audit-answer", "PERM audit letter to its answer", "perm_audit", "perm_audit_answered", "side"),
    _s("perm-audit-decision", "PERM audit answered to DOL's decision", "perm_audit_answered", "perm_audit_decided", "side"),
    _s("perm-reconsideration", "Reconsideration of a PERM denial, asked to answered", "perm_reconsideration_asked",
       "perm_reconsideration_answered", "side"),
    _s("perm-appeal", "BALCA appeal of a PERM denial, asked to answered", "perm_appeal_asked", "perm_appeal_answered", "side"),
)


def _other_form_steps() -> tuple:
    """Every other USCIS form's figures, from timelines shared on their own (scripts/data/other_forms.json): a step for
    each day the form asks, over everyone. An I-129's and an I-539's approval is apart by visa class, and an I-129's by
    premium, since each runs on its own clock."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "other_forms.json")) as f:
        doc = json.load(f)
    out = []
    for form in doc["forms"]:
        fid, name, own = form["id"], form["form"], {"form_code": form["id"]}
        step = lambda sid, label, to, *kind, **only: _s(sid, label, "form_filed", to, "side", *kind, every=True,  # noqa: E731,B023
                                                        only={**own, **only}, premium_field="form_premium", premium_since=None)
        if "classes" in form:
            for c in (c for c in doc["classes"][form["classes"]] if "as" not in c):
                for kind in (("premium", "regular") if form.get("premiumApart") else (None,)):
                    tail = f"-{kind}" if kind else ""
                    out.append(step(f"own-{fid}-{c['id']}{tail}", f"{name} for {c['label']}, filed to approved{', ' + kind if kind else ''}",
                                    "form_approved", *((kind,) if kind else ()), form_class=c["id"]))
        elif "approvedStep" not in form:
            out.append(step(f"own-{fid}", f"{name}, filed to approved", "form_approved"))
        for day in form["dates"]:
            if said := doc["dayFigures"].get(day):
                asked = step(f"own-{fid}-{said['id']}", f"{name}, filed to {said['words']}", f"form_{said['field']}")
                if fid == "i129f" and said["field"] == "rfe":  # the I-129F's own days, which posts give too
                    asked = {**asked, "from": "i129f_filed", "to": "i129f_rfe", "only": {}}
                out.append(asked)
                if said["field"] == "rfe" and fid != "i129f":  # posts give the I-129F's own days (SIDE_STEPS)
                    out.append({**asked, "id": f"own-{fid}-rfe-answer", "label": f"{name} RFE issued to answered",
                                "from": "form_rfe", "to": "form_rfe_answered"})
    return tuple(out)


OTHER_FORM_STEPS = _other_form_steps()
SIDE_STEPS = (
    _s("rfe-answer", "I-140 RFE issued to answered", "i140_rfe_issued", "i140_rfe_answered", "side"),
    # The decision after an RFE is its own form's approval: a denial after the answer never counts.
    _s("rfe-decision", "I-140 RFE answered to approved", "i140_rfe_answered", "i140_decided", "side"),
    _s("i485-rfe-answer", "I-485 RFE issued to answered", "i485_rfe_issued", "i485_rfe_answered", "side"),
    _s("i485-rfe-decision", "I-485 RFE answered to approved", "i485_rfe_answered", "i485_decided", "side"),
    # The job offer's own filing beside a pending I-485, approved on its own (kept apart from the I-485's approval).
    _s("i485j", "I-485 Supplement J (I-485J), filed to approved", "i485j_filed", "i485j_approved", "side"),
    _s("h4-i539", "H-4 extension, filed to approved", "h4_filed", "h4_approved", "side"),
    # USCIS posts the two ways in as separate times, so a work permit that doesn't say how it went in counts in neither.
    _s("h4-ead-together", "H-4 work permit filed with the I-539, filed to approved", "h4_ead_filed", "h4_ead_approved",
       "side", route="with-i539"),
    _s("h4-ead-alone", "H-4 work permit filed on its own, filed to approved", "h4_ead_filed", "h4_ead_approved", "side",
       route="alone"),
    # Every other I-539 by its kind. Premium covers a change to student or exchange status alone (8 CFR 106.4), so only
    # that kind is split.
    _s("i539-visitor", "Visitor (B-1 or B-2) extension on Form I-539, filed to approved", "i539_filed", "i539_approved",
       "side", i539="visitor"),
    _s("i539-l2", "L-2 extension or change on Form I-539, filed to approved", "i539_filed", "i539_approved", "side", i539="l2"),
    _s("i539-student-premium", "Change to student status on Form I-539, filed to approved, premium", "i539_filed",
       "i539_approved", "side", "premium", i539="student", premium_field="i539_premium", premium_since=None),
    _s("i539-student-regular", "Change to student status on Form I-539, filed to approved, regular", "i539_filed",
       "i539_approved", "side", "regular", i539="student", premium_field="i539_premium", premium_since=None,
       infer_regular="paper", note=PAPER_REGULAR_NOTE),
    # A student's work permits on Form I-765, (c)(3): OPT after the degree and the STEM OPT extension.
    _s("opt-premium", "OPT work permit, filed to approved, premium", "opt_filed", "opt_approved", "side", "premium",
       premium_field="opt_premium", premium_since=None),
    _s("opt-regular", "OPT work permit, filed to approved, regular", "opt_filed", "opt_approved", "side", "regular",
       premium_field="opt_premium", premium_since=None, infer_regular="paper", note=PAPER_REGULAR_NOTE),
    _s("opt-card", "OPT work permit approved to the card in hand", "opt_approved", "opt_card", "side"),
    _s("stem-premium", "STEM OPT work permit, filed to approved, premium", "stem_filed", "stem_approved", "side", "premium",
       premium_field="stem_premium", premium_since=None),
    _s("stem-regular", "STEM OPT work permit, filed to approved, regular", "stem_filed", "stem_approved", "side", "regular",
       premium_field="stem_premium", premium_since=None, infer_regular="paper", note=PAPER_REGULAR_NOTE),
    _s("stem-card", "STEM OPT work permit approved to the card in hand", "stem_approved", "stem_card", "side"),
    # From timelines shared here (MORE_PAPERS_OPEN in convex/lib/communityTimeline.ts).
    _s("i140-noid", "I-140 filed to a notice of intent to deny (NOID)", "i140_receipt", "i140_noid_issued", "side"),
    _s("i485-noid", "I-485 filed to a notice of intent to deny (NOID)", "i485_receipt", "i485_noid_issued", "side"),
    _s("card-made", "Green card approved to the card being made", "i485_decided", "card_made", "side"),
    _s("card-made-mail", "Green card made to the card in the mail", "card_made", "card", "side"),
    *(_s(f"{f}-rfe-answer", f"{name} RFE issued to answered", f"{f}_rfe_issued" if f != "i129f" else "i129f_rfe",
         f"{f}_rfe_answered", "side")
      for f, name in (("i765", "Work permit (I-765)"), ("n400", "N-400"), ("i129f", "I-129F"))),
    _s("i130-rfe-answer", "I-130 RFE issued to answered", "i130_rfe_issued", "i130_rfe_answered", "side"),
    # A K-1 is neither an employment case nor a family one, so its petition counts from whichever case holds it.
    _s("i129f", "I-129F for a fiancé(e), filed to approved", "i129f_filed", "i129f_approved", "side", every=True),
    _s("o1-premium", "O-1 petition, filed to approved, premium", "o1_filed", "o1_approved", "side", "premium",
       premium_field="o1_premium", premium_since=None),
    _s("o1-regular", "O-1 petition, filed to approved, regular", "o1_filed", "o1_approved", "side", "regular",
       premium_field="o1_premium", premium_since=None),
    _s("i751", "I-751, filed to approved", "i751_filed", "i751_approved", "side", every=True),
    _s("n400", "N-400, filed to the oath", "n400_filed", "n400_oath", "side", every=True),
    *STATUS_STEPS,
    *SAVED_STEPS,
    # The filing window by category, for the reports that name one (the step itself counts every report).
    _s("cert-to-i140-eb2", "PERM certified to I-140 filed, EB-2", "perm_decided", "i140_receipt", "side", categories=("EB-2",)),
    _s("cert-to-i140-eb3", "PERM certified to I-140 filed, EB-3", "perm_decided", "i140_receipt", "side", categories=("EB-3", "EB-3 EW")),
    # How long a denial took, apart from every approval's figure (`denied` counts only a decision reported as denied).
    # The I-140's is the NIW's alone: most denials people report are NIWs, whose premium clock is its own.
    _s("i140-denied-niw", "I-140 filed to denied, NIW", "i140_receipt", "i140_decided", "side", categories=("EB-2 NIW",),
       denied=True, note="NIWs with and without premium together, counted from the filing."),
    _s("i485-denied", "I-485 filed to denied", "i485_receipt", "i485_decided", "side", denied=True),
)
# The interview some relatives get on the I-130 itself, from timelines shared here (I130_INTERVIEW_OPEN).
I130_INTERVIEW = _s("i130-interview", "I-130 filed to its interview", "i130_receipt", "i130_interview", "side")
# How much notice a consulate gives of its interview, from every source that gives the letter's day, then what comes after
# the interview, from timelines shared here (CONSULATE_STEPS_OPEN).
CONSULATE_STEPS = (
    _s("consular-notice", "Consulate interview letter to the interview", "consular_scheduled", "consular_interview", "side",
       told=True),
    _s("hold-visa", "221(g) to visa issued", "consular_admin_processing", "visa_issued", "side"),
    _s("hold-documents-visa", "Documents sent for a 221(g) to visa issued", "consular_documents_sent", "visa_issued", "side"),
    _s("visa-passport", "Visa issued to passport back", "visa_issued", "passport_returned", "side"),
)
SIDE_STEPS = (*SIDE_STEPS, I130_INTERVIEW, *CONSULATE_STEPS, *OTHER_FORM_STEPS)
# Figures named only once they have enough cases: never as "too few", and in no search row or reader's own time frame.
QUIET_SIDE = (*STATUS_STEPS, *SAVED_STEPS, I130_INTERVIEW, *CONSULATE_STEPS, *OTHER_FORM_STEPS)
PLACED_SIDE = tuple(s for s in SIDE_STEPS if s not in QUIET_SIDE)
# The steps an office's own summary carries (the I-485's), and a consulate's (its own two).
OFFICE_STEPS = tuple(x["id"] for x in STEPS if x["group"] == "i485" or x["id"] in ("i485-rfe-answer", "i485-rfe-decision", "i485j"))
POST_STEPS = tuple(x["id"] for x in STEPS if x["group"] == "consular")
# The I-140 on its own, for an office's page and each service center's: filed to approved, one kind of premium and one
# kind of petition a row, never one blended median (the NIW's premium clock is 45 business days, a PERM-based case's 15).
# `premium_is` is the report's own word for how premium was asked. A report with premium added later is timed from the
# filing, its label saying so, since most don't say the day it was added.
def _center_steps() -> tuple:
    out = []
    for kind, cats, who in (("perm", PERM_BASED_I140, "PERM-based EB-2 and EB-3"), ("niw", ("EB-2 NIW",), "NIW")):
        for tag, value, words in (("with", "with filing", "premium filed with it"), ("after", "after filing", "premium added later"),
                                  ("yes", "yes", "premium, not said when")):
            out.append(_s(f"i140-{tag}-{kind}", f"I-140 filed to approved, {words}, {who}", "i140_receipt", "i140_decided",
                          "i140", premium_is=value, categories=cats,
                          note="Counted from the filing, so it includes the time before premium was asked for." if tag == "after" else None))
        out.append(_s(f"i140-none-{kind}", f"I-140 filed to approved, without premium, {who}", "i140_receipt", "i140_decided",
                      "i140", "regular", categories=cats, infer_regular=True if kind == "perm" else None))
    return tuple(out)


CENTER_STEPS = _center_steps()
# The service centers a report can name for its I-140 (build_reported_cases.CENTERS_BY_NAME, VisaStats' tracker).
CENTERS = ("NSC", "TSC")

# A step that ends in a decision counts only an approval, unless it's a denial's own (`denied`).
APPROVAL = {"i485_decided": "i485_decision", "i140_decided": "i140_decision", "perm_decided": "perm_decision",
            "i130_decided": "i130_decision", "h1b_decided": "h1b_decision"}

# The board's stages and labels (convex/lib/communityTimeline.ts WAITING_STAGES), plus the consulate's.
STAGES = (
    ("pwd", "Wage request or recruitment"),
    ("perm", "PERM pending"),
    ("certified", "PERM certified, I-140 not filed"),
    ("i140", "I-140 pending"),
    ("approved", "I-140 approved, waiting on the bulletin"),
    ("i485", "I-485 pending"),
    ("consular", "At the NVC or the consulate"),
    ("done", "Green card received"),
)
CATEGORY_LABELS = {"EB-1": "EB-1", "EB-1A": "EB-1", "EB-1B": "EB-1", "EB-1C": "EB-1", "EB-2": "EB-2", "EB-2 NIW": "EB-2 with a national interest waiver",
                   "EB-3": "EB-3", "EB-3 EW": "EB-3 other workers", "Family": "Family"}
# A family case's own category (lib_reported_cases.FAMILY_LINES), where its source said it: each preference has its own
# line in the bulletin, and an immediate relative waits on none.
FAMILY_LINE_LABELS = {"IR": "Immediate relative", "F1": "F1", "F2A": "F2A", "F2B": "F2B", "F3": "F3", "F4": "F4"}
COUNTRY_LABELS = {"row": "Rest of world", "rest of world": "Rest of world", "india": "India", "china": "China (mainland born)",
                  "mexico": "Mexico", "philippines": "Philippines",
                  # The other ways sources write the four with their own line, so none falls into Rest of world.
                  "in": "India", "ind": "India", "indian": "India",
                  "cn": "China (mainland born)", "prc": "China (mainland born)", "mainland china": "China (mainland born)",
                  "china mainland": "China (mainland born)", "china (mainland)": "China (mainland born)",
                  "china (mainland born)": "China (mainland born)", "chinese": "China (mainland born)",
                  "mx": "Mexico", "mexican": "Mexico", "ph": "Philippines", "phl": "Philippines", "filipino": "Philippines"}
MIN_CELL = 5         # a category and country line shows from this many people (the board's WAITING_MIN_CELL)

I140_CATEGORIES = ("EB-2 NIW", "EB-1A", "EB-1B", "EB-1C", "EB-1", "EB-2", "EB-3", "EB-3 EW")
# EB-1's three kinds of petition, told apart because their waits differ (the EB-1C's premium clock is 45 business days,
# the other two's 15).
EB1_KINDS = ("EB-1A", "EB-1B", "EB-1C")
# Every kind told apart in the I-140 table, and the category its cases count with while it has too few of its own.
THIN_KINDS = {**{k: "EB-1" for k in EB1_KINDS}, "EB-3 EW": "EB-3"}
# A petition people file for themselves: its priority date is the day its I-140 was filed.
SELF_PETITIONS = ("EB-2 NIW", "EB-1A")
# Whether an RFE or a NOID came is told both ways by the sources that ask it of everyone. A post says so only when one
# came: counted with the rest, a kind nobody but posts reported read "100% got an RFE".
RFE_ASKED = frozenset({"visastats"})
I140_PREMIUMS = ("with filing", "after filing", "yes", "none", "not given")


def _day(v) -> dt.date | None:
    if not v:
        return None
    try:
        return dt.date.fromisoformat(str(v)[:10])
    except ValueError:
        return None


def _approved(c: dict, end: str) -> bool:
    field = APPROVAL.get(end)
    if field is None:
        return True
    return c.get(field) in (None, "approved")


def _premium(c: dict, field: str = "premium", since: str | None = "i140_premium_on") -> str | None:
    """'premium' when the clock ran premium, 'regular' when there was none, None when it can't be told: premium added
    later starts its own clock, so it counts only when the report gives the day it was asked for (`since`; a petition
    with no such day never counts an upgrade)."""
    p = c.get(field)
    if p in ("yes", "with filing") or (p == "after filing" and since and _day(c.get(since))):
        return "premium"
    return "regular" if p == "none" else None


# A month-only end counts as the month's 15th on a span this long or longer, where half a month is a small share of
# the wait (at most about 12%); a shorter step needs both days. Most Reddit reports and every consulate report's NVC
# month give a month only, and were dropped from every figure until Nov 20 2026.
MONTH_SPAN_MIN = 120


def _when(v) -> tuple[dt.date | None, bool]:
    """A field's day, and whether it was a month only (then the 15th)."""
    d = _day(v)
    if d:
        return d, False
    if isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}", v):
        try:
            return dt.date(int(v[:4]), int(v[5:7]), 15), True
        except ValueError:
            return None, False
    return None, False


def _inferred_regular(c: dict) -> bool:
    """A PERM-based I-140 that doesn't say premium but took longer than premium allows, with no evidence request (which
    restarts premium's clock): it can only have run regular from filing."""
    if c.get("premium") not in (None, "", "not given") or c.get("i140_rfe") in ("rfe", "noid") or c.get("i140_rfe_issued"):
        return False
    start, end = _day(c.get("i140_receipt")), _day(c.get("i140_decided"))
    return bool(start and end and (end - start).days > INFERRED_REGULAR_DAYS)


def _inferred_regular_h1b(c: dict) -> bool:
    """An H-1B that doesn't say premium but took longer than premium allows (15 business days), with no evidence request:
    it can only have run regular."""
    if c.get("h1b_premium") not in (None, "", "not given") or c.get("h1b_rfe_issued"):
        return False
    start, end = _day(c.get("h1b_filed")), _day(c.get("h1b_decided"))
    return bool(start and end and (end - start).days > INFERRED_REGULAR_DAYS)


def _inferred_regular_paper(c: dict, step: dict) -> bool:
    """An OPT work permit or a change to student status that doesn't say premium but took longer than premium's 30
    business days allow: it can only have run regular."""
    if c.get(step["premium_field"]) not in (None, "", "not given"):
        return False
    start, end = _day(c.get(step["from"])), _day(c.get(step["to"]))
    return bool(start and end and (end - start).days > INFERRED_REGULAR_30_DAYS)


INFER_REGULAR = {True: lambda c, _s: _inferred_regular(c), "h1b": lambda c, _s: _inferred_regular_h1b(c),
                 "paper": _inferred_regular_paper}


# A renewal's work permit beside a first filing: which card the day belongs to can't be told, so the first-permit
# figures leave the case out.
FIRST_PERMIT_ROUND = {("i485_receipt", "ead"): "ead_round", ("h4_ead_filed", "h4_ead_approved"): "h4_ead_round"}


def chosen(c: dict, step: dict, today: dt.date | None = None) -> bool:
    """Whether a case is one of the step's own: its category, kind of premium, round and the rest. The figure over the
    finished (spans) and the count of those still waiting (starts) both ask this, so they're about the same people. An
    open case's wait so far (up to `today`) stands in for its end when premium has to be told from the length."""
    cats = step.get("categories")
    if cats and c.get("category") not in cats:
        return False
    prem = step["premium"]
    if prem and _premium(c, step.get("premium_field", "premium"), step.get("premium_since", "i140_premium_on")) != prem:
        infer = INFER_REGULAR.get(step.get("infer_regular"))
        sofar = c if c.get(step["to"]) or not today else {**c, step["to"]: today.isoformat()}
        if not (prem == "regular" and infer and infer(sofar, step)):
            return False
    if step.get("employment") and not str(c.get("category") or "").upper().startswith("EB"):
        return False
    route = step.get("route")
    if route and c.get("h4_ead_route") != route:
        return False
    said_round = FIRST_PERMIT_ROUND.get((step["from"], step["to"]))
    if said_round and c.get(said_round) == "renewal":
        return False
    if step.get("premium_is") and c.get("premium") != step["premium_is"]:
        return False
    if step.get("round") and c.get(step["round"][0]) != step["round"][1]:
        return False
    if any(c.get(k) != v for k, v in step.get("only", {}).items()):
        return False
    if step.get("i539") and c.get("i539_kind") != step["i539"]:
        return False
    # Reused or waived biometrics are no appointment: a day another source typed for them is not a wait.
    return not (step["to"] == "biometrics" and c.get("biometrics_how"))


def began_on(c: dict, step: dict) -> tuple[dt.date | None, bool]:
    """The day the step began for a case, and whether it was a month only."""
    # How much notice people get (`told`) also reads the day a timeline's author gave, which no other figure may.
    start, rough = _when(c.get(step["from"]) or (c.get("interview_told") if step.get("told") else None))
    later = _day(c.get(step["from_first"])) if step.get("from_first") else None
    return (later, rough) if start and later and later > start else (start, rough)


def spans(cases: list[dict], step: dict) -> list[tuple[dt.date, int]]:
    """(the day the step finished, its days) for every case that holds both ends: one value a case."""
    out = []
    to = step["to"]
    for c in cases:
        # Most cases never reached this step, and nothing below counts one without its end day: the cheapest test first.
        if not c.get(to) or not chosen(c, step):
            continue
        (start, rough_start), (end, rough_end) = began_on(c, step), _when(c.get(to))
        if not start or not end or not (c.get(APPROVAL[to]) == "denied" if step.get("denied") else _approved(c, to)):
            continue
        d = (end - start).days
        if (rough_start or rough_end) and d < MONTH_SPAN_MIN:
            continue
        if 0 <= d <= step.get("max_days", MAX_DAYS):
            out.append((end, d))
    return out


# A step ending in something that never happens to most people: nobody is "waiting" for it, so no count of who is.
OPTIONAL_ENDS = frozenset({
    "perm_audit", "perm_rfi", "transfer", "i140_noid_issued", "i485_noid_issued", "i130_interview", "form_rfe",
    "form_denied", "form_interview", "i821_rfe", "i821d_rfe", "i821_denied", "i821d_denied", "i751_denied", "n400_denied",
})
# A later day on the same road that shows a step's end has passed, when its own day was never reported.
_AFTER_I485 = ("i485_decided", "card_made", "card")
_AFTER_CONSULAR = ("visa_issued", "passport_returned", "us_entry")
PROVED_BY = {
    "pwd_issued": ("perm_filed", "perm_decided", "i140_receipt"),
    "perm_filed": ("perm_decided", "i140_receipt"),
    "perm_decided": ("i140_receipt", "i140_decided", *_AFTER_I485),
    "i140_receipt": ("i140_decided", *_AFTER_I485),
    "i140_decided": (*_AFTER_I485, *_AFTER_CONSULAR),
    "i140_rfe_answered": ("i140_decided",),
    "i485_rfe_answered": _AFTER_I485,
    "i130_decided": ("nvc_case", "nvc_complete", "consular_interview", "i485_decided", *_AFTER_CONSULAR),
    "biometrics": ("interview_scheduled", "interview", *_AFTER_I485),
    "ead": _AFTER_I485,
    "ap": _AFTER_I485,
    "interview_scheduled": ("interview", *_AFTER_I485),
    "interview": _AFTER_I485,
    "i485_decided": ("card_made", "card"),
    "card_made": ("card",),
    "nvc_welcome": ("nvc_fees_paid", "ds260_submitted", "nvc_complete", "consular_scheduled", "consular_interview",
                    *_AFTER_CONSULAR),
    "nvc_complete": ("consular_scheduled", "consular_interview", *_AFTER_CONSULAR),
    "consular_interview": ("consular_admin_processing", *_AFTER_CONSULAR),
    "visa_issued": ("passport_returned", "us_entry"),
    "passport_returned": ("us_entry",),
    "n400_biometrics": ("n400_interview", "n400_approved", "n400_denied", "n400_oath"),
    "n400_interview": ("n400_approved", "n400_denied", "n400_oath"),
    "n400_approved": ("n400_denied", "n400_oath"),
    "i751_biometrics": ("i751_interview", "i751_approved", "i751_denied"),
    "i751_interview": ("i751_approved", "i751_denied"),
    "i751_approved": ("i751_denied",),
    "i821_biometrics": ("i821_approved", "i821_denied"),
    "i821_approved": ("i821_denied",),
    "i821d_biometrics": ("i821d_approved", "i821d_denied"),
    "i821d_approved": ("i821d_denied",),
    "form_biometrics": ("form_approved", "form_denied"),
    "form_approved": ("form_denied",),
}
# A refusal of the case itself, by any of these, ends the wait for every later step of it.
CASE_DECISIONS = ("perm_decision", "i140_decision", "i485_decision")


def outcome_so_far(c: dict, step: dict) -> str | None:
    """"done" when the case reports the step's end (the day, a decision, or a later day of the same road), "open" when
    nothing does, None when it ended another way (denied or withdrawn), so nobody is waiting and nobody finished."""
    to = step["to"]
    decision = c.get(APPROVAL[to]) if to in APPROVAL else None
    refused = decision in ("denied", "withdrawn") or any(c.get(f) in ("denied", "withdrawn") for f in CASE_DECISIONS) \
        or (to in _AFTER_CONSULAR + ("consular_interview",) and c.get("consular_outcome") == "refused")
    # "i751_denied" after "i751_approved" and the like: a denial that stands proves no approval.
    proofs = [f for f in PROVED_BY.get(to, ()) if c.get(f)]
    if refused or any(f.endswith("_denied") for f in proofs):
        return None
    return "done" if c.get(to) or proofs or decision == "approved" else "open"


def starts(cases: list[dict], step: dict, today: dt.date) -> list[tuple[dt.date, int, bool]]:
    """(the day it began, the days since, whether its end is reported) for every case of the step's own that began it
    and hasn't ended some other way. None for a step that ends in something most people never get (OPTIONAL_ENDS)."""
    a, to = step["from"], step["to"]
    if step.get("denied") or to in OPTIONAL_ENDS:
        return []
    out = []
    for c in cases:
        if not chosen(c, step, today) or (a in APPROVAL and not _approved(c, a)):
            continue
        start, rough = began_on(c, step)
        if not start:
            continue
        sofar = (today - start).days
        if not 0 <= sofar <= step.get("max_days", MAX_DAYS) or (rough and sofar < MONTH_SPAN_MIN):
            continue
        outcome = outcome_so_far(c, step)
        if outcome:
            out.append((start, sofar, outcome == "done"))
    return out


def _quartiles(xs: list[int]) -> tuple[int, int, int]:
    s = sorted(xs)
    q = statistics.quantiles(s, n=4, method="inclusive") if len(s) > 1 else [s[0], s[0], s[0]]
    return round(q[0]), round(statistics.median(s)), round(q[2])


def _average(xs: list[int]) -> dict:
    """The average beside the median, and the days nine in ten were done within: the smallest number of days that at
    least 90% of the cases took or less, so the sentence is true of the cases it counts. None under ten cases."""
    s = sorted(xs)
    return {"mean": round(statistics.fmean(s)), "p90": s[-(-9 * len(s) // 10) - 1] if len(s) >= NINE_IN_TEN_FLOOR else None}


def _beside(xs: list[int]) -> dict:
    """The average and the nine in ten for a figure that only had a median: from the floor for a new figure
    (lib_floors). Under it, nothing, so the median stands alone."""
    return _average(xs) if len(xs) >= MEDIAN_MIN else {}


#: "Did anyone get it within 2 months?": the marks people ask about, in months, each with the most days it can hold.
WITHIN = ((1, 31), (2, 62), (3, 92), (6, 184), (12, 366))


def within(vals: list[int]) -> list[list[int]]:
    """How many of a figure's cases took each mark's months or less: [[months, count], ...]. A calendar month runs 28
    to 31 days, so a mark takes the longest its months can be and a case at the line counts as inside it."""
    return [[months, sum(1 for d in vals if d <= most)] for months, most in WITHIN]


#: A histogram's bucket widths, in days: round numbers a reader counts in (a week, a month, a quarter, a year).
BIN_WIDTHS = (7, 14, 30, 60, 90, 180, 365)
#: The most buckets before the long tail's own.
BINS_MAX = 12


def histogram(vals: list[int]) -> dict:
    """People's days in round buckets for a bar chart: the narrowest width that covers nine in ten of them in BINS_MAX
    buckets, and one more bucket for the long tail (from `top` days on), so every case is counted once."""
    s = sorted(vals)
    hi = s[int(0.9 * (len(s) - 1))] + 1
    width = next((w for w in BIN_WIDTHS if -(-hi // w) <= BINS_MAX), BIN_WIDTHS[-1])
    n = max(1, -(-hi // width))
    counts = [0] * (n + 1)
    for d in s:
        counts[min(d // width, n)] += 1
    return {"width": width, "top": n * width, "counts": counts}


def _month_key(d: dt.date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def months_back(today: dt.date, n: int = MONTHS) -> list[str]:
    """The last n months, oldest first, this month last."""
    y, m = today.year, today.month
    out = []
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    return out[::-1]


def fives(more: list) -> list:
    """What cases nobody listed add to one published count: whole groups of FLOOR, the first ones first, or nothing. Asked
    for each count on its own (a window, a month, a step), so no count shown, and no difference between two of them, is
    ever fewer than FLOOR of these people."""
    return more[:whole_fives(len(more))]


def whole_fives(n: int) -> int:
    """A count of cases the search doesn't list, as it joins a published one: 0, 5, 10 and so on."""
    return n // FLOOR * FLOOR


#: On a case made of a post about TPS or DACA (lib_protection_posts.counted): where it was posted.
POSTED_FROM = "posted_from"


def joined_values(shown: list, own: list, posted: dict, keep) -> list:
    """The values of the rows (day, value) whose day passes `keep`: the listed ones one by one, every other joined by
    whole fives. Posts join only once the site's own cases, or one place's posts, are enough alone."""
    site = [v for day, v in shown if keep(day)]
    hidden = [x for x in own if keep(x[0])]
    from_posts = [(source, x) for source, group in posted.items() for x in group if keep(x[0])]
    of = [(None, v) for v in site] + [(None, x) for x in hidden] + from_posts
    if _one_source_enough(of, lambda r: r[0], lambda group: len(group) >= FLOOR):
        hidden += [x for _, x in from_posts]
    return site + [v for _, v in fives(sorted(hidden))]


def step_figure(cases: list[dict], step: dict, today: dt.date, quiet: list[dict] | None = None) -> dict:
    """One step's figure: its window, count, quartiles, the 6 months before for a direction, and the line by month.
    `quiet` are cases the search doesn't list, joined by fives in each window and each month, so a count under FLOOR is
    the listed cases' alone."""
    by_source: dict[str | None, list[dict]] = {}  # a post's cases by where it was posted; None is every other case
    for c in quiet or []:
        by_source.setdefault(c.get(POSTED_FROM), []).append(c)

    def split(rows_of) -> tuple[list, list, dict]:
        """(the listed cases' rows, the unlisted site cases' rows, the posted ones by place), each row (day, value)."""
        more = {source: rows_of(group) for source, group in by_source.items()}
        return rows_of(cases), more.pop(None, []), more

    finished = split(lambda group: [(e, d) for e, d in spans(group, step) if e <= today])

    def held(keep, of=finished) -> list:
        return joined_values(*of, keep)

    recent = held(lambda e: (today - e).days < RECENT_DAYS)
    wide = held(lambda e: (today - e).days < WIDE_DAYS)
    if len(recent) >= PREFER:
        window, vals = RECENT_DAYS, recent
    elif len(wide) >= FLOOR:
        window, vals = WIDE_DAYS, wide
    else:
        window, vals = None, []
    fig = {"id": step["id"], "label": step["label"], "group": step["group"], "verified": step["verified"],
           "note": step.get("note"),
           "n": len(vals) if window else len(wide),
           "windowDays": window, "median": None, "p25": None, "p75": None, "before": None, "allTime": len(held(lambda e: True))}
    fig["bins"] = histogram(vals) if window else None
    fig["within"] = within(vals) if window else None
    if window:
        fig["p25"], fig["median"], fig["p75"] = _quartiles(vals)
        fig.update(_average(vals))
    # The direction: the last 6 months against the 6 before, each with PREFER cases.
    before = held(lambda e: RECENT_DAYS <= (today - e).days < 2 * RECENT_DAYS)
    if len(recent) >= PREFER and len(before) >= PREFER:
        fig["before"] = {"median": round(statistics.median(before)), "n": len(before)}
    fig.update(still_waiting(split(lambda group: starts(group, step, today)), today, window, fig["p75"]))
    by_month = {k: held(lambda e: _month_key(e) == k) for k in months_back(today)}  # noqa: B023
    fig["months"] = [
        {"month": k, "n": len(days), "median": round(statistics.median(days)) if len(days) >= FLOOR else None}
        for k, days in by_month.items()
    ]
    return fig


def lookback_days(window: int | None, p75: int | None) -> int:
    """How far back a start still counts beside a figure: the figure's window and then its own long wait, so someone who
    has waited longer than it can be counted."""
    return (window or WIDE_DAYS) + (p75 or 0)


def still_waiting(started: tuple, today: dt.date, window: int | None, p75: int | None) -> dict:
    """Who isn't in a figure, from `starts`' rows: {"open": began the step and report no end, "openLonger": of those,
    waiting longer than `p75`, "doneShare": {"of", "done"} for the starts of 6 to 18 months ago}. A count under FLOOR
    is None, never a small number."""
    shown, own, posted = started
    rows = lambda pick: ([(day, sofar) for day, sofar, done in part if pick(sofar, done)]  # noqa: E731
                         for part in (shown, own))
    def count(pick, keep) -> int:
        site, hidden = rows(pick)
        theirs = {k: [(day, sofar) for day, sofar, done in part if pick(sofar, done)] for k, part in posted.items()}
        return len(joined_values(site, hidden, theirs, keep))
    said = lambda n: n if n >= FLOOR else None  # noqa: E731
    back = lookback_days(window, p75)
    recent = lambda day: (today - day).days < back  # noqa: E731
    waiting_now = said(count(lambda _sofar, done: not done, recent))
    longer = None if p75 is None else said(count(lambda sofar, done: not done and sofar > p75, recent))
    least, most = DONE_SHARE_DAYS
    aged = lambda day: least <= (today - day).days <= most  # noqa: E731
    of, done = count(lambda _sofar, _done: True, aged), count(lambda _sofar, done: done, aged)
    share = {"of": of, "done": done} if of >= DONE_SHARE_FLOOR and done >= FLOOR else None
    return {"open": waiting_now, "openLonger": longer, "doneShare": share}


def most_at(cases: list[dict], step: dict, today: dt.date, window: int | None, quiet: list[dict] = ()) -> dict | None:
    """The one consulate holding more than half of a figure's cases, and how many: {"post": slug, "n": count}, or None.
    A figure over every consulate that is mostly one consulate's says so, because one consulate's wait is its own (Dec
    14 2026: 55 of the 57 cases behind every consulate's NVC-to-interview median of 425 days were at Ciudad Juarez,
    spouses of US citizens from one community sheet; the other consulates' reports put that step near 83 days)."""
    if not window:
        return None
    def counted(group: list[dict], more: list[dict]) -> int:
        inside = lambda rows: sum(1 for e, _ in spans(rows, step) if e <= today and (today - e).days < window)  # noqa: E731
        return inside(group) + whole_fives(inside(more))
    here, hidden = by_place(cases, "post"), by_place(quiet, "post")
    if not here and not hidden:
        return None
    total = counted(cases, list(quiet))
    post, n = max(((p, counted(here.get(p, []), hidden.get(p, []))) for p in sorted(set(here) | set(hidden))), key=lambda x: x[1])
    return {"post": post, "n": n} if total and n * 2 > total else None


def stage(c: dict) -> str:
    """The furthest step a case reports (the board's waitingStage, with the consulate's own stage)."""
    if c.get("visa_issued") or c.get("passport_returned") or c.get("us_entry") or c.get("card") or c.get("card_made") or (c.get("i485_decided") and c.get("i485_decision") in (None, "approved")):
        return "done"
    if c.get("nvc_case") or c.get("nvc_complete") or c.get("consular_scheduled") or c.get("consular_interview") or c.get("consular_admin_processing") or c.get("post"):
        return "consular"
    if any(c.get(f) for f in ("i485_receipt", "biometrics", "ead", "ap", "transfer", "interview_scheduled", "interview", "i485_noid_issued")):
        return "i485"
    if c.get("i140_decided") and c.get("i140_decision") in (None, "approved"):
        return "approved"
    if c.get("i140_receipt"):
        return "i140"
    if c.get("perm_decided") and c.get("perm_decision") in (None, "approved"):
        return "certified"
    if c.get("perm_filed"):
        return "perm"
    # Before PERM: the wage request, then recruitment under its wage, until PERM is filed.
    if c.get("pwd_filed") or c.get("pwd_issued"):
        return "pwd"
    return ""


# What a source writes for "no country": never a country.
NO_COUNTRY = {"", "n/a", "na", "-", "--", "?", "unknown", "none", "not given", "not said", "other", "tbd"}


def _country(v) -> str | None:
    """The bulletin line a country is charged to: its own for the four with one, Rest of world for every other
    country (Nov 20 2026: Canada, Nigeria and Iran counted as no country), None for a placeholder."""
    t = str(v or "").strip().lower()
    if t in COUNTRY_LABELS:
        return COUNTRY_LABELS[t]
    if t in NO_COUNTRY or not re.search(r"[a-z]{2}", t):
        return None
    return "Rest of world"


def _waiting_cells(cases: list[dict], today: dt.date) -> dict[tuple[str, str] | None, list[int]]:
    """Who's waiting, counted by step (STAGES' order) on each category and country line; None holds those who gave no
    category or country."""
    ids = [s for s, _ in STAGES]
    cells: dict[tuple[str, str] | None, list[int]] = {}
    for c in cases:
        last = _day(c.get("as_of"))
        if not last or (today - last).days >= HEARD_DAYS or last > today:
            continue
        if c.get("i485_decision") == "denied" or (c.get("i140_decision") == "denied" and not c.get("i485_receipt")):
            continue
        s = stage(c)
        if not s:
            continue
        cat = CATEGORY_LABELS.get(c.get("category") or "")
        ctry = _country(c.get("chargeability"))
        cells.setdefault((cat, ctry) if cat and ctry else None, [0] * len(ids))[ids.index(s)] += 1
    return cells


def _waiting_view(cells: dict[tuple[str, str] | None, list[int]]) -> dict:
    """The counts as a page prints them, every total added up from `cells`: a line under MIN_CELL people joins those no
    line shows, and a step under it is None."""
    # The people no line shows, by step: those who gave no category or country (most at PERM and before, when
    # neither is known yet) and those on a line under MIN_CELL. Without it a step's column read all zeros.
    unlisted_by = list(cells.get(None) or [0] * len(STAGES))
    by_step = [sum(col) for col in zip(*cells.values())] if cells else [0] * len(STAGES)
    heard = sum(by_step)
    shown = []
    for line, counts in cells.items():
        if line is None:
            continue
        cat, ctry = line
        total = sum(counts)
        if total < MIN_CELL:
            unlisted_by = [a + b for a, b in zip(unlisted_by, counts)]
            continue
        shown.append({"category": cat, "country": ctry, "total": total,
                      "counts": [n if n >= MIN_CELL or n == 0 else None for n in counts]})
    shown.sort(key=lambda x: (-x["total"], x["category"], x["country"]))
    return {"open": heard >= MIN_CELL, "heardDays": HEARD_DAYS, "heard": heard,
            "byStage": [{"id": s, "label": label, "count": n} for (s, label), n in zip(STAGES, by_step)],
            "lines": shown, "unlisted": sum(unlisted_by),
            "unlistedCounts": [n if n >= MIN_CELL or n == 0 else None for n in unlisted_by]}


def waiting(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict:
    """The people heard from within HEARD_DAYS, at their furthest step, then by category and country. A denial at
    the last step leaves the count: that person isn't waiting on it. `quiet` join each step of each line by fives; the
    ones left over join the people no line shows, by fives again."""
    cells = _waiting_cells(cases, today)
    left = [0] * len(STAGES)
    for line, counts in _waiting_cells(list(quiet), today).items():
        for i, n in enumerate(counts):
            joins = whole_fives(n) if line else 0
            if joins:
                cells.setdefault(line, [0] * len(STAGES))[i] += joins
            left[i] += n - joins
    for i, n in enumerate(left):
        if whole_fives(n):
            cells.setdefault(None, [0] * len(STAGES))[i] += whole_fives(n)
    return _waiting_view(cells)


def i140_figures(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> list[dict]:
    """The I-140s by category and kind of premium: decided in the window, the share approved, the median days and the
    share with an RFE, of those decided in the window whose source asks (RFE_ASKED). The window is the steps' rule, by
    the day of the decision. `quiet` join each count by fives."""
    def grouped(rows: list[dict]) -> dict[tuple[str, str], list[dict]]:
        by: dict[tuple[str, str], list[dict]] = {}
        for c in rows:
            if c.get("i140_receipt") or c.get("i140_decided") or c.get("i140_decision"):
                by.setdefault((c.get("category") or "", c.get("premium") or "not given"), []).append(c)
        return by

    def decided_on(c: dict) -> dt.date | None:
        day = _day(c.get("i140_decided"))
        return day if day and day <= today and c.get("i140_decision") in ("approved", "denied") else None

    def waits_of(rows: list[dict]) -> list[int]:
        took = [(_day(c["i140_decided"]) - _day(c["i140_receipt"])).days for c in rows if _day(c.get("i140_receipt"))]
        return [w for w in took if 0 <= w <= MAX_DAYS]

    out = []
    groups, more = grouped(cases), grouped(list(quiet))
    # A kind with fewer cases than a figure needs never has a row of its own, which could be one person's case: they
    # count with the category that names no kind (THIN_KINDS).
    for premium in I140_PREMIUMS:
        for kind, whole in THIN_KINDS.items():
            if len(groups.get((kind, premium), [])) + whole_fives(len(more.get((kind, premium), []))) < FLOOR:
                for by in (groups, more):
                    if (kind, premium) in by:
                        by.setdefault((whole, premium), []).extend(by.pop((kind, premium)))
    for category in I140_CATEGORIES:
        for premium in I140_PREMIUMS:
            group, hidden = groups.get((category, premium), []), more.get((category, premium), [])
            reported = len(group) + whole_fives(len(hidden))
            if not reported:
                continue
            by_day = sorted((c for c in hidden if decided_on(c)), key=lambda c: (c["i140_decided"], c["i140_decision"], c.get("i140_receipt") or ""))

            def within_days(most: int | None) -> tuple[list[dict], list[dict]]:
                inside = lambda c: decided_on(c) and (most is None or (today - decided_on(c)).days < most)  # noqa: E731
                return [c for c in group if inside(c)], [c for c in by_day if inside(c)]  # noqa: B023
            total = lambda pair: len(pair[0]) + whole_fives(len(pair[1]))  # noqa: E731
            recent, wide = within_days(RECENT_DAYS), within_days(WIDE_DAYS)
            window, (seen, unseen) = (RECENT_DAYS, recent) if total(recent) >= PREFER else (WIDE_DAYS, wide)
            pool = seen + fives(unseen)
            waits = waits_of(seen) + fives(waits_of(unseen))
            # The rows that leave premium out are mostly people writing about their RFE: no share is drawn from them.
            told = [] if premium == "not given" else [c["i140_rfe"] for c in pool if c.get("i140_rfe") and RFE_ASKED.intersection(c.get("sources") or ())]
            approved = sum(1 for c in pool if c["i140_decision"] == "approved")
            out.append({
                "category": category, "premium": premium, "reported": reported, "decidedAllTime": total(within_days(None)),
                "windowDays": window, "decided": len(pool),
                "approvedShare": approved / len(pool) if len(pool) >= FLOOR else None,
                "medianDays": round(statistics.median(waits)) if len(waits) >= FLOOR else None,
                "meanDays": _average(waits)["mean"] if len(waits) >= FLOOR else None,
                "p90Days": _average(waits)["p90"] if len(waits) >= FLOOR else None,
                "rfeShare": sum(1 for r in told if r != "none") / len(told) if len(told) >= FLOOR else None,
                "rfeOf": len(told),
            })
    return out


def headline(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict:
    """The figures at the top: cases, people heard from within a year, and green cards reported in the last 30 days.
    A person who gave only papers beside a case (an OPT work permit, a visitor's I-539) isn't one of the cases. `quiet`
    join each count by fives."""
    own, hidden = ([c for c in rows if on_the_road(c)] for rows in (cases, quiet))

    def count(keep) -> int:
        return sum(1 for c in own if keep(c)) + whole_fives(sum(1 for c in hidden if keep(c)))

    def recent(*fields: str) -> int:
        inside = lambda c, f: (d := _day(c.get(f))) and 0 <= (today - d).days < 30 and _approved(c, f)  # noqa: E731
        return count(lambda c: any(inside(c, f) for f in fields))
    return {"cases": count(lambda c: True),
            "heard": count(lambda c: _day(c.get("as_of")) and 0 <= (today - _day(c["as_of"])).days < HEARD_DAYS),
            "heardDays": HEARD_DAYS, "greenCards30": recent("i485_decided", "visa_issued"),
            "i140s30": recent("i140_decided"), "perm30": recent("perm_decided")}


# The week's approvals, as the board's (convex/lib/communityTimeline.ts RECENT_STEPS, RECENT_DAYS, RECENT_MIN): each
# step's count of cases whose day fell in the last 7 days, today included, and no count under 5.
WEEK_DAYS = 7
WEEK_STEPS = (
    ("eadOn", "Work permits (EAD)", ("ead",)),
    ("apOn", "Travel documents (advance parole)", ("ap",)),
    ("greenCardOn", "Green cards", ("i485_decided", "visa_issued")),
    ("i140ApprovedOn", "I-140 approvals", ("i140_decided",)),
)


def week(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict:
    start = today - dt.timedelta(days=WEEK_DAYS - 1)
    steps = []
    for sid, label, fields in WEEK_STEPS:
        reported = lambda rows: sum(1 for c in rows if any((d := _day(c.get(f))) and start <= d <= today and _approved(c, f) for f in fields))  # noqa: E731,B023
        n = reported(cases) + whole_fives(reported(quiet))
        steps.append({"id": sid, "label": label, "count": n if n >= FLOOR else None})
    return {"from": start.isoformat(), "through": today.isoformat(), "steps": steps}


#: An asylum case's category in the merge (Form I-589). It's no green card case: it's in none of their figures.
ASYLUM = "Asylum"


def green_card_cases(cases: list[dict]) -> list[dict]:
    """The cases every green card figure reads. The ones that count every visa category (the consulate's steps, the
    priority dates, the pause) read every case they're given, so asylum leaves before them."""
    return [c for c in cases if case_basis(c) != "asylum"]


def case_basis(c: dict) -> str | None:
    """The group a case counts in: "family", "asylum", "employment", or None for a report whose basis is unclear (it names
    a family petition and an employment one as its own, and no source gave its category), counted in none."""
    if c.get("category") == "Family":
        return "family"
    if c.get("category") == ASYLUM:
        return "asylum"
    if c.get("basis") == "unclear" and not c.get("category"):
        return None
    return "employment"


I130_MONTHS = 12  # the filing months the I-130 split goes back


def i130_months(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> list[dict]:
    """The reported I-130s by the month they were filed, which is the priority date's month: how many people, how many
    approved so far, and the days by which half of all of them were approved. An open petition counts as longer than
    any approved one, so a month where fewer than half are approved has no such day: a median over the approved alone
    would describe only the quick ones. A month shows from MIN_CELL people, oldest first; a denied petition is out. `quiet`
    join the approved and the open each by fives."""
    held = set(months_back(today, I130_MONTHS))
    def by_month(rows: list[dict]) -> dict[str, list[int | None]]:
        by: dict[str, list[int | None]] = {}
        for c in rows:
            start, rough_start = _when(c.get("i130_receipt"))
            if not start or start > today or _month_key(start) not in held or c.get("i130_decision") == "denied":
                continue
            end, rough_end = _when(c.get("i130_decided"))
            days = (end - start).days if end and end <= today else None
            # A length no figure could use: a typo, or a short wait with a month for a day (spans' rule).
            if days is not None and (not 0 <= days <= MAX_DAYS or ((rough_start or rough_end) and days < MONTH_SPAN_MIN)):
                continue
            by.setdefault(_month_key(start), []).append(days)
        return by

    by, hidden = by_month(cases), by_month(list(quiet))
    for month, all_ in hidden.items():
        joins = fives(sorted(d for d in all_ if d is not None)) + fives([None for d in all_ if d is None])
        if joins:
            by.setdefault(month, []).extend(joins)
    out = []
    for month, all_ in sorted(by.items()):
        if len(all_) < MIN_CELL:
            continue
        done = sorted(d for d in all_ if d is not None)
        half = -(-len(all_) // 2)
        out.append({"month": month, "people": len(all_), "approved": len(done),
                    "halfDays": done[half - 1] if len(done) >= max(half, FLOOR) else None})
    return out


def summarize(cases: list[dict], today: dt.date, basis: str = "employment", quiet: list[dict] = ()) -> dict:
    """The figures over people's timelines. Employment-based figures never count a family-based case, nor family ones an
    employment case (the owner's rule, Nov 26 2026), except the consulate's steps in the employment summary: they cover
    every visa category, as the consulate pages do (their employment-only step is "nvc-interview-eb"). `cases` are the
    ones the search lists, each counted singly; `quiet`, the rest, join every count by fives. A window moves a day at a
    time and the search gives the listed cases' dates, so the one less the other would else date a single person."""
    family = basis == "family"
    of = lambda rows: [c for c in rows if case_basis(c) == basis]  # noqa: E731
    own, hidden = of(cases), of(quiet)
    every = lambda s: (s["group"] == "consular" and not family) or s.get("every")  # noqa: E731

    def figure(s: dict) -> dict:
        rows, more = (cases, quiet) if every(s) else (own, hidden)
        fig = step_figure(rows, s, today, more)
        if s["group"] == "consular":  # every consulate together: name the one that holds most of the cases
            fig["mostAt"] = most_at(rows, s, today, fig["windowDays"], more)
        return fig
    return {"today": today.isoformat(), "basis": basis, "headline": headline(own, today, hidden), "week": week(own, today, hidden),
            "steps": [figure(s) for s in STEPS if family or not s.get("family_only")],
            # Under the floor, a work permit from asylum, TPS or parole, an I-130's interview or a consulate's step after its own, isn't named at all, not even as "too few".
            "side": [f for s in SIDE_STEPS if (f := figure(s))["median"] is not None or s not in QUIET_SIDE],
            "waiting": waiting(own, today, hidden), "i140": i140_figures(own, today, hidden),
            "interviews": interview_share(own, today, hidden),
            "interviewFrames": other_frames(lambda days: interview_share(own, today, hidden, days)),
            **({"i130Months": i130_months(own, today, hidden)} if family else {})}


#: Where a step's finishing days are counted from in its stored list, so each is a short number.
DAYS_FROM = dt.date(2015, 1, 1)
#: The categories a reader can narrow a step to, and whose reports each holds: EB-1 holds its three kinds and the reports
#: that named none. The keys are src/lib/stepTimes.ts STEP_CATEGORIES.
READER_CATEGORIES = {"eb1": ("EB-1", *EB1_KINDS), "eb2": ("EB-2",), "eb2-niw": ("EB-2 NIW",), "eb3": ("EB-3",), "eb3-ew": ("EB-3 EW",)}


def open_days(cases: list[dict], step: dict, today: dt.date) -> list[int]:
    """The day each case that reports no end began the step, counted from DAYS_FROM, oldest first."""
    return sorted((day - DAYS_FROM).days for day, _, done in starts(cases, step, today) if not done and day >= DAYS_FROM)


def step_days(cases: list[dict], today: dt.date) -> dict[str, dict]:
    """Every step's own finished cases, for a reader's own time frame (src/lib/stepTimes.ts): "days:<basis>:<step>",
    each case as [the day it finished, counted from DAYS_FROM, and the days it took], oldest first. `cases` are the ones
    the search lists, by the dates it lists (build_reported_cases.py public_cases): a reader picks any first and last
    day, so a timeline shared on this site here would be the one case the search's own rows don't account for. The route answers with counts and shares alone. "days:index" names every step that has one, in the
    journey's order, for the picker. An employment step has a list for each category too ("days:eb3:<step>"), from
    FLOOR cases and where the step isn't one category's already; a consulate's step counts every visa, so it has none."""
    out, index = {}, {}
    cases = green_card_cases(cases)
    for basis in ("employment", "family"):
        own = [c for c in cases if case_basis(c) == basis]
        for s in STEPS + (PLACED_SIDE if basis == "employment" else ()):
            if basis == "employment" and s.get("family_only"):
                continue
            pool = cases if (s["group"] == "consular" or s.get("every")) and basis == "employment" else own
            rows = sorted([(e - DAYS_FROM).days, d] for e, d in spans(pool, s) if DAYS_FROM <= e <= today)
            if not rows:
                continue
            keep = lambda key, r, who: out.update({f"days:{key}:{s['id']}": {"today": today.isoformat(), "from": DAYS_FROM.isoformat(), "rows": r, "open": open_days(who, s, today)}})  # noqa: E731,B023
            keep(basis, rows, pool)
            entry = index.setdefault(s["id"], {"id": s["id"], "label": s["label"], "group": s["group"],
                                               "verified": s["verified"], "bases": [], "categories": []})
            entry["bases"].append(basis)
            if basis == "family" or s["group"] == "consular":
                continue
            for key, names in READER_CATEGORIES.items():
                group = [c for c in own if c.get("category") in names]
                part = sorted([(e - DAYS_FROM).days, d] for e, d in spans(group, s) if DAYS_FROM <= e <= today)
                if FLOOR <= len(part) < len(rows):
                    keep(key, part, group)
                    entry["categories"].append(key)
    if index:
        order = [s["id"] for s in STEPS + SIDE_STEPS]
        out["days:index"] = {"today": today.isoformat(), "steps": sorted(index.values(), key=lambda s: order.index(s["id"]))}
    return out


def by_place(cases: list[dict], field: str) -> dict[str, list[dict]]:
    """The cases that name a place in `field` ("office", "center" or "post"), by that place. A case with no "post" of its
    own is at the consulate its timeline's author picked, which nothing else reads."""
    out: dict[str, list[dict]] = {}
    for c in cases:
        place = c.get(field) or (c.get("consulate") if field == "post" else None)
        if place:
            out.setdefault(place, []).append(c)
    return out


# Every summary below about one place is made from the publicly listed cases. Any other case counts in
# the figures over everyone by fives; beside a place, where a total, an average or a chart's bar less the listed cases would give
# its dates away, they join only five at a time (`by_fives`).


def joined(listed: dict[str, list[dict]], quiet: dict[str, list[dict]]) -> dict[str, tuple[list[dict], list[dict], int]]:
    """Each place with OFFICE_FLOOR cases or more: its listed cases, the ones nobody listed, and how many it counts (the
    second kind by fives, as step_figure joins them)."""
    out = {}
    for code in sorted(set(listed) | set(quiet)):
        here, more = listed.get(code, []), quiet.get(code, [])
        n = len(here) + len(more) // FLOOR * FLOOR
        if n >= OFFICE_FLOOR:
            out[code] = (here, more, n)
    return out


def office_summaries(cases: list[dict], today: dt.date, family: bool = False, quiet: list[dict] = ()) -> dict[str, dict]:
    """Each office with OFFICE_FLOOR cases or more: its I-485 steps and who's waiting there. Employment-based cases by
    default; `family` gives the family-based cases their own ("office-family:<code>", Nov 26 2026), never mixed in."""
    # An office's employment-based figures never count a family case, nor its family figures an employment one
    # (the office list leaves family cases out the same way, src/lib/db/communityReports.ts).
    basis = "family" if family else "employment"
    own = lambda rows: by_place([c for c in rows if case_basis(c) == basis], "office")  # noqa: E731
    steps = [s for s in STEPS if s["id"] in OFFICE_STEPS]
    out = {}
    for code, (group, more, n) in joined(own(cases), own(quiet)).items():
        figure = lambda s: step_figure(group, s, today, more)  # noqa: E731,B023
        out[code] = {"today": today.isoformat(), "cases": n, "steps": [figure(s) for s in steps], "waiting": waiting(group, today),
                     "interviews": interview_share(group, today, more),
                     "interviewFrames": other_frames(lambda days: interview_share(group, today, more, days))}
        if not family:
            out[code]["i140Steps"] = [figure(s) for s in CENTER_STEPS]
    return out


def center_summaries(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict:
    """Each service center's I-140 figures over employment-based cases that name it, one row a kind of premium."""
    own = lambda rows: by_place([c for c in rows if case_basis(c) == "employment"], "center")  # noqa: E731
    out = {}
    for code, (group, more, n) in joined(own(cases), own(quiet)).items():
        if code in CENTERS:
            out[code] = {"cases": n, "steps": [step_figure(group, s, today, more) for s in CENTER_STEPS]}
    return {"today": today.isoformat(), "centers": out}


def place_days(cases: list[dict], today: dt.date) -> dict[str, dict]:
    """Each office's, service center's and consulate's finished cases step by step, for a reader's own time frame there
    ("placedays:office:<code>", "placedays:center:<code>", "placedays:post:<slug>"), from the cases listed in public
    alone, as step_days. A consulate's are those that name it themselves ("post"), never a timeline author's pick."""
    own = [c for c in cases if case_basis(c) == "employment"]
    groups: dict[str, tuple[list[dict], list]] = {}
    office_steps = [s for s in STEPS if s["id"] in OFFICE_STEPS] + list(CENTER_STEPS)
    for field, kind, steps in (("office", "office", office_steps), ("center", "center", list(CENTER_STEPS))):
        for c in own:
            if c.get(field) and (field == "office" or c[field] in CENTERS):
                groups.setdefault(f"{kind}:{c[field]}", ([], steps))[0].append(c)
    post_steps = [s for s in STEPS if s["id"] in POST_STEPS]
    for c in green_card_cases(cases):  # a consulate's steps count every visa, as its own summary does
        if c.get("post"):
            groups.setdefault(f"post:{c['post']}", ([], post_steps))[0].append(c)
    out = {}
    for key, (group, steps) in groups.items():
        rows = {s["id"]: sorted([(e - DAYS_FROM).days, d] for e, d in spans(group, s) if DAYS_FROM <= e <= today)
                for s in steps}
        rows = {k: v for k, v in rows.items() if v}
        if rows:
            out[f"placedays:{key}"] = {"today": today.isoformat(), "from": DAYS_FROM.isoformat(), "steps": rows,
                                       "open": {s["id"]: open_days(group, s, today) for s in steps if s["id"] in rows}}
    return out


#: Every step under one key, place by place ("stepplaces", src/lib/db/reportedSummary.ts getStepPlaces).
STEP_PLACES_KEY = "stepplaces"
#: A report's own place field only times the steps that happen there: the I-485's field office takes the I-485 and, as
#: the office pages do, the I-140 rows and the evidence requests; the I-140's center takes the I-140 alone; the
#: consulate its own steps. A PERM wait filed under the office a case later reached would be a figure about nothing.
I140_SIDE = ("rfe-answer", "rfe-decision")
I485_SIDE = ("i485-rfe-answer", "i485-rfe-decision", "i485j")
PLACE_KINDS = (
    ("office", lambda s: s["group"] in ("i485", "i140") or s["id"] in I140_SIDE + I485_SIDE),
    ("center", lambda s: s["group"] == "i140" or s["id"] in I140_SIDE),
    ("post", lambda s: s["group"] == "consular"),
)


def step_places(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict:
    """For every step, every place with OFFICE_FLOOR cases or more: how many took that step, the middle wait and the days nine in ten took or
    less (null under the floor), and the window used. A figure is step_figure over the same cases as that place's own
    page: employment-based and family-based apart, and a consulate's over every category, as its page does.
    "thin" names each step no place could be listed for, with how many finished it anywhere."""
    out: dict = {"today": today.isoformat(), "thin": {}}
    for basis in ("employment", "family"):
        own = [c for c in cases if case_basis(c) == basis]
        hidden = [c for c in quiet if case_basis(c) == basis]
        groups = {}
        for kind, _ in PLACE_KINDS:
            # post_summaries reads every case at a consulate, so the employment rows do too.
            every = kind == "post" and basis == "employment"
            groups[kind] = {code: g for code, g in joined(by_place(cases if every else own, kind), by_place(quiet if every else hidden, kind)).items()
                            if kind != "center" or code in CENTERS}
        steps, thin = [], []
        for s in STEPS + (CENTER_STEPS + PLACED_SIDE if basis == "employment" else ()):
            if basis == "employment" and s.get("family_only"):
                continue
            places = []
            if not any(takes(s) for _, takes in PLACE_KINDS):
                continue
            for kind, takes in PLACE_KINDS:
                if not takes(s):
                    continue
                for code, (group, more, _n) in groups[kind].items():
                    fig = step_figure(group, s, today, more)
                    if fig["n"]:
                        places.append({"kind": kind, "code": code, "n": fig["n"], "median": fig["median"],
                                       **({"mean": fig["mean"]} if fig.get("mean") is not None and fig["n"] >= MEDIAN_MIN else {}),
                                       "p90": fig.get("p90"), "windowDays": fig["windowDays"],
                                       **({"open": fig["open"]} if fig["open"] else {})})
            if places:
                steps.append({"id": s["id"], "label": s["label"], "group": s["group"], "places": places})
            else:
                every = (s["group"] == "consular" or s.get("every")) and basis == "employment"
                n = step_figure(cases if every else own, s, today)["n"]
                if n:
                    thin.append({"id": s["id"], "label": s["label"], "n": n})
        out[basis] = steps
        out["thin"][basis] = thin
    return out


def post_summaries(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict[str, dict]:
    """Each consulate with OFFICE_FLOOR cases or more: its steps, and how long a 221(g) there took once FLOOR cases say."""
    steps = [s for s in STEPS if s["id"] in POST_STEPS]
    hold = [s for s in SIDE_STEPS if s["id"] == "hold-visa"]
    return {post: {"today": today.isoformat(), "cases": n,
                   "steps": [step_figure(group, s, today, more) for s in steps]
                   + [f for s in hold if (f := step_figure(group, s, today, more))["n"] >= FLOOR]}
            for post, (group, more, n) in joined(by_place(cases, "post"), by_place(quiet, "post")).items()}


def prepared(cases: list[dict]) -> list[dict]:
    """The cases as the figures read them: a self-petition's priority date stands in for its I-140 filing day when the
    source gave only that (VisaStats' tracker does)."""
    out = []
    for c in cases:
        if not c.get("i140_receipt") and c.get("category") in SELF_PETITIONS and c.get("priority_date"):
            c = {**c, "i140_receipt": c["priority_date"]}
        out.append(c)
    return out


# The consulate reports sent through this site's form (convex/consularReports.ts), every kind of visa: each
# consulate's "What people report". They're the only source that says how an interview ended (a 221(g), a drop box,
# a cancelled interview) or covers a work, family or visitor visa, so these figures read the reports alone, each
# report once; the employment steps over every source are the consulate's own summary ("post:<slug>"). The rules
# were convex/lib/consularReport.ts summarizeReports until Nov 25 2026 (D7); the medians are now this module's own.
#
# A report row (scripts/build_reported_cases.py report_row): post, category, mode, line, outcome, nvc_month,
# scheduled, interview, approved, resolved, hold_reason, cancelled_by, refusal_ground, slip (a 221(g) slip's
# colour), email_docs (asked to email documents), saved (the Eastern day it was last saved), and,
# only while Convex's CONSULAR_REPORT_EXTRAS_OPEN is on, slot_seen (the day an open appointment slot was seen there),
# expedite_asked and expedite_answer (an expedited appointment asked for, and approved, refused or pending). A K-1's
# petition_filed and petition_approved (its I-129F) come only while K1_PETITION_DATES_OPEN is on.
REPORT_FLOOR = 3          # a figure, a breakdown, a week or a median shows from this many reports (MIN_REPORTS in TS)
REPORT_WINDOWS = (30, 90)  # the windows the reports are counted in, by the day of each one's newest step
REPORT_WEEKS = 12          # weeks of interviews held, the newest holding today
REPORT_MONTHS = 12         # calendar months a reader can pick among, ending with today's
WAIT_WINDOW = 180          # NVC to the interview, and the interview to the visa, read appointments in this many days
RESULT_WINDOW = 90         # the share that ended in 221(g) reads results in this many days
MOVED_WINDOW = 90
APPROVED_OUTCOMES = ("approved", "issued", "passport-returned")
DECIDED_OUTCOMES = (*APPROVED_OUTCOMES, "221g", "refused")
MOVED_OUTCOMES = ("cancelled", "rescheduled")
SLOT_WINDOW = 30           # open slots seen are counted over this many days
SLOT_NEWEST_DAYS = 365     # the newest open slot reported reads this far back: an older one says nothing about now
EXPEDITE_WINDOW = 365      # expedite requests count by the day they were asked, over this many days
K1_WINDOW = 365            # a K-1's petition steps count by the day each ended, over this many days
BUSIEST = 20               # the most consulates the index page's panel lists
NO_REPORTS = "_none"       # the key of the figures for a consulate nobody has reported yet (never a slug)


def _plus(day: dt.date, n: int) -> str:
    return (day + dt.timedelta(days=n)).isoformat()


def report_day(r: dict) -> str:
    """The day a report speaks for: its newest step (the visa, the approval, the interview, the appointment), or the
    day it was saved when it holds only NVC's month. An interview from 2022 reported today is old news."""
    days = [r.get(f) for f in ("resolved", "approved", "interview", "scheduled") if r.get(f)]
    return max(days) if days else r["saved"]


def _appeared(r: dict) -> bool:
    """The appointment took place, or waits on its result: not cancelled, not moved."""
    return bool(r.get("interview")) and r.get("outcome") not in MOVED_OUTCOMES


def _held(r: dict) -> bool:
    """An interview was held: the appointment took place, and it wasn't a drop box."""
    return _appeared(r) and r.get("mode") != "dropbox"


def report_wait(r: dict) -> int | None:
    """Days from NVC's month to an interview held, counted from the month's 15th (wrong by at most half a month)."""
    if not r.get("nvc_month") or not _held(r):
        return None
    start, _ = _when(r["nvc_month"])
    end = _day(r["interview"])
    if not start or not end:
        return None
    d = (end - start).days
    return d if d >= 0 else None


def after_appointment(r: dict) -> int | str | None:
    """After the interview or drop box: days to the approval or the visa (a 221(g) to the day it cleared), "waiting"
    (no result yet, or a 221(g) not cleared), or None (refused, cancelled, moved, or no appointment day)."""
    if not _appeared(r):
        return None
    outcome = r.get("outcome")
    # A passport's return comes days after the visa it carries, so with no approval day it times neither.
    end = r.get("approved") or r.get("resolved")
    if outcome == "221g":
        end = r.get("resolved")
    elif outcome == "passport-returned":
        end = r.get("approved")
    elif outcome not in APPROVED_OUTCOMES:
        end = None
    if end:
        a, b = _day(r["interview"]), _day(end)
        return (b - a).days if a and b and b >= a else None
    return "waiting" if outcome in ("waiting", "221g") else None


def week_starts(today: dt.date, n: int = REPORT_WEEKS) -> list[str]:
    """The Mondays that start the last n weeks, oldest first, the newest holding today."""
    monday = today - dt.timedelta(days=today.weekday())
    return [_plus(monday, -7 * (n - 1 - i)) for i in range(n)]


def _median(xs: list[int]) -> int | None:
    return round(statistics.median(xs)) if xs else None


def _counts(rows: list[dict], field: str) -> dict[str, int]:
    """How many reports gave each answer, leaving out the ones that gave none."""
    out: dict[str, int] = {}
    for r in rows:
        if r.get(field):
            out[r[field]] = out.get(r[field], 0) + 1
    return out


def report_months(reports: list[dict], today: dt.date) -> list[dict]:
    """Each calendar month's reports by the day of each one's newest step, oldest first: how many, how each went, and
    the results with the 221(g) among them. A month under REPORT_FLOOR reports is left out entirely."""
    at = today.year * 12 + today.month - 1
    out = []
    for i in range(at - REPORT_MONTHS + 1, at + 1):
        month = f"{i // 12}-{i % 12 + 1:02d}"
        rows = [r for r in reports if report_day(r)[:7] == month]
        if len(rows) < REPORT_FLOOR:
            continue
        decided = [r for r in rows if r.get("outcome") in DECIDED_OUTCOMES]
        out.append({"month": month, "total": len(rows), "byOutcome": _counts(rows, "outcome"),
                    "decided": len(decided), "g221": sum(1 for r in decided if r["outcome"] == "221g")})
    return out


def answer_view(decided: list[dict]) -> dict:
    """What a refusal and a 221(g) said, over the results of the last RESULT_WINDOW days: the ground each refusal gave,
    with the kinds of visa it was given for, each slip colour with how many of its 221(g)s cleared, and whether the
    officer asked for documents by email. An answer shows only from REPORT_FLOOR reports of its own, so no line here is
    ever one person's."""
    held = [r for r in decided if r["outcome"] == "221g"]
    refused = [r for r in decided if r["outcome"] == "refused"]
    enough = lambda c: {k: n for k, n in c.items() if n >= REPORT_FLOOR}  # noqa: E731
    slips = enough(_counts(held, "slip"))
    return {"days": RESULT_WINDOW,
            "grounds": {g: {"n": n, "kinds": enough(_counts([r for r in refused if r.get("refusal_ground") == g], "category"))}
                        for g, n in enough(_counts(refused, "refusal_ground")).items()},
            "slips": {c: {"n": n, "cleared": sum(1 for r in held if r.get("slip") == c and r.get("resolved"))}
                      for c, n in slips.items()},
            "emailDocs": enough(_counts(held, "email_docs"))}


def report_view(reports: list[dict], today: dt.date) -> dict:
    """The figures for one set of reports (one consulate's, or every one's). Only what a page may print: every
    breakdown, cell, week and median under REPORT_FLOOR comes back empty or None, so no page can print one by mistake.
    The counts are exact from REPORT_FLOOR up, not by fives: the Privacy Policy sets that floor and says so, and fives
    would leave a small consulate's page empty.
    Counts by answer are keyed by the form's ids; the page puts the form's words and order on them."""
    shown = lambda n: n >= REPORT_FLOOR  # noqa: E731
    since = lambda days: _plus(today, -(days - 1))  # noqa: E731
    windows = []
    for days in REPORT_WINDOWS:
        rows = [r for r in reports if report_day(r) >= since(days)]
        windows.append({"days": days, "total": len(rows), "open": shown(len(rows)),
                        "byOutcome": _counts(rows, "outcome") if shown(len(rows)) else {}})
    recent = [r for r in reports if report_day(r) >= since(90)]
    appt_from = since(WAIT_WINDOW)
    recent_appt = lambda rows: [r for r in rows if r.get("interview") and r["interview"] >= appt_from]  # noqa: E731
    waits_of = lambda rows: [w for w in map(report_wait, recent_appt(rows)) if w is not None]  # noqa: E731

    categories = {}
    for cat in sorted({r["category"] for r in reports}):
        rows = [r for r in recent if r["category"] == cat]
        mine = [r for r in reports if r["category"] == cat]
        waits = waits_of(mine)
        finished, waiting = [], 0
        for r in recent_appt(mine):
            a = after_appointment(r)
            if a == "waiting":
                waiting += 1
            elif a is not None:
                finished.append(a)
        after = ({"finished": len(finished), "waiting": waiting,
                  "median": _median(finished) if shown(len(finished)) else None, **_beside(finished)}
                 if shown(len(finished) + waiting) else {"finished": None, "waiting": None, "median": None})
        categories[cat] = {"count": len(rows) if shown(len(rows)) else None, "open": shown(len(rows)),
                           "byOutcome": _counts(rows, "outcome") if shown(len(rows)) else {},
                           "byLine": _counts(rows, "line") if shown(len(rows)) else {},
                           "waitMedian": _median(waits) if shown(len(waits)) else None, "after": after}

    weeks = []
    for start in week_starts(today):
        end = _plus(dt.date.fromisoformat(start), 7)
        n = sum(1 for r in reports if _held(r) and start <= r["interview"] < end)
        weeks.append({"start": start, "count": n if shown(n) else None, "partial": end > today.isoformat()})

    decided = [r for r in reports if r.get("outcome") in DECIDED_OUTCOMES and report_day(r) >= since(RESULT_WINDOW)]
    holds = [r for r in decided if r["outcome"] == "221g"]
    results_open = shown(len(decided))
    moved = [r for r in recent if r.get("outcome") in MOVED_OUTCOMES]
    waits = waits_of(reports)
    return {
        "today": today.isoformat(), "total": len(reports), "floor": REPORT_FLOOR, "windows": windows,
        "categories": categories, "weeks": weeks, "months": report_months(reports, today),
        "results": {"days": RESULT_WINDOW, "n": len(decided) if results_open else None,
                    "g221": len(holds) if results_open else None,
                    "share": len(holds) / len(decided) if results_open else None,
                    "holdReasons": _counts(holds, "hold_reason") if results_open and shown(len(holds)) else {}},
        "moved": {"days": MOVED_WINDOW, "n": len(moved) if shown(len(moved)) else None,
                  "byWho": _counts(moved, "cancelled_by") if shown(len(moved)) else {}},
        "wait": {"days": WAIT_WINDOW, "n": len(waits) if shown(len(waits)) else None,
                 "median": _median(waits) if shown(len(waits)) else None, **_beside(waits)},
        "answers": answer_view(decided),
        "slots": slot_view(reports, today),
        "expedites": expedite_view(reports, today),
        "k1": k1_view(reports, today),
    }


def k1_view(reports: list[dict], today: dt.date) -> dict:
    """A K-1's two waits before the consulate's own steps, each over the reports whose step ended in the last K1_WINDOW
    days: the I-129F from filed to approved, and its approval to an interview held. A step under REPORT_FLOOR reports
    has no count and no median."""
    start = _plus(today, -(K1_WINDOW - 1))

    def step(first: str, last: str, rows: list[dict]) -> dict:
        days = []
        for r in rows:
            a, b = _day(r.get(first)), _day(r.get(last))
            if a and b and b >= a and r[last] >= start:
                days.append((b - a).days)
        open_ = len(days) >= REPORT_FLOOR
        return {"n": len(days) if open_ else None, "median": _median(days) if open_ else None, **_beside(days)}

    mine = [r for r in reports if r["category"] == "k1"]
    return {"days": K1_WINDOW, "petition": step("petition_filed", "petition_approved", mine),
            "interview": step("petition_approved", "interview", [r for r in mine if _held(r)])}


def slot_view(reports: list[dict], today: dt.date) -> dict:
    """Open appointment slots people saw: the month of the newest one seen in the last SLOT_NEWEST_DAYS, and how many
    reports saw one in the last SLOT_WINDOW days. Nothing from fewer than REPORT_FLOOR reports (None, and a count of 0),
    and never the day: every report here was sent on this site, and a day at a named consulate is one person's."""
    seen = [r["slot_seen"] for r in reports if r.get("slot_seen") and r["slot_seen"] >= _plus(today, -(SLOT_NEWEST_DAYS - 1))]
    recent = _plus(today, -(SLOT_WINDOW - 1))
    count = sum(1 for d in seen if d >= recent)
    return {"days": SLOT_WINDOW, "count": count if count >= REPORT_FLOOR else 0,
            "newest": max(seen)[:7] if len(seen) >= REPORT_FLOOR else None}


def expedite_view(reports: list[dict], today: dt.date) -> dict:
    """Expedited appointments people asked for in the last EXPEDITE_WINDOW days, by the day asked: how many, each
    answer's count, and the share approved over the requests answered (approved or refused; one with no answer yet is
    on neither side, lib_shares). The count and the answers show from REPORT_FLOOR requests, the share only from
    REPORT_FLOOR answered: under them it's None or empty, so no page prints one person's answer."""
    start = _plus(today, -(EXPEDITE_WINDOW - 1))
    asked = [r for r in reports if r.get("expedite_answer") and r.get("expedite_asked") and r["expedite_asked"] >= start]
    if len(asked) < REPORT_FLOOR:
        return {"days": EXPEDITE_WINDOW, "asked": None, "answered": None, "byAnswer": {}, "share": None}
    by = _counts(asked, "expedite_answer")
    approved, refused = by.get("approved", 0), by.get("refused", 0)
    answered = approved + refused
    return {"days": EXPEDITE_WINDOW, "asked": len(asked), "answered": answered, "byAnswer": by,
            "share": approved_share_of_decisions(approved, refused) if answered >= REPORT_FLOOR else None}


def report_summaries(reports: list[dict], today: dt.date) -> dict[str, dict]:
    """"reports:all" (every consulate, with the busiest ones), "reports:<slug>" for each consulate with a report, and
    "reports:_none" for a consulate nobody has reported yet."""
    by_post: dict[str, list[dict]] = {}
    for r in reports:
        by_post.setdefault(r["post"], []).append(r)
    out = {f"reports:{post}": report_view(rows, today) for post, rows in sorted(by_post.items())}
    busiest = []
    for post, rows in by_post.items():
        v = out[f"reports:{post}"]
        if v["windows"][0]["total"] >= REPORT_FLOOR:
            busiest.append({"post": post, "reports30": v["windows"][0]["total"], "results": v["results"]["n"],
                            "g221": v["results"]["g221"], "share": v["results"]["share"]})
    busiest.sort(key=lambda b: (-b["reports30"], b["post"]))
    # Every consulate with a month of its own past the floor, for the index page's month pick: [month, reports,
    # results, 221(g)] per month.
    post_months = {post: [[m["month"], m["total"], m["decided"], m["g221"]] for m in out[f"reports:{post}"]["months"]]
                   for post in sorted(by_post) if out[f"reports:{post}"]["months"]}
    out["reports:all"] = {**report_view(reports, today), "busiest": busiest[:BUSIEST], "postMonths": post_months}
    out[f"reports:{NO_REPORTS}"] = report_view([], today)
    return out


# How long a 221(g) lasted, from the interview or the drop box to the approval, over holds people reported. Two readings,
# since each alone misleads: the days of those approved, which leaves out everyone still waiting, and the share of
# everyone approved by each day. In the second, a person counts until the day they were last heard from and then leaves
# the count, neither approved nor still waiting (the product-limit estimate): someone who stops writing says nothing
# about the days after. A share needs FLOOR people still counted on its day.
HOLD_WINDOW = 730          # holds that began in the last two years: older ones describe other rules
HOLD_DAYS = (14, 30, 60, 90, 180, 365)
HOLD_GROUPS = ("visa", "post", "reason")


def _hold_span(r: dict) -> tuple[int, bool] | None:
    """(days, approved) for one hold: to the approval, or to the day the person was last heard from."""
    start, end, seen = _day(r.get("start")), _day(r.get("approved")), _day(r.get("seen"))
    if not start or not (end or seen):
        return None
    days = ((end or seen) - start).days
    return (days, end is not None) if 0 <= days <= MAX_DAYS else None


def share_curve(spans_: list[tuple[int, object]], what: object = True) -> list[tuple[int, float, int]]:
    """The product-limit estimate over (days, what happened then) pairs, a false second value for one last heard from on
    that day: [(day, the share `what` had happened to by then, how many were still counted)]. Anything else that happens
    first takes the pair out of the running, so the shares of every `what` add to at most one."""
    left, share, curve = 1.0, 0.0, []
    for day in sorted({d for d, happened in spans_ if happened}):
        counted = sum(1 for d, _h in spans_ if d >= day)
        ended = [h for d, h in spans_ if d == day and h]
        if came := ended.count(what):
            share += left * came / counted
            curve.append((day, round(share, 9), counted))  # a sum of steps: a half reads 0.5, never 0.4999999
        left *= 1 - len(ended) / counted
    return curve


def share_by(spans_: list[tuple[int, object]], day: int, what: object = True) -> float | None:
    """The share `what` had happened to by one day. None with fewer than FLOOR whose story reaches it."""
    if sum(1 for d, _h in spans_ if d >= day) < FLOOR:
        return None
    return round(next((s for d, s, _n in reversed(share_curve(spans_, what)) if d <= day), 0.0), 4)


def _hold_figures(rows: list[dict]) -> dict:
    spans_ = [s for s in map(_hold_span, rows) if s]
    done = [d for d, approved in spans_ if approved]
    curve = share_curve(spans_)
    by_day = []
    for day in HOLD_DAYS if len(done) >= FLOOR else ():  # a share built on one or two approvals would point at them
        if (share := share_by(spans_, day)) is not None:
            by_day.append({"day": day, "share": share})
    half = next(((d, n) for d, s, n in curve if s >= 0.5), None)
    return {"people": len(spans_), "approved": len(done) if len(done) >= FLOOR else None,
            "approvedMedian": _median(done) if len(done) >= FLOOR else None,
            **{f"approved{k.title()}": v for k, v in _beside(done).items()},
            "median": half[0] if half and half[1] >= FLOOR else None, "byDay": by_day}


def hold_view(rows: list[dict], today: dt.date) -> dict | None:
    """The 221(g) figures over `rows` ({start, approved, seen, passport, visa, post, reason}, each a day or a choice from
    a fixed list), for all of them and by visa, consulate and reason. None under FLOOR people."""
    since = _plus(today, -HOLD_WINDOW)
    kept = [r for r in rows if (r.get("start") or "") >= since and _hold_span(r)]
    if len(kept) < FLOOR:
        return None
    groups = {}
    for field in HOLD_GROUPS:
        by: dict[str, list[dict]] = {}
        for r in kept:
            if r.get(field):
                by.setdefault(r[field], []).append(r)
        groups[field] = [{"id": k, **_hold_figures(v)} for k, v in sorted(by.items(), key=lambda kv: (-len(kv[1]), kv[0]))
                         if len(v) >= FLOOR]
    back = [(b - a).days for r in kept if (a := _day(r.get("approved"))) and (b := _day(r.get("passport"))) and b >= a]
    return {"asOf": today.isoformat(), "since": since, "floor": FLOOR, **_hold_figures(kept),
            "passport": {"people": len(back), "median": _median(back), **_beside(back)} if len(back) >= FLOOR else None,
            "groups": groups}


# "Has my consulate resumed?" (Dec 13 2026): State paused immigrant visa interviews worldwide from the hand-kept
# record's `pause.since` and names no post that restarted, so each consulate's answer here is the interviews people
# report there since that day. People's reports, never State's word; the pages say so.
FACTS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "consular_facts.json")
# The report form's immigrant visas. A K-1 is a nonimmigrant visa; "another visa" can be either.
IMMIGRANT_REPORTS = ("employment", "family", "immediate")
SINCE_PAUSE_KEY = "since-pause"


def _fold(name: str) -> str:
    t = unicodedata.normalize("NFKD", name)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower().replace("&", " and ")
    return re.sub(r"^the ", "", re.sub(r"[^a-z]+", " ", t).strip())


@functools.lru_cache(maxsize=1)
def pause_facts() -> dict:
    """What the count reads from the record: the pause's first day, the day the 75-country pause was struck down, and
    the consulates in those 75 countries (by every name scripts/data/consular_posts.json gives each one's country)."""
    import lib_posts
    with open(FACTS_FILE, encoding="utf-8") as fh:
        facts = json.load(fh)
    paused = {_fold(name) for name, _key in facts["seventyFive"]["countries"]}
    posts = frozenset(slug for slug, names in lib_posts.post_countries().items() if any(_fold(n) in paused for n in names))
    return {"since": facts["pause"]["since"], "vacated": facts["seventyFive"]["vacated"], "posts75": posts}


def _complete_on_or_after(v, day: str) -> bool:
    """The case was documentarily complete on or after `day`: a month counts from its first day, so "2026-08" never
    passes Aug 21."""
    t = str(v or "")
    t = t + "-01" if re.fullmatch(r"\d{4}-\d{2}", t) else t
    start = _day(t) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", t) else None
    return bool(start) and start.isoformat() >= day


def regular_interview(x: dict, today: dt.date, facts: dict) -> bool:
    """A regular immigrant visa interview held since the pause began: what "this consulate interviews again" means.

    - An immigrant visa: a report of an employment, family preference or immediate relative case. Never a K-1, a
      nonimmigrant visa or "another visa", and never a drop box.
    - Held: dated by the interview itself, on or after the pause's first day and not after today. Nothing else
      dates one: a 221(g) cleared, an approval or a visa printed after the pause, an interview letter or an expedite
      with no interview day, a questionnaire (no source records one). A cancelled or moved appointment isn't held.
    - Told after it happened: the report was made (saved, or the sheet's row sent) on or after the interview day.
      A record with no such day can't be told from an appointment typed ahead, so it doesn't count. (A sheet row
      sent Sep 1 2025 read "interview Dec 10 2026, visa ready Dec 20 2026".)
    - Never a second interview: State re-interviews the cases it refused under the 75-country pause while first
      interviews stay paused, so at a consulate in one of those countries an interview counts only when its case
      was documentarily complete on or after the day that pause was struck down. A case complete before it may be
      such a re-interview. (A national of those countries interviewing elsewhere can't be told apart.)

    `x`: post, interview, made, nvc (a day or a month), held, immigrant."""
    day, made = _day(x.get("interview")), _day(x.get("made"))
    if not (x.get("post") and x.get("immigrant") and x.get("held") and day and made):
        return False
    if len(str(x["interview"])) != 10 or day.isoformat() < facts["since"] or day > today or day > made:
        return False
    return x["post"] not in facts["posts75"] or _complete_on_or_after(x.get("nvc"), facts["vacated"])


def _from_report(r: dict) -> dict:
    return {"post": r.get("post"), "interview": r.get("interview"), "made": r.get("saved"), "nvc": r.get("nvc_month"),
            "held": _held(r), "immigrant": r.get("category") in IMMIGRANT_REPORTS, "sources": ("consular-report",)}


def _from_case(c: dict) -> dict | None:
    """A reported case at a consulate: every one is a green card case. One that holds a report sent on this site is
    counted from the report itself, which says whether the interview was held, cancelled or moved."""
    if not c.get("post") or "consular-report" in (c.get("sources") or ()):
        return None
    return {"post": c["post"], "interview": c.get("consular_interview"), "made": c.get("as_of"),
            "nvc": c.get("nvc_complete"), "held": True, "immigrant": True, "sources": tuple(c.get("sources") or ("unknown",))}


# "Interviewing AGAIN", which people waiting on a consulate are told of once (convex/lib/caseNotices.ts): held to a
# floor, so neither one report nor one busy day ever says it, and to a silence, so a consulate that never stopped doesn't.
AGAIN_PEOPLE = 5
AGAIN_DAYS = 3        # on this many different days
AGAIN_WINDOW = 45     # days, today included, the people and the days are counted in
AGAIN_SILENCE = 30    # days with no interview reported there before the first of them
# Where one interview is often posted again, by someone else or in another group: one of these says a day once.
CHAT_SOURCES = frozenset({"telegram", "whatsapp", "reddit", "facebook", "discord"})


def interviews_again(held: list[tuple[str, tuple[str, ...]]], since: str, today: dt.date) -> str | None:
    """The day a consulate's interviews began again since the pause, or None while the rule above doesn't hold. `held`:
    each interview's day and the sources that tell it. The people on a day are the fewest it can be: two sources may
    tell one person's interview, so the source with the most counts and the others don't add to it; a sheet's rows and
    our own reports are one a person, and a chat's posts about one day count once."""
    told: dict[str, Counter] = {}
    for day, sources in held:
        told.setdefault(day, Counter()).update(sources)
    on = {d: max(1 if s in CHAT_SOURCES else n for s, n in by.items()) for d, by in told.items()}
    recent = [d for d in on if d >= _plus(today, -(AGAIN_WINDOW - 1))]
    if len(recent) < AGAIN_DAYS or sum(on[d] for d in recent) < AGAIN_PEOPLE:
        return None
    days = sorted(on)
    # Back from the newest day to the last silence, which the pause's own first day can begin.
    for i in range(len(days) - 1, -1, -1):
        before = days[i - 1] if i else since
        if (_day(days[i]) - _day(before)).days >= AGAIN_SILENCE:
            return days[i]
    return None


def since_pause(cases: list[dict], reports: list[dict], today: dt.date, facts: dict | None = None) -> dict:
    """Each consulate with REPORT_FLOOR regular interviews or more reported since the pause began: how many, the first
    and the newest, newest first. Under that nothing says so, the count included. The first and the newest print as a day
    only when that day is a case's the search lists (`cases`), so public already; one from a report sent on this site is
    one person's day at a named consulate, and prints as its month. `again` is when its interviews began again
    (interviews_again), printed the same way, on a consulate where they did."""
    facts = facts or pause_facts()
    held: dict[str, list[tuple[str, tuple[str, ...]]]] = {}
    listed: set[tuple[str, str]] = set()
    for x in map(_from_report, reports):
        if regular_interview(x, today, facts):
            held.setdefault(x["post"], []).append((x["interview"], x["sources"]))
    for x in filter(None, map(_from_case, cases)):
        if regular_interview(x, today, facts):
            held.setdefault(x["post"], []).append((x["interview"], x["sources"]))
            listed.add((x["post"], x["interview"]))
    days = {post: [day for day, _ in told] for post, told in held.items()}
    as_shown = lambda post, day: day if (post, day) in listed else day[:7]  # noqa: E731
    posts = sorted(({"post": p, "count": len(d), "first": as_shown(p, min(d)), "newest": as_shown(p, max(d))}
                    for p, d in days.items() if len(d) >= REPORT_FLOOR), key=lambda p: p["post"])
    # By month, then by how many: an order by the day would place a day that isn't shown.
    posts.sort(key=lambda p: (p["newest"][:7], p["count"]), reverse=True)
    for p in posts:
        began = interviews_again(held[p["post"]], facts["since"], today)
        if began:
            p["again"] = as_shown(p["post"], began)
    return {"today": today.isoformat(), "since": facts["since"], "posts": posts}


# People with your priority date (N27 Q.2, Nov 29 2026, after a PERM group asked "PD Nov 2024, has anyone gotten their
# EADs?"): the cases that gave a category, a country and a priority date, one line per category, country of
# chargeability and priority date month. Each step's count shows at any size; its days (and the I-485's filing month)
# only from FLOOR people, so no one person's dates show. The days run from the I-485's filing; the I-485 itself is
# dated by the month half its people had filed by.
PD_STEPS = (
    ("filed", "I-485 filed", "i485_receipt"),
    ("ead", "Work permit", "ead"),
    ("ap", "Travel document", "ap"),
    ("interview", "Interview", "interview"),
    ("gc", "Green card", "i485_decided"),
)
PD_NEWEST = 6  # the newest months of reports a line lists


#: No priority date still waiting is older than this (the oldest bulletin cutoffs, family lines from Mexico and the
#: Philippines, sit in the early 2000s); an earlier month is a typo ("0019-01", "1986-05" stood as groups, Dec 21 2026).
PD_FLOOR = "1995-01"


def _pd_month(v, today: dt.date | None = None) -> str | None:
    t = str(v or "")
    if not re.fullmatch(r"\d{4}-\d{2}(-\d{2})?", t):
        return None
    month = t[:7]
    if month < PD_FLOOR or (today is not None and month > today.isoformat()[:7]):
        return None
    return month


def line_label(c: dict) -> str | None:
    """The category a case's priority date line is named by: a family case's own when it's known, else its group's."""
    if c.get("category") == "Family" and c.get("family_line") in FAMILY_LINE_LABELS:
        return FAMILY_LINE_LABELS[c["family_line"]]
    return CATEGORY_LABELS.get(c.get("category") or "")


def _pd_lines(cases: list[dict], today: dt.date) -> dict[tuple[str, str, str], list[dict]]:
    lines: dict[tuple[str, str, str], list[dict]] = {}
    for c in cases:
        cat = line_label(c)
        ctry = _country(c.get("chargeability"))
        # `priority_given`: the one its author gave on a timeline here, which no listed case ever carries (public_cases).
        month = _pd_month(c.get("priority_date") or c.get("priority_given"), today)
        if cat and ctry and month:
            lines.setdefault((cat, ctry, month), []).append(c)
    return lines


def _pd_done(group: list[dict], field: str, today: dt.date) -> list[tuple[dict, dt.date]]:
    """The cases of a line that took a step, with the day."""
    out = []
    for c in group:
        end, _rough = _when(c.get(field))
        if not end or end > today or not _approved(c, field):
            continue
        if field == "i485_decided" and c.get("i485_decision") != "approved":
            continue
        out.append((c, end))
    return out


def _pd_spans(done: list[tuple[dict, dt.date]]) -> list[int]:
    """The days from each I-485's filing to its step."""
    out = []
    for c, end in done:
        start, rough = _when(c.get("i485_receipt"))
        if start and 0 <= (end - start).days <= MAX_DAYS and not (rough and (end - start).days < MONTH_SPAN_MIN):
            out.append((end - start).days)
    return out


def priority_date_view(cases: list[dict], today: dt.date, quiet: list[dict] = ()) -> dict:
    """The people who share a category, a country and a priority date's month. `cases` are the publicly listed ones; the
    ones nobody listed (`quiet`) join a line, each of its steps and each step's month only in whole groups of FLOOR, since a
    line this narrow could be one person."""
    lines = _pd_lines(cases, today)
    hidden = _pd_lines(list(quiet), today)
    cohorts = []
    for key in sorted(set(lines) | set(hidden)):
        cat, ctry, month = key
        group, more = lines.get(key, []), hidden.get(key, [])
        people = len(group) + len(fives(more))
        if not people:
            continue
        steps = []
        seen: dict[tuple[str, str], int] = {}
        for sid, _label, field in PD_STEPS:
            shown, unlisted = _pd_done(group, field, today), sorted(_pd_done(more, field, today), key=lambda x: x[1])
            done = shown + fives(unlisted)
            for m in {_month_key(end) for _, end in shown + unlisted}:
                at = lambda x: _month_key(x[1]) == m  # noqa: E731,B023
                n = len(list(filter(at, shown))) + len(fives(list(filter(at, unlisted))))
                if n:
                    seen[(m, sid)] = n
            fig: dict = {"id": sid, "n": len(done), "median": None, "p25": None, "p75": None, "medianMonth": None}
            if sid == "filed":
                if len(done) >= FLOOR:
                    days = sorted(e for _, e in done)
                    fig["medianMonth"] = _month_key(days[(len(days) - 1) // 2])
            else:
                spans_ = _pd_spans(shown) + fives(_pd_spans(unlisted))
                if len(spans_) >= FLOOR:
                    fig["p25"], fig["median"], fig["p75"] = _quartiles(spans_)
                    fig.update(_beside(spans_))
            steps.append(fig)
        newest = sorted(({"month": m, "step": s, "count": n} for (m, s), n in seen.items()),
                        key=lambda x: (x["month"], [p[0] for p in PD_STEPS].index(x["step"])), reverse=True)
        cohorts.append({"category": cat, "country": ctry, "month": month, "people": people, "steps": steps,
                        "newest": newest[:PD_NEWEST]})
    return {"today": today.isoformat(), "floor": FLOOR,
            "steps": [{"id": sid, "label": label} for sid, label, _ in PD_STEPS], "cohorts": cohorts}


ACCOUNT_CODES_KEY = "account-codes"
#: A day an update came more than ten years after its filing is a typo, never a figure.
ACCOUNT_DAYS_MAX = 3650


def account_code_view(events: list[dict], today: dt.date) -> dict:
    """The codes people saw in their USCIS accounts, from the timelines they shared, their posts and the community
    sheets (scripts/lib_reported_updates.py events_of), each keyed by its merged case: for
    each form and code, how many people saw it, how many in the last 30 days, and the days from the form's filing to the
    update (median and middle half) once FLOOR people date both. Each person counts once per form and code, at their
    first such update. One the search lists (`listed`) counts singly, every other by fives, since the last 30 days move
    a day at a time; a listed one stands over an earlier unlisted one of the same person, which would otherwise take a
    public update off the count the day it was added. Nothing names a person or a case."""
    since = today - dt.timedelta(days=29)
    first: dict[tuple[str, str, str], tuple[dt.date, dt.date | None, bool]] = {}
    for e in events:
        on, form, code, key = _day(e.get("on")), str(e.get("form") or ""), str(e.get("code") or ""), str(e.get("key") or "")
        # An `unnumbered` day (a sheet's FTA0, the first or the third) can't time a code's first.
        if not (on and form and code and key) or on > today or e.get("unnumbered"):
            continue
        held, known = first.get((form, code, key)), bool(e.get("listed"))
        if held is None or (not known, on) < (not held[2], held[0]):
            first[(form, code, key)] = (on, _day(e.get("filed")), known)
    groups: dict[tuple[str, str], list[tuple[dt.date, dt.date | None, bool]]] = {}
    for (form, code, _key), v in first.items():
        groups.setdefault((form, code), []).append(v)
    rows = []
    for (form, code), seen in groups.items():
        # Under FLOOR people a code stays off the table: one person's code (maybe typed by hand, maybe on a private
        # timeline) would point at them. The same floor holds the recent count.
        shown = [(on, filed) for on, filed, known in seen if known]
        rest = sorted(((on, filed) for on, filed, known in seen if not known), key=lambda v: (v[0], v[1] or v[0]))
        people = len(shown) + whole_fives(len(rest))
        if people < FLOOR:
            continue
        took = lambda vs: [(on - filed).days for on, filed in vs if filed and 0 <= (on - filed).days <= ACCOUNT_DAYS_MAX]  # noqa: E731
        days = took(shown) + fives(took(rest))
        q = _quartiles(days) if len(days) >= FLOOR else None
        recent = sum(on >= since for on, _ in shown) + whole_fives(sum(on >= since for on, _ in rest))
        rows.append({"form": form, "code": code, "people": people, "last30": recent if recent >= FLOOR else None,
                     "dated": len(days), "median": q[1] if q else None, "p25": q[0] if q else None,
                     "p75": q[2] if q else None})
    rows.sort(key=lambda r: (-r["people"], r["form"], r["code"]))
    return {"asOf": today.isoformat(), "floor": FLOOR, "codes": rows}


SILENT_KEY = "silent-updates"
#: The days the silent updates' figure covers, today last.
SILENT_DAYS = 60


def silent_update_view(events: list[dict], today: dt.date) -> dict | None:
    """The silent updates people noted (a day their case's record changed in USCIS's system with no new status; the
    events with no code, scripts/lib_reported_updates.py events_of), each keyed by its merged case: for each of the last
    SILENT_DAYS days, how many people saw one, each person once a day, those the search doesn't list by fives. None
    under FLOOR people in all."""
    start = today - dt.timedelta(days=SILENT_DAYS - 1)
    seen: dict[tuple[dt.date, str], bool] = {}
    for e in events:
        on, key = _day(e.get("on")), str(e.get("key") or "")
        if on and key and start <= on <= today:
            seen[(on, key)] = seen.get((on, key), False) or bool(e.get("listed"))

    def count(rows: list[tuple[str, bool]]) -> int:
        """Distinct people: the listed ones singly, the rest by fives."""
        known = {k for k, listed in rows if listed}
        return len(known) + whole_fives(len({k for k, _ in rows} - known))

    people = count([(k, listed) for (_, k), listed in seen.items()])
    if people < FLOOR:
        return None
    days = [start + dt.timedelta(days=i) for i in range(SILENT_DAYS)]
    return {"asOf": today.isoformat(), "people": people,
            "days": [{"day": d.isoformat(), "people": count([(k, listed) for (on, k), listed in seen.items() if on == d])}
                     for d in days]}


#: The account updates' figures, one for everyone and one for each group of them: "updates:all", "updates:form:<form>",
#: "updates:code:<code, or silent>", "updates:category:<code>", "updates:country:<name>", "updates:office:<code>", "updates:center:<code>" and
#: "updates:office-category:<office>:<code>".
UPDATES_KEY = "updates:"
UPDATE_DAYS = 60
UPDATE_MONTHS = 12
#: The days after an update within which what came next is counted.
NEXT_WITHIN = (14, 30)
AFTER_WITHIN = 30
#: "Before an approval": this many spans of this many days, newest last, the approval day in none.
BEFORE_SPANS, BEFORE_DAYS = 6, 14


def _blend(values: list[tuple[bool, object]]) -> list:
    """(listed, value) pairs as they join a figure: the listed ones one by one, the rest sorted and in fives."""
    return [v for listed, v in values if listed] + fives(sorted(v for listed, v in values if not listed))


def _count(flags: list[bool]) -> int:
    """How many, from each one's `listed`."""
    return sum(flags) + whole_fives(len(flags) - sum(flags))


def _middle(values: list[tuple[bool, int]]) -> dict | None:
    """{n, p25, median, p75}, or None under FLOOR values."""
    got = _blend(values)
    if len(got) < FLOOR:
        return None
    low, median, high = _quartiles(got)
    return {"n": len(got), "p25": low, "median": median, "p75": high}


def _from_enough(values: list[tuple[str, bool, object]]) -> list[tuple[bool, object]]:
    """(person, listed, value) triples as (listed, value) pairs a figure may use. One person can have many updates, so the
    floor counts people: none under FLOOR of them, and the unlisted ones' join only when FLOOR of them have a value here."""
    unlisted = {who for who, listed, _ in values if not listed}
    kept = [v for v in values if v[1] or len(unlisted) >= FLOOR]
    return [(listed, value) for _, listed, value in kept] if len({who for who, _, _ in kept}) >= FLOOR else []


def update_view(group: list[tuple[dict, list[dict]]], today: dt.date) -> dict | None:
    """One group's figures: `group` pairs each person (lib_reported_updates.people) with their rows in it. None under
    FLOOR people, and every figure inside it is over FLOOR people of its own (_from_enough)."""
    total = _count([p["listed"] for p, _ in group])
    if total < FLOOR:
        return None
    rows = [(p["key"], p["listed"], r) for p, own in group for r in own]

    def over(value, keep=lambda r: True) -> list[tuple[bool, object]]:
        """What one figure reads off the rows `keep` takes."""
        return _from_enough([(who, listed, value(r)) for who, listed, r in rows if keep(r)])

    def many(keep) -> int:
        return _count([listed for listed, _ in over(lambda r: None, keep)])

    start = today - dt.timedelta(days=UPDATE_DAYS - 1)
    on_day: dict[str, dict[str, bool]] = {}
    for who, listed, r in rows:
        on_day.setdefault(r["on_day"], {})[who] = listed
    days = [(start + dt.timedelta(days=i)).isoformat() for i in range(UPDATE_DAYS)]

    # Each person's first update counted from a filing day, and how long after that filing their record can be followed.
    firsts = []
    for p, own in group:
        timed = [r for r in own if r["days_in"] is not None]
        if timed:
            first = min(timed, key=lambda r: r["days_in"])
            firsts.append((p["listed"], first["days_in"], first["days_in"] + first["followed"].days))
    by_month = []
    for month in range(1, UPDATE_MONTHS + 1):
        limit = round(month * WIDE_DAYS / UPDATE_MONTHS)
        of = [(listed, first) for listed, first, reach in firsts if reach >= limit]
        if _count([listed for listed, _ in of]) >= FLOOR:
            by_month.append({"month": month, "of": _count([listed for listed, _ in of]),
                             "had": _count([listed for listed, first in of if first <= limit])})

    # What came next, and an approval: over the updates that came before the decision, each counted until the day the
    # record stops (share_curve). A share is over the public posts alone.
    waiting = [(who, r) for who, listed, r in rows if listed and not r["ended"]]
    then = [(r["next_days"], r["next_step"]) if r["next_step"] else (r["followed"].days, None) for _, r in waiting]
    steps_next = []
    for step in dict.fromkeys(r["next_step"] for *_, r in rows if r["next_step"]):
        came = over(lambda r: r["next_days"], lambda r, step=step: r["next_step"] == step)
        if _count([listed for listed, _ in came]) < FLOOR:
            continue
        public = len({who for who, r in waiting if r["next_step"] == step}) >= FLOOR
        steps_next.append({"step": step, "n": _count([listed for listed, _ in came]),
                           "median": (_middle(came) or {}).get("median"),
                           **{f"in{d}": share_by(then, d, step) if public else None for d in NEXT_WITHIN}})
    steps_next.sort(key=lambda s: (-s["n"], s["step"]))

    stages = [{"stage": stage, "updates": n} for stage in dict.fromkeys(r["stage"] for *_, r in rows if r["stage"])
              if (n := many(lambda r, stage=stage: r["stage"] == stage)) >= FLOOR]
    stages.sort(key=lambda s: (-s["updates"], s["stage"]))

    # For each stage cases have gone through: how many of these people noted an update while in it, and how many each.
    between = []
    for stage in dict.fromkeys(name for *_, r in rows for name in sorted(r["passed"])):
        went = [(p["listed"], sum(r["stage"] == stage for r in own)) for p, own in group
                if any(stage in r["passed"] for r in own)]
        noted = [(listed, n) for listed, n in went if n]
        had = _count([listed for listed, _ in noted])
        if had >= FLOOR:
            between.append({"stage": stage, "of": _count([listed for listed, _ in went]), "had": had,
                            "median": (_middle(noted) or {}).get("median")})
    between.sort(key=lambda s: s["stage"])

    # Updates before an approval, over cases approved long enough after filing to have every span.
    def long_enough(r: dict) -> bool:
        return bool(r["approved"] and r["filed"]) and (r["approved"] - _day(r["filed"])).days >= BEFORE_SPANS * BEFORE_DAYS

    approved_people = _count(list({who: listed for who, listed, r in rows if long_enough(r)}.values()))
    before = None
    if approved_people >= FLOOR:
        lead = over(lambda r: r["to_approval"], long_enough)
        before = {"people": approved_people, "days": BEFORE_DAYS,
                  "updates": [_count([listed for listed, left in lead
                                      if left and (span - 1) * BEFORE_DAYS < left <= span * BEFORE_DAYS])
                              for span in range(BEFORE_SPANS, 0, -1)]}
    # How many updates each of those people noted from filing to the day before their approval.
    until_approval = _middle([
        (p["listed"], sum(1 for r in own if long_enough(r) and r["to_approval"] and r["days_in"] is not None))
        for p, own in group if any(map(long_enough, own))])
    # The other direction: the share of updates an approval came after.
    until = [(r["to_approval"], True) if r["approved"] else (r["followed"].days, False) for _, r in waiting]
    share = share_by(until, AFTER_WITHIN) if len({who for who, _ in waiting}) >= FLOOR else None
    after = None if share is None else {"days": AFTER_WITHIN, "of": len(until), "share": share}

    return {
        "asOf": today.isoformat(), "floor": FLOOR, "people": total,
        "updates": many(lambda r: True), "silent": many(lambda r: r["sort"] == "silent"),
        "perPerson": _middle([(p["listed"], len(own)) for p, own in group]),
        "first": _middle([(listed, first) for listed, first, _ in firsts]),
        "gap": _middle(over(lambda r: r["gap"], lambda r: r["gap"])),
        "days": [{"day": d, "people": _count(list(on_day.get(d, {}).values()))} for d in days],
        "byMonth": by_month, "next": steps_next, "stages": stages, "between": between, "before": before, "after": after,
        "untilApproval": until_approval,
    }


def update_summaries(who: list[dict], today: dt.date) -> dict[str, dict]:
    """Every group's figures by its key, a group with fewer than FLOOR people left out."""
    groups: dict[str, list[tuple[dict, list[dict]]]] = {}
    for p in who:
        keys = ["all"]
        if p["category_code"] != "unsaid":
            keys.append(f"category:{p['category_code']}")
        if p["country"]:
            keys.append(f"country:{p['country']}")
        if p["office"]:
            keys.append(f"office:{p['office']}")
            if p["category_code"] != "unsaid":
                keys.append(f"office-category:{p['office']}:{p['category_code']}")
        if p["center"]:
            keys.append(f"center:{p['center']}")
        for key in keys:
            groups.setdefault(key, []).append((p, p["rows"]))
        # Its updates on one form, and its silent ones or those with one code, are each a group of rows of their own.
        for name, of in (("form", lambda r: r["form"]), ("code", lambda r: r["code"] or r["sort"])):
            for value in dict.fromkeys(map(of, p["rows"])):
                groups.setdefault(f"{name}:{value}", []).append((p, [r for r in p["rows"] if of(r) == value]))
    return {UPDATES_KEY + key: view for key, group in groups.items() if (view := update_view(group, today))}


# The three details an NIW or EB-1 timeline may add (convex/lib/communityTimeline.ts WORK_DETAILS): the field of work,
# research or industry, and who filed. They reach this module in their own list, never beside a date
# (build_reported_cases.detail_row), and leave it as totals only: for each category apart, the decided share approved
# by each value of each detail. A group shows from DETAIL_FLOOR decided cases: below ten, one person's decision moves the
# share by more than ten points, so the figure would say more about that person than about the group.
DETAILS_KEY = "niw-eb1-details"
DETAIL_FLOOR = 10
DETAILS = ("workField", "workSector", "filedBy")
DETAIL_CATEGORIES = (("niw", "EB-2 NIW"), ("eb1", "EB-1"))


def detail_view(rows: list[dict], today: dt.date) -> dict:
    """The NIW's and EB-1's decided share approved by each value of each detail, with its count and Wilson 95% interval
    (percent), only for groups with DETAIL_FLOOR decided cases or more. A dependent's timeline is the main applicant's
    petition again, so it's left out; one still waiting is on neither side."""
    out: dict = {"today": today.isoformat(), "floor": DETAIL_FLOOR}
    for key, category in DETAIL_CATEGORIES:
        own = [r for r in rows if r.get("category") == category and not r.get("dependent")
               and r.get("decision") in ("approved", "denied")]
        groups = []
        for detail in DETAILS:
            for value in sorted({r[detail] for r in own if r.get(detail)}):
                group = [r for r in own if r.get(detail) == value]
                approved = sum(1 for r in group if r["decision"] == "approved")
                if len(group) < DETAIL_FLOOR:
                    continue
                low, high = wilson_interval(approved, len(group))
                groups.append({"detail": detail, "value": value, "decided": len(group), "approved": approved,
                               "share": approved_share_of_decisions(approved, len(group) - approved),
                               "low": low, "high": high})
        out[key] = groups
    return out


# Asylum cases, shared or saved (convex/lib/asylumTimeline.ts), whose totals follow stricter rules than any other report's. The
# rules are set once, in scripts/data/asylum_figure_rules.json, with what the Privacy Policy promises.
ASYLUM_KEY = "asylum"
ASYLUM_WAITS = ("filedToFingerprints", "filedToInterview", "interviewToDecision", "filedToDecision")
ASYLUM_OUTCOMES = ("granted", "referred", "denied")
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "asylum_figure_rules.json"), encoding="utf-8") as _f:
    ASYLUM_RULES = json.load(_f)


def _one_source_enough(rows: list, source, enough) -> bool:
    """Whether the rows of any one source are `enough` alone: someone who posted in two places, or posted and shared here,
    may not be told as one person, so a sum across sources shows nothing by itself."""
    by: dict = {}
    for r in rows:
        by.setdefault(source(r), []).append(r)
    return any(map(enough, by.values()))


def _asylum_people(rows: list[dict]) -> int:
    """How many people a figure over these cases is from, or 0 where it may not show. The site's own cases, or one place's
    posts, must be enough alone (`_one_source_enough`)."""
    return len({r["person"] for r in rows}) if _one_source_enough(rows, lambda r: r.get("from"), _enough_people) else 0


def _enough_people(rows: list[dict]) -> bool:
    """Whether these are `minPeople` or more, `minOutside` of them outside any one account or connection, since a firm's own
    clients alone are no public figure. People, never timelines: one connection may have shared up to three. Rows from
    before `heldBy` count an account as one person, so each person is their own holder."""
    held_by: dict[int | str, set[int | str]] = {}
    for r in rows:
        for holder in r.get("heldBy") or [r["person"]]:
            held_by.setdefault(holder, set()).add(r["person"])
    people = {r["person"] for r in rows}
    return len(people) >= ASYLUM_RULES["minPeople"] and all(len(people - own) >= ASYLUM_RULES["minOutside"] for own in held_by.values())


def _rounded(count: int) -> int:
    """A count as it's stored and printed, "this many or more": down to a multiple of `countsTo`, so one report added or
    taken back under an edge changes no number anywhere."""
    return count - count % ASYLUM_RULES["countsTo"]


def _enough_moved(total: int, last: int) -> bool:
    """Whether `minDecisionsMoved` decisions or more, net, came or went since the version that gave `last`. `last` is rounded
    down, so that version may have held up to `countsTo` - 1 more: a rise has to clear those too, or one report that takes
    24 to 25 would publish a version that shows how its case ended."""
    moved = ASYLUM_RULES["minDecisionsMoved"]
    return total <= last - moved or total >= last + moved + ASYLUM_RULES["countsTo"] - 1


def _marks(rows: list[dict], inputs: tuple[str, ...]) -> list[str]:
    """The mark of each fact these rows give a figure made from `inputs` (asylumFactMarks in convex/caseFigures.ts)."""
    return sorted({m for r in rows for i in inputs for m in r["factMarks"][i]})


def _asylum_wait(rows: list[dict], wait: str, *at: str) -> dict | None:
    """The median in whole weeks over one wait a person, how many people or more that is and the marks it `held`, or None where
    it may not show. Every row of theirs is held, the one counted or not, so that which one was counted is never seen. `at`
    names what else the figure reads of a row (its office). A row with no mark for something used counts for nothing: a
    figure holding it couldn't be taken down once it left."""
    used = (wait, *at)
    took = [r for r in rows if isinstance(r.get(wait), int) and all(i in r["factMarks"] for i in used)]
    people = _asylum_people(took)
    if not people:
        return None
    return {"id": wait, "weeks": round(statistics.median(r[wait] for r in _one_each(took)) / 7), "people": _rounded(people), "held": _marks(took, used)}


def _one_each(rows: list[dict]) -> list[dict]:
    """One case for each person, the one that tells most: a connection may have shared three, which would be three of the
    decisions a count needs."""
    fullest: dict[int | str, dict] = {}
    for r in sorted(rows, key=len, reverse=True):
        fullest.setdefault(r["person"], r)
    return list(fullest.values())


def _asylum_outcomes(rows: list[dict], today: dt.date, stored: dict) -> tuple[dict | None, int]:
    """How the cases ended, one decision a person, and the rounded total the last published version gave. A new version is published only
    once the count has moved far enough from that one, up or down, so one report shared or removed never shows as one
    changed number. Until then the published counts stay, or stay away once a decision they held has left (`_still_held`)."""
    ended = [r for r in rows if r.get("outcome") in ASYLUM_OUTCOMES and "outcome" in r["factMarks"]]
    decided = _one_each(ended)
    count = {o: sum(1 for r in decided if r["outcome"] == o) for o in ASYLUM_OUTCOMES}
    total, last = len(decided), int(stored.get("lastDecisions") or 0)
    if total < ASYLUM_RULES["minDecisions"] or not _asylum_people(decided):
        return None, last
    if last and not _enough_moved(total, last):
        return stored.get("outcomes"), last
    told = _rounded(total)
    return {"asOf": today.isoformat(), **{o: _rounded(n) for o, n in count.items()}, "total": told, "held": _marks(ended, ("outcome",))}, told


def _still_held(published: dict, here: set[str]) -> dict:
    """A published version without each figure that a fact it used has left: counting switched off, a case or an account
    deleted, a shared timeline taken back, or a date, office or ending it used changed or cleared. Such a figure is taken down whole and never worked out again before the
    next version, because the difference between the two would show what the one that left had said."""
    stands = lambda figure: bool(figure.get("held")) and here.issuperset(figure["held"])  # noqa: E731
    offices = [{**o, "waits": waits} for o in published["offices"] if (waits := [w for w in o["waits"] if stands(w)])]
    ended = published["outcomes"]
    return {**published, "all": [w for w in published["all"] if stands(w)], "offices": offices, "outcomes": ended if ended and stands(ended) else None}


def asylum_view(rows: list[dict], today: dt.date, stored: dict | None) -> dict:
    """The asylum totals: each wait's median over everyone, with how many people; each office's medians alone, with no
    count beside them; and how cases ended, for all offices together. `stored` is the version published before: until it's
    `rebuildDays` old nothing is worked out again, so comparing two versions never shows what one report changed that day, and
    a figure only ever goes (`_still_held`). A row with no mark, from an older Convex, counts in nothing."""
    rows = [r for r in rows if r.get("factMarks")]
    published = _still_held(stored, {m for r in rows for marks in r["factMarks"].values() for m in marks}) if stored else None
    if published and today < dt.date.fromisoformat(published["builtOn"]) + dt.timedelta(days=ASYLUM_RULES["rebuildDays"]):
        return published
    everyone = [got for w in ASYLUM_WAITS if (got := _asylum_wait(rows, w))]
    offices = []
    for office in sorted({r["office"] for r in rows if r.get("office")}):
        here = [r for r in rows if r.get("office") == office]
        waits = [{k: v for k, v in got.items() if k != "people"} for w in ASYLUM_WAITS if (got := _asylum_wait(here, w, "office"))]
        if waits:
            offices.append({"id": office, "waits": waits})
    outcomes, last = _asylum_outcomes(rows, today, published or {})
    return {"builtOn": today.isoformat(), "all": everyone, "offices": offices, "outcomes": outcomes, "lastDecisions": last}


# A public sheet's own words for a status, by the family the share form offers (lib_reported_cases.HELD_STATUSES).
HELD_WORDS = (("h1b", "H1B"), ("h4", "H4"), ("l", "L[12][AB]?"), ("f", "F[12]"), ("j", "J[12]"), ("o", "O[13]"), ("tn", "T[ND]"), ("e", "E[123]"))
_HELD_RE = re.compile("|".join(rf"(?P<{k}>(?:{words})\b)" for k, words in HELD_WORDS))


def held_status(c: dict) -> str | None:
    """The status a person held while they waited: their pick on the timeline they shared here, else what a public sheet's
    row says. None for a status the form doesn't offer (TPS, a visitor's), which no figure here names."""
    if c.get("held_status"):
        return c["held_status"]
    said = _HELD_RE.match(str(c.get("nonimmigrant_status") or "").upper().replace("-", ""))
    return said.lastgroup if said else None


def other_frames(figure) -> dict:
    """`figure(days)` for every frame a reader can pick besides the standing one, by its key ({"3": ..., "all": ...})."""
    return {key: figure(days) for key, days in FRAME_DAYS.items() if key != STANDING_FRAME}


def group_wait(step_id: str, shown: list[dict], more: list[dict], today: dt.date, days: int | None = WIDE_DAYS) -> dict:
    """How long one group's step took over the last `days` days (None for any time): {"n", "median", "p25", "p75"}, each None under FLOOR people. `more`,
    the people our lists don't show, join by fives."""
    step = next(s for s in STEPS + SIDE_STEPS if s["id"] == step_id)
    recent = lambda rows: sorted((e, d) for e, d in spans(rows, step) if 0 <= (today - e).days and (days is None or (today - e).days < days))  # noqa: E731
    took = [d for _, d in recent(shown)] + [d for _, d in fives(recent(more))]
    if len(took) < FLOOR:
        return {"n": None, "median": None, "p25": None, "p75": None}
    p25, median, p75 = _quartiles(took)
    return {"n": len(took), "median": median, "p25": p25, "p75": p75, **_beside(took)}


TPS_COUNTRY_FLOOR = 20  # people before a country's TPS wait shows
MONTH_DAYS = 30


def tps_country_view(quiet: list[dict], today: dt.date, days: int | None = WIDE_DAYS) -> list[dict]:
    """TPS on Form I-821, filed to approved, by the country it's for, as the people who shared a TPS timeline here gave it
    (`tps_country`, which no listed case carries). The largest group first.

    PRIVACY. The public list gives a TPS case's days to the day, so a country's own days could be matched to a row and tell
    whose it is. So a country needs TPS_COUNTRY_FLOOR people, and gives its figures in whole months: no quartile, no day."""
    by: dict[str, list[dict]] = {}
    for c in quiet:
        if c.get("tps_country"):
            by.setdefault(c["tps_country"], []).append(c)
    waits = {code: group_wait("i821", [], rows, today, days) for code, rows in by.items()}
    months = lambda days: round(days / MONTH_DAYS)  # noqa: E731
    shown = [{"id": code, "n": w["n"], "months": months(w["median"]), **{k: months(w[k]) for k in ("mean", "p90") if k in w}}
             for code, w in waits.items() if (w["n"] or 0) >= TPS_COUNTRY_FLOOR]
    return sorted(shown, key=lambda c: (-c["n"], c["id"]))


def _by_held_status(rows: list[dict]) -> dict[str, list[dict]]:
    """The employment-based cases by the status each person held, those that name none left out."""
    by: dict[str, list[dict]] = {}
    for c in rows:
        if (status := held_status(c)) and case_basis(c) == "employment":
            by.setdefault(status, []).append(c)
    return by


def held_status_view(cases: list[dict], today: dt.date, quiet: list[dict], days: int | None = WIDE_DAYS) -> list[dict]:
    """Employment-based cases by the status held while they waited: the days from the I-485's filing to its approval over
    the last year, and how many of the people who shared a timeline here and have an I-140 or an I-485 decided had a
    request for evidence (the form asks; a public sheet mostly doesn't say, so its rows are in no such count). Each only
    over FLOOR people or more, and `quiet`, who are one timeline a person, join by fives."""
    out = []
    listed, others = _by_held_status(cases), _by_held_status(quiet)
    for status in HELD_STATUSES:
        shown, more = listed.get(status, []), others.get(status, [])
        wait = group_wait("i485-gc", shown, more, today, days)
        decided = lambda c: min((c[f"{x}_decided"] for x in ("i140", "i485") if c.get(f"{x}_decided") and c.get(f"{x}_decision") in ("approved", "denied")), default=None)  # noqa: E731
        asked = fives(sorted((c for c in more if c.get("held_rfe") and decided(c)), key=lambda c: (decided(c), c["held_rfe"])))
        if wait["n"] is None and not asked:
            continue
        out.append({"id": status, **wait,
                    "asked": len(asked) or None, "rfes": sum(1 for c in asked if c["held_rfe"] == "yes") if asked else None})
    return out


def noid_outcomes(cases: list[dict], quiet: list[dict]) -> dict | None:
    """Notices of intent to deny on an I-140 or an I-485, counted apart from requests for evidence: how many are
    reported, how many have a decision since, and how many of those were approved. A person can report one on each form,
    so the floors count people: None under FLOOR of them, no outcome until FLOOR have one decided, and `quiet` join each
    count by whole groups of five people."""
    def ends(c: dict) -> list[str]:
        said = [(c.get("i140_noid_end") or ("pending" if c.get("i140_rfe") == "noid" else None), c.get("i140_decision")),
                (c.get("i485_noid_end"), c.get("i485_decision"))]
        return [end if end != "pending" else d if d in ("approved", "denied") else "pending" for end, d in said if end]

    def people(known: bool) -> list[list[str]]:
        """Each person's notices, or only the decided ones: the listed people's, and the rest's by fives."""
        said = lambda cs: [es for c in cs if (es := [e for e in ends(c) if not known or e != "pending"])]  # noqa: E731
        return said(cases) + fives(said(quiet))

    reported, decided = people(False), people(True)
    if len(reported) < FLOOR:
        return None
    known = [e for es in decided for e in es]
    enough = len(decided) >= FLOOR
    return {"reported": sum(map(len, reported)), "decided": len(known) if enough else None, "approved": known.count("approved") if enough else None}


# A sheet people join once they're called to an interview (scripts/data/community_sheets.json): none of its rows could be waived.
INTERVIEWS_ONLY = frozenset({"eb-interview-list"})


def interview_share(cases: list[dict], today: dt.date, quiet: list[dict], days: int | None = WIDE_DAYS) -> dict | None:
    """Of the I-485s approved in the last `days` days (None for any time) whose report says how the interview went, how many USCIS approved without
    one: None until FLOOR people say. `quiet` join each answer by fives, so neither count, nor the one less the other, singles
    one out. Never drawn by year: most reports of the older approvals come from a survey that asked only for the interview's day."""
    def waived(c: dict) -> bool | None:
        """Whether an approval came without an interview, or None when its report doesn't say, couldn't have said so, or gives
        both answers. One set for after the approval was never held."""
        decided, met = c.get("i485_decided"), c.get("interview")
        approved_on = _when(decided)[0] if _approved(c, "i485_decided") else None
        if not approved_on or not 0 <= (today - approved_on).days or (days is not None and (today - approved_on).days >= days) or INTERVIEWS_ONLY.issuperset(c.get("sources") or ("unknown",)):
            return None
        if met:
            size = min(len(met), len(decided))  # a month and a day compare as months
            return False if c.get("interview_how") != "waived" and met[:size] <= decided[:size] else None
        return c["interview_how"] == "waived" if c.get("interview_how") else None

    def count(answer: bool) -> int:
        said = lambda rows: sum(waived(c) is answer for c in rows)  # noqa: E731
        return said(cases) + whole_fives(said(quiet))

    without = count(True)
    answered = without + count(False)
    return {"answered": answered, "waived": without} if answered >= FLOOR else None


def all_summaries(cases: list[dict], today: dt.date, reports: list[dict] | None = None,
                  events: list[dict] | None = None, silent: list[dict] | None = None,
                  details: list[dict] | None = None, quiet: list[dict] | None = None) -> dict[str, dict]:
    """Every stored summary by its key: "all" (employment-based), "family", "priority-dates", "office:<code>", "post:<slug>", and the consulate reports' own when
    they were read ("reports:..." and "since-pause"; None when the export didn't send them), the account updates'
    ("account-codes", when the export sent the timelines' updates), and the NIW and EB-1 details' (DETAILS_KEY, when
    the export sent them). `cases` are the ones the search lists (build_reported_cases.py public_cases); `quiet`, the
    rest: timelines shared on this site, listed on the board or not, and saved cases that count (quiet_cases)."""
    listed = prepared(green_card_cases(cases))
    quiet = prepared(green_card_cases(quiet or []))
    out = {"all": summarize(listed, today, quiet=quiet), "family": summarize(listed, today, basis="family", quiet=quiet),
           "priority-dates": priority_date_view(listed, today, quiet)}
    # Both forms and both kinds of case, as the page's section on requests for evidence covers them.
    out["all"]["noids"] = noid_outcomes(listed, quiet)
    out["all"]["heldStatuses"] = held_status_view(listed, today, quiet)
    out["all"]["heldStatusFrames"] = other_frames(lambda days: held_status_view(listed, today, quiet, days))
    # Only once a country has a figure, so the summary holds nothing of it while no TPS timeline can be shared.
    countries = tps_country_view(quiet, today)
    frames = other_frames(lambda days: tps_country_view(quiet, today, days))
    if countries or any(frames.values()):
        out["all"]["tpsCountries"], out["all"]["tpsCountryFrames"] = countries, frames
    out.update({f"office:{k}": v for k, v in office_summaries(listed, today, quiet=quiet).items()})
    out["centers"] = center_summaries(listed, today, quiet)
    out[STEP_PLACES_KEY] = step_places(listed, today, quiet)
    out.update({f"office-family:{k}": v for k, v in office_summaries(listed, today, family=True, quiet=quiet).items()})
    out.update({f"post:{k}": v for k, v in post_summaries(listed, today, quiet).items()})
    if reports is not None:
        out.update(report_summaries(reports, today))
        # It reads the reports too, so it's made with them, and kept as it was when they weren't sent.
        out[SINCE_PAUSE_KEY] = since_pause(listed, reports, today)
    if events is not None:
        out[ACCOUNT_CODES_KEY] = account_code_view(events, today)
    if silent is not None:
        view = silent_update_view(silent, today)
        if view is not None:
            out[SILENT_KEY] = view
    if details is not None:
        out[DETAILS_KEY] = detail_view(details, today)
    return out
