#!/usr/bin/env python3
"""Contract tests for ingest_eoir_courts.py, offline.

A small zip is built in a temporary folder with EOIR's real table and column names (read from the live file on Dec 6
2026: tab-separated, CRLF line ends, NUL bytes standing for empty cells) and served to the loader through its own
Range reader from a local file, so the same code that reads the 4.6 GB file reads this one. Each figure is worked out
by hand from the twenty cases below and compared.

Run: python3 scripts/test_ingest_eoir_courts.py
"""
from __future__ import annotations

import datetime as dt
import json
import os
import pathlib
import sqlite3
import statistics
import sys
import tempfile
import urllib.error
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_eoir_courts as eoir  # noqa: E402
import lib_eoir_cases as rows_file  # noqa: E402
import lib_local_db  # noqa: E402
from lib_db import query_rows, read_doc  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

FAILS: list[str] = []
N = 0
eoir.log = lambda *_a, **_k: None  # the loader's progress lines; the checks below say what matters


def check(label: str, got, want) -> None:
    global N
    N += 1
    if got != want:
        FAILS.append(f"{label}: got {got!r}, want {want!r}")


def refuses(label: str, fn, needle: str = "") -> None:
    global N
    N += 1
    try:
        fn()
    except eoir.Refusal as exc:
        if needle and needle not in str(exc):
            FAILS.append(f"{label}: refused for another reason: {exc}")
        return
    FAILS.append(f"{label}: did not refuse")


# ── EOIR's own headers, as the Nov 1 2026 file prints them ───────────────────
HEADERS = {
    "B_TblProceeding.csv": "IDNPROCEEDING IDNCASE OSC_DATE INPUT_DATE BASE_CITY_CODE HEARING_LOC_CODE IJ_CODE "
    "TRANS_IN_DATE PREV_HEARING_LOC PREV_HEARING_BASE PREV_IJ_CODE TRANS_NBR HEARING_DATE HEARING_TIME DEC_TYPE "
    "DEC_CODE DEPORTED_1 DEPORTED_2 OTHER_COMP APPEAL_RSVD APPEAL_NOT_FILED COMP_DATE ABSENTIA VENUE_CHG_GRANTED "
    "TRANSFER_TO DATE_APPEAL_DUE_STATUS TRANSFER_STATUS CUSTODY CASE_TYPE NAT LANG SCHEDULED_HEAR_LOC "
    "CORRECTIONAL_FAC CRIM_IND IHP AGGRAVATE_FELON DATE_DETAINED DATE_RELEASED",
    "tbl_Court_Appln.csv": "IDNPROCEEDINGAPPLN IDNPROCEEDING IDNCASE APPL_CODE APPL_RECD_DATE APPL_DEC",
    "tbl_RepsAssigned.csv": "IDNREPSASSIGNED IDNCASE STRATTYLEVEL STRATTYTYPE PARENT_TABLE PARENT_IDN BASE_CITY_CODE "
    "INS_TA_DATE_ASSIGNED E_27_DATE E_28_DATE BLNPRIMEATTY",
    "tblLookupBaseCity.csv": "idnBaseCity BASE_CITY_CODE BASE_CITY_NAME BaseAutomated BASE_ST_ADDRESS BASE_CITY "
    "BASE_STATE BASE_ZIP_1 BASE_ZIP_2 BASE_PHONE_NO strRegion datCreatedOn datModifiedOn blnActive blnBCIS",
    "tblLookupHloc.csv": "idnHloc HEARING_LOC_CODE HEARING_LOC_NAME HEARING_CORR_TITLE HEARING_ST_ADDRESS "
    "HEARING_CITY HEARING_STATE HEARING_ZIP HEARING_PHONE_NO HEARING_BASE_CITY Hear_Admin_Hear_Loc "
    "Hear_Trans_COV_City Hear_Det_Type Hear_Active_Flg datCreatedOn datModifiedOn blnActive",
    "tblLookupCourtDecision.csv": "idnCourtDecision strCaseType strDecCode strDecDescription strDecType "
    "strFinalDisposition blnActive datCreatedOn datModifiedOn",
    "tblLookupCourtAppDecisions.csv": "idnCourtApplnDec strCourtApplnDecCode strCourtApplnDecDesc blnActive "
    "datCreatedOn datModifiedOn Comments",
    "tblLookUp_Appln.csv": "idnAppln strcode strdescription strAllowedCaseTypes strAllowedDecisionCodes "
    "datCreatedOn datModifiedOn blnActive",
    "tblLookupJudge.csv": "idnJudge JUDGE_CODE JUDGE_NAME JUDGE_ST_ADDRESS JUDGE_CITY JUDGE_STATE JUDGE_ZIP_1 JUDGE_ZIP_2 "
    "JUDGE_PHONE_NO datCreatedOn datModifiedOn blnActive blnSkippedOnWheel blnLastOnWheel blnSkippedOnWheelMA "
    "blnLastOnWheelMA intOrderMA intOrderMM",
    # Read from the Dec 1 2026 file on Dec 14 2026.
    "tblLookupCaseType.csv": "idnCaseType strCode strDescription blnActive datCreatedOn datModifiedOn strAnsirCode",
    "tblLookupCustodyStatus.csv": "idnCustodyStatus strCode strSelecBoxVal strDescription blnActive datCreatedOn "
    "datModifiedOn",
    "tblLookupNationality.csv": "ID NAT_CODE NAT_NAME NAT_COUNTRY_NAME NAT_NACARA_COUNTRY datCreatedOn datModifiedOn "
    "blnActive",
}
FOLDER = "EOIR Case Data 2026-1101"
WHERE = {name: f"{FOLDER}/{'Lookup' if 'lookup' in name.lower() else 'EOIR Case Data'}/{name}" for name in HEADERS}
# Things that identify a person, a case or a judge in the rows below; none may reach the stored figures.
JUDGE, NATION, LANGUAGE, ATTORNEY = "QZJ", "ZQ", "QQZ", "ATTYQZ9"
# The judge's own lookup row: the name is kept with the judge's figures; the street and phone never are.
JUDGE_NAME, JUDGE_STREET, JUDGE_PHONE = "DOE, JANE Q", "100 QZSTREET", "5550100999"
CASE0, PROC0 = 9_100_000, 8_200_000


def stamp(day: str) -> str:
    return f"{day} 00:00:00.000" if day else ""


def tsv(name: str, rows: list[dict]) -> bytes:
    cols = HEADERS[name].split()
    lines = ["\t".join(cols)] + ["\t".join(str(r.get(c, "")) for c in cols) for r in rows]
    return ("\r\n".join(lines) + "\r\n").encode("cp1252")


def proc(pid: int, case: int, kind: str, court: str, start: str, comp: str = "", dec: str = "", other: str = "",
         absent: str = "", nat: str = NATION, custody: str = "N", heard: str = "") -> dict:
    """One proceeding. A decided row carries a NUL in OTHER_COMP, as EOIR's file does."""
    return {"IDNPROCEEDING": PROC0 + pid, "IDNCASE": CASE0 + case, "OSC_DATE": stamp(start), "INPUT_DATE": stamp(start),
            "BASE_CITY_CODE": court, "HEARING_LOC_CODE": court, "IJ_CODE": JUDGE, "DEC_CODE": dec,
            "OTHER_COMP": other or ("\x00" if dec else ""), "COMP_DATE": stamp(comp), "ABSENTIA": absent,
            "CASE_TYPE": kind, "NAT": nat, "LANG": LANGUAGE, "CUSTODY": custody, "HEARING_DATE": stamp(heard)}


# A second nationality, for the decision counts; its name and the first's come from the zip's own lookup.
NATION2 = "QX"
NATION_NAMES = {NATION: "ZQLAND", NATION2: "QXIA"}


