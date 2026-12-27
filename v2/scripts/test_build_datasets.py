#!/usr/bin/env python3
"""The dataset packages carry no one's personal data, their counts add up, and they all carry the one licence.

build_datasets.py writes citable packages from government records and our totals. What would hurt if wrong:

* a personal field leaving: a column the dataset doesn't name, or a value shaped like a receipt number, a DOL case
  number or an email address, stops the build, and every package's header is its dataset's columns exactly;
* counts that don't add up: PERM's months add up to its days with each month's outcomes inside its total, the
  sample's seven statuses add up to its cases and its four shares to 1, and a record that breaks either is refused;
* the two /open-data files drifting from the site's: the same fixtures src/lib/__tests__/openData.test.ts holds give
  the same rows and CSV lines here;
* the licence: one setting changes every README, CITATION.cff and .zenodo.json, and the non-commercial choice is the
  licence src/lib/openData.ts offers;
* the checksums: SHA256SUMS lists every other published file with its true hash.

Run: python3 scripts/test_build_datasets.py
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import shutil
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import build_datasets as bd  # noqa: E402

failures: list[str] = []


def check(cond: bool, what: str) -> None:
    if not cond:
        failures.append(what)


def refused(fn, what: str) -> None:
    try:
        fn()
    except bd.BuildRefused:
        return
    failures.append(f"not refused: {what}")


def bulletin(month: str, **over) -> dict:
    return {"bulletinMonth": month, "finalAction": {"EB2": {"worldwide": "01APR24", "india": "15JAN13"}},
            "datesForFiling": {"EB2": {"worldwide": "C"}}, "familyFinalAction": {"F2A": {"mexico": "U"}},
            "familyDatesForFiling": None, **over}


def reading(as_of: str, **over) -> dict:
    return {"permAsOf": as_of,
            "permQueues": [{"queue": "Analyst Review", "priorityDate": "2025-11", "raw": "November 2025"},
                           {"queue": "Audit Review", "priorityDate": None, "raw": "--"}],
            "permAverageDays": [{"determination": "Analyst Review", "month": "2026-08", "calendarDays": 336,
                                 "raw": "336"}],
            "pwdAsOf": "2026-09-30",
            "pwdQueues": [{"program": "PERM", "oewsReceiptDate": "2025-10", "nonOewsReceiptDate": None}],
            "pwdPermBacklog": [{"receiptMonth": "2025-11", "remainingRequests": 4210}],
            "sourceUrl": "https://flag.dol.gov/processingtimes", "fetchedAt": 1790000000000, **over}


def group(count: int, share: float) -> dict:
    return {"count": count, "estimated": float(count), "share": share, "low": share, "high": share}


def form(approved: int, waiting: int, rfe: int = 0, drawn: int = 0) -> dict:
    total = approved + waiting + rfe
    groups = {k: group(0, 0.0) for k in bd.USCIS_GROUPS}
    # Fixture data: each group's share of the month's counted cases.
    for name, n in (("approved", approved), ("waiting", waiting), ("rfe", rfe)):
        groups[name] = group(n, n / total)
    return {"counted": total, "walked_cases": total - drawn, "drawn_cases": drawn, "rest_unknown": False,
            "rest_share": None, "groups": groups}


def sample_doc(**months) -> dict:
    return {"as_of": "2026-12-13", "groups": list(bd.USCIS_GROUPS), "by_month": months}


def days() -> list[dict]:
    return [{"date": "2026-08-31", "total": "10", "certified": "8", "denied": "1", "withdrawn": "1"},
            {"date": "2026-09-01", "total": 5, "certified": 5, "denied": 0, "withdrawn": 0},
            {"date": "2026-09-30", "total": 7, "certified": 4, "denied": 2, "withdrawn": 0}]


def sources() -> dict:
    return {
        "bulletins": [bulletin("2026-09"), bulletin("2026-11")],
        "readings": [reading("2026-09-22", archivedFrom="https://web.archive.org/web/20260923000000/"
                                                        "https://flag.dol.gov/processingtimes", fetchedAt=1),
                     {**reading("2026-10-31"), "email": "someone@example.com", "pwdAsOf": "2026-11-30"}],
        "days": days(),
        "uscis_months": sample_doc(**{
            "2026-10": {"_whole": 1, "_walked_share": 1.0, "_skipped": 3, "I-485": form(60, 30, 10)},
            "2026-11": {"_whole": 0, "_walked_share": 0.5, "_skipped": 0, "I-765": form(20, 70, 10, drawn=50)},
            "2026-12": {"_whole": 1, "_walked_share": 1.0, "_skipped": 0, "I-485": form(1, 9)},
        }),
    }


# --- The two /open-data files, as the site builds them (openData.test.ts's fixtures and expectations) ---------------

rows = bd.bulletin_rows([bulletin("2026-10"), bulletin("2026-09")])
check([r["bulletin_month"] for r in rows] == ["2026-09"] * 4 + ["2026-10"] * 4, "bulletins oldest first, a row a cell")
check(rows[:4] == [
    {"bulletin_month": "2026-09", "preference": "employment", "chart": "final_action", "category": "EB2",
     "country": "worldwide", "as_printed": "01APR24", "cutoff_date": "2024-04-01", "status": "date"},
    {"bulletin_month": "2026-09", "preference": "employment", "chart": "final_action", "category": "EB2",
     "country": "india", "as_printed": "15JAN13", "cutoff_date": "2013-01-15", "status": "date"},
    {"bulletin_month": "2026-09", "preference": "employment", "chart": "dates_for_filing", "category": "EB2",
     "country": "worldwide", "as_printed": "C", "cutoff_date": "", "status": "current"},
    {"bulletin_month": "2026-09", "preference": "family", "chart": "final_action", "category": "F2A",
     "country": "mexico", "as_printed": "U", "cutoff_date": "", "status": "unavailable"},
], "bulletin rows match the site's")
unread = bd.bulletin_rows([bulletin("2026-09", finalAction={"EB3": {"china": "see note"}}, datesForFiling=None,
                                    familyFinalAction=None)])
check([(r["as_printed"], r["cutoff_date"], r["status"]) for r in unread] == [("see note", "", "unread")],
      "a cell the parser can't read stays, as printed")
csv = bd.csv_text(tuple(c.name for c in bd.SPECS["visa-bulletin-cutoffs"].columns),
                  bd.bulletin_rows([bulletin("2026-09", finalAction={"EB3 Other, Workers": {"china": "01JAN20"}})]))
check(csv.split("\r\n")[:2] == ["bulletin_month,preference,chart,category,country,as_printed,cutoff_date,status",
                                '2026-09,employment,final_action,"EB3 Other, Workers",china,01JAN20,2020-01-01,date'],
      "bulletin CSV lines match the site's")

dol = bd.dol_rows([reading("2026-09-30")])
check([(r["table"], r["row"], r["month"], r["calendar_days"], r["remaining_requests"]) for r in dol] == [
    ("perm_queue", "Analyst Review", "2025-11", "", ""), ("perm_queue", "Audit Review", "", "", ""),
    ("perm_average_days", "Analyst Review", "2026-08", 336, ""), ("pwd_queue_oews", "PERM", "2025-10", "", ""),
    ("pwd_queue_non_oews", "PERM", "", "", ""), ("pwd_perm_backlog", "PERM", "2025-11", "", 4210),
], "DOL rows match the site's")
before = reading("2026-09-22", pwdAsOf="2026-08-31", fetchedAt=1)
after = reading("2026-09-22", pwdAsOf="2026-09-30", fetchedAt=2,
                pwdPermBacklog=[{"receiptMonth": "2025-12", "remainingRequests": 3900}])
both = bd.dol_rows([after, before])
check(len([r for r in both if r["table"] == "perm_queue" and r["row"] == "Analyst Review"]) == 1,
      "a PERM date shared by two readings is written once")
check([(r["as_of"], r["month"]) for r in both if r["table"] == "pwd_perm_backlog"]
      == [("2026-08-31", "2025-11"), ("2026-09-30", "2025-12")], "each wage date kept, oldest first")
old = reading("2026-09-22", fetchedAt=1,
              permAverageDays=[{"determination": "Analyst Review", "month": "2026-08", "calendarDays": 300}])
new = reading("2026-09-22", fetchedAt=2)
check([r["calendar_days"] for r in bd.dol_rows([new, old]) if r["table"] == "perm_average_days"] == [336],
      "where two readings disagree about one date, the one recorded later wins")
check([(r["as_of"], r["receipt_month"], r["remaining_requests"]) for r in bd.pwd_waiting_rows([after, before])]
      == [("2026-08-31", "2025-11", 4210), ("2026-09-30", "2025-12", 3900)],
      "the wage requests waiting are the DOL file's backlog rows")
check("'--" not in bd.csv_text(tuple(c.name for c in bd.SPECS["dol-processing-times"].columns), dol)
      and ",--," not in bd.csv_text(tuple(c.name for c in bd.SPECS["dol-processing-times"].columns), dol),
      "DOL's -- is never written as a cell")

# --- Counts add up ----------------------------------------------------------------------------------------------------

perm = bd.perm_month_rows(days())
check([(r["month"], r["fiscal_year"], r["decided"]) for r in perm] == [("2026-08", 2026, 10), ("2026-09", 2026, 12)],
      "PERM days add up by month, with the fiscal year")
check(sum(r["decided"] for r in perm) == 22, "PERM months add up to the days")
check(all(r["certified"] + r["denied"] + r["withdrawn"] + r["other"] == r["decided"] for r in perm),
      "each month's outcomes add up to its decisions")
check(bd.fiscal_year("2025-10") == 2026 and bd.fiscal_year("2025-09") == 2025, "October starts the fiscal year")
refused(lambda: bd.perm_month_rows([{"date": "2026-09-01", "total": 3, "certified": 3, "denied": 1, "withdrawn": 0}]),
        "a day whose outcomes exceed its decisions")

uscis = bd.uscis_month_rows(sources()["uscis_months"])
check([(r["receipt_month"], r["form"]) for r in uscis] == [("2026-10", "I-485"), ("2026-11", "I-765")],
      "the sample's filling month is left out")
for r in uscis:
    seven = sum(r[k] for k in ("approved", "denied", "withdrawn", "closed", "revoked", "evidence_requested", "waiting"))
    check(seven == r["cases"], f"{r['receipt_month']} statuses add up to the cases")
    parts = r["approved_share"] + r["denied_or_closed_share"] + r["withdrawn_share"] + r["open_share"]
    check(abs(parts - 1) < 0.002, f"{r['receipt_month']} shares add up to 1")
    check(abs(r["decided_share"] - (1 - r["open_share"])) < 0.0002, f"{r['receipt_month']} decided is all but open")
full, sampled = uscis
check(full["counted_in_full"] and full["decided_low"] == full["decided_share"] == full["decided_high"] == 0.6,
      "a month counted in full has no range")
check(not sampled["counted_in_full"] and sampled["decided_low"] < sampled["decided_share"] < sampled["decided_high"],
      "a sampled month has a range")
bad = form(5, 5)
bad["groups"]["waiting"]["count"] = 4
refused(lambda: bd.uscis_month_rows(sample_doc(**{"2026-10": {"_whole": 1, "I-485": bad}})),
        "statuses that don't add up to the cases")

# --- No personal field leaves ---------------------------------------------------------------------------------------

out = pathlib.Path(tempfile.mkdtemp(prefix="datasets-test-"))
folders = bd.build_all(sources(), out, "2026-12-14")
check(sorted(f.name for f in folders) == sorted(f"{s}-2026-12-14" for s in bd.SPECS), "one folder per dataset, dated")
for folder in folders:
    spec = bd.SPECS[folder.name[: -len("-2026-12-14")]]
    data = (folder / f"{folder.name}.csv").read_bytes().decode("utf-8")
    check(data.split("\r\n")[0] == ",".join(c.name for c in spec.columns), f"{spec.slug}: header is its columns")
    for what, pat in bd.PERSONAL:
        check(not pat.search(data), f"{spec.slug}: nothing in the data shaped like {what}")
    for p in folder.iterdir():
        text = p.read_text(encoding="utf-8") if p.suffix != ".parquet" else ""
        check("someone@example.com" not in text, f"{p.name}: a field the dataset doesn't name stays out")
    names = {p.name for p in folder.iterdir()}
    check({"README.md", "CITATION.cff", ".zenodo.json", "SHA256SUMS", f"{folder.name}.csv"} <= names,
          f"{spec.slug}: every file is there")
    sums = (folder / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
    check(sorted(line.split("  ")[1] for line in sums) == sorted(names - {"SHA256SUMS", ".zenodo.json"}),
          f"{spec.slug}: SHA256SUMS lists every other published file")
    check(".zenodo.json" not in (folder / "README.md").read_text(encoding="utf-8"), f"{spec.slug}: the README names no file a reader doesn't get")
    check(all(hashlib.sha256((folder / f).read_bytes()).hexdigest() == h for h, f in (s.split("  ") for s in sums)),
          f"{spec.slug}: every checksum is true")

planted = sources()
planted["uscis_months"]["by_month"]["2026-10"]["IOE0000000012"] = form(1, 1)
refused(lambda: bd.build_all(planted, out, "2026-12-14"), "a receipt number in the sample's record")
planted = sources()
planted["bulletins"][0]["finalAction"] = {"write to someone@example.com": {"china": "01JAN20"}}
refused(lambda: bd.build_all(planted, out, "2026-12-14"), "an email address in a bulletin cell")
planted = sources()
planted["readings"][1]["permQueues"] = [{"queue": "G-100-25123-123456", "priorityDate": "2025-11"}]
refused(lambda: bd.build_all(planted, out, "2026-12-14"), "a DOL case number in a reading")
refused(lambda: bd.guard(bd.SPECS["pwd-requests-waiting"], [{"as_of": "2026-11-30", "receipt_month": "2026-10",
                                                             "remaining_requests": 5, "source": "", "name": "x"}]),
        "a row with a column the dataset doesn't name")
refused(lambda: bd.guard(bd.SPECS["perm-decisions-by-month"], [{**perm[0], "decided": "ten"}]),
        "a value of the wrong kind")

# --- The licence: one setting, everywhere --------------------------------------------------------------------------

check(bd.LICENSES["CC-BY-NC-4.0"]["url"] == bd.site_terms()["site_license_url"],
      "the non-commercial choice is the licence src/lib/openData.ts offers")
check(bd.site_terms()["allowed"] and bd.site_terms()["ask"] and bd.site_terms()["credit"],
      "the site's licence sentences and credit line are read from openData.ts")
for lid in bd.LICENSES:
    lic = bd.LICENSES[lid]
    other = next(v for k, v in bd.LICENSES.items() if k != lid)
    original = bd.LICENSE
    bd.LICENSE = lid
    try:
        folder = bd.build_all(sources(), out / lid, "2026-12-14")[0]
    finally:
        bd.LICENSE = original
    readme = (folder / "README.md").read_text(encoding="utf-8")
    cff = (folder / "CITATION.cff").read_text(encoding="utf-8")
    zen = json.loads((folder / ".zenodo.json").read_text(encoding="utf-8"))
    check(lic["url"] in readme and other["url"] not in readme, f"{lid}: the README carries the one setting")
    check(f"license: {lid}\n" in cff, f"{lid}: CITATION.cff carries the one setting")
    check(zen["license"] == lic["zenodo"], f"{lid}: .zenodo.json carries the one setting")
    check((bd.site_terms()["ask"] in readme) == (lid == "CC-BY-NC-4.0"), f"{lid}: the permission beyond NC only with NC")
zen = json.loads((folders[0] / ".zenodo.json").read_text(encoding="utf-8"))
check(zen["creators"] == [{"name": "PERM Tracker"}] and zen["upload_type"] == "dataset", "Zenodo: creator and type")
check({"identifier": "https://permtracker.app/open-data", "relation": "isSupplementTo"} in zen["related_identifiers"],
      "Zenodo: linked to /open-data")

shutil.rmtree(out, ignore_errors=True)
if failures:
    print("FAILED:")
    for f in failures:
        print(f"  - {f}")
    sys.exit(1)
print("build_datasets: every check passed")
