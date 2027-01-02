#!/usr/bin/env python3
"""The USCIS sample's loader (ingest_uscis_sample.py, Batch 3, Nov 25 2026): what it accepts, refuses and changes.

    python3 scripts/test_ingest_uscis_sample.py
"""
from __future__ import annotations

import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_uscis_sample import (  # noqa: E402
    CASE_FIELDS, SampleError, block_mix, block_of, block_size, check_figures, diff_cases, is_block, is_repeat, reached_by_month,
    read_cases,
)

fails: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


def refused(fn, needle: str) -> bool:
    try:
        fn()
    except SampleError as exc:
        return needle in str(exc)
    return False


HEAD = ",".join(CASE_FIELDS) + "\n"
A = "EAC3512345678,I-485,approved,Case Was Approved,2026-11-25,2026-11-24,,daily\n"
B = "IOE0000000000,I-765,rfe,Request for Evidence Was Sent,2026-11-24,2026-11-20,2026-10,tracked\n"


def cases_file(text: str) -> str:
    f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False)
    f.write(text)
    f.close()
    return f.name


def test_read_cases():
    got = read_cases(cases_file(HEAD + A + B))
    check(set(got) == {"EAC3512345678", "IOE0000000000"}, "both rows read, keyed by receipt")
    check(got["IOE0000000000"]["grp"] == "rfe" and got["IOE0000000000"]["since_on"] == "2026-11-20", "fields kept")
    check(refused(lambda: read_cases(cases_file("receipt,form\n" + A)), "columns"), "another header is refused")
    check(refused(lambda: read_cases(cases_file(HEAD + A.replace("EAC3512345678", "EAC35"))), "receipt"),
          "a malformed receipt is refused")
    check(refused(lambda: read_cases(cases_file(HEAD + A.replace(",approved,", ",maybe,"))), "group"),
          "a group the site doesn't know is refused")
    check(read_cases(cases_file(HEAD + A.replace(",approved,", ",rejected,")))["EAC3512345678"]["grp"] == "rejected",
          "a rejected filing, an unnamed decision and an other status load (the checker's own groups)")
    check(refused(lambda: read_cases(cases_file(HEAD + A.replace("2026-11-24", "Nov 24"))), "day"),
          "a day that isn't YYYY-MM-DD is refused")


def test_block_of():
    """The one block rule, held to the same answers as convex/lib/receiptBlocks.ts (Nov 29 2026: paper receipts get
    block pages too)."""
    import json
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "receipt_block_cases.json")) as f:
        fixture = json.load(f)
    for c in fixture["receipts"]:
        check(block_of(c["receipt"]) == c["block"], f"{c['receipt']} is in {c['block']}")
    for c in fixture["blocks"]:
        check(is_block(c["block"]) == c["ok"], f"{c['block']} {'is' if c['ok'] else 'is not'} a block")
    check(block_of("IOE0000000000") == "IOE00000", "an online number's block is its first eight characters")
    check(block_of("EAC3590212345") == "EAC359021", "a paper lockbox number's block is its first nine characters")
    check(block_size("EAC359021") == 10_000 and block_size("IOE09366") == 100_000 and block_size("SRC35304") == 100_000,
          "a paper lockbox block spans 10,000 numbers, the others 100,000")


def test_check_figures():
    good = {"as_of": "2026-11-25", "cases": 1000, "by_month": {}, "by_block": {"IOE09366": {}}}
    check(check_figures(good, last={"as_of": "2026-11-24", "cases": 990}, cases_read=1000) is None, "a new day loads")
    check(check_figures(good, last=None, cases_read=1000) is None, "the first load loads")
    check(is_repeat(good, {"as_of": "2026-11-25", "cases": 1000}),
          "the same day again is a repeat, skipped")
    # A second export the same day, made after the last load, loads (Nov 26 2026: the morning's export missed a block
    # the census walked an hour later); the same export again is still a repeat.
    loaded = {"as_of": "2026-11-25", "cases": 1000, "loaded_at": 1795701600000}  # Nov 26 2026, 9:00 AM EST
    later = {**good, "made_at": "2026-11-26T09:10:00-05:00"}
    earlier = {**good, "made_at": "2026-11-20T06:37:00-05:00"}
    check(not is_repeat(later, loaded), "a same-day export made after the last load loads")
    check(is_repeat(earlier, loaded), "one made before the last load is a repeat")
    check(is_repeat({**good, "made_at": "not a time"}, loaded),
          "one with no readable time is a repeat")
    check(refused(lambda: check_figures(good, last={"as_of": "2026-11-26", "cases": 1000}, cases_read=1000), "order"),
          "an older day than the last load is refused")
    check(refused(lambda: check_figures(good, last={"as_of": "2026-11-24", "cases": 1100}, cases_read=1000), "shrink"),
          "a file with under 95% of the last load's cases is refused")
    check(refused(lambda: check_figures({**good, "cases": 7}, last=None, cases_read=1000), "cases"),
          "figures that disagree with the cases file are refused")
    # The issued counts (Nov 25 2026): optional (older files have none), and refused when malformed.
    run = {"day": "2026-11-25", "block": "IOE09", "issued": 30, "hours": 50.2, "per_day": 14,
           "by_form": {"I-485": 10, "I-765": 20}}
    check(check_figures({**good, "issued": [run]}, last=None, cases_read=1000) is None, "issued runs load")
    check(check_figures(good, last=None, cases_read=1000) is None, "a file without issued runs still loads")
    for bad, why in (({**run, "block": "IOE0912"}, "a block longer than five characters"),
                     ({**run, "hours": 0}, "a run with no hours"),
                     ({**run, "issued": -1}, "a negative count"),
                     ({**run, "by_form": {"I-485": 5}}, "forms that don't add up to the count"),
                     ({**run, "day": "Nov 25"}, "a day that isn't a date")):
        check(refused(lambda: check_figures({**good, "issued": [bad]}, last=None, cases_read=1000), "issued"),
              f"an issued run with {why} is refused")
    # A month that sets aside more cases than it counts is a broken rule, not a small month (Nov 30 2026: dating by the
    # "Case Was Received" answer alone set aside 202,485 of October's cases and counted 113,000; online I-140s read 0%
    # approved from 32 cases for a month at 30.4% from 25,216).
    fig = lambda n: {"counted": n, "groups": {}}  # noqa: E731
    lopsided = {**good, "by_month": {"2026-10": {"_skipped": 202_485, "I-130": fig(25_531), "I-140": fig(32)}}}
    check(refused(lambda: check_figures(lopsided, last=None, cases_read=1000), "set aside"),
          "a month setting aside more cases than it counts is refused")
    usual = {**good, "by_month": {"2026-10": {"_skipped": 1_351, "I-130": fig(32_000), "I-140": fig(25_216)},
                                  "2018-07": {"_skipped": 40, "I-130": fig(3)}}}
    check(check_figures(usual, last=None, cases_read=1000) is None,
          "the usual few set aside load, and a small month's few under 1,000 never trip it")
    leaky = {**good, "by_month": {"note": "see IOE0000000000"}}
    check(refused(lambda: check_figures(leaky, last=None, cases_read=1000), "receipt"),
          "figures holding a receipt number are refused: only a number's own lookup shows it")


def test_diff_cases():
    prev = read_cases(cases_file(HEAD + A + B))
    moved = B.replace(",rfe,Request for Evidence Was Sent,2026-11-24,2026-11-20,",
                      ",approved,Case Was Approved,2026-11-25,2026-11-25,")
    new_one = "EAC3512345679,I-485,waiting,Case Was Received,2026-11-25,2026-11-25,,daily\n"
    new = read_cases(cases_file(HEAD + moved + new_one))
    upserts, deletes, events = diff_cases(prev, new)
    check(sorted(r["receipt"] for r in upserts) == ["EAC3512345679", "IOE0000000000"], "the moved and the new rows upsert")
    check(deletes == ["EAC3512345678"], "a number gone from the file is deleted")
    check(len(events) == 1 and events[0]["from_grp"] == "rfe" and events[0]["to_grp"] == "approved"
          and events[0]["on_day"] == "2026-11-25", "one move, dated the day the new status was first seen")
    same_status = B.replace("2026-11-24,2026-11-20", "2026-11-25,2026-11-20")
    up2, _, ev2 = diff_cases(prev, read_cases(cases_file(HEAD + A + same_status)))
    check(len(up2) == 1 and ev2 == [], "a re-check with the same status updates its day and makes no move")


def test_load_one_commit():
    """A load writes in one transaction a request (Nov 26 2026): each case committed alone ran about 150 a second on the
    server, and the first full load (1.47 million cases) stopped at its 30 minutes with 275,000 written."""
    import json
    import lib_db
    import ingest_uscis_sample
    from lib_sqlite_shim import SqliteTurso
    with tempfile.TemporaryDirectory() as folder:
        rows = "".join(f"IOE00000{i:05d},I-765,waiting,Case Was Received,2026-11-25,2026-11-20,2026-10,daily\n" for i in range(1200))
        with open(os.path.join(folder, "sample-cases.csv"), "w") as f:
            f.write(HEAD + rows)
        with open(os.path.join(folder, "sample-figures.json"), "w") as f:
            json.dump({"as_of": "2026-11-25", "cases": 1200, "by_month": {}, "by_block": {"IOE00000": {}},
                       "by_paper_block": {"EAC359021": {"_draws": 40}},
                       "frozen": {"2026-11": {"month": "2026-11", "forms": {"I-765": {}}}}, "frozen_unread": []}, f)
        db = SqliteTurso()
        db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
        sent = []
        real = db.pipeline

        def spy(reqs, **kw):
            sent.append([sql.split()[0] for sql in lib_db.request_sqls(reqs)])
            return real(reqs, **kw)

        db.pipeline = spy
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            code = ingest_uscis_sample.load(folder, dry_run=False)
            writes = [r for r in sent if "INSERT" in r]
            check(code == 0 and len(writes) >= 3 and all(r[0] == "BEGIN" and r[-2:] == ["COMMIT", "ROLLBACK"] for r in writes),
                  f"a load writes its cases in one transaction a request ({len(writes)} requests)")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_cases")) == 1200, "every case is written")
            doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_block_mix'") or "{}")
            row = db.scalar("SELECT json FROM uscis_sample_block_rows WHERE kind = 'mix' AND block = 'IOE00000'")
            check(json.loads(row or "{}") == {"I-765": [["waiting", "Case Was Received", 1200]]},
                  f"the load saves each block's counts for its card in the block's own row: {str(row)[:120]}")
            check(doc.get("as_of") == "2026-11-25" and "by_block" not in doc, f"their document holds the day alone: {str(doc)[:120]}")
            paper = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_paper_blocks'") or "{}")
            online = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_blocks'") or "{}")
            check(paper.get("by_block") == {"EAC359021": {"_draws": 40}} and list(online.get("by_block", {})) == ["IOE00000"],
                  f"paper blocks' estimates go in their own document, the online one untouched: {str(paper)[:100]}")
            est = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_month_estimates'") or "{}")
            check(est == {"as_of": "2026-11-25", "months": {"2026-11": {"month": "2026-11", "forms": {"I-765": {}}}},
                          "unread": []},
                  f"the sample's frozen month estimates are kept for scoring against USCIS's monthly report: {str(est)[:120]}")
            again = ingest_uscis_sample.load(folder, dry_run=False)
            check(again == 0, "the same day again is a repeat, nothing written")
        finally:
            lib_db.Database = was


def test_frozen_estimates_kept_only_when_sent():
    """Figures made before Dec 8 2026 carry no frozen months: the document kept from an earlier load stays as it was,
    never emptied (R4)."""
    import json
    import ingest_uscis_sample
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    kept = {"as_of": "2026-12-01", "months": {"2026-11": {"month": "2026-11", "forms": {}}}, "unread": []}
    db.execute("INSERT INTO perm_docs (key, json, computed_at) VALUES ('uscis_sample_month_estimates', ?, 0)",
               [json.dumps(kept)])
    ingest_uscis_sample.write_figures(db, {"as_of": "2026-12-08", "by_month": {}, "by_block": {}}, 0,
                                      by_kind={"i130": {"2026-04": [10, 4, 5]}, "i140": {}, "alone": {}})
    got = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_months'"))
    check(got["kinds"]["I-485"]["i130"] == {"2026-04": [10, 4, 5]} and "by_month" in got,
          f"each kind's months go beside the pooled ones: {str(got)[:120]}")
    got = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_month_estimates'"))
    check(got == kept, f"figures with no frozen months leave the kept document untouched: {str(got)[:100]}")
    ingest_uscis_sample.write_figures(db, {"as_of": "2026-12-09", "by_month": {}, "by_block": {}, "frozen": {},
                                           "frozen_unread": ["estimate-2026-12.json: ValueError: bad"]}, 0)
    got = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_month_estimates'"))
    check(got == {"as_of": "2026-12-09", "months": {}, "unread": ["estimate-2026-12.json: ValueError: bad"]},
          f"figures that send them, even none, replace it, a frozen file the sample couldn't read named: {str(got)[:120]}")


def test_stream_diff():
    """The night's load compares the two files as streams (Nov 29 2026: 9.6 million cases held twice reached 3.2 GB and
    1.6 GB of swap, and the load ran out of its 30 minutes). The stream finds exactly what the in-memory diff finds, and a
    file out of receipt order is refused before anything is written."""
    import random
    import ingest_uscis_sample as m
    rnd = random.Random(7)
    statuses = [("waiting", "Case Was Received"), ("approved", "Case Was Approved"), ("rfe", "Request for Evidence Was Sent")]

    def rows(n, drop, change):
        out = []
        for i in range(n):
            if i in drop:
                continue
            g, st = statuses[(i + (1 if i in change else 0)) % 3]
            out.append(f"IOE00000{i:05d},I-765,{g},{st},2026-11-25,2026-11-20,2026-10,daily\n")
        return out
    with tempfile.TemporaryDirectory() as folder:
        a, b = os.path.join(folder, "a.csv"), os.path.join(folder, "b.csv")
        with open(a, "w") as f:
            f.write(HEAD + "".join(rows(400, set(rnd.sample(range(400), 30)), set())))
        with open(b, "w") as f:
            f.write(HEAD + "".join(rows(420, set(rnd.sample(range(420), 40)), set(rnd.sample(range(420), 50)))))
        up, de, ev = m.diff_cases(m.read_cases(a), m.read_cases(b))
        changes = list(m.merge_diff(m.CaseFile(a).items(), m.CaseFile(b).items()))
        got_up = [v for k, v in changes if k == "put"]
        got_de = [v for k, v in changes if k == "delete"]
        got_ev = [v for k, v in changes if k == "move"]
        check(sorted(map(tuple, got_up)) == sorted(map(tuple, up)) and sorted(got_de) == sorted(de) and
              sorted(e["receipt"] for e in got_ev) == sorted(e["receipt"] for e in ev),
              f"the stream finds what the in-memory diff finds ({len(up)} written, {len(de)} gone, {len(ev)} moves)")
        check(len(m.CaseFile(b)) == len(m.read_cases(b)), "the stream counts the file's cases")
        with open(b, "a") as f:
            f.write("IOE0000000001,I-765,waiting,Case Was Received,2026-11-25,2026-11-20,2026-10,daily\n")
        try:
            len(m.CaseFile(b))
            check(False, "a file out of receipt order is refused")
        except m.SampleError as exc:
            check("order" in str(exc), f"a file out of receipt order is refused: {exc}")


