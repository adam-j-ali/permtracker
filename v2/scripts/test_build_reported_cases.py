"""The reported-cases builder (scripts/build_reported_cases.py): how each stored source becomes merge records.

Every row here is made up. Run: python3 scripts/test_build_reported_cases.py
"""
from __future__ import annotations

import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b
import lib_reported_updates as u  # noqa: E402
import lib_reported_summary as rs


def sheet_row(**f) -> dict:
    base = {"source": "sfv-filers", "row_no": 1, "office": "SFV", "category": "EB-2", "chargeability": "row",
            "country": "Nigeria", "priority_date": "2023-02-01", "receipt_date": "2026-06-12",
            "biometrics_date": "2026-07-08", "transfer_date": "2026-09-24", "rfe": None, "approval_date": None,
            "card_date": None, "valid_as_of": "2026-11-10"}
    return {**base, **f}


def visa_row(**f) -> dict:
    base = {"row_no": 1, "petition": "EB-2 NIW", "priority_date": "2025-03-14", "service_center": "TSC",
            "premium": "after filing", "rfe_status": "RFE Received", "rfe_dates": json.dumps(["2025-06-01"]),
            "rfe_responded": "2025-07-15", "decision": "Approved", "decision_date": "2025-09-02",
            "chargeability": "IN", "created": "2025-03-20", "updated": "2025-09-03"}
    return {**base, **f}


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    r = b.sheet_record(sheet_row())
    check(r["source"] == "sfv-filers" and r["key"] == "1", "a sheet row keeps its sheet and row")
    check(r["i485_receipt"] == "2026-06-12" and r["transfer"] == "2026-09-24", "its receipt and transfer days")
    check(r["chargeability"] == "Nigeria", "the country it names, which is rest of world")
    check(r.get("i485_decision") is None, "no approval day: no decision")
    r = b.sheet_record(sheet_row(approval_date="2026-11-03", card_date="2026-11-12", rfe="yes 2026-10-12"))
    check(r["i485_decision"] == "approved" and r["i485_decided"] == "2026-11-03", "an approval day is an approval")
    check(r["card"] == "2026-11-12" and r["i485_rfe_issued"] == "2026-10-12", "the card and the RFE's day")
    check(b.sheet_record(sheet_row(rfe="yes")).get("i485_rfe_issued") is None, "an RFE with no day gives no day")
    w = b.sheet_record(sheet_row(visa_availability="Visa available", visa_status="H1B"))
    check(w["visa_available"] is True and w["nonimmigrant_status"] == "H1B", "a visa available, and the status held")
    check(b.sheet_record(sheet_row(visa_availability="Approved"))["visa_available"] is None,
          "\"Approved\" says nothing about the visa number")
    check(b.sheet_record(sheet_row(visa_availability="Not available"))["visa_available"] is False, "not available")
    n = b.sheet_record(sheet_row(priority_date=None, priority_note="Current"))
    check(n["priority_note"] == "Current" and n["priority_date"] is None, "a priority date in words is kept as words")
    check(b.sheet_record(sheet_row(country=None, chargeability="india"))["chargeability"] == "India",
          "a sheet line with only its chargeability")

    v = b.visastats_record(visa_row())
    check(v["category"] == "EB-2 NIW" and v["center"] == "TSC" and v["premium"] == "after filing", "the petition, centre, premium")
    check(v["i140_receipt"] == "2025-03-14", "a self-petition's priority date is its filing day")
    check(v["i140_rfe_issued"] == "2025-06-01" and v["i140_rfe_answered"] == "2025-07-15", "the RFE and its answer")
    check(v["i140_decision"] == "approved" and v["i140_decided"] == "2025-09-02", "the decision and its day")
    check(v["chargeability"] == "India", "IN is India")
    check(b.visastats_record(visa_row(petition="EB-2")).get("i140_receipt") is None,
          "an EB-2 through PERM: its priority date is the PERM day, never the I-140's")
    check(b.visastats_record(visa_row(petition="O-1A")) is None, "an O-1 isn't a green card case")
    check(b.visastats_record(visa_row(petition="")) is None, "a row with no petition is left out")
    check(b.visastats_record(visa_row(premium="none"))["premium"] == "none", "premium not pursued")
    p = b.visastats_record(visa_row(decision="Pending", decision_date=None))
    check(p["i140_decision"] == "pending" and p.get("i140_decided") is None, "a pending petition has no decision day")
    check(b.visastats_record(visa_row(rfe_responded="Yes, sent"))["i140_rfe_answered"] is None,
          "an answer in words gives no day")
    check(b.visastats_record(visa_row(chargeability="IRN"))["chargeability"] == "Iran", "IRN is Iran")
    check(b.visastats_record(visa_row())["i140_rfe"] == "rfe"
          and b.visastats_record(visa_row(rfe_status="Never Received"))["i140_rfe"] == "none"
          and b.visastats_record(visa_row(rfe_status="NOID Received"))["i140_rfe"] == "noid"
          and b.visastats_record(visa_row(rfe_status=None))["i140_rfe"] is None, "whether an RFE or a NOID came")
    check(b.visastats_record(visa_row(chargeability="ROW"))["chargeability"] == "ROW", "ROW stays rest of world")

    # End to end: the sheet's row and a matching post are one case; VisaStats' rows are their own.
    post = {"source": "reddit", "key": "c1", "person": "h1", "as_of": "2026-11-04", "office": "SFV",
            "i485_receipt": "2026-06-12", "biometrics": "2026-07-08", "transfer": "2026-09-24",
            "i485_decision": "approved", "i485_decided": "2026-11-03"}
    cases, counts = b.build_cases({"sheets": [sheet_row(), sheet_row(row_no=2, receipt_date="2026-05-01")],
                                   "visastats": [visa_row(), visa_row(row_no=2, petition="O-1B")],
                                   "posts": [post]})
    check(len(cases) == 3, "two sheet rows and one VisaStats case: three cases")
    merged = next(c for c in cases if len(c["sources"]) == 2)
    check(merged["i485_decided"] == "2026-11-03" and merged["category"] == "EB-2", "the post's approval joined")
    check(counts == {"records": 4, "left_out": 1, "cases": 3, "people": 3, "merged": 1, "likely": 0,
                     "possible_dupes": 0, "lone": 0}, f"the counts say what happened: {counts}")
    check(merged["as_of"] == "2026-11-10", "the case is as of its newest source's day")
    row = b.case_row(merged, 1)
    check(json.loads(row["source_names"]) == ["reddit", "sfv-filers"] and row["shows"] == 1, "the stored row")
    check(set(b.COLUMNS) == set(row), "the stored row has every column and nothing else")

    # The same cases read back from the database (every integer a string, a new build stamp) change no office.
    stored = [{k: (str(v) if isinstance(v, int) else v) for k, v in b.case_row(c, 1).items()} for c in cases]
    rebuilt = [b.case_row(c, 2) for c in cases]
    check(b.office_digests(stored) == b.office_digests(rebuilt), "a rebuild that changed nothing refreshes nothing")
    moved = [{**rebuilt[0], "transfer": "2026-09-30"}, *rebuilt[1:]]
    check(b.office_digests(moved)["SFV"] != b.office_digests(rebuilt)["SFV"], "a changed day refreshes its office")
    check(b.list_digest(stored) == b.list_digest(rebuilt), "the whole list: a rebuild that changed nothing changes nothing")
    officeless = [{**r, "office": None} for r in rebuilt]
    later = [{**officeless[0], "i140_decided": "2026-10-01"}, *officeless[1:]]
    check(b.office_digests(later) == b.office_digests(officeless) and b.list_digest(later) != b.list_digest(officeless),
          "a change to a case with no office still changes the whole list (the overview and the I-140 page read it)")
    tl = b.post_record({"source": "timeline", "key": "t1", "checked": "1", "shows": "0", "transfer": "2026-01-02",
                        "card": None})
    check(tl["checked"] is True and tl["shows"] is False and "card" not in tl, "a stored 0 is false, a null is gone")

    # Our own timelines and consulate reports, from Convex's export.
    tl = {"id": "t1", "public": True, "updatedAt": 1795118400000, "category": "eb2-niw", "country": "india",
          "route": "adjustment", "premium": True, "premiumOn": "2026-02-01", "i140Center": "texas", "fieldOffice": "SFV",
          "permFiledOn": "2025-08-01", "permCertifiedOn": "2026-05-02", "i140FiledOn": "2026-01-10",
          "i140ApprovedOn": "2026-02-20", "i485FiledOn": "2026-06-12", "biometricsOn": "2026-07-08",
          "officeMovedOn": "2026-09-24", "interviewOn": "2026-10-20", "greenCardOn": "2026-11-03",
          "cardArrivedOn": "2026-11-12", "rfeForm": "i140", "rfeIssuedOn": "2026-01-30", "rfeRespondedOn": "2026-02-10"}
    r = b.timeline_record(tl)
    check(r["source"] == "timeline" and r["checked"] is True and r["shows"] is True, "a shared timeline is checked and shows")
    check(r["category"] == "EB-2 NIW" and r["chargeability"] == "India" and r["center"] == "TSC" and r["office"] == "SFV",
          "its category, country, centre and office in the merge's words")
    check(r["premium"] == "after filing", "premium asked after filing")
    check(r["perm_decided"] == "2026-05-02" and r["perm_decision"] == "approved", "DOL's certification")
    check(r["transfer"] == "2026-09-24" and r["i485_decided"] == "2026-11-03" and r["card"] == "2026-11-12",
          "the transfer, the approval and the card")
    check(r["i140_rfe_issued"] == "2026-01-30" and r["i140_rfe_answered"] == "2026-02-10" and r.get("i485_rfe_issued") is None,
          "an I-140 RFE lands on the I-140")
    check(r["as_of"] == "2026-11-19", "as of its last change, an Eastern day")
    fam_cases, _ = b.build_cases({"timelines": [{**tl, "id": "f1", "category": "family-ir", "i130FiledOn": "2025-01-02"}]})
    emp_cases, _ = b.build_cases({"timelines": [{**tl, "id": "f1", "category": "eb2"}]})
    check(len(fam_cases) == 1 and fam_cases[0].get("category") == "Family" and len(emp_cases) == 1,
          "a family-based timeline joins the list as Family, as the readers' family cases do")
    # Which family category it is stays beside the group's word, in the merge and its lines.
    check(fam_cases[0].get("family_line") == "IR" and emp_cases[0].get("family_line") is None
          and b.timeline_record({**tl, "category": "f2b"})["family_line"] == "F2B", "a family timeline keeps its own category")
    papers = b.timeline_record({**tl, "i485jApprovedOn": "2026-09-01", "papers": [
        {"kind": "opt", "filedOn": "2026-01-02", "decidedOn": "2026-03-04", "cardOn": "2026-03-12", "premium": False},
        {"kind": "i539-student", "filedOn": "2026-02-02", "premium": True}, {"kind": "i485j", "filedOn": "2026-08-01"},
        {"kind": "perm-rfi", "filedOn": "2025-11-01", "decidedOn": "2025-11-20"}, {"kind": "new-kind", "filedOn": "2026-01-01"}]})
    check((papers["opt_filed"], papers["opt_approved"], papers["opt_card"], papers["opt_premium"]) ==
          ("2026-01-02", "2026-03-04", "2026-03-12", "none"), "an OPT work permit's days and no premium")
    check(papers["i539_kind"] == "student" and papers["i539_premium"] == "yes" and "i539_approved" not in papers, "a student's I-539")
    check((papers["i485j_filed"], papers["i485j_approved"], papers["perm_rfi"], papers["perm_rfi_answered"]) ==
          ("2026-08-01", "2026-09-01", "2025-11-01", "2025-11-20"), "a Supplement J and DOL's request")
    more = b.timeline_record({**tl, "papers": [{"kind": "i130-rfe", "filedOn": "2026-01-02", "decidedOn": "2026-02-02"},
                                               {"kind": "i129f", "filedOn": "2025-01-02"}, {"kind": "o1", "filedOn": "2026-03-02", "premium": True},
                                               {"kind": "n400", "filedOn": "2026-04-02", "decidedOn": "2026-09-02"}]})
    check((more["i130_rfe_issued"], more["i130_rfe_answered"], more["i129f_filed"], more["o1_filed"], more["o1_premium"], more["n400_oath"]) ==
          ("2026-01-02", "2026-02-02", "2025-01-02", "2026-03-02", "yes", "2026-09-02"), "an I-130's request, an I-129F and an O-1 petition")
    ead = b.timeline_record({**tl, "papers": [{"kind": "ead-asylum-renewal", "filedOn": "2026-01-02", "decidedOn": "2026-05-02", "cardOn": "2026-05-12"}]})
    check((ead["ead_asylum_filed"], ead["ead_asylum_approved"], ead["ead_asylum_card"], ead["ead_asylum_round"]) ==
          ("2026-01-02", "2026-05-02", "2026-05-12", "renewal"), "a (c)(8) work permit's days, and that it's a renewal")
    check({k for k in b.PAPER_COLUMNS if k.startswith("ead-")} == {f"ead-{k}-{r}" for k in ("asylum", "tps", "parole") for r in ("first", "renewal")},
          "the three kinds of work permit, first and renewal")
    b.build_cases({"timelines": [{**tl, "id": "p1", "papers": [{"kind": "stem-opt", "filedOn": "2026-01-02"}]}]})
    private = b.timeline_record({**tl, "public": False})
    check(private["shows"] is False, "a private timeline doesn't show")
    consular = b.timeline_record({**tl, "route": "consular", "i485FiledOn": None, "interviewOn": "2026-08-01",
                                  "greenCardOn": "2026-08-05"})
    check(consular["consular_interview"] == "2026-08-01" and consular["visa_issued"] == "2026-08-05"
          and consular["consular_outcome"] == "issued" and consular.get("interview") is None
          and consular.get("i485_decided") is None,
          "a consular timeline's interview and visa land on the consular step")
    # The day the National Visa Center found the case documentarily complete (convex/lib/communityTimeline.ts
    # NVC_DATES): Convex's export carries it only once NVC_TIMELINE_OPEN is on, and the record reads it only abroad.
    check(consular.get("nvc_complete") is None, "a consular timeline without the day has none")
    abroad = {**tl, "route": "consular", "i485FiledOn": None, "interviewOn": "2026-08-01", "greenCardOn": None,
              "nvcDocumentarilyCompleteOn": "2026-04-15"}
    check(b.timeline_record(abroad)["nvc_complete"] == "2026-04-15", "a consular timeline's documentarily complete day")
    refused = b.timeline_record({**tl, "i140ApprovedOn": None, "greenCardOn": None, "i140DeniedOn": "2026-06-01", "i485DeniedOn": "2026-07-01"})
    check([refused[k] for k in ("i140_decided", "i140_decision", "i485_decided", "i485_decision")] == ["2026-06-01", "denied", "2026-07-01", "denied"],
          f"a denial is a denial, never an approval: {refused['i140_decision']}, {refused['i485_decision']}")
    check(b.timeline_record({**tl, "i130InterviewOn": "2026-05-01"})["i130_interview"] == "2026-05-01", "an I-130's own interview")
    how = lambda **k: b.timeline_record({**tl, "interviewOn": None, **k}).get("interview_how")  # noqa: E731
    check([how(interview="waived"), how(interview="held"), how(), how(interview="held", interviewOn="2026-07-01"),
           how(interview="waived", route="consular")] == ["waived", "held", None, None, None],
          "a timeline's answer about its interview, only where no day says it was held and never for a consulate's")
    told = {**tl, "interviewOn": None, "interview": "waived"}
    posted = {"source": "reddit", "key": "c9", "person": "h9", "as_of": "2026-11-04", "i485_receipt": "2026-06-12",
              "i485_decided": "2026-11-03", "i485_decision": "approved", "interview_how": "waived"}
    once, _ = b.build_cases({"timelines": [told], "posts": [posted]})
    check(len(once) == 1 and once[0]["figures"]["interview_how"] == "waived", "a post and a timeline that both say so are one case")

    # Single steps read from posts: joined to the same person's later posts, listed and counted only with a second step.
    def one(source: str, key: str, person: str, as_of: str = "2026-11-04", **f) -> dict:
        return {"source": source, "key": key, "person": person, "as_of": as_of, **f}
    alone = one("reddit", "p1", "h1", n400_filed="2026-03-02")
    for rows, what in (([alone], "a single step"),
                       ([alone, one("reddit", "p2", "h1", n400_filed="2026-03-02")], "a repost in another room"),
                       ([alone, one("reddit", "p3", "h1", "2026-11-05", n400_filed="2026-03-03")], "an edited day")):
        held, n = b.build_cases({"posts": rows})
        check([(c["shows"], c["adds_nothing"]) for c in held] == [(False, True)] and n["lone"] == 1 and n["people"] == 0,
              f"{what} is stored, one case, never listed or counted: {n}")
        check(b.case_row(held[0], 1)["listed"] == 0 and not b.public_cases(held) and not b.quiet_cases(held), f"{what}: in no list or figure")
    joined, n = b.build_cases({"posts": [alone, one("reddit", "p4", "h1", "2026-11-20", n400_interview="2026-11-18")]})
    check(len(joined) == 1 and joined[0]["shows"] and n["lone"] == 0 and n["people"] == 1, "the later post completes it")
    two, n = b.build_cases({"posts": [alone, one("telegram", "c:1", "t1", n400_filed="2026-03-02")]})
    check(len(two) == 2 and n["lone"] == 2 and n["people"] == 0, "one shared day never proves two sources are one person")
    years, n = b.build_cases({"posts": [one("reddit", "p5", "h2", "2024-05-01", i485_receipt="2021-03-01"),
                                        one("reddit", "p6", "h2", n400_filed="2026-03-02")]})
    check(len(years) == 1 and years[0]["conflicts"] == [] and years[0]["shows"], "a green card years before an N-400 is one person")
    sheet_one, n = b.build_cases({"sheets": [sheet_row(biometrics_date=None, transfer_date=None, approval_date=None)]})
    check(n["lone"] == 0, "a sheet's row is what it always was")
    kept, _ = b.build_cases({"timelines": [{**told, "public": False}]})
    check(kept[0]["figures"]["interview_how"] == "waived" and b.case_row(kept[0], 1)["interview_how"] is None, "a private one's answer counts and is stored nowhere")
    quiet = [{"category": "Family", "i130_receipt": "2025-06-01", "i130_interview": "2026-03-01"}] * 4
    named = lambda cs: {s["id"] for s in rs.summarize(cs, b.dt.date(2026, 11, 20), basis="family")["side"]}  # noqa: E731
    check("i130-interview" not in named(quiet) and "i130-interview" in named(quiet + quiet[:1]), "its figure isn't named under five cases")
    # The day the author was told of the interview (INTERVIEW_SCHEDULED_OPEN): in how much notice people get and nowhere else.
    abroad_told = {**abroad, "id": "a0", "interviewScheduledOn": "2026-07-02", "public": True}
    told = [{**tl, "id": f"w{i}", "public": True, "permFiledOn": None, "permCertifiedOn": None, "i140FiledOn": None, "i140ApprovedOn": None, "rfeForm": None,
             "premium": None, "premiumOn": None, "officeMovedOn": None, "cardArrivedOn": None, "biometricsOn": None, "eadOn": None, "apOn": None,
             "i485FiledOn": f"2025-0{i + 1}-0{i + 1}", "interviewScheduledOn": f"2026-0{i + 2}-2{i + 3}", "interviewOn": f"2026-0{i + 3}-2{i + 3}", "greenCardOn": None}
            for i in range(5)]
    was, _ = b.build_cases({"timelines": [{**t, "interviewScheduledOn": None} for t in (*told, abroad_told)]})
    now_, _ = b.build_cases({"timelines": [*told, abroad_told]})
    plain = lambda cs: [{k: v for k, v in c.items() if k != "figures"} for c in cs]  # noqa: E731
    check(len(now_) == 6 and plain(now_) == plain(was) and [b.case_row(c, 1) for c in now_] == [b.case_row(c, 1) for c in was]
          and not any(t["interviewScheduledOn"] in json.dumps([b.case_row(c, 1) for c in now_]) for t in (*told, abroad_told)),
          "it's in no column, joins no two reports and changes no stored case")
    made = lambda cs: {s["id"]: s for k in ("steps", "side") for s in rs.summarize([c["figures"] for c in cs], b.dt.date(2026, 11, 20))[k]}  # noqa: E731
    before, after_ = made(was), made(now_)
    check(after_["notice-interview"]["allTime"] == 5 and before["notice-interview"]["allTime"] == 0
          and 28 <= after_["notice-interview"]["median"] <= 31, f"five people's notice is a figure: {after_['notice-interview']}")
    check({k for k in after_ if after_[k] != before.get(k)} == {"notice-interview"}, "and it moves no other figure: never how long the notice took to come")
    check(rs.spans([c["figures"] for c in now_ if c["id"] == "timeline:a0"], next(s for s in rs.SIDE_STEPS if s["id"] == "consular-notice"))[0][1] == 30
          and "consular-notice" not in after_, "a consulate's notice is a figure of its own, unnamed under five")
    check(b.build_cases({"timelines": [{**told[0], "interviewScheduledOn": "2026-02"}]})[1]["left_out"] == 1, "only a whole day is one")
    # A notice of intent to deny (NOID_OPEN) is counted apart: never an RFE, and none of its days in an RFE's wait.
    noid = b.timeline_record({**tl, "rfeNotice": "noid", "rfeOutcome": "denied", "moreRfes": [{"form": "i485", "notice": "noid", "issuedOn": "2026-09-01"}]})
    check([noid.get(k) for k in ("i140_rfe", "i140_noid_end", "i140_rfe_issued", "i140_rfe_answered", "i485_rfe_issued")] == ["noid", "denied", None, None, None],
          f"its author's own word says how it ended: {noid}")
    check(noid["i485_noid_end"] == "approved", "and the form's own decision does when they didn't say")
    check((noid["i140_noid_issued"], noid["i485_noid_issued"]) == (tl["rfeIssuedOn"], "2026-09-01"), "the notice's own day, on its own field")
    pair = b.timeline_record({**tl, "moreRfes": [{"form": "i140", "notice": "noid", "issuedOn": "2026-02-20"}]})
    check((pair["i140_rfe"], pair["i140_rfe_issued"], pair["i140_rfe_answered"]) == ("noid", "2026-01-30", "2026-02-10"), "an RFE beside it keeps its own days")
    check(b.timeline_record({**tl, "rfeNotice": "rfe"})["i140_rfe"] == "rfe" and b.timeline_record(tl).get("i140_noid_end") is None, "one that doesn't say is an RFE")
    kept, _ = b.build_cases({"timelines": [{**tl, "rfeNotice": "noid", "rfeOutcome": "denied"}]})
    check(kept[0]["figures"]["i140_noid_end"] == "denied" and "i140_noid_end" not in b.case_row(kept[0], 1), "how it ended is in no column")
    # The status its author holds (HELD_STATUS_OPEN): the totals by status and nothing else.
    said = [{**tl, "id": f"s{i}", "heldStatus": "h1b", "permFiledOn": None, "permCertifiedOn": None, "rfeForm": "i485" if i < 2 else None, "rfeIssuedOn": None, "rfeRespondedOn": None,
             "i140FiledOn": f"2025-0{i + 1}-0{i + 3}", "i485FiledOn": f"2025-1{i % 3}-1{i}", "greenCardOn": f"2026-0{i + 5}-2{i}", "cardArrivedOn": None} for i in range(5)]
    by_status = lambda cs: rs.all_summaries(b.public_cases(cs), b.dt.date(2026, 11, 20), reports=[], quiet=b.quiet_cases(cs))  # noqa: E731
    five, _ = b.build_cases({"timelines": said})
    none, _ = b.build_cases({"timelines": [{**t, "heldStatus": None} for t in said]})
    check(len(five) == 5 and [b.case_row(c, 1) for c in five] == [b.case_row(c, 1) for c in none] and not any("held" in k for c in five for k in b.case_row(c, 1)),
          "a status held is in no column and changes no stored case")
    got, bare = by_status(five), by_status(none)
    check([(x["id"], x["n"], x["asked"], x["rfes"]) for x in got["all"]["heldStatuses"]] == [("h1b", 5, 5, 2)] and bare["all"]["heldStatuses"] == [],
          f"five people make a total, an undated RFE counted: {got['all']['heldStatuses']}")
    check({k for k in got if got[k] != bare.get(k)} == {"all"} and {k for k in got["all"] if got["all"][k] != bare["all"][k]} == {"heldStatuses", "heldStatusFrames"}, "and nothing else reads it")
    check(by_status(b.build_cases({"timelines": said[:4]})[0])["all"]["heldStatuses"] == [], "four make none")
    check(by_status(b.build_cases({"timelines": [*said[:4], {**said[4], "heldStatus": "l"}]})[0])["all"]["heldStatuses"] == [], "and four with another's one make none")
    check(b.timeline_record({**abroad, "heldStatus": "h1b"})["held_status"] is None, "never for a case finishing abroad")
    check(b.build_cases({"timelines": [{**said[0], "heldStatus": "their own words"}]})[1]["left_out"] == 1, "and only a status on the list is one")
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "convex", "lib", "communityTimeline.ts"), encoding="utf-8") as f:
        offered = re.search(r"export const HELD_STATUSES = \[(.*?)\] as const;", f.read(), re.S)
        check(offered and tuple(re.findall(r'id: "([a-z0-9]+)"', offered[1])) == b.rc.HELD_STATUSES, "the merge knows exactly the statuses the form offers")
    # The priority date its author gave (PRIORITY_DATE_OPEN), a month here: "People with your priority date" and nothing else.
    gave = [{**{k: v for k, v in t.items() if k != "heldStatus"}, "priorityMonth": "2023-04"} for t in said]
    lines = lambda cs: rs.all_summaries(b.public_cases(cs), b.dt.date(2026, 11, 20), reports=[], quiet=b.quiet_cases(cs))  # noqa: E731
    ours, bare_ = b.build_cases({"timelines": gave})[0], b.build_cases({"timelines": [{**t, "priorityMonth": None} for t in gave]})[0]
    check([b.case_row(c, 1) for c in ours] == [b.case_row(c, 1) for c in bare_] and "2023-04" not in json.dumps([b.case_row(c, 1) for c in ours]),
          "a priority date given here is in no column and changes no stored case")
    got, bare = lines(ours), lines(bare_)
    check({k for k in got if got[k] != bare.get(k)} == {"priority-dates"}, f"and only the priority date view reads it: {[k for k in got if got[k] != bare.get(k)]}")
    check([(c["category"], c["country"], c["month"], c["people"], [s["n"] for s in c["steps"]]) for c in got["priority-dates"]["cohorts"]]
          == [("EB-2 with a national interest waiver", "India", "2023-04", 5, [5, 0, 0, 5, 5])], f"five people make a line: {got['priority-dates']['cohorts']}")
    check(lines(b.build_cases({"timelines": gave[:4]})[0])["priority-dates"]["cohorts"] == [], "four make none")
    check(lines(b.build_cases({"timelines": [*gave[:4], {**gave[4], "priorityMonth": "2023-05"}]})[0])["priority-dates"]["cohorts"] == [], "nor do four and one a month later")
    check(b.build_cases({"timelines": [{**gave[0], "priorityMonth": "2023-04-17"}]})[1]["left_out"] == 1, "and a day is refused: only the month is sent")
    # The consulate its author picked (CONSULATE_OPEN): that consulate's own figures and nothing else.
    at = [{**abroad, "id": f"p{i}", "public": True, "consulate": "mumbai", "permFiledOn": None, "permCertifiedOn": None, "i140FiledOn": None,
           "i140ApprovedOn": None, "nvcDocumentarilyCompleteOn": f"2026-04-1{i}", "interviewOn": f"2026-08-1{i}",
           "consularAdminProcessingOn": f"2026-08-2{i}", "greenCardOn": f"2026-10-1{i}"} for i in range(5)]
    picked, _ = b.build_cases({"timelines": at})
    left, _ = b.build_cases({"timelines": [{**t, "consulate": None} for t in at]})
    check([b.case_row(c, 1) for c in picked] == [b.case_row(c, 1) for c in left] and "mumbai" not in json.dumps([b.case_row(c, 1) for c in picked]).lower(),
          "it's in no column and changes no stored case")
    made_of = lambda cs: rs.all_summaries(b.public_cases(cs), b.dt.date(2026, 11, 20), reports=[], quiet=b.quiet_cases(cs))  # noqa: E731
    with_, without = made_of(picked), made_of(left)
    check({s["id"]: s["n"] for s in with_["post:mumbai"]["steps"]} == {"nvc-complete": 0, "nvc-letter": 0, "fees-complete": 0, "ds260-complete": 0, "nvc-interview": 5, "nvc-interview-eb": 5, "consular-visa": 5, "hold-visa": 5},
          f"five people's cases are that consulate's figures, its 221(g)s too: {with_.get('post:mumbai')}")
    check(not any(k.startswith("post:") for k in made_of(picked[:4])), "and four are none")
    check(with_[rs.SINCE_PAUSE_KEY]["posts"] == [] and with_["all"]["waiting"] == without["all"]["waiting"]
          and {k for k in with_ if with_[k] != without.get(k)} == {"all", "post:mumbai", rs.STEP_PLACES_KEY}, "and nothing else reads it: no day interviews began again, no stage")
    early = [{**t, "nvcDocumentarilyCompleteOn": None, "interviewOn": None, "consularAdminProcessingOn": None, "greenCardOn": None, "cardArrivedOn": None,
              "eadOn": None, "apOn": None, "officeMovedOn": None, "i140FiledOn": f"2026-02-0{i + 1}", "i140ApprovedOn": f"2026-06-1{i}"} for i, t in enumerate(at)]
    stages = lambda ts: made_of(b.build_cases({"timelines": ts})[0])["all"]["waiting"]  # noqa: E731
    check(stages(early) == stages([{**t, "consulate": None} for t in early]) and json.dumps(stages(early)) != json.dumps(stages([])),
          "a consulate picked early never says the case has reached it")
    check(b.timeline_record({**tl, "consulate": "mumbai"})["consulate"] is None, "never for a case finishing in the United States")
    check(b.build_cases({"timelines": [{**at[0], "consulate": "Their own words"}]})[1]["left_out"] == 1, "and only an address segment is one")
    # After the consulate's interview: a 221(g), its reason, the documents sent, the passport back and the entry.
    after = {"consularAdminProcessingOn": "2026-08-01", "holdReason": "documents", "consularDocumentsSentOn": "2026-08-10",
             "passportReturnedOn": "2026-09-04", "usEntryOn": "2026-10-02", "nvcWelcomeLetterOn": "2026-02-03", "nvcFeesPaidOn": "2026-02-09"}
    fields = ("consular_admin_processing", "hold_reason", "consular_documents_sent", "passport_returned", "us_entry", "nvc_welcome", "nvc_fees_paid")
    held = b.timeline_record({**abroad, **after, "greenCardOn": "2026-09-01"})
    check([held[k] for k in fields] == list(after.values()) and held["consular_outcome"] == "issued", f"the consulate's steps land in their own columns: {held}")
    check(b.timeline_record({**abroad, **after})["consular_outcome"] == "221g", "a 221(g) with no visa yet is still a 221(g)")
    check(all(b.timeline_record({**tl, **after}).get(k) is None for k in fields), "and none is read for a case finishing in the United States")
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "convex", "lib", "holdReasons.ts"), encoding="utf-8") as f:
        check(tuple(re.findall(r'id: "([a-z-]+)"', f.read())) == b.rc.HOLD_REASONS, "the merge knows exactly the reasons the forms offer")
    _, bad = b.build_cases({"timelines": [{**abroad, **after, "holdReason": "someone's own words"}]})
    check(bad["left_out"] == 1, "a reason that isn't on the list is never stored")
    issued = [{"category": "EB-3", "consular_admin_processing": "2026-08-01", "consular_documents_sent": "2026-08-10", "visa_issued": "2026-09-01",
               "passport_returned": "2026-09-04"}] * 5
    on_side = lambda cs: {s["id"]: s["median"] for s in rs.summarize(cs, b.dt.date(2026, 11, 20))["side"]}  # noqa: E731
    got = on_side(issued)
    check((got.get("hold-visa"), got.get("hold-documents-visa"), got.get("visa-passport")) == (31, 22, 3), f"each wait is timed: {got}")
    check(not {"hold-visa", "hold-documents-visa", "visa-passport"} & set(on_side(issued[:4])), "and none is named under five cases")
    nvc_days = {"nvcReceivedOn": "2026-02-01", "nvcWelcomeLetterOn": "2026-02-05", "nvcFeesPaidOn": "2026-02-20", "ds260SubmittedOn": "2026-03-01"}
    opened = b.timeline_record({**abroad, **nvc_days})
    check((opened["nvc_case"], opened["ds260_submitted"]) == ("2026-02-01", "2026-03-01"), "and the days its case opened and the DS-260 went in")
    check(b.timeline_record({**tl, **nvc_days}).get("nvc_case") is None, "never for a case finishing in the United States")
    nvc_cases, _ = b.build_cases({"timelines": [{**abroad, **nvc_days, "id": f"o{i}", "nvcDocumentarilyCompleteOn": f"2026-04-1{i}",
                                                 "i140FiledOn": None, "i140ApprovedOn": None, "permFiledOn": None, "permCertifiedOn": None,
                                                 "interviewOn": f"2026-08-1{i}"} for i in range(5)]})
    waits = {s["id"]: s for s in rs.summarize([c["figures"] for c in nvc_cases], b.dt.date(2026, 11, 20))["steps"]}
    nvc_waits = {k: waits[k]["allTime"] for k in ("nvc-complete", "nvc-letter", "fees-complete", "ds260-complete")}
    check(set(nvc_waits.values()) == {5}, f"each of the National Visa Center's waits is timed: {nvc_waits}")
    check(b.timeline_record({**tl, "nvcDocumentarilyCompleteOn": "2026-04-15"}).get("nvc_complete") is None,
          "an adjustment's is never read")
    # Five people, no two sharing a day, so the merge keeps them five.
    nvc_rows = [{**abroad, "id": f"n{i}", "permFiledOn": None, "permCertifiedOn": None, "i140FiledOn": None,
                 "i140ApprovedOn": f"2025-0{i + 1}-0{i + 1}", "rfeForm": None, "fieldOffice": None, "premium": None,
                 "premiumOn": None, "officeMovedOn": None, "cardArrivedOn": None,
                 "nvcDocumentarilyCompleteOn": f"2026-0{i + 1}-10", "interviewOn": f"2026-0{i + 5}-1{i}",
                 **({"category": "family-ir"} if i == 4 else {})} for i in range(5)]
    nvc_cases, nvc_counts = b.build_cases({"timelines": nvc_rows})
    figures = {s["id"]: s for s in rs.summarize([c["figures"] for c in nvc_cases], b.dt.date(2026, 11, 20))["steps"]}
    check(nvc_counts["cases"] == 5 and figures["nvc-interview"]["allTime"] == 5 and figures["nvc-interview-eb"]["allTime"] == 4,
          f"the day counts in the consular step, a family case's only where every category counts: {nvc_counts}")
    check(b.timeline_record({**tl, "premium": True, "premiumOn": None})["premium"] == "yes"
          and b.timeline_record({**tl, "premium": False, "premiumOn": None})["premium"] == "none", "premium kinds")
    cr = b.consular_record({"id": "c1", "updatedAt": 1795118400000, "post": "mumbai", "line": "eb3",
                            "nvcCompleteMonth": "2026-03", "scheduledOn": "2026-05-02", "interviewOn": "2026-06-10",
                            "outcome": "passport-returned", "resolvedOn": "2026-06-20"})
    check(cr["post"] == "mumbai" and cr["category"] == "EB-3" and cr["nvc_complete"] == "2026-03"
          and cr["consular_outcome"] == "issued" and cr["passport_returned"] == "2026-06-20" and cr["visa_issued"] is None
          and cr["checked"] is False,
          "a consulate report: posted at once, so unchecked; a returned passport is an issued visa whose own day wasn't given")
    took = lambda **r: rs.after_appointment({"interview": "2026-06-10", **r})  # noqa: E731
    check(took(outcome="passport-returned", resolved="2026-06-20") is None and took(outcome="passport-returned", approved="2026-06-11", resolved="2026-06-20") == 1
          and took(outcome="issued", resolved="2026-06-18") == 8 and took(outcome="221g", approved="2026-06-11") == "waiting"
          and took(outcome="refused", resolved="2026-06-18") is None, "a passport's return never times the visa")
    issued = b.consular_record({"id": "c4", "updatedAt": 1, "post": "mumbai", "outcome": "issued", "resolvedOn": "2026-06-18"})
    check(issued["visa_issued"] == "2026-06-18" and issued["passport_returned"] is None, "a visa's own day stays the visa's")
    check(b.consular_record({"id": "c2", "updatedAt": 1, "post": "mumbai", "outcome": "221g"})["consular_outcome"] == "221g"
          and b.consular_record({"id": "c3", "updatedAt": 1, "post": "mumbai", "outcome": "rescheduled"})["consular_outcome"] == "pending",
          "a 221(g) stays one; a rescheduled interview is still pending")
    # The fields the one summary needs from a timeline (D7, Nov 25 2026): the day premium was asked for, a spouse's
    # H-4 papers with the route Convex resolved, and every RFE, the later one on a form being the one its decision follows.
    check(r["i140_premium_on"] == "2026-02-01" and b.timeline_record({**tl, "premiumOn": None}).get("i140_premium_on") is None,
          "the day premium was asked for, when it was")
    more = {**tl, "h4FiledOn": "2026-03-01", "h4ApprovedOn": "2026-06-01", "h4EadFiledOn": "2026-03-01",
            "h4EadApprovedOn": "2026-07-01", "h4EadRoute": "with-i539",
            "moreRfes": [{"form": "i485", "issuedOn": "2026-09-01", "respondedOn": "2026-09-20"},
                         {"form": "i140", "issuedOn": "2026-02-05", "respondedOn": "2026-02-12"}]}
    m = b.timeline_record(more)
    check(m["h4_filed"] == "2026-03-01" and m["h4_approved"] == "2026-06-01" and m["h4_ead_filed"] == "2026-03-01"
          and m["h4_ead_approved"] == "2026-07-01" and m["h4_ead_route"] == "with-i539", "a spouse's H-4 papers")
    check(m["i485_rfe_issued"] == "2026-09-01" and m["i485_rfe_answered"] == "2026-09-20", "an RFE on the I-485 from the more list")
    check(m["i140_rfe_issued"] == "2026-02-05" and m["i140_rfe_answered"] == "2026-02-12" and m["i140_rfe"] == "rfe",
          "of two I-140 RFEs, the later one, which the decision follows")
    only485 = b.timeline_record({**tl, "rfeForm": None, "rfeIssuedOn": None, "rfeRespondedOn": None,
                                 "moreRfes": [{"form": "i485", "issuedOn": "2026-09-01"}]})
    check(only485.get("i140_rfe") is None and only485["i485_rfe_issued"] == "2026-09-01"
          and only485.get("i485_rfe_answered") is None, "an RFE only on the I-485 says nothing about the I-140")
    check(b.build_cases({"timelines": [more]})[1]["left_out"] == 0, "the merge reads every new field")

    # Stored under State's other spelling, a sheet's row and a report count at the consulate's own page.
    at, _ = b.build_cases({"sheets": [sheet_row(post="kuwait")]})
    check([c["post"] for c in at] == ["kuwait-city"], f"a sheet row stored as kuwait: {[c['post'] for c in at]}")
    check(b.report_row({"post": "ulaanbataar"})["post"] == "ulaanbaatar", "a report stored as ulaanbataar")

    # Every consulate report, every kind of visa, as the reports' own figures read it (the merge takes only the
    # employment ones, through `consular`).
    rep = b.report_row({"post": "manila", "category": "k1", "mode": "interview", "outcome": "221g",
                        "nvcCompleteMonth": "2026-08", "scheduledOn": "2026-10-01", "interviewOn": "2026-11-03",
                        "holdReason": "public-charge", "updatedAt": 1795118400000})
    check(rep == {"post": "manila", "category": "k1", "mode": "interview", "line": None, "outcome": "221g",
                  "nvc_month": "2026-08", "scheduled": "2026-10-01", "interview": "2026-11-03", "approved": None,
                  "resolved": None, "hold_reason": "public-charge", "cancelled_by": None, "saved": "2026-11-19",
                  "refusal_ground": None, "slip": None, "email_docs": None,
                  "slot_seen": None, "expedite_asked": None, "expedite_answer": None,
                  "petition_filed": None, "petition_approved": None},
          f"a report row keeps what its figures read, and the Eastern day it was saved: {rep}")
    extras = b.report_row({"post": "manila", "category": "h1b", "outcome": "waiting", "scheduledOn": "2026-11-01",
                           "slotSeenOn": "2026-11-02", "expediteAskedOn": "2026-11-03", "expediteAnswer": "pending",
                           "updatedAt": 1795118400000})
    check((extras["slot_seen"], extras["expedite_asked"], extras["expedite_answer"]) == ("2026-11-02", "2026-11-03", "pending"),
          "the open slot and the expedite request reach the figures when Convex sends them")
    lists = b.export_lists({"ok": True, "timelines": [], "consular": [], "cases": [], "reports": [{"post": "manila"}]})
    check(lists["reports"] == [{"post": "manila"}], "the export's reports list")
    old = b.export_lists({"ok": True, "timelines": [], "consular": []})
    check("reports" not in old and old["app"] == [], "a Convex deployment older than the list sends none, and none is made up")
    try:
        b.export_lists({"ok": True, "timelines": [], "consular": [], "reports": "x"})
        check(False, "refuses a reports list that isn't one")
    except RuntimeError:
        check(True, "refuses a reports list that isn't one")

    # The NIW and EB-1 details: their own list, never a date; the I-140's end read from the approval, the green card or
    # an RFE that ended in a denial.
    check(b.DETAIL_TOTALS == rs.DETAILS_KEY, "the build keeps the details' totals under the engine's key")
    check(b.export_lists({"ok": True, "timelines": [], "consular": [], "details": [{"category": "eb1"}]})["details"]
          == [{"category": "eb1"}] and "details" not in old, "the export's details list, and none made up without it")
    dr = lambda **kw: b.detail_row({"category": "eb2-niw", "workField": "computing", "i140Approved": False,  # noqa: E731
                                    "greenCard": False, "i140RfeDenied": False, **kw})
    check(dr(i140Approved=True)["decision"] == "approved" and dr(greenCard=True)["decision"] == "approved",
          "approved by the I-140's approval or the green card")
    check(dr(i140RfeDenied=True)["decision"] == "denied" and dr()["decision"] is None, "denied after an RFE, or waiting")
    check(dr(applicant="dependent")["dependent"] is True and dr()["category"] == "EB-2 NIW", "a dependent's, in the merge's words")

    # A case saved in the app by an account that chose to count it: dates only, counted, never listed.
    app = {"id": "k1", "updatedAt": 1795118400000, "pwdFilingDate": "2025-01-10", "pwdDeterminationDate": "2025-07-01",
           "eta9089FilingDate": "2025-10-01", "eta9089AuditDate": "2026-01-20", "eta9089CertificationDate": "2026-06-15",
           "i140FilingDate": "2026-07-01",
           "i140DenialDate": "2026-09-01", "i140Category": "EB-2-NIW", "i140PremiumProcessing": False}
    ar = b.app_record(app)
    check(ar["source"] == "app" and ar["shows"] is False and ar["category"] == "EB-2 NIW" and ar["premium"] == "none",
          "an app case is counted, never shown, its category in the merge's words")
    check(b.app_record({**app, "i140Category": "EB-1C"})["category"] == "EB-1C", "EB-1's kinds stay apart")
    check(ar["pwd_filed"] == "2025-01-10" and ar["pwd_issued"] == "2025-07-01" and ar["perm_decision"] == "approved"
          and ar["perm_audit"] == "2026-01-20"
          and ar["i140_decided"] == "2026-09-01" and ar["i140_decision"] == "denied", "its steps and decisions")
    check(not {"employerName", "positionTitle", "caseNumber", "notes"} & set(ar), "nothing but dates and the I-140's kind")
    check(not {k for k, v in ar.items() if v is not None} & {"i485_receipt", "ead", "card", "consular_interview"},
          "a case with no later dates adds none")
    # The later steps, sent only for an account that accepted the policy naming them (caseFigures.laterDates).
    later = {**app, "i140DenialDate": None, "i140ApprovalDate": "2026-08-01", "i485ReceiptDate": "2026-09-02",
             "i485FilingDate": "2026-08-30", "i485BiometricsDate": "2026-10-01", "i485InterviewDate": "2027-01-05",
             "i485DenialDate": "2027-02-01", "eadApprovalDate": "2026-12-01", "apApprovalDate": "2026-12-15",
             "cardReceivedDate": "2027-03-01"}
    lr = b.app_record(later)
    check(lr["i485_receipt"] == "2026-09-02" and lr["biometrics"] == "2026-10-01" and lr["interview"] == "2027-01-05"
          and lr["ead"] == "2026-12-01" and lr["ap"] == "2026-12-15" and lr["card"] == "2027-03-01",
          f"an I-485's steps, the work permit, the travel document and the card: {lr}")
    check(lr["i485_decided"] == "2027-02-01" and lr["i485_decision"] == "denied", "an I-485 denial counts as one")
    check(b.app_record({**later, "i485ReceiptDate": None})["i485_receipt"] == "2026-08-30",
          "the filing day stands in when the receipt's day isn't saved")
    won = b.app_record({**later, "i485ApprovalDate": "2027-02-10"})
    check(won["i485_decided"] == "2027-02-10" and won["i485_decision"] == "approved", "an approval wins over a denial")
    abroad = b.app_record({**app, "consularInterviewDate": "2027-04-04"})
    check(abroad["consular_interview"] == "2027-04-04" and abroad.get("interview") is None,
          "a consulate's interview is the consular one, never the field office's")
    app_cases, _ = b.build_cases({"app": [app]})
    check(len(app_cases) == 1 and app_cases[0]["figures"].get("pwd_issued") == "2025-07-01"
          and "app" not in b.case_row(app_cases[0], 0)["source_names"], f"it counts in the figures and is never named: {app_cases}")
    # One person in both: a saved case that counts (its receipt day may be the one their USCIS account gave) and the
    # timeline they shared. Three days that agree make one case, listed from the timeline alone; two that a batch could
    # share don't, and a day that contradicts keeps them two people.
    saved = {"id": "k9", "updatedAt": 1795118400000, "i140Category": "EB-2-NIW", "i140FilingDate": "2025-11-03",
             "i140ApprovalDate": "2026-02-12", "i485ReceiptDate": "2026-04-06", "eadApprovalDate": "2026-08-20"}
    shared = {"id": "t9", "public": True, "updatedAt": 1795118400000, "category": "eb2-niw", "i140FiledOn": "2025-11-03",
              "i140ApprovedOn": "2026-02-12", "i485FiledOn": "2026-04-06"}
    both, both_n = b.build_cases({"app": [saved], "timelines": [shared]})
    check(len(both) == 1 and both_n["people"] == 1 and both[0]["id"] == "timeline:t9"
          and both[0]["figures"].get("ead") == "2026-08-20" and both[0].get("ead") is None
          and "app" not in b.case_row(both[0], 0)["source_names"],
          f"one person's saved case and shared timeline are one case, and the saved case's own days stay unlisted: {both}")
    apart, _ = b.build_cases({"app": [saved], "timelines": [{**shared, "i485FiledOn": "2026-05-20"}]})
    check(len(apart) == 2, "a day that contradicts keeps them two people")
    cases, counts = b.build_cases({"sheets": [sheet_row(country="India")], "timelines": [{**tl, "public": False}]})
    check(len(cases) == 1 and counts["merged"] == 1 and cases[0]["shows"] and cases[0].get("card") is None,
          "a private timeline matching the sheet's row merges, and its card day stays private")
    import datetime as dt
    # What its author gave for totals alone never counts singly through the sheet's row, which does.
    told_, _ = b.build_cases({"sheets": [sheet_row(country="India")], "timelines": [{**tl, "public": False, "heldStatus": "h1b", "priorityMonth": "2023-04"}]})
    check(len(told_) == 1 and [told_[0]["figures"].get(k) for k in ("held_status", "priority_given")] == ["h1b", "2023-04"]
          and not {"held_status", "held_rfe", "priority_given"} & set(b.public_cases(told_)[0]) and b.quiet_cases(told_) == []
          and "2023-04" not in json.dumps(b.summary_rows(told_, dt.date(2027, 6, 1))),
          "a status or a priority date given here never counts singly through a public sheet that has the same person")
    own = b.summary_rows(cases, dt.date(2027, 6, 1))
    check(cases[0]["figures"].get("card") and b.public_cases(cases)[0]["card"] is None and "days:employment:gc-card" not in own
          and not b.public_cases(app_cases),
          "a reader's own time frame never counts a private timeline's day, nor a saved case nobody listed")

    # A picked frame less the search's own rows never leaves a timeline shared here: neither its day nor that it exists.
    from lib_reported_steps import step_rows
    now = dt.date(2027, 6, 1)
    back = lambda n: (now - dt.timedelta(days=n)).isoformat()  # noqa: E731
    sheets = [sheet_row(row_no=100 + i, receipt_date=back(300 + 3 * i), approval_date=back(5 + 4 * i), transfer_date=None, biometrics_date=None,
                        country="India") for i in range(60)]
    mine = lambda n: [{"id": f"s{i}", "public": True, "updatedAt": 1795118400000, "category": "eb2", "fieldOffice": "SFV",  # noqa: E731
                       "i485FiledOn": back(202 + 11 * i), "eadOn": back(90 + 7 * i), "greenCardOn": back(31 + 9 * i)} for i in range(n)]

    def seen(n: int) -> tuple[dict, dict, list[dict]]:
        got, _ = b.build_cases({"sheets": sheets, "timelines": mine(n)})
        return got, {k: json.loads(v) for k, v in b.summary_rows(got, now).items()}, step_rows(got, now)
    none, one, four, five = seen(0), seen(1), seen(4), seen(5)
    check(len(one[0]) == len(none[0]) + 1 and len(none[2]) >= 60, f"the timeline is a case of its own: {len(one[0])}, {len(none[2])}")
    for _, made, rows in (none, one, five):
        days = made["days:employment:i485-gc"]["rows"]
        zero = rs.DAYS_FROM
        for pick in (0, 1):  # by the day a step finished, then by the day it started
            counted = sorted((zero + dt.timedelta(days=e - (d if pick else 0))).isoformat() for e, d in days)
            search = sorted(r["started" if pick else "finished"] for r in rows if r["step"] == "i485-gc")
            check(counted == search, "every day of a picked frame holds the search's rows and no more")
    dated = lambda made: {k: v for k, v in made.items() if k.startswith(("days:", "placedays:"))}  # noqa: E731
    check(dated(none[1]) == dated(one[1]) == dated(five[1]), "a picked frame reads the same whoever shared a timeline here")
    check(none[1] == one[1] == four[1], "up to four shared timelines change no stored figure")
    fig = lambda made: next(s for s in made[1]["all"]["steps"] if s["id"] == "i485-gc")  # noqa: E731
    check(fig(five)["allTime"] == fig(none)["allTime"] + 5 and five[1]["all"]["headline"]["cases"] == none[1]["all"]["headline"]["cases"] + 5,
          f"five join together: {fig(none)['allTime']}, {fig(five)['allTime']}")
    # Every count a page prints moves by a whole five or not at all, whatever the day.
    for later in range(0, 40, 3):
        at = now + dt.timedelta(days=later)
        with_, without = (json.loads(b.summary_rows(x[0], at)["all"]) for x in (seen(9), none))
        gaps = [a["n"] - z["n"] for a, z in zip(with_["steps"], without["steps"]) if a["windowDays"] == z["windowDays"]]
        gaps += [a["n"] - z["n"] for x, y in zip(with_["steps"], without["steps"]) for a, z in zip(x["months"], y["months"])]
        gaps += [with_["headline"][k] - without["headline"][k] for k in ("cases", "heard", "greenCards30")]
        gaps += [a["decided"] - z["decided"] for a, z in zip(with_["i140"], without["i140"])]
        check(all(g % 5 == 0 for g in gaps), f"day {later}: the unlisted come in fives: {sorted(set(gaps))}")

    # A table made by an older build gains the new columns before the first write that names them (Nov 19 2026:
    # the server's first run with every step failed on "no column named h1b_filed").
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE reported_cases (case_id TEXT PRIMARY KEY, office TEXT, transfer TEXT, built_at INTEGER)")
    b.ensure_table(db)
    from lib_db import query_rows
    cols = {r[1] for r in query_rows(db, "PRAGMA table_info(reported_cases)")}
    check(set(b.COLUMNS) <= cols, f"an old table gains every column: missing {sorted(set(b.COLUMNS) - cols)[:5]}")
    changed = b.write(db, [b.case_row(c, 5) for c in b.build_cases({"sheets": [sheet_row()]})[0]])
    check(changed.offices == {"SFV"} and changed.anything, f"and the first write to it lands: {changed}")
    again = b.write(db, [b.case_row(c, 6) for c in b.build_cases({"sheets": [sheet_row()]})[0]])
    check(not again.offices and not again.anything, f"the same list written again refreshes nothing: {again}")

    # Each hour sends only the cases that changed, plus one statement that restamps the list (Nov 20 2026: rewriting
    # all 20,000 every hour took the build to its 5-minute limit). A case gone from the build is deleted by its id.
    sent = []
    real = db.pipeline
    db.pipeline = lambda reqs: (sent.extend(reqs), real(reqs))[1]
    two = b.build_cases({"sheets": [sheet_row(), sheet_row(row_no=4, transfer_date="2026-10-01", i485_receipt="2025-12-01")]})[0]
    b.write(db, [b.case_row(c, 7) for c in two])
    inserts = [r for r in sent if "INSERT" in str(r)]
    check(len(inserts) == 1, f"only the new case is written: {len(inserts)} inserts")
    sent.clear()
    b.write(db, [b.case_row(c, 8) for c in two])
    check(not [r for r in sent if "INSERT" in str(r)], f"an unchanged list writes no case: {sent}")
    check(int(query_rows(db, "SELECT max(built_at) FROM reported_cases")[0][0]) == 8, "and the newest stamp is this build's")
    sent.clear()
    b.write(db, [b.case_row(c, 9) for c in two[:1]], force=True)
    check(int(query_rows(db, "SELECT count(*) FROM reported_cases")[0][0]) == 1, "a case gone from the build is deleted")
    db.pipeline = real

    # The consulate reports' figures are summaries like the rest (D7): one for every consulate, one per consulate with a
    # report, one for a consulate with none. A Convex deployment that sent no reports list leaves the stored ones alone.
    import datetime as dt
    today = dt.date(2026, 11, 19)
    reps = [b.report_row({"post": "manila", "category": "h1b", "outcome": "issued", "interviewOn": "2026-11-03",
                          "updatedAt": 1795118400000})]
    bodies = b.summary_rows(b.build_cases({"sheets": [sheet_row()]})[0], today, reps)
    b.write_summaries(db, bodies)
    sent.clear()
    db.pipeline = lambda reqs: (sent.extend(reqs), real(reqs))[1]
    moved = b.write_summaries(db, {**bodies, "reports:manila": "{}"})
    db.pipeline = real
    check(moved == {"reports:manila"} and len(sent) == 2, f"only the summary that changed is written, and the one the pages date: {len(sent)}")
    check({"reports:all", "reports:manila", "reports:_none"} <= set(bodies), f"the reports' summaries: {sorted(bodies)}")
    check(not any(k.startswith("reports:") for k in b.summary_rows([], today, None)), "no reports list, no reports summaries")
    db2 = SqliteTurso()
    b.write_summaries(db2, bodies)
    b.write_summaries(db2, {"all": bodies["all"]}, keep=("reports:",))
    kept = {r[0] for r in query_rows(db2, "SELECT key FROM reported_summary")}
    check({"all", "reports:all", "reports:manila"} <= kept and not any(k.startswith("office:") for k in kept),
          f"a build without the reports keeps the stored ones and drops the rest it didn't make: {sorted(kept)}")
    check(b.refreshed_posts({"post:mumbai", "reports:manila", "reports:all", "reports:_none", "office:SFV", "all"})
          == ["manila", "mumbai"], "the consulates whose figures moved, never the summaries of every consulate")
    check([len(x) for x in b.chunks(list(range(450)), 200)] == [200, 200, 50], "a long list goes in calls of 200")

    # A bad row from one source is counted and left out, never allowed to stop the build.
    cases, counts = b.build_cases({"sheets": [sheet_row(), sheet_row(row_no=3, transfer_date="9/24/2026")]})
    check(len(cases) == 1 and counts["left_out"] == 1, "a row the merge can't read is left out and counted")

    # The timelines' account updates: each coded one with its form's filing day; none at all from an older export.
    rows = [{"id": "t1", "i485FiledOn": "2026-01-02", "i140FiledOn": "2025-05-01",
             "accountEvents": [{"on": "2026-03-01", "code": "fta0"}, {"on": "2026-02-01", "form": "I-140", "code": "IAF"},
                               {"on": "2026-02-02", "form": "N-400", "code": "X1"}]},
            {"id": "t2", "accountEvents": []}]
    got = u.timeline_events(rows)
    check(got == [{"key": "timeline:t1", "form": "I-485", "code": "FTA0", "on": "2026-03-01", "filed": "2026-01-02"},
                  {"key": "timeline:t1", "form": "I-140", "code": "IAF", "on": "2026-02-01", "filed": "2025-05-01"}],
          f"updates with their form's filing day, a form with no track left out: {got}")
    stored = u.timeline_events([{"id": "t3", "i485FiledOn": "2026-01-02",
                                 "accountEvents": [{"on": "2026-03-02", "form": "i485"}]}])
    check(stored == [{"key": "timeline:t3", "form": "I-485", "code": None, "on": "2026-03-02", "filed": "2026-01-02"}],
          f"the form as a timeline stores it, and no code means a silent update: {stored}")
    check(u.timeline_events([{"id": "t1", "i485FiledOn": "2026-01-02"}]) is None,
          "an export with no accountEvents field leaves the stored figures as they are")

    # A sheet's FTA days join them, and one person in a sheet and a shared timeline counts once. Its FTA0 is unnumbered
    # (the first in one sheet, the third in another), so it times no code's first.
    sheet = u.sheet_events([{"source": "sheet-a", "row_no": 7, "fta1": "yes 2026-11-03", "receipt_date": "2026-05-01"},
                            {"source": "sheet-a", "row_no": 8, "fta1": "no"},
                            {"source": "sheet-a", "row_no": 9, "fta0": "yes"}])
    check(sheet == [{"key": "sheet-a:7", "form": "I-485", "code": "FTA1", "on": "2026-11-03", "filed": "2026-05-01"}],
          f"a sheet's dated FTA1 is an I-485 update with its filing day; yes-or-no without a day is left out: {sheet}")
    third = u.sheet_events([{"source": "sheet-a", "row_no": i, "fta0": "yes 2026-03-05"} for i in range(6)])
    check(len(third) == 6 and not rs.account_code_view([{**e, "listed": True} for e in third], datetime.date(2026, 4, 1))["codes"],
          "a sheet's FTA0 day is no first FTA0")
    vs = u.visastats_events([{"row_no": 4, "petition": "EB-2 NIW", "priority_date": "2026-01-05", "silent_updates": '["2026-03-01"]'}])
    check(vs == [{"key": "visastats:4", "form": "I-140", "code": None, "on": "2026-03-01", "filed": "2026-01-05"}], f"VisaStats' days are on the I-140: {vs}")
    post = u.post_events([{"source": "reddit", "key": "k", "updates": '[{"on": "2026-03-01", "form": "I-485", "code": "fta0"}]'}])
    check(post == [{"key": "reddit:k", "form": "I-485", "code": "FTA0", "on": "2026-03-01", "filed": None}], f"a post's listed updates: {post}")
    told = {"shows": True, "adds_nothing": False, "category": "EB-2"}
    cases = [{"id": "c1", "sources": [{"source": "timeline", "key": "t1"}, {"source": "sheet-a", "key": "7"}], **told},
             {"id": "c2", "sources": [{"source": "sheet-a", "key": "9"}], **told}]
    both = u.events_by_person(got + sheet + [{"key": "sheet-b:1", "form": "I-485", "code": "FTA1", "on": "2026-11-04"}], cases)
    check([e["key"] for e in both] == ["c1", "c1", "c1", "sheet-b:1"],
          f"events keyed by the merged case their record joined, others keep their own: {[e['key'] for e in both]}")
    known = u.events_by_person([{"key": k} for k in ("sheet-a:7", "sheet-a:9", "sheet-b:1")], cases)
    check([bool(e.get("listed")) for e in known] == [False, True, False],
          f"only an event on a case the search lists is marked listed, never one a shared timeline joined: {known}")
    # A private timeline merged with a public sheet row makes a listed case. Its updates are still nobody's to read: they go
    # by fives, and the sheet's own day counts once, whichever came first.
    private = [{"id": f"p{i}", "sources": [{"source": "timeline", "key": f"t{i}", "shows": False}, {"source": "sheet-a", "key": f"{i}"}],
                **told} for i in range(6)]
    seen = lambda n, source, code: [{"key": f"{source}:{'t' if source == 'timeline' else ''}{i}", "form": "I-485", "code": code,  # noqa: E731
                                     "on": "2026-03-01" if source == "timeline" else "2026-03-05", "filed": "2026-01-02"} for i in range(n)]
    people = lambda evs: {c["code"]: c["people"] for c in rs.account_code_view(u.events_by_person(evs, private), datetime.date(2026, 4, 1))["codes"]}  # noqa: E731
    check([e["listed"] for e in u.events_by_person(seen(1, "timeline", "FTA0") + seen(1, "sheet-a", "FTA1"), private)] == [False, True],
          "in a listed case, only the update from the record the search shows is listed")
    check(people(seen(6, "timeline", "FTA0")) == {"FTA0": 5}, f"six private timelines' code counts five: {people(seen(6, 'timeline', 'FTA0'))}")
    both = seen(6, "sheet-a", "FTA1")
    check(people(both) == people(both + seen(1, "timeline", "FTA1")) == {"FTA1": 6},
          "a private update earlier than the same person's public one takes nothing off the count")
    silent = u.sheet_events([{"source": "sheet-a", "row_no": 7, "silent_updates": '["2026-11-03", "2026-11-10 09:12"]'},
                             {"source": "sheet-a", "row_no": 8, "silent_updates": "[]"},
                             {"source": "sheet-a", "row_no": 9, "silent_updates": "not json"}])
    check([(e["key"], e["on"], e["code"]) for e in silent] == [("sheet-a:7", "2026-11-03", None), ("sheet-a:7", "2026-11-10", None)],
          f"each listed day one silent update, an unreadable cell skipped: {silent}")

    # The runs between the hourly ones build only when something shared changed: a report hidden, edited or deleted.
    shared = {"timelines": [{"id": "t1", "hidden": False}], "reports": [{"id": "r1"}, {"id": "r2"}]}
    same = {"reports": [{"id": "r1"}, {"id": "r2"}], "timelines": [{"hidden": False, "id": "t1"}]}
    check(b.shared_digest(shared) == b.shared_digest(same), "the same lists make the same fingerprint, whatever the key order")
    check(b.shared_digest(shared) != b.shared_digest({**shared, "reports": [{"id": "r1"}]})
          and b.shared_digest(shared) != b.shared_digest({**shared, "timelines": [{"id": "t1", "hidden": True}]}),
          "a report deleted or a timeline hidden changes it")

    # A form shared on its own (Convex's exportForms): it moves its own form's steps and nothing else.
    today = datetime.date(2026, 12, 26)
    after = lambda form, i, **over: {"id": f"{form}{i}", "form": form, "updatedAt": 1766700000000, "filedOn": f"2026-01-{i + 1:02d}",  # noqa: E731
                                     "biometricsOn": f"2026-02-{i + 1:02d}", "interviewOn": f"2026-08-{i + 1:02d}",
                                     "approvedOn": f"2026-09-{i + 1:02d}", "oathOn": f"2026-10-{i + 1:02d}", **over}
    check({k: v for k, v in b.form_record(after("i751", 0)).items() if v is not None} == {"source": "after-card", "key": "i7510", "checked": True, "shows": False,
                                                    "as_of": b._et_day(1766700000000), "i751_filed": "2026-01-01", "i751_biometrics": "2026-02-01",
                                                    "i751_interview": "2026-08-01", "i751_approved": "2026-09-01"},
          "an I-751 gives its own days, no oath, and no basis")
    check(b.form_record(after("n400", 0, approvedOn=None, oathOn=None, deniedOn="2026-09-09"))["n400_denied"] == "2026-09-09",
          "a denial is a day of its own, never an approval's")
    check(b.form_record({**after("i751", 0), "form": "i999"}) is None, "a form this build doesn't know is left out")
    other = [b.form_record({**after(form, i), "form": form}) for form in ("i601", "i601a", "i730") for i in range(1)]
    check(all(r["shows"] is False for r in other), "a waiver or an I-730 is never listed")
    status = lambda form, i, **over: {"id": f"{form}{i}", "form": form, "updatedAt": 1766700000000, "filedOn": f"2026-01-{i + 1:02d}",  # noqa: E731
                                      "biometricsOn": f"2026-02-{i + 1:02d}", "rfeOn": f"2026-03-{i + 1:02d}", "permitApprovedOn": f"2026-05-{i + 1:02d}",
                                      "approvedOn": f"2026-09-{i + 1:02d}", "round": "renewal",
                                      **({"permitFiledOn": f"2026-01-{i + 1:02d}", "country": "SV"} if form == "tps" else {}), **over}
    own = lambda form, **over: {k: v for k, v in b.form_record(status(form, 0, **over)).items() if v is not None and k not in ("source", "key", "checked", "shows", "as_of")}  # noqa: E731
    check(own("tps") == {"i821_filed": "2026-01-01", "i821_biometrics": "2026-02-01", "i821_rfe": "2026-03-01", "i821_approved": "2026-09-01", "i821_round": "renewal",
                         "tps_country": "SV", "ead_tps_filed": "2026-01-01", "ead_tps_approved": "2026-05-01", "ead_tps_round": "renewal"},
          f"a TPS case gives its days, its work permit's, its round and its country: {own('tps')}")
    check(own("daca", approvedOn=None, deniedOn="2026-09-01") == {"i821d_filed": "2026-01-01", "i821d_biometrics": "2026-02-01", "i821d_rfe": "2026-03-01",
                                                                 "i821d_denied": "2026-09-01", "i821d_round": "renewal", "i821d_ead": "2026-05-01"},
          "a DACA case gives its own, a denial never an approval")
    for bad in ({"tps_country": "El Salvador"}, {"i821_round": "third"}, {"i821_rfe": "March 1"}):
        try:
            b.rc.check_record({**b.form_record(status("tps", 0)), **bad})
            check(False, f"refused: {bad}")
        except ValueError:
            check(True, f"refused: {bad}")
    plain = [sheet_row(row_no=i, priority_date=f"2023-02-{i + 1:02d}", receipt_date=f"2026-01-{i + 1:02d}", biometrics_date=f"2026-02-{i + 1:02d}",
                       transfer_date=None, approval_date=f"2026-09-{i + 1:02d}") for i in range(12)]

    def bodies(extra: list[dict]) -> tuple[dict, list[dict]]:
        cases, _ = b.build_cases({"sheets": plain, "after_card": extra})
        return b.summary_rows(cases, today, None, None, None, None), cases
    before, _ = bodies([])
    after_card = {"i751", "i751-bio", "i751-interview", "n400", "n400-bio", "n400-interview", "n400-approved"}
    held_status = {"i821", "i821-renewal", "i821-bio", "i821-rfe", "ead-tps-renewal", "i821d", "i821d-renewal", "i821d-bio", "i821d-rfe", "i821d-ead"}
    for n, shows, forms, make, ids in ((n, shows, *kind) for n, shows in ((4, False), (5, True))
                                       for kind in ((("i751", "n400"), after, after_card), (("tps", "daca"), status, held_status))):
        got, cases = bodies([make(f, i) for f in forms for i in range(n)])
        whole = json.loads(got["all"])
        figs = {f["id"]: f for f in whole["side"]}
        check(all((figs.get(i) or {}).get("median") is not None for i in ids) == shows, f"{n} of each: a figure {'shows' if shows else 'waits for five'}")
        check("tpsCountries" not in whole, f"{n} of each: enough for the form's figure is never enough for a country's")

        def rest(body: dict[str, str]) -> dict:
            out = {k: json.loads(v) for k, v in body.items()}
            for v in out.values():
                if isinstance(v, dict) and "side" in v:
                    v["side"] = [f for f in v["side"] if f["id"] not in ids]
            return out
        check(rest(got) == rest(before), f"{n} of each: every other stored figure is as it was without them")
        own = [b.case_row(c, 0) for c in cases if c["sources"][0]["source"] == "after-card"]
        check(len(own) == 2 * n and all(r["shows"] == 0 and r["listed"] == 0 and not any(r[f] for f in b.rc.DATE_FIELDS) and "SV" not in r.values() for r in own),
              f"{n} of each: none is listed, and its stored row holds none of its days")
    got, _ = bodies([status("tps", i) for i in range(rs.TPS_COUNTRY_FLOOR)])
    check(json.loads(got["all"])["tpsCountries"] == [{"id": "SV", "n": rs.TPS_COUNTRY_FLOOR, "months": 8}], "a country's wait at its own floor, in months alone")
    # The same I-751 in a saved case that counts is one person's one I-751.
    other = {"id": "a2", "updatedAt": 1766700000000, "facts": {"basis": "other", "otherForm": "i90", "otherFilingDate": "2026-03-02", "otherApprovalDate": "2026-09-01"}}
    held = b.fact_record(other) or {}
    check(held.get("form_code") == "i90" and held.get("form_filed") == "2026-03-02" and held.get("form_approved") == "2026-09-01" and held["shows"] is False,
          "a saved case on another form counts in that form's figures and is never listed")
    kept = {"id": "a1", "updatedAt": 1766700000000, "facts": {"basis": "i751", "i751FilingDate": "2026-01-01", "i751ApprovalDate": "2026-09-01"}}
    joined, _ = b.build_cases({"app": [kept], "after_card": [after("i751", 0)]})
    counted = [c["figures"] for c in joined if not c["adds_nothing"]]
    check(len(counted) == 1 and counted[0]["i751_biometrics"] == "2026-02-01", "shared on its own and in a saved case: counted once, with every day")
    kept = {"id": "a2", "updatedAt": 1766700000000, "facts": {"basis": "tps", "i821FilingDate": "2026-01-01", "i821ApprovalDate": "2026-09-01"}}
    joined, _ = b.build_cases({"app": [kept], "after_card": [status("tps", 0)]})
    counted = [c["figures"] for c in joined if not c["adds_nothing"]]
    check(len(counted) == 1 and (counted[0]["i821_rfe"], counted[0]["tps_country"]) == ("2026-03-01", "SV"), f"so is a TPS case: {len(counted)}")
    # A saved TPS or DACA case's request and denial, and a citizenship case's biometrics, each in the figure its label names.
    saved = {  # the kind: each figure, its days, and what a saved case sends for it
        "tps": {"i821-rfe": (59, lambda d: {"requests": [{"form": "I-821", "issued": f"2026-03-{d}"}, {"form": "I-765", "issued": f"2026-02-{d}"}]}),
                "i821-denied": (243, lambda d: {"i821DenialDate": f"2026-09-{d}"})},
        "daca": {"i821d-rfe": (59, lambda d: {"requests": [{"form": "I-821D", "issued": f"2026-03-{d}"}]}),
                 "i821d-denied": (243, lambda d: {"i821dDenialDate": f"2026-09-{d}"})},
        "n400": {"n400-bio": (31, lambda d: {"n400BiometricsDate": f"2026-02-{d}"})},
    }
    filed_as = {"tps": "i821FilingDate", "daca": "i821dFilingDate", "n400": "n400FilingDate"}
    for kind, sent in saved.items():
        for step, (days, facts) in sent.items():
            for n in (4, 5):
                rows = [{"id": f"{step}{i}", "updatedAt": 1766700000000,
                         "facts": {"basis": kind, filed_as[kind]: f"2026-01-{i + 1:02d}", **facts(f"{i + 1:02d}")}} for i in range(n)]
                cases, _ = b.build_cases({"sheets": plain, "app": rows})
                # The count of who's still waiting moves with anyone who filed, so only the figure over the finished is compared.
                figure = lambda f: {k: v for k, v in f.items() if k not in ("open", "openLonger", "doneShare")}  # noqa: E731
                got = [figure(f) for f in json.loads(b.summary_rows(cases, today, None, None, None, None)["all"])["side"]]
                was = [figure(f) for f in json.loads(before["all"])["side"]]
                changed = {f["id"]: f["median"] for f in got if f not in was}
                check(changed == ({step: days} if n == 5 else {}), f"{n} saved {kind} cases move {step} alone, once there are five: {changed}")
    # Whichever group the case it came from is in, and a reader's own time frame reads the same cases.
    held = [{"id": f"p{i}", "category": "Family", "i751_filed": f"2025-01-{i + 1:02d}", "i751_approved": f"2026-09-{i + 1:02d}"} for i in range(5)]
    fig = next(f for f in rs.summarize(held, today)["side"] if f["id"] == "i751")
    check(fig["n"] == 5 and fig["median"] is not None and len(rs.step_days(held, today)["days:employment:i751"]["rows"]) == 5,
          "an I-751 counts whatever the green card's basis")
    check(b.export_lists({"ok": True, "timelines": [], "consular": [], "afterCard": []})["after_card"] == []
          and "after_card" not in b.export_lists({"ok": True, "timelines": [], "consular": []}), "its list is read when Convex sends one")

    refreshes_owed(check)
    unchanged_inputs(check)

    print(f"{failures} failed")
    return 1 if failures else 0


