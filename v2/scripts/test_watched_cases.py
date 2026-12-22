#!/usr/bin/env python3
"""Gates for the watched-case check (every 5 minutes on the server). No network: the SQL runs on an
in-memory SQLite with the same table shapes, so the conditional writes are
exercised for real."""
from __future__ import annotations
import pathlib, sqlite3, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from check_watched_cases import due, is_move, plan_changes, plan_date_heals, split_programs
from lib_live_copy import live_copy_sql  # noqa: E402

fails: list[str] = []
def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond: fails.append(msg)

# ---- routing ---------------------------------------------------------------
g = split_programs(["g-100-26001-000001", "G-100-26001-000001", "P-100-26001-000002",
                    "I-200-26001-000003", "X-999-1", "  G-300-26002-000004 "])
check(g["perm"] == ["G-100-26001-000001", "G-300-26002-000004"], "PERM numbers deduped, uppercased, every office code")
check(g["pwd"] == ["P-100-26001-000002"] and g["lca"] == ["I-200-26001-000003"], "PWD and LCA routed by prefix")
check(sum(len(v) for v in g.values()) == 4, "an unknown prefix is dropped, not guessed")

# ---- planning ---------------------------------------------------------------
stored = {"G-100-26001-000001": ["ANALYST REVIEW", "ACME", "Engineer"],
          "G-100-26001-000009": ["ANALYST REVIEW", "ACME", "Engineer"]}
answers = [
    {"caseNumber": "G-100-26001-000001", "caseStatus": "CERTIFIED", "employerName": "ACME", "jobTitle": "Engineer"},
    {"caseNumber": "G-100-26001-000009", "caseStatus": "ANALYST REVIEW"},   # unchanged
    {"caseNumber": "G-100-26001-000009", "caseStatus": ""},                 # blank answer
    {"caseNumber": "G-100-26001-000555", "caseStatus": "CERTIFIED"},        # not stored
]
plan = plan_changes("perm", stored, answers, 1_790_000_000_000)
check(len(plan) == 3 and [is_move(s) for s in plan] == [True, False, False],
      "the case's own move, one guarded INSERT and its live copy's move, for the one case that moved")
check("AND current_status=?" in plan[0]["sql"] and plan[0]["args"][-1] == "ANALYST REVIEW",
      "the UPDATE applies only while the row still holds the status it read")
check("WHERE changes() > 0" in plan[1]["sql"], "the event is inserted only when that UPDATE changed a row")

# ---- the SQL, for real -----------------------------------------------------
def db():
    c = sqlite3.connect(":memory:")
    c.execute("CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, current_status TEXT, is_final INTEGER,"
              " employer_name TEXT, job_title TEXT, source TEXT, fetched_at INTEGER)")
    c.execute("CREATE TABLE perm_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT,"
              " to_status TEXT, to_final INTEGER, source TEXT, PRIMARY KEY (case_number, changed_at))")
    c.execute("INSERT INTO perm_case_status VALUES ('G-100-26001-000001','ANALYST REVIEW',0,'ACME','Engineer','x',0)")
    c.execute("CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, status TEXT, is_final INTEGER, decided_seen TEXT)")
    c.execute("INSERT INTO perm_live_recent VALUES ('G-100-26001-000001','ANALYST REVIEW',0,NULL)")
    return c

def run(c, stmts):
    for s in stmts:
        c.execute(s["sql"], s["args"])

c = db()
run(c, plan)
row = c.execute("SELECT current_status, is_final FROM perm_case_status").fetchone()
ev = c.execute("SELECT from_status, to_status, to_final FROM perm_case_events").fetchall()
check(row == ("CERTIFIED", 1), "the move is written, final flag set")
check(ev == [("ANALYST REVIEW", "CERTIFIED", 1)], "exactly one event for it")
copy = c.execute("SELECT status, is_final, decided_seen FROM perm_live_recent").fetchone()
check(copy == ("CERTIFIED", 1, "2026-09-21"), "the employer page's copy moves with it, dated the Eastern day it was seen")
# An expiry later is no decision: the day the decision was seen stays.
sql, args = live_copy_sql("G-100-26001-000001", "CERTIFIED", "CERTIFIED - EXPIRED", 1, 1_800_000_000_000)
c.execute("UPDATE perm_case_status SET current_status='CERTIFIED - EXPIRED'")
c.execute(sql, args)
check(c.execute("SELECT status, decided_seen FROM perm_live_recent").fetchone() == ("CERTIFIED - EXPIRED", "2026-09-21"),
      "an expiry keeps the decision's day")
