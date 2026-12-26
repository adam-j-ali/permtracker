#!/usr/bin/env python3
"""A saved case of an account that agreed to every counted fact (Convex's lib/countedFacts.ts), in the merge: each kind of
case counts in its own figures and nowhere else, none is ever listed, and no figure beside a place, a priority date's month
or a count under five can be traced to one of them."""
from __future__ import annotations

import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_reported_cases as b  # noqa: E402
import lib_reported_cases as rc  # noqa: E402
import lib_reported_summary as rs  # noqa: E402

TODAY = dt.date(2026, 11, 19)
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    print(("  ok   " if ok else "  FAIL ") + what)
    failures += not ok


def ago(days: int) -> str:
    return (TODAY - dt.timedelta(days=days)).isoformat()


def saved(i: int, basis: str, **facts) -> dict:
    return {"id": f"{basis}{i}", "updatedAt": 1795118400000, "facts": {"basis": basis, **facts}}


def built(rows: list[dict], sheets: list[dict] = ()) -> tuple[list[dict], dict]:
    """(the merged cases, every summary the pages read) for saved cases beside a sheet's public rows."""
    cases, _ = b.build_cases({"app": rows, "sheets": list(sheets)})
    return cases, {k: json.loads(v) for k, v in b.summary_rows(cases, TODAY).items()}


def side(summary: dict, sid: str) -> dict | None:
    return next((s for s in summary["side"] if s["id"] == sid), None)


def step(summary: dict, sid: str, where: str = "steps") -> dict:
    return next(s for s in summary[where] if s["id"] == sid)


def sheet_485(i: int, wait: int, **more) -> dict:
    """A community sheet's public row: an I-485 at an office, approved."""
    return {"source": "sheet-a", "row_no": i, "valid_as_of": ago(1), "office": "SFV", "category": "EB-2", "country": "India",
            "receipt_date": ago(30 * i + wait), "approval_date": ago(30 * i), **more}


def kinds() -> None:
    """Each kind's facts, in the merge's words."""
    emp = b.app_record(saved(1, "employment", category="EB-3-other", country="NG", priorityDate="2024-02-01", pwdFilingDate="2023-06-01",
                             pwdDeterminationDate="2023-12-01", eta9089FilingDate="2024-02-01", eta9089CertificationDate="2025-06-01",
                             rfi={"issued": "2025-01-05", "answered": "2025-02-01"}, i140FilingDate="2025-07-01",
                             i140I907ReceivedDate="2025-08-01", i140PremiumProcessing=True, i140ApprovalDate="2025-08-20",
                             i140ServiceCenter="Texas", i485FieldOffice="SFV", pwdDirectorAskedDate="2023-12-20", pwdDirectorAnsweredDate="2024-01-10",
                             requests=[{"form": "I-140", "issued": "2025-07-10", "answered": "2025-07-20"},
                                       {"form": "I-485", "issued": "2026-01-05"}, {"form": "I-485", "issued": "2026-02-05", "answered": "2026-03-01"}]))
    rc.check_record({k: v for k, v in emp.items() if v is not None})
    check(emp["category"] == "EB-3 EW" and emp["chargeability"] == "ROW" and emp["center"] == "TSC" and emp["office"] == "SFV"
          and emp["priority_date"] == "2024-02-01", f"category, country line, center, office and priority date: {emp}")
    check(emp["premium"] == "after filing" and emp["i140_premium_on"] == "2025-08-01" and emp["perm_rfi"] == "2025-01-05"
          and emp["i140_rfe_answered"] == "2025-07-20" and emp["i485_rfe_issued"] == "2026-02-05",
          "premium added later, DOL's request and each form's newest one")
    check(emp["wage_director_asked"] == "2023-12-20" and emp["wage_director_answered"] == "2024-01-10", "a wage review's two days")
    check(b.app_record(saved(1, "employment", country="CN"))["chargeability"] == "China", "a country with its own line keeps it")
    daca = b.app_record(saved(1, "daca", dacaRequestType="initial", i821dFilingDate=ago(200), i821dApprovalDate=ago(20)))
    check(daca["i821d_round"] == "first" and daca.get("category") is None, "a first DACA request")
    check(b.app_record(saved(1, "opt", optCategory="c3c", optFilingDate=ago(90)))["stem_filed"] == ago(90), "a STEM extension apart from OPT")
    check(b.app_record(saved(1, "h4", h4StatusOnly=True, i539FilingDate=ago(90)))["h4_filed"] == ago(90)
          and b.app_record(saved(1, "h4", h4FilingDate=ago(90)))["h4_ead_filed"] == ago(90), "H-4 status and its work permit apart")
    h1b = b.app_record(saved(1, "employment", h1bFilingDate=ago(100), h1bApprovalDate=ago(90), premiumStartDate=ago(100)))
    check(h1b["h1b_decision"] == "approved" and h1b["h1b_premium"] == "yes", "an H-1B's petition")
    check(b.app_record(saved(1, "something-new", x="y")) is None, "a kind this build doesn't know is left out")
    for basis in b.FACTS_OF:
        rec = b.app_record(saved(1, basis))
        check(rec["shows"] is False and rec["source"] == "app", f"{basis}: never listed")
        rc.check_record({k: v for k, v in rec.items() if v is not None})


