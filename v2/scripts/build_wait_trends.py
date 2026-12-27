#!/usr/bin/env python3
"""How long DOL's decisions waited, month by month, for PERM and for wage requests.

"Is it getting faster?" is a question about the cases DOL decided each month:
the days from filing to decision, as a median with the middle half beside it.
Two documents, one per queue:

* perm_docs['perm_wait_trend']: DOL's published PERM files (`perm_cases`,
  certified and denied, its `days` from received to decision) for each month
  with MIN_MONTH_CASES decisions or more, after the older files' months from
  FY2015 (`perm_history_decided_days`, counted at the history load); then, for the months after the files
  end, our own sweep: each first decision it saw (to CERTIFIED or DENIED from
  a status still pending), dated by the day DOL worked (`observed_day`), from
  the case's filing day. The sweep's months start at LIVE_FROM: through Aug 29
  2026 its first full sweeps were catching up, so a change seen then says
  where a case stood, not when it moved. A month still under way is marked
  `partial`. A timestamp carrying more than BULK_WRITE_ROWS rows is a catch-up
  write, not a day's work, and is left out (the decision feed's own rule).
* perm_docs['pwd_wait_trend']: PERM wage requests (visa class PERM) in DOL's
  published PW files, received to first determination, withdrawals left out.
* perm_docs['step_waits']: both waits by the month a case was FILED, for a
  person's own finished step beside everyone who filed the same month, and by
  the month DOL decided, for a filing month too new to have finished
  (`step_waits` below; src/lib/stepPeers.ts reads it).
* Each employer, law firm and job over the last 12 months (`entity_times`,
  below): the same two waits per entity page, written to perm_entities, with
  the same figures for every case in that window in perm_docs['entity_times'].

Percentiles are nearest-rank, the same positions as `decided_month_percentiles`
(p25 at n/4, p50 at (n+1)/2, p75 at 3n/4). Nothing is typed in: a month with
too few decisions is left out, never filled.

Run after the nightly full sweep (the PERM document's sweep months move every
day) and after a PW disclosure load; everything is rewritten each time.

    python3 scripts/build_wait_trends.py [--only perm|pwd|steps|entity] [--dry-run]
"""
from __future__ import annotations

import argparse
import datetime
import functools
import json
import pathlib
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Iterable
from zoneinfo import ZoneInfo

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_db import (  # noqa: E402
    Database, add_missing_columns, counted_slices, dicts_of, et_today, query_rows, read_doc, record_run, write_doc,
)
from lib_case_index import soc_group  # noqa: E402
from lib_days import days_between  # noqa: E402
from lib_reported_summary import histogram  # noqa: E402
from lib_step_peers import marks  # noqa: E402
from lib_withheld import Matcher, matcher_for  # noqa: E402
from ingest_case_status_direct import (  # noqa: E402
    BULK_WRITE_ROWS, FINAL_STATUSES, HISTORY_MONTH_DAYS, SOURCE, observed_day,
)

SCRIPT = "build_wait_trends.py"
ET = ZoneInfo("America/New_York")
# A month needs this many decisions to say how long a month's decisions waited.
MIN_MONTH_CASES = 500
# The first month of DOL's FY2024, where `perm_cases` and the wage-request files both start in full.
FROM_DAY = "2023-10-01"
# The PERM trend's older months, from DOL's older files: decisions from October 2014 (FY2015, the first file that
# prints a received date, so the first with a wait to measure) to FROM_DAY, counted once at each history load into
# this small table (ingest_perm_history.build_decided_days), never read from the older case table here.
HISTORY_FROM = "2014-10-01"
HISTORY_TABLE = "perm_history_decided_days"
# The first month our own sweep's decisions are dated well enough to time.
LIVE_FROM = "2026-09"