# A write that lost to another job's leaves the copy alone: the case holds something else.
c.execute(*live_copy_sql("G-100-26001-000001", "ANALYST REVIEW", "DENIED", 1, 1_800_000_000_000))
check(c.execute("SELECT status FROM perm_live_recent").fetchone() == ("CERTIFIED - EXPIRED",), "the copy only ever says what the case says")

# A sweep got there first: the row already reads CERTIFIED when this runs.
c = db()
c.execute("UPDATE perm_case_status SET current_status='CERTIFIED', is_final=1")
c.execute("INSERT INTO perm_case_events VALUES ('G-100-26001-000001', 1, 'ANALYST REVIEW', 'CERTIFIED', 1, 'sweep')")
run(c, plan)
n = c.execute("SELECT COUNT(*) FROM perm_case_events").fetchone()[0]
check(n == 1, "no second event when a sweep already recorded the move")

# Running the same plan twice (a retried pipeline) is a no-op the second time.
c = db()
run(c, plan); run(c, plan)
check(c.execute("SELECT COUNT(*) FROM perm_case_events").fetchone()[0] == 1, "a replay adds nothing")

# ---- a wage request's move also stamps the day DOL showed it ---------------------
# The wage, LCA and seasonal case pages print `last_checked_at` as "DOL showed this status on". The sweep
# stamps it when a status moves. This check didn't, so a watched wage request DOL issued on Nov 10 2026
# still read September 7, the day the row was first seen.
STAMP = 1_794_345_007_578            # Tue Nov 10 2026, 4:10 PM Eastern
STAMP_ISO = "2026-11-10T21:10:07.578000+00:00"
FIRST_SEEN = "2026-09-07T06:03:59.230915+00:00"
p_stored = {"P-100-26218-150907": ["PENDING DETERMINATION", "ACME", "Analyst"]}
p_answers = [{"caseNumber": "P-100-26218-150907", "caseStatus": "DETERMINATION ISSUED",
              "employerName": "ACME", "jobTitle": "Analyst", "visaType": "PERM"}]
p_plan = plan_changes("pwd", p_stored, p_answers, STAMP)

def flag_db(status="PENDING DETERMINATION", final=0, checked=FIRST_SEEN, fetched=0):
    c = sqlite3.connect(":memory:")
    c.execute("CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, current_status TEXT, is_final INTEGER,"
              " employer_name TEXT, job_title TEXT, visa_type TEXT, last_checked_at TEXT, source TEXT, fetched_at INTEGER)")
    c.execute("CREATE TABLE pwd_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT,"
              " to_status TEXT, to_final INTEGER, source TEXT, PRIMARY KEY (case_number, changed_at))")
    c.execute("INSERT INTO pwd_case_status VALUES ('P-100-26218-150907',?,?,'ACME','Analyst',NULL,?,'x',?)",
              [status, final, checked, fetched])
    return c

c = flag_db()
run(c, p_plan)
row = c.execute("SELECT current_status, is_final, last_checked_at, fetched_at FROM pwd_case_status").fetchone()
check(row[:2] == ("DETERMINATION ISSUED", 1), "a wage request's move is written, final flag set")
check(row[2] == STAMP_ISO and row[3] == STAMP, "and its last_checked_at is the moment of the move, as the sweep writes it")
check("last_checked_at" not in plan[0]["sql"], "PERM's inherited last_checked_at column stays unwritten")
# The probe: the plan as it was (no stamp) leaves the page's date on the first sighting.
c = flag_db()
run(c, [{**s_, "sql": s_["sql"].replace(", last_checked_at=?", ""),
         "args": [a_ for a_ in s_["args"] if a_ != STAMP_ISO]} for s_ in p_plan])
check(c.execute("SELECT last_checked_at FROM pwd_case_status").fetchone()[0] == FIRST_SEEN,
      "PROBE: without the stamp the row keeps its first-seen day, which is what the page showed")

