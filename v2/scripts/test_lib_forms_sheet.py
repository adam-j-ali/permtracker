"""A shared timeline sheet that lists each person's forms one per row (scripts/lib_forms_sheet.py): how its cells read,
how its rows become people, and what its records keep and never keep.

Every row and every date here is made up; only the shapes of the cells are a real sheet's. Run:
python3 scripts/test_lib_forms_sheet.py
"""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lib_forms_sheet as fs  # noqa: E402
import lib_reported_cases as rc  # noqa: E402

AS_OF = "2026-12-10"


def row(form: str, category: str = "", filed: str = "", biometrics: str = "", rfe: str = "", notice: str = "",
        interview: str = "", approval: str = "", card: str = "", marker: str = "", sep: bool = False) -> dict:
    return {"form": form, "category": category, "filed": filed, "biometrics": biometrics, "rfe": rfe,
            "interview_notice": notice, "interview": interview, "approval": approval, "card": card, "marker": marker,
            "sep": sep}


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    # A whole cell's date: the sheet writes days as m/d/yy or m/d/yyyy and months as "March 2021" or "May-25".
    for text, want in (("4/11/26", "2026-04-11"), ("07/02/25", "2025-07-02"), ("9/3/2026", "2026-09-03"),
                       (" 11/14/24 ", "2024-11-14"), ("March 2021", "2021-03"), ("October 2025", "2025-10"),
                       ("Jan 2026", "2026-01"), ("May-25", "2025-05"), ("Nov-24", "2024-11"), ("Sept 2024", "2024-09")):
        check(fs.read_date(text) == want, f"{text!r} reads {want}: {fs.read_date(text)!r}")
    for text in ("0911/25", "06/05/0207", "2/30/25", "13/5/25", "11/03", "2025", "pending", "Waived", "", "Jul 25"):
        check(fs.read_date(text) is None, f"{text!r} is no date (never guessed)")

    # The filing day: the form's own filing, the re-filing when the first was turned back.
    check(fs.read_filed("Initially 02/03/25 re-filed 04/07/25") == "2025-04-07", "a re-filed form is filed on its re-filing")
    check(fs.read_filed("3/18/26 re-applied on 05/04/26") == "2026-05-04", "a re-application is the filing")
    check(fs.read_filed("05/11/26 (an earlier filing was turned back)") == "2026-05-11",
          "a date with a note in brackets is the date")
    check(fs.read_filed("April 2021 and February 2023") == "2021-04", "two filings joined by 'and': the first")
    check(fs.read_filed("8/14/24 case re-opened on 07/01/2026") is None, "a date beside words no rule reads is left out")

    check(fs.read_biometrics("3/09/26 and 11/02/26") == "2026-03-09", "two biometrics: the first")
    for text in ("Waived", "Reused", "Completed", "Waived biometrics reuse", "08/04/26 2nd time biometrics",
                 "Additional checks July 2026"):
        check(fs.read_biometrics(text) is None, f"biometrics {text!r} give no day")

    # The interview that was held: a rescheduled one's new day, never a cancelled one's.
    for text, want in (("Initially 03/10/26, cancelled and rescheduled 05/12/26", "2026-05-12"),
                       ("Interview for 02/02/26 cancelled, rescheduled for 06/30/26", "2026-06-30"),
                       ("Initially scheduled May 2026, cancelled. Rescheduled again for 8/18/26", "2026-08-18"),
                       ("Feb 2026 interview cancelled/ Interview on 05/06/26", "2026-05-06"),
                       ("6/9/26", "2026-06-09")):
        check(fs.read_interview(text) == want, f"interview {text!r} is {want}: {fs.read_interview(text)!r}")
    check(fs.read_interview("09/15/26, interview will be re-scheduled as an interpreter is needed") is None,
          "an interview still to be rescheduled has no day")
    check(fs.read_interview("Interview 09/15/26 cancelled, will be rescheduled for 10/29/26") is None,
          "a day an interview will be moved to is a plan, not an interview")

    # The approval column: a decision and its day.
    for text, want in (("07/08/26", ("approved", "2026-07-08")), ("pending", ("pending", None)),
                       ("Pending", ("pending", None)), ("Approved", ("approved", None)),
                       ("Approved 08/19/25", ("approved", "2025-08-19")),
                       ("Approved EAD March 2026", ("approved", "2026-03")), ("Approved Apr 2026", ("approved", "2026-04")),
                       ("09/22/26 approved 2 weeks after a request", ("approved", "2026-09-22")),
                       ("Approved 3 weeks after interview", ("approved", None)),
                       ("June 2021 and August 2023", ("approved", "2021-06")), ("Sep-25", ("approved", "2025-09")),
                       ("06/11/25 intent to deny", (None, None)), ("Paused pending a court date", (None, None)),
                       ("6/2/25 but had to apply again after a denial", (None, None)),
                       ("Expedited request, received EAD card 06/19/26", (None, None)), ("11/03", (None, None)),
                       ("", (None, None))):
        check(fs.read_approval(text) == want, f"approval {text!r} reads {want}: {fs.read_approval(text)!r}")

    for text, want in (("Received 11/05/26", "2026-11-05"), ("06/12/26 card received", "2026-06-12"),
                       ("Received", None), ("", None), ("11/06/26", "2026-11-06")):
        check(fs.read_card(text) == want, f"card {text!r} reads {want}")

    # The RFE column: the day the request came and the day it was answered, read from the words around each date.
    for text, want in (
            ("RFE 04/02/26, responded 04/02/26 with a translation", ("2026-04-02", "2026-04-02")),
            ("03/04/25 received RFE. 05/12/25 received response from RFE.", ("2025-03-04", "2025-05-12")),
            ("Rfe received 05/01/25 and responded 05/06/25. Received case denial 08/20/25 and filed to re-open "
             "case 09/02/25. Motion approved 10/14/25.", ("2025-05-01", "2025-05-06")),
            ("RFE 02/11/25", ("2025-02-11", None)),
            ("Yes- Typo on a translation on 04/08/26. Response on 05/01/26.", ("2026-04-08", "2026-05-01")),
            ("10/02/25 RFE received for tax papers, responded and received 10/20/25", ("2025-10-02", "2025-10-20")),
            ("03/19/2026 Received and responded same day", ("2026-03-19", "2026-03-19")),
            ("07/08/25 for I-130a, responded same day", ("2025-07-08", "2025-07-08")),
            ("Yes, responded on 05/13/26", (None, "2026-05-13")),
            ("RFE during interview needed a new medical, submitted. Received response 05/13/26.", (None, "2026-05-13")),
            ("RFE on 11/12/25 and response received on 01/06/2026", ("2025-11-12", "2026-01-06")),
            ("Received RFE in February 2026, responded to it.", ("2026-02", None)),
            ("Rfe for I-864, received on 08/03/26 and responded on 08/05/26", ("2026-08-03", "2026-08-05")),
            ("Replied to rfe on 08/14/26, rfe received asking for evidence", (None, "2026-08-14")),
            ("04/06/26 RFE for medical, 4/14/26 received", ("2026-04-06", None)),
            ("RFE on 05/19/26, info sent and receipt info on 07/09/26", ("2026-05-19", None)),
            ("02/23/26 for I-864", ("2026-02-23", None)),
            ("12/01 RFE for i-485", (None, None)),
            ("Referred to court, case paused, a hearing in November 2026", (None, None)),
            ("No", (None, None)), ("", (None, None)),
            ("RFE 05/01/26, responded 04/20/26", ("2026-05-01", None)),
            ("Denied 07/14/25 and re-opened 08/01/25, motion approved 09/03/25. RFE 10/06/25", ("2025-10-06", None))):
        check(fs.read_rfe(text) == want, f"RFE {text[:48]!r} reads {want}: {fs.read_rfe(text)!r}")

    check(fs.approved_mark("APPROVED") and fs.approved_mark("Approved") and not fs.approved_mark(""),
          "the sheet's last column marks an approved person")

    # Forms: only a form's own code, so a name spilling in from the column beside it never stays.
    check(fs.form_of("I-485") == "I-485" and fs.form_of("xy I-130") == "I-130" and fs.form_of("N-400") == "N-400",
          "a form is its code alone")
    check(fs.form_of("I-480") is None and fs.form_of("Introduced") is None, "a form that doesn't exist is none")

    # The case's basis, from its rows' categories and its own forms.
    for cats, forms, want in (
            (["Marriage to citizen"], {"I-130", "I-485"}, ("Family", None, None)),
            (["EB-2"], {"I-485"}, ("EB-2", None, None)),
            (["EB2-NIW"], {"I-485", "I-765"}, ("EB-2 NIW", None, None)),
            (["EB-2 NIW derivative"], {"I-131", "I-485"}, ("EB-2 NIW", None, None)),
            (["EB1-a"], {"I-140", "I-485"}, ("EB-1A", None, None)),
            (["H1b to EB2"], {"I-485"}, ("EB-2", None, None)),
            (["EB3"], {"I-485"}, ("EB-3", None, None)),
            (["K1 Marriage"], {"I-485", "I-765"}, ("Family", None, None)),
            (["Mother of citizen"], {"I-130", "I-485"}, ("Family", None, None)),
            (["Son is a citizen"], {"I-485"}, ("Family", None, None)),
            (["F1, spouse has a green card"], {"I-130", "I-485"}, ("Family", None, None)),
            (["Married to USC, came on B2", "Daca", "C9"], {"I-130", "I-485", "I-765"}, ("Family", None, None)),
            (["H1B"], {"I-130", "I-485", "I-765"}, ("Family", None, None)),
            ([""], {"I-485"}, (None, "unclear", None)),
            (["J1 Visa"], {"I-485"}, (None, "unclear", None)),
            (["EB-2"], {"I-130", "I-485"}, (None, "unclear", None)),
            (["EB-3", "Marriage to citizen"], {"I-485"}, (None, "unclear", None)),
            (["Cuban Adjustment"], {"I-485"}, (None, None, "another basis")),
            (["5 year"], {"N-400"}, (None, None, "naturalization"))):
        got = fs.basis_of(cats, forms)
        check(got == want, f"{cats} with {sorted(forms)} is {want}: {got}")

    # People: a thick line closes a person; a block holding a second petition of one kind is a second person.
    rows = [row("I-130", sep=False), row("I-485"), row("I-765", sep=True),
            row("I-485", sep=True),
            row("I-130"), row("I-485"), row("I-130"), row("I-480", sep=True),
            row("I-130"), row("I-485"), row("I-765"), row("I-765", sep=True),
            row("I-130"), row("I-485")]
    people = fs.people(rows)
    check([len(p) for p in people] == [3, 1, 2, 2, 4, 2], f"people by block and repeated petition: {[len(p) for p in people]}")

    # A family case's record.
    cat = "P1 visitor, marriage to citizen"
    fam = [row("I-130", cat, "2/11/24", "03/20/24", notice="06/02/26", interview="7/7/2026", approval="07/07/26"),
           row("I-131", cat, "2/11/24", "03/20/24", approval="07/15/24"),
           row("I-485", cat, "2/11/24", "03/20/24", notice="06/02/26", interview="7/7/2026"),
           row("I-765", cat, "2/11/24", "03/20/24", approval="04/01/2024", sep=True)]
    rec, rep = fs.person_record(fam, 7, source="example-sheet", office="TAM", as_of=AS_OF)
    want = {"source": "example-sheet", "key": "7", "as_of": AS_OF, "office": "TAM", "category": "Family",
            "priority_date": "2024-02-11", "i485_receipt": "2024-02-11", "biometrics": "2024-03-20",
            "interview_scheduled": "2026-06-02", "interview": "2026-07-07", "ap": "2024-07-15", "ead": "2024-04-01"}
    check(rec == want, f"a family case's record: {rec}")
    rc.check_record(rec)
    check(True, "the record passes the merge's own check")
    check([f["form"] for f in rep["forms"]] == ["I-130", "I-131", "I-485", "I-765"]
          and rep["forms"][0]["interview_notice"] == "2026-06-02" and rep["forms"][0]["decided"] == "2026-07-07",
          f"the person's forms keep each form's dates: {rep['forms'][0]}")
    text = json.dumps([rec, rep])
    for never in ("P1 visitor", "marriage to citizen", "translation"):
        check(never not in text, f"never kept: {never}")

    # Approved, an RFE, a card, and a date after the sheet's day left out.
    one = [row("I-485", "", "4/02/24", rfe="RFE 04/20/26, responded 04/20/26 with a translation",
               notice="02/09/2026", interview="03/10/2026", approval="08/03/26", card="Received 08/24/26",
               marker="APPROVED", sep=True)]
    rec, rep = fs.person_record(one, 2, source="example-sheet", office="TAM", as_of=AS_OF)
    check(rec.get("i485_decided") == "2026-08-03" and rec.get("i485_decision") == "approved" and rec.get("card") == "2026-08-24",
          f"an approval and its card: {rec}")
    check(rec.get("i485_rfe_issued") == "2026-04-20" and rec.get("i485_rfe_answered") == "2026-04-20", "the RFE's days")
    check(rec.get("basis") == "unclear" and "category" not in rec, "no category and no family petition: unclear")
    check("translation" not in json.dumps([rec, rep]), "the RFE's words are never kept")

    late = [row("I-130", "Marriage to citizen", "6/18/25", interview="4/6/26", approval="4/7/26"),
            row("I-485", "Marriage to citizen", "6/18/25", "7/16/25", interview="4/6/26", approval="08/19/27", sep=True)]
    rec, rep = fs.person_record(late, 3, source="example-sheet", office="TAM", as_of=AS_OF)
    check("i485_decided" not in rec and "i485_decision" not in rec, f"an approval after the sheet's day is left out: {rec}")
    check({"form": "I-485", "field": "decided", "why": "after the sheet's day"} in rep["dropped"], f"and named: {rep['dropped']}")

    # A cell counts as an unread date only when it writes something shaped like one: a form's number isn't a date.
    _, missed = fs.form_dates(row("I-765", rfe="I-765 rejected due to a missing signature, sent again", approval="0911/25"))
    check(missed == [{"form": "I-765", "field": "approval"}], f"a typo'd date is unread, a form number isn't: {missed}")

    # Two dates out of order: the one another of the person's rows also gives stands; with neither or both backed,
    # neither is trusted.
    typo = [row("I-130", "Marriage to citizen", "4/21/22", interview="4/7/23", approval="04/13/23"),
            row("I-485", "Marriage to citizen", "4/16/23", interview="4/7/23", approval="Pending", sep=True)]
    rec, rep = fs.person_record(typo, 4, source="example-sheet", office="TAM", as_of=AS_OF)
    check("i485_receipt" not in rec and rec.get("interview") == "2023-04-07" and rec.get("priority_date") == "2022-04-21",
          f"an I-485 filed after its own interview, which the I-130's row also gives: the filing left out: {rec}")
    check({"form": "I-485", "field": "filed", "why": "out of order"} in rep["dropped"], f"and named: {rep['dropped']}")
    alone = [row("I-485", "Marriage to citizen", "4/16/23", interview="4/7/23", sep=True)]
    rec, _ = fs.person_record(alone, 14, source="example-sheet", office="TAM", as_of=AS_OF)
    check("i485_receipt" not in rec and "interview" not in rec, f"nothing backs either: both left out: {rec}")
    pd_typo = [row("I-130", "Marriage to citizen", "2/19/26"), row("I-131", "Marriage to citizen", "2/19/25"),
               row("I-485", "Marriage to citizen", "2/19/25", interview="8/11/2026"),
               row("I-765", "Marriage to citizen", "2/19/25", sep=True)]
    rec, _ = fs.person_record(pd_typo, 15, source="example-sheet", office="TAM", as_of=AS_OF)
    check("priority_date" not in rec and rec.get("i485_receipt") == "2025-02-19",
          f"an I-130 filed a year after the I-485 its other forms were filed with: the I-130's day left out: {rec}")
    late_bio = [row("I-130", "Marriage to citizen", "11/20/24", interview="5/28/26"),
                row("I-485", "Marriage to citizen", "11/20/24", "10/13/26", interview="5/28/26", sep=True)]
    rec, _ = fs.person_record(late_bio, 16, source="example-sheet", office="TAM", as_of=AS_OF)
    check("biometrics" not in rec and rec.get("interview") == "2026-05-28",
          f"biometrics after the interview aren't the case's first: {rec}")

    # A work permit of another kind (DACA's) is never the I-485's; a work permit before the I-485 isn't either.
    cat = "Married to USC, came on B2"
    daca = [row("I-130", cat, "10/14/22", "Waived", interview="5/20/23", approval="05/29/23"),
            row("I-485", cat, "10/24/22", "Waived", interview="5/20/23", approval="11/09/23", marker="APPROVED"),
            row("I-765", "Daca", "06/15/23", "6/24/2023", approval="9/01/23"),
            row("I-765", "C9", "06/15/23", "6/24/2023", sep=True)]
    rec, _ = fs.person_record(daca, 5, source="example-sheet", office="TAM", as_of=AS_OF)
    check("ead" not in rec and rec.get("i485_decided") == "2023-11-09", f"DACA's work permit isn't the I-485's: {rec}")
    early = [row("I-485", "K1 Marriage", "01/12/26", "2/10/26", interview="6/2/26", approval="06/11/26"),
             row("I-765", "K1 Marriage", "01/12/26", "2/10/26", approval="2/3/25", sep=True)]
    rec, _ = fs.person_record(early, 6, source="example-sheet", office="TAM", as_of=AS_OF)
    check("ead" not in rec and rec.get("i485_receipt") == "2026-01-12", f"a work permit before its filing is left out: {rec}")

    # An employment case with its I-140: the self-petition's priority date is its I-140's filing day.
    eb1 = [row("I-140", "EB1-a", "2/3/25", approval="08/12/25"),
           row("I-485", "EB1-a", "2/9/26", "3/5/26 and 11/12/26", notice="09/08/26", interview="10/13/26", sep=True)]
    rec, _ = fs.person_record(eb1, 8, source="example-sheet", office="TAM", as_of=AS_OF)
    check(rec.get("category") == "EB-1A" and rec.get("i140_receipt") == "2025-02-03" and rec.get("priority_date") == "2025-02-03"
          and rec.get("i140_decided") == "2025-08-12" and rec.get("i140_decision") == "approved"
          and rec.get("biometrics") == "2026-03-05", f"an EB-1A case: {rec}")
    eb3 = [row("I-140", "EB3", "3/1/25", approval="05/02/25"), row("I-485", "EB3", "3/1/25", sep=True)]
    rec, _ = fs.person_record(eb3, 13, source="example-sheet", office="TAM", as_of=AS_OF)
    check(rec.get("i140_receipt") == "2025-03-01" and "priority_date" not in rec,
          f"a PERM-based I-140's filing day isn't its priority date (PERM's filing is): {rec}")

    # Not a green card case, or another basis: no record, and why.
    rec, rep = fs.person_record([row("N-400", "5 year", "5/19/2024", interview="6/24/25", sep=True)], 9,
                                source="example-sheet", office="TAM", as_of=AS_OF)
    check(rec is None and rep["left_out"] == "naturalization", f"a naturalization isn't a green card case: {rep}")
    rec, rep = fs.person_record([row("I-485", "Cuban Adjustment", "6/3/25", sep=True)], 10,
                                source="example-sheet", office="TAM", as_of=AS_OF)
    check(rec is None and rep["left_out"] == "another basis", f"another basis is left out: {rep}")

    # The sheet's own last column says the person was approved when the I-485's approval cell gives no day.
    marked = [row("I-130", "Marriage to citizen", "December 2024", interview="6/16/26",
                  approval="Approved 3 weeks after interview", marker="APPROVED"),
              row("I-485", "Marriage to citizen", "December 2024", interview="06/16/26", sep=True)]
    rec, _ = fs.person_record(marked, 11, source="example-sheet", office="TAM", as_of=AS_OF)
    check(rec.get("i485_decision") == "approved" and "i485_decided" not in rec, f"approved by the sheet's mark, no day: {rec}")
    pend = [row("I-485", "Marriage to citizen", "3/4/26", approval="pending", marker="APPROVED", sep=True)]
    rec, _ = fs.person_record(pend, 12, source="example-sheet", office="TAM", as_of=AS_OF)
    check("i485_decision" not in rec, f"a mark against a pending I-485 says nothing: {rec}")

    # Reading the PDF's grid: row edges from the cell borders, the thick lines that close a person, the header's names.
    edges = fs.row_edges(header_bottom=67.8, tops=[53.4, 67.6, 88.5, 88.9, 109.1, 120.5, 300.0], bottom=120.6)
    check(edges == [67.8, 88.5, 109.1, 120.6], f"row edges below the header, near ones as one: {edges}")
    check(fs.column_fields(["Name", "Form Type", "Category", "Priority Date", "Biometrics", "RFE", "Interview Notice",
                            "Interview", "Interviewer", "Information given at interview", "API info", "Approval",
                            "Card Produced/R eceived", "Military Y/N", "Country part of 39 or 75 list", ""])
          == [None, "form", "category", "filed", "biometrics", "rfe", "interview_notice", "interview", None, None, None,
              "approval", "card", None, None, "marker"], "each column by its header; the ones never kept are None")
    try:
        fs.column_fields(["Name", "Form Type", "Category", "Priority Date", "Notes"])
        check(False, "refuses a header it doesn't know")
    except ValueError:
        check(True, "refuses a header it doesn't know")

    print(f"{failures} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
