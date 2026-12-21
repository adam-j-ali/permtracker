#!/usr/bin/env python3
"""Tests for build_wait_trends.py's pure parts. No database.

    python3 scripts/test_wait_trends.py
"""
from __future__ import annotations

import datetime
import pathlib
import re
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_wait_trends as w  # noqa: E402

failures = 0


def check(cond: bool, msg: str) -> None:
    global failures
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        failures += 1


ET = ZoneInfo("America/New_York")


def ms(day: str, hour: int = 10) -> int:
    d = datetime.date.fromisoformat(day)
    return int(datetime.datetime(d.year, d.month, d.day, hour, tzinfo=ET).timestamp() * 1000)


# Percentile positions match the SQL's: p25 at n/4, p50 at (n+1)/2, p75 at 3n/4.
q = w.nearest_rank([5, 1, 4, 2, 3, 8, 7, 6])
check(q == {"p25": 2, "p50": 4, "p75": 6}, "nearest rank at the SQL's positions, values sorted first")
check(w.nearest_rank([9]) == {"p25": 9, "p50": 9, "p75": 9}, "one value is every percentile")
check(w.nearest_rank([]) is None, "no values, no percentiles")

rows = [("2026-05", 499, 1, 2, 3), ("2026-06", 500, 70, 84, 99), (None, 900, 1, 2, 3), ("2026-04", "800", "60", "78", "95")]
got = w.months_from_rows(rows, "files", min_cases=500)
check([r["m"] for r in got] == ["2026-06", "2026-04"], "a month under the floor and an undated row are left out")
check(got[1] == {"m": "2026-04", "n": 800, "p25": 60, "p50": 78, "p75": 95, "from": "files"},
      "numbers, not the strings a database may return")

# The sweep's months: first decision per case, bulk stamps and early months out.
filed = "2026-01-10"
dec = []
for i in range(w.MIN_MONTH_CASES):
    dec.append((ms("2026-10-15"), f"c{i}", filed))
dec.append((ms("2026-10-20"), "c0", filed))  # a second decision on the same case
dec.append((ms("2026-08-20"), "old", filed))  # before LIVE_FROM
dec.append((ms("2026-10-16"), "bulk1", filed))
bulk = {ms("2026-10-16")}
live = w.live_months(dec, bulk, today="2026-10-31", after_month="2026-06")
check(len(live) == 1 and live[0]["m"] == "2026-10" and live[0]["n"] == w.MIN_MONTH_CASES,
      "one month, each case once, the bulk stamp and the pre-LIVE_FROM month left out")
check(live[0]["p50"] == (datetime.date(2026, 10, 15) - datetime.date(2026, 1, 10)).days,
      "days from the filing day to the day DOL worked")
check(live[0].get("partial") is True and live[0]["from"] == "sweep", "the month under way is marked partial")
early = [(ms("2026-10-15", 5), f"e{i}", filed) for i in range(w.MIN_MONTH_CASES)]
le = w.live_months(early, set(), today="2026-11-30", after_month="2026-06")
check(le and le[0]["p50"] == (datetime.date(2026, 10, 14) - datetime.date(2026, 1, 10)).days and "partial" not in le[0],
      "a decision seen before 7 AM counts on the day before; a past month isn't partial")
check(w.live_months(dec, bulk, today="2026-10-31", after_month="2026-10") == [],
      "a month the published files already cover isn't read from the sweep")
few = [(ms("2026-10-15"), f"f{i}", filed) for i in range(w.MIN_MONTH_CASES - 1)]
check(w.live_months(few, set(), "2026-10-31", "2026-06") == [], "a month under the floor is left out, not filled")

# ---------------------------------------------------------------------------
# Each employer, law firm and job over the last 12 months
# ---------------------------------------------------------------------------
from lib_withheld import Matcher, parse  # noqa: E402

# The floor is the pages' own: one number in two languages.
ts_floor = re.search(r"MIN_DECIDED_FOR_MEDIAN = (\d+);",
                     (pathlib.Path(w.__file__).resolve().parent.parent / "src/lib/entityPayload.ts").read_text())
check(ts_floor is not None and int(ts_floor.group(1)) == w.ENTITY_MEDIAN_FLOOR,
      "the 12-month floor is MIN_DECIDED_FOR_MEDIAN, the bar every entity page's median keeps")

import db_migrate_public  # noqa: E402
created = next(s for s in db_migrate_public.SCHEMA if "CREATE TABLE perm_entities_next" in s)
check(all(re.search(rf"\b{c}\s+INTEGER\b", created) for c in w.TIME_COLUMNS),
      "the quarterly load's CREATE carries every 12-month column, so pages reading them never fail after a load")

check(w.entity_window("2026-12-14") == ("2025-12-15", "2026-12-14"), "the window is 365 days, today included")
check(w.entity_window("2028-03-01") == ("2027-03-03", "2028-03-01"), "365 days across a leap day too, never a day more")