# ---- the rows already written without it ---------------------------------------
# A row is healed only when its last write was a recorded move (an event at exactly fetched_at) and the
# date beside it is older than that write.
rows = [
    ["P-100-26218-150907", FIRST_SEEN, str(STAMP)],              # moved by this check: stale
    ["P-100-26217-000001", STAMP_ISO, str(STAMP)],               # moved by the sweep: already right
    ["P-100-26217-000002", FIRST_SEEN, str(STAMP)],              # fetched_at with no event: not a move
    ["P-100-26217-000003", None, str(STAMP)],                    # never stamped, and it moved
]
events_at = {("P-100-26218-150907", STAMP), ("P-100-26217-000001", STAMP), ("P-100-26217-000003", STAMP)}
heals = plan_date_heals("pwd", rows, events_at)
check([h["case"] for h in heals] == ["P-100-26218-150907", "P-100-26217-000003"],
      "heals the rows this check moved, and no row whose last write wasn't a move")
check(all("AND fetched_at=?" in h["sql"] and "last_checked_at IS ?" in h["sql"] for h in heals),
      "each heal applies only while the row still holds what was read")
c = flag_db("DETERMINATION ISSUED", 1, FIRST_SEEN, STAMP)
run(c, heals[:1]); run(c, heals[:1])
check(c.execute("SELECT last_checked_at FROM pwd_case_status").fetchone()[0] == STAMP_ISO,
      "a healed row reads the day of its move, and a replay changes nothing")
c = flag_db("DETERMINATION ISSUED", 1, "2026-11-12T10:00:00+00:00", STAMP + 5)
run(c, heals[:1])
check(c.execute("SELECT last_checked_at FROM pwd_case_status").fetchone()[0] == "2026-11-12T10:00:00+00:00",
      "a row written again since it was read is left alone")
check(plan_date_heals("perm", rows, events_at) == [], "PERM rows are never healed: that column isn't theirs")

# ---- cadence -------------------------------------------------------------------
import datetime as _dt
from zoneinfo import ZoneInfo as _Z
def et(y, m, d, h, mi):
    return _dt.datetime(y, m, d, h, mi, tzinfo=_Z("America/New_York")).astimezone(_dt.timezone.utc)
check(due(et(2026, 10, 7, 10, 17)), "a weekday morning: every run")
check(due(et(2026, 10, 7, 20, 59)) and not due(et(2026, 10, 7, 21, 7)), "the weekday window closes at 9 PM Eastern")
check(due(et(2026, 10, 7, 6, 2)) and not due(et(2026, 10, 7, 6, 50)), "before 7 AM: the half-hour runs only")
check(due(et(2026, 10, 10, 12, 31)) and not due(et(2026, 10, 10, 12, 17)), "a Saturday: the half-hour runs only")
check(due(et(2026, 11, 2, 7, 10)), "Eastern time after the clocks change (Nov 2 2026 is a Monday)")

# ---- the list kept for the scorecard (Oct 8 2026) ----------------------------
import check_watched_cases as _w
_store: dict = {}
_w.read_doc = lambda db, key: _store.get(key)
_w.write_doc = lambda db, key, doc: _store.__setitem__(key, doc)
check(_w.keep_watched_list(None, ["g-100-26001-000001 ", "P-100-26001-000002"]), "the first list is kept")
check(_store["watched_cases"]["caseNumbers"] == ["G-100-26001-000001", "P-100-26001-000002"],
      "case numbers only, trimmed, uppercased, sorted")
check(not _w.keep_watched_list(None, ["P-100-26001-000002", "G-100-26001-000001"]), "the same set in another order is not rewritten")
check(_w.keep_watched_list(None, ["G-100-26001-000001"]), "a changed set is rewritten")
check("@" not in str(_store), "no address is ever in it")

# ---- what a failed check records (Oct 10 2026) --------------------------------
import json as _json, tempfile as _tf
_runs: list = []
_w.Database = lambda: None
_w.record_run = lambda db, script, **kw: _runs.append(kw) or True
_list = _tf.NamedTemporaryFile("w", suffix=".json", delete=False)
_json.dump({"caseNumbers": ["G-100-26001-000001"]}, _list); _list.close()
def _main_with(fn):
    _runs.clear()
    _w.check = fn
    old = sys.argv
    sys.argv = ["check_watched_cases.py", _list.name]
    try:
        return _w.main()
    finally:
        sys.argv = old