def test_typed_load():
    """A typed number's answer reaches the site in minutes (Nov 29 2026): typed-cases.csv holds the typed numbers and the
    numbers around them whose answers changed. Each row is put in place as it reads; nothing is deleted and no move is
    recorded (the night's load does both), and a file with any other kind of number is refused whole."""
    import lib_db
    import ingest_uscis_sample
    from lib_sqlite_shim import SqliteTurso
    with tempfile.TemporaryDirectory() as folder:
        db = SqliteTurso()
        db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
        db.script(ingest_uscis_sample.DDL)
        db.execute("INSERT INTO uscis_sample_cases (receipt, prefix, block, form, grp, status, checked_on, since_on, month, kind) "
                   "VALUES ('LIN5590000001', 'LIN', 'LIN55900', 'I-131', 'waiting', 'Case Was Received', '2026-11-20', '2026-11-20', NULL, 'around')")
        with open(os.path.join(folder, "typed-cases.csv"), "w") as f:
            f.write(HEAD + "LIN5590000001,I-131,approved,Case Was Approved,2026-11-29,2026-11-29,,around\n"
                    "LIN5590000002,I-765,waiting,Case Was Received,2026-11-29,2026-11-29,,typed\n")
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            code = ingest_uscis_sample.load_typed(folder)
            rows = {r: int(db.scalar(f"SELECT count(*) FROM uscis_sample_cases WHERE receipt = '{r}' AND status = '{st}'"))
                    for r, st in (("LIN5590000001", "Case Was Approved"), ("LIN5590000002", "Case Was Received"))}
            check(code == 0 and rows == {"LIN5590000001": 1, "LIN5590000002": 1}, f"each typed or around row is put in place: {rows}")
            check(int(db.scalar("SELECT count(*) FROM receipt_changes")) == 2,
                  "and said to the case index's night run, as every writer's changes are")
            check(int(db.scalar("SELECT count(*) FROM sqlite_master WHERE name = 'uscis_sample_events'")) == 0 or
                  int(db.scalar("SELECT count(*) FROM uscis_sample_events")) == 0, "no move is recorded: the night's load does that")
            with open(os.path.join(folder, "typed-cases.csv"), "a") as f:
                f.write("IOE0000000003,I-485,waiting,Case Was Received,2026-11-29,2026-11-29,,daily\n")
            check(ingest_uscis_sample.load_typed(folder) == 1, "a file with a number of another kind is refused whole")
        finally:
            lib_db.Database = was


def test_rows_stay_small():
    """A night's file holds about 1.75 million cases (Nov 26 2026): read as dicts with their statements built in one
    list, the load reached 2.97 GB under its unit's 3 GB ceiling and crawled. Each row is a small tuple read by field
    name, its repeated words shared, and the statements are made as they're sent."""
    import sys as _sys
    rows = read_cases(cases_file(HEAD + A + B))
    row = rows["IOE0000000000"]
    check(isinstance(row, tuple) and row["grp"] == "rfe" and row["status"] == "Request for Evidence Was Sent",
          "a row is a tuple read by field name")
    check(_sys.getsizeof(row) <= 140, f"a row costs no more than a tuple of its eight fields: {_sys.getsizeof(row)} bytes")
    twice = read_cases(cases_file(HEAD + A + A.replace("EAC3512345678", "EAC3512345670")))
    a, b = twice["EAC3512345678"], twice["EAC3512345670"]
    check(a["status"] is b["status"] and a["form"] is b["form"], "a repeated status or form is one shared string")
    import ingest_uscis_sample
    gen = ingest_uscis_sample.case_statements(rows.values(), [], [])
    check(not isinstance(gen, (list, tuple)) and len(list(gen)) == 2, "the statements are made one at a time")


def test_block_mix():
    """Each online block's cases counted once a night for its page's card (Nov 26 2026): the outcome groups by group, the
    waiting cases by USCIS's own words, a paper filing's number in no block, and no receipt number in the counts. Every
    number here is from the IOE00000000 family or a fiscal year never issued (test-receipts-safe.test.ts)."""
    def case(r, grp, status):
        return {"receipt": r, "form": "I-485", "grp": grp, "status": status, "checked_on": "2026-11-26",
                "since_on": "2026-11-20", "month": "", "kind": "census"}
    cases = {c["receipt"]: c for c in [
        case("IOE0000000001", "approved", "Case Was Approved"),
        case("IOE0000000002", "approved", "New Card Is Being Produced"),
        case("IOE0000000003", "waiting", "Case Was Received and A Receipt Notice Was Sent"),
        case("IOE0000000004", "waiting", "Case Was Received and A Receipt Notice Was Sent"),
        case("IOE0000000005", "waiting", "Interview Was Scheduled"),
        case("IOE0000000006", "denied", "Case Was Denied"),
        case("EAC3590212345", "approved", "Case Was Approved"),
        case("EAC3590219999", "waiting", "Case Was Received and A Receipt Notice Was Sent"),
        case("EAC3590220000", "approved", "Case Was Approved"),
        case("ABC3590212345", "approved", "Case Was Approved"),
    ]}
    cases["IOE0000000007"] = {**case("IOE0000000007", "approved", "Case Was Approved"), "form": "I-765"}
    mix = block_mix(cases)
    check(set(mix) == {"IOE00000", "EAC359021", "EAC359022"},
          f"one entry per block, paper ones too (10,000 numbers each), none for letters no center uses: {sorted(mix)}")
    check(sorted(map(tuple, mix["EAC359021"]["I-485"])) == [("approved", "", 1),
                                                           ("waiting", "Case Was Received and A Receipt Notice Was Sent", 1)],
          f"a paper block's cases stop at its edge: {mix['EAC359021']}")
    check(set(mix["IOE00000"]) == {"I-485", "I-765"}, f"each block's cases form by form: {sorted(mix['IOE00000'])}")
    check(sorted(map(tuple, mix["IOE00000"]["I-485"])) == [("approved", "", 2), ("denied", "", 1),
                                                          ("waiting", "Case Was Received and A Receipt Notice Was Sent", 2),
                                                          ("waiting", "Interview Was Scheduled", 1)],
          f"outcomes by group, waiting by its words: {mix['IOE00000']['I-485']}")
    check(mix["IOE00000"]["I-765"] == [["approved", "", 1]], f"a form's own counts: {mix['IOE00000']['I-765']}")
    check(not any("IOE" in str(cell) for forms in mix.values() for rows in forms.values() for row in rows for cell in row),
          "no receipt number in a count")
    many = {f"IOE00000000{i:02d}": case(f"IOE00000000{i:02d}", "waiting", f"Step {i % 15}") for i in range(90)}
    rows = block_mix(many)["IOE00000"]["I-485"]
    named = [r for r in rows if r[1]]
    check(len(named) == 12 and rows[-1] == ["waiting", "", 18] and sum(r[2] for r in rows) == 90,
          f"a block keeps its 12 commonest waiting steps by name and counts the rest together: {rows[-2:]}")


def test_reached_by_month():
    row = lambda form, grp, month: {"form": form, "grp": grp, "status": "", "month": month}
    cases = {
        "IOE0000000001": row("I-485", "approved", "2026-03"),
        "IOE0000000002": row("I-485", "waiting", "2026-03"),
        "IOE0000000003": row("I-485", "denied", "2026-03"),
        "IOE0000000004": row("I-485", "rfe", "2026-04"),
        "IOE0000000005": row("I-485", "approved", "2026-11"),
        "LIN3590012345": row("I-485", "approved", "2026-03"),
        "IOE0000000006": row("N-400", "approved", "2026-03"),
    }
    got = reached_by_month(cases, "2026-11-26")
    mar = got["I-485"][0]
    check(mar["month"] == "2026-03" and mar["counted"] == 3 and abs(mar["decided"] - 2 / 3) < 0.001 and 0 < mar["low"] < mar["decided"] < mar["high"] < 1,
          f"a month's decided share counts every outcome but waiting and evidence requests, with its range: {mar}")
    check([r["month"] for r in got["I-485"]] == ["2026-03", "2026-04"] and got["I-485"][1]["decided"] == 0,
          "the month still filling and paper receipts are left out; an evidence request is still open")
    check(set(got) == {"I-485"}, "only the forms the list shows")
    check(abs(mar["approved"] - 1 / 3) < 0.001 and abs(mar["closed"] - 1 / 3) < 0.001 and abs(mar["waiting"] - 1 / 3) < 0.001,
          f"each month's approved, denied or closed and still-waiting shares: {mar}")


def test_move_windows():
    """A move keeps the days the old status was first and last seen (Nov 29 2026), so a receipt's road can say the change
    came between those two looks; both the stream and the in-memory diff carry them."""
    import ingest_uscis_sample as m
    a = cases_file(HEAD + B)
    b = cases_file(HEAD + B.replace(",rfe,Request for Evidence Was Sent,2026-11-24,2026-11-20,",
                                    ",approved,Case Was Approved,2026-12-01,2026-12-01,"))
    moves = [v for k, v in m.merge_diff(m.CaseFile(a).items(), m.CaseFile(b).items()) if k == "move"]
    check(len(moves) == 1 and moves[0]["from_first"] == "2026-11-20" and moves[0]["from_last"] == "2026-11-24",
          f"the move says the old status was seen from Nov 20 to Nov 24: {moves}")
    _, _, ev = diff_cases(read_cases(a), read_cases(b))
    check(ev[0]["from_first"] == "2026-11-20" and ev[0]["from_last"] == "2026-11-24", "the in-memory diff too")
    sql = next(iter(m.case_statements([], [], moves)))["stmt"]["sql"]
    check("from_first" in sql and "from_last" in sql, "and the statement writes both")
    check(set(m.EVENT_COLUMNS) == {"from_first", "from_last", "decided_on"},
          "the live table gets its added columns before the first write")


def _shim_db():
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    db.execute("CREATE TABLE IF NOT EXISTS ingest_runs (id INTEGER PRIMARY KEY, script TEXT, status TEXT, rows_written "
               "INTEGER, note TEXT, started_at INTEGER, finished_at INTEGER, host TEXT, duration_ms INTEGER, details TEXT)")
    return db


def test_eb_split_doc():
    """The night's figures carry each block's I-485s filed with an I-485J (scripts/lib_eb_split.py): counts only."""
    import json
    import lib_db
    import ingest_uscis_sample
    with tempfile.TemporaryDirectory() as folder:
        rows = []
        for i in range(40):
            n = 10 + i * 6
            rows += [f"IOE00001{n:05d},I-485,{'approved' if i % 2 else 'waiting'},Case Was Approved,2026-11-25,2026-11-25,2026-10,daily\n",
                     f"IOE00001{n + 1:05d},I-765,waiting,Case Was Received,2026-11-25,2026-11-25,2026-10,daily\n",
                     f"IOE00001{n + 2:05d},I-485J,waiting,Case Was Received,2026-11-25,2026-11-25,2026-10,daily\n"]
        with open(os.path.join(folder, "sample-cases.csv"), "w") as f:
            f.write(HEAD + "".join(rows))
        with open(os.path.join(folder, "sample-figures.json"), "w") as f:
            json.dump({"as_of": "2026-11-25", "cases": len(rows), "by_month": {}, "by_block": {}}, f)
        db = _shim_db()
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            check(ingest_uscis_sample.load(folder, dry_run=False) == 0, "the load runs")
            doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_eb_split'") or "{}")
            blk = doc.get("by_block", {}).get("IOE00001", {})
            check(blk.get("filedWithJ") == 40 and blk.get("paired") == 40 and blk.get("holds") is True,
                  f"the block's 40 I-485Js each pair with their I-485: {str(blk)[:160]}")
            check("IOE00001" not in json.dumps(doc).replace('"IOE00001"', ""), "no receipt number in the doc, only the block")
        finally:
            lib_db.Database = was


HHEAD = "receipt,form,status,grp,usc_on,first_seen,last_seen,office\n"


def test_history_load():
    """sample-history.csv (plan N27 E): each receipt's statuses go to uscis_sample_history, what changed on a later
    load, and the step times to perm_docs 'uscis_sample_steps'. No file is nothing to do; a file out of order is refused
    before anything is written."""
    import json
    import lib_db
    import ingest_uscis_sample as m
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            check(m.load_history(folder) == 0, "no history file yet: nothing to do")
            rows = ("EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,\n"
                    "EAC3512345678,I-485,Biometrics Appointment Was Scheduled,waiting,2026-12-05,2026-12-09,2026-12-23,National Benefits Center\n"
                    "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,\n")
            path = os.path.join(folder, "sample-history.csv")
            with open(path, "w") as f:
                f.write(HHEAD + rows)
            check(m.load_history(folder) == 0, "the first load runs")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_history")) == 3, "every row is written")
            check(db.scalar("SELECT office FROM uscis_sample_history WHERE status LIKE 'Biometrics%'") == "National Benefits Center",
                  "with the office the words name")
            doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_steps'") or "{}")
            check(doc.get("as_of") == "2026-12-23" and doc.get("since") == m.HISTORY_FROM and isinstance(doc.get("figures"), list),
                  f"the step times say their day and since when: {str(doc)[:120]}")
            nxt = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_next'") or "{}")
            check(nxt.get("as_of") == "2026-12-23" and isinstance(nxt.get("entries"), list),
                  f"what comes next after each status is written from the same read: {str(nxt)[:120]}")
            with open(path, "w") as f:
                f.write(HHEAD + rows.replace("2026-12-23,National", "2026-12-30,National").replace(
                    "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,\n", ""))
            # Shrinks past 5% are refused; this one drops a third, so it's refused and nothing changes.
            check(m.load_history(folder) == 1 and int(db.scalar("SELECT count(*) FROM uscis_sample_history")) == 3,
                  "a file a third smaller is refused and the last load stands")
            with open(path, "w") as f:
                f.write(HHEAD + rows.replace("2026-12-23,National Benefits Center\n",
                                             "2026-12-30,National Benefits Center\nEAC3512345678,I-485,Case Was Approved,approved,,2026-12-31,2026-12-31,\n"))
            check(m.load_history(folder) == 0 and
                  db.scalar("SELECT last_seen FROM uscis_sample_history WHERE status LIKE 'Biometrics%'") == "2026-12-30" and
                  int(db.scalar("SELECT count(*) FROM uscis_sample_history")) == 4,
                  "a later load writes what changed: the new status, and the one before it closed with its last day")
            with open(path, "w") as f:
                f.write(HHEAD + rows.splitlines()[1] + "\n" + rows.splitlines()[0] + "\n" + rows.splitlines()[2] + "\n")
            check(m.load_history(folder) == 1, "a file out of order is refused")
            with open(path, "w") as f:
                f.write(HHEAD + rows.replace("National Benefits Center", "EAC3512345678"))
            check(m.load_history(folder) == 1, "an office that isn't a name (a receipt number) is refused")
        finally:
            lib_db.Database = was


