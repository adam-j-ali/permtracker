#!/usr/bin/env python3
"""Contract tests for the failure-visibility half: check_ingest_health.check_runs.

    python3 scripts/test_ingest_health.py

No network, no Database. The database is a stub returning Hrana-shaped rows.

WHAT THIS PROTECTS. Before 2026-09-03 nothing anywhere alerted on a failed
ingest. Two scheduled DOL sweeps died that morning within two minutes of each
other and every monitor stayed green, because:

  - the case-status sweep stamps `data_freshness` when ITS OWN work is done
    and then writes five precomputed docs. It stamped `perm-case-status-full`
    fresh at 13:58:50 and died at 14:00:11, so the freshness check had nothing
    to complain about;
  - `ingest_runs` has a `status` column and all 36 rows in it said `ok`. A
    status column with one value in it is not a status column;
  - the pwd sweep died before its own `record_run` ever ran, so it left no
    trace at all.

`check_runs` closes that by failing when an ingest's MOST RECENT run did not
finish clean. The workflows' `if: failure()` hook writes the row that no
surviving Python could have written.
"""
from __future__ import annotations

import contextlib
import datetime
import io
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402 - the code's own Eastern day

import check_ingest_health as health  # noqa: E402
import daily_monitor as dm  # noqa: E402
import lib_db  # noqa: E402

failures: list[str] = []
H = 3_600_000
NOW = health.NOW_MS


def check(label: str, cond: bool, detail: str = "") -> None:
    print(f"  {'PASS' if cond else 'FAIL'}  {label}{'' if cond else f': {detail}'}")
    if not cond:
        failures.append(label)


class FakeDB:
    """Serves `ingest_runs` the way libSQL does: every cell a typed string."""

    def __init__(self, rows):
        self.rows = rows          # (script, status, note, finished_ms)
        self.sql = None
        self.args = None

    def execute(self, sql, args=None):
        self.sql, self.args = sql, args
        if "ingest_runs" not in sql:
            raise AssertionError(f"check_runs read the wrong table: {sql[:60]}")
        cutoff = int(args[0])
        keep = sorted((r for r in self.rows if r[3] >= cutoff),
                      key=lambda r: -r[3])
        return {"response": {"result": {"rows": [
            [{"type": "text", "value": str(r[0])},
             {"type": "text", "value": str(r[1])},
             {"type": "text", "value": str(r[2])},
             {"type": "integer", "value": str(r[3])}] for r in keep]}}}


def run(rows) -> int:
    return health.check_runs(FakeDB(rows))


class FakeDocsDB:
    """Serves `perm_docs` rows: (key, computed_at_ms, bytes), and a pointer doc's json."""

    def __init__(self, rows, pointer=None):
        self.rows = rows
        # quarter_report's json; by default it points at a doc the rows hold.
        self.pointer = pointer if pointer is not None else {"key": "quarter_report_2026q3"}

    def execute(self, sql, args=None):
        if "perm_docs" not in sql:
            raise AssertionError(f"read the wrong table: {sql[:60]}")
        if sql.startswith("SELECT json FROM perm_docs"):
            return {"response": {"result": {"rows": [[{"type": "text", "value": json.dumps(self.pointer)}]]}}}
        if sql.startswith("SELECT length(json) FROM perm_docs"):
            size = dict((k, n) for k, _at, n in self.rows).get((args or [None])[0])
            out = [] if size is None else [[{"type": "integer", "value": str(size)}]]
            return {"response": {"result": {"rows": out}}}
        asked = set(args or [])
        out = []
        for key, at, size in self.rows:
            if key not in asked:
                continue
            out.append([
                {"type": "text", "value": key},
                {"type": "null"} if at is None else {"type": "integer", "value": str(at)},
                {"type": "integer", "value": str(size)},
            ])
        return {"response": {"result": {"rows": out}}}


def waits_said(dropped, today) -> str:
    db = FakeDocsDB([], {"forms": {"I-140": {}}, "dropped": dropped})
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = health.check_weekly_waits(db, today)
    return f"{code} {buf.getvalue()}"


def docs(rows, pointer=None) -> int:
    return health.check_precomputed_docs(FakeDocsDB(rows, pointer))


def all_fresh() -> list:
    return [(k, int(NOW - H), 20_000) for k in health.PRECOMPUTED_DOCS] + [
        ("quarter_report_2026q3", int(NOW - H), 6_006)]


