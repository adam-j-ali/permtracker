#!/usr/bin/env python3
"""How many cases were filed each day, every program, DOL's live record and its files together.

perm_docs['filings_by_day'] answers "how many were filed today, yesterday, this
week, on March 3" for PERM, wage requests, H-1B LCAs and the seasonal programs.
It reads DOL's live record and its published files together, and says where the
two disagree or only one holds a case (the owner's call, Nov 5 2026).

DOL holds each case twice. Its live case-status service (our sweep's
`*_case_status` tables, `filing_date`) has every case it indexes, pending
included, from about mid-2023; its quarterly files (`perm_cases`,
`perm_cases_history`, `pwd_cases`, `lca_case_numbers`, `seasonal_cases`,
`received_date`) have decided cases only, back years further. A case is
counted once, by case number:

* on its live filing day when the live record holds it;
* otherwise on the file's received day (the first file that holds it);
* `mismatch` counts the day's cases whose file gives another day (for a PERM,
  mostly the cases DOL re-entered, since `queue_date` reads DOL's submitted
  time as an Eastern day; the other programs still take the number's day);
* `fileOnly` counts the day's cases only a file holds; `waiting` the live ones
  DOL hasn't decided (a file only holds decided cases).

One row per day: [day, filed, waiting, fileOnly, mismatch], from FROM_DAY to
today, days with nothing left out. About 40 s for all four programs (measured
on production Nov 5 2026). Run after each case-status pass, so today's count
follows the discovery walk.

It also stores the month counts /perm-by-the-numbers adds up when a reader picks
months: perm_docs['filings_month:YYYY-MM'], one per calendar month of filing for
the newest MONTHS_KEPT, holding the PERM month's total (this script's own days),
its most filed job titles and employers, and the employers new to PERM that
month; perm_docs['filing_months'] names the months held. Rebuilt whole on the
first run of each Eastern day, so a name withheld since yesterday leaves.

    python3 scripts/build_filings_by_day.py [--dry-run]
"""
from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_db import Database, dicts_of, et_today, query_rows, record_run, write_doc  # noqa: E402
from lib_flag_serials import SEASONAL_WAGE_REQUEST_FROM  # noqa: E402
from lib_withheld import Matcher, matcher_for  # noqa: E402

SCRIPT = "build_filings_by_day.py"
DOC = "filings_by_day"
# DOL's FY2020: every program's files reach it.
FROM_DAY = "2019-10-01"

# Per program: the live table, then the files in the order they're preferred (a
# case in two files counts on the first one's day, as the case lookup reads them).
PROGRAMS: dict[str, dict] = {
    # `is_final IN (0, 1)` lets SQLite seek the (is_final, filing_date) index twice.
    "perm": {"live": "perm_case_status", "live_where": "is_final IN (0, 1) AND ",
             "files": ["perm_cases", "perm_cases_history"]},
    # Each file with the rows of it that are the program's own: DOL's prevailing wage file holds the H-2B and CW-1
    # wage requests too, and those are the seasonal programs' (lib_flag_serials.SEASONAL_WAGE_REQUEST_FROM).
    "pwd": {"live": "pwd_case_status", "live_where": "",
            "files": [("pwd_cases", f"p.case_number < '{SEASONAL_WAGE_REQUEST_FROM}'")]},
    "lca": {"live": "lca_case_status", "live_where": "", "files": ["lca_case_numbers"]},
    "seasonal": {"live": "seasonal_case_status", "live_where": "",
                 "files": ["seasonal_cases", ("pwd_cases", f"p.case_number >= '{SEASONAL_WAGE_REQUEST_FROM}'")]},
}


def merge(live: list, file_only: list, mismatch: list) -> list[list]:
    """Pure: the day rows. `live` is (day, n, waiting); `file_only` and `mismatch` are (day, n).

    A day appears once whatever lists name it; counts are summed per day, and a
    row with nothing filed is left out."""
    days: dict[str, list[int]] = {}

    def row(d) -> list[int] | None:
        day = str(d or "")[:10]
        if len(day) != 10 or day[4] != "-":
            return None
        return days.setdefault(day, [0, 0, 0, 0])

    for d, n, w in live:
        r = row(d)
        if r is not None:
            r[0] += int(n or 0)
            r[1] += int(w or 0)
    for d, n in file_only:
        r = row(d)
        if r is not None:
            r[0] += int(n or 0)
            r[2] += int(n or 0)
    for d, n in mismatch:
        r = row(d)
        if r is not None:
            r[3] += int(n or 0)
    return [[d, *v] for d, v in sorted(days.items()) if v[0] > 0]