def test_block_rows():
    """Each block's figures in a row of its own (Nov 30 2026): a block page read its part of a 2.5 to 4.7 MB document,
    which SQLite parses whole for one field (19 ms against 5 ms, about 600 times an hour each). A later load replaces
    the rows, and a block gone from the figures leaves."""
    import json
    import lib_db
    import ingest_uscis_sample
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    was = lib_db.Database
    lib_db.Database = lambda: db
    try:
        figures = {"as_of": "2026-11-29", "by_month": {}, "by_block": {"IOE09366": {"_draws": 5}, "IOE09367": {"_draws": 7}},
                   "by_paper_block": {"EAC359021": {"_draws": 40}}}
        mix = {"IOE09366": {"I-485": [["waiting", "Case Was Received", 3]]}, "EAC359021": {"I-130": [["approved", "Case Approved", 2]]}}
        ingest_uscis_sample.write_figures(db, figures, cases=10, mix=mix)
        got = {(k, b): (d, json.loads(j)) for k, b, d, j in
               lib_db.query_rows(db, "SELECT kind, block, as_of, json FROM uscis_sample_block_rows ORDER BY kind, block")}
        check(got.get(("online", "IOE09366")) == ("2026-11-29", {"_draws": 5}) and ("online", "IOE09367") in got,
              f"each online block's figures in its own row: {sorted(got)}")
        check(got.get(("paper", "EAC359021")) == ("2026-11-29", {"_draws": 40}), "each paper block's figures too")
        check(got.get(("mix", "IOE09366")) == ("2026-11-29", {"I-485": [["waiting", "Case Was Received", 3]]})
              and ("mix", "EAC359021") in got, "and each block's counts for its card")
        figures2 = {**figures, "as_of": "2026-11-30", "by_block": {"IOE09366": {"_draws": 9}}}
        ingest_uscis_sample.write_figures(db, figures2, cases=10, mix={"IOE09366": {"I-485": [["approved", "Case Approved", 4]]}})
        rows2 = {(k, b): d for k, b, d in lib_db.query_rows(db, "SELECT kind, block, as_of FROM uscis_sample_block_rows")}
        check(("online", "IOE09367") not in rows2 and rows2.get(("online", "IOE09366")) == "2026-11-30",
              f"a later load replaces each row and drops a block gone from the figures: {sorted(rows2)}")
        check(("mix", "EAC359021") not in rows2 and rows2.get(("paper", "EAC359021")) == "2026-11-30",
              "every kind follows the newest load")
    finally:
        lib_db.Database = was


def test_day_moves():
    """The newest whole day's moves, by block and by the status each moved to (B3, Dec 1 2026): read without a join (a
    join to each receipt's case took 6.4 s for 61,000 moves on Nov 30, the prefix count 0.13 s), each block by the
    site's one rule. A day still under way is left out, and a day with no moves keeps the last document."""
    import json
    import ingest_uscis_sample
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    db.script(ingest_uscis_sample.DDL)
    moves = [
        ("IOE0000000001", "2026-11-30", "approved", "Case Was Approved"),
        ("IOE0000000002", "2026-11-30", "approved", "Case Was Approved"),
        ("IOE0000000003", "2026-11-30", "rfe", "Request for Evidence Was Sent"),
        ("WAC3590210001", "2026-11-30", "approved", "Case Was Approved"),
        ("EAC3590210001", "2026-11-30", "denied", "Case Was Denied"),
        ("EAC3590210002", "2026-11-30", "denied", "Case Was Denied"),
        ("EAC3590210003", "2026-11-30", "denied", "Case Was Denied"),
        ("XYZ0000000001", "2026-11-30", "approved", "Case Was Approved"),
        ("IOE0000000004", "2026-12-01", "approved", "Case Was Approved"),
        ("IOE0000000005", "2026-11-29", "approved", "Case Was Approved"),
    ]
    for r, day, grp, status in moves:
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, from_status, to_status) "
                   "VALUES (?, ?, 'waiting', ?, 'Case Was Received', ?)", [r, day, grp, status])
    total = ingest_uscis_sample.write_day_moves(db, today="2026-12-01")
    doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_day_moves'") or "{}")
    check(total == 7 and doc.get("day") == "2026-11-30" and doc.get("total") == 7,
          f"the newest whole day only, the day under way and the one before left out: {total}, {str(doc)[:80]}")
    # The list says when it was counted: a later load that fails before counting its day's moves leaves the load's own
    # time newer than the list (Dec 1 2026: a 7:01 PM load beside moves counted at 7:01 AM).
    at = doc.get("counted_at")
    check(isinstance(at, int) and abs(at - time.time() * 1000) < 60_000, f"the time the moves were counted, in ms: {at}")
    check(doc.get("blocks") == [
        ["EAC359021", 3, [["denied", "Case Was Denied", 3]]],
        ["IOE00000", 3, [["approved", "Case Was Approved", 2], ["rfe", "Request for Evidence Was Sent", 1]]],
        ["WAC359021", 1, [["approved", "Case Was Approved", 1]]],
    ] and doc.get("more") == 0, f"each block by the site's rule, most moves first, a number with no block left out: {doc.get('blocks')}")
    again = ingest_uscis_sample.write_day_moves(db, today="2026-12-05")
    doc2 = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_day_moves'") or "{}")
    check(again == 0 and doc2.get("day") == "2026-11-30", "a day with no moves keeps the last document")
    was = ingest_uscis_sample.MOVES_BLOCKS_MAX
    ingest_uscis_sample.MOVES_BLOCKS_MAX = 2
    try:
        ingest_uscis_sample.write_day_moves(db, today="2026-12-01")
        doc3 = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_day_moves'") or "{}")
        check(len(doc3.get("blocks", [])) == 2 and doc3.get("more") == 1 and doc3.get("total") == 7,
              f"past the cap, the rest counted as more and still in the total: {doc3.get('more')}, {doc3.get('total')}")
    finally:
        ingest_uscis_sample.MOVES_BLOCKS_MAX = was


def test_big_documents_stay_under_the_value_cap():
    """A document near SQLite's 5,000,000-byte value cap ('string or blob too big') would fail the whole load: the
    paper blocks' reached 4,739,629 bytes on Dec 1 2026. Each block's rows go in first, and a document past
    DOC_SLIM_AT is stored without its by_block, which the pages read from the rows."""
    import json
    import lib_db
    import ingest_uscis_sample
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    was = lib_db.Database, ingest_uscis_sample.DOC_SLIM_AT
    lib_db.Database = lambda: db
    order = []
    real_rows, real_doc = ingest_uscis_sample.write_block_rows, lib_db.write_doc
    ingest_uscis_sample.write_block_rows = lambda *a, **k: (order.append("rows"), real_rows(*a, **k))[1]
    lib_db.write_doc = lambda db_, key, doc, *a, **k: (order.append(key), real_doc(db_, key, doc, *a, **k))[1]
    try:
        ingest_uscis_sample.DOC_SLIM_AT = 300
        big = {f"EAC3590{i:02d}": {"_draws": 40, "I-130": {"counted": 9}} for i in range(10, 30)}
        figures = {"as_of": "2026-12-01", "groups": ["approved"], "by_month": {}, "by_block": {"IOE09366": {"_draws": 5}},
                   "by_paper_block": big}
        ingest_uscis_sample.write_figures(db, figures, cases=10)
        paper = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_paper_blocks'") or "{}")
        online = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_blocks'") or "{}")
        n = int(db.scalar("SELECT count(*) FROM uscis_sample_block_rows WHERE kind = 'paper'"))
        check("by_block" not in paper and paper.get("as_of") == "2026-12-01" and paper.get("blocks") == 20 and n == 20,
              f"a document past the guard keeps its day and block count, its blocks in their rows: {sorted(paper)}, {n} rows")
        check(online.get("by_block") == {"IOE09366": {"_draws": 5}}, "a small document keeps every block as before")
        check(order.index("rows") < order.index("uscis_sample_paper_blocks") and order.index("rows") < order.index("uscis_sample_blocks"),
              f"the rows go in before the documents: {order}")
    finally:
        lib_db.Database, ingest_uscis_sample.DOC_SLIM_AT = was
        ingest_uscis_sample.write_block_rows, lib_db.write_doc = real_rows, real_doc


def test_history_resumes_from_the_table_and_guards_the_database():
    """A history load diffs the file against what the table holds (Dec 2 2026: a stopped first load began again from row
    one, rewrote 10 million rows that were already there and stalled the database's writes), so a stopped load resumes
    and an unchanged row is never written; a row whose dates changed is updated in place. It probes the database's
    writes as it goes and stops cleanly, recorded ok and named, when they stay slow or its time budget runs out."""
    import lib_db
    import ingest_uscis_sample as m
    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    b = "EAC3512345678,I-485,Biometrics Appointment Was Scheduled,waiting,2026-12-05,2026-12-09,2026-12-23,National Benefits Center"
    c = "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,"
    d = "WAC5590000001,I-130,Case Was Received,waiting,,2026-11-26,2026-12-20,"
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        db.script(m.HISTORY_DDL)
        put = ("INSERT INTO uscis_sample_history (receipt, form, status, grp, usc_on, first_seen, last_seen, office) "
               "VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        # What a stopped load left: a and b written (b with an older last day), d from an older file, no record, no copy.
        for row in (a.replace("2026-12-02,", "2026-11-25,"), b, d):
            db.execute(put, [v or None for v in row.split(",")])
        with open(os.path.join(folder, "sample-history.csv"), "w") as f:
            f.write(HHEAD + "\n".join((a, b, c)) + "\n")
        was, probe, budget, sleep = lib_db.Database, m.write_probe, m.HISTORY_BUDGET_S, m.time.sleep
        lib_db.Database = lambda: db
        sent: list[str] = []
        try:
            import lib_db as L
            orig = L.run_stmts
            def spy(db_, stmts, **kw):
                stmts = list(stmts)
                # The history's own writes; the moves' decided days that follow a load are test_a_decision_takes_the_day_uscis_dates_it's.
                sent.extend("UPSERT" if "ON CONFLICT" in s["stmt"]["sql"] else s["stmt"]["sql"].split()[0] for s in stmts
                            if "uscis_sample_events" not in s["stmt"]["sql"])
                return orig(db_, stmts, **kw)
            L.run_stmts = spy
            slept: list[float] = []
            m.time.sleep = lambda s: slept.append(s)
            check(m.load_history(folder) == 0, "the load runs")
            check(slept and all(x == m.HISTORY_PAUSE_S for x in slept) and m.HISTORY_PAUSE_S > 0,
                  f"a pause after each write request, so the database's log keeps up (Oct 3 2026): {slept}")
            check(sorted(sent) == ["DELETE", "INSERT", "UPSERT"],
                  f"one insert (c), one update (a's last day, a row no longer the newest), one delete (d), nothing for b: {sent}")
            got = db.scalar("SELECT last_seen FROM uscis_sample_history WHERE status = 'Case Was Received' AND receipt = 'EAC3512345678'")
            check(got == "2026-12-02", f"a's last day updated in place: {got}")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_history")) == 3, "a, b and c, d gone")
            check(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_steps'") is not None, "a whole load writes the step times")

            # A database whose writes stay slow: the load stops before its rows, recorded ok with the reason. The step
            # times are counted from the file, so they're stored all the same.
            db.execute("DELETE FROM perm_docs WHERE key IN ('uscis_sample_steps', 'uscis_sample_history_load')")
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, b, c, d)) + "\n")
            sent.clear()
            m.write_probe = lambda db_: 9.0
            check(m.load_history(folder) == 0, "a busy database stops the load cleanly")
            note = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            status = db.scalar("SELECT status FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            check(status == "ok" and "busy" in (note or ""), f"recorded ok, naming why it stopped: {status} {note}")
            check(sent == [] and db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_steps'") is not None,
                  f"no row written, and the step times stored, by a stopped load: {sent}")
            check(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_history_load'") is None,
                  "a stopped load isn't recorded as whole")
            kept = m.kept_copy(folder, "sample-history.csv")
            check(kept is None or m.open_csv(kept).read().count("WAC559") == 0, "a stopped load isn't marked loaded")

            # Its time budget spent: the same clean stop, then a later run finishes what's left.
            m.write_probe = lambda db_: 0.01
            m.HISTORY_BUDGET_S = -1
            check(m.load_history(folder) == 0, "a spent budget stops the load cleanly")
            note = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            check("budget" in (note or ""), f"the note names the budget: {note}")
            m.HISTORY_BUDGET_S = budget
            check(m.load_history(folder) == 0 and int(db.scalar("SELECT count(*) FROM uscis_sample_history")) == 4,
                  "the next run resumes and writes d")
            loaded = os.path.join(folder, m.LOADED, "sample-history.csv.gz")
            check(os.path.exists(loaded) and not os.path.exists(loaded + ".prev") and m.is_packed(loaded),
                  "a whole load leaves its file as the last load's, compressed")

            # The day's load after a whole one diffs against that file, a local read, never the whole table.
            table = m.table_history
            def no_table(db_, page=None):
                raise AssertionError("the table was read on the daily path")
            m.table_history = no_table
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, b, c, d.replace("waiting,,2026-11-26", "waiting,2026-11-25,2026-11-26"))) + "\n")
            try:
                check(m.load_history(folder) == 0, "the daily load runs from the last load's file")
            finally:
                m.table_history = table
            got = db.scalar("SELECT usc_on FROM uscis_sample_history WHERE receipt = 'WAC5590000001'")
            check(got == "2026-11-25", f"and writes what changed: {got}")
            # The next day, every receipt seen again and nothing else changed: the load writes nothing.
            sent.clear()
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, b.replace("2026-12-23,National", "2026-12-27,National"),
                                           c.replace("2026-12-23,", "2026-12-27,"),
                                           d.replace("waiting,,2026-11-26,2026-12-20", "waiting,2026-11-25,2026-11-26,2026-12-27"))) + "\n")
            check(m.load_history(folder) == 0 and sent == [], f"newest rows seen again only: nothing written: {sent}")

            # A load that stops sets that file aside, so the next one reads the table instead of a file it outran. (The
            # file has a new row: the same file again is skipped before anything is read, its own test below.)
            e = "YSC5590000001,I-129,Case Was Received,waiting,,2026-11-27,2026-12-27,"
            with open(os.path.join(folder, "sample-history.csv"), "a") as f:
                f.write(e + "\n")
            m.write_probe = lambda db_: 9.0
            check(m.load_history(folder) == 0 and not os.path.exists(loaded), "a stopped load leaves no last-load file")
            m.write_probe = lambda db_: 0.01
            read: list[int] = []
            def counted(db_, page=None):
                read.append(1)
                yield from table(db_, page)
            m.table_history = counted
            try:
                check(m.load_history(folder) == 0 and read and os.path.exists(loaded) and not os.path.exists(loaded + ".prev"),
                      "the next load reads the table and leaves the file whole again")
            finally:
                m.table_history = table
        finally:
            lib_db.Database, m.write_probe, m.HISTORY_BUDGET_S, m.time.sleep = was, probe, budget, sleep
            L.run_stmts = orig