def nearest_rank(values: list[int]) -> dict[str, int] | None:
    """p25, p50 and p75 at the same positions the SQL percentiles use."""
    v = sorted(values)
    n = len(v)
    if n == 0:
        return None
    at = lambda rn: v[max(1, min(n, rn)) - 1]  # noqa: E731
    return {"p25": at(max(1, n // 4)), "p50": at((n + 1) // 2), "p75": at(max(1, n * 3 // 4))}


def months_from_rows(rows: list, source: str, min_cases: int = MIN_MONTH_CASES) -> list[dict]:
    """Rows of (month, n, p25, p50, p75) from the percentile SQL, kept when the month has enough."""
    out = []
    for m, n, p25, p50, p75 in rows:
        if not m or n is None or int(n) < min_cases or p50 is None:
            continue
        out.append({"m": str(m), "n": int(n), "p25": int(p25), "p50": int(p50), "p75": int(p75), "from": source})
    return out


# Continues a `WITH f AS (SELECT m, d ...)` the caller opens.
PERCENTILE_SQL = """,
         o AS (SELECT m, d,
                      ROW_NUMBER() OVER (PARTITION BY m ORDER BY d) AS rn,
                      COUNT(*)    OVER (PARTITION BY m)             AS n
                 FROM f)
    SELECT m, MAX(n) AS n,
           MAX(CASE WHEN rn = MAX(1, n / 4)     THEN d END) AS p25,
           MAX(CASE WHEN rn = (n + 1) / 2       THEN d END) AS p50,
           MAX(CASE WHEN rn = MAX(1, n * 3 / 4) THEN d END) AS p75
      FROM o GROUP BY m ORDER BY m"""


def first_decisions(decisions: Iterable, bulk: set[int]) -> list[tuple[tuple, str, int]]:
    """Pure: (row, the day DOL worked, days from filing) for each case's first decision our sweep watched.

    `decisions` rows start (changed_at ms, case_number, filing_date); any columns after ride along in `row`. A case
    counts once, on its first decision, whatever follows it; a bulk stamp (a catch-up write, not a day's work) and a
    row with no filing day are left out, as is a decision dated before its filing."""
    seen: set[str] = set()
    out: list[tuple[tuple, str, int]] = []
    for row in sorted(decisions, key=lambda r: int(r[0])):
        ts, cn, filed = row[0], row[1], row[2]
        if cn in seen:
            continue
        seen.add(cn)
        if int(ts) in bulk or not filed:
            continue
        day = observed_day(int(ts))
        d = days_between(str(filed)[:10], day)
        if d is None or d < 0:
            continue
        out.append((tuple(row), day, d))
    return out


def live_months(decisions: list, bulk: set[int], today: str, after_month: str) -> list[dict]:
    """Pure: months of our sweep's first decisions (first_decisions), filing day to DOL's day.

    `decisions` rows are (changed_at ms, case_number, filing_date). A month at
    or before `after_month` (the files cover it) or before LIVE_FROM is left out."""
    by_month: dict[str, list[int]] = {}
    for _row, day, d in first_decisions(decisions, bulk):
        m = day[:7]
        if m < LIVE_FROM or m <= after_month:
            continue
        by_month.setdefault(m, []).append(d)
    out = []
    for m in sorted(by_month):
        vals = by_month[m]
        if len(vals) < MIN_MONTH_CASES:
            continue
        q = nearest_rank(vals)
        row = {"m": m, "n": len(vals), **q, "from": "sweep"}
        if m == today[:7]:
            row["partial"] = True
        out.append(row)
    return out


# Each older month's nearest ranks, read from the running total of its day counts, so the reply is a row a month
# (write_decided_percentiles in ingest_case_status_direct.py reads its own table the same way). The positions are
# PERCENTILE_SQL's: p25 at max(1, n/4), p50 at (n+1)/2, p75 at max(1, 3n/4).
HISTORY_SQL = f"""
    WITH r AS (SELECT m, days,
                      SUM(n) OVER (PARTITION BY m ORDER BY days) AS run,
                      SUM(n) OVER (PARTITION BY m)               AS total
                 FROM {HISTORY_TABLE} WHERE m >= ? AND m < ?)
    SELECT m, MAX(total) AS n,
           MIN(CASE WHEN run >= MAX(1, total / 4)     THEN days END) AS p25,
           MIN(CASE WHEN run >= (total + 1) / 2       THEN days END) AS p50,
           MIN(CASE WHEN run >= MAX(1, total * 3 / 4) THEN days END) AS p75
      FROM r GROUP BY m ORDER BY m"""


def history_months(db: Database) -> list[dict]:
    """The months before FROM_DAY from DOL's older files, by the same nearest-rank positions and floor as
    perm_cases' own. None before the first history build made the table (said in the log)."""
    if not query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [HISTORY_TABLE]):
        print(f"[wait] {HISTORY_TABLE} isn't built yet: the PERM trend starts at {FROM_DAY[:7]}", flush=True)
        return []
    return months_from_rows(query_rows(db, HISTORY_SQL, [HISTORY_FROM[:7], FROM_DAY[:7]]), "files")


def _first_decision_where() -> tuple[str, list]:
    finals = sorted(FINAL_STATUSES)
    return (f"""e.source = ? AND upper(e.to_status) IN ('CERTIFIED', 'DENIED')
           AND upper(e.from_status) NOT IN ({",".join("?" * len(finals))})""", [SOURCE, *finals])


# The events that can be a case's first decision: our sweep's, into CERTIFIED or DENIED from a status not already final
# (an expiry or a Board ruling after a denial is no decision). The monthly trend and the 12-month figures read this one
# condition, over `perm_case_events e`.
FIRST_DECISION_WHERE = _first_decision_where()


def et_midnight_ms(day: str) -> int:
    """The first millisecond of an Eastern day, as perm_case_events stamps it."""
    return int(datetime.datetime.fromisoformat(day).replace(tzinfo=ET).timestamp() * 1000)


def bulk_stamps(db: Database, since_ms: int) -> set[int]:
    """The stamps carrying more than BULK_WRITE_ROWS events since `since_ms`: catch-up writes, never a day's work."""
    return {int(ts) for ts, _n in query_rows(db, """
        SELECT changed_at, COUNT(*) FROM perm_case_events WHERE changed_at >= ?
         GROUP BY changed_at HAVING COUNT(*) > ?""", [since_ms, BULK_WRITE_ROWS])}


def pwd_decided_sql(db: Database) -> str:
    """A wage request's first determination: `determined_on` where the table has it (a redetermination or a withdrawal
    later moves `decision_date`), else `decision_date`."""
    cols = {str(r[1]) for r in query_rows(db, "PRAGMA table_info(pwd_cases)")}
    return "COALESCE(determined_on, decision_date)" if "determined_on" in cols else "decision_date"


# The wage requests both PWD figures count: PERM's (DOL's file holds H-1B, H-2B and CW-1 requests too), withdrawals out.
PWD_COUNTED_SQL = "upper(visa_class) = 'PERM' AND upper(case_status) NOT LIKE 'WITHDRAWN%'"


@functools.lru_cache(maxsize=1)
def watched_decisions(db: Database) -> tuple[list, set[int]]:
    """Each case's first decision our own sweep saw since LIVE_FROM (changed_at ms, case number, filing day), and the
    stamps that were catch-up writes. Read once a run: the trend and the waits by filing month both count from it."""
    since_ms = et_midnight_ms(f"{LIVE_FROM}-01")
    decided, decided_args = FIRST_DECISION_WHERE
    return query_rows(db, f"""
        SELECT e.changed_at, e.case_number, s.filing_date
          FROM perm_case_events e JOIN perm_case_status s ON s.case_number = e.case_number
         WHERE e.changed_at >= ? AND {decided}""", [since_ms, *decided_args]), bulk_stamps(db, since_ms)


def perm_trend(db: Database) -> dict | None:
    files = query_rows(db, f"""
        WITH f AS (SELECT substr(decision_date, 1, 7) AS m, days AS d
                     FROM perm_cases
                    WHERE days IS NOT NULL AND decision_date >= ?
                      AND upper(status) NOT LIKE 'WITHDRAWN%'){PERCENTILE_SQL}""", [FROM_DAY])
    months = months_from_rows(files, "files")
    if months:
        months = history_months(db) + months
    through = query_rows(db, "SELECT MAX(decision_date) FROM perm_cases")[0][0]
    if not months or not through:
        return None
    files_end = str(through)[:7]
    # A month the files hold only part of (the last one, when DOL's quarter
    # ends mid-month) is still a whole month of their decisions; the sweep
    # picks up from the month after.
    decisions, bulk = watched_decisions(db)
    today = et_today()
    months += live_months(decisions, bulk, today, files_end)
    return {"asOf": today, "filesThrough": str(through)[:10], "liveFrom": LIVE_FROM,
            "minCases": MIN_MONTH_CASES, "months": months}


def pwd_trend(db: Database) -> dict | None:
    decided = pwd_decided_sql(db)
    rows = query_rows(db, f"""
        WITH f AS (SELECT substr({decided}, 1, 7) AS m,
                          CAST(julianday(substr({decided}, 1, 10)) - julianday(substr(received_date, 1, 10)) AS INTEGER) AS d
                     FROM pwd_cases
                    WHERE {PWD_COUNTED_SQL} AND received_date IS NOT NULL
                      AND {decided} >= ?
                      AND julianday(substr({decided}, 1, 10)) >= julianday(substr(received_date, 1, 10))){PERCENTILE_SQL}""",
                      [FROM_DAY])
    months = months_from_rows(rows, "files")
    through = query_rows(db, f"SELECT MAX({decided}) FROM pwd_cases WHERE upper(visa_class) = 'PERM'")[0][0]
    if not months or not through:
        return None
    return {"asOf": et_today(), "filesThrough": str(through)[:10], "minCases": MIN_MONTH_CASES, "months": months}


# ---------------------------------------------------------------------------
# A person's own finished step beside everyone who started it the same month
# ---------------------------------------------------------------------------

STEP_WAITS_DOC = "step_waits"
# A month's group is at least this many cases; every month since DOL's files print a received day has thousands.
STEP_MONTH_CASES = 100
# A filing month is finished once nine in ten of its decided cases took this many days less than it has had, and (for
# PERM, where our sweep counts them) no more than one in ten still waits. Before that its decided cases are only its
# fastest, and beside them anyone looks slow.
WHOLE_ROOM_DAYS = 30
WHOLE_WAITING_SHARE = 0.1
# The months of decisions kept, for a step whose filing month isn't finished.
DECIDED_MONTHS = 24
# The first filing month kept: DOL's first file with a received day covers decisions from October 2014.
FILED_FROM = "2014-10"
# DOL's older files' counts by filing month (ingest_case_status_direct.HISTORY_MONTH_DAYS), without a case perm_cases holds.
HISTORY_FILED_TABLE = HISTORY_MONTH_DAYS


def month_end(m: str) -> str:
    y, mo = int(m[:4]), int(m[5:7])
    return (datetime.date(y + mo // 12, mo % 12 + 1, 1) - datetime.timedelta(days=1)).isoformat()


def filed_months(filed: dict[str, list[int]], through: str, waiting: dict[str, tuple[int, int]]) -> dict[str, list]:
    """Pure: {filing month: [cases, days at each of MARKS]} for each month that has finished. `waiting` is a month's
    (still waiting, received), where our sweep counts them."""
    out = {}
    for m, days in sorted(filed.items()):
        if m < FILED_FROM or len(days) < STEP_MONTH_CASES:
            continue
        at = marks(days)
        still, total = waiting.get(m, (0, 0))
        if at[-1] + WHOLE_ROOM_DAYS > (days_between(month_end(m), through) or 0) or (total and still / total > WHOLE_WAITING_SHARE):
            continue
        out[m] = [len(days), at]
    return out


def decided_months(decided: dict[str, list[int]], through: str) -> tuple[dict[str, list], dict | None]:
    """Pure: the last DECIDED_MONTHS months of decisions the same way, and the newest whole one with its bars."""
    kept = {m: d for m, d in sorted(decided.items())[-DECIDED_MONTHS:] if len(d) >= STEP_MONTH_CASES}
    out = {m: [len(d), marks(d)] for m, d in kept.items()}
    whole = [m for m in kept if month_end(m) <= through]
    if not whole:
        return out, None
    bins = histogram(kept[whole[-1]])
    return out, {"m": whole[-1], "bars": [bins["width"], *bins["counts"]]}


def spread(rows: Iterable, filed: dict[str, list[int]], decided: dict[str, list[int]]) -> None:
    """Pure: adds (filing month, decision month, days, cases) rows to the days of each month; a None month is skipped."""
    for f, d, days, n in rows:
        if days is None or int(days) < 0:
            continue
        for into, m in ((filed, f), (decided, d)):
            if m:
                into[str(m)].extend([int(days)] * int(n))


def waiting_by_month(census: dict) -> dict[str, tuple[int, int]]:
    """Pure: {filing month: (still waiting, received)} from our daily count of DOL's cases (write_live_census)."""
    out: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in census.get("matrix") or []:
        out[str(r["month"])][0] += 0 if int(r["is_final"]) else int(r["n"])
        out[str(r["month"])][1] += int(r["n"])
    return {m: (still, total) for m, (still, total) in out.items()}


def day_slices(db: Database, table: str, col: str) -> Iterable[tuple[str, list]]:
    """Every dated row of `table` as conditions on `col`, its first day to its last, each a bounded number of rows."""
    first, last = (str(query_rows(db, f"SELECT {end}({col}) FROM {table} WHERE {col} > ''")[0][0] or "")[:10] for end in ("MIN", "MAX"))
    return counted_slices(db, table, col, first, last) if first and last else ()


def step_waits(db: Database) -> dict | None:
    """How long PERM and the PERM wage request took, by the month each case was filed and by the month DOL decided it."""
    perm_f, perm_d = defaultdict(list), defaultdict(list)
    # Every case DOL's files hold, a slice of rows at a time (counted_slices), so no one read holds up a page's.
    for cond, args in day_slices(db, "perm_cases", "decision_date"):
        spread(query_rows(db, f"""
            SELECT substr(received_date, 1, 7), substr(decision_date, 1, 7), days, COUNT(*) FROM perm_cases
             WHERE {cond} AND days IS NOT NULL AND received_date > '' AND upper(status) NOT LIKE 'WITHDRAWN%'
             GROUP BY 1, 2, 3""", args), perm_f, perm_d)
    if query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [HISTORY_FILED_TABLE]):
        spread(query_rows(db, f"SELECT m, NULL, days, n FROM {HISTORY_FILED_TABLE} WHERE m >= ?", [FILED_FROM]), perm_f, perm_d)
    perm_through = query_rows(db, "SELECT MAX(decision_date) FROM perm_cases")[0][0]
    pwd_decided = pwd_decided_sql(db)
    pwd_f, pwd_d = defaultdict(list), defaultdict(list)
    pwd_through = ""
    for cond, args in day_slices(db, "pwd_cases", "received_date"):
        found = query_rows(db, f"""
            SELECT substr(received_date, 1, 7), substr({pwd_decided}, 1, 7),
                   CAST(julianday(substr({pwd_decided}, 1, 10)) - julianday(substr(received_date, 1, 10)) AS INTEGER), COUNT(*),
                   MAX(substr({pwd_decided}, 1, 10))
              FROM pwd_cases WHERE {cond} AND {PWD_COUNTED_SQL} AND {pwd_decided} IS NOT NULL
             GROUP BY 1, 2, 3""", args)
        spread([r[:4] for r in found], pwd_f, pwd_d)
        # The file's last decision, from the same slices: asked of the whole table it takes ten seconds.
        pwd_through = max([pwd_through, *(str(r[4]) for r in found)])
    if not perm_f or not pwd_f or not perm_through or not pwd_through:
        return None
    # The days after DOL's files end are our own sweep's, dated by the day DOL worked.
    files_end, last = str(perm_through)[:10], str(perm_through)[:10]
    for row, day, days in first_decisions(*watched_decisions(db)):
        if day > files_end:
            perm_f[str(row[2])[:7]].append(days)
            perm_d[day[:7]].append(days)
            last = max(last, day)
    waiting = waiting_by_month(read_doc(db, "live_census") or {})
    out: dict = {"asOf": et_today()}
    for name, by_filed, by_decided, through, still in (("perm", perm_f, perm_d, last, waiting),
                                                       ("pwd", pwd_f, pwd_d, str(pwd_through)[:10], {})):
        months, now = decided_months(by_decided, through)
        out[name] = {"through": through, "filed": filed_months(by_filed, through, still), "decided": months, "now": now}
    return out


# ---------------------------------------------------------------------------
# Each employer, law firm and job: the last 12 months
# ---------------------------------------------------------------------------
#
# The same two waits for one employer, one law firm and one job (its SOC group, as every job page reads it): PERM
# from filing to decision, and the PERM wage request from filing to DOL's first determination. Each is a median with
# its middle half (nearest_rank's positions) and the count it rests on, over the decisions of the newest
# ENTITY_WINDOW_DAYS its sources hold, by the day DOL decided, so an employer's older years never outvote its recent
# ones. Beside them, in perm_docs[ENTITY_DOC], the same figure for every case in the same window from the same sources.
#
# Sources and windows. An employer's PERM wait: DOL's files (perm_cases: certified and denied, its `days`), then the
# first decisions our sweep watched after the files' last day (first_decisions) on the cases the files don't hold
# (perm_live_recent, which carries each one's employer page), over the 365 days to today. DOL's live answer names no
# law firm and no job, so a firm's and a job's PERM wait is the files' alone, over the 365 days to the files' last
# day, and so is the everyone figure beside it. Wage requests: DOL's files (pwd_cases, PWD_COUNTED_SQL), each spelling
# on the page the nightly maps give it (employer_page_map, firm_page_map), over the 365 days to that file's last day.
#
# Small counts: a median needs ENTITY_MEDIAN_FLOOR decisions; under it only the count is stored. An employer or a law
# firm withheld at its owner's request (lib_withheld) is in no figure: not its own, whose columns are written empty,
# and not anyone else's or everyone's.
#
# The figures are columns on perm_entities (TIME_COLUMNS: the pages read them and the master search sorts by them),
# written as a diff, only the rows whose figures changed. db_migrate_public.py declares them, since its quarterly
# load recreates the table; they read empty from that load to this build's next run.

ENTITY_DOC = "entity_times"
# Decisions on the last 365 days, today included, by the day DOL decided.
ENTITY_WINDOW_DAYS = 365
# Under this many decisions a figure is its count alone: MIN_DECIDED_FOR_MEDIAN in src/lib/entityPayload.ts, the bar
# every entity page's median keeps (test_wait_trends.py holds the two equal).
ENTITY_MEDIAN_FLOOR = 10
FIGURE_PARTS = ("n", "p25", "p50", "p75")
TIME_COLUMNS = {f"{wait}_12m_{part}": "INTEGER" for wait in ("perm", "pwd") for part in FIGURE_PARTS}
ENTITY_KINDS = ("employer", "attorney", "occupation")
# DOL's words for a decision in perm_cases (lower case there); a withdrawal is no decision.
PERM_DECIDED = ("certified", "denied")
ENTITY_PAGE = 10_000    # perm_entities rows per read, on its (kind, rank) index
MAP_BATCH = 500         # spellings per page-map read, each a key lookup
UPDATE_CHUNK = 200      # entity rows per UPDATE


def entity_window(last: str) -> tuple[str, str]:
    """The first and last decision day counted: ENTITY_WINDOW_DAYS days ending on `last` (today, or a file's last day)."""
    end = datetime.date.fromisoformat(last)
    return (end - datetime.timedelta(days=ENTITY_WINDOW_DAYS - 1)).isoformat(), end.isoformat()


@dataclass(frozen=True)
class Windows:
    """Each figure's first and last decision day: an employer's PERM wait (files, then the sweep, to today), a firm's
    and a job's (the files alone, to their last day), and the wage request's (its file, to its last day). A window
    whose source holds nothing is ("", "")."""
    perm_all: tuple[str, str]
    perm_files: tuple[str, str]
    pwd: tuple[str, str]
    files_end: str       # the PERM files' last decision day: the sweep counts only after it


def windows_for(today: str, perm_end: str | None, pwd_end: str | None) -> Windows:
    """Pure: the windows for today, given each file's last decision day (a file's day after today is read as today)."""
    def to(end: str | None) -> tuple[str, str]:
        return entity_window(min(end, today)) if end else ("", "")
    return Windows(entity_window(today), to(perm_end), to(pwd_end), min(perm_end, today) if perm_end else "")


def inside(day: str, window: tuple[str, str]) -> bool:
    return bool(window[0]) and window[0] <= day <= window[1]


def figure(days: list[int]) -> dict:
    """Pure: the count, and from ENTITY_MEDIAN_FLOOR decisions on the median and middle half at nearest_rank's positions."""
    q = nearest_rank(days) if len(days) >= ENTITY_MEDIAN_FLOOR else None
    return {"n": len(days), **(q or {"p25": None, "p50": None, "p75": None})}


def is_withheld(employers: Matcher | None, firms: Matcher | None, emp: Iterable = (), firm: Iterable = (),
                name: str | None = None) -> bool:
    """Whether a case is an employer's or a law firm's withheld at its owner's request, by any slug it carries (as
    printed, or the page it's filed under) or the employer's printed name."""
    if employers and (any(s and employers.entry_for(slug=str(s)) for s in emp)
                      or (name and employers.entry_for(name=str(name)))):
        return True
    return bool(firms) and any(s and firms.entry_for(slug=str(s)) for s in firm)


@dataclass
class Tally:
    """Days per (kind, slug) for each wait, and every counted case's days for the everyone figures."""
    perm: dict = field(default_factory=lambda: defaultdict(list))
    pwd: dict = field(default_factory=lambda: defaultdict(list))
    everyone: dict = field(default_factory=lambda: {"perm": [], "perm_files": [], "pwd": []})
    withheld: int = 0
    sweep_through: str | None = None


def tally_perm_files(t: Tally, rows: Iterable, w: Windows, occupations: dict[str, list[str]],
                     employers: Matcher | None = None, firms: Matcher | None = None) -> None:
    """Pure: DOL's PERM file rows (decision_date, employer_slug, attorney_slug, soc_code, days, status), certified or
    denied: an employer's inside its window, a firm's and a job's inside theirs."""
    for day, emp, firm, code, days, status in rows:
        day = str(day or "")[:10]
        in_all, in_files = inside(day, w.perm_all), inside(day, w.perm_files)
        if not (in_all or in_files) or not str(status or "").lower().startswith(PERM_DECIDED):
            continue
        try:
            d = int(days)
        except (TypeError, ValueError):
            continue
        if d < 0:
            continue
        if is_withheld(employers, firms, (emp,), (firm,)):
            t.withheld += 1
            continue
        if in_all:
            t.everyone["perm"].append(d)
            if emp:
                t.perm[("employer", str(emp))].append(d)
        if in_files:
            t.everyone["perm_files"].append(d)
            if firm:
                t.perm[("attorney", str(firm))].append(d)
            for occ in occupations.get(soc_group(code) or "", ()):
                t.perm[("occupation", occ)].append(d)


def tally_sweep(t: Tally, decided: Iterable, w: Windows, employers: Matcher | None = None) -> None:
    """Pure: first_decisions over sweep rows (changed_at, case_number, filing_date, employer_slug, employer_name), each
    counted when DOL worked it after the files' last day and inside the employers' window, on the employer's page."""
    for row, day, d in decided:
        if day <= w.files_end or not inside(day, w.perm_all):
            continue
        emp, name = row[3], row[4]
        if is_withheld(employers, None, (emp,), (), name):
            t.withheld += 1
            continue
        t.everyone["perm"].append(d)
        if emp:
            t.perm[("employer", str(emp))].append(d)
        t.sweep_through = max(t.sweep_through or day, day)


def tally_pwd(t: Tally, rows: Iterable, w: Windows, occupations: dict[str, list[str]],
              employer_page: dict[str, str], firm_page: dict[str, str],
              employers: Matcher | None = None, firms: Matcher | None = None) -> None:
    """Pure: DOL's PERM wage request rows (employer_slug, attorney_slug, soc_code, received_date, first determination,
    case_status) determined inside the wage requests' window, withdrawals out, each spelling on its mapped page."""
    for emp_src, firm_src, code, received, decided, status in rows:
        day = str(decided or "")[:10]
        if not inside(day, w.pwd) or str(status or "").upper().startswith("WITHDRAWN"):
            continue
        d = days_between(str(received or "")[:10], day)
        if d is None or d < 0:
            continue
        emp, firm = employer_page.get(str(emp_src or "")), firm_page.get(str(firm_src or ""))
        if is_withheld(employers, firms, (emp_src, emp), (firm_src, firm)):
            t.withheld += 1
            continue
        t.everyone["pwd"].append(d)
        if emp:
            t.pwd[("employer", emp)].append(d)
        if firm:
            t.pwd[("attorney", firm)].append(d)
        for occ in occupations.get(soc_group(code) or "", ()):
            t.pwd[("occupation", occ)].append(d)


def entity_rows(t: Tally, entities: dict[str, list[str]], employers: Matcher | None = None,
                firms: Matcher | None = None) -> dict[tuple[str, str], tuple]:
    """Pure: (kind, slug) -> the TIME_COLUMNS values for every entity page; a withheld employer's or firm's are empty."""
    out: dict[tuple[str, str], tuple] = {}
    for kind, slugs in entities.items():
        hidden = employers if kind == "employer" else firms if kind == "attorney" else None
        for slug in slugs:
            if hidden and hidden.entry_for(slug=slug):
                out[(kind, slug)] = (None,) * len(TIME_COLUMNS)
                continue
            perm, pwd = figure(t.perm.get((kind, slug), [])), figure(t.pwd.get((kind, slug), []))
            out[(kind, slug)] = tuple(perm[p] for p in FIGURE_PARTS) + tuple(pwd[p] for p in FIGURE_PARTS)
    return out


def changed_rows(current: dict[tuple[str, str], tuple], target: dict[tuple[str, str], tuple]) -> list[tuple]:
    """Pure: (kind, slug, values) for each row whose stored figures differ from the built ones, both sides read as
    integers (libSQL hands integers back as strings)."""
    def norm(vals) -> tuple:
        return tuple(None if v is None or v == "" else int(float(v)) for v in vals)
    return sorted((k, s, want) for (k, s), want in target.items()
                  if norm(current.get((k, s), (None,) * len(want))) != norm(want))


#: Employers by how many PERM cases DOL decided for them in the window: the wait a case at a small employer can expect
#: beside a big filer's ("is my case slower because my employer only ever filed this one?").
SIZE_BUCKETS: tuple[tuple[int, int | None, str], ...] = (
    (1, 1, "1"), (2, 4, "2 to 4"), (5, 24, "5 to 24"), (25, 99, "25 to 99"), (100, None, "100 or more"))


def by_size(t: Tally) -> list[dict]:
    """Pure: every employer's decided PERM cases in its window, pooled by the employer's count, each pool's figure."""
    pools: dict[str, list[int]] = {b[2]: [] for b in SIZE_BUCKETS}
    employers: dict[str, int] = {b[2]: 0 for b in SIZE_BUCKETS}
    for (kind, _slug), days in t.perm.items():
        if kind != "employer" or not days:
            continue
        n = len(days)
        label = next(b[2] for b in SIZE_BUCKETS if n >= b[0] and (b[1] is None or n <= b[1]))
        pools[label].extend(days)
        employers[label] += 1
    return [{"label": lab, "min": lo, "max": hi, "employers": employers[lab], **figure(pools[lab])}
            for lo, hi, lab in SIZE_BUCKETS]


def times_doc(t: Tally, w: Windows, today: str) -> dict:
    """Pure: perm_docs[ENTITY_DOC]: for each figure its window, what it was read from, and everyone's figure over it.
    `employers` is an employer page's PERM wait, `files` a firm's or a job's, `pwd` every page's wage request."""
    def span(window: tuple[str, str]) -> dict:
        return {"from": window[0] or None, "through": window[1] or None}
    return {
        "asOf": today, "windowDays": ENTITY_WINDOW_DAYS, "floor": ENTITY_MEDIAN_FLOOR,
        "employers": {**span(w.perm_all), "filesThrough": w.files_end or None, "sweepThrough": t.sweep_through,
                      "everyone": figure(t.everyone["perm"]), "bySize": by_size(t)},
        "files": {**span(w.perm_files), "everyone": figure(t.everyone["perm_files"])},
        "pwd": {**span(w.pwd), "everyone": figure(t.everyone["pwd"])},
    }


def read_entities(db: Database, stored: bool) -> tuple[dict[str, list[str]], dict[str, list[str]], dict]:
    """Every entity page's slug by kind, the job pages by SOC group, and each page's stored figures (empty when the
    columns aren't there yet, `stored` False)."""
    cols = ", ".join(TIME_COLUMNS if stored else ["NULL"] * len(TIME_COLUMNS))
    slugs: dict[str, list[str]] = {k: [] for k in ENTITY_KINDS}
    groups: dict[str, list[str]] = defaultdict(list)
    current: dict[tuple[str, str], tuple] = {}
    for kind in ENTITY_KINDS:
        off = 0
        while True:
            got = query_rows(db, f"SELECT slug, code, {cols} FROM perm_entities WHERE kind = ? "
                                 "ORDER BY rank LIMIT ? OFFSET ?", [kind, ENTITY_PAGE, off])
            for r in got:
                slug = str(r[0])
                slugs[kind].append(slug)
                current[(kind, slug)] = tuple(r[2:])
                group = soc_group(r[1]) if kind == "occupation" else None
                if group:
                    groups[group].append(slug)
            if len(got) < ENTITY_PAGE:
                break
            off += ENTITY_PAGE
    return slugs, dict(groups), current


def read_perm_files(db: Database, start: str, through: str) -> list[list]:
    """DOL's PERM file rows decided in the windows' months, a counted slice at a time on the decision-day index."""
    out: list[list] = []
    for cond, args in counted_slices(db, "perm_cases", "decision_date", start, through):
        out += query_rows(db, "SELECT decision_date, employer_slug, attorney_slug, soc_code, days, status "
                              f"FROM perm_cases WHERE {cond}", args)
    return out


def read_sweep(db: Database, since: str, end: str) -> tuple[list[list], set[int]]:
    """Our sweep's candidate first decisions from `since` to `end`, a day at a time on the stamp index (about a
    thousand a day), on the cases DOL's files don't hold, with the employer page each is filed under; and the bulk
    stamps since `since`. Rows: (changed_at, case_number, filing_date, employer_slug, employer_name)."""
    decided, decided_args = FIRST_DECISION_WHERE
    out: list[list] = []
    day, last = datetime.date.fromisoformat(since), datetime.date.fromisoformat(end)
    while day <= last:
        nxt = day + datetime.timedelta(days=1)
        out += query_rows(db, f"""
            SELECT e.changed_at, e.case_number, r.filing_date, r.employer_slug, r.employer_name
              FROM perm_case_events e JOIN perm_live_recent r ON r.case_number = e.case_number
             WHERE e.changed_at >= ? AND e.changed_at < ? AND {decided}""",
                          [et_midnight_ms(day.isoformat()), et_midnight_ms(nxt.isoformat()), *decided_args])
        day = nxt
    return out, bulk_stamps(db, et_midnight_ms(since))


def read_pwd_files(db: Database, start: str, through: str) -> list[list]:
    """DOL's PERM wage request rows decided in the window's months, a counted slice at a time on the decision-day
    index (`decision_date` is the latest event, never before the first determination, so the slices hold every one)."""
    decided = pwd_decided_sql(db)
    out: list[list] = []
    for cond, args in counted_slices(db, "pwd_cases", "decision_date", start, through):
        out += query_rows(db, f"SELECT employer_slug, attorney_slug, soc_code, received_date, {decided}, case_status "
                              f"FROM pwd_cases WHERE {cond} AND {PWD_COUNTED_SQL}", args)
    return out


def read_page_maps(db: Database, employers: Iterable, firms: Iterable) -> tuple[dict[str, str], dict[str, str]]:
    """Each printed spelling's page: an employer's PERM page (employer_page_map, page kind 'perm'), a firm's page
    (firm_page_map). Read by key, a batch at a time, for the spellings the rows hold."""
    out: tuple[dict[str, str], dict[str, str]] = ({}, {})
    for (table, extra), wanted, found in ((("employer_page_map", " AND page_kind = 'perm'"), employers, out[0]),
                                          (("firm_page_map", ""), firms, out[1])):
        keys = sorted({str(s) for s in wanted if s})
        for i in range(0, len(keys), MAP_BATCH):
            part = keys[i:i + MAP_BATCH]
            for src, page in query_rows(db, f"SELECT source_slug, page_slug FROM {table} "
                                            f"WHERE source_slug IN ({','.join('?' * len(part))}){extra}", part):
                found[str(src)] = str(page)
    return out


def write_times(db: Database, changed: list[tuple]) -> None:
    """The changed rows' TIME_COLUMNS, UPDATE_CHUNK pages to a statement, every value bound."""
    for kind in ENTITY_KINDS:
        rows = [r for r in changed if r[0] == kind]
        for i in range(0, len(rows), UPDATE_CHUNK):
            chunk = rows[i:i + UPDATE_CHUNK]
            sets, args = [], []
            for j, col in enumerate(TIME_COLUMNS):
                sets.append(f"{col} = CASE slug {'WHEN ? THEN ? ' * len(chunk)}END")
                for _k, slug, vals in chunk:
                    args += [slug, vals[j]]
            db.execute(f"UPDATE perm_entities SET {', '.join(sets)} "
                       f"WHERE kind = ? AND slug IN ({','.join('?' * len(chunk))})",
                       [*args, kind, *(slug for _k, slug, _v in chunk)])


def entity_times(db: Database, dry_run: bool = False) -> str:
    """Build and store every entity page's 12-month waits and the everyone figures; returns the run's note."""
    today = et_today()
    perm_end = str(query_rows(db, "SELECT MAX(decision_date) FROM perm_cases")[0][0] or "")[:10]
    pwd_end = str(query_rows(db, "SELECT MAX(decision_date) FROM pwd_cases")[0][0] or "")[:10]
    w = windows_for(today, perm_end or None, pwd_end or None)
    if not dry_run:
        add_missing_columns(db, "perm_entities", TIME_COLUMNS)
    have = {str(r[1]) for r in query_rows(db, "PRAGMA table_info(perm_entities)")}
    entities, occupations, current = read_entities(db, set(TIME_COLUMNS) <= have)

    def ask(sql: str, args: list) -> list[dict]:
        return dicts_of(db.execute(sql, args))
    employers, firms = matcher_for(ask, "employer", log=print), matcher_for(ask, "firm", log=print)

    t = Tally()
    if w.files_end:
        first = min(s for s in (w.perm_all[0], w.perm_files[0]) if s)
        if first <= w.files_end:
            tally_perm_files(t, read_perm_files(db, first, w.files_end), w, occupations, employers, firms)
    sweep, bulk = read_sweep(db, max(f"{LIVE_FROM}-01", w.perm_all[0]), today)
    tally_sweep(t, first_decisions(sweep, bulk), w, employers)
    if w.pwd[0]:
        pwd_rows = read_pwd_files(db, *w.pwd)
        emp_page, firm_page = read_page_maps(db, (r[0] for r in pwd_rows), (r[1] for r in pwd_rows))
        tally_pwd(t, pwd_rows, w, occupations, emp_page, firm_page, employers, firms)

    changed = changed_rows(current, entity_rows(t, entities, employers, firms))
    doc = times_doc(t, w, today)
    print(json.dumps(doc, indent=1))
    if not dry_run:
        write_times(db, changed)
        write_doc(db, ENTITY_DOC, doc)
    shown = {k: sum(1 for s in entities[k] if len(t.perm.get((k, s), ())) >= ENTITY_MEDIAN_FLOOR) for k in ENTITY_KINDS}
    return (f"{ENTITY_DOC}: PERM {doc['employers']['everyone']['n']:,} decided {w.perm_all[0]} to {today} (files through "
            f"{w.files_end}, sweep through {t.sweep_through}), {doc['files']['everyone']['n']:,} in the files' "
            f"{w.perm_files[0]} to {w.perm_files[1]}; wage requests {doc['pwd']['everyone']['n']:,}, {w.pwd[0]} to "
            f"{w.pwd[1]}; a PERM median on {shown['employer']:,} employer, {shown['attorney']:,} firm and "
            f"{shown['occupation']:,} job pages; {t.withheld:,} withheld cases left out; {len(changed):,} rows changed"
            f"{' (dry run)' if dry_run else ''}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--only", choices=["perm", "pwd", "steps", "entity"])
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    db = Database()
    wrote, notes, failed = 0, [], False
    unmeasured = False
    for key, build in (("perm_wait_trend", perm_trend), ("pwd_wait_trend", pwd_trend)):
        if a.only and not key.startswith(a.only):
            continue
        doc = build(db)
        if doc is None:
            unmeasured = True  # both are built from tables that always hold months, so none is a read that failed
            notes.append(f"{key}: read nothing to measure, the stored one stays")
            continue
        print(json.dumps(doc, indent=1))
        if not a.dry_run:
            write_doc(db, key, json.dumps(doc, separators=(",", ":")))
            wrote += 1
        live = sum(1 for m in doc["months"] if m["from"] == "sweep")
        notes.append(f"{key}: {len(doc['months'])} months, {live} from the sweep, files through {doc['filesThrough']}")
    if a.only in (None, "steps"):
        doc = step_waits(db)
        if doc is None:
            unmeasured = True
            notes.append(f"{STEP_WAITS_DOC}: read nothing to measure, the stored one stays")
        else:
            body = json.dumps(doc, separators=(",", ":"))
            if a.dry_run:
                print(body)
            else:
                write_doc(db, STEP_WAITS_DOC, body)
                wrote += 1
            notes.append(f"{STEP_WAITS_DOC}: PERM {len(doc['perm']['filed'])} filing months, wage requests {len(doc['pwd']['filed'])}")
    if a.only in (None, "entity"):
        # The monthly documents above are written whatever happens here; a failure here still ends the run red.
        try:
            notes.append(entity_times(db, a.dry_run))
            wrote += 1
        except Exception as exc:  # noqa: BLE001 - recorded, and the run ends red
            failed = True
            notes.append(f"{ENTITY_DOC} FAILED: {str(exc)[:200]}")
    if not a.dry_run:
        record_run(db, SCRIPT, status="partial" if failed or unmeasured else "ok", rows_written=wrote, note="; ".join(notes))
    print("; ".join(notes))
    return 1 if failed or unmeasured else 0


if __name__ == "__main__":
    sys.exit(main())
