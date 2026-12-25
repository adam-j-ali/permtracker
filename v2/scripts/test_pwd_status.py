#!/usr/bin/env python3
"""The pure parts of the PWD ingest: day codes, serials, batching, finality.

    python3 scripts/test_pwd_status.py
"""
from __future__ import annotations

import datetime
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import ingest_pwd_status_direct as ingest  # noqa: E402
from ingest_pwd_status_direct import (  # noqa: E402
    BATCH, PREFIX, PWD_FINAL, RESUME_QUIET_HOURS, candidate_batches, day_code,
    is_final, resume_decision, serial_of,
)

FAILURES: list[str] = []


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def h2a_application_shares_its_job_orders_serial() -> None:
    """Since October 2026 an H-2A application (H-300) carries its job order's serial (JO-A-300). A serial the job
    order claimed must still be asked under H-300, and every other claim still blocks it (Dec 2 2026)."""
    import ingest_pwd_status_direct as m

    claims = {5: {"JO-A-300-"}, 6: {"H-300-"}, 7: {"P-100-"}, 8: {"JO-A-300-", "P-400-"}}
    check("H-300 is free of its job order's serial, blocked by its own and every other claim",
          m.blocked_for(claims, "H-300-"), {6, 7, 8})
    check("JO-A-300 is free of its application's serial", m.blocked_for(claims, "JO-A-300-"), {5, 7, 8})
    check("any other form is blocked by every claim", m.blocked_for(claims, "P-100-"), {5, 6, 7, 8})

    # One day, serials 1 to 10: a job order already holds serial 3, and DOL answers H-300 for serial 3 only.
    code = "26322"
    asked: list[str] = []

    def lookup(chunk: list[str]) -> list[dict]:
        asked.extend(chunk)
        return [{"caseNumber": n} for n in chunk if n == f"H-300-{code}-000003"]

    saved = (m.lookup_with_retry, m.insert_hits, m.PACE_S, m.log, dict(m._KNOWN_CACHE))
    try:
        m.lookup_with_retry = lookup
        m.insert_hits = lambda db, hits, source: len(hits)
        m.PACE_S = 0
        m.log = lambda *a, **k: None
        m._KNOWN_CACHE.clear()
        m._KNOWN_CACHE[code] = {3: {"JO-A-300-"}}
        _, added, done = m.probe_days(None, {code: [(1, 10)]}, cap=10_000, source="test")
    finally:
        m.lookup_with_retry, m.insert_hits, m.PACE_S, m.log, cache = saved
        m._KNOWN_CACHE.clear()
        m._KNOWN_CACHE.update(cache)
    check("the H-2A application on its job order's serial is asked", f"H-300-{code}-000003" in asked, True)
    check("and found", added[m.PREFIX_TO_PROGRAM["H-300-"]], 1)
    check("the job order's serial isn't asked again under JO-A-300", f"JO-A-300-{code}-000003" in asked, False)
    check("a serial the application then holds isn't asked under a later form", f"P-200-{code}-000003" in asked, False)
    check("the day is done", done, [code])


def h2a_pairs_asks_only_the_job_orders_without_an_application() -> None:
    """--h2a-pairs: for each day, H-300 is asked only on serials a job order holds and no H-2A application does, in
    batches, and what DOL answers is written (Dec 2 2026)."""
    import ingest_pwd_status_direct as m

    code = "26322"
    asked: list[list[str]] = []
    written: list[str] = []

    def lookup(chunk: list[str]) -> list[dict]:
        asked.append(list(chunk))
        return [{"caseNumber": n} for n in chunk if n.endswith("-000001")]

    saved = (m.lookup_with_retry, m.insert_hits, m.PACE_S, m.log, dict(m._KNOWN_CACHE))
    try:
        m.lookup_with_retry = lookup
        m.insert_hits = lambda db, hits, source: written.extend(h["caseNumber"] for h in hits) or len(hits)
        m.PACE_S = 0
        m.log = lambda *a, **k: None
        m._KNOWN_CACHE.clear()
        m._KNOWN_CACHE[code] = {1: {"JO-A-300-"}, 2: {"JO-A-300-", "H-300-"}, 3: {"P-100-"}, 4: {"JO-A-300-"}}
        check("candidates are the job orders' serials with no application",
              m.h2a_pair_candidates(None, code), [f"H-300-{code}-000001", f"H-300-{code}-000004"])
        requests, added = m.h2a_pairs(None, [code], cap=100)
    finally:
        m.lookup_with_retry, m.insert_hits, m.PACE_S, m.log, cache = saved
        m._KNOWN_CACHE.clear()
        m._KNOWN_CACHE.update(cache)
    check("one request for the day's two candidates", (requests, asked), (1, [[f"H-300-{code}-000001", f"H-300-{code}-000004"]]))
    check("the application DOL answered is written", (added, written), (1, [f"H-300-{code}-000001"]))