def test_a_changed_row_is_updated_in_place():
    """A case or a history row seen again is updated where it sits, never deleted and written again (Dec 2 2026: about
    three million cases change each day, nearly all in their checked day alone, and a REPLACE rewrites the row and every
    index entry for each). An update the table can't place, a row it lacks, still writes the row."""
    import ingest_uscis_sample as m
    from lib_db import run_stmts
    db = _shim_db()
    db.script(m.DDL)
    one = {"receipt": "IOE0000000012", "form": "I-765", "grp": "waiting", "status": "Case Was Received",
           "checked_on": "2026-11-25", "since_on": "2026-11-20", "month": "2026-10", "kind": "daily"}
    run_stmts(db, m.case_statements([one], [], []), one_commit=True)
    rowid = db.scalar("SELECT rowid FROM uscis_sample_cases WHERE receipt = 'IOE0000000012'")
    run_stmts(db, m.case_statements([dict(one, checked_on="2026-12-01", kind="recheck")], [], []), one_commit=True)
    check(db.scalar("SELECT rowid FROM uscis_sample_cases WHERE receipt = 'IOE0000000012'") == rowid and
          db.scalar("SELECT checked_on || ' ' || kind FROM uscis_sample_cases WHERE receipt = 'IOE0000000012'") == "2026-12-01 recheck",
          "a case seen again keeps its row, with the new day")
    run_stmts(db, m.case_statements([dict(one, grp="approved", status="Case Was Approved")], [], []), one_commit=True)
    check(int(db.scalar("SELECT count(*) FROM uscis_sample_cases WHERE block = ? AND grp = 'approved'", [m.block_of("IOE0000000012")])) == 1,
          "a changed group moves the case in the block index")

    db.script(m.HISTORY_DDL)
    row = ("EAC3512345678", "I-485", "Case Was Received", "waiting", "2026-11-03", "2026-11-04", "2026-12-02", "")
    run_stmts(db, m.history_statements(iter([("put", row)]), {}), one_commit=True)
    rowid = db.scalar("SELECT rowid FROM uscis_sample_history")
    run_stmts(db, m.history_statements(iter([("change", row[:6] + ("2026-12-09", ""))]), {}), one_commit=True)
    check(db.scalar("SELECT rowid FROM uscis_sample_history") == rowid and
          db.scalar("SELECT last_seen FROM uscis_sample_history") == "2026-12-09", "a history row's new last day, in place")
    db.execute("DELETE FROM uscis_sample_history")
    run_stmts(db, m.history_statements(iter([("change", row[:6] + ("2026-12-16", ""))]), {}), one_commit=True)
    check(db.scalar("SELECT last_seen FROM uscis_sample_history") == "2026-12-16", "a change the table lacks is still written")


def test_the_current_status_last_day_is_left_to_the_cases_table():
    """A receipt's newest history row whose only change is its last day isn't written (Dec 2 2026: every open case is
    seen again within two days, about 2.6 million such changes a day); the lookup shows that day from the cases table's
    checked day. A row that is no longer the newest still gets its final last day, and any other change is written."""
    import ingest_uscis_sample as m
    a = ("EAC3512345678", "I-485", "Case Was Received", "waiting", "2026-11-03", "2026-11-04", "2026-11-20", "")
    b = ("EAC3512345678", "I-485", "Biometrics Appointment Was Scheduled", "waiting", "", "2026-11-21", "2026-11-25", "")
    c = ("LIN5590000001", "I-765", "Case Was Received", "waiting", "", "2026-11-25", "2026-11-25", "")
    k = lambda r: ((r[0], r[5], r[2]), r)  # noqa: E731
    prev = [k(a), k(b), k(c)]
    seen_again = [k(a), k(b[:6] + ("2026-12-01", "")), k(c[:6] + ("2026-12-01", ""))]
    check(list(m.merge_keyed(prev, seen_again, settle_current=True)) == [],
          "the newest rows seen again on a later day: nothing to write")
    closed = [k(a[:6] + ("2026-11-22", "")), k(b), k(c[:3] + ("approved",) + c[4:6] + ("2026-12-01", ""))]
    got = list(m.merge_keyed(prev, closed, settle_current=True))
    check([kind for kind, _ in got] == ["change", "change"] and got[0][1][6] == "2026-11-22" and got[1][1][3] == "approved",
          f"an older row's final last day and a newest row's new group are written: {got}")
    check(len(list(m.merge_keyed(prev, seen_again))) == 2, "without settling, every changed day is written")


def test_the_cases_table_loads_only_in_the_night_window():
    """Outside 1 to 5 AM Eastern a load writes the figures and leaves the cases table for the night (Dec 2 2026: a load
    started at 5:22 AM by a finished block request wrote for 14 minutes, stalled the site's reads and timed out; about
    three million cases change a day). --full loads the table at any hour; --figures-only never does."""
    import datetime as dt
    from zoneinfo import ZoneInfo
    import ingest_uscis_sample as m
    et = ZoneInfo("America/New_York")
    at = lambda h, mi=0: dt.datetime(2026, 12, 2, h, mi, tzinfo=et)  # noqa: E731
    check(m.figures_only_now(False, False, at(7)) is True, "7 AM: figures only")
    check(m.figures_only_now(False, False, at(17, 30)) is True, "5:30 PM: figures only")
    check(m.figures_only_now(False, False, at(3, 40)) is False, "3:40 AM: the whole load")
    check(m.figures_only_now(False, False, at(1)) is False and m.figures_only_now(False, False, at(4, 59)) is False,
          "1:00 and 4:59 AM are inside the window")
    check(m.figures_only_now(False, False, at(5)) is True and m.figures_only_now(False, False, at(0, 59)) is True,
          "5:00 and 12:59 AM are outside it")
    check(m.figures_only_now(False, True, at(7)) is False, "--full loads the table at any hour")
    check(m.figures_only_now(True, False, at(3)) is True, "--figures-only never loads it")
    # A UTC clock is read in Eastern time: 08:40 UTC is 3:40 AM EST.
    check(m.figures_only_now(False, False, dt.datetime(2026, 12, 2, 8, 40, tzinfo=dt.timezone.utc)) is False,
          "the server's UTC clock read as Eastern")


def test_a_figures_only_load_writes_the_figures_and_no_case():
    """The daytime load (figures_only_now): the figures every page reads, never a row of the cases table, and its own
    record, so the night's whole load still sees the day as new."""
    import json
    import lib_db
    import ingest_uscis_sample as m
    with tempfile.TemporaryDirectory() as folder:
        rows = "".join(f"IOE00000{i:05d},I-765,waiting,Case Was Received,2026-11-25,2026-11-20,2026-10,daily\n" for i in range(50))
        with open(os.path.join(folder, "sample-cases.csv"), "w") as f:
            f.write(HEAD + rows)
        with open(os.path.join(folder, "sample-figures.json"), "w") as f:
            json.dump({"as_of": "2026-11-25", "cases": 50, "by_month": {}, "by_block": {"IOE00000": {}}}, f)
        db = _shim_db()
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            check(m.load(folder, dry_run=False, figures_only=True) == 0, "the figures-only load runs")
            has_cases = db.scalar("SELECT count(*) FROM sqlite_master WHERE name = 'uscis_sample_cases'")
            n = int(db.scalar("SELECT count(*) FROM uscis_sample_cases")) if int(has_cases or 0) else 0
            check(n == 0, f"no case written: {n}")
            mix = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_block_mix'") or "{}")
            check(mix.get("as_of") == "2026-11-25", f"the block cards' figures written: {str(mix)[:80]}")
            check(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_load'") is None,
                  "the whole load's record untouched, so the night's load still sees the day as new")
        finally:
            lib_db.Database = was


def test_a_stopped_cases_load_resumes_where_it_stopped():
    """A cases load that runs out of its budget stops between requests, and the file it diffs against next becomes what
    the table holds: the new rows before the stop, the old rows from it on (Dec 3 2026: each load timed out at 50
    minutes, recorded nothing, and the next night redid every write with a day more to add)."""
    import json
    import lib_db
    import ingest_uscis_sample as m
    from lib_db import query_rows as ldb_rows
    row = lambda i, day, st="Case Was Received": f"IOE00000{i:05d},I-765,waiting,{st},{day},2026-11-20,2026-10,daily\n"
    with tempfile.TemporaryDirectory() as folder:
        def night(as_of: str, rows: str) -> None:
            with open(os.path.join(folder, "sample-cases.csv"), "w") as f:
                f.write(HEAD + rows)
            with open(os.path.join(folder, "sample-figures.json"), "w") as f:
                json.dump({"as_of": as_of, "cases": 1200, "by_month": {}, "by_block": {"IOE00000": {}}}, f)
        db = _shim_db()
        was, real_time = lib_db.Database, m.time
        lib_db.Database = lambda: db
        try:
            night("2026-11-25", "".join(row(i, "2026-11-25") for i in range(1200)))
            check(m.load(folder, dry_run=False) == 0, "the first night loads whole")
            second = "".join(row(i, "2026-11-26", "Case Was Approved" if i == 1100 else "Case Was Received") for i in range(1200))
            night("2026-11-26", second)

            class Clock:  # each budget check moves the clock on ten minutes, so the load stops after a few requests
                now = 0.0

                def time(self):
                    self.now += 1500
                    return self.now

                monotonic = staticmethod(real_time.monotonic)
                sleep = staticmethod(lambda s: None)
            m.time = Clock()
            check(m.load(folder, dry_run=False) == 0, "a load out of budget stops cleanly")
            m.time = real_time
            new_days = int(db.scalar("SELECT count(*) FROM uscis_sample_cases WHERE checked_on = '2026-11-26'"))
            check(0 < new_days < 1200, f"some of the night's writes are in, not all: {new_days}")
            check(not os.path.exists(os.path.join(folder, "loaded", "sample-cases.csv")),
                  "the stopped load's file for the next one is the compressed one alone")
            base = m.open_csv(os.path.join(folder, "loaded", "sample-cases.csv.gz")).read().splitlines()[1:]
            table = {str(r[0]): str(r[1]) for r in ldb_rows(db, "SELECT receipt, checked_on FROM uscis_sample_cases")}
            differ = [b.split(",")[0] for b in base if table[b.split(",")[0]] != b.split(",")[4]]
            check(len(base) == 1200 and len(differ) <= 1,
                  f"the next load's file is what the table holds, but for the receipt it stopped at: {differ}")
            doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_load'") or "{}")
            check(doc.get("as_of") == "2026-11-25", f"the whole load's record still names the last whole night: {doc}")
            sent: list[int] = []
            real_run = m.run_stmts if hasattr(m, "run_stmts") else None
            import lib_db as ldb
            real_stmts = ldb.run_stmts

            def counting(dbx, stmts, **kw):
                stmts = list(stmts)
                sent.append(sum(1 for x in stmts if "INTO uscis_sample_cases" in str(x)))
                return real_stmts(dbx, stmts, **kw)

            ldb.run_stmts = counting
            try:
                check(m.load(folder, dry_run=False) == 0, "the next run finishes")
            finally:
                ldb.run_stmts = real_stmts
            check(sum(sent) <= 1200 - new_days + 1, f"it writes only what's left: {sum(sent)} cases for {1200 - new_days} not yet written")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_cases WHERE checked_on = '2026-11-26'")) == 1200,
                  "every case now holds the night's day")
            moves = int(db.scalar("SELECT count(*) FROM uscis_sample_events WHERE to_status = 'Case Was Approved'"))
            check(moves == 1, f"the one status change is recorded once: {moves}")
            doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_load'") or "{}")
            check(doc.get("as_of") == "2026-11-26", "the whole load's record moves on once it's whole")
            _ = real_run
        finally:
            lib_db.Database, m.time = was, real_time


def test_the_last_load_is_kept_compressed():
    """The last whole load's copy, which the next load diffs against, is kept compressed (Dec 14 2026: the plain copies
    of the cases and history files held 5.2 GB of the server's disk beside the inbox's own two). An older loader's plain
    copy is still read and then replaced; the inbox's own files are never removed; a copy that doesn't read back as its
    file never replaces the last one."""
    import gzip
    import json
    import lib_db
    import ingest_uscis_sample as m
    row = lambda i, st="Case Was Received": f"IOE00000{i:05d},I-765,waiting,{st},2026-11-25,2026-11-20,2026-10,daily\n"  # noqa: E731
    with tempfile.TemporaryDirectory() as folder:
        cases, kept = os.path.join(folder, "sample-cases.csv"), os.path.join(folder, m.LOADED, "sample-cases.csv.gz")
        plain = os.path.join(folder, m.LOADED, "sample-cases.csv")

        def night(as_of: str, rows: str) -> None:
            with open(cases, "w") as f:
                f.write(HEAD + rows)
            with open(os.path.join(folder, "sample-figures.json"), "w") as f:
                json.dump({"as_of": as_of, "cases": 50, "by_month": {}, "by_block": {"IOE00000": {}}}, f)

        db = _shim_db()
        was = lib_db.Database
        lib_db.Database = lambda: db
        note = lambda: db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py' ORDER BY id DESC LIMIT 1")  # noqa: E731
        try:
            night("2026-11-25", "".join(row(i) for i in range(50)))
            check(m.load(folder, dry_run=False) == 0, "the first night loads")
            check(os.path.exists(kept) and m.is_packed(kept) and not os.path.exists(plain),
                  "the loaded copy is kept compressed, no plain copy beside it")
            check(gzip.open(kept, "rb").read() == open(cases, "rb").read() and os.path.exists(cases),
                  "it reads back as the file loaded, and the inbox's file stays")

            # An older loader's plain copy: read as the last load, then replaced by the compressed one.
            with gzip.open(kept, "rb") as src, open(plain, "wb") as out:
                out.write(src.read())
            os.remove(kept)
            night("2026-11-26", "".join(row(i, "Case Was Approved" if i == 7 else "Case Was Received") for i in range(50)))
            check(m.load(folder, dry_run=False) == 0 and ", 1 written, 0 deleted, 1 moves" in (note() or ""),
                  f"an older plain copy is diffed against, so only the change is written: {note()}")
            check(os.path.exists(kept) and not os.path.exists(plain), "and the compressed copy replaces it")

            # The next night diffs against the compressed copy.
            night("2026-11-27", "".join(row(i, "Case Was Approved" if i in (7, 8) else "Case Was Received") for i in range(50)))
            check(m.load(folder, dry_run=False) == 0 and ", 1 written, 0 deleted, 1 moves" in (note() or ""),
                  f"the compressed copy is diffed against: {note()}")
            moves = int(db.scalar("SELECT count(*) FROM uscis_sample_events"))
            check(moves == 2, f"each move recorded once over the three nights: {moves}")

            # A copy that doesn't read back never replaces the last one.
            before = open(kept, "rb").read()
            real_open = m.gzip.open

            def bad_open(path, mode="rb", **kw):
                if str(path).endswith(".tmp") and "r" in mode:
                    import io
                    return io.BytesIO(b"not the file")
                return real_open(path, mode, **kw)

            m.gzip.open = bad_open
            try:
                m.keep_loaded(cases, folder, "sample-cases.csv")
                check(False, "a copy that doesn't read back is refused")
            except OSError:
                check(True, "a copy that doesn't read back is refused")
            finally:
                m.gzip.open = real_open
            check(open(kept, "rb").read() == before and not os.path.exists(kept + ".tmp"),
                  "the last copy stays and no part-written copy is left")
        finally:
            lib_db.Database = was

    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    c = "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,"
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "sample-history.csv")
        with open(path, "w") as f:
            f.write(HHEAD + "\n".join((a, c)) + "\n")
        os.makedirs(os.path.join(folder, m.LOADED))
        hkept = m.keep_loaded(path, folder, "sample-history.csv")
        check(m.same_as_kept(path, hkept), "the history file compares equal to its compressed copy")
        with open(path, "a") as f:
            f.write("LIN5590000001,I-765,Case Was Approved,approved,,2026-12-24,2026-12-24,\n")
        check(not m.same_as_kept(path, hkept), "and a changed file doesn't")
        with open(path, "w") as f:
            f.write(HHEAD + "\n".join((a, c)) + "\n" + "x")
        check(not m.same_as_kept(path, hkept), "nor one a byte longer")
        # The inbox's files compressed where they lie, once loaded: what they hold reads the same, and the figures the
        # evening counted from the history file still belong to it.
        good = HHEAD + "\n".join((a, c)) + "\n"
        with open(path, "w") as f:
            f.write(good)
        saved = os.path.join(folder, m.LOADED, m.HISTORY_FIGURES)
        m.save_figures(saved, m.file_signature(path), {k: 1 for k in m.HISTORY_COUNTED})
        check(m.pack_sent(folder) == ["sample-history.csv"] and m.is_packed(path), "the sent history file is compressed in place")
        check(m.same_as_kept(path, hkept) and [r[0] for r in m.iter_history(path)] == [r[0] for r in m.iter_history(hkept)],
              "compressed, it's still the file the last load read, so a repeat writes nothing")
        check(m.saved_figures(saved, m.file_signature(path)) is not None, "and what the evening counted from it still stands")
        check(m.pack_sent(folder) == [], "a second run has nothing left to compress")
        again = m.keep_loaded(path, folder, "sample-history.csv")
        with m.gzip.open(again, "rt") as f:
            check(f.read() == good, "a compressed file is kept as it was sent, never compressed twice")
        with open(path, "w") as f:
            f.write(good)
        real_pack = m.pack_to

        def replaced(src, out):
            made = real_pack(src, out)
            with open(path + ".new", "w") as f:
                f.write(good + c.replace("2026-12-23", "2026-12-24") + "\n")
            os.replace(path + ".new", path)
            return made

        m.pack_to = replaced
        try:
            check(m.pack_sent(folder) == [] and not m.is_packed(path) and not os.path.exists(path + ".pack"),
                  "a newer file landing meanwhile stays as it came")
        finally:
            m.pack_to = real_pack
        hplain = os.path.join(folder, m.LOADED, "sample-history.csv")
        with open(hplain, "w") as f:
            f.write(HHEAD + "\n".join((a, c)) + "\n")
        os.remove(hkept)
        check(m.kept_copy(folder, "sample-history.csv") == hplain and len(list(m.iter_history(hplain))) == 2,
              "an older plain copy is still found and read")


