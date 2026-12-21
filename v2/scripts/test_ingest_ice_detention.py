"""Tests for ingest_ice_detention.py: which links are read, how a year's months are kept, and what's refused."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ingest_ice_detention as ice  # noqa: E402
from lib_test_xlsx import xlsx_bytes  # noqa: E402

FAILS: list[str] = []
MONTHS = list(ice.MONTHS)


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok:
        FAILS.append(what)


def refuses(what: str, fn, words: str) -> None:
    try:
        fn()
    except ice.Refusal as exc:
        check(words in str(exc), f"{what}: refused ({exc})")
        return
    check(False, f"{what}: not refused")


def by_agency(title: str, values: dict[str, list]) -> list[list]:
    rows = [[title], ["Agency", *MONTHS, "FY Overall"]]
    for label in ("CBP Average", "Convicted Criminal", "ICE Average", "Convicted Criminal", "Average  ",
                  "Convicted Criminal", "Pending Criminal Charges", "Other Immigration Violator"):
        rows.append([label, *values.get(label.strip(), [None] * 12), ""])
    return rows + [[]]


def workbook(adp_all: list, pulled: str = "07/09/2026") -> bytes:
    adp = by_agency("ICE Average Daily Population by Arresting Agency and Month: FY2026",
                    {"Average": adp_all, "ICE Average": [v and v * 0.9 for v in adp_all], "CBP Average": [v and v * 0.1 for v in adp_all]})
    stay = by_agency("ICE Average Length of Stay by Arresting Agency, Month and Criminality: FY2026",
                     {"Average": [47.2] * 12})
    now = [["ICE Currently Detained by Criminality and Arresting Agency: FY2026"],
           # ICE sets the year's book-ins beside this table in the same rows, with a "Total" of its own.
           ["Criminality", "ICE", "Percent ICE", "CBP", "Percent CBP", "Total", "", "", "Agency", "Oct", "Total"],
           ["Total", 58231, 0.88, 7534, 0.12, 65765, "", "", "Total", 41610, 353948],
           ["Convicted Criminal", 18043, 0.93, 1286, 0.07, 19329], []]
    detention = [["ICE DETENTION DATA, FY2026"], [], *now, *adp, *stay]
    fac = [["ICE Facilities Data, FY26"], [f"Data Source: ICE Integrated Decision Support (IIDS), {pulled}"], [],
           ["Name", "Address", "City", "State", "Zip", "AOR", "Type Detailed", "Male/Female", "FY26 ALOS",
            "Level A", "Level B", "Level C", "Level D"]]
    for i in range(60):
        fac.append([f"FACILITY {i}", "1 MAIN ST", "NATCHEZ", "ms", "39120", "NOL", "IGSA", "Male", 30.5, 100 + i, 10, 5, 1])
    return xlsx_bytes({"Header": [["x"]], "Detention FY26": detention, "Facilities FY26": fac})


def main() -> int:
    page = ('<a href="/doclib/detention/FY25_detentionStats.xlsx">a</a>'
            '<a href="https://www.ice.gov/doclib/detention/FY25_detentionStats09242025.xlsx">b</a>'
            '<a href="https://evil.example/doclib/detention/FY26_detentionStats.xlsx">c</a>'
            '<a href="/doclib/detention/Over72HourFacilities.xlsx">d</a>')
    links = ice.workbook_links(page)
    check(list(links) == [2025] and len(links[2025]) == 2, f"reads ICE's own workbook links, never another host's: {links}")
    check(ice.name_date(links[2025][1]) == "2025-09-24" and ice.name_date(links[2025][0]) == "", "reads a workbook name's date")
    check(ice.month_key(2026, "Oct") == "2025-10" and ice.month_key(2026, "Sep") == "2026-09", "October opens the fiscal year")

    year = ice.read_year(2026, workbook([63189.3, 66619.9, 69541.5, 71936.5, 68224.0, 63255.8, 59862.4, 58191.7,
                                         59425.3, 65634.4, 0, 0]))
    months = [m["month"] for m in year["months"]]
    check(year["pulled"] == "2026-07-09", f"reads the day ICE pulled the data: {year['pulled']}")
    check(months[0] == "2025-10" and months[-1] == "2026-07", f"keeps October to the pull month, not the zeros after: {months}")
    check(year["months"][-1]["partial"] and not year["months"][-2]["partial"], "marks the pull month partial")
    whole = ice.read_year(2023, workbook([40000.0] * 12, pulled="09/30/2023"))
    check(not any(m["partial"] for m in whole["months"]), "a month pulled on its last day is whole")
    check(year["months"][0]["adp"] == 63189 and year["months"][0]["adpIce"] == 56870 and year["months"][0]["alos"] == 47.2,
          f"keeps the population, ICE's share and the stay: {year['months'][0]}")
    check(year["now"]["total"] == {"ice": 58231, "cbp": 7534, "total": 65765}, f"reads the people held on the pull day, never the book-ins total beside them: {year['now']}")
    f0 = year["facilities"][0]
    check(f0["adp"] == 116 and f0["state"] == "MS" and f0["city"] == "Natchez" and f0["alos"] == 30.5,
          f"sums a facility's four levels: {f0}")

    older = ice.read_year(2024, workbook([38000.0] * 12, pulled="10/15/2024"))
    old = ice.read_year(2025, workbook([40000.0] * 12, pulled="09/20/2025"))
    doc = ice.build({2024: older, 2025: old, 2026: year}, [], "2026-12-21")
    check(doc["fy"] == 2026 and len(doc["months"]) == 34 and doc["facilities"][0]["adp"] >= doc["facilities"][-1]["adp"],
          "joins the years oldest first and keeps the newest year's facilities, largest first")
    months, facs = ice.table_rows(doc)
    check(months[0][:3] == ("2023-10", 2024, 38000) and months[-1][-1] == 1 and len(facs) == 60,
          f"writes a row a month, marked by fiscal year and partial, and a row a facility: {months[0]} {months[-1]}")
    check(len(ice.table_rows({**doc, "facilities": doc["facilities"] + [dict(doc["facilities"][0], adp=1.0)]})[1]) == 60,
          "keeps one row for a facility named twice in a state")
    refuses("a year too short", lambda: ice.build({2026: year}, [], "2026-12-21"), "months read")
    wild = ice.read_year(2025, workbook([40000.0] * 11 + [999_999.0], pulled="09/30/2025"))
    refuses("a population no year has seen", lambda: ice.build({2024: older, 2025: wild, 2026: year}, [], "2026-12-21"), "outside")
    refuses("a sheet without the table", lambda: ice.table([["Something else"]], ice.ADP_TITLE), "no table")
    print(f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