def perm_reviews() -> None:
    """A PERM's audit answer, reconsideration and appeal: figures over five cases at least, in no row and no green card step."""
    audited = lambda i, **more: saved(i, "employment", category="EB-2", eta9089FilingDate=ago(700 + i), eta9089AuditDate=ago(330 + i),  # noqa: E731
                                      eta9089AuditResponseDate=ago(305 + i), **more)
    certified = [audited(i, eta9089CertificationDate=ago(105 + i)) for i in range(5)]
    # Denied 110 days after the answer, and certified on reconsideration: DOL's decision after the answer is the denial.
    reopened = [audited(10 + i, eta9089DenialDate=ago(205 + i), eta9089ReconsiderationDate=ago(200 + i), eta9089CertificationDate=ago(80 + i)) for i in range(2)]
    # Denied 120 days after it, asked again, kept denied, then appealed: the notice answers the reconsideration, never a later certification.
    appealed = [audited(20 + i, eta9089DenialDate=ago(205 + i), eta9089ReconsiderationDate=ago(200 + i), eta9089ReconsiderationDeniedDate=ago(100 + i),
                        eta9089BalcaRequestDate=ago(90 + i), eta9089CertificationDate=ago(1)) for i in range(3)]
    all_of = built(certified + reopened + appealed)[1]["all"]
    fig = lambda out, sid: (f["n"], f["median"]) if (f := side(out, sid)) else None  # noqa: E731
    check(fig(all_of, "perm-audit-answer") == (10, 25), f"the audit letter to its answer: {fig(all_of, 'perm-audit-answer')}")
    check(fig(all_of, "perm-audit-decision") == (10, 160), f"the answer to DOL's first decision after it: {fig(all_of, 'perm-audit-decision')}")
    check(fig(all_of, "perm-reconsideration") == (5, 100), f"a reconsideration, asked to answered: {fig(all_of, 'perm-reconsideration')}")
    check(fig(all_of, "perm-appeal") is None, "an appeal with no answer sent makes no figure")
    four = built(certified[:3] + appealed[:1])[1]["all"]
    check(fig(four, "perm-audit-answer") is None and fig(four, "perm-audit-decision") is None, "four cases make no figure")
    answered = [audited(30 + i, eta9089DenialDate=ago(290 + i), eta9089BalcaRequestDate=ago(280 + i), eta9089BalcaDecisionDate=ago(30 + i),
                        eta9089CertificationDate=ago(20 + i)) for i in range(5)]
    cases, out = built(answered)
    check(fig(out["all"], "perm-appeal") == (5, 250) and fig(out["all"], "perm-reconsideration") is None,
          f"an appeal, once its answer is sent, and no reconsideration nobody asked for: {fig(out['all'], 'perm-appeal')}")
    rows = [b.case_row(c, 0) for c in cases]
    check(all(r["shows"] == 0 for r in rows) and not any(ago(305) in str(r) or ago(280) in str(r) for r in rows), "none of the days is in a row")
    older = b.app_record({"id": "x", "updatedAt": 1795118400000, "eta9089FilingDate": ago(700), "eta9089AuditDate": ago(330),
                          "eta9089AuditResponseDate": ago(305), "eta9089BalcaRequestDate": ago(280)})
    check(ago(330) in str(older) and ago(305) not in str(older) and ago(280) not in str(older), "the older rule sends none of them")


