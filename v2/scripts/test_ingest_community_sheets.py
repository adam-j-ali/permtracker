"""The community sheet loader (scripts/ingest_community_sheets.py): what it reads, what it never keeps, what it refuses.

The fixture is synthetic: the San Fernando Filers sheet's own header row (Nov 19 2026) over made-up rows, so no
real person's username, receipt or dates sit in this public repository.
Run: python3 scripts/test_ingest_community_sheets.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import ingest_community_sheets as cs  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
# A copy of one sheet's settings, kept with the test: the live parse settings are private, so CI can't read them.
SHEET = {"key": "sfv-filers", "name": "San Fernando Filers", "office": "SFV", "sheet_id": "x", "gid": "0", "min_rows": 1,
         "headers": {"category": ["Status"], "receipt_date": ["RD"], "approval_date": ["Approval"]},
         "required": ["category", "receipt_date", "transfer_date", "approval_date"]}


def main() -> int:
    failures = 0

    def check(ok: bool, what: str) -> None:
        nonlocal failures
        print(("  ok   " if ok else "  FAIL ") + what)
        failures += not ok

    data = open(os.path.join(HERE, "fixtures", "community", "sfv_filers_synthetic.csv"), "rb").read()
    rows, counts = cs.parse_sheet(data, SHEET, "2026-11-19")
    check(len(rows) == 3 and counts["read"] == 3, "three cases read, the blank row passed over")
    text = repr(rows)
    check(not any(x in text for x in ("user_alpha1", "user-beta2", "user_gamma3", "IOE0936")),
          "no username and no receipt prefix in what is kept")
    a, b, c = rows
    check(a["category"] == "EB-3" and a["visa_status"] == "H1B",
          "Status is the category and Current Visa Status the visa held now, never one for the other")
    check(a["receipt_date"] == "2026-04-10" and a["transfer_date"] == "2026-06-06" and a["approval_date"] == "2026-07-25",
          "dates read as the sheet writes them")
    check(c["receipt_date"] == "2026-03-03", "a two-digit year reads as 20xx")
    check(a["silent_updates"] == '["2026-06-10", "2026-06-20", "2026-07-01"]',
          "silent updates written without a year land in the year between the receipt and the row's as-of day")
    check(a["fta0"] == "yes 2026-07-15" and a["fta1"] == "no" and b["fta0"] == "yes" and c["rfe"] == "yes 2026-11-03",
          "yes-or-no columns keep the answer and its day")
    check(b["priority_date"] is None and b["priority_note"] == "Current" and counts["priority_words"] == 1,
          "a priority date written in words is kept as words and counted")
    check(b["category"] == "EB-2 NIW" and b["chargeability"] == "row" and c["chargeability"] == "india",
          "categories and chargeability read the sheet's spellings")
    check(a["dependent"] == 0 and b["dependent"] == 1, "dependent reads yes and no in any case")
    check([r["row_no"] for r in rows] == [1, 2, 3] and all(r["office"] == "SFV" for r in rows),
          "rows numbered in the sheet's order, at the sheet's office")

    try:
        cs.parse_sheet(data, {**SHEET, "min_rows": 50}, "2026-11-19")
        check(False, "a sheet under its floor is refused")
    except cs.Refused:
        check(True, "a sheet under its floor is refused")
    renamed = data.replace(b"Approval", b"Approved on", 1)
    try:
        cs.parse_sheet(renamed, SHEET, "2026-11-19")
        check(False, "a sheet whose columns changed is refused, naming the missing one")
    except cs.Refused as e:
        check("approval_date" in str(e), "a sheet whose columns changed is refused, naming the missing one")

    class FakeDb:
        def __init__(self, stored: int):
            self.stored, self.sent = stored, []

        def execute(self, sql, args=None):
            return {"rows": [[self.stored]]}

        def pipeline(self, reqs, **_):
            self.sent.extend(reqs)

    import lib_db
    real_query = lib_db.query_rows
    lib_db.query_rows = lambda db, sql, args=None: [[db.stored]]
    try:
        db = FakeDb(stored=10)
        try:
            cs.write(db, SHEET, rows)
            check(False, "a sheet that lost more than half its stored rows is refused, and nothing is sent")
        except cs.Refused:
            check(not db.sent, "a sheet that lost more than half its stored rows is refused, and nothing is sent")
        db = FakeDb(stored=4)
        cs.write(db, SHEET, rows)
        sqls = [r["stmt"]["sql"] for r in db.sent]
        check(sqls[-1].startswith("DELETE") and all(s.startswith("INSERT") for s in sqls[:-1]),
              "the new rows go in before the old ones past them come out")
    finally:
        lib_db.query_rows = real_query

    # Sheets with many tabs, an office column and their own words (Nov 19 2026). Made-up rows in the real layouts.
    def tab(*lines: str) -> bytes:
        return ("\n".join(lines) + "\n").encode()

    month_a = tab('PLEASE DO NOT FILTER,PLEASE DO NOT FILTER,,,',
                  'I-485 Received Date,Category,Field Office Name,EAD (I-765) Approval Date if applied,GC Approval Date,'
                  'I-140 Priority Date,Block #',
                  '4/2/2026,EB2-NIW,NBC --> San Jose (non-local) on 4/28,EAD & AP 6/12/2026,,2023-Mar,IOE0933',
                  ',EB3,,,,06/15/2024,',
                  '4/9/2026,EB-1A,Minneapolis-St. Paul (4/15),,9/30/2026,,')
    month_b = tab('Received Date (RD),Category,Field Office,GC Approved Date',
                  '5/1/2026,EB3,LA County,10/2/2026')
    multi = {"key": "all-offices", "name": "test", "tabs": [{"match": "^(apr|may) 26$"}], "min_rows": 1}
    rows, counts = cs.parse_tabs([("Apr 26", month_a), ("May 26", month_b)], multi, "2026-11-19")
    check([r["row_no"] for r in rows] == [1, 2, 3], "cases numbered across the tabs, in order")
    a, b, c = rows
    check(a["office"] == "SNJ" and b["office"] == "SPM" and c["office"] == "LAC",
          "the office a case ended at, however it's written")
    check(a["ead_date"] == "2026-06-12" and a["receipt_date"] == "2026-04-02" and a["category"] == "EB-2 NIW",
          "a date written inside words, and the category's own spelling")
    check(b["category"] == "EB-1A" and cs.category_of("EB-1A: Extraordinary ability") == "EB-1A" and cs.category_of("EB1") == "EB-1",
          "an EB-1 kind a sheet names is kept, and a bare EB-1 stays EB-1")
    check(a["priority_date"] == "2023-03", "a priority date given as a month is kept as that month")
    check(counts["empty"] == 1, "a row with only a priority date isn't a case yet")
    check("IOE0933" not in repr(rows), "the receipt block never comes in")
    check(c["approval_date"] == "2026-10-02" and b["approval_date"] == "2026-09-30", "both approval spellings read")

    try:
        cs.parse_tabs([("Apr 26", tab("Name,Notes", "x,y"))], multi, "2026-11-19")
        check(False, "a tab without the receipt column is refused")
    except cs.Refused as e:
        check("no receipt_date" in str(e), f"a tab without the receipt column is refused: {e}")
    try:
        cs.chosen_tabs(multi, [("Please Read", "1"), ("Overview", "2")])
        check(False, "a tab pattern that matches nothing refuses the sheet")
    except cs.Refused:
        check(True, "a tab pattern that matches nothing refuses the sheet")
    check(cs.chosen_tabs({"tabs": [{"match": "^LA$", "office": "LOS"}, {"match": "^LA County$", "office": "LAC"}]},
                         [("LA", "0"), ("LA County", "7"), ("Notes", "9")]) == [("LA", "0", "LOS"), ("LA County", "7", "LAC")],
          "tabs chosen by name, each with its own office")

    county = tab("Lancehaha,EB1/2/3,Status,ROW/NROW,Filing Date,FO,I-485 Approval Date",
                 "someone,EB3,Approved,ROW,3/3/2026,,8/1/2026")
    r = cs.parse_tabs([("LA County", county, "LAC")], {"key": "la", "name": "la", "min_rows": 1}, "2026-11-19")[0][0]
    check(r["office"] == "LAC" and r["category"] == "EB-3" and r["chargeability"] == "row" and "someone" not in repr(r),
          "a blank office cell takes the tab's office; 'Status' there is a case status, never the category")
    discord = tab("User,Column 1,Category,RFE,Receipt / Filing Date,Field Office (Local/Non-Local),I-485 Approval Date",
                  "u1,EB1-A,ROW,PROCESSING,1/5/2026,San Bernardino (Local),")
    conf = {"key": "d", "name": "d", "min_rows": 1,
            "headers": {"category": ["column 1"], "row": ["category"], "ignore": ["rfe"]}}
    r = cs.parse_tabs([("TimeLine", discord)], conf, "2026-11-19")[0][0]
    check(r["category"] == "EB-1A" and r["chargeability"] == "row" and r["office"] == "SBD" and r["rfe"] is None,
          "a sheet's own column names win: its category, its ROW column, its status column ignored")
    moved = tab("Username,Category,Receive Date,FO if moved from SAC,Case Still at Santa Ana",
                "u,EB2,2/2/2026,Cincinnati,", "v,EB2,2/3/2026,,No", "w,EB2,2/4/2026,,Yes")
    m1, m2, m3 = cs.parse_tabs([("data", moved, "SAC")], {"key": "s", "name": "s", "min_rows": 1}, "2026-11-19")[0]
    check(m1["office"] == "CIN" and m2["office"] == "" and m3["office"] == "SAC",
          "a case that moved takes the office it moved to, or none when the sheet doesn't say which")

    import build_reported_cases as brc
    rec = brc.sheet_record({"source": "all-offices", "row_no": 3, "office": "", "receipt_date": "2026-04-02",
                            "interview_date": "2026-06-01", "ead_date": "2026-05-01", "i140_receipt_date": "2025-12-01",
                            "i140_approval_date": "2026-01-15"})
    check(rec["office"] is None and rec["interview"] == "2026-06-01" and rec["ead"] == "2026-05-01"
          and rec["i140_decided"] == "2026-01-15" and rec["i140_decision"] == "approved",
          "no office stays no office in the merge, and the new steps reach it")

    # A consulate sheet: the post per row, the NVC and interview steps, family categories.
    nvc = tab("Timestamp,Visa category,U.S. Embassy or Consulate,Priority date,NVC case creation date,"
              "Documentarily Qualified (DQ) date,Interview Letter (IL) date,Interview date,Visa ready date",
              "1/1/2026,IR-1: Spouse of a U.S. Citizen,Cuidad Juarez,7/8/2024,2/8/2025,4/13/2025,5/20/2025,7/10/2025,7/24/2025",
              "1/2/2026,EB-2: Professionals,Atlantis,10/17/2025,,3/12/2026,,,")
    conf = {"key": "nvc", "name": "nvc", "min_rows": 1, "required": ["nvc_complete"],
            "headers": {"ignore": ["timestamp", "nvc case creation date"]}}
    (n1, n2), counts = cs.parse_tabs([("Form Responses 1", nvc)], conf, "2026-11-19")
    check(n1["post"] == "ciudad-juarez" and n1["category"] == "Family" and n1["nvc_complete"] == "2025-04-13"
          and n1["consular_scheduled"] == "2025-05-20" and n1["interview_date"] == "2025-07-10"
          and n1["visa_issued"] == "2025-07-24", "a consulate row: its post, its steps and a family category")
    check(n1["family_line"] == "IR" and n2["family_line"] is None, "a family row keeps which category its cell says")
    check(n2["post"] is None and counts.get("unknown_posts") == 1 and n2["category"] == "EB-2",
          "a consulate the site doesn't list is counted and left blank, never guessed")
    check(cs.category_of("EB-5: Investors") == "EB-5" and cs.category_of("EB-4: Certain Special Immigrants") == "EB-4"
          and cs.category_of("Undisclosed") is None, "an EB-4 or EB-5 row keeps its category; an undisclosed one has none")
    rec = brc.sheet_record({"source": "nvc", "row_no": 1, "office": "", **{k: n1[k] for k in (
        "post", "category", "nvc_complete", "consular_scheduled", "interview_date", "visa_issued")}})
    check(rec["consular_interview"] == "2025-07-10" and rec["interview"] is None and rec["post"] == "ciudad-juarez"
          and rec["visa_issued"] == "2025-07-24" and rec["consular_outcome"] == "issued",
          "a consulate interview is the consular one in the merge, and a ready visa is an issued one")
    check(rec["basis"] is None and brc.sheet_record({"source": "waits", "row_no": 1, "office": "",
                                                     "post": "nairobi", "category": None})["basis"] == "unclear",
          "a consulate row that names no category counts in neither the employment nor the family figures")

    # Dates as people type them into a sheet that asks for day, month word and year, beside the US order the sheet's own
    # date cells print. A wrong reading here would move a person's step by months without a trace.
    for typed, want in (("27-Jun-2024", "2024-06-27"), ("06-MAY-24", "2024-05-06"), ("17-July-2024", "2024-07-17"),
                        ("20/Feb/2025", "2025-02-20"), ("09-Octuber-2024", "2024-10-09"), ("5/16/2023", "2023-05-16"),
                        ("01/21/2025", "2025-01-21"), ("31-Feb-2024", None), ("Waiting", None), ("#REF!", None),
                        ("", None)):
        check(cs.parse_date(typed) == want, f"{typed!r} reads {want}: got {cs.parse_date(typed)}")

    # A consulate sheet with no header row: each field by its column letter. Made-up rows in the real layout (A the day
    # added, B nationality, C consulate, D interview location, E priority date, F sent to NVC, G months, H DQ, I the
    # interview letter, J the interview, K and L months, M notes, N and O handles).
    letters = {"key": "waits", "name": "waits", "min_rows": 1,
               "letters": {"submitted": "A", "post": ["D", "C"], "priority_date": "E", "nvc_complete": "H",
                           "consular_scheduled": "I", "interview_date": "J"}}
    waits = tab(",,,,,,,,,,,,Notes,,",
                "27-Jun-2024,Kenya,Nairobi,Nairobi,5/16/2023,,0.00,17-Aug-2023,08-Nov-2023,27-Dec-2023,,,PRIVATE NOTE,@handle,",
                "1-Apr-2024,Colombia,Colombia,Bogota,3/1/2023,,0.00,1-Jun-2024,Waiting,Waiting,,,,,",
                "1-Apr-2024,Mexico,Mexico CDJ,,3/1/2023,,0.00,1-Jun-2024,,,,,,,",
                "1-Apr-2024,India,Mumbai,Mumbai,9/1/2024,,0.00,1-Jun-2024,,,,,,,",
                "1-Apr-2024,India,Mumbai,Mumbai,3/1/2023,,0.00,1-Jun-2024,1-May-2024,,,,,,",
                "1-Apr-2024,India,Mumbai,Mumbai,3/1/2023,,0.00,1-Jun-2024,1-Jul-2024,1-Jun-2024,,,,,",
                "1-Apr-2024,India,Mumbai,Mumbai,3/1/2023,,0.00,1-Jun-2024,1-Sep-2026,1-Jan-2027,,,,,",
                ",,,,,,0.00,,,,,,,,",
                ",,,,9/19/2019,Sent to NVC,Months to Approval,Documentarily Qualified (DQ),Interview Letter,"
                "Date of Interview,DQ Wait time,,,,")
    kept, counts = cs.parse_tabs([("WaitTimes", waits)], letters, "2026-12-14")
    check(len(kept) == 2, f"two of the eight rows kept: {len(kept)}")
    w1, w2 = kept[0], kept[1 if len(kept) > 1 else 0]
    check(w1["post"] == "nairobi" and w1["priority_date"] == "2023-05-16" and w1["nvc_complete"] == "2023-08-17"
          and w1["consular_scheduled"] == "2023-11-08" and w1["interview_date"] == "2023-12-27"
          and w1["valid_as_of"] == "2024-06-27", "each field from its letter, the day added as the row's as-of day")
    check(w2["post"] == "bogota" and w2["interview_date"] is None,
          "the interview location first, the consulate when it's blank; 'Waiting' is no date")
    check("PRIVATE NOTE" not in repr(kept) and "@handle" not in repr(kept) and "Kenya" not in repr(kept),
          "the notes, the handles and the nationality never come in")
    check(counts["refused"] == {"no consulate the site lists": 1, "the priority date after DQ": 1,
                                "DQ after the interview letter": 1, "the interview letter after the interview": 1,
                                "a day after today": 1},
          f"a row whose steps run backwards, or that holds a day after today, is refused and counted: {counts['refused']}")
    check(counts["read"] == 8 and counts["empty"] == 1,
          f"a row of formulas alone isn't read, and the stray heading row has no step: {counts}")

    # Tab names as Google writes them on the sheet's page: JavaScript escapes, then HTML entities.
    page = ('items.push({name: "June \\x2725", pageUrl: "x", gid: "11"}); '
            'items.push({name: "R\\u0026D \\/ misc", pageUrl: "x", gid: "12"}); '
            'items.push({name: "Q\\"s &amp; A", pageUrl: "x", gid: "13"});')
    check(cs.tabs_in(page) == [("June '25", "11"), ("R&D / misc", "12"), ('Q"s & A', "13")],
          f"tab names read as written: {cs.tabs_in(page)}")
    first = {"key": "i485-status-first", "min_rows": 150,
             "tabs": [{"match": "^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* ?'?\\d{2}$"}]}
    check(cs.chosen_tabs(first, cs.tabs_in(page)) == [("June '25", "11", None)],
          "a month-tab pattern matches a name Google escaped")

    # The public list and the private settings, merged by key; a sheet with no settings is refused by name.
    import json as _json
    import tempfile as _tf
    with _tf.TemporaryDirectory() as d:
        pub = os.path.join(d, "public.json")
        priv = os.path.join(d, "parse.json")
        with open(pub, "w") as fh:
            _json.dump({"sheets": [{"key": "a", "name": "A", "sheet_id": "1"}, {"key": "b", "name": "B", "sheet_id": "2"}]}, fh)
        with open(priv, "w") as fh:
            _json.dump({"sheets": {"a": {"min_rows": 5, "gid": "3", "name": "not this"},
                                   "b": {"min_rows": 9, "tabs": [{"match": "x"}]}}}, fh)
        got = cs.load_config(pub, priv)
        check(got[0]["min_rows"] == 5 and got[0]["gid"] == "3" and got[1]["tabs"] == [{"match": "x"}],
              f"each sheet takes its own parse settings: {got}")
        check(got[0]["name"] == "A", "a private file can't rename a sheet: only parse settings merge")
        with open(priv, "w") as fh:
            _json.dump({"sheets": {"a": {"min_rows": 5}}}, fh)
        try:
            cs.load_config(pub, priv)
            check(False, "a sheet with no parse settings is refused")
        except ValueError as e:
            check("b" in str(e) and "a," not in str(e), f"a sheet with no parse settings is refused by name: {e}")

    # A day typed without its year, or as a spreadsheet's serial number. A wrong reading moves a person's step by a year,
    # so each condition that leaves a cell unread is held here.
    def step(cell: str, receipt: str = "3/10/2026", column: str = "EAD Approval Date") -> str | None:
        head = f"I-485 Received Date,{column}"
        got = cs.parse_tabs([("t", tab(head, f'{receipt},"{cell}"'))], {"key": "y", "name": "y", "min_rows": 1},
                            "2026-12-25")[0][0]
        return got["ead_date" if column.startswith("EAD") else "interview_date"]

    for cell, want, why in (
        ("6/12", "2026-06-12", "one year puts it between the receipt and today"),
        ("6/12 (approved)", "2026-06-12", "other words beside it"),
        ("9/26", None, "26 could be a year"),
        ("6/22", None, "22 to 27 could be a year, the low end"),
        ("6/27", None, "22 to 27 could be a year, the high end"),
        ("6/28", "2026-06-28", "28 can't be a year"),
        ("6/12 6/14", None, "two days"),
        ("pending 6/12", None, "pending"),
        ("scheduled 6/12", None, "scheduled"),
        ("waived (6/12)", None, "waived"),
        ("spouse 6/12", None, "a spouse's day"),
        ("child 6/12", None, "a child's day"),
        ("derivative 6/12", None, "a derivative's day"),
        ("wife 6/12", None, "a wife's day"),
        ("6/12 (husband)", None, "a husband's day"),
        ("dependents 6/12", None, "the dependents' day"),
        ("expected 6/12", None, "a day that's only expected"),
        ("2/30", None, "no such day"),
        ("46185", "2026-06-12", "a serial number between the receipt and today"),
        ("46000", None, "a serial number before the receipt"),
        ("47000", None, "a serial number after today"),
        ("123456", None, "six digits"),
    ):
        check(step(cell) == want, f"{cell!r}: {why}: got {step(cell)!r}")
    check(step("6/12", receipt="3/10/2025") is None, "two years fit between the receipt and today: unread")
    check(step("3/1", receipt="3/10/2026") is None, "no year puts it between the receipt and today: unread")
    check(step("6/12", column="Interview Date") is None, "a day without a year is never read in the interview column")
    check(step("46185", column="Interview Date") == "2026-06-12", "a serial number is a whole day, read there too")
    no_receipt = cs.parse_tabs([("t", tab("I-485 Received Date,EAD Approval Date,Transfer date", ",6/12,7/1/2026"))],
                               {"key": "y", "name": "y", "min_rows": 1, "required": ["transfer_date"]}, "2026-12-25")[0][0]
    check(no_receipt["ead_date"] is None, "with no receipt date there's no window, so the cell stays unread")

    # Offices as people write a move, and words that name no office.
    def offices(*cells: str) -> tuple[list[str], int]:
        lines = [f'4/2/2026,"{c}"' for c in cells]
        got, seen = cs.parse_tabs([("t", tab("I-485 Received Date,Field Office", *lines))],
                                  {"key": "o", "name": "o", "min_rows": 1, "office": "LAC"}, "2026-12-25")
        return [r["office"] for r in got], seen.get("unknown_offices", 0)

    moves = ("NBC to Washington DC", "NBC/Seattle", "NBC, Memphis", "NBC - Tampa", "from Providence to Sacramento",
             "from NBC to LA", "NBC to LA (11/26)", "Philadelphia FO to San Jose FO", "LA not LAC",
             "Orlando (non-local) ROW 02/11", "New York (Non-Local FO), Interview waived")
    check(offices(*moves) == (["WAS", "SEA", "MEM", "TAM", "SAC", "LOS", "LOS", "SNJ", "LOS", "ORL", "NYC"], 0),
          f"a move written without an arrow ends at its last office: {offices(*moves)}")
    check(offices("Potomac / Helena", "NBC to Burlington", "Albany/Boston") == (["", "", ""], 3),
          "two offices with no order, or an office no list holds, stay unread and counted")
    check(offices("Unknown", "Do not know", "Not check.", "Never asked, it showed Lockbox", "how to check?", "Yes",
                  "Local FO") == (["LAC"] * 7, 0),
          "words that name no office count as a blank cell, which takes the sheet's own office")
    check(offices("Non Local", "Non-local FO", "Non local") == (["", "", ""], 0),
          "non-local is blank too, but never the sheet's own office")

    # The applicant's own day beside a relative's, or beside a relative's wait.
    own = lambda v: cs.step_date(v, "2026-01-05", "2026-12-26")  # noqa: E731
    for v, want in (("4/15 (spouse) 05/07 (primary)", "2026-05-07"), ("Primary (06/29)\nDerivative (07/09)", "2026-06-29"),
                    ("Primary: Approved 6/29 Dependant: Pending", "2026-06-29"), ("5/5 for derivative, 8/4 for primary", "2026-08-04"),
                    ("08/02 (derivative) and 11/17 (principal)", "2026-11-17"), ("5/30 (primary + derivative)", "2026-05-30"),
                    ("7/21 (both Principle and Derivative)", "2026-07-21"), ("05/29 approved for spouse only\n\n05/30 approved for principal", "2026-05-30")):
        check(own(v) == want, f"the applicant's own day in {v!r}: {own(v)}")
    for v in ("Primary: Pending Dependent: Approved 7/15", "Derivative 5/1 primary pending", "05/08 (Spouse only)", "04/3 and 04/7 primary; 04/21 derivatives",
              "Approved combo for derivative on 5/1. Primary still pending", "5/8 primary 9/9 spouse, primary 10/10"):
        check(own(v) is None, f"nothing from {v!r}: {own(v)}")
    check(cs.step_date("5/7 (primary)", "2026-01-05", "2026-12-26", interview=True) is None, "an interview's day is still never read without its year")
    check(cs.sheet_office("EAD=TSC, I-485=NBC") == ("NBC", "read"), f"the I-485's own office: {cs.sheet_office('EAD=TSC, I-485=NBC')}")
    check(cs.sheet_office("I485-NBC, Spouse I-485 - San Diego")[1] == "unknown", "two people's I-485s at two offices name neither")
    print("ALL PASS" if not failures else f"{failures} FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