def sweep_heals_stale_flags() -> None:
    """A row stored before its status joined the final set is fixed by the
    next pass with no event, and a row whose flag already agrees is not
    written at all."""
    import ingest_pwd_status_direct as m

    stored = [  # case, status, employer, title, is_final AS libSQL returns it
        ("P-400-25308-369253", "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION", "A", "t", "0"),
        ("P-400-25325-428824", "BALCA OVERTURNED", "B", "t", "0"),
        ("H-300-26246-000001", "IN PROCESS", "C", "t", "0"),
        ("H-300-26246-000002", "FULL CERTIFICATION", "D", "t", "1"),
        # A rejection stored while NOR ISSUED was still filed as pending.
        ("C-500-26100-000003", "NOR ISSUED", "E", "t", "0"),
        # DOL's file records a decision; its live service still says IN PROCESS.
        ("H-400-25321-412193", "IN PROCESS", "F", "t", "0"),
    ]
    # What the "decided in DOL's file" query returns: only the IN PROCESS row
    # the file holds. An appeal is never in it (its status is not the rule's).
    in_file = [("H-400-25321-412193",)]
    writes: list[dict] = []
    saved = (m.query_rows, m.lookup_with_retry, m.run_groups, m.record_sweep, m.time.sleep)
    try:
        m.query_rows = lambda db, sql, args=None: in_file if "JOIN seasonal_cases" in sql else stored
        m.lookup_with_retry = lambda nums: [
            {"caseNumber": c, "caseStatus": st} for c, st, *_ in stored if c in nums]
        m.run_groups = lambda db, groups, per_request=200: [writes.extend(g) or [1] * len(g) for g in groups]
        m.record_sweep = lambda *a, **k: None
        m.time.sleep = lambda s: None
        m.sweep(None, "seasonal", pending_only=True, limit=None)
    finally:
        m.query_rows, m.lookup_with_retry, m.run_groups, m.record_sweep, m.time.sleep = saved
    sqls = [w["stmt"]["sql"] for w in writes]
    fixed = sorted(w["stmt"]["args"][1]["value"] for w in writes
                   if w["stmt"]["sql"].startswith("UPDATE seasonal_case_status SET is_final"))
    check("every stale row gets its flag fixed, and only those", fixed,
          ["C-500-26100-000003", "H-400-25321-412193", "P-400-25308-369253", "P-400-25325-428824"])
    check("each fix sets the case finished",
          sorted({w["stmt"]["args"][0]["value"] for w in writes}), ["1"])
    check("a heal writes no event (nothing moved)",
          any("seasonal_case_events" in q for q in sqls), False)
    check("rows whose flag agrees are not written", len(writes), 4)
    check("DOL's status word is never rewritten by a heal",
          any("current_status" in q for q in sqls), False)