def program_days(db: Database, cfg: dict, since: str, until: str) -> tuple[list[list], dict]:
    live_t, where = cfg["live"], cfg["live_where"]
    live = query_rows(db, f"""
        SELECT filing_date, COUNT(*), SUM(is_final = 0) FROM {live_t}
         WHERE {where}filing_date >= ? AND filing_date <= ? GROUP BY filing_date""", [since, until])
    file_only: list = []
    mismatch: list = []
    earlier: list[str] = []
    for entry in cfg["files"]:
        f, own = entry if isinstance(entry, tuple) else (entry, "")
        own = f" AND {own}" if own else ""
        not_earlier = own + "".join(f" AND NOT EXISTS (SELECT 1 FROM {e} x WHERE x.case_number = p.case_number)" for e in earlier)
        file_only += query_rows(db, f"""
            SELECT p.received_date, COUNT(*) FROM {f} p
             WHERE p.received_date >= ? AND p.received_date <= ?
               AND NOT EXISTS (SELECT 1 FROM {live_t} s WHERE s.case_number = p.case_number){not_earlier}
             GROUP BY p.received_date""", [since, until])
        mismatch += query_rows(db, f"""
            SELECT s.filing_date, COUNT(*) FROM {live_t} s JOIN {f} p ON p.case_number = s.case_number
             WHERE s.filing_date >= ? AND s.filing_date <= ? AND p.received_date <> s.filing_date{not_earlier}
             GROUP BY s.filing_date""", [since, until])
        earlier.append(f)
    rows = merge(live, file_only, mismatch)
    first_live = min((str(d)[:10] for d, *_ in live if d), default=None)
    return rows, {"liveFrom": first_live}


MONTHS_POINTER = "filing_months"
MONTH_DOC = "filings_month:"
MONTHS_KEPT = 12
# Names kept per month. The page adds up only names in every picked month's list, so its counts are exact.
NAMES_KEPT = 50

# One month at a time, each bounded on the filing date: the published half by idx_pc_received, the live half (every
# case the files don't hold) by perm_live_recent_filed. The two never hold one case twice.
NAMES_SQL = (
    "SELECT job_title, employer_slug, employer_name, COUNT(*) FROM perm_live_recent "
    "WHERE filing_date >= ? AND filing_date < ? GROUP BY job_title, employer_slug, employer_name",
    "SELECT job_title, employer_slug, employer_name, COUNT(*) FROM perm_cases "
    "WHERE received_date >= ? AND received_date < ? GROUP BY job_title, employer_slug, employer_name",
)
# Employers whose first PERM case we hold was filed in the month.
NEW_EMPLOYERS_SQL = """
    SELECT m.slug, m.name FROM (
        SELECT employer_slug AS slug, MAX(employer_name) AS name FROM perm_live_recent
         WHERE filing_date >= ? AND filing_date < ? AND employer_slug <> '' GROUP BY employer_slug
        UNION
        SELECT employer_slug, MAX(employer_name) FROM perm_cases
         WHERE received_date >= ? AND received_date < ? AND employer_slug <> '' GROUP BY employer_slug
    ) m
    WHERE NOT EXISTS (SELECT 1 FROM perm_cases c WHERE c.employer_slug = m.slug AND c.received_date < ?)
      AND NOT EXISTS (SELECT 1 FROM perm_live_recent l WHERE l.employer_slug = m.slug AND l.filing_date < ?)
      AND NOT EXISTS (SELECT 1 FROM perm_cases_history h WHERE h.employer_slug = m.slug)"""


def months_back(today: str, count: int) -> list[str]:
    """Pure: the `count` calendar months ending with today's, oldest first."""
    y, m = int(today[:4]), int(today[5:7])
    at = y * 12 + (m - 1)
    return [f"{i // 12}-{i % 12 + 1:02d}" for i in range(at - count + 1, at + 1)]


def next_month_start(month: str) -> str:
    first = datetime.date(int(month[:4]), int(month[5:7]), 1)
    return (first + datetime.timedelta(days=32)).replace(day=1).isoformat()


def _clean(v) -> str:
    return " ".join(str(v or "").split())


def _top(groups: dict[str, list]) -> list[tuple[str, int, str]]:
    """(key, count, most filed spelling), most cases first; a tie goes to the name that sorts first."""
    out = []
    for key, (total, spellings) in groups.items():
        label = min(spellings, key=lambda n: (-spellings[n], n)) if spellings else key
        out.append((key, total, label))
    return sorted(out, key=lambda r: (-r[1], r[2]))