def apart() -> None:
    """Family, asylum, TPS, DACA and K-1 cases move no employment figure."""
    rows = ([saved(i, "family", familyCategory="F2A", i130FilingDate=ago(400 + i), i130ApprovalDate=ago(30 + i), i485FilingDate=ago(390),
                   i485ApprovalDate=ago(20)) for i in range(5)]
            + [saved(i, "asylum", eadFilingDate=ago(200 + i), eadApprovalDate=ago(60 + i), eadReceivedDate=ago(50 + i)) for i in range(5)]
            + [saved(i, "tps", i821FilingDate=ago(300 + i), i821ApprovalDate=ago(30 + i)) for i in range(5)]
            + [saved(i, "daca", dacaRequestType="renewal", i821dFilingDate=ago(150 + i), i821dApprovalDate=ago(30 + i)) for i in range(4)]
            + [saved(i, "k1", k1FilingDate=ago(500 + i), k1ApprovalDate=ago(200 + i), k1InterviewDate=ago(60 + i), k1VisaIssuedDate=ago(50 + i)) for i in range(5)])
    cases, out = built(rows)
    emp, fam = out["all"], out["family"]
    check(emp["headline"]["cases"] == 0 and all(s["n"] == 0 for s in emp["steps"] if s["group"] != "consular"),
          f"no employment figure holds one: {emp['headline']}")
    check(step(fam, "i130")["median"] == 370 and step(fam, "i485-gc")["median"] == 370, "a family case counts with families")
    check(side(emp, "i821")["median"] == 270 and side(emp, "ead-asylum-card")["median"] == 10 and side(emp, "i129f")["median"] == 300,
          "TPS, the asylum work permit and the I-129F each in their own figure")
    check(side(emp, "i821d-renewal") is None, "four DACA renewals aren't named at all")
    check(step(emp, "consular-visa")["median"] == 10, "a K-1's consulate days count with every visa's")
    check(not any(c["shows"] for c in cases) and not b.public_cases(cases) and not any(k.startswith(("days:", "placedays:")) for k in out),
          "none is listed, and none is in a reader's own time frame")
    check(all(b.case_row(c, 0)["shows"] == 0 and "app" not in b.case_row(c, 0)["source_names"] for c in cases), "nor named as a source")


def places() -> None:
    """Beside an office, saved cases join only five at a time, and only what they add in fives shows."""
    public = [sheet_485(i, 100) for i in range(1, 7)]
    mine = lambda n: [saved(i, "employment", category="EB-2", country="IN", i485FieldOffice="SFV", i485FilingDate=ago(410 + 7 * i),  # noqa: E731
                            i485ApprovalDate=ago(10 + 7 * i)) for i in range(n)]
    office = lambda n: step(built(mine(n), public)[1]["office:SFV"], "i485-gc")  # noqa: E731
    alone, four, five, nine = office(0), office(4), office(5), office(9)
    check(alone["n"] == 6 and alone["median"] == 100, f"the listed cases alone: {alone['n']}, {alone['median']}")
    check(four == alone, "four saved cases change nothing beside the office")
    check(five["n"] == 11 and five["median"] == 100 and five["p75"] == 400, f"five join together: {five['n']}")
    check(nine["n"] == 11, "the next joins with the four after it, never alone")
    cases, out = built(mine(5))
    check(out["office:SFV"]["cases"] == 5 and out["office:SFV"]["waiting"] == rs.waiting([], TODAY),
          "an office known only from five saved cases has its figure, and says nothing of who waits there")
    check("office:SFV" not in built(mine(4))[1], "from four it has none")