def active_pass_band() -> None:
    """The daytime pass asks only about the requests DOL is working: in process,
    PERM wage requests, filed up to a week past the newest filing day DOL
    decided in the last week; and it records itself as its own mode."""
    import ingest_pwd_status_direct as m
    from lib_sqlite_shim import SqliteTurso

    db = SqliteTurso()
    db.script([
        "CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, "
        "is_final INTEGER, employer_name TEXT, job_title TEXT, visa_type TEXT, last_checked_at TEXT, source TEXT, "
        "fetched_at INTEGER)",
        "CREATE TABLE pwd_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, to_status TEXT, "
        "to_final INTEGER, source TEXT)",
    ])
    today = datetime.date(2026, 10, 27)
    day_ms = lambda d: int(datetime.datetime.combine(d, datetime.time(5, 40), tzinfo=m.ET).timestamp() * 1000)
    db.conn.executemany("INSERT INTO pwd_case_status (case_number, filing_date, current_status, is_final, "
                        "employer_name, job_title, visa_type) VALUES (?,?,?,?,?,?,?)", [
        ("P-100-26190-000001", "2026-07-17", "DETERMINATION ISSUED", 1, "A", "t", "PERM"),  # decided lately
        ("P-100-26200-000002", "2026-07-19", "IN PROCESS", 0, "B", "t", "PERM"),             # in the band
        ("P-100-26205-000003", "2026-07-24", "IN PROCESS", 0, "C", "t", None),               # a week past: in
        ("P-100-26210-000004", "2026-07-29", "IN PROCESS", 0, "D", "t", "PERM"),             # past the band
        ("P-100-26200-000005", "2026-07-19", "IN PROCESS", 0, "E", "t", "H-1B"),             # not a PERM wage
        ("P-200-26200-000006", "2026-07-19", "IN PROCESS", 0, "F", "t", None),               # another office
        ("P-100-26150-000007", "2026-05-30", "CENTER DIRECTOR REVIEW", 0, "G", "t", "PERM"), # open, not in process
        ("P-100-26201-000009", "2026-07-20", "RFI ISSUED", 0, "I", "t", "PERM"),             # waiting on the employer
        ("P-100-26202-000010", "2026-07-21", "PENDING REDETERMINATION", 0, "J", "t", "PERM"),  # being reconsidered
    ])
    db.conn.executemany("INSERT INTO pwd_case_status (case_number, filing_date, current_status, is_final, "
                        "employer_name, job_title, visa_type) VALUES (?,?,?,?,?,?,?)", [
        ("P-100-26290-000008", "2026-10-17", "WITHDRAWN", 1, "H", "t", "PERM"),  # the employer's act
    ])
    db.conn.executemany("INSERT INTO pwd_case_events VALUES (?,?,?,?,?,?)", [
        ("P-100-26190-000001", day_ms(datetime.date(2026, 10, 26)), "IN PROCESS", "DETERMINATION ISSUED", 1, "x"),
        ("P-100-26290-000008", day_ms(datetime.date(2026, 10, 26)), "IN PROCESS", "WITHDRAWN", 1, "x"),
    ])
    db.conn.commit()
    through = m.active_through(db, today)
    check("the band ends a week past the newest filing day DOL decided", through, "2026-07-24")
    asked: list[str] = []
    recorded: dict = {}
    saved = (m.lookup_with_retry, m.record_sweep, m.time.sleep, m.decided_in_file)
    try:
        m.lookup_with_retry = lambda nums: asked.extend(nums) or [{"caseNumber": c, "caseStatus": "IN PROCESS"} for c in nums]
        m.record_sweep = lambda *a, **k: recorded.update(k)
        m.time.sleep = lambda s: None
        m.decided_in_file = lambda db, program: set()
        m.sweep(db, "pwd", pending_only=True, limit=None, active_through_day=through)
    finally:
        m.lookup_with_retry, m.record_sweep, m.time.sleep, m.decided_in_file = saved
    # DOL moves requests out of RFI and redetermination during the day too (24 July ones on Nov 23 2026); a pass that
    # asked only the in-process ones left them stale until the next morning.
    check("it asks every open PERM wage request in the band, RFI and redetermination included", sorted(asked),
          ["P-100-26150-000007", "P-100-26200-000002", "P-100-26201-000009", "P-100-26202-000010",
           "P-100-26205-000003"])
    check("it records itself as the active mode, never a check of every case",
          (recorded.get("mode"), recorded.get("complete")), ("active", True))
    db.conn.execute("UPDATE pwd_case_events SET changed_at = ?", [day_ms(datetime.date(2026, 10, 10))])
    db.conn.commit()
    check("no decision in the last week means nothing to check", m.active_through(db, today), None)


def run_status_and_exit() -> None:
    """A pass with cases to check that checked none is failed and red; one DOL
    stopped answering is partial; two failed docs or a lost run row are red,
    as in the PERM sweep."""
    import ingest_pwd_status_direct as m

    clean = {"pwd": {"todo": 900, "checked": 900, "truncated": False},
             "lca": {"todo": 0, "checked": 0, "truncated": False}}
    check("a clean pass is ok, an empty LCA pass included", m.pass_status(clean, 0), "ok")
    check("cases to check and none answered is failed",
          m.pass_status({"pwd": {"todo": 900, "checked": 0, "truncated": True}}, 0), "failed")
    check("a pass DOL stopped answering is partial",
          m.pass_status({"pwd": {"todo": 900, "checked": 300, "truncated": True}}, 0), "partial")
    check("one failed doc is partial", m.pass_status(clean, 1), "partial")
    check("one failed doc keeps the run green", m._tail_exit([("pwd", "x")]), 0)
    check("two failed docs turn the run red", m._tail_exit([("pwd", "x"), ("lca", "y")]), 1)
    check("a run row that never landed turns the run red", m._tail_exit([], recorded=False), 1)
    check("a program swept for nothing turns the run red", m._tail_exit([], swept_nothing=True), 1)