def test_a_history_file_already_loaded_is_skipped_at_once():
    """The same history file twice (two night runs, or a run in the day, before the kit sends the next one): the second
    load stops at once, recorded ok, before reading the file. Dec 7 2026: each such run still read the whole file three
    times and worked out every step time, 18 to 21 minutes with nothing to write, and that fixed cost is what pushed a
    big day past the night unit's limit."""
    import lib_db
    import lib_step_times
    import ingest_uscis_sample as m
    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    c = "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,"
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        was, figures = lib_db.Database, lib_step_times.step_figures
        lib_db.Database = lambda: db
        try:
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, c)) + "\n")
            check(m.load_history(folder) == 0, "the first load runs whole")
            check(os.path.exists(os.path.join(folder, m.LOADED, m.HISTORY_STARTED)),
                  "and leaves the mark the night unit reads, which a stopped load never sets aside")
            def no_figures(*_a, **_k):
                raise AssertionError("worked out the step times for a file it had already loaded")
            lib_step_times.step_figures = no_figures
            check(m.load_history(folder) == 0, "the same file again is nothing to do")
            note = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            status = db.scalar("SELECT status FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            check(status == "ok" and "already loaded" in (note or ""), f"recorded ok, saying so: {status} {note}")
            lib_step_times.step_figures = figures
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, c, "LIN5590000001,I-765,Case Was Approved,approved,,2026-12-24,2026-12-24,")) + "\n")
            check(m.load_history(folder) == 0 and
                  int(db.scalar("SELECT count(*) FROM uscis_sample_history WHERE receipt = 'LIN5590000001'")) == 2,
                  "a changed file still loads")
        finally:
            lib_db.Database, lib_step_times.step_figures = was, figures


def test_the_history_budget_comes_from_the_command():
    """The night unit gives the history step a budget under its own limit (`history --budget-min`), so a big day stops
    cleanly and records where it got to; killed by the unit's timeout instead, it recorded nothing and left the next run
    to diff against the whole table (Dec 7 2026, 5:17 AM)."""
    import lib_db
    import ingest_uscis_sample as m
    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + a + "\n")
            check(m.load_history(folder, budget_s=-1) == 0, "a spent budget given by the command stops the load cleanly")
            note = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            check("budget" in (note or ""), f"and the note names the budget: {note}")
            old = sys.argv
            sys.argv = ["ingest_uscis_sample.py", "history", folder, "--budget-min", "0"]
            try:
                check(m.main() == 0, "the command takes --budget-min")
            finally:
                sys.argv = old
            note = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history' ORDER BY id DESC LIMIT 1")
            check("budget" in (note or ""), f"--budget-min 0 stops at once: {note}")
        finally:
            lib_db.Database = was


def test_a_resumed_history_load_reuses_its_step_times():
    """A stopped history load's next run on the same file reuses the step times it already worked out (Dec 7 2026: the
    7:00 AM run spent its 35 minutes reading the file and working out every step time, then wrote 1,000 rows before
    its budget ran out; each run on the same file would have spent the same minutes again and written the same rows)."""
    import lib_db
    import lib_step_times
    import ingest_uscis_sample as m
    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    c = "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,"
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        was, figures, probe, sleep = lib_db.Database, lib_step_times.step_figures, m.write_probe, m.time.sleep
        lib_db.Database = lambda: db
        # The busy database below backs off HISTORY_BUSY_TRIES times: real sleeps would add two minutes to every check.
        m.time.sleep = lambda s: None
        calls: list[int] = []

        def counted(*args, **kw):
            calls.append(1)
            return figures(*args, **kw)

        lib_step_times.step_figures = counted
        try:
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, c)) + "\n")
            m.write_probe = lambda db_: 9.0  # a busy database: the load stops before writing
            check(m.load_history(folder) == 0 and calls == [1], "the first run works out the step times, then stops")
            m.write_probe = lambda db_: 0.01
            check(m.load_history(folder) == 0 and calls == [1], "the next run on the same file reuses them")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_history")) == 2 and
                  db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_steps'") is not None,
                  "and finishes the load, step times written")
            check(not os.path.exists(os.path.join(folder, m.LOADED, m.HISTORY_FIGURES)),
                  "a whole load leaves no saved step times behind")
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(HHEAD + "\n".join((a, c, "LIN5590000001,I-765,Case Was Approved,approved,,2026-12-24,2026-12-24,")) + "\n")
            m.write_probe = lambda db_: 9.0
            m.load_history(folder)
            check(calls == [1, 1], "a new file works them out again")
        finally:
            lib_db.Database, lib_step_times.step_figures, m.write_probe, m.time.sleep = was, figures, probe, sleep


def test_a_count_before_the_night_leaves_the_table_and_saves_the_read():
    """`history --count-only` (12:20 AM) reads the file and stores its figures, writes no history row, and the night's
    load then never reads the file for its figures again, and stores them once. A run killed at its writes still has
    them stored (Dec 25 2026: a killed run left every one a day old)."""
    import contextlib as ctx
    import io
    import lib_db
    import ingest_uscis_sample as m
    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    c = "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,"
    rows = "SELECT count(*) FROM uscis_sample_history"
    stored = lambda: (db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_next'")
                      and db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_steps'"))
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        db.script(m.HISTORY_DDL)
        path = os.path.join(folder, "sample-history.csv")
        was, count, guarded = lib_db.Database, m.count_history, m.run_guarded
        lib_db.Database = lambda: db
        try:
            with open(path, "w") as f:
                f.write(HHEAD + "\n".join((a, c)) + "\n")
            out = io.StringIO()
            old = sys.argv
            sys.argv = ["ingest_uscis_sample.py", "history", folder, "--count-only"]
            try:
                with ctx.redirect_stdout(out):
                    check(m.main() == 0, "the command takes --count-only")
            finally:
                sys.argv = old
            check(int(db.scalar(rows)) == 0 and stored() is not None, "the count stores its figures and no history row")
            check("the file read and its figures counted, " in out.getvalue() and " min, at " in out.getvalue(),
                  f"each part says its minutes: {out.getvalue()}")
            run = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:history-count' AND status = 'ok'")
            check(run is not None and "2 history rows counted" in run, f"recorded under its own name: {run}")

            def no_count(*_a, **_k):
                raise AssertionError("the night's load read the file for its figures again")
            m.count_history = no_count
            db.execute("DELETE FROM perm_docs WHERE key = 'uscis_sample_next'")
            check(m.load_history(folder) == 0 and int(db.scalar(rows)) == 2, "the night's load goes straight to its writes")
            check(stored() is None, "and doesn't store the same figures twice")
            m.count_history = count

            # A new file whose load dies at its writes: the figures are stored and saved all the same.
            with open(path, "w") as f:
                f.write(HHEAD + "\n".join((a, c, "LIN5590000001,I-765,Case Was Approved,approved,,2026-12-24,2026-12-24,")) + "\n")

            def killed(*_a, **_k):
                raise KeyboardInterrupt
            m.run_guarded = killed
            try:
                m.load_history(folder)
                check(False, "the stand-in kill didn't stop the load")
            except KeyboardInterrupt:
                pass
            check(stored() is not None, "a run killed at its writes leaves the new figures stored")
            m.run_guarded, m.count_history = guarded, no_count
            check(m.load_history(folder) == 0 and int(db.scalar(rows)) == 3, "and the next run starts at the writes")

            # A newer export landing during the count or the writes: neither mixes two files.
            m.count_history = count
            with open(path, "a") as f:
                f.write("WAC5590000001,I-130,Case Was Received,waiting,,2026-11-26,2026-12-20,\n")

            def swapped(real):
                def f(*args, **kw):
                    got = real(*args, **kw)
                    with open(path, "a") as out_:
                        out_.write(f"WAC559000000{len(open(path).readlines())},I-130,Case Was Received,waiting,,2026-11-26,2026-12-20,\n")
                    return got
                return f
            m.count_history = swapped(count)
            check(m.load_history(folder) == 0 and int(db.scalar(rows)) == 3, "a file replaced while it's counted writes nothing")
            m.count_history, m.run_guarded = count, swapped(guarded)
            check(m.load_history(folder) == 0, "a file replaced while it's written stops the load")
            check(m.kept_copy(folder, "sample-history.csv") is None, "and the newer file isn't kept as the one loaded")
            m.run_guarded = guarded
            check(m.load_history(folder) == 0 and int(db.scalar(rows)) == len(open(path).readlines()) - 1, "the next run loads the newer file whole")
        finally:
            lib_db.Database, m.count_history, m.run_guarded = was, count, guarded


def test_a_newer_file_after_the_count_leaves_the_counted_one_to_be_written():
    """The night's load writes the file the evening counted when a newer one came since (Dec 25 and 26 2026: two nights
    read the newer file instead, ran past the window and wrote no row)."""
    import lib_db
    import ingest_uscis_sample as m
    a = "EAC3512345678,I-485,Case Was Received,waiting,2026-11-03,2026-11-04,2026-12-02,"
    c = "LIN5590000001,I-765,Case Was Received,waiting,,2026-11-25,2026-12-23,"
    d = "LIN5590000001,I-765,Case Was Approved,approved,,2026-12-24,2026-12-24,"
    rows = lambda: int(db.scalar("SELECT count(*) FROM uscis_sample_history"))
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        path = os.path.join(folder, "sample-history.csv")
        spare = os.path.join(folder, m.LOADED, m.COUNTED_HISTORY + ".gz")
        was, count, guarded = lib_db.Database, m.count_history, m.run_guarded
        lib_db.Database = lambda: db

        def no_count(*_a, **_k):
            raise AssertionError("the newer file was read in the night")

        def send(*lines):
            with open(path + ".new", "w") as f:
                f.write(HHEAD + "\n".join(lines) + "\n")
            os.replace(path + ".new", path)
        try:
            send(a, c)
            check(m.load_history(folder, count_only=True) == 0 and os.path.exists(spare), "the count keeps the file it read")
            send(a, c, d)
            m.count_history = no_count
            m.run_guarded = lambda *_a, **_k: "its time budget ran out"
            check(m.load_history(folder) == 0 and os.path.exists(spare), "a load that runs out of time leaves the counted file for the next")
            m.run_guarded = guarded
            check(m.load_history(folder) == 0 and rows() == 2, f"the counted file is written whole: {rows()}")
            kept = m.kept_copy(folder, "sample-history.csv")
            check(kept is not None and [k for k, _ in m.iter_history(kept)][-1][0] == "LIN5590000001" and not os.path.exists(spare),
                  "it becomes the last loaded file, compressed once, and the spare is gone")
            check(not os.path.exists(os.path.join(folder, m.LOADED, m.HISTORY_FIGURES)), "and its saved figures with it")
            m.count_history = count
            check(m.load_history(folder, count_only=True) == 0 and rows() == 2, "that evening the newer file is counted")
            m.count_history = no_count
            check(m.load_history(folder) == 0 and rows() == 3 and not os.path.exists(spare), "and its own night writes it, spare gone")

            # Figures and a file that don't belong together are never used.
            m.count_history = count
            send(a, c, d, "WAC5590000001,I-130,Case Was Received,waiting,,2026-11-26,2026-12-20,")
            m.load_history(folder, count_only=True)
            with open(spare, "ab") as f:
                f.write(b"x")
            check(m.counted_earlier(folder) is None, "a copy that changed since isn't taken")
        finally:
            lib_db.Database, m.count_history, m.run_guarded = was, count, guarded


def test_a_stopped_load_still_writes_every_move_and_the_days_moves():
    """The status changes go first, then the day's moves by block, then the new cases, then the ones whose status didn't
    change (Dec 7 2026: the day's moves were counted only once a whole load finished, none had since Dec 1, and the block
    alerts that read them sent nothing for a week; Dec 27 2026: the changed cases waited behind two million new ones). A
    night that stops early still has every move written and counted, and the next run writes neither twice."""
    import json
    import lib_db
    import lib_days
    import ingest_uscis_sample as m
    # A case whose status changed on a day has that day as its "since".
    row = lambda i, day, st="Case Was Received", since="2026-11-20": f"IOE00000{i:05d},I-765,waiting,{st},{day},{since},2026-10,daily\n"
    with tempfile.TemporaryDirectory() as folder:
        def night(as_of: str, rows: str) -> None:
            with open(os.path.join(folder, "sample-cases.csv"), "w") as f:
                f.write(HEAD + rows)
            with open(os.path.join(folder, "sample-figures.json"), "w") as f:
                json.dump({"as_of": as_of, "cases": rows.count("\n"), "by_month": {}, "by_block": {"IOE00000": {}}}, f)
        db = _shim_db()
        was, real_time, real_today = lib_db.Database, m.time, lib_days.today_et
        lib_db.Database = lambda: db
        try:
            held = range(5000, 6200)
            night("2026-11-25", "".join(row(i, "2026-11-25") for i in held))
            check(m.load(folder, dry_run=False) == 0, "the first night loads whole")
            # The second night: 1,500 new cases at the front of the file, three that change status near its end, and the
            # rest only their checked day.
            moved = {6100, 6150, 6199}
            night("2026-11-26", "".join(row(i, "2026-11-26", "Case Was Approved", "2026-11-26") if i in moved else row(i, "2026-11-26")
                                        for i in [*range(1500), *held]))

            class Clock:  # each budget check moves the clock on 25 minutes: the second pass stops after a request or two
                now = 0.0

                def time(self):
                    self.now += 1500
                    return self.now

                monotonic = staticmethod(real_time.monotonic)
                sleep = staticmethod(lambda s: None)
            import datetime as _dt
            lib_days.today_et = lambda: _dt.date(2026, 11, 27)
            m.time = Clock()
            check(m.load(folder, dry_run=False) == 0, "a load out of budget stops cleanly")
            m.time = real_time
            approved = int(db.scalar("SELECT count(*) FROM uscis_sample_cases WHERE status = 'Case Was Approved'"))
            events = int(db.scalar("SELECT count(*) FROM uscis_sample_events WHERE to_status = 'Case Was Approved'"))
            check(approved == 3 and events == 3, f"every status change is in, past the stop too: {approved} cases, {events} events")
            day = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_day_moves'") or "{}")
            check(day.get("day") == "2026-11-26" and day.get("total") == 3, f"and the day's moves are counted: {day}")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_cases WHERE checked_on = '2026-11-26'")) == 3,
                  "the new cases and the ones that only moved their day are left for the next run")
            check(m.load(folder, dry_run=False) == 0, "the next run finishes")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_events WHERE to_status = 'Case Was Approved'")) == 3,
                  "no move written twice")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_cases WHERE checked_on = '2026-11-26'")) == 2700,
                  "every case now holds the night's day")
        finally:
            lib_db.Database, m.time, lib_days.today_et = was, real_time, real_today