def slices() -> None:
    """Every month, window and step beside a place or a priority date takes saved cases in fives of its own."""
    # Seven saved cases at an office, five decided in one month and two in another: the two never show.
    near = [saved(i, "employment", category="EB-2", country="IN", i485FieldOffice="SFV", i485FilingDate=ago(300 + i), i485ApprovalDate=f"2026-10-{i + 1:02d}") for i in range(5)]
    far = [saved(9 + i, "employment", category="EB-2", country="IN", i485FieldOffice="SFV", i485FilingDate=ago(700 + i), i485ApprovalDate=f"2026-07-{i + 1:02d}") for i in range(2)]
    fig = step(built(near + far)[1]["office:SFV"], "i485-gc")
    months = {m["month"]: m["n"] for m in fig["months"] if m["n"]}
    check(fig["n"] == 5 and months == {"2026-10": 5}, f"at an office: {fig['n']}, {months}")
    listed = [{"source": "sheet-a", "row_no": i, "valid_as_of": ago(1), "office": "SFV", "category": "EB-2", "country": "India",
               "receipt_date": ago(400 + i), "approval_date": f"2026-07-{i + 10:02d}"} for i in range(5)]
    fig = step(built(near + far, listed)[1]["office:SFV"], "i485-gc")
    check({m["month"]: m["n"] for m in fig["months"] if m["n"]} == {"2026-10": 5, "2026-07": 5}, "nor beside five listed ones in their month")
    # Six people on a priority date's line, one of them approved: the line says five filed and no approval.
    line = [saved(i, "employment", category="EB-2", country="IN", priorityDate=f"2014-03-{i + 1:02d}", i485FilingDate=ago(300 + i),
                  **({"i485ApprovalDate": ago(30)} if i == 0 else {})) for i in range(6)]
    cohort = built(line)[1]["priority-dates"]["cohorts"][0]
    counts = {s["id"]: s["n"] for s in cohort["steps"] if s["n"]}
    check(cohort["people"] == 5 and counts == {"filed": 5} and all(x["count"] >= 5 for x in cohort["newest"]), f"on a priority date's line: {counts}, {cohort['newest']}")


def small_counts() -> None:
    """A count under five is the public posts' own."""
    public = [sheet_485(i, 100) for i in range(1, 4)]
    fig = step(built([saved(9, "employment", category="EB-2", i485FilingDate=ago(200), i485ApprovalDate=ago(35))], public)[1]["all"], "i485-gc")
    check(fig["n"] == 3 and fig["median"] is None and sum(m["n"] for m in fig["months"]) == 3, f"three public, one saved, three said: {fig['n']}")
    alone = built([saved(9, "employment", category="EB-2", i140FilingDate=ago(200), i140ApprovalDate=ago(35), i140PremiumProcessing=False)])[1]["all"]
    check(alone["i140"] == [] and step(alone, "i485-gc")["n"] == 0, f"a saved case alone makes no row: {alone['i140']}")


def lines() -> None:
    """A priority date's month, by category and country."""
    mine = lambda n: [saved(i, "employment", category="EB-2", country="IN", priorityDate=f"2014-03-{i + 1:02d}",  # noqa: E731
                            i485FilingDate=ago(300 + i)) for i in range(n)]
    held = lambda rows, sheets=(): [(c["month"], c["people"]) for c in built(rows, sheets)[1]["priority-dates"]["cohorts"]]  # noqa: E731
    check(held(mine(4)) == [] and held(mine(5)) == [("2014-03", 5)] and held(mine(8)) == [("2014-03", 5)],
          f"saved cases make a line in fives: {held(mine(4))}, {held(mine(5))}, {held(mine(8))}")
    check(held(mine(3), [sheet_485(1, 100, priority_date="2014-03-09")]) == [("2014-03", 1)], "three beside a public one add nothing to it")


def main() -> int:
    for part in (kinds, perm_reviews, apart, places, slices, small_counts, lines):
        print(part.__doc__.strip().splitlines()[0])
        part()
    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