def perm_summary_block() -> None:
    """The wage-request summary keeps a PERM-only block: the pages about PERM wage requests count P-100 PERM requests,
    and each month's open ones by DOL's status, so "in process" never stands for RFI or redetermination too."""
    import json
    import ingest_pwd_status_direct as m
    from lib_sqlite_shim import SqliteTurso

    db = SqliteTurso()
    db.script([
        "CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, "
        "is_final INTEGER, employer_name TEXT, job_title TEXT, visa_type TEXT, first_seen_at TEXT)",
        "CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)",
    ])
    db.conn.executemany("INSERT INTO pwd_case_status VALUES (?,?,?,?,?,?,?,?)", [
        ("P-100-26200-000001", "2026-07-19", "IN PROCESS", 0, "A", "t", "PERM", "2026-07-20"),
        ("P-100-26200-000002", "2026-07-19", "RFI ISSUED", 0, "B", "t", "PERM", "2026-07-20"),
        ("P-100-26201-000003", "2026-07-20", "PENDING REDETERMINATION", 0, "C", "t", None, "2026-07-21"),
        ("P-100-26201-000004", "2026-07-20", "DETERMINATION ISSUED", 1, "D", "t", "PERM", "2026-07-21"),
        ("P-100-26232-000005", "2026-08-20", "IN PROCESS", 0, "E", "t", "PERM", "2026-08-21"),
        ("P-200-26200-000006", "2026-07-19", "IN PROCESS", 0, "F", "t", "H-1B", "2026-07-20"),  # another form
        ("P-100-26200-000007", "2026-07-19", "IN PROCESS", 0, "G", "t", "H-1B", "2026-07-20"),  # not a PERM wage
    ])
    db.conn.commit()
    # The site reads the same disk, so a summary walks its table once (and counts it once), never once a figure.
    asked: list[str] = []
    real = m.query_rows
    try:
        m.query_rows = lambda d, sql, args=(): asked.append(sql) or real(d, sql, args)
        check("the summary is written", m.write_summary_doc(db, "pwd"), True)
    finally:
        m.query_rows = real
    check("the table is walked once and counted once", sum("FROM pwd_case_status" in q for q in asked), 2)
    doc = json.loads(db.conn.execute("SELECT json FROM perm_docs WHERE key = 'pwd_live_summary'").fetchone()[0])
    perm = doc.get("perm") or {}
    check("the PERM block counts P-100 PERM requests only", (perm.get("total"), perm.get("pending"), perm.get("decided")),
          (5, 4, 1))
    check("its months are PERM-only", perm.get("byMonth"),
          [{"month": "2026-08", "total": 1, "decided": 0, "pending": 1},
           {"month": "2026-07", "total": 4, "decided": 1, "pending": 3}])
    check("each month's open requests by DOL's status", perm.get("openByMonth"),
          {"2026-07": {"IN PROCESS": 1, "PENDING REDETERMINATION": 1, "RFI ISSUED": 1}, "2026-08": {"IN PROCESS": 1}})
    check("each month's finished requests by DOL's status", perm.get("closedByMonth"),
          {"2026-07": {"DETERMINATION ISSUED": 1}})
    check("the whole table's counts stay as they were", (doc["total"], doc["pending"]), (7, 6))