def test_a_decision_takes_the_day_uscis_dates_it():
    """A decision's day is the one USCIS's own notice gives ("On December 4, 2026, we approved ..."), not the day the
    sample first saw it: on Dec 5 2026 the page counted 5,284 approvals that day, of which USCIS dated 270 on Dec 5 and
    4,064 on Dec 3 and 4. The dates come from the history file, written as small keyed updates (a day-wide UPDATE held
    the database's write lock for 20 minutes the same day)."""
    import ingest_uscis_sample as m
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(m.DDL)
    m.ensure_events(db)
    ev = [
        ("IOE0000000001", "2026-12-05", "Case Was Approved", "2026-12-03"),  # dated by USCIS: takes its date
        ("IOE0000000002", "2026-12-05", "Case Was Approved", ""),  # no dated notice: the day the sample saw it
        ("IOE0000000003", "2026-12-05", "Case Was Denied", "2026-12-06"),  # a date after the sighting: not a decision day
        ("IOE0000000004", "2026-12-05", "Case Was Approved", "2026-08-01"),  # far before: an older notice's date
        ("IOE0000000005", "2026-12-05", "Case Was Approved", "2026-12-05"),
        ("IOE0000000006", "2026-11-01", "Case Was Approved", "2026-10-30"),  # before `since`: left as it is
    ]
    stmts = list(m.case_statements([], [], [{"receipt": r, "on_day": d, "from_grp": "waiting", "to_grp": "approved",
                                              "from_status": "Case Was Received", "to_status": st, "form": "I-765",
                                              "from_first": "2026-10-20", "from_last": "2026-10-31"} for r, d, st, _ in ev]))
    db.pipeline(stmts + [{"type": "close"}])
    check(int(db.scalar("SELECT count(*) FROM uscis_sample_events WHERE decided_on IS NULL")) == 6,
          "a move has no day until its notice has been read")
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "sample-history.csv")
        with open(path, "w") as f:
            f.write(",".join(m.HISTORY_FIELDS) + "\n")
            for r, d, st, usc in ev:
                f.write(f"{r},I-765,{st},approved,{usc},{d},{d},\n")
        note, done = m.redate(db, path, "2026-12-01")
        check(done, "every move the file can date was dated")
        got = {r: db.scalar("SELECT decided_on FROM uscis_sample_events WHERE receipt = ?", [r]) for r, *_ in ev}
        check(got["IOE0000000001"] == "2026-12-03", f"a notice's own date is its day: {got} {note}")
        check(got["IOE0000000002"] == "2026-12-04", "a notice with no date counts on the last day USCIS was open: Friday, not Saturday")
        check(got["IOE0000000003"] == "2026-12-04", "a date after the sighting isn't taken")
        check(got["IOE0000000004"] == "2026-12-04", "a date months before the sighting isn't taken")
        check(got["IOE0000000005"] == "2026-12-05", "a notice dated the day it was seen stays there")
        check(got["IOE0000000006"] is None, "a move before the first day asked is left alone")
        undated = m.undated_moves(db, "2026-12-01")
        check("IOE0000000001" not in undated and "IOE0000000005" in undated and "IOE0000000006" not in undated,
              f"a dated move is never read again, nor one before the first day: {sorted(undated)}")
        check(not list(m.redate_statements(m.rows_of_receipts(path, undated), undated)), "a second run writes nothing")
        db.execute("UPDATE uscis_sample_events SET decided_on = on_day WHERE receipt = 'IOE0000000001'")
        undated = m.undated_moves(db, "2026-12-01")
        stmts = list(m.redate_statements(m.rows_of_receipts(path, undated), undated))
        check(len(stmts) == 1 and "WHERE receipt = ? AND on_day = ? AND to_status = ?" in stmts[0]["stmt"]["sql"],
              "only the move that moves is written, by its key")
        note, done = m.redate(db, path, "2026-12-01", budget_s=-1)
        check(not done and "NOT ALL DATED" in note, f"a run out of time says so: {note}")


def test_the_last_days_moves_follow_the_history_file():
    """A day's changes come from the history after every load, each once and from the status before it: a card made the
    day its case was approved is never a second approval, and a first reading is never a change."""
    import datetime as dt

    import ingest_uscis_sample as m
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(m.DDL)
    m.ensure_events(db)
    db.script(["CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)"])
    one, two, three = "IOE0000000001", "IOE0000000002", "IOE0000000003"
    # The night's load saw only where the second case ended, so its card read as an approval from "waiting".
    db.pipeline(list(m.case_statements([], [], [{"receipt": two, "on_day": "2026-12-28", "from_grp": "waiting", "to_grp": "approved",
                                                 "from_status": "Case Was Received", "to_status": "Card Was Produced", "form": "I-485",
                                                 "from_first": "2026-11-26", "from_last": "2026-12-27"}])) + [{"type": "close"}])
    rows = [(one, "Case Was Received", "waiting", "", "2026-11-26", "2026-12-27", ""),
            (one, "Case Approved", "approved", "2026-12-27", "2026-12-28", "2026-12-28", ""),
            (two, "Case Was Received", "waiting", "", "2026-11-26", "2026-12-27", ""),
            (two, "Case Approved", "approved", "2026-12-28", "2026-12-28", "2026-12-28", ""),
            (two, "Card Was Produced", "approved", "2026-12-28", "2026-12-28", "2026-12-28", '"Tampa, FL"'),
            (three, "Case Approved", "approved", "2026-12-28", "2026-12-28", "2026-12-28", "")]
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "sample-history.csv")
        with open(path, "w") as f:
            f.write(",".join(m.HISTORY_FIELDS) + "\n")
            f.writelines(f"{r},I-485,{st},{g},{usc},{a},{b},{office}\n" for r, st, g, usc, a, b, office in rows)
        today = dt.date(2026, 12, 28)
        check(m.sync_moves(db, path, today) == (3, None), "two approvals and the card put right")
        got = db.conn.execute("SELECT receipt, decided_on FROM uscis_sample_events WHERE to_grp = 'approved' AND from_grp IS NOT 'approved' ORDER BY 1").fetchall()
        check([tuple(r) for r in got] == [(one, "2026-12-27"), (two, "2026-12-28")], f"each approval once, on USCIS's day: {got}")
        check(m.sync_moves(db, path, today) == (0, None), "a second run writes nothing")
        # A run that comes a week late still takes the changes since the last one, and no older ones.
        db.execute("DELETE FROM uscis_sample_events")
        check(m.sync_moves(db, path, dt.date(2027, 1, 4)) == (3, None), "a late run reads back to where the last one ended")
        db.execute("DELETE FROM uscis_sample_events")
        check(m.sync_moves(db, path, dt.date(2027, 1, 4)) == (0, None), "and the run after it only the last days")
    # A block first read whole this month held approvals nobody saw happen: its days count from the one after the last of them.
    tally = m.BlockApprovals("2026-11-28")
    for i in range(10):
        tally.add(f"IOE00001000{i:02d}".encode(), b"approved", None, b"2026-12-20", b"2026-12-22")
        tally.add(f"IOE00000000{i:02d}".encode(), b"approved", b"waiting", b"2026-12-20", b"2026-12-21")
    tally.add(b"IOE0000000050", b"approved", None, b"2026-12-20", b"2026-12-22")
    check(tally.whole_from() == {"IOE00001": "2026-12-21"}, f"a block with days it missed says from when it's whole: {tally.whole_from()}")


def test_a_load_dates_its_own_moves():
    """The step after each load dates what it wrote, from the file sent beside it, and counts the days again; what the
    file can't date stays on no day at all, and too many of those fail the run (Dec 25 2026: a night without the history's
    step showed 10,027 approvals on Dec 24, the day the sample saw them)."""
    import datetime as dt

    import ingest_uscis_sample as m
    import lib_days
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(m.DDL)
    m.ensure_events(db)
    db.script(["CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)"])
    move = lambda r: {"receipt": r, "on_day": "2026-12-24", "from_grp": "waiting", "to_grp": "approved",  # noqa: E731
                      "from_status": "Case Was Received", "to_status": "Case Was Approved", "form": "I-765",
                      "from_first": "2026-11-26", "from_last": "2026-12-20"}
    ids = [f"IOE00000000{i:02d}" for i in range(1, 6)]
    db.pipeline(list(m.case_statements([], [], [move(r) for r in ids])) + [{"type": "close"}])
    day = lambda r: db.scalar("SELECT decided_on FROM uscis_sample_events WHERE receipt = ?", [r])  # noqa: E731
    was = lib_days.today_et, m.write_day_figures, m.UNDATED_FLOOR
    counted: list[int] = []
    lib_days.today_et = lambda: dt.date(2026, 12, 25)
    m.write_day_figures = lambda *_: counted.append(1) or "the days counted"
    try:
        with tempfile.TemporaryDirectory() as folder:
            m.UNDATED_FLOOR = 0
            check(m.date_new_moves(db, folder) == 1, "with no file to date them from, the run fails")
            check(all(day(r) is None for r in ids), "and the moves stay on no day")
            with open(os.path.join(folder, "sample-history.csv"), "w") as f:
                f.write(",".join(m.HISTORY_FIELDS) + "\n")
                for r, usc in zip(ids[:4], ("2026-12-21", "2026-12-22", "", "2026-12-24")):
                    f.write(f"{r},I-765,Case Was Approved,approved,{usc},2026-12-24,2026-12-24,\n")
            check(m.date_new_moves(db, folder) == 1, "a move the file doesn't hold fails the run past the floor")
            check([day(r) for r in ids] == ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", None],
                  f"each takes USCIS's day, or the last day it was open when the notice gives none (Dec 24 was a day off): {[day(r) for r in ids]}")
            m.UNDATED_FLOOR = 1
            check(m.date_new_moves(db, folder) == 0, "a handful the file lacks doesn't")
            db.execute("UPDATE uscis_sample_events SET decided_on = '2026-12-23' WHERE decided_on IS NULL")
            before = len(counted)
            stamp = lambda day: db.execute(  # noqa: E731
                "INSERT OR REPLACE INTO perm_docs (key, json, computed_at) VALUES (?, '{}', ?)",
                [m.DAILY_MOVES_KEY, int(dt.datetime.fromisoformat(f"{day}T12:00:00-05:00").timestamp() * 1000)])
            stamp("2026-12-25")
            check(m.date_new_moves(db, folder) == 0 and len(counted) == before, "with nothing undated and the days counted today it does nothing")
            stamp("2026-12-24")
            check(m.date_new_moves(db, folder) == 0 and len(counted) == before + 1, "days last counted yesterday are counted again")
    finally:
        lib_days.today_et, m.write_day_figures, m.UNDATED_FLOOR = was


def test_a_case_is_approved_once():
    """A later step of an approved case (its card produced) never reads as a second approval, whatever a stopped load
    left in the move's "from"; a case approved again after a reopening still does."""
    import ingest_uscis_sample as m
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(m.DDL)
    m.ensure_events(db)

    def move(r, day, frm, to, status):
        return {"receipt": r, "on_day": day, "from_grp": frm, "to_grp": to, "from_status": "Interview Was Scheduled",
                "to_status": status, "form": "I-485", "from_first": "2026-11-26", "from_last": day}
    a, b, c = "IOE0000000001", "IOE0000000002", "IOE0000000003"
    db.pipeline(list(m.case_statements([], [], [
        move(a, "2026-12-01", "waiting", "approved", "Case Approved"),
        move(a, "2026-12-04", "waiting", "approved", "Card Was Produced"),  # the stopped load's stale "from"
        move(b, "2026-12-04", "waiting", "approved", "Case Approved"),
        move(c, "2026-12-01", "waiting", "denied", "Case Was Denied"),
        move(c, "2026-12-03", "denied", "waiting", "Case Was Reopened"),
        move(c, "2026-12-05", "waiting", "denied", "Case Was Denied"),
    ])) + [{"type": "close"}])
    check(m.rechain(db, "2026-11-25") == 1, "only the card's step is put right")

    def got(r, d):
        return tuple(db.scalar(f"SELECT {x} FROM uscis_sample_events WHERE receipt = ? AND on_day = ?", [r, d])
                     for x in ("from_grp", "from_status"))
    check(got(a, "2026-12-04") == ("approved", "Case Approved"), f"it left the approval: {got(a, '2026-12-04')}")
    check(got(b, "2026-12-04")[0] == "waiting" and got(c, "2026-12-05")[0] == "waiting", "first and reopened decisions stand")
    check(m.rechain(db, "2026-11-25") == 0, "a second run finds nothing")


def test_the_month_so_far():
    """Each day by USCIS's date, a case counted once, and the month each approved case was filed, from the cases file."""
    import datetime as dt

    import ingest_uscis_sample as m
    from lib_db import read_doc
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(m.DDL)
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    m.ensure_events(db)
    rows = [  # receipt, seen, decided, was, to, form, filed
        *[(f"LIN3510{i:06d}", "2026-12-03", "2026-12-02", "waiting", "approved", "I-485", "2026-07") for i in range(40)],
        *[(f"LIN3520{i:06d}", "2026-12-09", "2026-12-08", "waiting", "approved", "I-485", "2025-10") for i in range(20)],
        ("LIN3530000001", "2026-12-09", "2026-12-08", "waiting", "denied", "I-485", "2026-07"),
        ("LIN3530000002", "2026-12-09", "2026-12-08", "waiting", "approved", "I-485", ""),
        ("LIN3510000000", "2026-12-10", "2026-12-10", "rfe", "approved", "I-485", "2026-07"),  # the same case again
        ("LIN3510000001", "2026-12-10", "2026-12-10", "approved", "approved", "I-485", "2026-07"),  # its card, no decision
        ("LIN3540000001", "2026-12-10", "2026-12-10", "waiting", "approved", "I-140", "2026-06"),  # too few of its form
    ]
    for r, seen, decided, was, to, form, _ in rows:
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, to_status, form, decided_on) "
                   "VALUES (?, ?, ?, ?, ?, ?, ?)", [r, seen, was, to, f"{to} {decided}", form, decided])
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "sample-cases.csv")
        with open(path, "w") as f:
            f.write(",".join(m.CASE_FIELDS) + "\n")
            for r, filed in sorted({(r, filed) for r, *_, filed in rows}):
                f.write(f"{r},I-485,approved,Case Was Approved,2026-12-10,2026-12-08,{filed},\n")
        n = m.write_month_so_far(db, path, dt.date(2026, 12, 11))
        doc = read_doc(db, "uscis_sample_month_so_far")
        got = doc["forms"]["I-485"]
        check(n == 62 and doc["month"] == "2026-12" and doc["to"] == "2026-12-10" and len(got["days"]) == 10, f"the month to its newest day: {n} {doc['to']}")
        check(got["days"][1] == [40, 0] and got["days"][7] == [21, 1] and got["days"][9] == [0, 0], f"a case counts once, on its first day: {got['days']}")
        check(got["filed"] == {"2025-10": 20, "2026-07": 40} and got["undated"] == 1, f"each approved case's filing month: {got}")
        check("I-140" not in doc["forms"] and doc["before"] is None, "too few of a form aren't shown, nor a month never watched whole")
        day_doc = read_doc(db, "uscis_decision_days:I-485")
        check(day_doc["from"] == "2026-12-01" and day_doc["to"] == "2026-12-10" and day_doc["months"]["2026-12"] == got["days"],
              f"the form's own days are the month's: {day_doc}")
        check(read_doc(db, "uscis_decision_days:I-140")["months"]["2026-12"][9] == [1, 0], "a form too small for the month keeps its days")
        check(read_doc(db, "uscis_decision_days:all")["months"]["2026-12"][9] == [1, 0], "and every form together")
        check(m.write_month_so_far(db, path, dt.date(2026, 12, 20)) == 0, "a sample that stopped has no month so far")
        check(m.write_month_so_far(db, None, dt.date(2026, 12, 11)) == 0, "no cases file, no filing months: nothing written")