def refreshes_owed(check) -> None:
    """A refresh that fails is asked again by every run, changed or not, until it works; after an hour the run ends red."""
    import argparse
    import lib_db
    import lib_policy_feed
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    shared = {"timelines": [], "consular": []}
    lib_db.write_doc(db, b.SHARED_DOC, {"digest": b.shared_digest(shared)})
    asked, runs, answers = [], [], [False, False, True, False]

    def expire(log, route, body):
        asked.append(body)
        return answers.pop(0)

    real = (lib_db.Database, lib_db.record_run, b.read_convex, lib_policy_feed.expire_policy_page, b.time.time, b.read_sources)
    lib_db.Database, b.read_convex, lib_policy_feed.expire_policy_page = (lambda: db), (lambda: shared), expire
    lib_db.record_run = lambda db, script, **kw: runs.append(kw["status"])
    ten_minutes = argparse.Namespace(from_convex=False, if_shared_changed=True, dry_run=False, force=False)
    try:
        check(b.refresh_pages(db, ["SFV"], ["mumbai"], own=True) == ("the pages weren't refreshed; the next run asks again", False), "a failed refresh is owed, not yet red")
        start = real[4]()
        b.time.time = lambda: start + b.OWED_RED_SECONDS
        check(b.build(ten_minutes) == 1 and runs == ["failed"], "with nothing changed, the next run asks again, and ends red once an hour old")
        check(asked[1] == {"offices": ["SFV"], "posts": ["mumbai"], "built": False}, f"for the same pages, still gone at once: {asked[1]}")
        check(b.build(ten_minutes) == 0 and runs == ["failed", "ok"] and lib_db.read_doc(db, b.OWED_DOC) == {}, "and the debt goes once a call succeeds")
        check(b.build(ten_minutes) == 0 and len(asked) == 3 and len(runs) == 2, "after which an unchanged run asks nothing")
        # A whole build owes what it couldn't refresh the same way.
        b.read_sources, b.time.time = (lambda db, shared=None: {}), real[4]
        whole = argparse.Namespace(from_convex=False, if_shared_changed=False, dry_run=False, force=False)
        check(b.build(whole) == 0 and runs[-1] == "ok" and lib_db.read_doc(db, b.OWED_DOC).get("since"), "a whole build's failed refresh is owed, not yet red")
        lib_db.write_doc(db, b.OWED_DOC, {**lib_db.read_doc(db, b.OWED_DOC), "since": int(start) - b.OWED_RED_SECONDS})
        answers.append(False)
        check(b.build(whole) == 1 and runs[-1] == "failed", "and an hour on, it ends the run red")
    finally:
        lib_db.Database, lib_db.record_run, b.read_convex, lib_policy_feed.expire_policy_page, b.time.time, b.read_sources = real