def seasonal_open_by_form() -> None:
    """The seasonal summary counts each form's open filings by DOL's status and fiscal year, adding up to its waiting count."""
    import json
    import ingest_pwd_status_direct as m
    from lib_sqlite_shim import SqliteTurso

    db = SqliteTurso()
    db.script([
        "CREATE TABLE seasonal_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, "
        "is_final INTEGER, visa_type TEXT, first_seen_at TEXT)",
        "CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)",
    ])
    db.conn.executemany("INSERT INTO seasonal_case_status VALUES (?,?,?,?,?,?)", [
        ("H-300-26334-000001", "2026-11-30", "NOD ISSUED", 0, "H-2A", "x"),
        ("H-300-26334-000002", "2026-11-30", "ACCEPTED - PENDING RECRUITMENT", 0, "H-2A", "x"),
        ("H-300-26273-000003", "2026-09-30", "NOD ISSUED", 0, "H-2A", "x"),
        ("H-300-26334-000004", "2026-11-30", "FULL CERTIFICATION", 1, "H-2A", "x"),
        ("JO-A-300-26334-000005", "2026-11-30", "NOD ISSUED", 0, "H-2A", "x"),
        ("P-400-26334-000006", None, "IN PROCESS", 0, "H-2B", "x"),
    ])
    db.conn.commit()
    check("the seasonal summary is written", m.write_summary_doc(db, "seasonal"), True)
    doc = json.loads(db.conn.execute("SELECT json FROM perm_docs WHERE key = 'seasonal_live_summary'").fetchone()[0])
    check("open filings by form, fiscal year and status", doc["openByForm"], {
        "H-300": {"2026": {"NOD ISSUED": 1}, "2027": {"NOD ISSUED": 1, "ACCEPTED - PENDING RECRUITMENT": 1}},
        "JO-A-300": {"2027": {"NOD ISSUED": 1}}, "P-400": {"none": {"IN PROCESS": 1}}})
    check("they add up to each form's waiting count",
          {f: sum(sum(s.values()) for s in y.values()) for f, y in doc["openByForm"].items()}, doc["pendingByPrefix"])


def filing_day_by_program() -> None:
    """A wage request filed in the evening is stored on its Eastern day; so is every other program's case. An H-2A application
    with no submitted time has no day: its number is its job order's."""
    stored: list = []
    saved = (ingest.run_stmts, ingest.stmt)
    try:
        ingest.stmt = lambda sql, args: (args[0], args[1])
        ingest.run_stmts = lambda _db, stmts: stored.extend(stmts) or [1] * len(stored)
        ingest.insert_hits(None, [  # type: ignore[arg-type]
            {"caseNumber": "P-100-26275-000101", "caseStatus": "IN PROCESS", "submittedDate": "2026-10-02T01:30:00.26Z"},
            {"caseNumber": "P-200-26275-000102", "caseStatus": "IN PROCESS", "submittedDate": "2026-10-02T15:30:00Z"},
            {"caseNumber": "P-100-26275-000103", "caseStatus": "IN PROCESS"},
            {"caseNumber": "I-200-26275-000104", "caseStatus": "IN PROCESS", "submittedDate": "2026-10-02T01:30:00.26Z"},
            {"caseNumber": "H-300-26275-000105", "caseStatus": "IN PROCESS", "submittedDate": "2026-10-21T01:30:00.26Z"},
            {"caseNumber": "H-300-26275-000106", "caseStatus": "IN PROCESS"},
        ], "test")
    finally:
        ingest.run_stmts, ingest.stmt = saved
    check("each new case's filing day", stored, [
        ("P-100-26275-000101", "2026-10-01"), ("P-200-26275-000102", "2026-10-02"),
        ("P-100-26275-000103", "2026-10-02"), ("I-200-26275-000104", "2026-10-01"),
        ("H-300-26275-000105", "2026-10-20"), ("H-300-26275-000106", None)])


def backfill_reads_wage_requests() -> None:
    """The backfill moves only the wage requests whose day is wrong, and a second read finds none."""
    import sqlite3

    import backfill_filing_days as bf

    class Lite:
        c = sqlite3.connect(":memory:")

    lite = Lite()
    lite.c.executescript("CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, submitted_date TEXT);"
                         "CREATE TABLE pwd_cases (case_number TEXT PRIMARY KEY, received_date TEXT);")
    lite.c.executemany("INSERT INTO pwd_case_status VALUES (?,?,?)", [
        ("P-100-26275-000101", "2026-10-02", "2026-10-02T01:30:00.26Z"),
        ("P-100-26275-000102", "2026-10-02", "2026-10-02T15:30:00Z"),
        ("P-203-26275-000103", "2026-10-02", "2026-10-02T03:59:59Z")])
    lite.c.execute("INSERT INTO pwd_cases VALUES ('P-100-26275-000101', '2026-10-01')")
    saved = bf.query_rows
    try:
        bf.query_rows = lambda db, sql, args: db.c.execute(sql, args).fetchall()
        moves, held = bf.read_moves(lite, size=2, program="pwd")
        check("the wage requests that move", moves, [
            ("P-100-26275-000101", "2026-10-02", "2026-10-01"), ("P-203-26275-000103", "2026-10-02", "2026-10-01")])
        check("every wage request is read", sum(held.values()), 3)
        lite.c.executemany("UPDATE pwd_case_status SET filing_date = ? WHERE case_number = ?", [(new, cn) for cn, _old, new in moves])
        check("nothing is left after a write", bf.read_moves(lite, program="pwd")[0], [])
    finally:
        bf.query_rows = saved