def test_decision_days_across_months():
    """A new month joins the ones held, a recounted month replaces its old count, a quiet form gets its zeros."""
    import datetime as dt

    import ingest_uscis_sample as m
    from lib_db import read_doc
    from lib_sqlite_shim import SqliteTurso
    db = SqliteTurso()
    db.script(m.DDL)
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    db.execute("INSERT INTO perm_docs VALUES ('uscis_decision_days_other', '{}', 1), ('uscis_decision_day', '{}', 1)")
    m.ensure_events(db)

    def decided(receipt: str, seen: str, day: str, to: str = "approved", form: str = "I-485") -> None:
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, to_status, form, decided_on) "
                   "VALUES (?, ?, 'waiting', ?, ?, ?, ?)", [receipt, seen, to, to, form, day])

    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "sample-cases.csv")
        with open(path, "w") as f:
            f.write(",".join(m.CASE_FIELDS) + "\n")
        decided("LIN3510000001", "2026-12-30", "2026-12-30")
        decided("LIN3510000002", "2026-12-30", "2026-12-30", form="I-90")
        decided("LIN3510000003", "2026-12-30", "2026-12-30", form="not a form")
        m.write_month_so_far(db, path, dt.date(2026, 12, 31))
        # Two more December days turn up in January's first week, one of them on a notice dated late.
        decided("LIN3510000004", "2027-01-03", "2026-12-31", "denied")
        decided("LIN3510000005", "2027-01-03", "2027-01-02")
        m.write_month_so_far(db, path, dt.date(2027, 1, 4))
        doc = read_doc(db, "uscis_decision_days:I-485")
        check((doc["from"], doc["to"], list(doc["months"])) == ("2026-12-01", "2027-01-03", ["2026-12", "2027-01"]), f"both months: {doc}")
        check(doc["months"]["2026-12"][29:] == [[1, 0], [0, 1]] and len(doc["months"]["2026-12"]) == 31, "December counted again, whole")
        check(doc["months"]["2027-01"] == [[0, 0], [1, 0], [0, 0]], "January to its newest day")
        quiet = read_doc(db, "uscis_decision_days:I-90")
        check(quiet["to"] == "2027-01-03" and quiet["months"]["2027-01"] == [[0, 0]] * 3, "a quiet form runs to the same day")
        # Past the first week the finished month stands as it was written.
        decided("LIN3510000006", "2027-01-09", "2026-12-31")
        decided("LIN3510000007", "2027-01-09", "2027-01-09")
        m.write_month_so_far(db, path, dt.date(2027, 1, 10))
        doc = read_doc(db, "uscis_decision_days:I-485")
        check(doc["months"]["2026-12"][30] == [0, 1] and doc["months"]["2027-01"][8] == [1, 0], "December stands, January goes on")
        # Where our checks are behind, December is read again until a write has seen them finish with its last day.
        december = lambda: read_doc(db, "uscis_decision_days:I-485")["months"]["2026-12"][30]  # noqa: E731
        m.write_month_so_far(db, path, dt.date(2027, 1, 10), dt.date(2026, 12, 28))
        check(december() == [1, 1], "still behind on the 9th: December's last day is counted again")
        decided("LIN3510000008", "2027-01-15", "2026-12-31")
        m.write_month_so_far(db, path, dt.date(2027, 1, 16), dt.date(2027, 1, 2))
        check(december() == [2, 1], "the write that finds it finished counts it once more")
        decided("LIN3510000009", "2027-01-16", "2026-12-31")
        m.write_month_so_far(db, path, dt.date(2027, 1, 17), dt.date(2027, 1, 3))
        check(december() == [2, 1], "then December stands")
        check(read_doc(db, "uscis_decision_days:not a form") is None, "words that aren't a form's name get no document")
        check(read_doc(db, "uscis_decision_days_other") == {}, "a neighbouring document is left alone")


def test_decisions_by_weekday():
    """Whole settled weeks only, a holiday left out, a later notice in the same group never a second decision."""
    import json
    import ingest_uscis_sample as m
    from lib_sqlite_shim import SqliteTurso

    day = m.dt.date.fromisoformat
    check(m.weekday_window(day("2026-12-05")) is None, "a week whose Sunday our checks haven't finished with waits")
    check(m.weekday_window(day("2026-12-06")) == (day("2026-11-30"), day("2026-12-06")), "once they have, it counts")
    first, last = m.weekday_window(day("2027-06-06"))
    check(((last - first).days + 1, first.weekday(), last.weekday()) == (84, 0, 6), "twelve whole weeks at most")
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    m.ensure_events(db)
    moves = [("2026-12-21", "waiting", "approved"), ("2026-12-21", "approved", "approved"), ("2026-12-22", None, "denied"),
             ("2026-12-25", "waiting", "approved"), ("2026-12-27", "waiting", "rfe")]
    for i, (on, was, to) in enumerate(moves):
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, to_status, form, decided_on) "
                   "VALUES (?, ?, ?, ?, 's', 'I-485', ?)", [f"IOE000000000{i}", on, was, to, on])
    check(m.write_weekdays(db, day("2026-12-28")) == 27, "28 days less Christmas")
    check(m.write_weekdays(db, None) == 0, "no cases file, nothing counted")
    doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_weekdays'"))
    check(doc["forms"] == {"": [[1, 0], [0, 1], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]}, f"one approval, one denial ({doc})")
    check((doc["days"], doc["holidays"]) == ([4, 4, 4, 4, 3, 4, 4], ["2026-12-25"]), "the holiday isn't a Friday")


def test_the_newest_finished_day():
    """A day is finished once 95% of the open cases have been looked at after it: slow checks hold it back."""
    import ingest_uscis_sample as m

    def settled(looked: dict[str, int], closed_on: str = "2026-12-01"):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "sample-cases.csv")
            with open(path, "w") as f:
                f.write(",".join(m.CASE_FIELDS) + "\n")
                n = 0
                for on, count in looked.items():
                    for _ in range(count):
                        n += 1
                        f.write(f'LIN35{n:08d},I-485,waiting,"Case Was Received, And More",{on},2026-12-01,2026-07,\n')
                for i in range(500):  # decided cases aren't looked at again, and say nothing about the pace
                    f.write(f"LIN36{i:08d},I-485,approved,Case Was Approved,{closed_on},2026-12-01,2026-07,\n")
            got = m.settled_day(path)
            return got and got.isoformat()

    check(settled({"2026-12-15": 3, "2026-12-16": 47, "2026-12-17": 50}) == "2026-12-15", "97% looked at after the 15th")
    check(settled({"2026-12-20": 16, "2026-12-21": 19, "2026-12-22": 18, "2026-12-23": 47}) == "2026-12-19",
          "a slow spell: a sixth not looked at since the 20th, so the 19th is the last finished day")
    check(settled({"2026-12-17": 100}) == "2026-12-16", "all looked at on one day: the day before it is finished")
    check(settled({}) is None and m.settled_day(None) is None, "no open case or no file: no day")


def test_this_week_against_last():
    """The seven days to the newest finished one, against the seven before them, both whole."""
    import json
    import ingest_uscis_sample as m
    from lib_sqlite_shim import SqliteTurso

    day = m.dt.date.fromisoformat
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    m.ensure_events(db)
    # (seen, decided, was, to): our checks have finished with Dec 21, whenever each change turned up.
    moves = [("2026-12-21", "2026-12-21", "waiting", "approved"), ("2026-12-21", "2026-12-15", "waiting", "denied"),
             ("2026-12-14", "2026-12-14", "waiting", "approved"), ("2026-12-18", "2026-12-14", "waiting", "approved"),
             ("2026-12-14", "2026-12-08", "waiting", "approved"), ("2026-12-21", "2026-12-20", "approved", "approved"),
             ("2026-12-22", "2026-12-22", "waiting", "approved")]
    for i, (seen, on, was, to) in enumerate(moves):
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, to_status, form, decided_on) "
                   "VALUES (?, ?, ?, ?, 's', 'I-485', ?)", [f"IOE000000000{i}", seen, was, to, on])
    check(m.write_two_weeks(db, day("2026-12-21"), day("2026-12-24")) == 2, "a day still filling isn't in the week")
    doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_two_weeks'"))
    check((doc["from"], doc["to"]) == ("2026-12-15", "2026-12-21"), "seven finished days")
    got = doc["forms"][""]
    check(got["now"] == [[0, 1], *[[0, 0]] * 5, [1, 0]], f"this week, by day ({got['now']})")
    check(got["before"] == [[1, 0], *[[0, 0]] * 5, [2, 0]], f"last week whole, late finds included ({got['before']})")
    check("I-485" not in doc["forms"], "a form with a handful of decisions isn't compared")
    check(m.write_two_weeks(db, day("2026-12-21"), day("2026-12-31")) == 0, "a sample that stopped has no this week")
    check(m.write_two_weeks(db, None, day("2026-12-24")) == 0, "no cases file, nothing compared")


def test_what_uscis_did_each_day():
    """Every change by kind and by USCIS's day: a file moved to another system is paperwork, never a step."""
    import json
    import ingest_uscis_sample as m
    from lib_move_kinds import KINDS, TABLE, move_kind
    from lib_sqlite_shim import SqliteTurso

    check(move_kind("waiting", "approved", "Case Was Approved") == "approved", "a decision is its group")
    check(move_kind("approved", "approved", "Card Was Mailed To Me") == "card", "a card on its way isn't a second approval")
    check(move_kind("approved", "approved", "Case Was Approved") == "paper", "the same outcome in other words")
    check(move_kind("waiting", "waiting", "Case Migrated To ELIS") == "paper", "a file moved between systems")
    check(move_kind("rfe", "waiting", "Response To USCIS' Request For Evidence Was Received") == "evidence", "an answer that came in")
    check(move_kind("waiting", "denied", "Case Was Denied") == "ended", "a denial")
    check(move_kind("waiting", "waiting", "A status USCIS adds tomorrow") == "moved", "an unknown step while waiting still counts as one")
    kinds = set(KINDS)
    check({*TABLE["into"].values(), *TABLE["within"].values(), *TABLE["titles"].values()} <= kinds, "every kind named is a kind")
    day = m.dt.date.fromisoformat
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    m.ensure_events(db)
    for i, (on, was, to, title) in enumerate([("2026-12-01", "waiting", "approved", "Case Was Approved"),
                                              ("2026-12-02", "waiting", "waiting", "Case Migrated To ELIS")]):
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, to_status, form, decided_on) "
                   "VALUES (?, ?, ?, ?, ?, 'I-485', ?)", [f"IOE000000000{i}", on, was, to, title, on])
    check(m.write_daily_moves(db, day("2026-12-01"), day("2026-12-03")) == 2, "both days counted")
    doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_sample_daily_moves'"))
    check((doc["from"], doc["to"], doc["settled"]) == ("2026-11-30", "2026-12-02", "2026-12-01"), "from the first whole day watched")
    row = {k: [d[doc["kinds"].index(k)] for d in doc["forms"][""]] for k in ("approved", "paper")}
    check(row == {"approved": [0, 1, 0], "paper": [0, 0, 1]} and list(doc["forms"]) == [""], f"each on its day, small forms left out ({row})")


def test_decisions_by_receipt_letters():
    """Each decision once by its receipt's letters, over the days to the finished one, none before the sample watched whole."""
    import json
    import ingest_uscis_sample as m
    from lib_sqlite_shim import SqliteTurso

    day = m.dt.date.fromisoformat
    db = SqliteTurso()
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    m.ensure_events(db)

    def move(receipt, form, was, to, on):
        db.execute("INSERT INTO uscis_sample_events (receipt, on_day, from_grp, to_grp, to_status, form, decided_on) "
                   "VALUES (?, ?, ?, ?, 'x', ?, ?)", [receipt, on, was, to, form, on])

    for i in range(90):
        move(f"IOE00000{i:05d}", "I-485", "waiting", "approved", "2026-12-02")
    for i in range(12):
        move(f"MSC00000{i:05d}", "I-485", "waiting", "denied", "2026-12-19")
    move(f"MSC{0:010d}", "I-485", "denied", "approved", "2026-12-18")       # its newer denial stands
    move("LIN3500000001", "I-485", "waiting", "approved", "2026-12-20")      # a day still filling
    move("LIN3500000002", "I-485", "waiting", "approved", "2026-11-30")      # before the first whole month
    move("LIN3500000003", "I-485", "approved", "approved", "2026-12-03")     # reworded, not decided
    move("SRC3500000001", "I-129F", "waiting", "approved", "2026-12-03")     # too few of the form for a table
    check(m.write_decision_letters(db, day("2026-12-19"), dry_run=True) == 103 and
          int(db.scalar("SELECT COUNT(*) FROM perm_docs")) == 0, "a dry run writes nothing")
    check(m.write_decision_letters(db, day("2026-12-19")) == 103, "every decision to the finished day, once a case")
    doc = json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_decision_letters'"))
    check((doc["from"], doc["to"]) == ("2026-12-01", "2026-12-19"), f"no day before December 1 ({doc['from']})")
    check(doc["forms"] == {"": [["IOE", 90, 0], ["MSC", 0, 12], ["SRC", 1, 0]], "I-485": [["IOE", 90, 0], ["MSC", 0, 12]]}, f"{doc['forms']}")
    check(m.write_decision_letters(db, day("2027-01-20")) == 0 and
          json.loads(db.scalar("SELECT json FROM perm_docs WHERE key = 'uscis_decision_letters'"))["to"] == "2026-12-19",
          "a stretch with nothing decided keeps the last document")
    check(m.write_decision_letters(db, None) == 0, "no finished day: nothing written")