def month_names(rows: list, withheld: Matcher | None = None) -> tuple[list, list]:
    """Pure: a month's (job_title, employer_slug, employer_name, count) rows as the top job titles [label, n] and
    employers [slug, name, n]. Titles fold by spacing and capitals, as src/lib/byTheNumbers.ts foldKey does; a
    withheld employer is in no list."""
    titles: dict[str, list] = {}
    employers: dict[str, list] = {}
    for title, slug, name, n in rows:
        n = int(n or 0)
        spelled = _clean(title)
        if spelled:
            g = titles.setdefault(spelled.upper(), [0, {}])
            g[0] += n
            g[1][spelled] = g[1].get(spelled, 0) + n
        if slug and not (withheld and (withheld.entry_for(slug=str(slug)) or (name and withheld.entry_for(name=str(name))))):
            g = employers.setdefault(str(slug), [0, {}])
            g[0] += n
            named = _clean(name)
            if named:
                g[1][named] = g[1].get(named, 0) + n
    return ([[label, n] for _, n, label in _top(titles)[:NAMES_KEPT]],
            [[slug, label, n] for slug, n, label in _top(employers)[:NAMES_KEPT]])


def month_doc(db: Database, month: str, days: list[list], withheld: Matcher | None) -> dict:
    lo, hi = f"{month}-01", next_month_start(month)
    rows: list = []
    for sql in NAMES_SQL:
        rows += query_rows(db, sql, [lo, hi])
    titles, employers = month_names(rows, withheld)
    new = query_rows(db, NEW_EMPLOYERS_SQL, [lo, hi, lo, hi, lo, lo])
    return {"month": month, "filed": sum(r[1] for r in days if r[0][:7] == month), "titles": titles,
            "employers": employers, "newEmployers": len({str(r[0]) for r in new})}


def months_built(db: Database, today: str) -> bool:
    hit = query_rows(db, "SELECT json FROM perm_docs WHERE key = ?", [MONTHS_POINTER])
    try:
        return bool(hit) and json.loads(hit[0][0]).get("asOf") == today
    except (TypeError, ValueError):
        return False


def write_month_docs(db: Database, days: list[list], today: str) -> str:
    def ask(sql: str, args: list) -> list[dict]:
        return dicts_of(db.execute(sql, args))
    withheld = matcher_for(ask, "employer", log=print)
    held: list[str] = []
    for month in months_back(today, MONTHS_KEPT):
        doc = month_doc(db, month, days, withheld)
        if not doc["filed"]:
            continue
        write_doc(db, MONTH_DOC + month, doc)
        held.append(month)
    if not held:
        raise RuntimeError("no month holds a filing")
    # Written last: the page reads only the months this names.
    write_doc(db, MONTHS_POINTER, {"asOf": today, "months": held, "key": MONTH_DOC + held[-1]})
    return f"{len(held)} month docs to {held[-1]}"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    db = Database()
    today = et_today()
    doc = {"computedAt": int(time.time() * 1000), "asOf": today, "from": FROM_DAY, "programs": {}}
    notes = []
    for name, cfg in PROGRAMS.items():
        t = time.time()
        rows, meta = program_days(db, cfg, FROM_DAY, today)
        doc["programs"][name] = {"days": rows, **meta}
        filed = sum(r[1] for r in rows)
        notes.append(f"{name}: {len(rows)} days, {filed:,} filed, {sum(r[3] for r in rows):,} only in a file, "
                     f"{sum(r[4] for r in rows):,} dated otherwise by a file ({time.time() - t:.0f} s)")
        print(notes[-1], flush=True)
    if not any(p["days"] for p in doc["programs"].values()):
        print("no days read: nothing written", file=sys.stderr)
        if not a.dry_run:
            record_run(db, SCRIPT, status="failed", rows_written=0, note="no days read")
        return 1
    if a.dry_run:
        print(json.dumps({k: v["days"][-3:] for k, v in doc["programs"].items()}))
        return 0
    write_doc(db, DOC, json.dumps(doc, separators=(",", ":")))
    # The days are stored first: a failure in the month counts ends the run red and costs the days nothing.
    status = "ok"
    if not months_built(db, today):
        try:
            notes.append(write_month_docs(db, doc["programs"]["perm"]["days"], today))
        except Exception as e:  # noqa: BLE001 - recorded, and the run exits 1
            status = "partial"
            notes.append(f"month counts failed: {e}")
            print(notes[-1], file=sys.stderr)
    record_run(db, SCRIPT, status=status, rows_written=1, note="; ".join(notes))
    return 0 if status == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