# The cases, by number. FY2026 runs Oct 1 2025 to Sep 30 2026; the file is dated Nov 1 2026.
PROCEEDINGS = [
    proc(1, 101, "RMV", "ATL", "2024-01-10", heard="2027-03-09"),                              # open since FY2024
    proc(2, 102, "RMV", "ATL", "2024-11-05", "2026-03-02", "X", absent="Y"),                   # removed in absentia
    proc(3, 103, "RMV", "ATL", "2023-05-01", "2024-02-01", other="C"),                         # venue moved to MIA
    proc(4, 103, "RMV", "MIA", "2024-02-02", "2026-06-15", "R", absent="N", nat=NATION2),      # relief at MIA
    proc(5, 104, "RMV", "MIA", "2025-10-15", "2026-05-01", "V", absent="N", custody="D"),      # voluntary departure
    proc(6, 105, "RMV", "MIA", "2025-12-01", "2026-02-01", "U", absent="N", nat=NATION2, custody="R"),  # dismissed
    proc(7, 106, "RMV", "MIA", "2025-11-01", "2026-04-01", "Z", absent="N"),                   # CAT withholding
    proc(8, 107, "DEP", "MIA", "2026-01-01", "2026-07-01", "D", absent="N"),                   # deported
    proc(9, 108, "EXC", "ATL", "2026-02-01", "2026-08-01", "A", absent="N"),                   # admitted
    proc(10, 109, "RMV", "ATL", "2025-12-15", "2026-09-01", "O", absent="N"),                  # other
    proc(11, 110, "CFR", "ATL", "2026-03-01", "2026-03-10", "A"),                              # a fear review
    proc(12, 111, "RMV", "ATL", "2021-01-01", "2022-06-01", other="K"),                        # closed in 2022
    proc(13, 111, "RMV", "ATL", "2025-03-01", heard="2025-09-12"),                             # ...back on the calendar
    proc(14, 112, "RMV", "ATL", "2026-04-01", heard="2026-12-04"),                             # two open at once
    proc(15, 112, "RMV", "ATL", "2026-04-02"),
    proc(16, 113, "RMV", "MIA", "2025-01-01", "", "X"),                                        # decided, no date
    proc(17, 114, "RMV", "ATL", "", "2026-01-15", "X", absent="N"),                            # no start date
    proc(18, 115, "RMV", "ATL", "2024-12-01", "2025-05-01", "X", absent="N"),                  # decided in FY2025
    proc(19, 117, "WHO", "MIA", "2026-08-01", heard="2026-08-20"),                             # withholding only, open
    proc(20, 118, "CFR", "MIA", "2026-08-02"),                                                 # an open fear review
    proc(21, 119, "RMV", "MIA", "2025-10-20", "2026-01-20", other="C"),                        # venue moved to ATL
    proc(22, 119, "RMV", "ATL", "2026-01-21"),
    proc(23, 120, "RMV", "ATL", "2025-10-05", "2026-02-10", other="K"),                        # closed in FY2026
]
PROCEEDINGS[0]["OTHER_COMP"] = PROCEEDINGS[0]["ABSENTIA"] = "\x00"  # an open proceeding's empty cells, as EOIR writes them


def appln(aid: int, pid: int, case: int, code: str, dec: str) -> dict:
    return {"IDNPROCEEDINGAPPLN": 7_000_000 + aid, "IDNPROCEEDING": PROC0 + pid, "IDNCASE": CASE0 + case,
            "APPL_CODE": code, "APPL_RECD_DATE": stamp("2025-01-01"), "APPL_DEC": dec}


APPLICATIONS = [
    appln(1, 4, 103, "ASYL", "G"),     # granted at MIA, decided in FY2026
    appln(2, 2, 102, "ASYL", "D"),     # denied at ATL
    appln(3, 5, 104, "ASYL", "W"),     # withdrawn: not a decision
    appln(4, 5, 104, "WCAT", "G"),     # not an asylum application
    appln(5, 18, 115, "ASYL", "G"),    # decided in FY2025
    appln(6, 1, 101, "ASYL", " "),     # still open
    appln(7, 10, 109, "ASYL", "I"),    # a stipulated grant at ATL
    appln(8, 7, 106, "ASYL", "D"),     # denied at MIA, but the decision gave protection
]


def rep(rid: int, case: int, e28: str, level: str = "COURT", kind: str = "ALIEN", e27: str = "") -> dict:
    return {"IDNREPSASSIGNED": 6_000_000 + rid, "IDNCASE": CASE0 + case, "STRATTYLEVEL": level, "STRATTYTYPE": kind,
            "PARENT_TABLE": "A_Tblcase", "PARENT_IDN": CASE0 + case, "BASE_CITY_CODE": "ATL", "E_27_DATE": stamp(e27),
            "E_28_DATE": stamp(e28), "BLNPRIMEATTY": "1", "INS_TA_DATE_ASSIGNED": "", "STRATTYCODE": ATTORNEY}


REPRESENTATIVES = [
    rep(1, 103, "2025-01-01"),                          # before the decision: represented
    rep(2, 104, "2026-06-01"),                          # after it: not
    rep(3, 104, "2025-01-01", kind="INS"),              # the government's lawyer
    rep(4, 104, "2025-12-01", level="BOARD"),           # at the appeals board
    rep(5, 107, "", e27="2025-01-01"),                  # no EOIR-28
    rep(6, 106, "2025-11-15"),                          # represented
    rep(7, 102, "2025-01-01"),                          # in absentia: outside the measure
]
# Our published figures for the fixture, as EOIR's PDF would print them for these cases.
TRUE = {"fy": 2026, "source": "test", "pending": 5, "received": 10, "completed": 10, "removal": 3, "in_absentia": 1,
        "protection": 1, "relief": 2, "voluntary_departure": 1, "terminated": 1}


def decision_lookup(overrides: dict[tuple[str, str], str] | None = None) -> list[dict]:
    rows = [{"idnCourtDecision": i, "strCaseType": kind, "strDecCode": code, "strDecDescription": desc,
             "strDecType": "C", "strFinalDisposition": "\x00", "blnActive": 1}
            for i, ((kind, code), (_cat, desc)) in enumerate(eoir.OUTCOME_CODES.items(), 1)]
    for row in rows:
        row["strDecDescription"] = (overrides or {}).get((row["strCaseType"], row["strDecCode"]),
                                                         row["strDecDescription"])
    # The same letter as another kind of completion, which must not be read for a decision.
    rows.append({"idnCourtDecision": 900, "strCaseType": "RMV", "strDecCode": "X", "strDecDescription": "ZERO BOND",
                 "strDecType": "O", "blnActive": 1})
    rows.append({"idnCourtDecision": 901, "strCaseType": "RMV", "strDecCode": "K",
                 "strDecDescription": "Administrative Closure", "strDecType": "O", "blnActive": 1})
    rows.append({"idnCourtDecision": 902, "strCaseType": "CFR", "strDecCode": "A",
                 "strDecDescription": "Affirmed - DHS Decision and no Credible Fear", "strDecType": "C", "blnActive": 1})
    return rows


