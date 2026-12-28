#!/usr/bin/env python3
"""The older PERM files' recruitment, headcount and founding year (ingest_perm_history.py), one workbook per layout
DOL has used, each with that year's own header names."""
from __future__ import annotations

import json
import pathlib
import sys
import tempfile
import zipfile
from xml.sax.saxutils import escape

import ingest_perm_history as iph
import lib_recruitment as recr

FAILED: list[str] = []


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILED.append(what)


def workbook(header: list[str], row: list[str]) -> str:
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    def line(n: int, cells: list[str]) -> str:
        out = []
        for i, v in enumerate(cells):
            ref = (chr(64 + i // 26) if i >= 26 else "") + chr(65 + i % 26) + str(n)
            out.append(f'<c r="{ref}" t="inlineStr"><is><t>{escape(v)}</t></is></c>')
        return f'<row r="{n}">{"".join(out)}</row>'
    path = pathlib.Path(tempfile.mkdtemp()) / "PERM_test.xlsx"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet xmlns="{ns}"><sheetData>{line(1, header)}{line(2, row)}</sheetData></worksheet>')
    return str(path)


BASE = ["CASE_NUMBER", "CASE_STATUS", "DECISION_DATE", "EMPLOYER_NAME"]
CASE = ["A-16001-00001", "Certified", "2016-03-01", "Example Widgets Inc"]


def parsed(columns: dict[str, str]) -> dict:
    got = iph.parse_workbook(workbook(BASE + list(columns), CASE + list(columns.values())), set())
    return dict(zip(iph.COLUMNS, iph.row_tuple(got["rows"][0], {}, {})))


# FY2015 to FY2019 (PERM_Disclosure_Data_FY16.xlsx). Dates are the sheet's serial numbers.
early = parsed({
    "EMPLOYER_NUM_EMPLOYEES": "10389", "EMPLOYER_YR_ESTAB": "1999",
    "RECR_INFO_SWA_JOB_ORDER_START": "41968", "RECR_INFO_SWA_JOB_ORDER_END": "42004",
    "RECR_INFO_SUNDAY_NEWSPAPER": "Y", "RI_1ST_AD_NEWSPAPER_NAME": "The Example Times",
    "RECR_INFO_FIRST_AD_START": "41980", "RI_2ND_AD_NEWSPAPER_NAME": "The Example Times",
    "RI_2ND_AD_NEWSPAPER_OR_JOURNAL": "Y", "RECR_INFO_SECOND_AD_START": "41987",
    "RECR_INFO_PRO_ORG_ADVERT_FROM": "41974", "RECR_INFO_PRO_ORG_ADVERT_TO": "42004",
    "RI_EMPLOYER_WEB_POST_FROM": "42011", "RI_EMPLOYER_WEB_POST_TO": "42027",
    "RI_POSTED_NOTICE_AT_WORKSITE": "Y", "RECR_INFO_BARG_REP_NOTIFIED": "A",
})
check(early["job_order_start"] == "2014-11-25" and early["job_order_end"] == "2014-12-31", "FY2016: the job order's dates")
check(early["paper1"] == "The Example Times" and early["ad1"] == "2014-12-07" and early["ad2"] == "2014-12-14",
      "FY2016: both ads")
check(json.loads(early["recr_steps"]) == {"trade_org": ["2014-12-01", "2014-12-31"],
                                          "employer_website": ["2015-01-07", "2015-01-23"]}, "FY2016: the extra steps")
check(early["notice"] == "posted" and early["sunday_edition"] == "Y", "FY2016: the notice and the Sunday edition")
check(early["ad_type"] is None, "FY2016: a Y or N ad type isn't read")
check(early["emp_payroll"] == 10389 and early["emp_year"] == 1999, "FY2016: headcount and founding year")

# FY2020 to FY2023 (PERM_Disclosure_Data_FY2020.xlsx).
late = parsed({
    "EMPLOYER_NUM_EMPLOYEES": "2500", "EMPLOYER_YEAR_COMMENCED_BUSINESS": "1968",
    "SWA_JOB_ORDER_START_DATE": "43222", "SWA_JOB_ORDER_END_DATE": "43255", "SUNDAY_EDITION_NEWSPAPER": "N",
    "FIRST_NEWSPAPER_NAME": "?", "FIRST_ADVERTISEMENT_START_DATE": "43226", "SECOND_NEWSPAPER_AD_NAME": "A Journal",
    "SECOND_ADVERTISEMENT_TYPE": "Journal", "SECOND_AD_START_DATE": "43233",
    "JOB_FAIR_FROM_DATE": "43161", "JOB_FAIR_TO_DATE": "43161",
    "PRO_ORG_AD_FROM_DATE": "43435", "PRO_ORG_ADVERTISEMENT_TO_DATE": "43435",
    "EMPLOYEE_REF_PROG_FROM_DATE": "43269", "EMPLOYEE_REFERRAL_PROG_TO_DATE": "43279",
    "POSTED_NOTICE_AT_WORKSITE": "N/A", "BARGAINING_REP_NOTIFIED": "Y",
})
check(late["paper1"] is None and late["paper2"] == "A Journal", "FY2020: a name of marks alone isn't a newspaper")
check(late["ad_type"] == "Journal" and late["ad2"] == "2018-05-13", "FY2020: the second ad and its type")
check(sorted(json.loads(late["recr_steps"])) == ["employee_referral", "job_fair", "trade_org"], "FY2020: the extra steps")
check(late["notice"] == "bargaining_rep", "FY2020: only the notice answered Y")
check(late["emp_year"] == 1968 and late["sunday_edition"] == "N", "FY2020: founding year and the Sunday edition")
check(parsed({"EMP_YEAR_COMMENCED_BUSINESS": "1987"})["emp_year"] == 1987, "FY2022 spells the founding year its own way")

# FY2008 to FY2014 carry none of it.
none = parsed({})
check(all(none[c] is None for c in iph.COLUMNS[iph.COLUMNS.index("job_order_start"):]), "a year without the columns stores nothing")

# Every extra step the site names has its older columns.
check(set(iph.OLD_STEPS) == {s["id"] for s in recr.STEPS}, "each step has its older names")

print(f"{len(FAILED)} failed")
sys.exit(1 if FAILED else 0)