def _refused(*_a):
    raise RuntimeError("HTTP 403")
_main_with(_refused)
check(_runs and _runs[0]["status"] == "partial", "a DOL refusal is recorded as partial, not ok")
def _bug(*_a):
    raise KeyError("caseStatus")
try:
    _main_with(_bug)
    check(False, "a defect in the check propagates instead of being recorded")
except KeyError:
    check(True, "a defect in the check propagates instead of being recorded")
_main_with(lambda db, program, nums, dry: {"program": program, "watched": len(nums), "moved": 0, "applied": 0, "inserted": 0})
check(_runs and _runs[0]["status"] == "ok", "a clean check is ok")

# ---- a move another job recorded still asks for the alerts (Dec 7 2026) -------------------------------
# The DOL sweep of active cases starts on the same minute as this check. On Dec 2 it wrote a watched
# certification at 2:15:01 PM, this check then found nothing left to write and asked for no alerts, and the
# email waited three hours. The ask now follows every move recorded since the last run, whoever wrote it.
_ev = sqlite3.connect(":memory:")
for _t in ("perm_case_events", "pwd_case_events", "lca_case_events"):
    _ev.execute(f"CREATE TABLE {_t} (case_number TEXT, changed_at INTEGER, PRIMARY KEY (case_number, changed_at))")
_ev.execute("INSERT INTO perm_case_events VALUES ('G-100-26001-000001', 1000), ('G-100-26001-000002', 5000),"
            " ('G-100-26001-000777', 9000)")
_ev.execute("INSERT INTO pwd_case_events VALUES ('P-100-26001-000002', 6000)")
_real_rows = _w.query_rows
_w.query_rows = lambda db, sql, args: db.execute(sql, args).fetchall()
_groups = split_programs(["G-100-26001-000001", "G-100-26001-000002", "P-100-26001-000002"])
check(_w.moved_since(_ev, _groups, 2000) == 2, "moves after the last run, in every program, watched cases only")
check(_w.moved_since(_ev, _groups, 6000) == 0, "nothing after the last run asks nothing")
_w.query_rows = _real_rows

_asks: list = []
_docs: dict = {}
_w.convex_call = lambda path, method="GET": _asks.append((path, method)) or {}
_w.read_doc = lambda db, key: _docs.get(key)
_w.write_doc = lambda db, key, doc, computed_at=None: _docs.__setitem__(key, doc)
def _sweep_run(moved_elsewhere: int):
    _asks.clear()
    _w.check = lambda db, program, nums, dry: {"program": program, "watched": len(nums), "moved": 0, "applied": 0,
                                               "inserted": 0}
    _w.moved_since = lambda db, groups, since: moved_elsewhere
    old = sys.argv
    sys.argv = ["check_watched_cases.py", _list.name, "--sweep"]
    try:
        return _w.main()
    finally:
        sys.argv = old
_sweep_run(1)
check(_asks == [("/watched-cases/sweep", "POST")], "a move another job wrote asks for the alerts")
check(isinstance((_docs.get(_w.ASKED_DOC) or {}).get("through"), int), "the run's start is kept for the next run")
_sweep_run(0)
check(_asks == [], "no move anywhere asks nothing")

# ---- each watched page against its newest move ---------------------------------
_newest = {"P-1": (1_700_000_000_000, "DETERMINATION ISSUED"), "G-1": (1_700_000_000_000, "CERTIFIED")}
_moved = _w.iso_of(1_700_000_000_000)
_older = _w.iso_of(1_690_000_000_000)
check(_w.page_mismatches("pwd", [["P-1", "Determination Issued", _moved], ["P-9", "IN PROCESS", _older]], _newest) == [],
      "a row that says its newest move, on its day, agrees, and a case with no move is left alone")
check(_w.page_mismatches("pwd", [["P-1", "DETERMINATION ISSUED", _older]], _newest) == [("P-1", "day")],
      "a day older than the move it shows is caught")
check(_w.page_mismatches("perm", [["G-1", "ANALYST REVIEW", None]], _newest) == [("G-1", "status")],
      "a page still on the status before its newest move is caught")
check(_w.page_mismatches("perm", [["G-1", "CERTIFIED", None]], _newest) == [], "a PERM row's own day isn't compared")

print(f"\n{len(fails)} failure(s)")
sys.exit(1 if fails else 0)