def lookups(decisions: list[dict] | None = None) -> dict[str, bytes]:
    app_decisions = [{"strCourtApplnDecCode": c, "strCourtApplnDecDesc": d, "blnActive": 1}
                     for c, d in {**eoir.ASYLUM_GRANTED, **eoir.ASYLUM_DENIED, "W": "WITHDRAWN"}.items()]
    return {
        "tblLookupBaseCity.csv": tsv("tblLookupBaseCity.csv", [
            {"idnBaseCity": 3, "BASE_CITY_CODE": "ATL", "BASE_CITY_NAME": "IMMIGRATION COURT", "BASE_CITY": "ATLANTA",
             "BASE_STATE": "GA", "BASE_ST_ADDRESS": "180 TED TURNER DRIVE SW", "BASE_ZIP_1": "30303",
             "BASE_PHONE_NO": "4045549400"},
            {"idnBaseCity": 30, "BASE_CITY_CODE": "MIA", "BASE_CITY_NAME": "IMMIGRATION COURT", "BASE_CITY": "MIAMI",
             "BASE_STATE": "FL"}]),
        "tblLookupHloc.csv": tsv("tblLookupHloc.csv", [
            {"idnHloc": 1, "HEARING_LOC_CODE": "ATL", "HEARING_LOC_NAME": "ATLANTA, GEORGIA", "HEARING_CITY": "ATLANTA",
             "HEARING_STATE": "GA", "HEARING_BASE_CITY": "ATL"},
            {"idnHloc": 2, "HEARING_LOC_CODE": "SDC", "HEARING_LOC_NAME": "STEWART DETENTION CENTER",
             "HEARING_BASE_CITY": "ATL"}]),
        "tblLookupCourtDecision.csv": tsv("tblLookupCourtDecision.csv", decisions or decision_lookup()),
        "tblLookupCourtAppDecisions.csv": tsv("tblLookupCourtAppDecisions.csv", app_decisions),
        "tblLookUp_Appln.csv": tsv("tblLookUp_Appln.csv", [
            {"idnAppln": 38, "strcode": eoir.ASYLUM_CODE, "strdescription": eoir.ASYLUM_NAME},
            {"idnAppln": 29, "strcode": "WCAT", "strdescription": "WITHHOLDING-CONVENTION AGAINST TORTURE"}]),
        "tblLookupJudge.csv": tsv("tblLookupJudge.csv", [
            {"idnJudge": 1, "JUDGE_CODE": JUDGE, "JUDGE_NAME": JUDGE_NAME, "JUDGE_ST_ADDRESS": JUDGE_STREET,
             "JUDGE_CITY": "ATLANTA", "JUDGE_STATE": "GA", "JUDGE_PHONE_NO": JUDGE_PHONE, "blnActive": 1},
            {"idnJudge": 2, "JUDGE_CODE": "QZK", "JUDGE_NAME": "ROE, RICHARD", "blnActive": 0}]),
        "tblLookupCaseType.csv": tsv("tblLookupCaseType.csv", [
            {"idnCaseType": i, "strCode": code, "strDescription": desc, "blnActive": 1}
            for i, (code, desc) in enumerate((("RMV", "Removal"), ("DEP", "Deportation"), ("EXC", "Exclusion"),
                                               ("CFR", "Credible Fear Review"), ("WHO", "Withholding Only")), 1)]),
        "tblLookupCustodyStatus.csv": tsv("tblLookupCustodyStatus.csv", [
            {"idnCustodyStatus": 2, "strCode": "D", "strSelecBoxVal": "D", "strDescription": "Detained", "blnActive": 1},
            {"idnCustodyStatus": 1, "strCode": "N", "strSelecBoxVal": "N", "strDescription": "Never Detained",
             "blnActive": 1},
            {"idnCustodyStatus": 3, "strCode": "R", "strSelecBoxVal": "R", "strDescription": "Released", "blnActive": 1}]),
        "tblLookupNationality.csv": tsv("tblLookupNationality.csv", [
            {"ID": i, "NAT_CODE": code, "NAT_NAME": name, "NAT_COUNTRY_NAME": name, "NAT_NACARA_COUNTRY": "N",
             "blnActive": 1} for i, (code, name) in enumerate(NATION_NAMES.items(), 1)]),
    }


def build_zip(path: pathlib.Path, *, procs: list[dict] | None = None, decisions: list[dict] | None = None,
              filler: int = 1_500_000) -> None:
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        # One broken line, which is skipped and counted.
        z.writestr(WHERE["B_TblProceeding.csv"], tsv("B_TblProceeding.csv", procs or PROCEEDINGS) + b"broken\tline\r\n")
        # A big table the loader never needs, incompressible, so reading it by mistake shows in the bytes fetched.
        z.writestr(f"{FOLDER}/EOIR Case Data/tbl_schedule.csv", os.urandom(filler), compress_type=zipfile.ZIP_STORED)
        z.writestr(WHERE["tbl_Court_Appln.csv"], tsv("tbl_Court_Appln.csv", APPLICATIONS))
        z.writestr(WHERE["tbl_RepsAssigned.csv"], tsv("tbl_RepsAssigned.csv", REPRESENTATIVES))
        for name, blob in lookups(decisions).items():
            z.writestr(WHERE[name], blob)