nine = w.figure(list(range(9)))
check(nine == {"n": 9, "p25": None, "p50": None, "p75": None}, "under the floor: the count alone, no median")
ten = w.figure([100, 10, 90, 20, 80, 30, 70, 40, 60, 50])
check(ten == {"n": 10, "p25": 20, "p50": 50, "p75": 70}, "at the floor: the median and middle half at the trend's positions")
check(w.figure([]) == {"n": 0, "p25": None, "p50": None, "p75": None}, "nothing decided is a count of 0")

# A withheld employer and firm (made-up names).
emp_hidden = Matcher(parse("hidden-co|Hidden Co|Employer||1", "employer"), "employer")
firm_hidden = Matcher(parse("hidden-law|Hidden Law LLP|Law firm||1", "firm"), "firm")
occ = {"15-1252": ["software-developers", "software-developers-2"]}
WIN = w.windows_for("2026-12-14", "2026-09-30", "2026-09-30")
check(WIN.perm_all == ("2025-12-15", "2026-12-14") and WIN.perm_files == ("2025-10-01", "2026-09-30")
      and WIN.pwd == ("2025-10-01", "2026-09-30") and WIN.files_end == "2026-09-30",
      "an employer's PERM window runs to today (files, then the sweep); the files-only and wage windows to the file's "
      "last day, each 365 days")
check(w.windows_for("2026-12-14", None, "2027-01-02").pwd == ("2025-12-15", "2026-12-14")
      and w.windows_for("2026-12-14", None, None).perm_files == ("", ""),
      "a file dated past today is read to today; no file, no window")


def perm(day: str, emp: str | None, firm: str | None, days, status: str = "certified", code: str = "15-1252.00"):
    return (day, emp, firm, code, days, status)


t = w.Tally()
rows = [perm("2026-01-05", "acme", "law-a", d) for d in range(300, 312)]          # 12 in both windows
rows += [perm("2025-12-01", "acme", "law-a", 999)]                                # the files' window only
rows += [perm("2025-09-30", "acme", "law-a", 998)]                                # before both
rows += [perm("2026-02-01", "acme", "law-a", 5, "withdrawn")]                     # a withdrawal is no decision
rows += [perm("2026-02-01", "acme", "law-a", 400, "denied"), perm("2026-02-02", "acme", None, "", "certified")]
rows += [perm("2026-03-01", "hidden-co", "law-a", 7), perm("2026-03-01", "acme", "hidden-law", 8)]
rows += [perm("2026-03-02", "beta", None, 250, "Certified-Expired", code="15-1252")]
w.tally_perm_files(t, rows, WIN, occ, emp_hidden, firm_hidden)
acme = t.perm[("employer", "acme")]
check(len(acme) == 13 and 400 in acme and 999 not in acme and 998 not in acme,
      "the files count certified and denied in the employer's window; withdrawn, undated and older left out")
check(999 in t.perm[("attorney", "law-a")] and 999 in t.everyone["perm_files"] and 999 not in t.everyone["perm"]
      and 998 not in t.perm[("attorney", "law-a")],
      "a firm's and a job's window is the files' own 365 days, and so is their everyone figure")
check(t.withheld == 2 and not {7, 8} & set(t.everyone["perm"] + t.everyone["perm_files"])
      and ("employer", "hidden-co") not in t.perm and 8 not in acme and 7 not in t.perm[("attorney", "law-a")],
      "a withheld employer's or firm's case is in no figure, its own, its partner's or everyone's")
check(t.perm[("occupation", "software-developers")] == t.perm[("occupation", "software-developers-2")]
      and len(t.perm[("occupation", "software-developers")]) == 15,
      "a job's figure is its SOC group's, either spelling, on each of its pages")

# Our sweep: first decisions after the files' last day, on the employer's page, inside its window.
sweep = [(ms("2026-11-02"), f"s{i}", "2025-06-01", "acme", "ACME") for i in range(3)]
sweep += [(ms("2026-09-15"), "early", "2025-06-01", "acme", "ACME")]              # the files hold that day
sweep += [(ms("2026-11-03"), "s0", "2025-06-01", "acme", "ACME")]                 # a second decision on one case
sweep += [(ms("2026-11-04"), "h1", "2025-06-01", "hidden-co", "Hidden Co")]
sweep += [(ms("2026-11-05"), "h2", "2025-06-01", "renamed", "HIDDEN CO")]         # withheld by its printed name
before, before_files = len(t.everyone["perm"]), len(t.everyone["perm_files"])
w.tally_sweep(t, w.first_decisions(sweep, set()), WIN, emp_hidden)
gap = (datetime.date(2026, 11, 2) - datetime.date(2025, 6, 1)).days
check(len(t.everyone["perm"]) == before + 3 and acme.count(gap) == 3,
      "the sweep adds each case's first decision after the files end, once")
check(len(t.everyone["perm_files"]) == before_files and ("employer", "renamed") not in t.perm,
      "the files-only figure never takes the sweep; a withheld employer's printed name keeps its case out")