def test_an_asked_blocks_load():
    """An asked block's figures in minutes (Dec 14 2026): block-figures.json's blocks get their estimate row and a card
    counted from their own cases in the table, every other block's rows stay, and written.json names what was written.
    A block whose walk's cases haven't reached the table waits, and one whose own figures can't be right is set aside
    while the rest load; a file with a receipt number, a block that isn't online, an older day or no block to load is
    refused whole; and a full load that read a block before its walk was over gets the newer reading put back."""
    import json
    import lib_db
    import ingest_uscis_sample as m

    def entry(checked: int, cases: int) -> dict:
        return {"_checked": checked, "_walked_share": checked / 100_000, "_skipped": 0, "_draws": 0,
                "I-129": {"counted": cases, "walked_cases": cases, "drawn_cases": 0, "rest_unknown": False,
                          "rest_share": None, "groups": {"approved": {"count": cases, "estimated": float(cases),
                                                                       "share": 1.0, "low": 1.0, "high": 1.0}}}}

    def rows(db) -> dict:
        return {(k, b): (d, json.loads(j)) for k, b, d, j in
                lib_db.query_rows(db, "SELECT kind, block, as_of, json FROM uscis_sample_block_rows")}

    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        db.script(m.DDL)
        lib_db.write_doc(db, "uscis_sample", {"as_of": "2026-12-13", "cases": 10, "made_at": "2026-12-13T06:00:00-05:00"})
        m.write_block_rows(db, "2026-12-13", {"online": {"IOE09366": {"_checked": 100000}, "IOE00000": entry(40_000, 2)},
                                              "mix": {"IOE09366": {"I-485": [["approved", "", 5]]}}})
        stmts = m.case_statements([{"receipt": f"IOE00000000{i:02d}", "form": "I-129", "grp": "approved",
                                    "status": "Case Was Approved", "checked_on": "2026-12-14", "since_on": "2026-12-14",
                                    "month": "", "kind": "priority"} for i in range(30)], [], [])
        lib_db.run_stmts(db, stmts, one_commit=True)
        bundle = {"as_of": "2026-12-14", "made_at": "2026-12-14T21:05:00.123456-05:00",
                  "by_block": {"IOE00000": entry(100_000, 30), "IOE09093": entry(11_124, 40)}}

        def send(b) -> int:
            with open(os.path.join(folder, m.BLOCKS_FILE), "w") as f:
                json.dump(b, f)
            return m.load_blocks(folder)

        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            check(send(bundle) == 0, "the asked blocks' file loads")
            got = rows(db)
            check(got.get(("online", "IOE00000")) == ("2026-12-14", bundle["by_block"]["IOE00000"]),
                  "the walked block's estimate row is the file's entry, with the file's day")
            card = got.get(("mix", "IOE00000"), ("", {}))
            check(card[0] == "2026-12-14" and card[1] == {"I-129": [["approved", "", 30]]},
                  f"its card counted from its 30 cases in the table: {card}")
            check(got.get(("online", "IOE09366")) == ("2026-12-13", {"_checked": 100000})
                  and ("mix", "IOE09366") in got, "every other block's rows stay as they were")
            check(("online", "IOE09093") not in got,
                  "a block with far fewer cases in the table than its figures count waits for them")
            run = lib_db.query_rows(db, "SELECT status, note FROM ingest_runs WHERE script = ? ORDER BY id DESC LIMIT 1",
                                    [f"{m.SCRIPT}:blocks"])[0]
            check(run[0] == "failed" and "IOE09093" in run[1], f"and the run says so, red: {run}")
            written = json.load(open(os.path.join(folder, m.BLOCKS_WRITTEN)))
            check(set(written["by_block"]) == {"IOE00000"} and written["totals"] == {"IOE00000": 30}
                  and written["as_of"] == "2026-12-14", f"written.json names what was written: {written.get('totals')}")
            before = rows(db)
            bad = {**bundle, "by_block": {"IOE00000": {**entry(100_000, 30), "note": "IOE0000000001"}}}
            check(send(bad) == 1 and rows(db) == before, "a file holding a receipt number is refused whole")
            for name, b in (("a walked share past one", {**bundle, "by_block": {"IOE00000": {**entry(100_000, 30), "_walked_share": 2}}}),
                            ("an unknown field", {**bundle, "by_block": {"IOE00000": {**entry(100_000, 30), "_secret": 1}}}),
                            ("a paper block", {**bundle, "by_block": {"EAC359021": entry(10_000, 3)}}),
                            ("no day", {k: v for k, v in bundle.items() if k != "as_of"}),
                            ("a day older than the last load's", {**bundle, "as_of": "2026-12-12"})):
                check(send(b) == 1 and rows(db) == before, f"{name} is refused, nothing written")
            m.write_block_rows(db, "2026-12-14", {"online": {"IOE00000": entry(90_000, 30)}})
            check(send({**bundle, "by_block": {"IOE00000": entry(100_000, 30), "IOE09676": entry(100_005, 40)}}) == 0,
                  "a block with more numbers checked than it has doesn't stop the one beside it")
            got = rows(db)
            check(got[("online", "IOE00000")][1]["_checked"] == 100_000 and ("online", "IOE09676") not in got,
                  "... which loads, while the odd one is left out")
            run = lib_db.query_rows(db, "SELECT status, note FROM ingest_runs WHERE script = ? ORDER BY id DESC LIMIT 1",
                                    [f"{m.SCRIPT}:blocks"])[0]
            check(run[0] == "failed" and "set aside" in run[1] and "IOE09676" in run[1], f"... and the run names it, red: {run}")
            # A full load whose export read the block before its walk was over writes its older reading ...
            m.write_block_rows(db, "2026-12-15", {"online": {"IOE00000": entry(60_000, 12)},
                                                  "mix": {"IOE00000": {"I-129": [["approved", "", 12]]}}})
            lib_db.write_doc(db, "uscis_sample", {"as_of": "2026-12-15", "cases": 10})
            check(m.load_blocks(folder, after_load=True) == 0, "the put-back after a full load runs")
            got = rows(db)
            check(got[("online", "IOE00000")][1]["_checked"] == 100_000 and got[("mix", "IOE00000")][1] == {"I-129": [["approved", "", 30]]},
                  f"... and the newer reading is put back: {got[('online', 'IOE00000')][1]['_checked']}")
            m.write_block_rows(db, "2026-12-15", {"online": {"IOE00000": entry(100_000, 30)}})
            m.load_blocks(folder, after_load=True)
            check(rows(db)[("online", "IOE00000")][0] == "2026-12-15", "a full load's reading as far along wins after it")
        finally:
            lib_db.Database = was


def test_center_figures():
    import ingest_uscis_sample as m
    group = lambda n, low, high: {"estimated": n, "low": low, "high": high}  # noqa: E731
    block = {"I-140": {"counted": 10, "groups": {"approved": group(80, 0.7, 0.9), "waiting": group(20, 0.1, 0.3)}}}
    got = m.center_figures({"LIN25001": block, "LIN25002": block, "SRC25001": block, "EAC25001": block})
    lin = got["NSC"]["I-140"]
    check(set(got) == {"NSC", "TSC"} and lin["counted"] == 20 and lin["total"] == 200
          and lin["approved"] == {"estimated": 160, "low": 140, "high": 180},
          f"each center adds its own paper blocks, the range summed with them: {lin}")


def test_a_timed_out_request_goes_again_in_smaller_parts():
    import ingest_uscis_sample as m
    import lib_db
    was, sleep = lib_db.run_stmts, m.time.sleep
    calls: list[int] = []

    def slow_past(limit, message="libsql error: {\"code\": \"TRANSACTION_TIMEOUT\"}"):
        def run(db, stmts, per_request=200, one_commit=False):
            calls.append(per_request)
            check(one_commit and len(stmts) == 500, "every statement goes again, each request one transaction")
            if per_request > limit:
                raise RuntimeError(message)
            return [1] * len(stmts)
        return run

    try:
        m.time.sleep = lambda s_: None
        chunk = [{"n": i} for i in range(500)]
        lib_db.run_stmts = slow_past(100)
        m.write_chunk(None, chunk)
        check(calls == [500, 100], f"500 at once, then 100 at a time: {calls}")
        for limit, message, want in ((0, "TRANSACTION_TIMEOUT", [500, 100, 20]), (0, "UNIQUE constraint failed", [500])):
            calls.clear()
            lib_db.run_stmts = slow_past(limit, message)
            try:
                m.write_chunk(None, chunk)
                check(False, "a load that can't write must stop")
            except RuntimeError as exc:
                check(message in str(exc) and calls == want, f"{message}: tried {calls}, then stopped")
    finally:
        lib_db.run_stmts, m.time.sleep = was, sleep


def _case(n: int, status: str = "Case Was Received", grp: str = "waiting", since: str = "2026-12-20", checked: str = "2026-12-24",
          kind: str = "daily") -> str:
    return f"IOE00000{n:05d},I-765,{grp},{status},{checked},{since},2026-10,{kind}\n"


def _send(folder: str, rows: list[str], day: str) -> None:
    """A new export under the same names, as the sender leaves it: each file renamed into place."""
    import json
    for name, text in (("sample-cases.csv", HEAD + "".join(rows)),
                       ("sample-figures.json", json.dumps({"as_of": day, "cases": len(rows), "by_month": {}, "by_block": {}}))):
        with open(os.path.join(folder, name + ".new"), "w") as f:
            f.write(text)
        os.replace(os.path.join(folder, name + ".new"), os.path.join(folder, name))


def _table(db) -> dict:
    from lib_db import query_rows
    return {r[0]: r[1] for r in query_rows(db, "SELECT receipt, status FROM uscis_sample_cases")}


def test_a_file_that_lands_during_a_load_waits_for_the_next():
    """Dec 24 2026: a newer export took the name while the load ran, the load kept that one as the file it had loaded,
    and the next load wrote nothing: about 168,000 new cases and a day's changes never reached the table."""
    import gzip as gz
    import json
    import lib_db
    import ingest_uscis_sample as m
    first = [_case(1), _case(2), _case(3)]
    second = [_case(1), _case(2, "Case Was Approved", "approved", "2026-12-25", "2026-12-25"), _case(3), _case(4, checked="2026-12-25")]
    with tempfile.TemporaryDirectory() as folder:
        _send(folder, first, "2026-12-24")
        db = _shim_db()
        real, landed = db.pipeline, []

        def spy(reqs, **kw):
            if not landed and any("INTO uscis_sample_cases" in sql for sql in lib_db.request_sqls(reqs)):
                landed.append(1)
                _send(folder, second, "2026-12-25")
            return real(reqs, **kw)

        db.pipeline = spy
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            check(m.load(folder, dry_run=False) == 0 and landed == [1], "a load goes on while a newer file lands under its name")
            check(sorted(_table(db)) == ["IOE0000000001", "IOE0000000002", "IOE0000000003"], "it writes the file it started with")
            with gz.open(os.path.join(folder, "loaded", "sample-cases.csv.gz"), "rt") as f:
                check(f.read() == HEAD + "".join(first), "and keeps that one as the file it loaded, never the newer")
            with open(os.path.join(folder, "loaded", "sample-figures.json")) as f:
                check(json.load(f)["as_of"] == "2026-12-24", "with the figures it stored, for what tells people about the load")
            check(m.load(folder, dry_run=False) == 0 and _table(db).get("IOE0000000004") == "Case Was Received"
                  and _table(db).get("IOE0000000002") == "Case Was Approved", "the next load writes the newer file's changes")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_events WHERE to_status = 'Case Was Approved'")) == 1,
                  "the move among them")
        finally:
            lib_db.Database = was


def test_base_from_table():
    """The next load's base read from the table: what an earlier load missed is written by the next one."""
    import gzip as gz
    import lib_db
    import ingest_uscis_sample as m
    now = [_case(1), _case(2, "Case Was Approved", "approved", "2026-12-23"), _case(3), _case(4),
           _case(5, "Case Was Approved", "approved", "2026-12-24", kind="typed")]
    page = m.CASES_PAGE
    with tempfile.TemporaryDirectory() as folder:
        db = _shim_db()
        was = lib_db.Database
        lib_db.Database = lambda: db
        try:
            _send(folder, [_case(1), _case(2), _case(3), _case(5)], "2026-12-23")
            check(m.load(folder, dry_run=False) == 0, "a first load")
            # A typed number's answer goes into the table in the day, its move left to the night's load.
            db.execute("UPDATE uscis_sample_cases SET status = 'Case Was Approved', grp = 'approved', since_on = '2026-12-24', "
                       "kind = 'typed' WHERE receipt = 'IOE0000000005'")
            # The fault: the kept file says case 2's approval and case 4 were written, and the table has neither.
            with gz.open(os.path.join(folder, "loaded", "sample-cases.csv.gz"), "wt") as f:
                f.write(HEAD + "".join([now[0], now[1], now[2], now[3], _case(5)]))
            kept = lambda: gz.open(os.path.join(folder, "loaded", "sample-cases.csv.gz"), "rt").read()  # noqa: E731
            before = kept()
            m.CASES_PAGE = 2
            check(m.base_from_table(folder, budget_s=-1) == 1 and kept() == before, "a run whose time is up leaves the kept file as it was")
            check(m.base_from_table(folder) == 0, "the base is read from the table")
            check(kept() == HEAD + "".join([_case(1), _case(2), _case(3), _case(5)]),
                  "it holds what the table holds, and a typed number's reading from the file, so its move is still recorded")
            note = db.scalar("SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_sample.py:base' ORDER BY id DESC LIMIT 1")
            check("had 1 the table lacks and 1 at another status" in str(note), f"its run row says what the kept file had wrong: {note}")
            _send(folder, now, "2026-12-25")
            check(m.load(folder, dry_run=False) == 0 and _table(db) == {r.split(",")[0]: r.split(",")[3] for r in now},
                  "the next load writes both")
            check(int(db.scalar("SELECT count(*) FROM uscis_sample_events WHERE to_status = 'Case Was Approved'")) == 2,
                  "with a move for the missed approval and for the typed number")
            before = kept()
            db.execute("DELETE FROM uscis_sample_cases WHERE receipt > 'IOE0000000002'")
            check(m.base_from_table(folder) == 1 and kept() == before, "a table far short of the last load's cases is refused")
            check(sorted(os.listdir(os.path.join(folder, "loaded"))) == ["sample-cases.csv.gz", "sample-figures.json"], "no half-made file stays")
        finally:
            m.CASES_PAGE = page
            lib_db.Database = was


def test_a_status_dated_again_the_same_day_is_one_row():
    """USCIS dated a notice December 30 and then December 31 within the day: one row, with the newer date. Rows truly out
    of order are still refused."""
    import ingest_uscis_sample as m
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "sample-history.csv")
        made = "Advance Parole Document Was Produced"
        rows = [
            "LIN3500000001,I-131,Case Was Received,waiting,2026-02-23,2026-11-29,2026-12-30,",
            f"LIN3500000001,I-131,{made},approved,2026-12-30,2026-12-31,2027-01-02,",
            f"LIN3500000001,I-131,{made},approved,2026-12-31,2026-12-31,2026-12-31,",
            "LIN3500000002,I-131,Case Was Received,waiting,2026-02-23,2026-11-29,2026-12-31,",
        ]
        def write(lines):
            with open(path, "w") as f:
                f.write(",".join(m.HISTORY_FIELDS) + "\n" + "\n".join(lines) + "\n")
        write(rows)
        for checked in (False, True):
            got = [row for _, row in m.iter_history(path, checked=checked)]
            check(len(got) == 3 and got[1][4:7] == ("2026-12-31", "2026-12-31", "2027-01-02"),
                  f"one row, the newest date and the last day it was seen: {got[1:2]}")
        write([rows[1], rows[0]])
        try:
            list(m.iter_history(path))
            check(False, "rows out of order are refused")
        except m.SampleError as exc:
            check("order" in str(exc), f"rows out of order are refused: {exc}")


def main() -> int:
    # Every test in the file: a list kept by hand left three of them never run (Dec 24 2026).
    for fn in [f for name, f in list(globals().items()) if name.startswith("test_")]:
        fn()
    print(f"\n{len(fails)} failure(s)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