def main() -> int:
    print("pwd status ingest")
    filing_day_by_program()
    backfill_reads_wage_requests()
    run_status_and_exit()
    active_pass_band()
    perm_summary_block()
    seasonal_open_by_form()
    # The day code is YYDDD from a real date, year boundary included.
    check("day code for 2026-08-28 is 26240", day_code(datetime.date(2026, 8, 28)), "26240")
    check("day code for 2026-01-01 is 26001", day_code(datetime.date(2026, 1, 1)), "26001")
    check("day code for 2025-12-31 is 25365", day_code(datetime.date(2025, 12, 31)), "25365")

    # The serial is the last segment, for either prefix.
    check("serial of a P- number", serial_of("P-100-26240-200135"), 200135)
    check("serial of a G- number", serial_of("G-100-26240-200246"), 200246)
    check("serial of junk is None", serial_of("A-23043-00641"), None)

    # Batching skips serials already held and never exceeds the DOL ceiling.
    batches = list(candidate_batches("26240", 1, 120, known={5, 6, 7}))
    flat = [n for b in batches for n in b]
    check("batches never exceed the ceiling", max(len(b) for b in batches), BATCH)
    check("known serials are skipped", all(f"{PREFIX}26240-{s}" not in flat for s in (5, 6, 7)), True)
    check("every other serial is present exactly once", len(flat), 117)
    # Padded: DOL issues "P-100-26240-000001". Bare "-1" was a number DOL had
    # never seen, which is why the post-wrap half of June 2026 stayed empty.
    check("candidates carry the P- prefix, the day code and a padded serial", flat[0], "P-100-26240-000001")

    # Finality: the observed vocabulary, and unknown statuses stay pending.
    check("issued is final", is_final("DETERMINATION ISSUED"), 1)
    check("in process is pending", is_final("IN PROCESS"), 0)
    check("case and whitespace do not matter", is_final("  withdrawn "), 1)
    check("an unseen status is pending, not final", is_final("CENTER DIRECTOR REVIEW"), 0)
    check("NOR ISSUED is a rejection, so final", is_final("NOR ISSUED", "seasonal"), 1)
    check("IN PROCESS with a decision in DOL's file is finished",
          is_final("IN PROCESS", "seasonal", published=True), 1)
    check("IN PROCESS without one is still pending", is_final("IN PROCESS", "seasonal"), 0)
    check("an appeal stays pending whatever the file says",
          is_final("PENDING APPEAL", "seasonal", published=True), 0)
    check("the file rule is seasonal only: a PWD request in process stays pending",
          is_final("IN PROCESS", "pwd", published=True), 0)
    check("the final set names the observed outcomes",
          {"DETERMINATION ISSUED", "REDETERMINATION AFFIRMED", "REDETERMINATION MODIFIED",
           "WITHDRAWN"} <= PWD_FINAL, True)

    print("sweep corrects a stale final flag")
    sweep_heals_stale_flags()
    h2a_application_shares_its_job_orders_serial()
    h2a_pairs_asks_only_the_job_orders_without_an_application()

    print("backfill resumer")
    H = 3_600_000
    now = 1_788_800_000_000
    doc = {"lastDayDone": "26194", "from": "2026-06-10", "to": "2026-09-08", "complete": False}
    check("no record: noop", resume_decision({}, None, now)[0], "noop")
    check("complete: noop", resume_decision({**doc, "complete": True}, None, now)[0], "noop")
    check("no range recorded (pre-resumer doc): noop",
          resume_decision({"lastDayDone": "26194"}, None, now)[0], "noop")
    check("a leg ran 2h ago: noop, the chain is alive",
          resume_decision(doc, now - 2 * H, now)[0], "noop")
    check("a leg ran just inside the quiet window: still noop",
          resume_decision(doc, now - (RESUME_QUIET_HOURS * H - 1), now)[0], "noop")
    check("a leg ran 26h ago and the range is incomplete: dispatch",
          resume_decision(doc, now - 26 * H, now)[0], "dispatch")
    check("no leg ever recorded but a range exists: dispatch",
          resume_decision(doc, None, now)[0], "dispatch")
    check("the dispatch reason names the frontier and the target",
          resume_decision(doc, None, now)[1], "incomplete: last day done 26194, target 2026-09-08")

    print()
    if FAILURES:
        print(f"{len(FAILURES)} failure(s): {', '.join(FAILURES)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