def main() -> int:
    # --- precomputed docs: the fallbacks that fail silently -----------------
    check("all docs present and fresh passes", docs(all_fresh()) == 0)
    check("a MISSING doc fails",
          docs([r for r in all_fresh() if r[0] != "lca_filter_options"]) == 1)
    check("an EMPTY doc fails",
          docs([("lca_filter_options", int(NOW - H), 12) if r[0] == "lca_filter_options"
                else r for r in all_fresh()]) == 1)
    # Small by design is not empty: the EB split's five counts (93 bytes) and the
    # quarter report's pointer (47 bytes) went red every morning from Oct 29 2026.
    check("the EB split's real 93 bytes pass",
          docs([("eb_split", int(NOW - H), 93) if r[0] == "eb_split" else r for r in all_fresh()]) == 0)
    check("the quarter pointer's real 47 bytes pass",
          docs([("quarter_report", int(NOW - H), 47) if r[0] == "quarter_report" else r
                for r in all_fresh()]) == 0)
    check("a small-by-design doc holding only {} still fails",
          docs([("eb_split", int(NOW - H), 2) if r[0] == "eb_split" else r for r in all_fresh()]) == 1)
    check("a pointer to a doc that isn't there fails",
          docs(all_fresh(), pointer={"key": "quarter_report_2031q1"}) == 1)
    check("a pointer naming nothing fails", docs(all_fresh(), pointer={}) == 1)
    check("a pointer to an empty doc fails",
          docs([("quarter_report_2026q3", int(NOW - H), 12) if r[0] == "quarter_report_2026q3" else r
                for r in all_fresh()]) == 1)
    check("a doc with no computed_at fails",
          docs([("live_census", None, 20_000) if r[0] == "live_census" else r
                for r in all_fresh()]) == 1)
    # Budgets differ per doc, so a single hardcoded age cannot exhaust them:
    # 6 days is stale for review_stages (5) and fine for alphabet (100). Drive
    # each one past ITS OWN budget, the same lesson as the three unequal
    # subscribe budgets.
    for key, (budget, _what) in health.PRECOMPUTED_DOCS.items():
        aged = [(k, int(NOW - (budget + 2) * 86_400_000) if k == key else int(NOW - H),
                 20_000) for k in health.PRECOMPUTED_DOCS]
        check(f"{key} stale past its own {budget}d budget fails", docs(aged) == 1)
    left = {"I-360": ["2027-02-01", "3 of the newest 4"]}
    check("a form that left the weekly waits by its own rule is a note that names it and why",
          "0 ::notice::" in (got := waits_said(left, datetime.date(2027, 2, 3))) and "I-360" in got and "3 of the newest 4" in got)
    check("and is no longer named after a week", "::notice::" not in waits_said(left, datetime.date(2027, 2, 20)))
    check("an unreadable perm_docs fails",
          health.check_precomputed_docs(
              type("Boom", (), {"execute": lambda *a, **k: (_ for _ in ()).throw(
                  RuntimeError("no such table"))})()) == 1)
    # A document over the database's limit stops the load that writes it (Dec 30 2026), so one near it is named first.
    from lib_sqlite_shim import SqliteTurso
    sized = SqliteTurso()
    sized.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    for key, size in (("grown", health.VALUE_LIMIT * 9 // 10), ("small", 20_000)):
        sized.execute("INSERT INTO perm_docs VALUES (?, ?, 0)", [key, "x" * size])
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        health.check_doc_sizes(sized)
    check("a document near the database's largest value is a warning that names it, a small one isn't",
          "::warning::grown is 4,500,000 bytes" in (got := buf.getvalue()) and "small" not in got)
    # A DOC NOBODY READS IS A CHECK THAT CAN ONLY CRY WOLF. If the reader is
    # deleted and the key stays here, the sweep goes red forever for a page
    # that no longer depends on it - the fastest way to teach someone to skim
    # past a red health check. Every key must appear in a `doc(...)` call under
    # src/ or convex/.
    import re as _re
    roots = [pathlib.Path(__file__).resolve().parents[1] / d for d in ("src", "convex")]
    corpus = "".join(
        f.read_text(errors="ignore")
        for r in roots if r.is_dir()
        for f in r.rglob("*.ts") if f.is_file()
    )
    # TWO SHAPES, BOTH REAL. `doc("live_census")` is the helper; `WHERE key =
    # 'review_stages'` is a hand-written read, which liveCensus.ts and rfi.ts
    # both use because they also want `computed_at` for their staleness cutoff.
    # The first version of this gate matched only the helper and reported two
    # perfectly-read docs as unread - the gate was the defect, as usual.
    # A third: the key in a constant (`BOARD_DOC = "board"`) that a doc(...) call or a read's text (`key = '${BOARD_DOC}'`) names.
    def via_constant(k: str) -> bool:
        return any(
            _re.search(rf"""doc(?:<[^()]*?>)?\(\s*{name}\s*\)|key\s*=\s*'\$\{{{name}\}}'""", corpus)
            for name in _re.findall(rf"""const\s+(\w+)\s*=\s*["']{_re.escape(k)}["']""", corpus)
        )
    # A fourth: a point read that passes the key as its argument, and a named set of keys (`*_DOCS = {...}`).
    def as_argument(k: str) -> bool:
        return bool(_re.search(rf"""perm_docs WHERE key = \?["`],\s*\[\s*["']{_re.escape(k)}["']""", corpus)
                    or _re.search(rf"""const \w+_DOCS = \{{[^}}]*["']{_re.escape(k)}["']""", corpus))
    unread = [
        k for k in health.PRECOMPUTED_DOCS
        if not as_argument(k) and not _re.search(
            rf"""doc(?:<[^()]*?>)?\(\s*["']{_re.escape(k)}["']"""
            rf"""|key\s*=\s*["']{_re.escape(k)}["']""",
            corpus,
        ) and not via_constant(k)
    ]
    check("every checked doc is actually read by a doc() call", not unread,
          f"read by nothing: {unread}")
    print()

    # --- the two outcomes that mean something is broken ---------------------
    check("a failed run fails the check",
          run([("ingest_case_status_direct.py", "failed", "died in the tail",
                int(NOW - 2 * H))]) == 1)
    # `partial` is the new one: the sweep worked, some tail doc did not. That
    # is exactly what happened, and exiting 0 on it would have re-created the
    # silence this whole change exists to end.
    check("a partial run fails the check",
          run([("ingest_case_status_direct.py", "partial",
                "full: 414,357 cases; 1/5 tail steps failed",
                int(NOW - 2 * H))]) == 1)
    check("a run recorded as an error fails the check",
          run([("build_case_index.py", "error", "refused", int(NOW - 2 * H))]) == 1)
    check("a clean run passes",
          run([("ingest_case_status_direct.py", "ok", "full: 414,357 cases",
                int(NOW - 2 * H))]) == 0)
    # The failure hook writes the mode in the key ("--full"), the sweep's own
    # clean run the bare filename with "full:" in its note. A bare clean run of
    # the same mode clears the failure; a different mode doesn't.
    check("a mode-keyed failure is cleared by a later bare clean run of that mode",
          run([("ingest_case_status_direct.py", "ok", "full: 426,112 cases", int(NOW - 3 * H)),
               ("ingest_case_status_direct.py --full", "failed", "x", int(NOW - 8 * H))]) == 0)
    check("...but not by a clean run of another mode",
          run([("ingest_case_status_direct.py", "ok", "pending: 425,877 cases", int(NOW - 3 * H)),
               ("ingest_case_status_direct.py --full", "failed", "x", int(NOW - 8 * H))]) == 1)
    check("...nor by one that ran before the failure",
          run([("ingest_case_status_direct.py --full", "failed", "x", int(NOW - 3 * H)),
               ("ingest_case_status_direct.py", "ok", "full: 426,112 cases", int(NOW - 8 * H))]) == 1)
    sweep_src = (pathlib.Path(__file__).resolve().parent / "ingest_case_status_direct.py").read_text()
    check("the sweep records its mode in the run key",
          'record_run(db, f"ingest_case_status_direct.py --{mode}"' in sweep_src)

    # --- a cancellation is NOT a break --------------------------------------
    # Both workflows set cancel-in-progress: false, so nothing supersedes a
    # run and a cancellation is a person pressing stop. Recording it is
    # useful; turning it red would train the reader to skim past the alert
    # inside a week, which costs more than the cancellation it reported.
    check("a cancelled run is recorded but does not fail the check",
          run([("ingest_pwd_status_direct.py", "cancelled", "run 999",
                int(NOW - 2 * H))]) == 0)
    check("'cancelled' is not in the broken set",
          "cancelled" not in health.BROKEN_STATUSES)
    check("the broken set is failed, error, partial and the old mismatch",
          health.BROKEN_STATUSES == frozenset({"failed", "error", "partial", "mismatch"}),
          str(sorted(health.BROKEN_STATUSES)))
    check("a mismatch row (the live rebuild's old word for a failure) fails the check",
          run([("build_entity_detail.py --live-recent-only", "mismatch", "x", int(NOW - 2 * H))]) == 1)
    check("a weekly job's failure still counts five days later",
          run([("ingest_pwd_status_direct.py --full --program all", "failed", "x",
                int(NOW - 5 * 24 * H))]) == 1)

    # --- recovery, keyed on FILENAME + MODE ---------------------------------
    # `record_run` writes the full argv ("... --pending --program all"). The
    # key is the filename plus its first mode flag: a later clean run of the
    # SAME mode clears a failure, a clean run of a DIFFERENT mode does not.
    # Filename-only keying let Monday's daily pass erase Sunday's weekly
    # failure before the health cron looked; the workflow hooks
    # now record the mode too, so a killed run and its recovery share a key.
    check("run_key keeps the filename and the first mode flag",
          health.run_key("ingest_pwd_status_direct.py --full --program all")
          == "ingest_pwd_status_direct.py --full",
          health.run_key("ingest_pwd_status_direct.py --full --program all"))
    check("run_key of a bare filename is the filename",
          health.run_key("ingest_case_status_direct.py") == "ingest_case_status_direct.py")
    # A flag that names what the run loads keeps its value: on Nov 21 2026 the LCA load failed at 1:31 AM and the PW
    # load, 48 seconds later, read as its recovery, so the 6 AM check called every ingest clean.
    check("run_key keeps the value of a flag that names what the run loads",
          health.run_key("ingest_flag_disclosure.py --program lca") == "ingest_flag_disclosure.py --program lca"
          and health.run_key("ingest_bls.py --only oews") == "ingest_bls.py --only oews",
          health.run_key("ingest_flag_disclosure.py --program lca"))
    check("one program's clean load does NOT clear another program's failure (the Nov 21 LCA masking)",
          run([("ingest_flag_disclosure.py --program lca", "failed", "SQLITE_BUSY", int(NOW - 5 * H)),
               ("ingest_flag_disclosure.py --program pw", "ok", "y", int(NOW - 5 * H + 48_000))]) == 1)
    check("the same program's later clean load still clears its failure",
          run([("ingest_flag_disclosure.py --program lca", "failed", "SQLITE_BUSY", int(NOW - 5 * H)),
               ("ingest_flag_disclosure.py --program lca", "ok", "y", int(NOW - 1 * H))]) == 0)
    check("a later success of the SAME mode clears its failure",
          run([("ingest_pwd_status_direct.py --backfill --from a", "failed", "x",
                int(NOW - 5 * H)),
               ("ingest_pwd_status_direct.py --backfill --from a", "ok", "y",
                int(NOW - 1 * H))]) == 0)
    check("a daily pass does NOT clear a weekly failure (the Sep 6 masking)",
          run([("ingest_pwd_status_direct.py --full --program all", "failed", "x",
                int(NOW - 5 * H)),
               ("ingest_pwd_status_direct.py --pending --program all", "ok", "y",
                int(NOW - 1 * H))]) == 1)
    check("an OLDER success does not clear a NEWER failure",
          run([("ingest_pwd_status_direct.py --pending", "ok", "y",
                int(NOW - 5 * H)),
               ("ingest_pwd_status_direct.py --backfill", "failed", "x",
                int(NOW - 1 * H))]) == 1)
    check("one ingest failing does not hide another's success",
          run([("ingest_case_status_direct.py", "ok", "y", int(NOW - 1 * H)),
               ("ingest_pwd_status_direct.py", "failed", "x", int(NOW - 1 * H))]) == 1)

    # --- a dataset that dates itself -----------------------------------------
    day = datetime.date(2026, 10, 3)
    noon = int(datetime.datetime(2026, 10, 3, 12, tzinfo=datetime.timezone.utc).timestamp() * 1000)
    check("a dataset whose as_of is its own fetch day dates itself",
          health.self_stamped(day, noon))
    check("a source-dated dataset (DOL's date, fetched days later) does not",
          not health.self_stamped(datetime.date(2026, 9, 22), noon))
    check("no fetch time, no claim", not health.self_stamped(day, None))
    stale_self = [("perm-case-status (has not RUN)", 6, 3, "x")]
    failing, _watching = health.freshness_verdict(stale_self)
    check("a stale self-dated dataset fails at once, not after 3x its budget", failing == stale_self)

    # --- the window ---------------------------------------------------------
    # The newest run per key counts for RUN_FAILURE_WINDOW_DAYS, long enough
    # for the monthly jobs.
    old = int(NOW - (health.RUN_FAILURE_WINDOW_DAYS + 1) * 24 * H)
    check("a failure older than the window ages out",
          run([("ingest_case_status_direct.py", "failed", "x", old)]) == 0)
    inside = int(NOW - (health.RUN_FAILURE_WINDOW_DAYS - 1) * 24 * H)
    check("a failure just inside the window still counts",
          run([("ingest_case_status_direct.py", "failed", "x", inside)]) == 1)
    db = FakeDB([])
    health.check_runs(db)
    check("the window is pushed into SQL, not filtered in Python",
          db.args is not None and int(db.args[0]) < NOW
          and "finished_at >= ?" in (db.sql or ""), str(db.sql)[:80])

    # --- a check that can't read its subject -----------------------------------
    class Locked:
        def execute(self, *_a, **_k):
            raise RuntimeError("SQLITE_BUSY: database is locked")
    check("a run table that errors for any reason but a missing table FAILS",
          health.check_runs(Locked()) == 1)
    check("so does the gap sweep's", health.check_gap_sweep(Locked()) == 1)

    # --- degrading, not failing ---------------------------------------------
    class NoTable:
        def execute(self, *_a, **_k):
            raise RuntimeError("libsql error: no such table: ingest_runs")

    check("a database that has never run an ingest is not a failure",
          health.check_runs(NoTable()) == 0)

    # --- PROBE BY REVERSION -------------------------------------------------
    # A gate that passes against the broken version is decoration. Put `ok`
    # back into the broken set and the clean case must go red.
    real = health.BROKEN_STATUSES
    health.BROKEN_STATUSES = frozenset({"failed", "partial", "ok"})
    broke = run([("ingest_case_status_direct.py", "ok", "y", int(NOW - H))])
    health.BROKEN_STATUSES = real
    check("PROBE: widening the broken set really does change the verdict",
          broke == 1, "the verdict is not gated on BROKEN_STATUSES")

    # --- the frontier: progress, not activity -------------------------------
    import json as _json
    import datetime as _dt

    class DocDB:
        def __init__(self, doc=None, runs=()):
            self.doc, self.runs = doc, list(runs)
        def execute(self, sql, args=None):
            if sql.startswith("SELECT json FROM perm_docs"):
                rows = [[{"type": "text", "value": _json.dumps(self.doc)}]] if self.doc is not None else []
                return {"response": {"result": {"rows": rows}}}
            if sql.startswith("SELECT MAX(filing_date)"):
                return {"response": {"result": {"rows": [[{"type": "text", "value": "2026-09-05"}]]}}}
            if "FROM ingest_runs WHERE script = ?" in sql:
                rows = [[{"type": "text", "value": st},
                         {"type": "integer", "value": str(rw)} if rw is not None else {"type": "null", "value": None},
                         {"type": "integer", "value": str(f)}] for st, rw, f in self.runs[: int(args[1])]]
                return {"response": {"result": {"rows": rows}}}
            raise AssertionError("unexpected sql: " + sql[:60])

    def code(days_ago):
        d = today_et() - _dt.timedelta(days=days_ago)
        return f"{d.year % 100:02d}{d.timetuple().tm_yday:03d}"

    check("frontier: a missing cursor doc fails", health.check_frontier(DocDB(None)) == 1)
    check("frontier: a cursor 2 days old passes",
          health.check_frontier(DocDB({"day_code": code(2), "serial": 200246})) == 0)
    check("frontier: a cursor 5 days old (a Friday after a Monday holiday) passes",
          health.check_frontier(DocDB({"day_code": code(5), "serial": 1})) == 0)
    check("frontier: a cursor 9 days old fails (the Aug 28 stall)",
          health.check_frontier(DocDB({"day_code": code(9), "serial": 200246})) == 1)
    check("frontier: an unreadable doc fails", health.check_frontier(DocDB({"nope": 1})) == 1)

    z = [("ok", 0, int(NOW - i * 24 * H)) for i in range(4)]
    check("yield: four dry walks fail", health.check_discovery_yield(DocDB(runs=z)) == 1)
    check("yield: one productive walk in four passes",
          health.check_discovery_yield(DocDB(runs=[("ok", 0, 1), ("ok", 108, 2), ("ok", 0, 3), ("ok", 0, 4)])) == 0)
    check("yield: fewer than four walks on record is not judged",
          health.check_discovery_yield(DocDB(runs=z[:2])) == 0)
    check("yield: a null rows_written counts as zero",
          health.check_discovery_yield(DocDB(runs=[("ok", None, 1)] * 4)) == 1)

    # ---- legacy bare-key failures --------------------------------------
    class RunsDB:
        def __init__(self, rows):
            self.rows = rows            # newest first: (script, status, note, finished)
        def execute(self, sql, args=None):
            assert sql.startswith("SELECT script, status, note, finished_at FROM ingest_runs")
            return {"response": {"result": {"rows": [[
                {"type": "text", "value": sc}, {"type": "text", "value": st},
                {"type": "text", "value": n}, {"type": "integer", "value": str(int(f))}]
                for sc, st, n, f in self.rows]}}}

    h = 3_600_000
    check("runs: a bare-key failure with no later clean run stays BROKEN",
          health.check_runs(RunsDB([("ingest_pwd_status_direct.py", "failed", "timeout", NOW - 30 * h)])) == 1)
    check("runs: a bare-key failure is superseded by a later clean --full run",
          health.check_runs(RunsDB([("ingest_pwd_status_direct.py --full", "ok", "", NOW - 2 * h),
                                    ("ingest_pwd_status_direct.py", "failed", "timeout", NOW - 30 * h)])) == 0)
    check("runs: a refused purge with none since is a pass, a fresh one isn't",
          health.check_runs(RunsDB([("purge_edge.py", "failed", "refused", NOW - 26 * h)])) == 0
          and health.check_runs(RunsDB([("purge_edge.py", "failed", "refused", NOW - 1 * h)])) == 1)
    check("runs: a clean run BEFORE the bare failure does not supersede it",
          health.check_runs(RunsDB([("ingest_pwd_status_direct.py", "failed", "timeout", NOW - 2 * h),
                                    ("ingest_pwd_status_direct.py --full", "ok", "", NOW - 30 * h)])) == 1)
    check("runs: a mode-keyed --full failure is NOT cleared by a clean --pending run",
          health.check_runs(RunsDB([("ingest_pwd_status_direct.py --pending", "ok", "", NOW - 2 * h),
                                    ("ingest_pwd_status_direct.py --full", "failed", "timeout", NOW - 30 * h)])) == 1)
    check("runs: a clean run of a DIFFERENT script does not supersede",
          health.check_runs(RunsDB([("ingest_case_status_direct.py --full", "ok", "", NOW - 2 * h),
                                    ("ingest_pwd_status_direct.py", "failed", "timeout", NOW - 30 * h)])) == 1)

    # ---- the stalled-backfill line ----------------------------------------
    class ProgressDB:
        def __init__(self, doc):
            self.doc = doc
        def execute(self, sql, args=None):
            assert "flag_backfill_progress" in (args or [""])[0]
            rows = [[{"type": "text", "value": _json.dumps(self.doc)}]] if self.doc is not None else []
            return {"response": {"result": {"rows": rows}}}

    day = 86_400_000
    check("backfill: no record passes", health.check_backfill(ProgressDB(None)) == 0)
    check("backfill: complete passes",
          health.check_backfill(ProgressDB({"complete": True, "to": "2026-09-08"})) == 0)
    check("backfill: incomplete and moved 2 days ago passes",
          health.check_backfill(ProgressDB({"lastDayDone": "26194", "lastDayDoneAt": NOW - 2 * day})) == 0)
    check("backfill: incomplete and not moved in 8 days FAILS (the Sep 3 stall)",
          health.check_backfill(ProgressDB({"lastDayDone": "26161", "lastDayDoneAt": NOW - 8 * day})) == 1)
    check("backfill: a pre-resumer record without a movement stamp is not judged",
          health.check_backfill(ProgressDB({"lastDayDone": "26161"})) == 0)

    # ---- the lookup-demand line -------------------------------------------
    class DemandDB:
        def __init__(self, counts):
            self.counts = counts        # newest first: [(date, count), ...]
        def execute(self, sql, args=None):
            assert "discovery_budget_" in sql
            rows = [[{"type": "text", "value": f"discovery_budget_{d}"},
                     {"type": "text", "value": str(n)}] for d, n in self.counts[: int(args[0])]]
            return {"response": {"result": {"rows": rows}}}

    def days(counts):
        return [(f"2026-09-{i:02d}", n) for i, n in zip(range(30, 0, -1), counts)]

    quiet = days([3] + [4, 2, 5, 3, 1, 2, 4, 3, 5, 2])
    check("demand: single digits every day passes", health.check_lookup_demand(DemandDB(quiet)) == 0)
    check("demand: fewer than 8 days is not judged", health.check_lookup_demand(DemandDB(quiet[:5])) == 0)
    check("demand: 499 on a single-digit median passes (the 500 floor)",
          health.check_lookup_demand(DemandDB(days([499] + [3] * 10))) == 0)
    check("demand: 2,000 on a single-digit median FAILS (the Meta crawler)",
          health.check_lookup_demand(DemandDB(days([2000] + [3] * 10))) == 1)
    check("demand: 4x a busy median (300 on 100) passes",
          health.check_lookup_demand(DemandDB(days([300] + [100] * 10))) == 0)
    check("demand: 6x a busy median (600 on 100) FAILS",
          health.check_lookup_demand(DemandDB(days([600] + [100] * 10))) == 1)
    check("demand: a quoted JSON count is read",
          health.check_lookup_demand(DemandDB(days(['"7"'] + [3] * 10))) == 0)

    # --- the server's watched-case check ------------------------------------
    class WatchedDB:
        def __init__(self, age_h):
            self.age_h = age_h
        def execute(self, sql, args=None):
            assert "check_watched_cases.py" in str(args), "read the wrong script key"
            rows = [] if self.age_h is None else [[
                {"type": "integer", "value": str(int(health.NOW_MS - self.age_h * 3_600_000))},
                {"type": "text", "value": "perm 3 watched, 0 moved"}]]
            return {"response": {"result": {"rows": rows}}}
    check("watched: a run 40 minutes ago passes", health.check_watched(WatchedDB(0.66)) == 0)
    check("watched: never run is not a failure (it is new)", health.check_watched(WatchedDB(None)) == 0)
    check("watched: nothing for 4 hours FAILS", health.check_watched(WatchedDB(4.0)) == 1)

    # --- the PERM daytime pass (every 15 minutes on weekdays, Nov 19 2026) ----
    class DaytimeDB:
        def __init__(self, at_ms):
            self.at_ms = at_ms
        def execute(self, sql, args=None):
            assert "ingest_case_status_direct.py --active" in str(args), "read the wrong script key"
            rows = [] if self.at_ms is None else [[{"type": "integer", "value": str(self.at_ms)},
                                                    {"type": "text", "value": "active: 17,613 checked"}]]
            return {"response": {"result": {"rows": rows}}}
    def et_ms(day, hh, mm):
        from zoneinfo import ZoneInfo
        return int(datetime.datetime.combine(datetime.date.fromisoformat(day), datetime.time(hh, mm),
                                             tzinfo=ZoneInfo("America/New_York")).timestamp() * 1000)
    tue_2pm = et_ms("2026-11-24", 14, 0)
    check("daytime: a run 20 minutes ago passes", health.check_daytime_pass(DaytimeDB(tue_2pm - 20 * 60_000), tue_2pm) == 0)
    check("daytime: a 45-minute gap from giving way passes",
          health.check_daytime_pass(DaytimeDB(tue_2pm - 75 * 60_000), tue_2pm) == 0)
    check("daytime: nothing for 3 hours on a Tuesday afternoon FAILS",
          health.check_daytime_pass(DaytimeDB(tue_2pm - 3 * 3_600_000), tue_2pm) == 1)
    mon_6am = et_ms("2026-11-23", 6, 0)
    check("daytime: Friday evening's last run still passes on Monday at 6 AM",
          health.check_daytime_pass(DaytimeDB(et_ms("2026-11-20", 19, 48)), mon_6am) == 0)
    check("daytime: a run that stopped Friday at noon FAILS by Monday",
          health.check_daytime_pass(DaytimeDB(et_ms("2026-11-20", 12, 0)), mon_6am) == 1)
    check("daytime: never run is not a failure (it is new)", health.check_daytime_pass(DaytimeDB(None), tue_2pm) == 0)

    # --- the serial gap sweep ------------------------------------------------
    # Probed, not found: a sweep that recovers nothing is the goal state. The
    # gate exists for the two ways the sweep goes quiet without erroring - it
    # stops being dispatched, or held_serials stops returning rows.
    class GapDB:
        def __init__(self, runs):
            self.runs = runs            # newest first: [(status, probed, age_days)]
        def execute(self, sql, args=None):
            assert "sweep_serial_gaps.py" in str(args), "read the wrong script key"
            rows = [[{"type": "text", "value": st},
                     {"type": "integer", "value": str(pr)},
                     {"type": "integer", "value": str(int(health.NOW_MS - age * 86_400_000))},
                     {"type": "text", "value": "note"}] for st, pr, age in self.runs]
            return {"response": {"result": {"rows": rows}}}

    fresh = [("ok", 1400, 0.4), ("ok", 1500, 1.4), ("ok", 1200, 2.4),
             ("ok", 1300, 3.4), ("ok", 1100, 4.4)]
    # Nightly rebuilds: judged on the age of their newest CLEAN run, so a step
    # that stops running is caught as surely as one that fails.
    class BuildDB:
        def __init__(self, ages):
            self.ages = ages             # script -> days since its newest ok run
        def execute(self, sql, args=None):
            assert "status = 'ok'" in sql, "judged on clean runs only"
            rows = [[{"type": "text", "value": s},
                     {"type": "integer", "value": str(int(health.NOW_MS - a * 86_400_000))}]
                    for s, a in self.ages.items() if s in (args or [])]
            return {"response": {"result": {"rows": rows}}}

    listed = health.listed_builders(health.fresh_lines())
    builders_fresh = {s: 0.4 for s in [*health.NIGHTLY_BUILDERS, *listed]}
    check("nightly rebuilds: every one clean last night passes",
          health.check_nightly_builders(BuildDB(builders_fresh)) == 0)
    check("nightly rebuilds: the sponsor index 4 days old FAILS",
          health.check_nightly_builders(BuildDB({**builders_fresh, "build_sponsor_index.py": 4.2})) == 1)
    check("nightly rebuilds: one with no clean run on record FAILS",
          health.check_nightly_builders(BuildDB({k: v for k, v in builders_fresh.items()
                                                  if k != "build_lca_cities.py"})) == 1)
    check("listed rebuilds: the city pages' build past its 100 days FAILS",
          health.check_nightly_builders(BuildDB({**builders_fresh, "build_groups.py": 101})) == 1)
    check("listed rebuilds: the same build at 99 days passes",
          health.check_nightly_builders(BuildDB({**builders_fresh, "build_groups.py": 99})) == 0)
    check("listed rebuilds: a script name holding a colon keeps it",
          listed.get("ingest_uscis_sample.py:history") == 4, str(listed))
    check("listed rebuilds: the shortest of two budgets wins",
          health.listed_builders({"a": "run:x.py:100", "b": "run:x.py:3"}) == {"x.py": 3})
    check("nightly rebuilds: an unreadable table FAILS", health.check_nightly_builders(Locked()) == 1)

    check("gap sweep: a daily run probing holes passes", health.check_gap_sweep(GapDB(fresh)) == 0)
    check("gap sweep: never run is not a failure (it is new)",
          health.check_gap_sweep(GapDB([])) == 0)
    check("gap sweep: a run 5 days old FAILS",
          health.check_gap_sweep(GapDB([("ok", 1400, 5.2)] + fresh[1:])) == 1)
    check("gap sweep: 3 days old is inside the budget",
          health.check_gap_sweep(GapDB([("ok", 1400, 2.9)] + fresh[1:])) == 0)
    check("gap sweep: ZERO probes across three runs FAILS (held_serials broke)",
          health.check_gap_sweep(GapDB([("ok", 0, 0.4), ("ok", 0, 1.4), ("ok", 0, 2.4)])) == 1)
    check("gap sweep: zero probes on ONE run is not judged",
          health.check_gap_sweep(GapDB([("ok", 0, 0.4), ("ok", 900, 1.4)])) == 0)
    check("gap sweep: a capped `partial` run still counts as having run",
          health.check_gap_sweep(GapDB([("partial", 1200, 0.4)] + fresh[1:])) == 0)

    # --- the cap streak ---------------------------------------
    # A capped run is a job doing its work; three in a row is a job that is
    # not keeping up. The walk was capped every night for a week while the
    # frontier check read "ok". Warning only, so it must never return 1.
    import io as _io, contextlib as _ctx

    class StreakDB:
        def __init__(self, by_script):
            self.by_script = by_script   # script -> [note, ...], newest first
        def execute(self, sql, args=None):
            notes = self.by_script.get(args[0], [])[: args[1]]
            return {"response": {"result": {"rows": [[{"type": "text", "value": n}] for n in notes]}}}

    def streak(by_script):
        buf = _io.StringIO()
        with _ctx.redirect_stdout(buf):
            rc = health.check_cap_streak(StreakDB(by_script))
        return rc, buf.getvalue()

    walk = "ingest_case_status_direct.py --discover"
    capped = f"54 PERM + 144 PWD/LCA in 400 requests; {health.SWEEP_CAP_NOTE} (400) and resumes"
    budget = f"12 PERM in 900 requests; {health.BUDGET_NOTE} after 900 requests and resumes"
    edge = "31 PERM + 90 PWD/LCA in 212 requests; frontier 26267:258000 -> 26267:259100"
    rc, out = streak({walk: [capped] * 3})
    check("streak: three capped walks warn", rc == 0 and "::warning::the walk" in out, out)
    rc, out = streak({walk: [budget, capped, budget]})
    check("streak: a time-budget stop counts the same as a cap stop",
          "::warning::the walk" in out, out)
    rc, out = streak({walk: [edge, capped, capped]})
    check("streak: one walk that reached the edge clears it",
          "::warning" not in out and "1 of its last 3" in out, out)
    rc, out = streak({walk: [capped, capped]})
    check("streak: fewer than three runs is not judged", "::warning" not in out, out)
    full = "ingest_case_status_direct.py --full"
    slow = f"full: 444,110 cases; {health.BUDGET_NOTE} after asking 400,000 of 444,110, the rest wait for the next pass"
    rc, out = streak({full: [slow] * 3})
    check("streak: a full pass out of time three nights running warns",
          rc == 0 and "::warning::the full pass" in out, out)
    rc, out = streak({full: [slow, "full: 444,110 cases", slow]})
    check("streak: one full pass that got round clears it", "::warning::the full pass" not in out, out)
    rc, out = streak({"sweep_serial_gaps.py":
                      [f"probed 2997, found 2147; {health.SWEEP_CAP_NOTE} (600) and resumes"] * 3})
    check("streak: a capped gap sweep warns too", "::warning::the gap sweep" in out, out)
    check("streak: it never fails the check", rc == 0)

    # --- statuses no set classifies ---------------------------
    # Read as pending (safe), so warning only; but a finished case counted as
    # waiting is a wrong count everywhere (725 closed job orders, Oct 7 2026).
    class StatusDB:
        def __init__(self, unknown):
            self.unknown = unknown   # table -> [(status, n)]
        def execute(self, sql, args=None):
            table = sql.split(" FROM ")[1].split()[0]
            rows = [[{"type": "text", "value": st}, {"type": "integer", "value": str(n)}]
                    for st, n in self.unknown.get(table, [])]
            return {"response": {"result": {"rows": rows}}}

    def statuses(unknown):
        buf = _io.StringIO()
        with _ctx.redirect_stdout(buf):
            rc = health.check_unclassified_statuses(StatusDB(unknown))
        return rc, buf.getvalue()

    rc, out = statuses({"seasonal_case_status": [("ARCHIVED", 725)]})
    check("unclassified: a status in neither set warns and names it",
          rc == 0 and "::warning::H-2A, H-2B and CW-1" in out and "ARCHIVED (725)" in out, out)
    rc, out = statuses({})
    check("unclassified: every status classified reads ok, no warning",
          "::warning" not in out and out.count("every status on record is classified") == 3, out)

    # --- layoff states that have never loaded -------------------
    # No row means no budget to age past, so these warn by name every morning.
    from ingest_warn import DATASET as WARN_DATASET, STATES as WARN_STATES  # noqa: PLC0415

    class WarnRowsDB:
        def __init__(self, keys):
            self.keys = keys
        def execute(self, sql, args=None):
            rows = [[{"type": "text", "value": f"{WARN_DATASET}-{k}"}] for k in self.keys]
            return {"response": {"result": {"rows": rows}}}

    def warn_states(keys):
        buf = _io.StringIO()
        with _ctx.redirect_stdout(buf):
            rc = health.check_warn_states(WarnRowsDB(keys))
        return rc, buf.getvalue()

    loaded = [k for k in WARN_STATES if k != "la"]
    rc, out = warn_states(loaded)
    check("layoff states: one never loaded warns and names it",
          rc == 0 and "::warning::Layoff notices have never loaded for 1 state(s): Louisiana" in out, out)
    rc, out = warn_states(list(WARN_STATES))
    check("layoff states: every state loaded reads ok, no warning", "::warning" not in out, out)

    check_freshness_verdict()
    check_capped_partial_is_not_broken()
    check_frequent_reader_one_partial_is_a_watch()
    check_one_source_of_many_is_a_watch()
    check_hand_read_figures()
    check_the_fee_schedule_edition()
    check_the_watched_alerts()
    check_consular_record()
    check_browser_timer_heartbeats()
    check_main_combines_every_check()
    check_freshness_rows_read_plainly()
    check_no_maximum_age_is_never_stale()
    check_layoff_lists_wait_on_employers()
    check_wage_views_rules()
    check_lca_numbers_rules()
    check_lca_years_rules()
    check_coverage_rules()
    check_typed_perm_quarters_rules()
    check_a_stopped_daily_loader_fails_within_days()
    check_case_index_catches_up()
    check_a_loader_writing_far_less_warns()
    check_a_refused_refresh_is_never_a_watch()
    print(f"\n  {len(failures)} failure(s)")
    return 1 if failures else 0


# --- The stale split: warn on a late source, fail on a dead ingest
def check_freshness_verdict() -> None:
    g = health.SOURCE_PAUSED_GRACE
    late = ("processing-times", 14, 10, "flag.dol.gov")            # DOL late: watch
    dead = ("i485-inventory (has not RUN)", 30, 14, "uscis.gov")   # ours: fail
    silent = ("processing-times", 10 * g + 1, 10, "flag.dol.gov")  # past grace: fail
    edge = ("processing-times", 10 * g, 10, "flag.dol.gov")        # at grace: watch
    failing, watching = health.freshness_verdict([late, dead, silent, edge])
    check("a source merely late is watched, not failed", late in watching)
    check("an ingest that has not run fails", dead in failing)
    check("a source silent past the grace fails", silent in failing)
    check("exactly at the grace boundary still watches", edge in watching)
    check("every row lands in exactly one bucket",
          len(failing) + len(watching) == 4 and not set(failing) & set(watching))
    check("grace is measured, not zero", g >= 2)


# --- Figures read by hand from USCIS's challenged page ------
def check_hand_read_figures() -> None:
    d = datetime.date
    check("fresh hand-read figures are fine", health.hand_read_verdict(d(2026, 9, 26), d(2026, 12, 1)) == "ok")
    check("past USCIS's own window they warn",
          health.hand_read_verdict(d(2026, 9, 26), d(2026, 9, 26) + datetime.timedelta(days=health.HAND_READ_WARN_DAYS + 1)) == "warn")
    check("unrefreshed for most of a year they fail",
          health.hand_read_verdict(d(2026, 9, 26), d(2026, 9, 26) + datetime.timedelta(days=health.HAND_READ_FAIL_DAYS + 1)) == "fail")
    check("the real file's date is readable and current",
          health.check_hand_read_figures(today=d(2026, 9, 27)) == 0)
    check("warn comes before fail", health.HAND_READ_WARN_DAYS < health.HAND_READ_FAIL_DAYS)


# --- The hand-kept consular pause record --------------------
def check_the_fee_schedule_edition() -> None:
    """A fee schedule newer than our typed fees fails and names it; the same one, an older one or none yet doesn't."""
    typed = re.search(r'edition: "([^"]+)"', health.FEE_SCHEDULE.read_text())[1]

    def said(entry) -> tuple[int, str]:
        class DB:
            def query(self, sql, params=()):  # noqa: ARG002
                return []
        real = lib_db.read_doc
        lib_db.read_doc = lambda db, key: {"forms": {"G-1055": entry} if entry else {}}
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                return health.check_fee_schedule(DB()), out.getvalue()
        finally:
            lib_db.read_doc = real
    entry = lambda edition: {"edition": edition, "day": "2099-01-02"}  # noqa: E731
    check("our own edition passes", said(entry(typed))[0] == 0, said(entry(typed))[1])
    code, out = said(entry("01/01/68"))
    check("a newer fee schedule fails, named", code == 1 and "edition 01/01/68" in out and typed in out, out)
    check("an older one passes", said(entry("01/06/25"))[0] == 0)
    code, out = said(entry(None))
    check("one whose date couldn't be read fails", code == 1 and "couldn't be read" in out, out)
    check("before the first read it passes", said(None)[0] == 0)


def check_the_watched_alerts() -> None:
    """An alert reworded or taken down is a warning that names the page; the words we read, and a day-old read, say nothing."""
    import ingest_uscis_news as news
    ours = news.watched_alerts()[0]
    today = datetime.date(2099, 1, 10)

    def said(doc) -> str:
        real = lib_db.read_doc
        lib_db.read_doc = lambda db, key: doc
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                code = health.check_watched_alerts(None, today)
        finally:
            lib_db.read_doc = real
        check("a watched alert never fails the run", code == 0)
        return out.getvalue()
    doc = lambda text, day="2099-01-09": {"read_on": day, "alerts": {ours["key"]: {"text": text, "since": "2099-01-09"}}}  # noqa: E731
    check("our own words say nothing", said(doc(ours["text"])) == "", said(doc(ours["text"])))
    out = said(doc(ours["text"].replace("denied", "granted")))
    check("new words warn, with the page and the file to correct",
          out.startswith("::warning::USCIS changed") and ours["url"] in out and ours["used_by"][0] in out, out)
    check("an alert taken down warns", "took down its alert" in said(doc("")))
    check("a read that stopped warns", "last read 5 days ago" in said(doc(ours["text"], "2099-01-05")))
    check("four days is still fine", said(doc(ours["text"], "2099-01-06")) == "")


def check_consular_record() -> None:
    import contextlib
    import io
    import tempfile

    def say(today, text=None):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            if text is None:
                rc = health.check_consular_facts(today=today)
            else:
                with tempfile.TemporaryDirectory() as tmp:
                    f = pathlib.Path(tmp) / "facts.json"
                    f.write_text(text)
                    rc = health.check_consular_facts(today=today, path=f)
        return rc, buf.getvalue()

    real = json.loads(health.CONSULAR_FACTS.read_text())["pause"]
    due = datetime.date.fromisoformat(real["recheckBy"])
    rc, out = say(due)
    check("consular record: on its re-read day it reads ok", rc == 0 and "::warning" not in out, out)
    rc, out = say(due + datetime.timedelta(days=1))
    check("consular record: a day past its re-read day it warns, never fails",
          rc == 0 and "::warning::" in out and "re-read" in out, out)
    rc, out = say(due, '{"pause": {"status": "paused"}}')
    check("consular record: a record missing its dates warns", rc == 0 and "unreadable" in out, out)
    rc, out = say(due, "not json")
    check("consular record: a broken file warns", rc == 0 and "unreadable" in out, out)


# --- Browser timers check in on every firing (Nov 3 2026)
def check_browser_timer_heartbeats() -> None:
    import contextlib
    import io
    from lib_sqlite_shim import SplitSqlite

    def say(rows):
        db = SplitSqlite()
        db.script(["CREATE TABLE ingest_runs (script TEXT, status TEXT, note TEXT, finished_at INTEGER)"])
        for script, note, hours_ago in rows:
            db.execute("INSERT INTO ingest_runs VALUES (?, 'ok', ?, ?)",
                       [script, note, int(health.NOW_MS - hours_ago * 3_600_000)])
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = health.check_browser_timers(db)
        return rc, buf.getvalue()

    fresh = [(f"browser-timer:{n}", "checked, nothing due", 3) for n in health.BROWSER_TIMERS]
    rc, out = say(fresh)
    check("browser timers: every timer checked in today reads ok", rc == 0 and "::warning" not in out, out)
    rc, out = say(fresh[1:])
    first = next(iter(health.BROWSER_TIMERS))
    check("browser timers: one that never checked in warns, never fails",
          rc == 0 and f"The browser timer {first}" in out and "never checked in" in out, out)
    rc, out = say([("browser-timer:bulletin-read", "checked", 3 * 24)] + fresh[1:])
    check("browser timers: three days without a heartbeat warns that it stopped",
          rc == 0 and "bulletin-read" in out and "probably ended" in out, out)
    rc, out = say([("browser-timer:uscis-times", "checked", 6 * 24)] + [r for r in fresh if "uscis-times" not in r[0]])
    check("browser timers: a weekly timer six days on is still within its week", "::warning" not in out, out)
    rc, out = say([("browser-timer:iv-tool-read", "could not read travel.state.gov: Chrome isn't connected", 2)]
                  + [r for r in fresh if "iv-tool-read" not in r[0]])
    check("browser timers: a run that couldn't read its page warns with the reason",
          rc == 0 and "couldn't read" in out and "Chrome isn't connected" in out, out)
    rc, out = say([("browser-timer:gsc-round", "checked", 50), ("browser-timer:gsc-round", "checked", 2)]
                  + [r for r in fresh if "gsc-round" not in r[0]])
    check("browser timers: the newest heartbeat decides", "::warning" not in out, out)

    # A timer before its first run isn't missing (Nov 23 2026: visastats-read read "never checked in" the morning
    # its first run was due, at 12:23 PM).
    from zoneinfo import ZoneInfo
    today = datetime.datetime.fromtimestamp(health.NOW_MS / 1000, ZoneInfo("America/New_York")).date()
    check("browser timers: visastats-read reads daily (Nov 23 2026), so it's allowed two days and has run",
          health.BROWSER_TIMERS["visastats-read"][1:] == (2, None), str(health.BROWSER_TIMERS["visastats-read"]))
    label, days, first_due = health.BROWSER_TIMERS["visastats-read"]
    others = [r for r in fresh if "visastats-read" not in r[0]]
    try:
        health.BROWSER_TIMERS["visastats-read"] = (label, days, today.isoformat())
        rc, out = say(others)
        check("browser timers: one not yet past its first due day and allowance reads ok, naming the day",
              rc == 0 and "::warning" not in out and f"first runs {today.isoformat()}" in out, out)
        health.BROWSER_TIMERS["visastats-read"] = (label, days, (today - datetime.timedelta(days=days + 1)).isoformat())
        rc, out = say(others)
        check("browser timers: one past its first due day and allowance that never checked in warns",
              "The browser timer visastats-read" in out and "never checked in" in out, out)
    finally:
        health.BROWSER_TIMERS["visastats-read"] = (label, days, first_due)

    # A round that holds itself on purpose says "held: <reason>": OK within its allowance, a warning after it.
    gsc = [r for r in fresh if "gsc-round" not in r[0]]
    rc, out = say([("browser-timer:gsc-round", "held: the owner paused the round", 3),
                   ("browser-timer:gsc-round", "held: the owner paused the round", 30)] + gsc)
    check("browser timers: a round held within its allowance reads ok and says why",
          rc == 0 and "::warning" not in out and "the owner paused the round" in out, out)
    rc, out = say([("browser-timer:gsc-round", "held: the owner paused the round", 3),
                   ("browser-timer:gsc-round", "held: the owner paused the round", 30),
                   ("browser-timer:gsc-round", "held: the owner paused the round", 60)] + gsc)
    check("browser timers: a round held past its allowance warns, with the reason",
          rc == 0 and "::warning::The browser timer gsc-round" in out and "held for" in out
          and "the owner paused the round" in out, out)
    rc, out = say([("browser-timer:gsc-round", "held: the owner paused the round", 3),
                   ("browser-timer:gsc-round", "loaded 11 page requests", 30),
                   ("browser-timer:gsc-round", "held: the owner paused the round", 60)] + gsc)
    check("browser timers: a hold is counted from the heartbeat after the last round that ran",
          "::warning" not in out, out)
    here = pathlib.Path(__file__).resolve().parent
    runner = (here / "oracle" / "bin" / "permtracker-uscis").read_text()
    for name in health.BROWSER_TIMERS:
        check(f"browser timers: the runner accepts {name}'s heartbeat", name in runner.split("browser-check)")[-1][:600],
              "missing from the runner's browser-check case")


# --- A `partial` that names the sweep's cap is a designed stop
def check_capped_partial_is_not_broken() -> None:
    # Both producers of the phrase are pinned: a third spelling would silently
    # un-tolerate whichever row it wrote.
    here = pathlib.Path(__file__).resolve().parent
    for producer in ("sweep_serial_gaps.py", "ingest_case_status_direct.py"):
        m = re.search(r'^CAP_NOTE = "([^"]+)"', (here / producer).read_text(), re.M)
        check(f"the reader's cap phrase is byte-identical to {producer}'s CAP_NOTE",
              bool(m) and m.group(1) == health.SWEEP_CAP_NOTE,
              m.group(1) if m else "no CAP_NOTE found")
    m = re.search(r'^BUDGET_NOTE = "([^"]+)"',
                  (here / "ingest_case_status_direct.py").read_text(), re.M)
    check("the reader's budget phrase is byte-identical to the walk's BUDGET_NOTE",
          bool(m) and m.group(1) == health.BUDGET_NOTE, m.group(1) if m else "no BUDGET_NOTE found")
    capped_note = f"probed 2998, found 2113; {health.SWEEP_CAP_NOTE} (600) and resumes"
    check("a partial run that stopped on its own cap does not fail the check",
          run([("sweep_serial_gaps.py", "partial", capped_note, int(NOW) - 3 * 3_600_000)]) == 0)
    check("a partial run WITHOUT the cap phrase still fails",
          run([("sweep_serial_gaps.py", "partial", "probed 2998, found 2113", int(NOW) - 3 * 3_600_000)]) == 1)


def check_frequent_reader_one_partial_is_a_watch() -> None:
    """A reader that runs every few hours and finishes `partial` once after a clean run (one refused fetch) is a watch:
    its next run decides (Dec 10 2026, ingest_flag_notice failed the whole morning check). Two in a row, a reader that
    runs less often, a capped or refresh-refused run, and a `failed` run keep their verdicts."""
    import contextlib
    import io

    def said(rows) -> tuple[int, str]:
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = run(rows)
        return code, buf.getvalue()

    def notice(hours_ago: float, status: str = "ok", note: str = "read 3 notices") -> tuple:
        return ("ingest_flag_notice.py", status, note, int(NOW - hours_ago * H))

    refused = "read 2 notices; refused: https://flag.dol.gov/news (403)"
    code, out = said([notice(1, "partial", refused), notice(4), notice(7), notice(10)])
    check("a frequent reader's one partial run after a clean one doesn't fail the check", code == 0, out[-300:])
    check("and it's named as a watch", any(l.startswith("::warning::") and "ingest_flag_notice.py" in l for l in out.splitlines()), out[-300:])
    code, out = said([notice(1, "partial", refused), notice(4, "partial", refused), notice(7), notice(10)])
    check("two partial runs in a row are a break", code == 1 and "RUNS BROKEN: 1" in out, out[-300:])
    code, _ = said([notice(1, "partial", refused), notice(1 + 48), notice(1 + 96)])
    check("a reader that runs every two days gets no leniency", code == 1)
    code, _ = said([notice(1, "failed", "crashed"), notice(4), notice(7)])
    check("a failed run is a break as before", code == 1)
    code, _ = said([notice(1, "partial", f"{health.REFRESH_REFUSED_NOTE}flag"), notice(4), notice(7)])
    check("a refresh the pages refused is a break as before", code == 1)


def check_one_source_of_many_is_a_watch() -> None:
    """ingest_warn.py reads 47 states. One state's page breaking is a watch that names it; the same state three runs
    in a row, or five states in one run, is a break. Everything else about a partial run stays a break."""
    import contextlib
    import io
    here = pathlib.Path(__file__).resolve().parent
    m = re.search(r'^PART_FAILED_NOTE = "([^"]+)"', (here / "ingest_warn.py").read_text(), re.M)
    check("the reader's part-failure phrase is byte-identical to ingest_warn's PART_FAILED_NOTE",
          bool(m) and m.group(1) == health.PART_FAILED_NOTE, m.group(1) if m else "no PART_FAILED_NOTE found")
    check("ingest_warn writes its note with the constant, never a second spelling",
          "PART_FAILED_NOTE}" in (here / "ingest_warn.py").read_text())
    day = 24 * H

    def warn(days_ago: int, failed=(), script="ingest_warn.py", status=None):
        # The run's real note, read from the server Nov 11 2026.
        note = "42 states, 12366 notices; site down or refusing: Tennessee"
        if failed:
            note += f"; {health.PART_FAILED_NOTE}{', '.join(failed)}"
        note += "; pruned 2 the source no longer lists; 3391 matched"
        return (script, status or ("partial" if failed else "ok"), note, int(NOW) - days_ago * day - 3 * H)

    def said(rows) -> tuple[int, str]:
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = run(rows)
        return code, buf.getvalue()

    code, out = said([warn(0, ["Wisconsin"]), warn(1), warn(2)])
    check("one state's first bad run doesn't fail the check", code == 0, out[-300:])
    check("and it's named as a watch, with how long it has failed",
          any(l.startswith("::warning::") and "Wisconsin" in l and "1 run" in l for l in out.splitlines()), out[-400:])
    code, out = said([warn(0, ["Wisconsin"]), warn(1, ["Wisconsin"]), warn(2)])
    check("two runs in a row is still a watch", code == 0 and "2 runs" in out, out[-300:])
    code, out = said([warn(0, ["Wisconsin"]), warn(1, ["Wisconsin"]), warn(2, ["Wisconsin"]), warn(3)])
    check(f"the same state {health.PART_STREAK} runs in a row is a break", code == 1 and "RUNS BROKEN: 1" in out, out[-300:])
    code, out = said([warn(0, ["Wisconsin"]), warn(1, ["Alabama"]), warn(2, ["Ohio"])])
    check("three different states on three runs is no streak", code == 0, out[-300:])
    code, out = said([warn(0, ["Wisconsin"]), warn(1), warn(2, ["Wisconsin"]), warn(3, ["Wisconsin"])])
    check("a clean run in between ends the streak", code == 0, out[-300:])
    many = ["Alabama", "Kansas", "Ohio", "Utah", "Wisconsin"][:health.PART_MANY]
    code, out = said([warn(0, many), warn(1)])
    check(f"{health.PART_MANY} states failing in one run is the reader breaking", code == 1, out[-300:])
    code, _ = said([warn(0, many[:health.PART_MANY - 1]), warn(1)])
    check(f"{health.PART_MANY - 1} states in one run is still a watch", code == 0)
    # The whole ingest dying is the workflow hook's `failed` row, and stays a break.
    code, _ = said([("ingest_warn.py", "failed", "WARN notices failed", int(NOW) - 3 * H), warn(1)])
    check("the whole ingest failing is a break", code == 1)
    code, _ = said([("ingest_warn.py", "partial", "42 states, 12366 notices; 3391 matched", int(NOW) - 3 * H)])
    check("a partial run that names no source is a break", code == 1)
    # The server's four states are their own run, with their own streak.
    code, out = said([warn(0, ["Nevada"], "ingest_warn.py:server"), warn(0), warn(1, ["Nevada"], "ingest_warn.py:server"),
                      warn(2, ["Nevada"], "ingest_warn.py:server")])
    check("the server's run counts its own streak", code == 1, out[-300:])
    # No other script gets the leniency: its `partial` naming a failure is a break, as before.
    code, _ = said([("check_watched_cases.py", "partial", "nothing watched; FAILED: perm", int(NOW) - 3 * H)])
    check("a partial run of any other script is still a break", code == 1)
    check("a name is read whole: 'Virginia' isn't inside 'West Virginia'",
          health.part_streaks([("partial", "x; FAILED: West Virginia; y", 2), ("partial", "x; FAILED: Virginia; y", 1)])
          == {"West Virginia": 1})


CHECKS = ("check_runs", "check_frontier", "check_discovery_yield", "check_backfill", "check_gap_sweep",
          "check_nightly_builders",
          "check_watched", "check_daytime_pass", "check_lookup_demand", "check_coverage_stated", "check_precomputed_docs",
          "check_wage_views", "check_lca_numbers", "check_lca_years", "check_run_intervals",
          "check_case_index_fresh", "check_listed_datasets")


class RunRowsDB:
    """`ingest_runs` for the interval and row checks: (script, status, rows_written, finished_ms) rows, served in the
    column order each query names."""

    def __init__(self, rows):
        self.rows = rows

    def execute(self, sql, args=None):
        cutoff = int(args[0])
        keep = sorted((r for r in self.rows if r[3] >= cutoff and ("status = 'ok'" not in sql or r[1] == "ok")),
                      key=lambda r: -r[3])
        cell = lambda v: {"type": "null"} if v is None else {"type": "text", "value": str(v)}  # noqa: E731
        if sql.startswith("SELECT script, finished_at"):
            out = [[cell(r[0]), cell(r[3])] for r in keep]
        else:
            out = [[cell(r[0]), cell(r[2]), cell(r[3])] for r in keep]
        return {"response": {"result": {"rows": out}}}


class IndexDB:
    """The two reads check_case_index_fresh makes: is the index holding cases, and its newest clean catch-up."""

    def __init__(self, held: bool, newest_ms: int | None, fail: str | None = None) -> None:
        self.held, self.newest, self.fail = held, newest_ms, fail

    def execute(self, sql: str, args=None, **_kw):
        if self.fail and ("case_search" in sql if self.fail != "runs" else "ingest_runs" in sql):
            raise RuntimeError(self.err)
        if "FROM case_search" in sql:
            rows = [[{"type": "integer", "value": "1"}]] if self.held else []
        else:
            rows = [[{"type": "null"} if self.newest is None else {"type": "integer", "value": str(self.newest)}]]
        return {"response": {"result": {"cols": [], "rows": rows}}}

    err = "libsql error: connection refused"


def check_case_index_catches_up() -> None:
    """Dec 2 2026: the full search reads the case index, caught up every 15 minutes. A stopped catch-up, or a search
    database that can't be read, fails the health check; an index not built yet doesn't."""
    import contextlib
    import io

    def verdict(db):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = health.check_case_index_fresh(db, now_ms=NOW)
        return code, out.getvalue()

    minute = 60_000
    code, said = verdict(IndexDB(held=False, newest_ms=None))
    check("index: an empty index isn't judged", code == 0 and "not built yet" in said, said)
    code, said = verdict(IndexDB(held=True, newest_ms=int(NOW - 10 * minute)))
    check("index: caught up ten minutes ago passes", code == 0 and "10 minutes ago" in said, said)
    code, said = verdict(IndexDB(held=True, newest_ms=int(NOW - 120 * minute)))
    check("index: two hours without a catch-up fails, with the age", code == 1 and "STOPPED CATCHING UP" in said
          and "120 minutes" in said, said)
    code, said = verdict(IndexDB(held=True, newest_ms=None))
    check("index: cases held and no catch-up at all fails, naming the timer", code == 1
          and "search-catchup.timer" in said, said)
    db = IndexDB(held=True, newest_ms=None, fail="index")
    db.err = "libsql error: no such table: case_search"
    code, said = verdict(db)
    check("index: no table yet passes", code == 0 and "no table yet" in said, said)
    code, said = verdict(IndexDB(held=True, newest_ms=None, fail="index"))
    check("index: a search database that can't be read fails", code == 1, said)


def check_a_stopped_daily_loader_fails_within_days() -> None:
    """A loader that runs about daily is due again within about three days, whatever its dataset's budget: the
    freshness rows' own limit (twice the budget, at least a week) let a daily loader stop for months unseen."""
    import contextlib
    import io

    day = 86_400_000

    def daily(script, last_days_ago, *, every=1, days=20, weekdays_only=False):
        rows = []
        for i in range(days):
            t = int(NOW - (last_days_ago + i * every) * day)
            if weekdays_only and datetime.datetime.fromtimestamp(t / 1000).weekday() >= 5:
                continue
            rows.append((script, "ok", 10, t))
        return rows

    def verdict(rows):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = health.check_run_intervals(RunRowsDB(rows))
        return code, out.getvalue()

    code, said = verdict(daily("ingest_debarments.py", 0.5))
    check("intervals: a daily loader that ran this morning passes", code == 0 and "1 loaders run about daily" in said, said)
    code, said = verdict(daily("ingest_debarments.py", 4))
    check("intervals: a daily loader quiet for four days fails, named with its numbers",
          code == 1 and "OUR INGEST HAS STOPPED running for: ingest_debarments.py (last ran 4.0 days ago" in said, said)
    code, said = verdict(daily("ingest_debarments.py", 2.5))
    check("intervals: two and a half days is inside a daily loader's three", code == 0, said)
    code, said = verdict(daily("ingest_osha.py", 6, every=7, days=6))
    check("intervals: a weekly loader isn't judged as a daily one", code == 0 and "0 loaders run about daily" in said, said)
    code, said = verdict(daily("ingest_pwd_status_direct.py --backfill", 9))
    check("intervals: a mode that runs until its work is done is never expected again", code == 0, said)
    code, said = verdict(daily("ingest_case_status_direct.py --docs", 5))
    check("intervals: an exempt key, with its reason, is never expected again", code == 0, said)
    code, said = verdict(daily("ingest_visa_bulletin.py", 32))
    check("intervals: the bulletin's direct read, refused by State since Nov 2 2026 and read in a browser since, "
          "is never expected again", code == 0, said)
    code, said = verdict(daily("browser-timer:bulletin-read", 9))
    check("intervals: the Mac's browser timers are left to their own check", code == 0, said)
    code, said = verdict([r for r in daily("probe.py", 9, days=3)])
    check("intervals: a job run a few times by hand is never expected again", code == 0, said)
    # A loader that skips weekends: Friday to Monday is three days and passes; its interval stretches to cover it.
    got = health.run_interval([int(NOW - d * day) for d in (3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 17, 18, 19)], NOW)
    check("intervals: a weekday loader's weekend gap stretches its own interval past three days",
          got is not None and got[1] == 4.5, str(got))
    # Dec 8 2026: build_h1b_ranks.py runs about monthly (the H-1B hub's load on the 20th, the disclosure workflow on the
    # 10th) but ran by hand in bursts while it was built: Nov 4, 5, 10, 20, 21 and 22 in the window, gaps whose median
    # is one day, so it was judged daily and failed the morning check 15.9 days after its last run.
    burst = [int(NOW - d * day) for d in (34, 33, 28, 18, 17, 16)]
    check("intervals: a monthly job run in bursts is never judged daily (its days cover a third of its span)",
          health.run_interval(burst, NOW) is None, str(health.run_interval(burst, NOW)))
    check("intervals: a run written by a failure hook counts as a run too",
          verdict(daily("ingest_debarments.py", 4) + [("ingest_debarments.py", "failed", None, int(NOW - day / 2))])[0] == 0)


def check_a_loader_writing_far_less_warns() -> None:
    """A loader whose newest clean run wrote under half the rows of its clean run before, on a steady record, is a
    warning the morning report shows; one that swings on its own, or is exempt, is never compared."""
    import contextlib
    import io

    def runs(script, counts, status="ok"):
        # counts newest first, one run a day
        return [(script, status, n, int(NOW - (i + 0.5) * 86_400_000)) for i, n in enumerate(counts)]

    def verdict(rows):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = health.check_row_drops(RunRowsDB(rows))
        return code, out.getvalue()

    code, said = verdict(runs("ingest_debarments.py", [300, 820, 800, 790, 810]))
    check("rows: a steady loader writing under half its last run warns, and never fails",
          code == 0 and "::warning::ingest_debarments.py's newest clean run wrote 300 rows, under half the 820" in said, said)
    code, said = verdict(runs("ingest_debarments.py", [500, 820, 800, 790, 810]))
    check("rows: a dip that keeps more than half is no warning", "::warning::" not in said, said)
    code, said = verdict(runs("build_h1b_ranks.py", [10, 900, 40, 600, 2000]))
    check("rows: a loader whose count swings on its own is never compared", "::warning::" not in said, said)
    code, said = verdict(runs("ingest_whd.py", [3, 900, 950, 920, 910]))
    check("rows: an exempt loader is never compared, and the line names the exempt ones",
          "::warning::" not in said and "ingest_whd.py" in said, said)
    code, said = verdict(runs("ingest_oflc_wages.py", [0, 678500, 678500, 680832, 612203]))
    check("rows: the wage-level files' loader writes only a year whose file changed, so a month with none is no warning",
          "::warning::" not in said and "ingest_oflc_wages.py" in said, said)
    code, said = verdict(runs("build_groups.py", [10, 60, 55, 58, 61]))
    check("rows: a loader writing a few dozen rows is never compared", "::warning::" not in said, said)
    code, said = verdict(runs("ingest_debarments.py", [300, 820, 800, 790]))
    check("rows: too few clean runs to call the record steady is no warning", "::warning::" not in said, said)
    code, said = verdict(runs("ingest_debarments.py", [820, 800, 790, 810, 805]) + [("ingest_debarments.py", "failed", 0, int(NOW - 0.1 * 86_400_000))])
    check("rows: a failed run is check_runs' to report, never compared here", "::warning::" not in said, said)


def check_a_refused_refresh_is_never_a_watch() -> None:
    """A loader whose pages refused the refresh records `partial`; on the layoff notices' run, which also names the
    states it couldn't parse, that must still be a break and never a one-state watch."""
    import contextlib
    import io
    import lib_dol_records

    check("refresh: the health check's note is the loaders' note, byte for byte",
          health.REFRESH_REFUSED_NOTE == lib_dol_records.NOT_REFRESHED)
    note = f"40 states; FAILED: Alabama; 3 employer pages moved, {lib_dol_records.NOT_REFRESHED}the refresh answered 403"
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = run([("ingest_warn.py", "partial", note, int(NOW - H))])
    check("refresh: a refused refresh breaks the run even beside one state's parse failure", code == 1, out.getvalue())


def check_main_combines_every_check() -> None:
    """main() goes red when any one check does: dropping one from its final
    `or` used to leave every test green."""
    import contextlib
    import io

    class FreshDB:
        def execute(self, sql, args=None):
            today = today_et().isoformat()
            return {"response": {"result": {"rows": [[
                {"type": "text", "value": "perm-case-status"}, {"type": "text", "value": today},
                {"type": "integer", "value": "3"}, {"type": "text", "value": "DOL"},
                {"type": "text", "value": "Daily"}, {"type": "integer", "value": str(int(NOW))}]]}}}

    saved = {name: getattr(health, name) for name in CHECKS + ("Database", "check_cap_streak",
                                                              "check_unclassified_statuses", "check_warn_states",
                                                              "check_hand_read_figures", "check_consular_facts", "check_typed_perm_quarters", "check_row_drops")}
    try:
        health.Database = FreshDB
        for name in ("check_cap_streak", "check_unclassified_statuses", "check_warn_states", "check_hand_read_figures",
                     "check_consular_facts", "check_typed_perm_quarters", "check_row_drops"):
            setattr(health, name, lambda *a: 0)
        for name in CHECKS:
            setattr(health, name, lambda db: 0)
        with contextlib.redirect_stdout(io.StringIO()):
            clean = health.main()
        check("main: every check clean is a pass", clean == 0, str(clean))
        for name in CHECKS:
            for other in CHECKS:
                setattr(health, other, lambda db: 0)
            setattr(health, name, lambda db: 1)
            with contextlib.redirect_stdout(io.StringIO()):
                rc = health.main()
            check(f"main: {name} failing alone fails the run", rc == 1, str(rc))
    finally:
        for name, fn in saved.items():
            setattr(health, name, fn)


def check_typed_perm_quarters_rules() -> None:
    """The green card line's typed PERM medians stopped at FY2026 Q3 while FY2026 Q4's file was loaded, so recent
    receipts used Q3's 440 days for Q4's 336 (Nov 25 2026). The morning check warns when the table falls behind."""
    import contextlib
    import io

    q = health.decision_quarter
    check("typed quarters: Sep 30 is the fiscal year's fourth quarter", q(datetime.date(2026, 9, 30)) == (2026, 4))
    check("typed quarters: Oct 1 starts the next fiscal year", q(datetime.date(2026, 10, 1)) == (2027, 1))
    check("typed quarters: Jan 2 is the second quarter", q(datetime.date(2026, 1, 2)) == (2026, 2))
    v = health.typed_quarters_verdict
    check("typed quarters: a newer decision quarter is behind", v((2026, 3), datetime.date(2026, 9, 30)) == "behind")
    check("typed quarters: the same quarter is ok", v((2026, 4), datetime.date(2026, 9, 30)) == "ok")
    check("typed quarters: nothing read is unread", v(None, datetime.date(2026, 9, 30)) == "unread")

    class OneDate:
        def __init__(self, day):
            self.day = day

        def execute(self, sql, args=None):
            return {"response": {"result": {"rows": [[{"type": "text", "value": self.day}]]}}}

    def run(day):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = health.check_typed_perm_quarters(OneDate(day))
        return code, out.getvalue()

    code, said = run("2026-09-30")
    check("typed quarters: the real table holds FY2026 Q4, so decisions through Sep 30 are ok",
          code == 0 and "through FY2026 Q4" in said and "::warning::" not in said, said)
    code, said = run("2026-12-15")
    check("typed quarters: a loaded FY2027 Q1 file warns, naming both quarters, and never fails the run",
          code == 0 and "::warning::" in said and "FY2026 Q4" in said and "FY2027 Q1" in said, said)


def check_freshness_rows_read_plainly() -> None:
    """Two rows the morning report misread on Nov 16 2026. The hand-kept I-140 ranges had a freshness row nothing
    stamped (Aug 17, while i140ProcessingTimes.ts was read Oct 31), so it warned "the agency has not republished"
    about figures we read by hand; the hand-read check dates those from the file. And a source that hasn't
    republished printed STALE in the table beside its own "watching" line."""
    import contextlib
    import io

    today = today_et()
    # Past the quarterly file's budget (lib_db.QUARTERLY_FILE_MAX_AGE_DAYS), which holds whatever a row was stamped
    # with: the row below still carries the 135 that warned on Nov 17 2026 at 140 days.
    old = (today - datetime.timedelta(days=health.QUARTERLY_FILE_MAX_AGE_DAYS + 10)).isoformat()
    nov17 = (today - datetime.timedelta(days=140)).isoformat()
    recent = str(int(NOW) - 86_400_000)

    class Rows:
        def execute(self, sql, args=None):
            def row(ds, as_of, budget, fetched):
                return [{"type": "text", "value": ds}, {"type": "text", "value": as_of},
                        {"type": "integer", "value": str(budget)}, {"type": "text", "value": "an agency"},
                        {"type": "text", "value": "Quarterly"}, {"type": "integer", "value": fetched}]
            return {"response": {"result": {"rows": [
                row("daily-decisions", old, 135, recent),
                row("entities", nov17, 135, recent),
                row("uscis-i140-times", (today - datetime.timedelta(days=91)).isoformat(), 90, recent)]}}}

    saved = {name: getattr(health, name) for name in CHECKS + ("Database", "check_cap_streak",
                                                              "check_unclassified_statuses", "check_warn_states",
                                                              "check_hand_read_figures", "check_consular_facts", "check_typed_perm_quarters", "check_row_drops")}
    try:
        health.Database = Rows
        for name in ("check_cap_streak", "check_unclassified_statuses", "check_warn_states", "check_hand_read_figures",
                     "check_consular_facts", "check_typed_perm_quarters", "check_row_drops"):
            setattr(health, name, lambda *a: 0)
        for name in CHECKS:
            setattr(health, name, lambda db: 0)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = health.main()
        out = buf.getvalue()
    finally:
        for name, fn in saved.items():
            setattr(health, name, fn)
    table = {l.split()[0]: l for l in out.splitlines() if l.startswith(("daily-decisions ", "uscis-i140-times "))}
    check("freshness: a source wait reads 'waiting' in the table, not STALE",
          "waiting" in table.get("daily-decisions", "") and "STALE" not in table.get("daily-decisions", ""), out)
    check("freshness: and keeps its warning, in the words the morning report reads",
          "::warning::daily-decisions" in out and dm.SOURCE_WAIT in out, out)
    check("freshness: the hand-kept I-140 row is left to the hand-read check",
          "hand-read check" in table.get("uscis-i140-times", "") and "::warning::uscis-i140-times" not in out, out)
    check("freshness: a run with only source waits is green", rc == 0, str(rc))
    check("freshness: a quarterly row 140 days old is within the quarterly file's budget, whatever it was stamped",
          "::warning::entities" not in out and "STALE" not in next((l for l in out.splitlines() if l.startswith("entities ")), ""), out)


def check_layoff_lists_wait_on_employers() -> None:
    """A state's layoff-notice list is employers' notices, not an agency's publication: a month with no new notice
    is ordinary, so it's one plain line in the table and never a warning, while the list is read on time (Nov 23
    2026: these filled the report's WATCH block). A read that stopped still fails."""
    import contextlib
    import io

    today = today_et()
    quiet_since = (today - datetime.timedelta(days=60)).isoformat()
    recent = str(int(NOW) - 86_400_000)
    stopped = str(int(NOW) - 70 * 86_400_000)

    def table(rows):
        class Rows:
            def execute(self, sql, args=None):
                def row(ds, as_of, budget, fetched):
                    return [{"type": "text", "value": ds}, {"type": "text", "value": as_of},
                            {"type": "integer", "value": str(budget)}, {"type": "text", "value": "a state"},
                            {"type": "text", "value": "Weekly"}, {"type": "integer", "value": fetched}]
                return {"response": {"result": {"rows": [row(*r) for r in rows]}}}

        saved = {name: getattr(health, name) for name in CHECKS + ("Database", "check_cap_streak",
                                                                  "check_unclassified_statuses", "check_warn_states",
                                                                  "check_hand_read_figures", "check_consular_facts", "check_typed_perm_quarters", "check_row_drops")}
        try:
            health.Database = Rows
            for name in ("check_cap_streak", "check_unclassified_statuses", "check_warn_states",
                         "check_hand_read_figures", "check_consular_facts", "check_typed_perm_quarters", "check_row_drops"):
                setattr(health, name, lambda *a: 0)
            for name in CHECKS:
                setattr(health, name, lambda db: 0)
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc = health.main()
        finally:
            for name, fn in saved.items():
                setattr(health, name, fn)
        return rc, buf.getvalue()

    rc, out = table([("warn-notices-al", quiet_since, 30, recent)])
    line = next((l for l in out.splitlines() if l.startswith("warn-notices-al ")), "")
    check("layoff lists: a quiet state's list says when its newest notice is from and when the list was read",
          f"no new notice since {quiet_since}" in line and "list read" in line and line.endswith("ok"), out)
    check("layoff lists: and it's never a warning or a source wait", "::warning::warn-notices" not in out
          and dm.SOURCE_WAIT not in out and rc == 0, out)
    kept = [l for l in dm.health_lines(out) if "warn-notices" in l]
    check("layoff lists: the morning report keeps nothing of it", kept == [], str(kept))
    # The plain line is the routing list's ingest.layoffs-quiet on the admin page; moved to the report, the quiet list
    # is judged like any other source again.
    check("layoff lists: the routing list keeps a quiet list on the admin page",
          health.ROUTES.channel("ingest.layoffs-quiet") == "admin")
    doc = json.loads((pathlib.Path(health.__file__).parent / "data" / "alert_routes.json").read_text())
    for r in doc["routes"]:
        if r["id"] == "ingest.layoffs-quiet":
            r["channel"] = "report"
    real = health.ROUTES
    health.ROUTES = health.alert_routes.Routes(doc)
    try:
        _, moved = table([("warn-notices-al", quiet_since, 30, recent)])
    finally:
        health.ROUTES = real
    check("layoff lists: moved to the report, a quiet list is a source wait again",
          f"no new notice since {quiet_since}" not in moved and "warn-notices-al" in moved, moved)
    rc, out = table([("warn-notices-tx", (today - datetime.timedelta(days=100)).isoformat(), 30, stopped)])
    check("layoff lists: a list our reader stopped reading still fails", rc == 1 and "warn-notices-tx (has not RUN)" in out,
          out)


def check_no_maximum_age_is_never_stale() -> None:
    """A source typed in by hand (Facebook groups' posts, Nov 20 2026) loads only when there are posts to add, so its
    row has no maximum age (NULL, lib_db.stamp_freshness): months without a load are no alarm. A NULL beside a date
    that can't be read is still unreadable."""
    import contextlib
    import io

    long_ago = (today_et() - datetime.timedelta(days=400)).isoformat()
    a_year_ago_ms = str(int(NOW) - 365 * 86_400_000)

    def say(rows) -> tuple[int, str]:
        class Rows:
            def execute(self, sql, args=None):
                return {"response": {"result": {"rows": [[
                    {"type": "text", "value": ds}, {"type": "text", "value": as_of},
                    {"type": "null"} if budget is None else {"type": "integer", "value": str(budget)},
                    {"type": "text", "value": "https://www.facebook.com/groups"},
                    {"type": "text", "value": "by hand"},
                    {"type": "integer", "value": a_year_ago_ms}] for ds, as_of, budget in rows]}}}

        saved = {name: getattr(health, name) for name in CHECKS + ("Database", "check_cap_streak",
                                                                  "check_unclassified_statuses", "check_warn_states",
                                                                  "check_hand_read_figures", "check_consular_facts", "check_typed_perm_quarters", "check_row_drops")}
        try:
            health.Database = Rows
            for name in ("check_cap_streak", "check_unclassified_statuses", "check_warn_states",
                         "check_hand_read_figures", "check_consular_facts", "check_typed_perm_quarters", "check_row_drops"):
                setattr(health, name, lambda *a: 0)
            for name in CHECKS:
                setattr(health, name, lambda db: 0)
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                code = health.main()
            return code, buf.getvalue()
        finally:
            for name, fn in saved.items():
                setattr(health, name, fn)

    code, out = say([("community-posts-facebook", long_ago, None)])
    line = next((l for l in out.splitlines() if l.startswith("community-posts-facebook")), "")
    check("no maximum age: a row loaded 400 days ago, last run a year ago, is green", code == 0, out)
    check("no maximum age: the table says so, never STALE or UNREADABLE",
          "no maximum age" in line and "STALE" not in out and "UNREADABLE" not in out, out)
    code, out = say([("community-posts-facebook", "sometime", None)])
    check("no maximum age: a date it can't read is still unreadable", code == 1 and "UNREADABLE" in out, out)


def check_wage_views_rules() -> None:
    class Views:
        def __init__(self, rows):
            self.rows = rows

        def execute(self, sql, args=None):
            return {"response": {"result": {"rows": [[
                {"type": "text", "value": p}, {"type": "integer", "value": str(n)},
                {"type": "integer", "value": str(int(built))}] for p, n, built in self.rows]}}}

    import contextlib
    import io
    day_ago = NOW - 24 * H
    def v(rows):
        with contextlib.redirect_stdout(io.StringIO()):
            return health.check_wage_views(Views(rows))
    check("wage views: both programs current is a pass", v([("perm", 60, day_ago), ("lca", 400, day_ago)]) == 0)
    check("wage views: a missing program fails", v([("perm", 60, day_ago)]) == 1)
    check("wage views: too few views fails", v([("perm", 49, day_ago), ("lca", 400, day_ago)]) == 1)
    check("wage views: a build past its budget fails",
          v([("perm", 60, NOW - 126 * 24 * H), ("lca", 400, day_ago)]) == 1)



def check_lca_numbers_rules() -> None:
    """The LCA filings' own database file and the main file's list of their
    numbers (since Oct 19 2026): a list that falls behind, or an LCA file that
    reads empty, fails the check."""
    import contextlib
    import io
    from lib_sqlite_shim import SplitSqlite

    def counted(published: int, listed: int, with_list: bool = True) -> int:
        db = SplitSqlite()
        db.script(["CREATE TABLE lca_cases (case_number TEXT PRIMARY KEY, received_date TEXT)"])
        if with_list:
            db.script(["CREATE TABLE lca_case_numbers (case_number TEXT PRIMARY KEY, received_date TEXT)"])
        for n in range(published):
            db.execute("INSERT INTO lca_cases VALUES (?, ?)", [f"I-200-26001-{n:06d}", "2026-01-01"])
        for n in range(listed if with_list else 0):
            db.execute("INSERT INTO lca_case_numbers VALUES (?, ?)", [f"I-200-26001-{n:06d}", "2026-01-01"])
        with contextlib.redirect_stdout(io.StringIO()):
            return health.check_lca_numbers(db)
    check("lca numbers: a whole list is a pass", counted(5, 5) == 0)
    check("lca numbers: a list behind the table fails", counted(5, 4) == 1)
    check("lca numbers: an empty LCA table fails", counted(0, 0) == 1)
    check("lca numbers: no list at all fails", counted(5, 0, with_list=False) == 1)



def check_lca_years_rules() -> None:
    """The employer pages' H-1B year chart must reach the newest LCA decision's fiscal year."""
    import contextlib
    import io
    from lib_sqlite_shim import SplitSqlite

    def years(newest: str | None, built: int | None, with_table: bool = True) -> int:
        db = SplitSqlite()
        db.script(["CREATE TABLE lca_cases (case_number TEXT PRIMARY KEY, decision_date TEXT)"])
        if newest:
            db.execute("INSERT INTO lca_cases VALUES (?, ?)", ["I-200-26001-000001", newest])
        if with_table:
            db.script(["CREATE TABLE lca_cases_years (employer_slug TEXT, fy INTEGER, PRIMARY KEY (employer_slug, fy))"])
            if built is not None:
                db.execute("INSERT INTO lca_cases_years VALUES (?, ?)", ["acme", built])
        with contextlib.redirect_stdout(io.StringIO()):
            return health.check_lca_years(db)
    check("lca years: a chart through the newest decision's year is a pass", years("2026-06-30", 2026) == 0)
    check("lca years: a chart a year behind fails", years("2026-06-30", 2025) == 1)
    check("lca years: October starts the next fiscal year", years("2026-10-02", 2026) == 1)
    check("lca years: an empty chart fails", years("2026-06-30", None) == 1)
    check("lca years: no chart table fails", years("2026-06-30", None, with_table=False) == 1)
    check("lca years: no LCA decision at all fails", years(None, 2026) == 1)



def check_coverage_rules() -> None:
    """A community sheet's sentence is built from its entry in community_sheets.json, so a registered sheet is
    covered; a dataset with no sentence anywhere still fails (Nov 20 2026: 18 sheets read as missing)."""
    import contextlib
    import io

    here = pathlib.Path(health.__file__).resolve().parent
    typed = (here.parent / "src" / "lib" / "datasetCoverage.ts").read_text()
    # A sheet whose sentence is only built from the list, never typed (the San Fernando sheet has one of its own).
    sheet = next(s["key"] for s in json.loads((here / "data" / "community_sheets.json").read_text())["sheets"]
                 if f"community-sheet-{s['key']}" not in typed)

    def run(datasets: list[str]) -> tuple[int, str]:
        class DB:
            def execute(self, sql, args=None):
                return {"response": {"result": {"rows": [[{"type": "text", "value": d}] for d in datasets]}}}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = health.check_coverage_stated(DB())
        return code, out.getvalue()

    check("coverage: a sheet in community_sheets.json is covered", run([f"community-sheet-{sheet}", "perm-case-status"])[0] == 0)
    code, said = run([f"community-sheet-{sheet}", "a-dataset-nobody-described"])
    check("coverage: a dataset with no sentence still fails", code == 1 and "a-dataset-nobody-described" in said
          and f"community-sheet-{sheet}" not in said)
    check("coverage: a sheet no longer in the list is no longer covered", run(["community-sheet-not-a-real-sheet"])[0] == 1)

if __name__ == "__main__":
    sys.exit(main())