def unchanged_inputs(check) -> None:
    """Nothing changed, nothing done; one input changed, the same tables as a first build of it; and whatever somebody shares
    or takes back is built by the next ten-minute look."""
    import argparse
    import lib_db
    import lib_policy_feed
    from lib_sqlite_shim import SqliteTurso
    now = 1_798_600_000.0
    runs = []
    shared = {"timelines": [{"id": "t1", "public": True, "updatedAt": 1, "category": "eb2", "i485FiledOn": "2026-06-12",
                             "biometricsOn": "2026-07-08"}], "consular": []}

    def database(rows: list[dict]):
        db = SqliteTurso()
        db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
        cols = list(sheet_row())
        db.execute(f"CREATE TABLE community_case_reports ({', '.join(cols)})")
        for r in rows:
            db.execute(f"INSERT INTO community_case_reports VALUES ({', '.join('?' * len(cols))})", [r[c] for c in cols])
        return db

    def stored(db) -> list[str]:
        out = []
        for table in ("reported_cases", "reported_steps", "reported_summary"):
            got = db.execute(f"SELECT * FROM {table}")["response"]["result"]
            names = [c["name"] for c in got["cols"]]
            out += sorted(f"{table} {[v for n, v in zip(names, r) if n != 'built_at']}" for r in got["rows"])
        return out

    real = (lib_db.Database, lib_db.record_run, b.read_convex, lib_policy_feed.expire_policy_page, b.time.time)
    lib_db.record_run = lambda db, script, **kw: runs.append((kw["status"], kw["rows_written"]))
    kept_to_show = []
    lib_policy_feed.expire_policy_page = lambda log, route, body: kept_to_show.append(body["built"]) or True
    b.read_convex, b.time.time = (lambda: json.loads(json.dumps(shared))), lambda: now
    whole = argparse.Namespace(from_convex=True, if_shared_changed=False, dry_run=False, force=False)
    ten_minutes = argparse.Namespace(from_convex=False, if_shared_changed=True, dry_run=False, force=False)
    try:
        rows = [sheet_row(), sheet_row(row_no=2, receipt_date="2026-05-01")]
        db = database(rows)
        lib_db.Database = lambda: db
        check(b.build(whole) == 0 and runs == [("ok", 3)], f"a first build stores the cases: {runs}")
        first = stored(db)
        check(b.build(whole) == 0 and runs[-1] == ("ok", 0) and stored(db) == first, "nothing changed, nothing done")
        check(b.build(ten_minutes) == 0 and len(runs) == 2, "and the ten-minute look does nothing")

        db.execute("DELETE FROM community_case_reports WHERE row_no = 1")
        db.execute(f"INSERT INTO community_case_reports VALUES ({', '.join('?' * len(rows[0]))})", list(rows[0].values()))
        check(b.build(whole) == 0 and runs[-1] == ("ok", 0), "the same rows written again in another order build nothing")

        db.execute("UPDATE community_case_reports SET transfer_date = '2026-09-30' WHERE row_no = 2")
        check(b.build(whole) == 0 and runs[-1] == ("ok", 3), "one changed row builds")
        check(kept_to_show[-1] is True, "and its pages are shown while they're drawn again")
        changed = stored(db)
        fresh = database([rows[0], {**rows[1], "transfer_date": "2026-09-30"}])
        lib_db.Database = lambda: fresh
        b.build(whole)
        check(changed != first and changed == stored(fresh), "to the same tables as a first build of those inputs")
        lib_db.Database = lambda: db

        shared["timelines"].append({"id": "t2", "public": True, "updatedAt": 2, "category": "eb3", "i485FiledOn": "2026-02-01"})
        check(b.build(ten_minutes) == 0 and runs[-1] == ("ok", 4), "a timeline just shared is built")
        before = len(runs)
        shared["timelines"][1]["public"] = False
        check(b.build(ten_minutes) == 0 and len(runs) == before + 1, "one made private is built")
        del shared["timelines"][1]
        check(b.build(ten_minutes) == 0 and len(runs) == before + 2 and runs[-1] == ("ok", 3), "and so is one deleted")
        check(kept_to_show[-3:] == [False] * 3, f"each time the pages from before are gone at once: {kept_to_show}")
    finally:
        lib_db.Database, lib_db.record_run, b.read_convex, lib_policy_feed.expire_policy_page, b.time.time = real


if __name__ == "__main__":
    sys.exit(main())
