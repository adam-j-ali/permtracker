#!/usr/bin/env python3
"""Contract tests for the direct DOL case-status ingest.

    python3 scripts/test_case_status_direct.py

No network. Every test that would call DOL substitutes a fake `lookup`, so
this is safe to run in CI and cannot add load to a government host.

Each case here is a defect that actually happened or would have shipped
silently, which is the bar for a test in this file.
"""
from __future__ import annotations

import datetime
import importlib.util
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("csd", HERE / "ingest_case_status_direct.py")
csd = importlib.util.module_from_spec(spec)
assert spec.loader
spec.loader.exec_module(csd)

failures: list[str] = []


def check(label: str, cond: bool, detail: str = "") -> None:
    print(f"  {'PASS' if cond else 'FAIL'}  {label}{'' if cond else f': {detail}'}")
    if not cond:
        failures.append(label)


def main() -> int:
    # --- the batch ceiling ------------------------------------------------
    # 50 is not a style choice. Asking for 100 or 200 returns 200 OK with
    # exactly 50 records and NO error, so a larger BATCH silently drops three
    # quarters of every request and the run reports success.
    check("BATCH is the measured ceiling of 50", csd.BATCH == 50, str(csd.BATCH))

    # --- the newest check's time ------------------------------------------
    # The daytime pass rewrites the decisions every 15 minutes, while the pages printed the last complete read's
    # time under them: "checked 10:55 AM" over figures from 12:45 PM (Nov 20 2026). Each pass stores its own finish.
    d = csd.latest_check_doc("active", 18025, 17990, 1795196000000)
    check("a pass that checked cases stores its finish time and its counts",
          d == {"mode": "active", "asked": 18025, "checked": 17990, "finishedAt": 1795196000000}, str(d))
    check("a pass that checked nothing stores nothing", csd.latest_check_doc("active", 18025, 0, 1) is None)

    class _Db:
        def __init__(self, fail: bool = False):
            self.rows: list = []
            self.fail = fail

        def execute(self, sql, args=None, **_):
            if self.fail:
                raise RuntimeError("database refused")
            self.rows.append((sql, args))

    db = _Db()
    csd.write_latest_check(db, "full", asked=430000, checked=429000)
    check("the stamp is one perm_docs row under latest_check, dated by the pass's own finish",
          len(db.rows) == 1 and db.rows[0][1][0] == "latest_check"
          and db.rows[0][1][2] == csd.json.loads(db.rows[0][1][1])["finishedAt"], str(db.rows))
    try:
        csd.write_latest_check(_Db(fail=True), "active", asked=10, checked=10)
        survived = True
    except Exception:  # noqa: BLE001
        survived = False
    check("a refused stamp write never fails the pass that earned it", survived)

    # --- the run row's status -------------------------------------------------
    # A sweep with cases to check that checked none used to return 0 with no run
    # row at all, so the health check heard of it days later through freshness.
    st = csd.sweep_run_status
    check("cases to check and none answered is a failed run",
          st(todo=93_000, checked=0, truncated=False, tail_failed=0) == "failed")
    check("a sweep DOL stopped answering part way is partial",
          st(todo=93_000, checked=40_000, truncated=True, tail_failed=0) == "partial")
    check("a sweep whose doc writes failed is partial",
          st(todo=93_000, checked=93_000, truncated=False, tail_failed=1) == "partial")
    check("a clean sweep is ok, and so is one with nothing to check",
          st(todo=93_000, checked=93_000, truncated=False, tail_failed=0) == "ok"
          and st(todo=0, checked=0, truncated=False, tail_failed=0) == "ok")

    # --- finality ---------------------------------------------------------
    # is_final is derived here rather than taken from anyone else. If
    # CERTIFIED - EXPIRED were missing from the set, an expired certification
    # would be re-swept forever as if still pending.
    for st in ("CERTIFIED", "CERTIFIED - EXPIRED", "DENIED", "WITHDRAWN"):
        check(f"{st!r} counts as final", st in csd.FINAL_STATUSES)
    for st in ("ANALYST REVIEW", "RFI ISSUED", "APPLICATION ON HOLD",
               "RECONSIDERATION APPEALS", "BALCA APPEALS"):
        check(f"{st!r} does NOT count as final", st not in csd.FINAL_STATUSES)

    # --- politeness -------------------------------------------------------
    check("paces requests", csd.PACE_S >= 0.2, str(csd.PACE_S))
    check("provenance names DOL, not a mirror",
          "flag.dol.gov" in csd.SOURCE and "mirror" not in csd.SOURCE.lower())

    # --- retry ------------------------------------------------------------
    # A single transient failure silently skips FIFTY cases, and the caller
    # only counts CONSECUTIVE failures, so one blip mid-sweep would leave a
    # 50-case hole nothing reports.
    calls = {"n": 0}
    real = csd.lookup

    def flaky(nums):
        calls["n"] += 1
        if calls["n"] < 3:
            raise RuntimeError("HTTP 503")
        return [{"caseNumber": n, "caseStatus": "CERTIFIED"} for n in nums]

    csd.lookup = flaky
    csd.time.sleep = lambda *_: None          # do not actually back off in a test
    try:
        got = csd.lookup_with_retry(["G-1"], attempts=4)
        check("retries a failing batch and succeeds", len(got) == 1 and calls["n"] == 3,
              f"calls={calls['n']}")
    except Exception as exc:  # noqa: BLE001
        check("retries a failing batch and succeeds", False, str(exc))

    calls["n"] = 0

    def always_fails(_nums):
        calls["n"] += 1
        raise RuntimeError("HTTP 503")

    csd.lookup = always_fails
    try:
        csd.lookup_with_retry(["G-1"], attempts=3)
        check("gives up after the last attempt", False, "did not raise")
    except RuntimeError:
        check("gives up after the last attempt", calls["n"] == 3, f"calls={calls['n']}")
    csd.lookup = real

    # --- the flush: conditional, counted, cleared -------------------------
    # flush() is called mid-run, so it must CLEAR what it wrote or the next
    # flush re-sends everything and the totals double. It writes from the status
    # the run READ: the 5-minute watched-case check can record the same move in
    # between, and the sweep must not record it again (Nov 4 2026).
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(["CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, current_status TEXT, is_final INTEGER, "
               "employer_name TEXT, job_title TEXT, source TEXT, fetched_at INTEGER)",
               "CREATE TABLE perm_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, "
               "to_status TEXT, to_final INTEGER, source TEXT, PRIMARY KEY (case_number, changed_at))",
               "CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, status TEXT, is_final INTEGER, decided_seen TEXT)"])
    for i in range(5):
        db.execute("INSERT INTO perm_live_recent VALUES (?,?,?,?)", [f"G-{i}", "A", 0, None])
        db.execute("INSERT INTO perm_case_status VALUES (?,?,?,?,?,?,?)", [f"G-{i}", "A", 0, "E", "J", "s", 0])
    # The watched check got to G-1 first: it's already B, with its own event.
    db.execute("UPDATE perm_case_status SET current_status = 'B' WHERE case_number = 'G-1'")
    db.execute("INSERT INTO perm_case_events VALUES ('G-1', 5, 'A', 'B', 0, 'watched')")
    csd.written["u"] = csd.written["e"] = 0
    ups = [["B", 0, "E", "J", "src", 9, f"G-{i}", "A"] for i in range(5)]
    evs = [[f"G-{i}", 9, "A", "B", 0, "src"] for i in range(3)]
    csd.flush(db, ups, evs)
    check("flush clears its input", ups == [] and evs == [], f"{len(ups)},{len(evs)}")
    check("flush counts what applied: the watched check's case isn't written again",
          csd.written["u"] == 4 and csd.written["e"] == 2, str(csd.written))
    g1 = db.conn.execute("SELECT COUNT(*) FROM perm_case_events WHERE case_number = 'G-1'").fetchone()[0]
    check("a move another writer already recorded gets no second event", g1 == 1, str(g1))
    moved = db.conn.execute("SELECT COUNT(*) FROM perm_case_status WHERE current_status = 'B'").fetchone()[0]
    check("every case ends at DOL's status", moved == 5, str(moved))
    behind = db.conn.execute("SELECT COUNT(*) FROM perm_live_recent WHERE status <> 'B' AND case_number IN ('G-0', 'G-2')").fetchone()[0]
    check("the employer pages' copy moves in the same write", behind == 0, str(behind))
    csd.flush(db, ups, evs)
    check("a second flush of empty lists adds nothing",
          csd.written["u"] == 4 and csd.written["e"] == 2, str(csd.written))

    # A lock (or any failure) between a case's move and its event takes the move back too, so sending it again writes
    # both, once. Each committed alone, the move stayed, the event was never written and its alert was lost.
    def one(case: str) -> tuple:
        return (db.conn.execute("SELECT current_status FROM perm_case_status WHERE case_number = ?", [case]).fetchone()[0],
                db.conn.execute("SELECT COUNT(*) FROM perm_case_events WHERE case_number = ?", [case]).fetchone()[0],
                db.conn.execute("SELECT status FROM perm_live_recent WHERE case_number = ?", [case]).fetchone()[0])
    db.script(["UPDATE perm_case_status SET current_status = 'A' WHERE case_number IN ('G-3', 'G-4')",
               "CREATE TRIGGER no_event BEFORE INSERT ON perm_case_events WHEN NEW.case_number = 'G-4' "
               "BEGIN SELECT RAISE(FAIL, 'database is locked'); END"])
    ups = [["B", 0, "E", "J", "src", 11, c, "A"] for c in ("G-3", "G-4")]
    evs = [[c, 11, "A", "B", 0, "src"] for c in ("G-3", "G-4")]
    try:
        csd.flush(db, ups, evs)
        refused = False
    except RuntimeError as exc:
        refused = "database is locked" in str(exc)
    check("an event that can't be written stops the flush, with its moves still held", refused and len(ups) == len(evs) == 2)
    check("and no move in that request is kept without its event", (one("G-3"), one("G-4")) == (("A", 0, "A"),) * 2,
          str((one("G-3"), one("G-4"))))
    db.script(["DROP TRIGGER no_event"])
    csd.flush(db, list(ups), list(evs))
    check("sent again, each move and its event are written", (one("G-3"), one("G-4")) == (("B", 1, "B"),) * 2)
    csd.flush(db, ups, evs)
    check("and once more adds no second event", (one("G-3")[1], one("G-4")[1]) == (1, 1))

    # An update and its event never land in different requests, whatever comes before them.
    from lib_db import run_groups
    class Recorder:
        def __init__(self): self.sizes = []
        def pipeline(self, reqs, **kw):
            steps = reqs[0]["batch"]["steps"]
            self.sizes.append(len(steps) - 3)      # less BEGIN, COMMIT and ROLLBACK
            return {"results": [{"type": "ok", "response": {"result": {"step_results": [{"affected_row_count": 1}] * len(steps)}}}]}
    rec = Recorder()
    one_stmt = {"type": "execute", "stmt": {"sql": "SELECT 1", "args": []}}
    groups = [[one_stmt]] + [[one_stmt, one_stmt] for _ in range(150)]
    out = run_groups(rec, groups, per_request=200)
    # A single and 99 pairs fill 199; the 100th pair would be split at 200, so it starts the next request.
    check("groups are never split across requests", rec.sizes == [199, 102], str(rec.sizes))
    check("each group's counts come back in its own shape", [len(g) for g in out] == [1] + [2] * 150)

    # --- discovery: the pure pieces --------------------------------------
    import datetime as _dt

    check("decode_filing_date reads the YYDDD segment",
          csd.decode_filing_date("G-100-26125-868956") == "2026-05-05",
          str(csd.decode_filing_date("G-100-26125-868956")))
    check("decode_filing_date: day 239 of 2026 is Aug 27",
          csd.decode_filing_date("G-100-26239-197015") == "2026-08-27",
          str(csd.decode_filing_date("G-100-26239-197015")))
    check("decode_filing_date refuses an impossible day-of-year",
          csd.decode_filing_date("G-100-26400-000001") is None,
          str(csd.decode_filing_date("G-100-26400-000001")))
    check("decode_filing_date refuses day 366 of a non-leap year",
          csd.decode_filing_date("G-100-26366-000001") is None,
          str(csd.decode_filing_date("G-100-26366-000001")))
    check("decode_filing_date refuses junk",
          csd.decode_filing_date("banana") is None, "matched junk")

    codes = csd.recent_day_codes(_dt.date(2027, 1, 2), 4)
    check("recent_day_codes crosses the year boundary with real dates",
          codes == ["27002", "27001", "26365", "26364"], str(codes))

    # --- discovery: the serial-major walk -------------------------------
    # A fake DOL answers from a "universe" of issued case numbers, and a fake
    # Turso records every insert and doc write. No network, no sleeps.
    csd.PACE_S = 0

    class WalkDB:
        def __init__(self, rows_by_prefix=None):
            self.docs, self.perm, self.other, self.rows_by_prefix = {}, {}, [], rows_by_prefix or {}
            self.ddl = []
        @staticmethod
        def _res(rows=(), affected=0):
            return {"response": {"result": {"rows": list(rows), "affected_row_count": affected}}}
        def execute(self, sql, args=None):
            args = args or []
            if sql.startswith("SELECT json FROM perm_docs"):
                j = self.docs.get(args[0])
                return self._res([[{"type": "text", "value": j}]] if j else [])
            if "INSERT OR REPLACE INTO perm_docs" in sql:
                self.docs[args[0]] = args[1]; return self._res(affected=1)
            if sql.startswith("SELECT case_number FROM perm_case_status"):
                lo, hi = args[0], args[1]
                hits = sorted((cn for cn in self.rows_by_prefix.get(lo[:6], []) if lo <= cn < hi), reverse=True)
                return self._res([[{"type": "text", "value": cn}] for cn in hits[:50]])
            if "INSERT OR IGNORE INTO perm_case_status" in sql:
                new = args[0] not in self.perm; self.perm[args[0]] = args
                return self._res(affected=1 if new else 0)
            # The other programs' schema, created before the walk's first
            # non-PERM insert (a program added later has no table until then).
            if sql.startswith(("CREATE TABLE IF NOT EXISTS", "CREATE INDEX IF NOT EXISTS")):
                self.ddl.append(sql); return self._res()
            if sql.startswith("PRAGMA table_info"):
                return self._res([[{"type": "integer", "value": "0"}, {"type": "text", "value": "visa_type"}]])
            raise AssertionError("unexpected sql: " + sql[:70])
        def pipeline(self, reqs, **kw):
            stmts = [r for r in reqs if r.get("type") == "execute"]
            for r in stmts:
                self.other.append(r["stmt"]["args"][0]["value"])
            return {"results": [{"response": {"result": {"affected_row_count": 1}}} for _ in stmts]}

    def fake_dol(universe):
        asked_log = []
        def lookup(nums):
            asked_log.append(list(nums))
            return [dict(universe[n], caseNumber=n) for n in nums if n in universe]
        lookup.asked = asked_log
        return lookup

    def perm(cn, status="ANALYST REVIEW"):
        return cn, {"caseStatus": status, "employerName": "Acme", "jobTitle": "Eng", "submittedDate": "2026-08-28"}
    def lca(cn):
        return cn, {"caseStatus": "CERTIFIED", "employerName": "Hooli", "jobTitle": "DS", "visaType": "LCA"}

    T = _dt.date(2026, 8, 30)          # "today" for the walk: day code 26242

    # 1. A day boundary mid-walk is crossed by evidence, and the cursor carries it.
    u = dict([perm(f"G-100-26240-{s:06d}") for s in range(101, 106)]
             + [lca(f"I-200-26240-{s:06d}") for s in range(106, 116)]
             + [perm(f"G-200-26241-{s:06d}") for s in range(116, 126)])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("walk follows a serial run into the next day code",
          r["frontier_after"][0] == "26241" and r["frontier_after"][1] == 125, str(r["frontier_after"]))
    check("walk records both PERM office codes",
          r["inserted"] == 15 and any(k.startswith("G-200-") for k in db.perm), f"{r['inserted']} {list(db.perm)[:2]}")
    check("walk hands LCA hits to the PWD/LCA inserter",
          r["inserted_other"] == 10 and len(db.other) == 10, f"{r['inserted_other']} {len(db.other)}")
    check("walk reaches the edge and reports ok", r["status"] == "ok", r["status"])
    check("every asked serial is six digits wide",
          all(len(n.rsplit("-", 1)[1]) == 6 for batch in look.asked for n in batch), look.asked[0][:3])

    # 1b. H-2A and H-2B share the counter. A season's worth of
    # H-2A job orders filed back to back, 60 serials with no PERM, PWD or LCA
    # among them, must read as cases, not as the edge of DOL's issuance.
    csd._OTHER_SCHEMA_READY = False
    u = dict([(f"H-300-26240-{s:06d}", {"caseStatus": "ACCEPTED - PENDING RECRUITMENT",
               "employerName": "Farm Co", "jobTitle": "Farmworker", "visaType": "H-2A"})
              for s in range(101, 161)] + [perm("G-100-26240-000161")])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("a run of 60 H-2A serials does not stop the walk",
          "G-100-26240-000161" in db.perm and r["frontier_after"][1] == 161, str(r["frontier_after"]))
    check("H-2A hits go to the other programs' inserter",
          r["inserted_other"] == 60 and len(db.other) == 60, f"{r['inserted_other']} {len(db.other)}")
    check("the other programs' tables are created first, once",
          sum(d.startswith("CREATE TABLE IF NOT EXISTS seasonal_case_status ") for d in db.ddl) == 1,
          f"{len(db.ddl)} DDL statements")
    check("every busy-prefix request asks the H-2A, H-2B and H-2B wage prefixes",
          all(any(n.startswith(p) for n in batch) for batch in look.asked
              if batch and csd.prefix_of(batch[0]) not in csd.RARE_PREFIXES
              for p in ("H-300-", "H-400-", "P-400-")), look.asked[0][:12])
    check("a request asks either the busy prefixes or only the rare ones",
          all({csd.prefix_of(n) for n in batch} <= set(csd.WALK_PREFIXES)
              or {csd.prefix_of(n) for n in batch} <= set(csd.RARE_PREFIXES)
              for batch in look.asked), str(look.asked[-1][:6]))

    # 1c. The rare prefixes (H-1B, H-1B1, E-3 and CW-1 wage requests) are not in
    # every request, so a run of them must still not read as DOL's edge: a span
    # the busy prefixes leave unclaimed is asked under the rare ones first.
    u = dict([(f"P-200-26240-{s:06d}", {"caseStatus": "IN PROCESS", "employerName": "Tech Co",
               "jobTitle": "Engineer", "visaType": "H-1B"}) for s in range(101, 161)]
             + [perm("G-100-26240-000161")])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("a run of 60 H-1B wage requests does not stop the walk",
          "G-100-26240-000161" in db.perm and r["frontier_after"][1] == 161, str(r["frontier_after"]))
    check("they are stored with the wage requests",
          r["inserted_other"] == 60, f"{r['inserted_other']}")
    check("the rare prefixes are asked only after the busy ones come back empty",
          all(csd.prefix_of(batch[0]) in csd.WALK_PREFIXES for batch in look.asked[:1]), str(look.asked[0][:3]))

    # 2. A 200-serial stretch that is all LCA/PWD (an overnight lull) does NOT stop it.
    u = dict([lca(f"I-200-26240-{s:06d}") for s in range(101, 301)] + [perm("G-100-26240-000301")])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("an overnight lull of other programs is walked through",
          r["inserted"] == 1 and "G-100-26240-000301" in db.perm and r["frontier_after"][1] == 301,
          f"{r['inserted']} {r['frontier_after']}")

    # 3. Past the edge, two unclaimed spans stop the walk and the frontier stays put.
    u = dict([perm(f"G-100-26240-{s:06d}") for s in range(101, 151)])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("frontier never advances past serials nobody has issued",
          r["frontier_after"] == ("26240", 150) and r["status"] == "ok", str(r["frontier_after"]))
    import json as _json
    check("frontier doc persisted with the final cursor",
          _json.loads(db.docs[csd.FRONTIER_DOC])["serial"] == 150, db.docs.get(csd.FRONTIER_DOC))

    # 3b. A GAP IN THE ISSUED SERIALS IS STEPPED OVER, NOT TREATED AS THE EDGE.
    # The regression this exists for: the empty-span branch used to `continue`
    # without advancing `serial`, so the walk rebuilt the identical span and
    # asked the same numbers twice. That is one range, not two spans, and it
    # could not cross a gap of even one serial. Live, it left the frontier at
    # 26255:231396 for six days with a real case two spans ahead.
    u = dict([perm(f"G-100-26240-{s:06d}") for s in range(101, 106)]
             + [perm(f"G-100-26240-{s:06d}") for s in range(116, 121)])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("walk steps over a 10-serial gap and keeps going",
          r["frontier_after"] == ("26240", 120) and r["inserted"] == 10,
          f"{r['frontier_after']} inserted={r['inserted']}")
    asked_serials = {int(n.rsplit("-", 1)[1]) for b in look.asked for n in b}
    check("the walk actually probed inside the gap rather than re-asking one span",
          {106, 111} <= asked_serials, sorted(asked_serials)[:12])

    # 4. The counter wraps at 1,000,000 inside one day; the walk asks 000000 next.
    u = dict([perm(f"G-100-26161-{s:06d}") for s in (999996, 999997, 999998, 999999, 0, 1, 2, 3)])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=_dt.date(2026, 6, 12), frontier_override=("26161", 999995))
    check("walk wraps at the modulus and picks the furthest serial on the ring",
          r["frontier_after"] == ("26161", 3) and "G-100-26161-000000" in db.perm, str(r["frontier_after"]))

    # 5. With no doc, the frontier initialises from the newest prober/sweep row,
    #    across office codes, so a newer G-200 row wins over the newest G-100.
    db = WalkDB(rows_by_prefix={"G-100-": ["G-100-26240-200246"], "G-200-": ["G-200-26241-200300"]})
    look = fake_dol({})
    r = csd.run_discovery(db, lookup=look, today=T)
    check("frontier initialises from the newest row across office codes",
          r["frontier_before"] == ("26241", 200300), str(r["frontier_before"]))

    # 6. The request cap stops the walk with more to do, and says so.
    #    A stop on our OWN budget is not a failure: it records
    #    `ok` and NAMES the cap, because check_ingest_health.py counts every
    #    `partial` as BROKEN and the catching-up nights are exactly the
    #    productive ones. `capped` is what tells a budget stop from a finish.
    u = dict([perm(f"G-100-26240-{s:06d}") for s in range(101, 400)])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, cap=3, frontier_override=("26240", 100))
    check("a stop on the request cap records ok, not partial",
          r["status"] == "ok" and r["capped"] is True and r["requests"] == 3,
          f"{r['status']} capped={r.get('capped')} {r['requests']}")
    check("and the cap stop names itself in the note",
          csd.CAP_NOTE in r["note"], r["note"])

    # 6b. Reaching the edge of what DOL has issued is ok and NOT capped, so a
    #     reader can tell "finished" from "ran out of budget".
    db = WalkDB(); look = fake_dol(dict([perm("G-100-26240-000101")]))
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100))
    check("reaching the edge is ok and not capped",
          r["status"] == "ok" and r["capped"] is False and r["note"] == "",
          f"{r['status']} capped={r.get('capped')} note={r['note']!r}")

    # 6c. THE TIME BUDGET STOPS THE WALK THE WAY THE CAP DOES. The
    #     walk rides both passes now, and the budget, not the request cap, is
    #     what keeps a slow DOL from pushing the step into `timeout 140m`. A
    #     fake clock ticks once per read; with the deadline at 4, four
    #     requests go out, then the walk stops, records ok, names the budget,
    #     and leaves the frontier on the last confirmed hit.
    ticks = iter(range(10_000))
    u = dict([perm(f"G-100-26240-{s:06d}") for s in range(101, 400)])
    db = WalkDB(); look = fake_dol(u)
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100),
                          deadline=4, clock=lambda: next(ticks))
    check("a stop on the time budget records ok and counts as capped",
          r["status"] == "ok" and r["capped"] is True and r["requests"] == 4,
          f"{r['status']} capped={r.get('capped')} requests={r['requests']}")
    check("the budget stop names the budget, not the request cap",
          csd.BUDGET_NOTE in r["note"] and csd.CAP_NOTE not in r["note"], r["note"])
    check("a budget stop leaves the frontier on the last confirmed hit",
          # Four requests of DISCOVERY_STEP serials each (5 with nine prefixes,
          # 4 with twelve), so the step is read, not typed.
          r["frontier_after"] == ("26240", 100 + 4 * csd.DISCOVERY_STEP)
          and _json.loads(db.docs[csd.FRONTIER_DOC])["serial"] == 100 + 4 * csd.DISCOVERY_STEP,
          str(r["frontier_after"]))
    ticks = iter(range(10_000))
    db = WalkDB(); look = fake_dol(dict([perm("G-100-26240-000101")]))
    r = csd.run_discovery(db, lookup=look, today=T, frontier_override=("26240", 100),
                          deadline=10_000, clock=lambda: next(ticks))
    check("a walk that reaches the edge inside its budget is not capped",
          r["status"] == "ok" and r["capped"] is False and r["note"] == "",
          f"capped={r.get('capped')} note={r['note']!r}")

    # 6d. BOTH PASSES WALK, a --limit test run does not, and each budget fits
    #     inside the workflow timeout it has to stop before. The budgets are
    #     read against the YAML itself so the two cannot drift apart.
    names = [n for n, _ in csd.tail_steps(WalkDB(), discover=True, cap=7, deadline=1.0)]
    check("tail_steps puts the walk first when asked, ahead of the census",
          names[:3] == ["discovery", "filing_dates", "live_census"], str(names[:3]))
    check("the line by filing day is written right after the census",
          names[2:5] == ["live_census", "perm_day_queue", "perm_number_months"], str(names[2:5]))

    # --- the filing date is DOL's submitted day -----------------------------
    qd = csd.queue_date if hasattr(csd, "queue_date") else None
    check("a case is dated by DOL's submitted time, as an Eastern day",
          qd is not None and qd("G-300-26138-923577", "2025-11-03T05:00:00") == "2025-11-03"
          and qd("G-300-26231-177999", "2026-08-19T01:53:42") == "2026-08-18")
    shared = json.loads((pathlib.Path(__file__).resolve().parent / "data" / "filing_day_cases.json").read_text())["cases"]
    for c in shared:
        got_day = qd(c["number"], c["submitted"], c["file"])
        check(f"filing day: {c['why']}", got_day == c["day"], str(got_day))
    check("with no usable submitted date, the number's own day",
          qd is not None and qd("G-100-26240-000101", None) == "2026-08-28"
          and qd("G-100-26240-000101", "not a date") == "2026-08-28"
          and qd("G-100-26240-000101", "2026-02-30T00:00:00") == "2026-08-28")
    import sqlite3

    from lib_db import Database
    from lib_local_db import run_pipeline

    class LiteDB(Database):
        def __init__(self):
            self.c = sqlite3.connect(":memory:", isolation_level=None)
            self.c.execute("CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, submitted_date TEXT)")
            self.c.execute("CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY, received_date TEXT)")
            self.c.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
        def pipeline(self, requests, **_kw):
            return run_pipeline(self.c, requests)
    lite = LiteDB()
    lite.c.executemany("INSERT INTO perm_case_status VALUES (?,?,?)", [
        ("G-300-25305-355744", "2025-10-31", "2025-11-01T16:58:41"),   # mirror-seeded, a day off
        ("G-300-26138-923577", "2026-05-18", "2025-11-03T05:00:00"),   # re-entered by DOL
        ("G-100-26240-000101", "2026-08-28", "2026-08-28T10:00:00"),   # already right
        ("G-100-26240-000102", "2026-08-28", None),                    # DOL gave no date
        ("G-100-26240-000103", "2026-08-28", "garbage"),
        ("G-100-26240-000104", None, "2026-08-28T09:00:00"),
        ("G-100-25274-350755", "2025-10-01", "2025-10-01T00:02:03"),   # 8:02 PM Eastern the day before
        ("G-100-25274-350756", "2025-10-01", "2025-10-01T00:02:09"),   # the same evening, but DOL's file keeps the day
        ("G-100-25274-350757", "2025-09-30", "2025-10-01T00:02:11"),   # already on its Eastern day
        ("G-300-26138-923578", "2025-11-03", "2025-11-03T05:00:00"),   # re-entered; the file's later day is not taken
        ("G-100-26191-000101", "2026-07-10", "2026-07-10T04:30:00"),   # half past midnight Eastern, in summer
        ("G-100-26010-000101", "2026-01-10", "2026-01-10T04:30:00"),   # half past 11 PM Eastern, in winter
    ])
    lite.c.executemany("INSERT INTO perm_cases VALUES (?,?)", [
        ("G-100-25274-350756", "2025-10-01"), ("G-300-26138-923578", "2026-05-18"), ("G-100-26240-000102", "2026-08-27")])
    moved = csd.heal_filing_dates(lite)
    got = dict(lite.c.execute("SELECT case_number, filing_date FROM perm_case_status").fetchall())
    check("the heal moves exactly the rows whose day differs from DOL's",
          moved == 6 and got["G-300-25305-355744"] == "2025-11-01" and got["G-300-26138-923577"] == "2025-11-03"
          and got["G-100-26240-000102"] == "2026-08-27" and got["G-100-26240-000103"] == "2026-08-28"
          and got["G-100-26240-000104"] == "2026-08-28", f"moved={moved} {got}")
    check("an evening filing moves to its Eastern day, unless DOL's file keeps the printed one",
          got["G-100-25274-350755"] == "2025-09-30" and got["G-100-25274-350756"] == "2025-10-01"
          and got["G-100-25274-350757"] == "2025-09-30" and got["G-300-26138-923578"] == "2025-11-03"
          and got["G-100-26191-000101"] == "2026-07-10" and got["G-100-26010-000101"] == "2026-01-09", str(got))
    check("a second heal writes nothing", csd.heal_filing_dates(lite) == 0)
    # DOL's file arrives later and keeps the printed day: the evening row goes back to it, once.
    lite.c.execute("INSERT INTO perm_cases VALUES ('G-100-25274-350757', '2025-10-01')")
    check("a file that arrives later is followed", csd.heal_filing_dates(lite) == 1 and csd.heal_filing_dates(lite) == 0)
    import backfill_filing_days as bf
    lite.c.execute("INSERT INTO perm_case_status VALUES ('G-100-23170-000101', '2023-06-19', '2023-06-19T00:00:00')")
    lite.c.execute("INSERT INTO perm_cases VALUES ('G-100-23170-000101', '2023-06-18')")
    moves, held = bf.read_moves(lite, size=3)
    check("the backfill reads every row in slices and finds the date-only row the file dates a day before",
          moves == [("G-100-23170-000101", "2023-06-19", "2023-06-18")] and sum(held.values()) == 13, f"{moves} {held}")
    check("the backfill's month table counts the rows that change and each month's net",
          bf.month_table([("a", "2025-10-01", "2025-09-30"), ("b", "2025-10-02", "2025-10-01"), ("c", None, "2025-10-05")],
                         {"2025-09": 5, "2025-10": 7}) == [("2025-09", 5, 0, 1), ("2025-10", 7, 2, 0)])
    shim = SqliteTurso()
    shim.script(["CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, submitted_date TEXT)",
                 "CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY, received_date TEXT)",
                 *(f"INSERT INTO perm_case_status VALUES ('G-100-26275-00010{i}', '2026-10-0{2 + i % 2}', '2026-10-0{2 + i % 2}T01:30:00Z')"
                   for i in range(4))])
    todo, _held = bf.read_moves(shim)
    hours = iter([True, False])
    first = bf.write_by_day(shim, todo, "perm_case_status", go=lambda: next(hours))
    rest, _held = bf.read_moves(shim)
    check("a backfill stopped at its hour leaves whole filing days done and the rest as they were",
          len(todo) == 4 and first == 2 and {old for _cn, old, _new in rest} == {"2026-10-03"}, f"{todo} {first} {rest}")
    check("run again it writes the rest, and the two runs write what the first dry run counted",
          first + bf.write_by_day(shim, rest, "perm_case_status", go=lambda: True) == len(todo) and not bf.read_moves(shim)[0])
    check("its hours are 1 to 5 AM Eastern", [bf.night(datetime.datetime(2026, 12, 25, h)) for h in (0, 1, 4, 5)] == [False, True, True, False])
    csd.write_filing_days(lite, moves)
    check("the heal keeps what the backfill wrote", csd.heal_filing_dates(lite) == 0 and not bf.read_moves(lite)[0])
    csd.write_number_months(lite)
    numbered = json.loads(lite.scalar("SELECT json FROM perm_docs WHERE key = 'perm_number_months'"))["moved"]
    check("the months a number and its filing day disagree on are counted",
          numbered == [["2025-10", "2025-09", 1], ["2026-05", "2025-11", 2]], str(numbered))
    real_max = csd.FILING_DATE_HEAL_MAX
    csd.FILING_DATE_HEAL_MAX = 0
    lite.c.execute("UPDATE perm_case_status SET filing_date = '2020-01-01' WHERE case_number = 'G-100-26240-000101'")
    try:
        csd.heal_filing_dates(lite)
        refused = False
    except RuntimeError:
        refused = True
    finally:
        csd.FILING_DATE_HEAL_MAX = real_max
    check("too many dates moving at once is refused and nothing written",
          refused and lite.scalar("SELECT filing_date FROM perm_case_status WHERE case_number = 'G-100-26240-000101'") == "2020-01-01")
    dq = csd.perm_day_queue_doc([("2026-01-02", 3), ("2026-01-01", "2"), (None, 9), ("", 4), ("2026-01-03", 0)],
                                "2026-10-27")
    check("the day queue keeps filing days in order, drops blank days and empty counts",
          dq["byDay"] == [["2026-01-01", 2], ["2026-01-02", 3]] and dq["inLine"] == 5
          and dq["status"] == "ANALYST REVIEW", str(dq))
    check("a run that is not a real pass does not walk",
          "discovery" not in [n for n, _ in csd.tail_steps(WalkDB(), discover=False)])
    check("the nightly prune runs last, and only when asked (the full pass)",
          [n for n, _ in csd.tail_steps(WalkDB(), discover=False, housekeeping=True)][-1] == "housekeeping"
          and "housekeeping" not in [n for n, _ in csd.tail_steps(WalkDB(), discover=False)])
    seen: dict = {}
    real_dar = csd.discover_and_record
    csd.discover_and_record = lambda _db, **kw: seen.update(kw) or {}
    try:
        dict(csd.tail_steps(WalkDB(), discover=True, cap=7, deadline=1.0))["discovery"]()
    finally:
        csd.discover_and_record = real_dar
    check("the walk step carries the pass's cap and deadline",
          seen == {"cap": 7, "deadline": 1.0}, str(seen))

    # --docs: after a deploy, the stored documents rebuilt from the tables alone. A release that changes how a
    # document is built would otherwise print the old figures under the new words until the next sweep
    # (Nov 10 2026: a corrected count stayed wrong on a live page for three hours).
    real_tail, real_lcs, real_rr = csd.tail_steps, csd.last_complete_sweep, csd.record_run
    walked: list[bool] = []
    days: list[str] = []
    rows: list[dict] = []

    def boom() -> None:
        raise RuntimeError("the census read failed")

    csd.tail_steps = lambda _db, *, discover, **_kw: walked.append(discover) or [
        ("one", lambda: days.append(csd.as_of_day())), ("two", boom), ("three", lambda: days.append(csd.as_of_day()))]
    csd.last_complete_sweep = lambda _db, _program, modes=None: {"finished_on": "2026-11-09", "mode": "pending"}
    csd.record_run = lambda _db, script, **kw: rows.append({"script": script, **kw})
    try:
        failed_docs = csd.rebuild_docs(WalkDB())
        check("a documents-only rebuild never walks for new filings", walked == [False], str(walked))
        check("its documents keep the day of the last complete sweep, since that's when DOL was read",
              days == ["2026-11-09", "2026-11-09"], str(days))
        check("one document failing is returned and recorded as partial, and the ones after it still ran",
              [k for k, _ in failed_docs] == ["two"] and len(rows) == 1
              and rows[0]["script"] == "ingest_case_status_direct.py --docs" and rows[0]["status"] == "partial"
              and "failed: two" in rows[0]["note"] and "no DOL request" in rows[0]["note"], str(rows))
        check("the day is today's again once the rebuild ends, so a sweep after it stamps its own",
              csd.as_of_day() == csd.et_today())
        csd.tail_steps = lambda _db, *, discover, **_kw: [("one", lambda: days.append(csd.as_of_day()))]
        csd.last_complete_sweep = lambda _db, _program, modes=None: None
        clean = csd.rebuild_docs(WalkDB())
        check("with no complete sweep on record the documents are dated today, and a clean run records ok",
              clean == [] and days[-1] == csd.et_today() and rows[-1]["status"] == "ok", str(rows[-1]))
    finally:
        csd.tail_steps, csd.last_complete_sweep, csd.record_run = real_tail, real_lcs, real_rr
    src_text = pathlib.Path(csd.__file__).read_text()
    check("no document stamps today's date itself: each asks as_of_day",
          '"asOf": et_today()' not in src_text and "perm_day_queue_doc(rows, et_today())" not in src_text
          # Eight since Dec 23 2026: perm_number_months joined the daytime pass's month recount of live_census.
          and src_text.count('"asOf": as_of_day()') == 8)
    import pathlib as _pl, re as _re
    wf = (_pl.Path(__file__).resolve().parents[2] / ".github/workflows/case-status-direct.yml").read_text()
    m_pass = _re.search(r'timeout (\d+)m python3 scripts/ingest_case_status_direct.py --"\$MODE"', wf)
    m_disc = _re.search(r"timeout (\d+)m python3 scripts/ingest_case_status_direct.py --discover", wf)
    check("found both step timeouts in the workflow", bool(m_pass and m_disc), "regex found nothing")
    if m_pass and m_disc:
        step, disc = int(m_pass.group(1)), int(m_disc.group(1))
        b = csd.DISCOVERY_BUDGET_MIN
        check("the full and pending walks stop 10+ minutes inside the pass's step timeout",
              step - max(b["full"], b["pending"]) >= 10, f"step {step}m, budgets {b}")
        check("a dispatched --discover run stops before its step timeout",
              0 < disc - b["discover"] <= 10, f"step {disc}m, budget {b['discover']}m")
        sb = csd.SWEEP_BUDGET_MIN
        check("each pass's DOL loop stops before its walk's budget, so the walk keeps some time",
              all(sb[m] < b[m] for m in ("full", "pending")), f"loop {sb}, walk {b}")
        check("each pass's loop leaves the summaries 20+ minutes inside the step timeout",
              all(step - sb[m] >= 20 for m in ("full", "pending")), f"step {step}m, loop {sb}")

    # 6e. A FULL PASS STARTS AT A DIFFERENT SLICE EACH DAY, so one that runs out
    #     of time never leaves the same cases unchecked twice running.
    import datetime as _dt
    cases = [f"G-100-26001-{n:06d}" for n in range(1, 1001)]
    d0 = _dt.date(2026, 10, 28)
    orders = [csd.rotated(cases, d0 + _dt.timedelta(days=k)) for k in range(csd.FULL_PASS_SLICES)]
    check("a rotated pass still asks every case exactly once",
          all(sorted(o) == cases and len(set(o)) == len(cases) for o in orders), "a case dropped or repeated")
    starts = [o[0] for o in orders]
    check("each day of the week starts the pass at a different case",
          len(set(starts)) == csd.FULL_PASS_SLICES, str(starts))
    check("a slice starts on a whole batch, so DOL's requests stay full",
          all(cases.index(st) % csd.BATCH == 0 for st in starts), str([cases.index(st) for st in starts]))
    check("the order inside the pass is kept, wrapping once",
          all(o == cases[cases.index(o[0]):] + cases[:cases.index(o[0])] for o in orders), "order broken")
    check("an empty list and one slice are left alone",
          csd.rotated([], d0) == [] and csd.rotated(cases, d0, slices=1) == cases, "changed")

    # 6f. A FULL PASS THAT STOPPED PARTWAY IS CARRIED ON BY THE NEXT ONE. Dec 23 2026: a locked database ended one at
    #     26,000 of 462,209 cases, and nothing remembered where.
    order = csd.full_pass_order(cases, cases[330], d0)
    check("the next pass starts at the stored place and still asks every case once",
          order == cases[330:] + cases[:330], order[0])
    check("no stored place keeps the day's slice", csd.full_pass_order(cases, None, d0) == csd.rotated(cases, d0))
    check("a place whose case is gone starts at the next one",
          csd.full_pass_order(cases, cases[330] + "x", d0)[0] == cases[331])
    check("a place past the last case wraps to the first", csd.full_pass_order(cases, "Z", d0) == cases)

    import contextlib as _ctx
    import io as _io
    import json as _json

    def full_pass(db, *, dol=None, locked=()):
        """main() --full over the fake database: `dol` answers, and the flushes numbered in `locked` find it locked."""
        asked: list[str] = []
        n = {"flush": 0}
        kept = {k: getattr(csd, k) for k in ("Database", "lookup_with_retry", "tail_steps", "run_groups", "PACE_S",
                                            "record_run", "record_sweep", "stamp_freshness", "ensure_case_tables")}
        sleep, argv = csd.time.sleep, sys.argv

        def answer(nums):
            if dol:
                dol(nums)
            asked.extend(nums)
            return [{"caseNumber": c, "caseStatus": "CERTIFIED"} for c in nums]

        def groups(d, g):
            if g:
                n["flush"] += 1
                if n["flush"] in locked:
                    raise RuntimeError('libsql error: {"message": "database is locked", "code": "SQLITE_BUSY"}')
            return kept["run_groups"](d, g)

        csd.Database, csd.lookup_with_retry, csd.run_groups, csd.PACE_S = (lambda: db), answer, groups, 0
        csd.tail_steps = lambda *a, **k: []
        csd.record_run = csd.record_sweep = lambda *a, **k: True
        csd.stamp_freshness = csd.ensure_case_tables = lambda *a, **k: None
        csd.time.sleep, sys.argv = (lambda s: None), ["x", "--full"]
        out = code = None
        try:
            with _ctx.redirect_stdout(_io.StringIO()):
                code = csd.main()
        except RuntimeError as exc:
            out = exc
        finally:
            for k, v in kept.items():
                setattr(csd, k, v)
            csd.time.sleep, sys.argv = sleep, argv
        row = db.conn.execute("SELECT json FROM perm_docs WHERE key = ?", [csd.FULL_PASS_PLACE]).fetchone()
        return asked, (_json.loads(row[0])["next"] if row else None), code, out

    def pass_db(count):
        d = SqliteTurso()
        d.script(["CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, current_status TEXT, is_final INTEGER, "
                  "employer_name TEXT, job_title TEXT, source TEXT, fetched_at INTEGER, filing_date TEXT)",
                  "CREATE TABLE perm_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, "
                  "to_status TEXT, to_final INTEGER, source TEXT, PRIMARY KEY (case_number, changed_at))",
                  "CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, status TEXT, is_final INTEGER, decided_seen TEXT)",
                  "CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)"])
        d.conn.executemany("INSERT INTO perm_case_status VALUES (?, 'ANALYST REVIEW', 0, 'E', 'J', 's', 0, '2026-01-01')",
                           [(f"G-100-26001-{k:06d}",) for k in range(count)])
        return d

    def at_dol(d):
        return d.conn.execute("SELECT COUNT(*) FROM perm_case_status WHERE current_status = 'CERTIFIED'").fetchone()[0]

    def moves(d):
        return d.conn.execute("SELECT COUNT(*) FROM perm_case_events").fetchone()[0]

    d = pass_db(6000)
    asked, place, code, err = full_pass(d, locked=(1,))
    check("a locked database in the middle of a pass doesn't end it",
          err is None and code == 0 and len(set(asked)) == 6000, f"{code} {err} {len(asked)}")
    check("the moves held through the lock are all written, once each", at_dol(d) == 6000 and moves(d) == 6000,
          f"{at_dol(d)}, {moves(d)}")
    check("a pass that got all the way round leaves no place", place is None, str(place))

    d = pass_db(6000)
    seen = {"n": 0}

    def outage(nums):
        seen["n"] += 1
        if seen["n"] > 60:
            raise RuntimeError("DOL 503")

    asked, place, _code, _err = full_pass(d, dol=outage)
    never = sorted(set(f"G-100-26001-{k:06d}" for k in range(6000)) - set(asked))
    check("a pass DOL stopped answering leaves its place at the first case never answered",
          len(asked) == 3000 and place in never, f"{len(asked)} {place}")
    again, place, _code, _err = full_pass(d)
    check("the next pass asks the cases never answered first, and then the rest",
          set(again[:3000]) == set(never) and len(set(again)) == 6000 and place is None, f"{again[0]} {place}")

    d = pass_db(6000)
    asked, place, _code, err = full_pass(d, locked=(3, 4, 5))
    check("a database still locked when the pass ends fails it, with the place where the writes stopped",
          err is not None and place in asked, f"{err} {place}")

    # 7. DOL going away mid-walk is a failure, never an ok.
    def dying(nums):
        raise RuntimeError("DOL 503")
    db = WalkDB()
    r = csd.run_discovery(db, lookup=dying, today=T, frontier_override=("26240", 100))
    check("a DOL failure reports failed", r["status"] == "failed" and "503" in r["note"], r["status"])

    # 8. --frontier parsing.
    check("parse_frontier accepts YYDDD:SERIAL", csd.parse_frontier("26240:200246") == ("26240", 200246),
          str(csd.parse_frontier("26240:200246")))
    try:
        csd.parse_frontier("nope"); check("parse_frontier rejects junk", False, "accepted")
    except ValueError:
        check("parse_frontier rejects junk", True)

    print(f"\n  {len(failures)} failure(s)")
    # --- the per-employer stage census ------------------------------------
    rows = [
        ("Cognizant", "cognizant", "APPLICATION ON HOLD", 1831),
        ("Cognizant", "cognizant", "ANALYST REVIEW", 1),
        ("COGNIZANT", "cognizant", "RFI ISSUED", 2),          # a spelling, same slug
        ("Tiny LLC", None, "APPLICATION ON HOLD", 2),        # below the floor
        ("Clean Co", "clean-co", "ANALYST REVIEW", 900),
        ("", None, "RFI ISSUED", 3),                          # nameless rows are dropped
    ]
    folded = csd.employer_stage_rows(rows)
    check("employer_stage_rows keys by slug across spellings",
          [r["name"] for r in folded] == ["Cognizant", "Clean Co"], str([r["name"] for r in folded]))
    cog = folded[0]
    check("employer_stage_rows sums pending and review, review excludes analyst review",
          cog["pending"] == 1834 and cog["review"] == 1833, f"{cog['pending']} / {cog['review']}")
    check("employer_stage_rows share is review over pending",
          abs(cog["share"] - 1833 / 1834) < 1e-3, str(cog["share"]))
    check("employer_stage_rows drops employers under the floor",
          all(r["pending"] >= csd.EMPLOYER_STAGES_MIN_PENDING for r in folded), "")
    check("employer_stage_rows orders by review desc then pending",
          folded[-1]["name"] == "Clean Co" and folded[-1]["review"] == 0, "")

    # An appeal carries no slug from the live remainder; it must fold into
    # the employer's slugged row by spelling, never stand as a second row.
    split = csd.employer_stage_rows([
        ("Juniper Networks, Inc.", "juniper-networks-inc", "ANALYST REVIEW", 4),
        ("Juniper Networks, Inc.", None, "RECONSIDERATION APPEALS", 26),
        ("JUNIPER  NETWORKS, INC.", None, "BALCA APPEALS", 1),   # case and spacing
        ("Orphan Appeals LLC", None, "RECONSIDERATION APPEALS", 9),
    ])
    jn = [r for r in split if r["name"].startswith("Juniper")]
    check("employer_stage_rows folds a slug-less spelling into the slugged row",
          len(jn) == 1 and jn[0]["pending"] == 31 and jn[0]["slug"] == "juniper-networks-inc"
          and jn[0]["byStatus"].get("RECONSIDERATION APPEALS") == 26, str(jn))
    check("employer_stage_rows keeps a name-only employer with nothing to fold into",
          any(r["name"] == "Orphan Appeals LLC" and r["slug"] is None for r in split), "")
    check("strip_private removes the spelling sets before the doc is written",
          all("_names" not in r for r in csd.strip_private(split)), "")

    # Employers behind their filing month: cases still in line from months DOL has passed, against what those same
    # months left waiting for everyone.
    month_rows = [
        # (month, name, slug, filed, waiting): January left 10 of 100 waiting, February 20 of 100.
        ("2026-01", "Slow Co", "slow-co", 10, 6),
        ("2026-01", "Everyone else", "else", 90, 4),
        ("2026-02", "SLOW CO", None, 10, 4),                  # a spelling, folded into the slug
        ("2026-02", "Fair Co", "fair-co", 40, 8),             # what February left: no slower than its month
        ("2026-02", "Few LLC", "few-llc", 3, 3),              # three cases say nothing about an employer
        ("2026-02", "Everyone else", "else", 47, 5),
    ]
    behind = csd.behind_month_rows(month_rows)
    check("behind_month_rows lists only the employer slower than its own months",
          [r["slug"] for r in behind["employers"]] == ["slow-co"], str(behind))
    slow = behind["employers"][0]
    check("behind_month_rows counts filed and waiting over every passed month and spelling",
          slow["filed"] == 20 and slow["waiting"] == 10, str(slow))
    check("behind_month_rows expects each month's own share",
          abs(slow["expected"] - (10 * 0.10 + 10 * 0.20)) < 0.06, str(slow))
    check("behind_month_rows totals every case of the months",
          behind["filed"] == 200 and behind["waiting"] == 30, str(behind))

    # Dating a hold: the latest entry per case, the day most cases share, and
    # the cases held before the log counted apart.
    emps = csd.employer_stage_rows([
        ("Adobe Inc.", "adobe-inc", "APPLICATION ON HOLD", 216),
        ("Adobe Inc.", "adobe-inc", "ANALYST REVIEW", 2),
        ("Cognizant", "cognizant", "APPLICATION ON HOLD", 1831),
    ])
    held = ([("Adobe Inc.", "adobe-inc", "2026-09-24", "2026-09-24")] * 215
            + [("Adobe Inc. ", None, None, "2026-09-24")]          # filed Sep 23, first seen held
            + [("Cognizant", "cognizant", None, "2026-08-27")] * 1831)
    csd.annotate_holds(emps, held, "2026-08-27")
    ad = next(r for r in emps if r["slug"] == "adobe-inc")
    cg = next(r for r in emps if r["slug"] == "cognizant")
    check("annotate_holds dates a hold by the entry day most of its cases share",
          ad["holdSince"] == "2026-09-24" and ad["holdSinceCases"] == 215
          and ad["holdUndated"] == 1, str({k: ad.get(k) for k in ("holdSince", "holdSinceCases", "holdUndated")}))
    check("annotate_holds leaves a hold older than the log undated, and says so",
          cg["holdSince"] is None and cg["holdUndated"] == 1831 and cg["holdBeforeLog"] == 1831,
          str({k: cg.get(k) for k in ("holdSince", "holdUndated", "holdBeforeLog")}))
    check("annotate_holds never dates a case first seen after the log as held before it",
          ad["holdBeforeLog"] == 0, str(ad.get("holdBeforeLog")))

    # The feed: bulk moves only, both directions, destination kept apart.
    today = datetime.date(2026, 9, 25)
    ev = ([("Adobe Inc.", "adobe-inc", "2026-09-10", "on", "APPLICATION ON HOLD")] * 201
          + [("Adobe Inc.", "adobe-inc", "2026-09-11", "off", "ANALYST REVIEW")] * 201
          + [("Adobe Inc.", "adobe-inc", "2026-09-24", "on", "APPLICATION ON HOLD")] * 215
          + [("Maplebear Inc.", "maplebear-inc", "2026-09-10", "on", "APPLICATION ON HOLD")] * 14
          + [("Tiny LLC", None, "2026-09-12", "on", "APPLICATION ON HOLD")] * 2
          + [("Old Co", "old-co", "2026-01-02", "on", "APPLICATION ON HOLD")] * 40
          + [("Adobe Inc.", "adobe-inc", "2026-09-20", "off", "CERTIFIED")] * 6)
    moves = csd.hold_moves(ev, today, emps)
    got = [(m["date"], m["name"], m["dir"], m["n"]) for m in moves]
    check("hold_moves keeps employer-wide moves, newest first",
          got[:3] == [("2026-09-24", "Adobe Inc.", "on", 215), ("2026-09-20", "Adobe Inc.", "off", 6),
                      ("2026-09-11", "Adobe Inc.", "off", 201)], str(got[:3]))
    check("hold_moves drops case-level moves and anything older than its window",
          not any(m["name"] in ("Tiny LLC", "Old Co") for m in moves), str(got))
    check("hold_moves keeps a release's destination apart",
          {m["to"] for m in moves if m["dir"] == "off"} == {"ANALYST REVIEW", "CERTIFIED"}, str(moves))

    # Decision batches: big against the employer's own queue, one outcome each.
    everyone = csd.employer_stage_rows([
        ("Big Filer Inc", "big-filer", "ANALYST REVIEW", 3000),
        ("Small Co", "small-co", "ANALYST REVIEW", 40),
        ("Tiny LLC", None, "ANALYST REVIEW", 1),
    ], floor=1, cap=None)
    check("employer_stage_rows with floor=1 keeps every pending employer",
          {r["name"] for r in everyone} == {"Big Filer Inc", "Small Co", "Tiny LLC"},
          str([r["name"] for r in everyone]))
    dev = ([("Big Filer Inc", "big-filer", "2026-09-24", "CERTIFIED")] * 40      # 1.3% of its queue
           + [("Small Co", "small-co", "2026-09-24", "CERTIFIED")] * 12        # 23%
           + [("Small Co", "small-co", "2026-09-24", "WITHDRAWN")] * 11        # 21.6%, apart
           + [("Small Co", "small-co", "2026-09-23", "DENIED")] * 9            # under ten
           + [("Gone Corp", "gone-corp", "2026-09-22", "CERTIFIED")] * 10      # no queue left
           + [("Small Co", "small-co", "2026-06-01", "CERTIFIED")] * 30        # outside the window
           + [("Small Co", "small-co", "2026-09-21", "CERTIFIED - EXPIRED")] * 50)  # a clock, not DOL
    dm = csd.decision_moves(dev, today, everyone)
    got = [(m["date"], m["slug"], m["to"], m["n"]) for m in dm]
    check("decision_moves keeps batches big against the employer's own queue",
          ("2026-09-24", "small-co", "CERTIFIED", 12) in got
          and not any(g[1] == "big-filer" for g in got), str(got))
    check("decision_moves keeps an employer's withdrawals apart from its certifications",
          ("2026-09-24", "small-co", "WITHDRAWN", 11) in got, str(got))
    check("decision_moves drops a day under ten cases",
          not any(g[2] == "DENIED" for g in got), str(got))
    check("decision_moves keeps an employer whose whole queue was decided",
          ("2026-09-22", "gone-corp", "CERTIFIED", 10) in got, str(got))
    check("decision_moves ignores expiry and anything outside its window",
          not any(g[2] == "CERTIFIED - EXPIRED" or g[0] < "2026-07-01" for g in got), str(got))
    check("decision_moves writes no private keys",
          all(not k.startswith("_") for m in dm for k in m), str(dm[:1]))
    # A queue that moves every day is its ordinary pace, not an event.
    steady = csd.employer_stage_rows([("Steady Co", "steady-co", "ANALYST REVIEW", 100)],
                                     floor=1, cap=None)
    flow = [("Steady Co", "steady-co", f"2026-09-{d:02d}", "CERTIFIED")
            for d in range(2, 26) for _ in range(12)]
    burst = flow + [("Steady Co", "steady-co", "2026-09-25", "CERTIFIED")] * 60
    check("decision_moves ignores an employer decided at its steady pace",
          csd.decision_moves(flow, today, steady, "2026-09-01") == [],
          str(csd.decision_moves(flow, today, steady, "2026-09-01")))
    got_b = [(m["date"], m["n"]) for m in csd.decision_moves(burst, today, steady, "2026-09-01")]
    check("decision_moves keeps a day far above the employer's own pace",
          got_b == [("2026-09-25", 72)], str(got_b))

    # THE DAY DOL WORKED. A batch first seen by the 4 AM pass is the evening before's work. The group keeps the day
    # it was recorded (a follow alert remembers a batch by that day) and carries the day DOL worked beside it, for
    # the words. On Nov 11 2026, a federal holiday, the owner's notice read "DOL certified 76 ... Nov 11".
    night = [("Gone Corp", "gone-corp", "2026-09-22", "CERTIFIED", "2026-09-21")] * 10
    m = csd.decision_moves(night, today, everyone)[0]
    check("a batch seen before the morning line keeps its recorded day and names the day DOL worked",
          (m["date"], m["worked"], m["n"]) == ("2026-09-22", ["2026-09-21"], 10), str(m))
    across = night + [("Gone Corp", "gone-corp", "2026-09-22", "CERTIFIED", "2026-09-22")] * 3
    m = csd.decision_moves(across, today, everyone)[0]
    check("a batch seen on both sides of the line is one group naming both days, oldest first",
          (m["date"], m["worked"], m["n"]) == ("2026-09-22", ["2026-09-21", "2026-09-22"], 13), str(m))
    check("an event with no DOL day keeps the recorded day as the day worked",
          all(x["worked"] == [x["date"]] for x in dm), str(dm[:2]))
    held = [("Hold Co", "hold-co", "2026-09-22", "on", csd.HOLD_STATUS, "2026-09-21")] * csd.EMPLOYER_MOVE_MIN
    hm = csd.hold_moves(held, today, [])[0]
    check("a hold move carries the day DOL worked too",
          (hm["date"], hm["worked"]) == ("2026-09-22", ["2026-09-21"]), str(hm))
    src = (HERE / "ingest_case_status_direct.py").read_text()
    check("the builder hands every employer move the DOL day (observed_day), the daily series' own rule",
          src.count("observed_day(int(at))") >= 3, str(src.count("observed_day(int(at))")))

    # EVERY HELD EMPLOYER, NOT ONLY THE CENSUS. The census lists the employers with the most cases outside the queue,
    # five pending at least and a thousand at most, so a small employer with its cases on hold isn't in it. The
    # under-review page answers "is this employer on hold?" for any name: without the rest it would call a held
    # employer "not on hold" for being small.
    all_pending = csd.employer_stage_rows([
        ("Big Hold Inc", "big-hold", csd.HOLD_STATUS, 40),
        ("Listed RFI Co", "listed-rfi", "ANALYST REVIEW", 30),
        ("Listed RFI Co", "listed-rfi", "RFI ISSUED", 3),
        ("Small Held LLC", "small-held", csd.HOLD_STATUS, 2),
        ("Small Held LLC", "small-held", "ANALYST REVIEW", 1),
        ("Small Clean LLC", "small-clean", "ANALYST REVIEW", 3),
        ("Past Cap Corp", "past-cap", csd.HOLD_STATUS, 1),
        ("Past Cap Corp", "past-cap", "ANALYST REVIEW", 20),
        ("Unresolved Spelling", None, csd.HOLD_STATUS, 1),
    ], floor=1, cap=None)
    listed = [r for r in all_pending if r["pending"] >= csd.EMPLOYER_STAGES_MIN_PENDING][:2]
    csd.annotate_holds(all_pending, [("Small Held LLC", "small-held", "2026-10-08", "2026-10-01")] * 2, "2026-08-27")
    extra = csd.held_beyond_census(all_pending, listed)
    check("held_beyond_census lists every held employer the census leaves out, most held first",
          [r["name"] for r in extra] == ["Small Held LLC", "Past Cap Corp", "Unresolved Spelling"],
          str([r["name"] for r in extra]))
    check("held_beyond_census never repeats a census row or lists an employer with nothing on hold",
          not any(r["name"] in ("Big Hold Inc", "Listed RFI Co", "Small Clean LLC") for r in extra), str(extra))
    small = next(r for r in extra if r["slug"] == "small-held")
    check("held_beyond_census keeps the census's own row shape, hold dates included",
          (small["pending"], small["review"], small["byStatus"].get(csd.HOLD_STATUS), small.get("holdSince"))
          == (3, 2, 2, "2026-10-08") and "share" in small, str(small))
    check("held_beyond_census writes no private keys",
          all(not k.startswith("_") for r in extra for k in r), str(extra[:1]))
    # The last certification: the newer of DOL's file and what our check saw, only for an employer with a case on hold.
    class Docs:
        def __init__(self) -> None:
            self.asked: list[tuple[str, list]] = []
    docs = Docs()
    real = csd.query_rows
    def fake(_db, sql, args=None):
        docs.asked.append((sql, list(args or [])))
        return ([("big-hold", "2026-09-09"), ("past-cap", "2026-09-30")] if "perm_cases" in sql
                else [("big-hold", "2026-12-13"), ("past-cap", "2026-09-30")])
    csd.query_rows = fake
    try:
        dated = csd.add_last_certified(docs, all_pending)
    finally:
        csd.query_rows = real
    by = {r["slug"]: r for r in all_pending}
    check("a held employer's last certification is the newer of the file's day and the day we saw, and says which",
          (dated, by["big-hold"].get("lastCertified"), by["big-hold"].get("lastCertifiedSeen"),
           by["past-cap"].get("lastCertified"), "lastCertifiedSeen" in by["past-cap"], "lastCertified" in by["small-held"])
          == (2, "2026-12-13", True, "2026-09-30", False, False), str(by))
    check("only employers with a case on hold are asked about",
          all(a == ["big-hold", "past-cap", "small-held"] for _s, a in docs.asked), str(docs.asked))
    check("the census document carries the held employers it leaves out",
          '"alsoHeld": held_beyond_census(everyone, employers)' in src, "")

    # Eastern dates across daylight time: 11:30 PM EDT and 11:30 PM EST both
    # stay on their own calendar day.
    check("et_date keeps a late-evening EDT event on its own day",
          csd.et_date(1790307000000) == "2026-09-24", csd.et_date(1790307000000))
    check("et_date keeps a late-evening EST event on its own day",
          csd.et_date(1799641800000) == "2027-01-10", csd.et_date(1799641800000))

    # Today, as every stamp and doc dates itself: 11:30 PM EDT is already the
    # next day on the runner's UTC clock, which dated pages a day ahead.
    import lib_db
    real_time = lib_db.time.time
    try:
        lib_db.time.time = lambda: 1790307000.0      # Sep 24 2026, 11:30 PM EDT
        check("et_today is the Eastern day late in the evening, not UTC's tomorrow",
              lib_db.et_today() == "2026-09-24", lib_db.et_today())
    finally:
        lib_db.time.time = real_time

    # The daytime pass's window (Nov 19 2026): where 99 in 100 of the week's decisions were filed, plus three weeks.
    week = ["2026-02-10"] * 3178 + ["2026-03-20"] * 675 + ["2026-01-15"] * 673 + ["2025-12-01"] * 408 \
        + ["2026-04-02"] * 5 + ["2026-10-06"]
    check("one case filed in October doesn't stretch the window past where DOL is deciding",
          csd.active_cutoff(week) == "2026-04-10", str(csd.active_cutoff(week)))
    check("the window reaches three weeks past the edge",
          csd.active_cutoff(["2026-03-01"] * 100) == "2026-03-22", str(csd.active_cutoff(["2026-03-01"] * 100)))
    check("too few decisions to place the window: none, and the four passes cover it",
          csd.active_cutoff(["2026-03-01"] * 49) is None)
    check("a value that isn't a day is passed over, never guessed at",
          csd.active_cutoff(["2026-03-01"] * 50 + [None, "", "March 2026", "2026-13", "2026-02-30"]) == "2026-03-22")
    check("a timestamp after the day still reads as its day",
          csd.active_cutoff(["2026-03-01 00:00:00"] * 60) == "2026-03-22")

    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