check(t.sweep_through == "2026-11-02", "the sweep's last counted day is recorded")

# Wage requests: each spelling on its mapped page, withdrawals out, the first determination's day.
pwd_rows = [("acme-inc", "law-a-llp", "15-1252", "2026-03-01", "2026-06-01", "DETERMINATION ISSUED") for _ in range(10)]
pwd_rows += [("acme-inc", "law-a-llp", "15-1252", "2026-03-01", "2026-06-05", "WITHDRAWN")]
pwd_rows += [("acme-inc", None, "15-1252", "2026-07-01", "2026-06-01", "DETERMINATION ISSUED")]   # before its filing
pwd_rows += [("acme-inc", None, "15-1252", "2025-07-01", "2025-09-30", "DETERMINATION ISSUED")]  # before the window
pwd_rows += [("hidden-spelling", "law-a-llp", "15-1252", "2026-03-01", "2026-06-01", "DETERMINATION ISSUED")]
pwd_rows += [("stranger", None, "99-9999", "2026-03-01", "2026-04-01", "DETERMINATION ISSUED")]
emp_map = {"acme-inc": "acme", "hidden-spelling": "hidden-co"}
firm_map = {"law-a-llp": "law-a"}
w.tally_pwd(t, pwd_rows, WIN, occ, emp_map, firm_map, emp_hidden, firm_hidden)
check(t.pwd[("employer", "acme")] == [92] * 10 and t.pwd[("attorney", "law-a")] == [92] * 10,
      "a wage request counts on its spelling's employer and firm pages, filing to first determination")
check(len(t.everyone["pwd"]) == 11 and t.pwd[("occupation", "software-developers")] == [92] * 10,
      "everyone's wage figure holds every counted request, mapped or not; the job's its group's")
check(("employer", "hidden-co") not in t.pwd, "a spelling mapped to a withheld page counts nowhere")

ents = {"employer": ["acme", "beta", "hidden-co", "nobody"], "attorney": ["law-a", "hidden-law"],
        "occupation": ["software-developers"]}
got = w.entity_rows(t, ents, emp_hidden, firm_hidden)
acme_days = sorted(acme)
check(got[("employer", "acme")][:4] == (16, acme_days[16 // 4 - 1], acme_days[(16 + 1) // 2 - 1], acme_days[16 * 3 // 4 - 1]),
      "an employer's PERM figure: files and sweep together, the median and middle half")
check(got[("employer", "beta")] == (1, None, None, None, 0, None, None, None),
      "one decision is a count, never a median; no wage request is a count of 0")
check(got[("employer", "hidden-co")] == (None,) * 8 and got[("attorney", "hidden-law")] == (None,) * 8,
      "a withheld employer's and firm's own rows are written empty")
check(got[("employer", "nobody")] == (0, None, None, None, 0, None, None, None), "nothing in the window is 0, not empty")

stored = {("employer", "acme"): tuple(str(v) if v is not None else None for v in got[("employer", "acme")]),
          ("employer", "beta"): (None,) * 8}
diff = w.changed_rows(stored, {k: got[k] for k in stored})
check([(k, s) for k, s, _v in diff] == [("employer", "beta")],
      "only changed rows are written, the stored strings read as the integers they are")

doc = w.times_doc(t, WIN, "2026-12-14")
check(doc["employers"]["everyone"]["n"] == len(t.everyone["perm"])
      and doc["files"]["everyone"]["n"] == len(t.everyone["perm_files"])
      and (doc["employers"]["from"], doc["files"]["through"], doc["pwd"]["from"]) == ("2025-12-15", "2026-09-30", "2025-10-01")
      and doc["employers"]["sweepThrough"] == "2026-11-02" and doc["floor"] == w.ENTITY_MEDIAN_FLOOR,
      "the document carries each figure's window, the floor and everyone's figure over the same window")

# Employers by size: each employer's decided cases pooled by how many it had (Dec 21 2026).
sized = w.Tally()
sized.perm[("employer", "solo")] = [300]
sized.perm[("employer", "solo2")] = [320]
sized.perm[("employer", "big")] = [200 + i for i in range(120)]
sized.perm[("attorney", "law")] = [999] * 50
pools = {b["label"]: b for b in w.by_size(sized)}
check([b["label"] for b in w.by_size(sized)] == ["1", "2 to 4", "5 to 24", "25 to 99", "100 or more"], "every size, in order")
check(pools["1"]["employers"] == 2 and pools["1"]["n"] == 2 and pools["1"]["p50"] is None,
      f"two one-case employers pooled, no median under the floor: {pools['1']}")
check(pools["100 or more"]["employers"] == 1 and pools["100 or more"]["n"] == 120 and pools["100 or more"]["p50"] is not None,
      f"a big filer's cases in its own pool, with a median: {pools['100 or more']}")
check(all(b["n"] != 50 for b in pools.values()), "a law firm's cases are never an employer's")
check("bySize" in w.times_doc(sized, WIN, "2026-12-14")["employers"], "the document carries the pools")

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)