class LocalRanges:
    """The HTTP source's two calls, over a local file, counting what's asked."""

    def __init__(self, path: pathlib.Path, fail_first: int = 0, short_first: int = 0) -> None:
        self.path, self.reads, self.fail_first, self.short_first = path, 0, fail_first, short_first

    def probe(self) -> tuple[int, str]:
        return self.path.stat().st_size, "Mon, 02 Nov 2026 13:35:41 GMT"

    def read(self, start: int, end: int) -> bytes:
        self.reads += 1
        if self.fail_first:
            self.fail_first -= 1
            raise urllib.error.HTTPError("https://example.test", 503, "busy", None, None)  # type: ignore[arg-type]
        with open(self.path, "rb") as f:
            f.seek(start)
            body = f.read(end - start + 1)
        if self.short_first:
            self.short_first -= 1
            return body[: len(body) // 2]
        return body


def new_db() -> SqliteTurso:
    db = SqliteTurso()
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    return db


def reader(path: pathlib.Path, **kw) -> eoir.RangeFile:
    return eoir.RangeFile(LocalRanges(path, **kw), chunk=64 * 1024, pause_s=0, sleep=lambda _s: None)


URL = "https://fileshare.eoir.justice.gov/EOIR%20Case%20Data.zip"


def load(tmp: pathlib.Path, **kw) -> tuple[int, SqliteTurso, eoir.RangeFile]:
    path = tmp / "case.zip"
    if not path.exists():
        build_zip(path)
    db = kw.pop("db", None) or new_db()
    rf = reader(path)
    code = eoir.run(rf, url=URL, db=db, published=kw.pop("published", TRUE), **kw)
    return code, db, rf


def days(a: str, b: str) -> int:
    return (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days


def last_run(db) -> tuple[str, str]:
    rows = query_rows(db, "SELECT status, note FROM ingest_runs ORDER BY id DESC LIMIT 1")
    return (str(rows[0][0]), str(rows[0][1])) if rows else ("", "")


def test_figures(tmp: pathlib.Path) -> None:
    code, db, rf = load(tmp)
    check("a clean load exits 0", code, 0)
    doc = read_doc(db, eoir.DOC)
    if not doc:
        FAILS.append("no doc stored")
        return
    check("as of the file's folder date", doc["as_of"], "2026-11-01")
    check("the newest full fiscal year", doc["fy"], 2026)
    check("the file's own address, size and date", (doc["source"]["url"], doc["source"]["bytes"],
          doc["source"]["last_modified"]), (URL, (tmp / "case.zip").stat().st_size, "Mon, 02 Nov 2026 13:35:41 GMT"))
    nat = doc["national"]
    courts = {c["code"]: c for c in doc["courts"]}
    check("both courts, most pending first", [c["code"] for c in doc["courts"]], ["ATL", "MIA"])
    # The court's own address and phone, from EOIR's court list; a court the list gives none has none.
    check("the court's street, ZIP and phone", [courts["ATL"][k] for k in ("street", "zip", "phone")],
          ["180 TED TURNER DRIVE SW", "30303", "4045549400"])
    check("and nothing where the list has nothing", [courts["MIA"][k] for k in ("street", "zip", "phone")],
          [None, None, None])

    # Pending: distinct open cases of the five kinds EOIR counts. 112's two open proceedings are one case, 113's
    # decision without a date ends it, 118 is a fear review, 120 was closed.
    check("pending now, nation", nat["pending"], 5)
    check("pending now, by court", (courts["ATL"]["pending"], courts["MIA"]["pending"]), (4, 1))
    series = {s["fy"]: s for s in doc["series"]}
    check("ten fiscal years in the series", sorted(series), list(range(2017, 2027)))
    check("pending at each year's end", [series[y]["pending"] for y in range(2021, 2027)], [1, 0, 1, 2, 4, 5])

    # Received: each case once, in the year and at the court of its first proceeding.
    check("received by year", [series[y]["received"] for y in (2021, 2023, 2024, 2025, 2026)], [1, 1, 1, 3, 10])
    check("received at the first court", (courts["ATL"]["received_by_fy"]["2026"],
          courts["MIA"]["received_by_fy"]["2026"], courts["ATL"]["received_by_fy"]["2023"]), (4, 6, 1))

    # Completed: every decision, fear reviews included; closures, transfers and an undated decision aren't.
    check("completed by year", (series[2026]["completed"], series[2025]["completed"], series[2024]["completed"]),
          (10, 1, 0))
    check("completed by court", (courts["ATL"]["completed_by_fy"]["2026"], courts["MIA"]["completed_by_fy"]["2026"]),
          (5, 5))

    # Outcomes over removal, deportation and exclusion decisions, by the zip's own decision codes.
    want = {"removal": 3, "protection": 1, "relief": 2, "voluntary_departure": 1, "terminated": 1, "other": 1}
    check("outcomes, nation", nat["outcomes"], want)
    check("outcomes, ATL", courts["ATL"]["outcomes"],
          {"removal": 2, "protection": 0, "relief": 1, "voluntary_departure": 0, "terminated": 0, "other": 1})
    check("outcomes, MIA", courts["MIA"]["outcomes"],
          {"removal": 1, "protection": 1, "relief": 1, "voluntary_departure": 1, "terminated": 1, "other": 0})
    check("the series carries the outcomes", series[2026]["outcomes"], want)
    check("in absentia removals in the series", series[2026]["in_absentia"], 1)
    check("in absentia share", (nat["in_absentia"], courts["ATL"]["in_absentia"], courts["MIA"]["in_absentia"]),
          (round(1 / 9, 3), 0.25, 0.0))

    # Median days from the case's first proceeding, for FY2026 decisions of the five kinds.
    spans = {"102": days("2024-11-05", "2026-03-02"), "103": days("2023-05-01", "2026-06-15"),
             "104": days("2025-10-15", "2026-05-01"), "105": days("2025-12-01", "2026-02-01"),
             "106": days("2025-11-01", "2026-04-01"), "107": days("2026-01-01", "2026-07-01"),
             "108": days("2026-02-01", "2026-08-01"), "109": days("2025-12-15", "2026-09-01")}
    whole = lambda xs: int(statistics.median(xs) + 0.5)  # noqa: E731
    check("median days, nation", nat["median_days"], whole(list(spans.values())))
    check("median days, ATL", courts["ATL"]["median_days"], whole([spans[k] for k in ("102", "108", "109")]))
    check("median days, MIA", courts["MIA"]["median_days"],
          whole([spans[k] for k in ("103", "104", "105", "106", "107")]))

    # Representation: decisions outside in absentia and terminations; an EOIR-28 on or before the decision.
    check("represented share, nation", nat["represented_share"], round(2 / 7, 3))
    check("represented share, by court", (courts["ATL"]["represented_share"], courts["MIA"]["represented_share"]),
          (0.0, 0.5))

    # Asylum applications on proceedings decided in FY2026: granted or denied.
    check("asylum, nation", nat["asylum"], {"decided": 4, "granted": 2})
    check("asylum, by court", (courts["ATL"]["asylum"], courts["MIA"]["asylum"]),
          ({"decided": 2, "granted": 1}, {"decided": 2, "granted": 1}))

    # The court's name and place come from EOIR's lookups.
    check("a court named by its own hearing location", (courts["ATL"]["name"], courts["ATL"]["city"],
          courts["ATL"]["state"]), ("ATLANTA, GEORGIA", "ATLANTA", "GA"))
    check("a court with no hearing location of its code", courts["MIA"]["name"], "MIAMI, FL")
    check("the court's fields, as the brief names them", sorted(courts["ATL"]),
          sorted(["code", "name", "city", "state", "pending", "pending_by_wait", "received_by_fy", "completed_by_fy", "median_days",
                  "outcomes", "in_absentia", "represented_share", "asylum", "street", "zip", "phone"]))

    # How long the pending cases have waited: whole years to the file's day, Nov 1 2026, from the case's first
    # proceeding (case 111 began in January 2021, closed, and came back in 2025).
    check("each pending case once, by its whole wait", courts["ATL"]["pending_by_wait"],
          {"under_1": 1, "1_to_2": 1, "2_to_3": 1, "3_to_5": 0, "5_plus": 1})
    check("too few pending cases give no bands", eoir.wait_counts(eoir.Counter(under_1=eoir.MIN_CELL - 1)), None)
    check("the nation is the courts' sum", nat["pending_by_wait"],
          {"under_1": 2, "1_to_2": 1, "2_to_3": 1, "3_to_5": 0, "5_plus": 1})
    ordinal = lambda s: dt.date.fromisoformat(s).toordinal()  # noqa: E731
    check("a year is up on its own day, never the day before",
          [eoir.wait_band(ordinal(a), ordinal("2026-11-01")) for a in
           ("2026-11-01", "2025-11-02", "2025-11-01", "2023-11-02", "2023-11-01", "2021-11-02", "2021-11-01")],
          ["under_1", "under_1", "1_to_2", "2_to_3", "3_to_5", "3_to_5", "5_plus"])

    checks = doc["checks"]
    check("the check passed", (checks["applied"], checks["ok"]), (True, True))
    check("each figure against EOIR's", checks["figures"]["pending"], {"ours": 5, "eoir": 5, "diff_pct": 0.0,
                                                                      "gate": True})
    check("nothing unmapped", checks["unmapped_codes"], {})
    check("rows read, and a broken line skipped and counted", checks["rows"],
          {"B_TblProceeding.csv": 23, "B_TblProceeding.csv: rows of the wrong width": 1, "tbl_Court_Appln.csv": 8,
           "tbl_RepsAssigned.csv": 7})

    status, note = last_run(db)
    check("the run row says ok", status, "ok")
    fresh = query_rows(db, "SELECT as_of, max_age_days FROM data_freshness WHERE dataset = ?", [eoir.DATASET])
    check("freshness stamped with the file's date", [str(v) for v in fresh[0]] if fresh else None, ["2026-11-01", "75"])

    # Only the tables it needs: the 1.5 MB table beside them is never fetched.
    size = (tmp / "case.zip").stat().st_size
    check("streams only what it needs", rf.fetched < 400_000, True)
    check("...out of a file of", size > 1_500_000, True)


def test_nothing_per_person(tmp: pathlib.Path) -> None:
    _code, db, _rf = load(tmp)
    text = json.dumps(read_doc(db, eoir.DOC))
    leaks = [s for s in (JUDGE, NATION, LANGUAGE, ATTORNEY) if s in text]
    leaks += [str(CASE0 + n) for n in range(100, 130) if str(CASE0 + n) in text]
    leaks += [str(PROC0 + n) for n in range(1, 30) if str(PROC0 + n) in text]
    check("no judge, nationality, language, attorney, case or proceeding reaches the doc", leaks, [])
    keys: set[str] = set()

    def walk(v) -> None:
        if isinstance(v, dict):
            keys.update(v)
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
    walk(json.loads(text))
    named = sorted(k for k in keys if any(w in k.lower() for w in ("judge", "ij", "idn", "alien", "attorney",
                                                                   "nationality", "language", "receipt")))
    check("no key names a judge, a case or a person", named, [])
    check("the doc is small", len(text) < eoir.MAX_DOC_BYTES, True)


def test_judges(tmp: pathlib.Path) -> None:
    """Each judge's newest-year decisions, kept apart from the courts' figures (Dec 8 2026: judge pages, the owner's
    go on Dec 7): EOIR's code and name, the court the judge sat in most, and the counts; never the judge's street or
    phone, and nothing about a person or a case."""
    _code, db, _rf = load(tmp)
    got = read_doc(db, eoir.JUDGES_DOC)
    courts = read_doc(db, eoir.DOC)
    judges = (got or {}).get("judges") or []
    check("the judges doc has the court doc's date and year", ((got or {}).get("as_of"), (got or {}).get("fy")),
          (courts["as_of"], courts["fy"]))
    check("one judge decided in the newest year", [j["code"] for j in judges], [JUDGE])
    j = judges[0] if judges else {}
    check("named as EOIR prints it, active", (j.get("name"), j.get("active")), (JUDGE_NAME, True))
    # Every fixture proceeding carries the one judge, so the judge's counts are the nation's.
    check("the judge's decisions are the newest year's", j.get("decisions"), courts["national"]["decisions"])
    check("and the outcomes", j.get("outcomes"), courts["national"]["outcomes"])
    check("the court the judge sat in most", j.get("court") in {c["code"] for c in courts["courts"]}, True)
    # Each year's outcomes, so a reader can follow a judge's shares year by year (Dec 14 2026, a reporter's ask):
    # with the one judge on every case, each year's figures are the nation's series for that year.
    by_fy = {row["fy"]: row for row in j.get("by_fy") or []}
    for s in courts["series"]:
        if not s["decisions"]:
            continue
        row = by_fy.get(s["fy"]) or {}
        check(f"FY{s['fy']}: the judge's decisions and outcomes are the year's", (row.get("decisions"), row.get("outcomes")),
              (s["decisions"], s["outcomes"]))
        check(f"FY{s['fy']}: and its in absentia share", row.get("in_absentia"), eoir.share(s["in_absentia"], s["decisions"]))
    check("a year with no decision isn't listed", all(r["decisions"] > 0 for r in j.get("by_fy") or []), True)
    check("the years run oldest first", [r["fy"] for r in j.get("by_fy") or []], sorted(by_fy))
    check("the judge's asylum applications by year: granted, denied beside other relief, denied", j.get("asylum_by_fy"),
          [{"fy": 2025, "granted": 1, "other_relief": 0, "denied": 0},
           {"fy": 2026, "granted": 2, "other_relief": 1, "denied": 1}])
    newest = (j.get("asylum_by_fy") or [{}])[-1]
    check("the newest year's add up to the nation's", sum(v for k, v in newest.items() if k != "fy"),
          courts["national"]["asylum"]["decided"])
    text = json.dumps(got)
    leaks = [s for s in (JUDGE_STREET, JUDGE_PHONE, NATION, LANGUAGE, ATTORNEY) if s in text]
    leaks += [str(CASE0 + n) for n in range(100, 130) if str(CASE0 + n) in text]
    check("no street, phone, nationality, language, attorney or case reaches it", leaks, [])
    check("the court doc still names no judge", JUDGE in json.dumps(courts), False)


def count_rows(db, table: str = eoir.COUNTS_TABLE) -> list[dict]:
    cols = [d for d in eoir.DIMENSIONS if d not in dict(eoir.ROLLUPS.items()).get(table[len(eoir.COUNTS_TABLE):], ())]
    out = []
    for r in query_rows(db, f"SELECT {', '.join(cols)}, decisions FROM {table}"):
        row = dict(zip([*cols, "decisions"], r))
        for k in ("fy", "absentia", "represented", "decisions"):
            if k in row:
                row[k] = int(row[k])
        out.append(row)
    return out


def test_decision_counts(tmp: pathlib.Path) -> None:
    """Every decision of the ten years counted by each combination of court, judge, year, outcome, in absentia,
    represented, custody, case type and nationality (Dec 14 2026): they add up to the national series year by year."""
    code, db, _rf = load(tmp)
    check("a load with the counts exits 0", code, 0)
    doc = read_doc(db, eoir.DOC) or {}
    rows = count_rows(db)
    check("the counts are stored", len(rows) > 0, True)
    check("no row counts nothing", all(r["decisions"] > 0 for r in rows), True)
    for s in doc.get("series", []):
        y = s["fy"]
        mine = [r for r in rows if r["fy"] == y]
        sorted_ = [r for r in mine if r["outcome"] != eoir.NO_OUTCOME]
        check(f"FY{y}: every decision, case types of every kind", sum(r["decisions"] for r in mine), s["completed"])
        check(f"FY{y}: the decisions EOIR's outcome table sorts", sum(r["decisions"] for r in sorted_), s["decisions"])
        got = {k: sum(r["decisions"] for r in sorted_ if r["outcome"] == k) for k in eoir.OUTCOME_KEYS}
        check(f"FY{y}: each outcome", got, s["outcomes"])
        check(f"FY{y}: removal orders in absentia",
              sum(r["decisions"] for r in sorted_ if r["outcome"] == "removal" and r["absentia"]), s["in_absentia"])
    fy26 = [r for r in rows if r["fy"] == 2026]
    # Worked by hand: 103 and 106 had an EOIR-28 on file by their decisions, and so did 102, removed in absentia.
    check("represented decisions in FY2026", sum(r["decisions"] for r in fy26 if r["represented"]), 3)
    check("a credible fear review is counted with no outcome",
          [(r["case_type"], r["outcome"], r["decisions"]) for r in fy26 if r["case_type"] == "CFR"],
          [("CFR", eoir.NO_OUTCOME, 1)])
    by_nat = {}
    for r in fy26:
        by_nat[r["nationality"]] = by_nat.get(r["nationality"], 0) + r["decisions"]
    check("by nationality", by_nat, {NATION: 8, NATION2: 2})
    by_custody = {}
    for r in fy26:
        by_custody[r["custody"]] = by_custody.get(r["custody"], 0) + r["decisions"]
    check("by custody", by_custody, {"N": 8, "D": 1, "R": 1})
    # The court pages' represented share, worked out again from the counts: decisions EOIR's outcome table sorts,
    # leaving out in absentia orders and terminations.
    courts = {c["code"]: c for c in doc.get("courts", [])}
    for court in ("ATL", "MIA"):
        base = [r for r in fy26 if r["court"] == court and r["outcome"] not in (eoir.NO_OUTCOME, "terminated")
                and not r["absentia"]]
        yes = sum(r["decisions"] for r in base if r["represented"])
        whole = sum(r["decisions"] for r in base)
        check(f"{court}: the represented share from the counts is the court page's", eoir.share(yes, whole),
              courts[court]["represented_share"])
    # Each smaller copy holds the same decisions, summed over what it leaves out.
    for suffix, drop in eoir.ROLLUPS.items():
        copy = count_rows(db, f"{eoir.COUNTS_TABLE}{suffix}")
        keep = [d for d in eoir.DIMENSIONS if d not in drop]
        want: dict = {}
        for r in rows:
            k = tuple(r[d] for d in keep)
            want[k] = want.get(k, 0) + r["decisions"]
        check(f"{eoir.COUNTS_TABLE}{suffix} is the counts summed over {drop or 'nothing'}",
              {tuple(r[d] for d in keep): r["decisions"] for r in copy}, want)
    names = {(str(d), str(c)): (str(n) if n is not None else None)
             for d, c, n in query_rows(db, f"SELECT dim, code, name FROM {eoir.NAMES_TABLE}")}
    check("each code named from the zip's own lookups",
          (names.get(("court", "ATL")), names.get(("judge", JUDGE)), names.get(("nationality", NATION2)),
           names.get(("case_type", "CFR")), names.get(("custody", "R"))),
          ("ATLANTA, GEORGIA", JUDGE_NAME, "QXIA", "Credible Fear Review", "Released"))
    check("only the codes the counts hold", ("judge", "QZK") in names, False)


def test_counts_hold_nothing_per_person(tmp: pathlib.Path) -> None:
    """No case or proceeding number, attorney, language, or judge's street or phone reaches the counts or the names."""
    _code, db, _rf = load(tmp)
    text = []
    for suffix in eoir.ROLLUPS:
        text += [json.dumps(r) for r in count_rows(db, f"{eoir.COUNTS_TABLE}{suffix}")]
    text += [json.dumps([str(v) for v in r]) for r in query_rows(db, f"SELECT * FROM {eoir.NAMES_TABLE}")]
    blob = "\n".join(text)
    leaks = [s for s in (ATTORNEY, LANGUAGE, JUDGE_STREET, JUDGE_PHONE) if s in blob]
    leaks += [str(CASE0 + n) for n in range(100, 130) if str(CASE0 + n) in blob]
    leaks += [str(PROC0 + n) for n in range(1, 30) if str(PROC0 + n) in blob]
    check("no case, proceeding, attorney, language, street or phone in the counts", leaks, [])
    cols = [str(r[1]) for r in query_rows(db, f"PRAGMA table_info({eoir.COUNTS_TABLE})")]
    check("the counts' columns are the dimensions and the count", cols, [*eoir.DIMENSIONS, "decisions"])


def test_counts_swap(tmp: pathlib.Path) -> None:
    """A second load replaces the counts whole, a leftover half-written table is cleared first, and a count that
    doesn't add up to the series stops the run before anything is written."""
    code, db, _rf = load(tmp)
    first = count_rows(db)
    db.script([f"CREATE TABLE {eoir.COUNTS_TABLE}_next (junk TEXT)"])
    code2, db, _rf = load(tmp, db=db, force=True)
    again = count_rows(db)
    check("a second load exits 0 over a leftover table", (code, code2), (0, 0))
    check("...and holds the same rows, never twice", sorted(map(json.dumps, again)), sorted(map(json.dumps, first)))
    left = query_rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%\\_next' ESCAPE '\\'")
    check("...with nothing left beside the live tables", left, [])
    t = eoir.Tally(2026)
    t.cube[(2026, "ATL", JUDGE, "removal", 0, 0, "N", "RMV", NATION)] = 2
    t.completed[2026] = t.decisions[2026] = 1
    t.outcomes[2026]["removal"] = 1
    check("a count that doesn't add up is named", [p for p in eoir.count_check(t) if "FY2026" in p],
          ["FY2026 decision counts: decisions 2 against the series' 1",
           "FY2026 decision counts: sorted 2 against the series' 1",
           "FY2026 decision counts: removal 2 against the series' 1"])
    real = eoir.count_check
    eoir.count_check = lambda _t: ["FY2026 decision counts: decisions 2 against the series' 1"]
    try:
        db = new_db()
        code = eoir.run(reader(tmp / "case.zip"), url=URL, db=db, published=TRUE)
    finally:
        eoir.count_check = real
    check("...and stops the run", code, 1)
    check("...writing no counts", query_rows(db, "SELECT name FROM sqlite_master WHERE name = ?", [eoir.COUNTS_TABLE]),
          [])


def case_rows(path: pathlib.Path, table: str) -> list[dict]:
    """The case file's rows as the site reads them: in row order, each number back to its code, each day to a date."""
    conn = sqlite3.connect(path)
    try:
        code = {(dim, i): c for dim, i, c in conn.execute(f"SELECT dim, id, code FROM {rows_file.CODES}")}
        cols = rows_file.COLUMNS[table]
        shown = []
        for r in conn.execute(f"SELECT {', '.join(cols)} FROM {table} ORDER BY id"):
            row = dict(zip(cols, r, strict=True))
            for c in cols:
                if c in rows_file.CODED:
                    row[c] = code[(c, row[c])]
                elif c in ("decided", "hearing", "received") and row[c] is not None:
                    row[c] = (dt.date(1970, 1, 1) + dt.timedelta(days=row[c])).isoformat()
            shown.append(row)
        return shown
    finally:
        conn.close()


def test_case_rows(tmp: pathlib.Path) -> None:
    """One row for each decision counted and each pending case, on its own days (Dec 27 2026)."""
    at = tmp / "courts.db"
    code, db, _rf = load(tmp, cases_at=at)
    check("a load with the case rows exits 0", (code, last_run(db)[0]), (0, "ok"))
    decided, waiting = case_rows(at, rows_file.DECIDED), case_rows(at, rows_file.WAITING)
    check("every decision the counts hold is a row", len(decided), sum(r["decisions"] for r in count_rows(db)))
    check("...oldest first", [r["decided"] for r in decided], sorted(r["decided"] for r in decided))
    absent = next(r for r in decided if r["absentia"])
    check("a row's facts are the proceeding's", absent, {
        "decided": "2026-03-02", "court": "ATL", "judge": JUDGE, "nationality": NATION, "custody": "N",
        "case_type": "RMV", "represented": 1, "received": "2024-11-05", "hearing": None, "outcome": "removal",
        "decision": "RMV X", "absentia": 1})
    check("a decision with no start day keeps none", [r["received"] for r in decided if r["decided"] == "2026-01-15"], [None])
    check("a fear review has a decision and no outcome", [(r["decision"], r["outcome"]) for r in decided
                                                         if r["case_type"] == "CFR"], [("CFR A", eoir.NO_OUTCOME)])
    # The file is dated Nov 1 2026: the hearings ahead soonest first, then the past ones from the newest back, then none.
    check("each pending case is one row, soonest hearing first", [(r["hearing"], r["court"]) for r in waiting],
          [("2026-12-04", "ATL"), ("2027-03-09", "ATL"), ("2026-08-20", "MIA"), ("2025-09-12", "ATL"), (None, "ATL")])
    conn = sqlite3.connect(at)
    check("a day gives its rows' numbers", conn.execute(
        f"SELECT first_id, n FROM {rows_file.DAYS} WHERE waiting = 1 AND day = ?",
        (rows_file.unix_day(dt.date(2025, 9, 12).toordinal()),)).fetchone(), (4, 1))
    check("EOIR's words for a decision are kept beside its code", conn.execute(
        f"SELECT name FROM {rows_file.CODES} WHERE dim = 'decision' AND code = 'RMV Z'").fetchone(),
        ("Remove-CAT Withholding Granted",))
    check("the file says its own month and size", conn.execute(f"SELECT * FROM {rows_file.ABOUT}").fetchone(),
          ("2026-11-01", 2017, 2026, len(decided), len(waiting)))
    conn.close()
    check("nothing is left beside it", [p.name for p in tmp.glob("courts.db*")], ["courts.db"])


def test_case_rows_leave_out(tmp: pathlib.Path) -> None:
    """The columns are the ones named, and nothing that points at a person is anywhere in the file."""
    at = tmp / "courts.db"
    load(tmp, cases_at=at)
    conn = sqlite3.connect(at)
    tables = {str(n): [str(c[1]) for c in conn.execute(f"PRAGMA table_info({n})")] for (n,) in conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")}
    dump = "\n".join(conn.iterdump())
    conn.close()
    check("these tables and no others", sorted(tables), sorted(rows_file.TABLES))
    check("a decided row's columns", tables[rows_file.DECIDED], [
        "id", "decided", "court", "judge", "nationality", "custody", "case_type", "represented", "received", "hearing",
        "outcome", "decision", "absentia"])
    check("a waiting row's columns", tables[rows_file.WAITING], [
        "id", "hearing", "court", "judge", "nationality", "custody", "case_type", "represented", "received"])
    leaks = [s for s in (LANGUAGE, ATTORNEY, JUDGE_STREET, JUDGE_PHONE) if s in dump]
    leaks += [str(base + n) for base in (CASE0, PROC0) for n in range(1, 130) if str(base + n) in dump]
    check("no case, proceeding, language, attorney, street or phone in the file", leaks, [])


def test_case_rows_swap(tmp: pathlib.Path) -> None:
    """Rows that aren't the counts, or no room, leave the file in place as it was and turn the run red."""
    at = tmp / "courts.db"
    load(tmp, cases_at=at)
    before = at.read_bytes()
    real = rows_file.CaseFile.decided
    seen: list[int] = []

    def one_short(self, **row) -> None:
        seen.append(1)
        if len(seen) > 1:
            real(self, **row)
    rows_file.CaseFile.decided = one_short
    try:
        code, db, _rf = load(tmp, cases_at=at, force=True)
    finally:
        rows_file.CaseFile.decided = real
    check("a row short of the counts fails the run", (code, last_run(db)[1]),
          (1, "FY2026 case rows: 9 against 10 decisions counted"))
    check("...writing no counts", read_doc(db, eoir.DOC), None)

    def wrong_court(self, **row) -> None:
        real(self, **{**row, "court": "MIA"})
    rows_file.CaseFile.decided = wrong_court
    try:
        code, db, _rf = load(tmp, cases_at=at, force=True)
    finally:
        rows_file.CaseFile.decided = real
    check("a row under another court fails it too", (code, "combinations differ" in last_run(db)[1]), (1, True))

    def nobody_waits(self, **row) -> None:
        return None
    kept = rows_file.CaseFile.waiting
    rows_file.CaseFile.waiting = nobody_waits
    try:
        code, db, _rf = load(tmp, cases_at=at, force=True)
    finally:
        rows_file.CaseFile.waiting = kept
    check("so do missing pending cases", (code, "at 2 courts" in last_run(db)[1]), (1, True))

    floor = lib_local_db.MIN_FREE_BYTES
    lib_local_db.MIN_FREE_BYTES = 1 << 60
    try:
        code, db, rf = load(tmp, cases_at=at, force=True)
    finally:
        lib_local_db.MIN_FREE_BYTES = floor
    check("too little room stops it before the big tables", (code, "GB free" in last_run(db)[1], rf.fetched < 70_000),
          (1, True, True))
    check("the live file is as it was, with nothing beside it", (at.read_bytes() == before,
                                                                 [p.name for p in tmp.glob("courts.db*")]),
          (True, ["courts.db"]))


def test_case_rows_missing(tmp: pathlib.Path) -> None:
    """A file EOIR hasn't changed is still read whole when this machine has no case rows of its month; and a page that
    lists no file is read at the address it gave last time, only for what's missing."""
    at = tmp / "courts.db"
    _code, db, _rf = load(tmp)
    code, db, _rf = load(tmp, db=db, cases_at=at)
    check("the rows are written though the file is unchanged", (code, at.exists()), (0, True))
    code, db, rf = load(tmp, db=db, cases_at=at)
    check("...and the next run stops at the directory", (code, "unchanged" in last_run(db)[1], rf.fetched < 70_000),
          (0, True, True))
    empty = "<html><title>EOIR | FOIA Library</title></html>"
    check("a page with no file gives the last load's address", eoir.case_file_url(empty, read_doc(db, eoir.DOC)), (URL, False))
    refuses("...and none when nothing was ever loaded", lambda: eoir.case_file_url(empty, None), "lists no")
    code, db, _rf = load(tmp, db=db, cases_at=at, listed=False)
    check("...where nothing is missing, the run says a newer one can't be seen", (code, "can't be seen" in last_run(db)[1]),
          (1, True))
    at.unlink()
    code, db, _rf = load(tmp, db=db, cases_at=at, listed=False)
    check("...and where the rows are, it writes them", (code, at.exists()), (0, True))


def test_small_cells(tmp: pathlib.Path) -> None:
    eoir.MIN_CELL = 10
    try:
        _code, db, _rf = load(tmp)
    finally:
        eoir.MIN_CELL = 1
    doc = read_doc(db, eoir.DOC) or {}
    atl = next((c for c in doc.get("courts", []) if c["code"] == "ATL"), {"outcomes": {}})
    check("a median and shares over fewer than ten cases aren't printed",
          (atl["median_days"], atl["in_absentia"], atl["represented_share"]), (None, None, None))
    check("...but the counts are", atl["outcomes"]["removal"], 2)


def test_wrong_definition_is_refused(tmp: pathlib.Path) -> None:
    # Counting every proceeding that ended (closures and venue changes too) as a completion is the classic error:
    # it puts FY2026 at 12 against EOIR's 10, 20% off, so nothing is written.
    real = eoir.is_decision
    eoir.is_decision = lambda dec, other: bool(dec or other)
    try:
        code, db, _rf = load(tmp)
    finally:
        eoir.is_decision = real
    check("a wrong definition fails the run", code, 1)
    check("...and writes nothing", read_doc(db, eoir.DOC), None)
    status, note = last_run(db)
    check("...and records why", (status, "completed" in note), ("failed", True))
    # The gate itself: 9% off passes, 11% off fails, on either gated figure.
    figures = {"pending": 100, "completed": 100, "removal": 50}
    doc = {"series": [{"fy": 2026, "pending": 109, "received": 0, "completed": 100, "in_absentia": 0, "decisions": 0,
                       "outcomes": dict.fromkeys(eoir.OUTCOME_KEYS, 0)}]}
    ok = eoir.reconcile(doc, {**figures, "fy": 2026, "source": "t"}, applied=True)
    check("9% off passes", ok["ok"], True)
    doc["series"][0]["pending"] = 111
    check("11% off fails", eoir.reconcile(doc, {**figures, "fy": 2026, "source": "t"}, applied=True)["ok"], False)
    doc["series"][0]["outcomes"]["removal"] = 5
    doc["series"][0]["pending"] = 100
    check("an outcome off by 90% is reported, not gated",
          eoir.reconcile(doc, {**figures, "fy": 2026, "source": "t"}, applied=True)["ok"], True)
    refuses("a published year outside the series", lambda: eoir.reconcile(doc, {**figures, "fy": 2030, "source": "t"},
                                                                          applied=True), "2030")


def test_codes(tmp: pathlib.Path) -> None:
    # A mapped code whose meaning changed in EOIR's own table stops the run.
    path = tmp / "changed.zip"
    build_zip(path, decisions=decision_lookup({("RMV", "R"): "Relief Denied"}))
    db = new_db()
    code = eoir.run(reader(path), url=URL, db=db, published=TRUE)
    check("a changed description fails the run", code, 1)
    check("...naming the code", "RMV R" in last_run(db)[1], True)
    # Punctuation and case aren't a change: EOIR wrote an en dash in 2019 and a hyphen in 2026.
    path = tmp / "dash.zip"
    build_zip(path, decisions=decision_lookup({("RMV", "I"): "PROSECUTORIAL DISCRETION – TERMINATED"}))
    check("a dash or capitals aren't a change", eoir.run(reader(path), url=URL, db=new_db(), published=TRUE), 0)
    # A code the map doesn't know goes to "other" and is named; past 1% of decisions it stops the run.
    path = tmp / "unknown.zip"
    build_zip(path, procs=PROCEEDINGS + [proc(40, 140, "RMV", "MIA", "2025-10-02", "2026-03-03", "K", absent="N")])
    db = new_db()
    check("an unknown code over 1% fails the run", eoir.run(reader(path), url=URL, db=db, published=TRUE), 1)
    check("...naming it", "RMV K" in last_run(db)[1], True)
    eoir.UNMAPPED_MAX_SHARE = 0.5
    try:
        db = new_db()
        code = eoir.run(reader(path), url=URL, db=db, published={**TRUE, "completed": 11, "received": 11})
    finally:
        eoir.UNMAPPED_MAX_SHARE = 0.01
    doc = read_doc(db, eoir.DOC) or {}
    check("...under the limit it's counted as other and listed", (code, doc.get("checks", {}).get("unmapped_codes")),
          (0, {"RMV K": {"count": 1, "described": "Administrative Closure"}}))
    check("...in other", doc.get("national", {}).get("outcomes", {}).get("other"), 2)


def test_reader(tmp: pathlib.Path) -> None:
    path = tmp / "blob.bin"
    blob = os.urandom(300_000)
    path.write_bytes(blob)
    rf = reader(path)
    got = []
    for pos, n in ((0, 10), (299_990, 50), (100_000, 70_000), (5, 3), (150_000, 1)):
        rf.seek(pos)
        got.append(rf.read(n) == blob[pos:pos + n])
    check("seeks and reads match the file", got, [True] * 5)
    rf.seek(-4, 2)
    check("a seek from the end", (rf.tell(), rf.read(), rf.read()), (299_996, blob[-4:], b""))
    rf = reader(path, fail_first=2)
    rf.seek(10)
    check("a throttled request is asked again", rf.read(5), blob[10:15])
    rf = reader(path, short_first=1)
    check("a short answer is asked again", rf.read(40_000), blob[:40_000])
    rf = eoir.RangeFile(LocalRanges(path, fail_first=9), chunk=1024, pause_s=0, sleep=lambda _s: None, attempts=3)
    try:
        rf.read(10)
        gave_up = False
    except urllib.error.HTTPError:
        gave_up = True
    check("gives up after its attempts", gave_up, True)
    refuses("a read too big to hold", lambda: eoir.RangeFile(LocalRanges(path), chunk=1024, pause_s=0,
                                                         max_read=1000).read(5000), "bytes")


class FakeResponse:
    def __init__(self, status: int, headers: dict[str, str], body: bytes = b"") -> None:
        self.status, self.headers, self.body, self.read_called = status, headers, body, False

    def read(self) -> bytes:
        self.read_called = True
        return self.body

    def __enter__(self):
        return self

    def __exit__(self, *_a) -> None:
        return None


def test_http(tmp: pathlib.Path) -> None:
    real_robots = eoir.robots_allowed
    eoir.robots_allowed = lambda _url: True
    try:
        whole = FakeResponse(200, {}, b"x" * 10)
        src = eoir.HttpRanges(URL, referer=eoir.PAGE, opener=lambda req, timeout: whole)
        refuses("a server that ignores the range is refused", lambda: src.read(0, 9), "whole file")
        check("...before its body is read", whole.read_called, False)
        ok = FakeResponse(206, {"Content-Range": "bytes 0-0/4640147601", "Last-Modified": "Mon, 02 Nov 2026"}, b"P")
        asked: list[str] = []

        def opener(req, timeout):
            asked.append(req.get_header("Range"))
            return ok
        check("the size and date come from the first byte", eoir.HttpRanges(URL, referer=eoir.PAGE, opener=opener)
              .probe(), (4640147601, "Mon, 02 Nov 2026"))
        check("...asked as a range", asked, ["bytes=0-0"])
        moved = FakeResponse(206, {"Content-Range": "bytes 5-5/100"}, b"P")
        refuses("a range that starts elsewhere is refused",
                lambda: eoir.HttpRanges(URL, referer=eoir.PAGE, opener=lambda r, timeout: moved).read(0, 0), "Range")
        eoir.robots_allowed = lambda _url: False
        refuses("a path robots.txt closes", lambda: eoir.HttpRanges(URL, referer=eoir.PAGE), "robots")
    finally:
        eoir.robots_allowed = real_robots


def test_page_and_dates() -> None:
    page = ('<li><a href="https://fileshare.eoir.justice.gov/EOIR Case Data.zip" target="_blank">EOIR Case Data</a>'
            ' (October 2026)</li><a href="https://fileshare.eoir.justice.gov/advisals/Detained.mp4">x</a>')
    check("the file's address, from the page, with its spaces escaped", eoir.zip_url(page), URL)
    refuses("a page with no case data file", lambda: eoir.zip_url("<a href='/x.zip'>x</a>"), "no EOIR Case Data")
    two = page + ('<li><a href="https://fileshare.eoir.justice.gov/EOIR%20Case%20Data%202026-1201.zip">EOIR Case Data '
                  '</a>(November 2026)</li>')
    check("of two months' files, the page's newest month", eoir.zip_url(two),
          "https://fileshare.eoir.justice.gov/EOIR%20Case%20Data%202026-1201.zip")
    refuses("two files under one month", lambda: eoir.zip_url(two.replace("November", "October")), "not one")
    refuses("a second file with no month", lambda: eoir.zip_url(two.replace("(November 2026)", "")), "a month")
    check("the folder's date", eoir.folder_date("EOIR Case Data 2026-1101"), "2026-11-01")
    refuses("a folder with no date", lambda: eoir.folder_date("EOIR Case Data"), "date")
    check("the newest full fiscal year", [eoir.newest_fy(d) for d in ("2026-11-01", "2026-10-01", "2026-09-30")],
          [2026, 2026, 2025])


def test_unchanged_and_capped(tmp: pathlib.Path) -> None:
    code, db, _rf = load(tmp)
    stored = query_rows(db, "SELECT computed_at FROM perm_docs WHERE key = ?", [eoir.DOC])
    code2, _db, rf2 = load(tmp, db=db)
    again = query_rows(db, "SELECT computed_at FROM perm_docs WHERE key = ?", [eoir.DOC])
    status, note = last_run(db)
    check("an unchanged file is read no further than its directory", (code, code2, "unchanged" in note, status),
          (0, 0, True, "ok"))
    check("...and the stored figures stay", stored, again)
    check("...after a few kilobytes", rf2.fetched < 70_000, True)
    db = new_db()
    code = eoir.run(reader(tmp / "case.zip"), url=URL, db=db, published=TRUE, max_rows=3, dry_run=True)
    check("a capped dry run exits 0 and writes nothing", (code, read_doc(db, eoir.DOC)), (0, None))


def test_short_file(tmp: pathlib.Path) -> None:
    eoir.MIN_PROCEEDINGS = 1_000
    try:
        code, db, _rf = load(tmp)
    finally:
        eoir.MIN_PROCEEDINGS = 1
    check("a file with too few proceedings is refused", (code, "proceedings" in last_run(db)[1]), (1, True))


def main() -> int:
    eoir.MIN_CELL = 1
    eoir.MIN_PROCEEDINGS = 1
    test_page_and_dates()
    for test in (test_figures, test_nothing_per_person, test_judges, test_decision_counts,
                 test_counts_hold_nothing_per_person, test_counts_swap, test_case_rows, test_case_rows_leave_out,
                 test_case_rows_swap, test_case_rows_missing, test_small_cells, test_wrong_definition_is_refused,
                 test_codes, test_reader, test_http, test_unchanged_and_capped, test_short_file):
        with tempfile.TemporaryDirectory(prefix="eoir-test-") as tmp:
            try:
                test(pathlib.Path(tmp))
            except Exception as exc:  # noqa: BLE001 - a crash is a failure, named, and the other tests still run
                FAILS.append(f"{test.__name__} crashed: {type(exc).__name__}: {exc}"[:300])
    for f in FAILS:
        print("FAIL", f)
    print(f"{N - len(FAILS)}/{N} passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
