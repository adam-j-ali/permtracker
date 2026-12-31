#!/usr/bin/env python3
"""build_case_index.py against real SQLite, split the way the server splits it.

Two in-memory databases routed like the real client (lib_sqlite_shim.SplitSqlite): the LCA file and lca_search on
one, everything else on the other. Values come back as libSQL sends them (integers as strings), so a diff that
compared a stored '1' with a built 1 would rewrite every row and show here as a second run writing anything. Case
numbers and receipts are made up.

    python3 scripts/test_build_case_index.py
"""
from __future__ import annotations

import contextlib
import datetime as dt
import io
import json
import os
import time
import pathlib
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import build_case_index as bci  # noqa: E402
import lib_receipt_changes as receipts  # noqa: E402
from lib_db import run_stmts, stmt  # noqa: E402
import lib_search_changes as said  # noqa: E402
import lib_packed_receipts as packed  # noqa: E402
from lib_sqlite_shim import SplitSqlite  # noqa: E402
from lib_status_groups import GROUPS  # noqa: E402

FAILURES: list[str] = []
SCHEMA = pathlib.Path(__file__).resolve().parent / "fixtures" / "receipts_schema.json"
SCHEMA_ABOUT = ("How the USCIS receipts are kept, for the site's search tests (src/lib/search/__tests__/fixture.ts). Made from "
                "scripts/build_case_index.py receipts_schema; rewrite with WRITE_RECEIPTS_SCHEMA=1 python3 scripts/test_build_case_index.py.")
ET = ZoneInfo("America/New_York")


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name}\n         got  {got!r}\n         want {want!r}")


def ms(day: str, hour: int = 12) -> int:
    y, m, d = map(int, day.split("-"))
    return int(dt.datetime(y, m, d, hour, tzinfo=ET).timestamp() * 1000)


FILE_COLS = ("case_number TEXT PRIMARY KEY, case_status TEXT, received_date TEXT, decision_date TEXT, "
             "employer_name TEXT, employer_slug TEXT, job_title TEXT, soc_code TEXT, wage REAL, wage_unit TEXT, "
             "worksite_state TEXT, worksite_city TEXT, visa_class TEXT, attorney_name TEXT, attorney_slug TEXT")
PERM_COLS = ("case_number TEXT PRIMARY KEY, status TEXT NOT NULL, received_date TEXT, decision_date TEXT, "
             "employer_name TEXT, employer_slug TEXT, state TEXT, job_title TEXT, soc_code TEXT, attorney_name TEXT, "
             "attorney_slug TEXT, wage REAL, worksite_city TEXT, citizenship TEXT, birth_country TEXT, visa_class TEXT")
LIVE_COLS = ("case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER, "
             "employer_name TEXT, employer_slug TEXT, job_title TEXT, visa_type TEXT, fetched_at INTEGER NOT NULL")
EVENT_COLS = ("case_number TEXT NOT NULL, changed_at INTEGER NOT NULL, from_status TEXT, to_status TEXT, "
              "to_final INTEGER, PRIMARY KEY (case_number, changed_at))")


def seeded() -> SplitSqlite:
    db = SplitSqlite()
    m, lca = db.main.conn, db.lca.conn
    m.executescript(f"""
        CREATE TABLE perm_cases ({PERM_COLS});
        CREATE TABLE perm_cases_history ({PERM_COLS});
        CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT,
            is_final INTEGER, employer_name TEXT, job_title TEXT, fetched_at INTEGER NOT NULL);
        CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, employer_slug TEXT);
        CREATE TABLE perm_case_events ({EVENT_COLS};
        CREATE TABLE pwd_cases ({FILE_COLS});
        CREATE TABLE pwd_case_status ({LIVE_COLS});
        CREATE TABLE pwd_case_events ({EVENT_COLS};
        CREATE TABLE seasonal_cases ({FILE_COLS});
        CREATE TABLE seasonal_case_status ({LIVE_COLS});
        CREATE TABLE seasonal_case_events ({EVENT_COLS};
        CREATE TABLE seasonal_postings (case_number TEXT PRIMARY KEY, visa TEXT, employer_name TEXT,
            employer_slug TEXT, job_title TEXT, soc_code TEXT, worksite_state TEXT, worksite_city TEXT, wage REAL,
            wage_unit TEXT, submitted_date TEXT);
        CREATE TABLE lca_case_status ({LIVE_COLS});
        CREATE TABLE lca_case_events ({EVENT_COLS};
        CREATE TABLE uscis_sample_cases (receipt TEXT PRIMARY KEY, prefix TEXT, block TEXT, form TEXT, grp TEXT,
            status TEXT, checked_on TEXT, since_on TEXT, month TEXT, kind TEXT);
        CREATE TABLE uscis_sample_events (receipt TEXT NOT NULL, on_day TEXT NOT NULL, from_grp TEXT, to_grp TEXT,
            from_status TEXT, to_status TEXT NOT NULL, PRIMARY KEY (receipt, on_day, to_status));
        CREATE TABLE uscis_sample_history (receipt TEXT NOT NULL, first_seen TEXT NOT NULL, status TEXT NOT NULL,
            form TEXT, grp TEXT, usc_on TEXT, last_seen TEXT, office TEXT, PRIMARY KEY (receipt, first_seen, status));
        CREATE TABLE reported_cases (case_id TEXT PRIMARY KEY, shows INTEGER, listed INTEGER, category TEXT, chargeability TEXT,
            perm_filed TEXT, perm_decided TEXT, perm_decision TEXT, i140_receipt TEXT, i140_decided TEXT,
            i140_decision TEXT, i485_receipt TEXT, i485_decided TEXT, i485_decision TEXT, nvc_complete TEXT,
            consular_scheduled TEXT, consular_interview TEXT, visa_issued TEXT, consular_outcome TEXT,
            office_name TEXT, center TEXT, post_name TEXT, premium TEXT);
        CREATE TABLE employer_page_map (source_slug TEXT PRIMARY KEY, page_slug TEXT NOT NULL);
        CREATE TABLE firm_page_map (source_slug TEXT PRIMARY KEY, page_slug TEXT NOT NULL);
    """)
    lca.executescript(f"CREATE TABLE lca_cases ({FILE_COLS}); CREATE TABLE lca_cases_history ({FILE_COLS});")
    ins = lambda conn, t, rows: conn.executemany(  # noqa: E731
        f"INSERT INTO {t} VALUES ({','.join('?' * len(rows[0]))})", rows)
    ins(m, "perm_cases(case_number, status, received_date, decision_date, employer_name, employer_slug, state, "
           "job_title, soc_code, attorney_name, attorney_slug, wage, worksite_city, citizenship, birth_country, "
           "visa_class)", [
        ("G-100-25001-000001", "certified", "2025-01-01", "2026-04-24", "ACME LLC", "acme-llc", "CA", "Engineer",
         "15-1252.00", "Smith Law", "smith-law", 150000.0, "San Jose", "INDIA", None, "H-1B"),
        ("G-100-25001-000003", "denied", "2025-01-01", "2026-03-02", "Zeta Inc", "zeta-inc", "NY", "Analyst",
         "13-1111", None, None, 90000.0, "Albany", None, None, None),
    ])
    ins(m, "perm_cases_history(case_number, status, received_date, decision_date, employer_name, employer_slug, "
           "state, job_title, soc_code, attorney_name, attorney_slug, wage, worksite_city, citizenship, birth_country, "
           "visa_class)", [
        ("A-13001-00001", "certified", None, "2014-05-01", "Old Co", "old-co", "TX", "Cook", "35-2014", None, None,
         30000.0, "Austin", "MEXICO", None, "EWI"),
    ])
    ins(m, "perm_case_status", [
        ("G-100-25001-000001", "2025-01-01", "CERTIFIED", 1, "Acme LLC", "Engineer", ms("2026-08-28")),
        ("G-100-26001-000002", "2026-01-01", "ANALYST REVIEW", 0, "Acme, Inc.", "Software Engineer", ms("2026-08-28")),
        ("G-100-25001-000003", "2025-01-01", "BALCA APPEALS", 0, "Zeta Inc", "Analyst", ms("2026-08-28")),
        ("G-100-26001-000004", "2026-01-01", "CERTIFIED", 1, "Acme LLC", "Engineer", ms("2026-10-02")),
    ])
    ins(m, "perm_live_recent", [("G-100-26001-000002", "acme-inc"), ("G-100-26001-000004", "acme-llc")])
    ins(m, "perm_case_events", [("G-100-26001-000004", ms("2026-10-02"), "ANALYST REVIEW", "CERTIFIED", 1)])
    file_row = ("DETERMINATION ISSUED", "2025-11-03", "2026-05-01", "Zeta Farms", "zeta-farms", "Analyst", "13-1111",
                45.5, "Hour", "TX", "Austin", "PERM", "Smith Law", "smith-law")
    ins(m, "pwd_cases", [("P-100-25307-000005", *file_row), ("P-400-26001-000006", *file_row)])
    ins(m, "pwd_case_status", [("P-100-25307-000005", "2025-11-03", "DETERMINATION ISSUED", 1, "Zeta Farms",
                                "zeta-farms", "Analyst", "PERM", ms("2026-05-02"))])
    ins(m, "seasonal_cases", [("H-400-25300-000007", "DETERMINATION ISSUED - CERTIFICATION", "2025-10-27",
                               "2025-12-01", "Zeta Farms", "zeta-farms", "Landscaper", "37-3011", 16.5, "Hour", "GA",
                               "Tifton", "H-2B", None, None)])
    ins(m, "seasonal_case_status", [
        ("H-400-25300-000007", "2025-10-27", "IN PROCESS", 1, "Zeta Farms", "zeta-farms", "Landscaper", "H-2B",
         ms("2026-10-01")),
        ("C-500-26001-000008", "2026-01-01", "IN PROCESS", 0, "Island Co", "island-co", "Cook", "CW-1",
         ms("2026-10-01")),
    ])
    ins(m, "seasonal_postings", [("H-300-26306-000009", "H-2A", "Zeta Farms", "zeta-farms", "Farmworker",
                                  "45-2092.02", "GA", "Tifton", 15.5, "Hour", "2026-11-02T14:00:00Z")])
    lca_row = ("CERTIFIED", "2025-04-10", "2025-04-17", "ACME LLC", "acme-llc", "Developer", "15-1252", 120000.0,
               "Year", "CA", "San Jose", "H-1B", "Smith Law", "smith-law")
    ins(lca, "lca_cases", [("I-200-25100-000010", *lca_row)])
    ins(lca, "lca_cases_history", [("I-07135-0000011", *lca_row)])
    ins(m, "lca_case_status", [("I-200-25100-000010", "2025-04-10", "CERTIFIED - WITHDRAWN", 1, "ACME LLC",
                                "acme-llc", "Developer", "H-1B", ms("2026-02-01"))])
    ins(m, "uscis_sample_cases(receipt, grp, status, form, checked_on, since_on, block, month, kind)", [
        ("TST0000000001", "approved", "Case Was Approved", "I-485", "2026-11-30", "2026-11-30", None, "2026-03", "sample"),
        # A month that isn't one leaves the received month empty, never a made-up day.
        ("TST0000000002", "rfe", "Request for Additional Evidence Was Sent", "I-140", "2026-11-30", "2026-11-29", None,
         "2025-13", None),
        ("IOE0000000021", "waiting", "Case Was Received", "I-765", "2026-11-30", "2026-04-02", "IOE00000", "2026-04",
         "typed"),
    ])
    ins(m, "uscis_sample_events", [
        ("TST0000000001", "2026-11-30", "waiting", "approved", "Case Was Received", "Case Was Approved"),
        # The sample's first look at a receipt: no status before it, so no move.
        ("IOE0000000021", "2026-04-02", None, "waiting", None, "Case Was Received"),
    ])
    ins(m, "reported_cases(case_id, shows, listed, category, chargeability, i140_receipt, i140_decided, i140_decision, "
           "office_name, center, premium)", [
        ("sheet:1", 1, 1, "EB-2", "India", "2024-02-01", "2024-03-01", "approved", "San Jose, California", "TSC", "yes"),
        ("private:1", 0, 0, "EB-3", None, "2024-02-01", None, None, None, None, None),
        ("timeline:1", 1, 0, "EB-3", None, "2024-02-01", None, None, None, None, None),  # shared on this site: figures only
    ])
    ins(m, "employer_page_map", [("acme-llc", "acme"), ("acme-inc", "acme"), ("zeta-farms", "zeta-farms"),
                                 ("zeta-inc", "zeta"), ("island-co", "island-co")])
    ins(m, "firm_page_map", [("smith-law", "smith-and-co")])
    m.commit()
    lca.commit()
    return db


def run(db, *argv: str) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = bci.main(list(argv), db=db)
    return code, out.getvalue()


def rows(conn, table: str) -> dict[tuple, dict]:
    cur = conn.execute(f"SELECT * FROM {table}")
    cols = [d[0] for d in cur.description]
    return {(r[0], r[1]): dict(zip(cols, r)) for r in cur.fetchall()}


def without_stamp(rs: dict) -> dict:
    return {k: {c: v for c, v in r.items() if c != "updated_at"} for k, r in rs.items()}


def last_run(db) -> tuple:
    return db.main.conn.execute("SELECT status, rows_written FROM ingest_runs ORDER BY id DESC LIMIT 1").fetchone()


def check_first_build() -> SplitSqlite:
    db = seeded()
    code, out = run(db)
    plain = rows(db.search.conn, "case_search")
    check("a plain build leaves the USCIS sample out", sorted({k[0] for k in plain}),
          ["cw1", "h2a", "h2b", "perm", "pwd", "report"])
    plain_run = last_run(db)
    plain_written = len(plain) + len(rows(db.search.conn, "lca_search"))
    code_u, _ = run(db, "--family", "uscis")
    main_rows, lca_rows = rows(db.search.conn, "case_search"), rows(db.search.conn, "lca_search")
    receipts = rows(db.search.conn, "uscis_receipts")
    check("a first build exits clean, the sample built by name", (code, code_u), (0, 0))
    progs = sorted({k[0] for k in main_rows})
    check("the main index holds every DOL program but the LCAs, and no receipt", progs,
          ["cw1", "h2a", "h2b", "perm", "pwd", "report"])
    check("the sample's receipts are in their own table", sorted(receipts),
          [("uscis", "IOE0000000021"), ("uscis", "TST0000000001"), ("uscis", "TST0000000002")])
    check("whose columns are a receipt's, with no place for an employer, a job, a worksite or a wage",
          sorted(next(iter(receipts.values()))), sorted({*bci.RECEIPT_COLUMNS, *packed.PACKED_COLUMNS}))
    check("the LCAs' index is in the LCA database", sorted(lca_rows), [("lca", "I-07135-0000011"),
                                                                       ("lca", "I-200-25100-000010")])
    check("no LCA row in the main index", any(k[0] == "lca" for k in main_rows), False)
    check("each case once: 4 PERM numbers, 1 older", sum(1 for k in main_rows if k[0] == "perm"), 5)
    g3 = main_rows[("perm", "G-100-25001-000003")]
    check("an appeal read after the published denial", (g3["status"], g3["is_final"], g3["decided_on"],
                                                        g3["employer_slug"]), ("BALCA APPEALS", 0, "2026-03-02", "zeta"))
    g2 = main_rows[("perm", "G-100-26001-000002")]
    check("a live-only case's employer page comes through perm_live_recent's slug",
          (g2["employer_slug"], g2["sources"]), ("acme", "live"))
    g4 = main_rows[("perm", "G-100-26001-000004")]
    check("a decision we watched", (g4["decided_on"], g4["decided_seen"]), ("2026-10-02", 1))
    check("an H-2B wage request in DOL's wage request file is H-2B's, never a wage request",
          (("h2b", "P-400-26001-000006") in main_rows, ("pwd", "P-400-26001-000006") in main_rows), (True, False))
    h4 = main_rows[("h2b", "H-400-25300-000007")]
    check("DOL's file stands over the live IN PROCESS the sweep settled", (h4["status"], h4["sources"]),
          ("DETERMINATION ISSUED - CERTIFICATION", "file,live"))
    h3 = main_rows[("h2a", "H-300-26306-000009")]
    check("a posting alone", (h3["detail_from"], h3["wage_yearly"], h3["status_group"]), ("posting", 32240.0, "other"))
    i1 = lca_rows[("lca", "I-200-25100-000010")]
    check("an LCA's live withdrawal over its file, read from the two databases apart",
          (i1["status"], i1["sources"], i1["firm_slug"], i1["wage_yearly"]),
          ("CERTIFIED - WITHDRAWN", "file,live", "smith-and-co", 120000.0))
    u1 = receipts[("uscis", "TST0000000001")]
    check("a receipt decided the day the sample saw it", (u1["decided_on"], u1["decided_seen"], u1["status_group"]),
          ("2026-11-30", 1, "approved"))
    check("its received month as the month's first day, the day it moved, USCIS's words as printed",
          (u1["filed_on"], u1["moved_on"], u1["since_on"], u1["checked_on"], u1["status"], u1["form"], u1["sources"]),
          ("2026-03-01", "2026-11-30", "2026-11-30", None, "Case Was Approved", "I-485", "sample"))
    u2 = receipts[("uscis", "TST0000000002")]
    check("a month that isn't one is no received month, and an open receipt has no decision",
          (u2["filed_on"], u2["decided_on"], u2["is_final"], u2["moved_on"]), (None, None, 0, None))
    u3 = receipts[("uscis", "IOE0000000021")]
    check("a first sighting is no move; the block and how the number came in are kept",
          (u3["moved_on"], u3["since_on"], u3["block"], u3["kind"], u3["filed_on"]),
          (None, "2026-04-02", "IOE00000", "typed", "2026-04-01"))
    check("a report that doesn't show, or was shared on this site, is never listed",
          [k[1] for k in main_rows if k[0] == "report"], ["report:sheet:1"])
    check("the run is recorded with what it wrote", plain_run, ("ok", plain_written))
    check("and the sample's own run with its receipts", last_run(db), ("ok", len(receipts)))
    check("its note counts each family", all(f in out for f in ("perm 5 built", "lca 2 built", "report 1 built")),
          True)
    return db


def check_second_build_writes_nothing(db) -> None:
    before = rows(db.search.conn, "case_search")
    code, out = run(db)
    check("a second run over the same sources writes nothing (integers come back as strings)",
          (code, last_run(db)), (0, ("ok", 0)))
    check("and leaves every row as it was", rows(db.search.conn, "case_search"), before)
    receipts = rows(db.search.conn, "uscis_receipts")
    code, out = run(db, "--family", "uscis")
    check("nor does the receipts' second run", (code, last_run(db), rows(db.search.conn, "uscis_receipts")),
          (0, ("ok", 0), receipts))


def check_receipt_days() -> None:
    """The day USCIS received a case is read only from USCIS's own "Case Was Received"."""
    db = seeded()
    m, ix = db.main.conn, db.search.conn
    m.executemany("INSERT INTO uscis_sample_history (receipt, first_seen, status, usc_on) VALUES (?, ?, ?, ?)", [
        ("TST0000000001", "2026-11-01", "Case Was Received and A Receipt Notice Was Sent", "2026-04-09"),
        ("TST0000000001", "2026-11-20", "Case Was Approved", "2026-11-19"),
        ("TST0000000002", "2026-11-01", "Case Was Received At My Local Office", "2026-10-02"),
        ("TST0000000002", "2026-11-01", "Case Was Received and A Receipt Notice Was Sent", "2924-10-21"),
        ("TST0000000002", "2026-11-02", "Response To USCIS' Request For Evidence Was Received", "2026-10-20")])
    m.commit()
    run(db, "--family", "uscis")
    got = {k[1]: r["received_on"] for k, r in rows(ix, "uscis_receipts").items()}
    check("only the filing's own words give the day, never a move to an office, an answer received or a day still to come",
          (got["TST0000000001"], got["TST0000000002"]), ("2026-04-09", None))
    run(db, "--family", "uscis")
    check("and a second run writes nothing", last_run(db), ("ok", 0))


def check_packed_receipts() -> None:
    """A receipt kept as small numbers reads back as it was written (lib_packed_receipts.py), whatever it holds."""
    ends = ("AAA0000000000", "NAA0000000000", "IOE0000000021", "WAC5590000001", "ZZZ9999999999")
    check("a receipt and its number are each other's, in the receipts' own order, in six bytes",
          ([packed.receipt_text(packed.receipt_number(r)) for r in ends], sorted(ends, key=packed.receipt_number),
           max(abs(packed.receipt_number(r)) for r in ends) < 2**47), (list(ends), sorted(ends), True))
    check("the start of one is the first number that starts with it", [packed.receipt_text(packed.receipt_number(s)) for s in ("", "LIN", "LIN359")],
          ["AAA0000000000", "LIN" + "0" * 10, "LIN3590000000"])
    words = packed.Words()
    words.seed("form", ["I-485", "I-130", "N-400"])
    for word in (f"I-{n}" for n in range(200, 260)):
        words.add("form", word)
    for word in ("Zeta", "alpha", "ALPHA", "Beta"):
        words.add("status", word)
    for name in ("form", "status"):
        held = words.ids[name]
        check(f"a word's number keeps the words' order, however late it came ({name})",
              (sorted(held, key=held.get), len(set(held.values()))), (sorted(held, key=packed.in_order), len(held)))
    check("one that finds no whole number left between two takes a half", any(isinstance(n, float) for n in words.ids["form"].values()), True)
    schema = bci.receipts_schema()
    if os.environ.get("WRITE_RECEIPTS_SCHEMA"):
        SCHEMA.write_text(json.dumps({"about": SCHEMA_ABOUT, **schema}, indent=2) + "\n")
    check("the site's tests make the receipts as this builder does (WRITE_RECEIPTS_SCHEMA=1 rewrites their copy)",
          {k: v for k, v in json.loads(SCHEMA.read_text()).items() if k != "about"}, schema)


def check_report_places() -> None:
    """Where a report is handled joins the main table once its columns are there, on people's reports alone."""
    db = seeded()
    ix = db.search.conn
    run(db)
    check("no columns, no places: the build is as it was", "office" in next(iter(rows(ix, "case_search").values())), False)
    run(db, "--report-places")
    run(db, "--report-places")
    code, _ = run(db)
    got = rows(ix, "case_search")
    check("then the report says its office, center and premium, and DOL's cases say none of them",
          (code, last_run(db)[1], [got[("report", "report:sheet:1")][c] for c in bci.REPORT_PLACES],
           {r[c] for k, r in got.items() if k[0] != "report" for c in bci.REPORT_PLACES}),
          (0, 1, ["San Jose, California", "TSC", None, "yes"], {None}))
    run(db, "--family", "report")
    check("a second run writes nothing", last_run(db)[1], 0)
    db.main.conn.execute("UPDATE reported_cases SET office_name = 'Houston, Texas' WHERE case_id = 'sheet:1'")
    db.main.conn.commit()
    run(db, "--cases", "report:sheet:1")
    check("a report that moved office is rewritten by its number",
          rows(ix, "case_search")[("report", "report:sheet:1")]["office"], "Houston, Texas")


def check_slices_change_nothing() -> None:
    whole = seeded()
    run(whole)
    small = seeded()
    keep = bci.SLICE_ROWS
    bci.SLICE_ROWS = 2
    try:
        code, out = run(small)
    finally:
        bci.SLICE_ROWS = keep
    check("slices of two rows build the same index as one slice",
          (code, without_stamp(rows(small.search.conn, "case_search")), without_stamp(rows(small.search.conn, "lca_search"))),
          (0, without_stamp(rows(whole.search.conn, "case_search")), without_stamp(rows(whole.search.conn, "lca_search"))))
    check("and read them in several slices", "in 4 slices" in out or "in 3 slices" in out, True)


def check_cases_mode(db) -> None:
    m, ix = db.main.conn, db.search.conn
    m.execute("UPDATE perm_case_status SET current_status = 'CERTIFIED', is_final = 1, fetched_at = ? "
              "WHERE case_number = 'G-100-26001-000002'", [ms("2026-11-30")])
    m.execute("INSERT INTO perm_case_events VALUES ('G-100-26001-000002', ?, 'ANALYST REVIEW', 'CERTIFIED', 1)",
              [ms("2026-11-30")])
    m.execute("UPDATE pwd_case_status SET current_status = 'WITHDRAWN', fetched_at = ? "
              "WHERE case_number = 'P-100-25307-000005'", [ms("2026-11-30")])
    m.commit()
    code, _ = run(db, "--cases", "G-100-26001-000002")
    got = rows(ix, "case_search")
    check("--cases rewrites the case it names", (code, last_run(db), got[("perm", "G-100-26001-000002")]["status"],
                                                 got[("perm", "G-100-26001-000002")]["decided_on"]),
          (0, ("ok", 1), "CERTIFIED", "2026-11-30"))
    check("and only it", got[("pwd", "P-100-25307-000005")]["status"], "DETERMINATION ISSUED")
    code, _ = run(db)
    check("the next full run finds the other move", (last_run(db), rows(ix, "case_search")[("pwd",
                                                                                             "P-100-25307-000005")]["status"]),
          (("ok", 1), "WITHDRAWN"))
    m.execute("DELETE FROM perm_case_status WHERE case_number = 'G-100-26001-000002'")
    m.execute("DELETE FROM perm_live_recent WHERE case_number = 'G-100-26001-000002'")
    m.commit()
    code, _ = run(db, "--cases", "g-100-26001-000002,TST0000000002,report:sheet:1")
    check("--cases deletes a case no source holds any more, any casing, any family",
          (code, ("perm", "G-100-26001-000002") in rows(ix, "case_search")), (0, False))


def check_changed_since() -> None:
    """Dec 2 2026: the catch-up every 15 minutes rewrites the cases DOL's live record moved in the last hours."""
    db = seeded()
    run(db)
    m, ix = db.main.conn, db.search.conn
    now = int(time.time() * 1000)
    m.execute("UPDATE perm_case_status SET current_status = 'CERTIFIED', is_final = 1, fetched_at = ? "
              "WHERE case_number = 'G-100-26001-000002'", [now])
    m.execute("INSERT INTO perm_case_events VALUES ('G-100-26001-000002', ?, 'ANALYST REVIEW', 'CERTIFIED', 1)",
              [now - 60_000])
    # A move three days ago is the nightly run's, not this one's.
    m.execute("UPDATE pwd_case_status SET current_status = 'WITHDRAWN', fetched_at = ? "
              "WHERE case_number = 'P-100-25307-000005'", [now])
    m.execute("INSERT INTO pwd_case_events VALUES ('P-100-25307-000005', ?, 'IN PROCESS', 'WITHDRAWN', 1)",
              [now - 3 * 86_400_000])
    m.commit()
    # Dec 2 2026: a case DOL's live record first shows has no move logged (226 PERM cases filed that day weren't in the
    # index hours later). The catch-up also reads each live table's last days of numbers seen in its window.
    today = bci.today_et()
    code_today = f"{today.year % 100:02d}{today.timetuple().tm_yday:03d}"
    new_number = f"G-100-{code_today}-000777"
    m.execute("INSERT INTO perm_case_status VALUES (?, ?, 'ANALYST REVIEW', 0, 'Fresh Co', 'Analyst', ?)",
              [new_number, today.isoformat(), now - 30_000])
    old_number = f"G-100-{code_today}-000778"  # seen before the window: the nightly run's, not this one's
    m.execute("INSERT INTO perm_case_status VALUES (?, ?, 'ANALYST REVIEW', 0, 'Older Co', 'Analyst', ?)",
              [old_number, today.isoformat(), now - 5 * 3_600_000])
    m.commit()
    code, out = run(db, "--changed-since-hours", "2")
    got = rows(ix, "case_search")
    check("the catch-up adds a case first seen in its window, with no move logged",
          (("perm", new_number) in got, ("perm", old_number) in got), (True, False))
    check("--changed-since-hours rewrites the cases that moved in that window",
          (code, got[("perm", "G-100-26001-000002")]["status"]), (0, "CERTIFIED"))
    check("and not one that moved before it", got[("pwd", "P-100-25307-000005")]["status"], "DETERMINATION ISSUED")
    script = m.execute("SELECT script, status FROM ingest_runs ORDER BY id DESC LIMIT 1").fetchone()
    check("its run is recorded under its own name, so its freshness is judged on its own",
          script, ("build_case_index.py --changed-since-hours", "ok"))
    code, out = run(db, "--changed-since-hours", "0.001")
    check("a window with nothing moved is a clean run that says so",
          (code, "nothing moved" in out, m.execute("SELECT status, rows_written FROM ingest_runs ORDER BY id DESC "
                                                    "LIMIT 1").fetchone()), (0, True, ("ok", 0)))
    m.execute("DROP TABLE seasonal_case_events")
    m.commit()
    raised = False
    try:
        run(db, "--changed-since-hours", "2")
    except Exception:  # noqa: BLE001
        raised = True
    check("a change list that can't be read fails red, never 'nothing moved'",
          (raised, m.execute("SELECT status FROM ingest_runs ORDER BY id DESC LIMIT 1").fetchone()[0]),
          (True, "error"))


def check_dry_run() -> None:
    db = seeded()
    code, out = run(db, "--dry-run")
    made = [r for c in (db.main.conn, db.search.conn) for r in c.execute(
        "SELECT name FROM sqlite_master WHERE name IN ('case_search', 'lca_search', 'ingest_runs')").fetchall()]
    check("a dry run before the first build makes no table and records nothing", (code, made), (0, []))
    check("and says what a run would write", "perm: 5 cases" in out and "5 written" in out, True)


def check_shrink_guard() -> None:
    db = seeded()
    run(db)
    m, ix = db.main.conn, db.search.conn
    for t in ("perm_cases", "perm_cases_history", "perm_case_status"):
        m.execute(f"DELETE FROM {t} WHERE case_number <> 'G-100-25001-000001'")
    m.commit()
    code, out = run(db, "--family", "perm")
    left = sum(1 for k in rows(ix, "case_search") if k[0] == "perm")
    check("a run that would delete most of a family deletes nothing and ends red",
          (code, left, last_run(db)[0], "REFUSED deleting 4" in out), (1, 5, "error", True))
    code, _ = run(db, "--family", "perm", "--force")
    check("--force deletes them", (code, sum(1 for k in rows(ix, "case_search") if k[0] == "perm")), (0, 1))


def check_words_and_indexes() -> None:
    db = seeded()
    run(db)
    code, out = run(db, "--indexes")
    m, ix = db.main.conn, db.search.conn
    idx = {r[0] for r in ix.execute("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'case_search'")}
    check("--indexes builds the contract's twenty-one and the eleven sorts' own",
          (code, len([i for i in idx if not i.startswith("sqlite_")])), (0, 32))
    check("each sort's index by its name in search_sort_indexes.json",
          {f"case_search_{s['name']}" for s in (*bci.SORT_INDEXES["dol"], *bci.SORT_INDEXES["case_search"])} <= idx, True)
    lca_idx = db.search.conn.execute("SELECT count(*) FROM sqlite_master WHERE type = 'index' AND tbl_name = 'lca_search' "
                                  "AND name NOT LIKE 'sqlite_%'").fetchone()[0]
    check("and on the LCAs' half all but the eight that start with or stand for a program and the country's three", lca_idx, 21)
    receipt_idx = {r[0] for r in ix.execute(f"SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = '{packed.PACKED}'")}
    check("and the receipts' seven on theirs", receipt_idx, {f"uscis_receipts_{s['name']}" for s in bci.SORT_INDEXES["receipts"]})
    check("with their counts and daily counts, and no words table (a receipt has none)",
          [bci.table_exists(db, t) for t in ("uscis_receipts_counts", "uscis_receipts_daily", "uscis_receipts_text")],
          [True, True, False])
    # A sort walks its own index in order: no sort of the matches, the program and status tested from the index alone.
    for sql, index in (
        ("SELECT * FROM case_search WHERE +program IN ('perm') AND state IS NOT NULL ORDER BY state ASC, case_number ASC "
         "LIMIT 25", "case_search_sort_state"),
        ("SELECT * FROM case_search WHERE +program IN ('perm') AND employer IS NOT NULL ORDER BY employer COLLATE NOCASE "
         "DESC, case_number DESC LIMIT 25", "case_search_sort_employer"),
        ("SELECT * FROM case_search WHERE +program IN ('perm') AND decided_on IS NOT NULL AND filed_on IS NOT NULL ORDER "
         "BY julianday(decided_on) - julianday(filed_on) ASC, case_number ASC LIMIT 25", "case_search_sort_days"),
        ("SELECT * FROM uscis_receipts WHERE +form_id = 5 AND moved IS NOT NULL ORDER BY moved DESC, number DESC LIMIT 25",
         "uscis_receipts_moved"),
        ("SELECT * FROM uscis_receipts WHERE status_id IS NOT NULL ORDER BY status_id ASC, number ASC LIMIT 25",
         "uscis_receipts_status"),
    ):
        plan = " ".join(str(r[-1]) for r in ix.execute("EXPLAIN QUERY PLAN " + sql))
        check(f"a sort walks {index}, sorting nothing", (index in plan, "TEMP B-TREE" in plan), (True, False))
    plan = " ".join(str(r[-1]) for r in ix.execute(
        "EXPLAIN QUERY PLAN SELECT * FROM uscis_receipts WHERE number >= 1 AND number < 2 ORDER BY number LIMIT 25"))
    check("a center's receipts are a range of the primary key", "USING PRIMARY KEY (number>? AND number<?)" in plan, True)
    hit = ix.execute("SELECT s.case_number FROM case_search_text t JOIN case_search s ON s.rowid = t.rowid "
                    "WHERE case_search_text MATCH 'zeta' ORDER BY 1").fetchall()
    check("the words table is filled from the rows already there",
          [r[0] for r in hit], ["G-100-25001-000003", "H-300-26306-000009", "H-400-25300-000007", "P-100-25307-000005",
                                "P-400-26001-000006"])
    # A renamed employer: its name and its page in DOL's file and its live record alike.
    for source in ("seasonal_cases", "seasonal_case_status"):
        m.execute(f"UPDATE {source} SET employer_name = 'Quill Orchards', employer_slug = 'quill-orchards' "
                  "WHERE case_number = 'H-400-25300-000007'")
    m.commit()
    run(db)
    quill = ix.execute("SELECT count(*) FROM case_search_text WHERE case_search_text MATCH 'quill'").fetchone()[0]
    zeta = ix.execute("SELECT count(*) FROM case_search_text WHERE case_search_text MATCH 'zeta'").fetchone()[0]
    check("the triggers keep it in step with an UPSERT", (quill, zeta), (1, 4))
    lca_hit = db.search.conn.execute("SELECT count(*) FROM lca_search_text WHERE lca_search_text MATCH 'acme'").fetchone()[0]
    check("the LCAs' words table too", lca_hit, 2)
    code, out = run(db, "--indexes")
    check("--indexes again is a no-op that fills nothing", (code, "filled" in out), (0, False))
    # An external-content table reads its rows from the index itself; what it indexed is in its words.
    ix.execute("CREATE VIRTUAL TABLE temp.held USING fts5vocab(main, case_search_text, instance)")
    in_text = {r[0] for r in ix.execute("SELECT s.program FROM (SELECT DISTINCT doc FROM temp.held) d JOIN case_search s "
                                       "ON s.rowid = d.doc")}
    with_words = ix.execute("SELECT count(*) FROM case_search WHERE employer IS NOT NULL OR job_title IS NOT NULL "
                           "OR firm IS NOT NULL").fetchone()[0]
    check("a receipt or a report, with no words, never enters the words table",
          (ix.execute("SELECT count(DISTINCT doc) FROM temp.held").fetchone()[0], "uscis" in in_text,
           "report" in in_text, "perm" in in_text), (with_words, False, False, True))
    m.execute("INSERT INTO uscis_sample_cases (receipt, grp, status, form, checked_on, since_on) VALUES "
              "('TST0000000009', 'waiting', 'Case Was Received', 'I-765', '2026-11-30', '2026-11-30')")
    m.commit()
    run(db, "--cases", "TST0000000009")
    check("a receipt written after the triggers exist goes to its own table, never the words table",
          (("uscis", "TST0000000009") in rows(ix, "uscis_receipts"), ("uscis", "TST0000000009") in rows(ix, "case_search"),
           ix.execute("SELECT count(DISTINCT doc) FROM temp.held").fetchone()[0]), (True, False, with_words))
    m.execute("DELETE FROM uscis_sample_cases WHERE receipt = 'TST0000000002'")
    m.execute("DELETE FROM seasonal_cases WHERE case_number = 'H-400-25300-000007'")
    m.execute("DELETE FROM seasonal_case_status WHERE case_number = 'H-400-25300-000007'")
    m.commit()
    run(db, "--cases", "TST0000000002,H-400-25300-000007")
    check("deleting a row with no words and one with words keeps the words table whole",
          (ix.execute("INSERT INTO case_search_text(case_search_text) VALUES ('integrity-check')").rowcount >= 0,
           ix.execute("SELECT count(*) FROM case_search_text WHERE case_search_text MATCH 'quill'").fetchone()[0]),
          (True, 0))
    plan = " ".join(str(r) for r in ix.execute(
        "EXPLAIN QUERY PLAN SELECT case_number FROM case_search WHERE employer_slug = ? ORDER BY filed_on DESC",
        ["acme"]))
    check("a partial index still serves a query naming its field", "case_search_emp_filed" in plan, True)
    partial = ix.execute("SELECT count(*) FROM sqlite_master WHERE type = 'index' AND tbl_name = 'case_search' "
                        "AND sql LIKE '% WHERE % IS NOT NULL'").fetchone()[0]
    check("the fourteen indexes on a field a case can lack are partial, and ten of the sorts'", partial, 24)
    # Dec 23 2026: approved PERM in one state, newest filing first, walked every newer case (over 0.7 s live).
    one = "case_search_prog_grp_state_filed"
    by_state = ("EXPLAIN QUERY PLAN SELECT * FROM case_search INDEXED BY " + one + " WHERE program IN ('perm') AND "
                "status_group IN ('approved') AND state IN ('CA') ORDER BY filed_on DESC, case_number DESC LIMIT 25")
    def built() -> list[str]:
        return [r[0] for r in ix.execute("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE '%_prog_grp_state_filed'")]
    check("one state's list has an index, on DOL's own table alone", built(), [one])
    with ix:
        ix.execute(f"DROP INDEX {one}")
        ix.execute("DROP INDEX case_search_prog_wage")
    check("--index builds the one it names", (run(db, "--index", one)[0], built()), (0, [one]))
    check("and no other", ix.execute("SELECT count(*) FROM sqlite_master WHERE name = 'case_search_prog_wage'").fetchone()[0], 0)
    check("with its own statistics", ix.execute("SELECT count(*) FROM sqlite_stat1 WHERE idx = ?", [one]).fetchone()[0], 1)
    plan = " ".join(str(r[-1]) for r in ix.execute(by_state))
    check("it's read by program, status and state, in filing order",
          # Only the case number's tie is left to sort; each SQLite words that part its own way, and a whole sort one way.
          ("program=? AND status_group=? AND state=?" in plan, "TEMP B-TREE FOR ORDER BY" in plan), (True, False))
    check("a name no index has is refused", run(db, "--index", "case_search_nothing")[0], 2)
    # An index whose columns changed since it was built is made again; one that didn't keeps its place.
    stored = dict(ix.execute("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL"))
    with ix:
        ix.execute("DROP INDEX uscis_receipts_moved")
        ix.execute("CREATE INDEX uscis_receipts_moved ON uscis_receipts_packed (moved, number) WHERE moved IS NOT NULL")
    # Watched as they run: an index made again can land on the page it had, so its place proves nothing.
    ran: list[str] = []
    ix.set_trace_callback(ran.append)
    run(db, "--indexes")
    ix.set_trace_callback(None)
    now = dict(ix.execute("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL"))
    check("an index whose columns changed is made again", now["uscis_receipts_moved"], stored["uscis_receipts_moved"])
    # The one dropped above is missing, so it's built; the moves' three are written "if not exists" and do nothing.
    made = [sql.split(" ON ")[0].split()[-1] for sql in ran if sql.startswith("CREATE INDEX")]
    check("and no other is made again", [n for n in made if "_moves_" not in n], ["case_search_prog_wage", "uscis_receipts_moved"])
    # Dec 8 2026, live: a search filtered to one DOL status ("status = ?" beside its programs) counted by reading every
    # row, 20 s each, and queued the searches behind it. Its own covering index counts it from the index alone.
    for what, sql in (
        ("count", "SELECT COUNT(*) FROM case_search WHERE program IN ('perm') AND status = 'ANALYST REVIEW'"),
        ("counts by program", "SELECT program AS value, COUNT(*) AS n FROM case_search WHERE status = 'ANALYST REVIEW' "
                                  "AND program IN ('perm', 'pwd') GROUP BY program"),
        ("counts by status group", "SELECT status_group AS value, COUNT(*) AS n FROM case_search WHERE program IN "
                                       "('perm') AND status = 'ANALYST REVIEW' GROUP BY status_group"),
    ):
        plan = " ".join(str(r[-1]) for r in ix.execute("EXPLAIN QUERY PLAN " + sql))
        check(f"a status's {what} reads its covering index alone", "COVERING INDEX case_search_status_prog_grp" in plan,
              True)
    # Dec 2 2026: PERM in California or Texas counted 585,000 rows a table read each (6.7 s cold); a state's,
    # occupation's or visa's own covering index counts them from the index alone (0.03 s).
    plan = " ".join(str(r[-1]) for r in ix.execute("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM case_search "
                                                    "WHERE +program IN ('perm') AND state IN ('CA', 'TX')"))
    # Since Dec 9 2026 the state's sort index (state, case number, program, status group) covers it too; either reads
    # no case.
    check("a state's count reads a covering index alone",
          any(f"COVERING INDEX case_search_{n} " in plan + " " for n in ("state_prog_grp", "sort_state")), True)
    # Dec 2 2026, live: occupation 15-1252 in Texas took 18.7 s, the date walk reading ~8,000 rows at random on the
    # server's disk. The walk's index carries each filter's field, so only the page's own rows are read.
    plan = " ".join(str(r[-1]) for r in ix.execute(
        "EXPLAIN QUERY PLAN SELECT * FROM case_search WHERE +state IN ('TX') AND +soc_group IN ('15-1252') "
        "ORDER BY filed_on DESC, case_number DESC LIMIT 25"))
    check("a walk in filing order reads the walk index, sorted by it alone",
          ("case_search_walk_filed" in plan, "TEMP B-TREE" in plan), (True, False))
    for day in ("filed", "decided"):
        plan = " ".join(str(r[-1]) for r in ix.execute(
            "EXPLAIN QUERY PLAN SELECT * FROM case_search WHERE country = 'NEPAL' AND +program IN ('perm') "
            f"ORDER BY {day}_on DESC, case_number DESC LIMIT 25"))
        check(f"one country's cases by the day {day} are read in its own index's order",
              (f"case_search_country_{day}" in plan, "TEMP B-TREE" in plan), (True, False))
    plan = " ".join(str(r[-1]) for r in ix.execute(
        "EXPLAIN QUERY PLAN SELECT state, COUNT(*) FROM case_search WHERE program IN ('perm') AND state IS NOT NULL "
        "GROUP BY state"))
    check("PERM's counts by state read the program-first index alone", "COVERING INDEX case_search_prog_state_grp" in plan,
          True)
    # The ones the new indexes replace, as a build before Dec 2 2026 left them: dropped by the next --indexes. A DROP
    # names no table, so it reaches the index's own database by the index's name (it went to the main one, Dec 2).
    with ix:
        ix.execute("CREATE INDEX case_search_filed ON case_search (filed_on)")
        ix.execute("CREATE INDEX lca_search_soc_prog_grp ON lca_search (soc_group, program, status_group)")
    run(db, "--indexes")
    gone = {r[0] for r in ix.execute("SELECT name FROM sqlite_master WHERE type = 'index' AND name IN "
                                     "('case_search_filed', 'lca_search_soc_prog_grp')")}
    check("the indexes the new ones replace are dropped", gone, set())


def check_counts_table() -> None:
    """Dec 2 2026: the opening search counted every one of 13 million rows (8 s on the Mac). Each table keeps its cases
    counted (COUNTED_BY), exact after every write, so the search reads a few rows instead."""
    def counted(ix, table: str) -> dict:
        key = ", ".join(bci.COUNTED_BY[table])
        return {tuple(r[:-1]): r[-1] for r in ix.execute(f"SELECT {key}, n FROM {table}_counts WHERE n > 0")}

    def truth(ix, table: str) -> dict:
        # A receipt's center is its first three letters, no column of its own.
        key = ", ".join("substr(case_number, 1, 3)" if c == "center" else f"COALESCE({c}, '')" for c in bci.COUNTED_BY[table])
        return {tuple(r[:-1]): r[-1] for r in ix.execute(f"SELECT {key}, COUNT(*) FROM {table} GROUP BY {key}")}
    db = seeded()
    run(db)
    run(db, "--family", "uscis")
    ix = db.search.conn
    # A counts table as builds before Dec 27 2026 made it: by program and status group alone, with its triggers' names.
    with ix:
        ix.execute("CREATE TABLE case_search_counts (program TEXT NOT NULL, status_group TEXT NOT NULL, n INTEGER NOT NULL, "
                   "PRIMARY KEY (program, status_group))")
        ix.execute("CREATE TRIGGER case_search_cnt_ad AFTER DELETE ON case_search BEGIN UPDATE case_search_counts SET n = 0; END")
    code, _ = run(db, "--indexes")
    check("--indexes counts each half, an older counts table replaced", (code, counted(ix, "case_search"), counted(ix, "lca_search")),
          (0, truth(ix, "case_search"), truth(ix, "lca_search")))
    check("and the receipts by status group, form, received month and center", counted(ix, "uscis_receipts"), truth(ix, "uscis_receipts"))

    # Dec 27 2026: each case's own few fields by its row id, which a search of words is counted and ordered from.
    codes = bci.SEARCH_CODES

    def slim(table: str) -> tuple[list, list]:
        # Only the cases' own table has a worker's country: no LCA does.
        country = "g.country" if table == "case_search" else "NULL"
        held = ix.execute(f"SELECT g.id, g.program, g.status_group, g.filed, g.decided, g.state, g.soc, g.visa_class, s.status, g.wage, {country} "
                          f"FROM {table}_slim AS g LEFT JOIN {table}_statuses AS s ON s.id = g.status ORDER BY g.id").fetchall()
        rows = ix.execute("SELECT rowid, program, status_group, filed_on, decided_on, state, soc_group, visa_class, status, wage_yearly, country "
                          f"FROM {table} ORDER BY rowid").fetchall()
        day = lambda d: None if d is None else (dt.date.fromisoformat(d) - dt.date(1970, 1, 1)).days  # noqa: E731
        return ([tuple(r) for r in held],
                [(i, codes["program"][p], codes["status_group"][g], day(f), day(d), st, None if soc is None else int(soc.replace("-", "")), v, s, w, c)
                 for i, p, g, f, d, st, soc, v, s, w, c in rows])
    for table in ("case_search", "lca_search"):
        held, rows = slim(table)
        check(f"and holds each case's own few fields by its row id ({table})", (len(held) > 0, held), (True, rows))
    db.main.conn.execute("UPDATE uscis_sample_cases SET grp = 'approved', status = 'Case Was Approved' "
                         "WHERE receipt = 'IOE0000000021'")
    db.main.conn.commit()
    run(db, "--cases", "IOE0000000021")
    check("a receipt that moved keeps them exact", counted(ix, "uscis_receipts"), truth(ix, "uscis_receipts"))
    m = db.main.conn
    m.execute("UPDATE perm_case_status SET current_status = 'CERTIFIED', is_final = 1, fetched_at = ? "
              "WHERE case_number = 'G-100-26001-000002'", [ms("2026-11-30")])
    m.execute("DELETE FROM seasonal_cases WHERE case_number = 'H-400-25300-000007'")
    m.execute("DELETE FROM seasonal_case_status WHERE case_number = 'H-400-25300-000007'")
    m.commit()
    run(db, "--cases", "G-100-26001-000002,H-400-25300-000007")
    check("a status that moved and a case that went keep the counts exact",
          counted(ix, "case_search"), truth(ix, "case_search"))
    check("and each case's own few fields", *slim("case_search"))
    with ix:
        ix.execute("UPDATE case_search SET visa_class = 'L-1', soc_group = '11-1021', wage_yearly = 91234.56, status = 'A NEW STATUS WORD', country = 'NEPAL' "
                   "WHERE case_number = 'G-100-26001-000004'")
    check("a visa, an occupation, a wage, a country and a status word no case had before keep both exact",
          (counted(ix, "case_search"), slim("case_search")[0]), (truth(ix, "case_search"), slim("case_search")[1]))
    code, _ = run(db, "--indexes")
    check("--indexes again leaves them as they are", (code, counted(ix, "case_search")), (0, truth(ix, "case_search")))


def check_search_codes() -> None:
    """Every program and status group a case can have has a number of its own in the slim table: one without would be
    counted nowhere (scripts/data/search_codes.json)."""
    codes = bci.SEARCH_CODES
    programs = {p for fam in bci.families().values() for p in fam.programs if p != "uscis"}
    check("every program has a code", programs - set(codes["program"]), set())
    check("every status group has a code", set(GROUPS) - set(codes["status_group"]), set())
    check("no code is used twice", [len(set(c.values())) == len(c) for c in codes.values()], [True, True])


def check_words_hold_the_employer_page() -> None:
    """Dec 2 2026: the old search found "jpmorgan" in rows DOL wrote as "JP MORGAN CHASE & CO", through the employer's
    page; the words table held the name as written only. It holds the page's address too (jpmorgan-chase-co reads as
    the words jpmorgan, chase, co), and an older words table is rebuilt beside it and swapped in whole."""
    db = seeded()
    run(db)
    ix = db.search.conn
    # A words table as builds before Dec 2 2026 made it: three columns, and its three triggers.
    with ix:
        ix.execute("CREATE VIRTUAL TABLE case_search_text USING fts5(employer, job_title, firm, content='case_search', "
                   "content_rowid='rowid')")
        ix.execute("INSERT INTO case_search_text(rowid, employer, job_title, firm) SELECT rowid, employer, job_title, firm "
                   "FROM case_search WHERE employer IS NOT NULL OR job_title IS NOT NULL OR firm IS NOT NULL")
    code, _ = run(db, "--indexes")
    cols = [r[1] for r in ix.execute("PRAGMA table_info(case_search_text)")]
    check("an older words table is rebuilt with the employer page's address", (code, cols),
          (0, ["employer", "job_title", "firm", "employer_slug"]))
    made = ix.execute("SELECT sql FROM sqlite_master WHERE name = 'case_search_text'").fetchone()[0]
    check("and keeps only which rows hold a word", bci.TEXT_KEEPS in made, True)
    with ix:
        ix.execute("UPDATE case_search SET employer = 'JP MORGAN CHASE & CO', employer_slug = 'jpmorgan-chase-co' "
                   "WHERE case_number = 'G-100-26001-000004'")
    hit = [r[0] for r in ix.execute("SELECT s.case_number FROM case_search_text t JOIN case_search s ON s.rowid = t.rowid "
                                    "WHERE case_search_text MATCH '\"jpmorgan\"*'")]
    check("the words people type find every spelling DOL used", hit, ["G-100-26001-000004"])
    old = [r[0] for r in ix.execute("SELECT s.case_number FROM case_search_text t JOIN case_search s ON s.rowid = t.rowid "
                                    "WHERE case_search_text MATCH '\"acme\"*' AND s.case_number = 'G-100-26001-000004'")]
    check("and the words a row left are gone from it", old, [])
    leftovers = [r[0] for r in ix.execute("SELECT name FROM sqlite_master WHERE name LIKE 'case_search_text_next%'")]
    check("the rebuild leaves nothing beside it", leftovers, [])


def check_daily_table() -> None:
    """Dec 2 2026: the step pages' charts count cases by day, filed or decided, by program and status. Each half keeps
    those counts in its daily table, exact after every write, so a chart of a program reads a few thousand rows."""
    def daily(ix, table: str) -> dict:
        key = f"lens, day, {', '.join(bci.daily_by(table))}"
        return {tuple(r[:-1]): r[-1] for r in ix.execute(f"SELECT {key}, n FROM {table}_daily WHERE n > 0")}

    def truth(ix, table: str) -> dict:
        by = ", ".join(f"COALESCE({c}, '')" for c in bci.daily_by(table))
        return {(lens, *r[:-1]): r[-1] for lens, col in bci.DAILY_LENSES for r in ix.execute(
            f"SELECT {col}, {by}, COUNT(*) FROM {table} WHERE {col} IS NOT NULL GROUP BY {col}, {by}")}
    db = seeded()
    run(db)
    ix = db.search.conn
    # A daily table as builds before Dec 27 2026 made it, without the visa class.
    with ix:
        ix.execute("CREATE TABLE case_search_daily (program TEXT NOT NULL, lens TEXT NOT NULL, day TEXT NOT NULL, status_group TEXT "
                   "NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (program, lens, day, status_group)) WITHOUT ROWID")
        ix.execute("CREATE TRIGGER case_search_day_ad AFTER DELETE ON case_search BEGIN UPDATE case_search_daily SET n = 0; END")
    code, _ = run(db, "--indexes")
    check("--indexes counts each half by day, program, status and visa, filed and decided, an older table replaced",
          (code, daily(ix, "case_search"), daily(ix, "lca_search")), (0, truth(ix, "case_search"), truth(ix, "lca_search")))
    check("and the counts aren't empty", len(daily(ix, "case_search")) > 3, True)
    m = db.main.conn
    m.execute("UPDATE perm_case_status SET current_status = 'CERTIFIED', is_final = 1, fetched_at = ? "
              "WHERE case_number = 'G-100-26001-000002'", [ms("2026-11-30")])
    m.execute("DELETE FROM seasonal_cases WHERE case_number = 'H-400-25300-000007'")
    m.execute("DELETE FROM seasonal_case_status WHERE case_number = 'H-400-25300-000007'")
    m.commit()
    run(db, "--cases", "G-100-26001-000002,H-400-25300-000007")
    check("a decision, a status that moved and a case that went keep them exact", daily(ix, "case_search"),
          truth(ix, "case_search"))
    with ix:
        ix.execute("UPDATE case_search SET filed_on = '2026-02-02', visa_class = 'L-1' WHERE case_number = 'G-100-26001-000004'")
    check("a filing day and a visa corrected keep them exact", daily(ix, "case_search"), truth(ix, "case_search"))
    code, _ = run(db, "--indexes")
    check("--indexes again leaves them as they are", (code, daily(ix, "case_search")), (0, truth(ix, "case_search")))


def check_moves_table() -> None:
    """Dec 2 2026, "changed from" and "changed to": each move DOL's live record logged from Aug 30 on is copied into the
    index with its program and its Eastern day; a catch-up adds the new ones, a repeat adds none, and neither the Aug 28
    and 29 catch-up sightings nor a first sighting (no status before it) counts as a move."""
    from lib_case_index import seasonal_program  # noqa: PLC0415
    db = seeded()
    m, ix = db.main.conn, db.search.conn

    def ins(conn, table: str, rows: list[tuple]) -> None:
        conn.executemany(f"INSERT INTO {table} VALUES ({', '.join('?' * len(rows[0]))})", rows)
    ins(m, "perm_case_events", [
        ("G-100-26001-000002", ms("2026-08-29"), "BALCA APPEALS", "ANALYST REVIEW", 0),   # the catch-up: a sighting
        ("G-100-25001-000003", ms("2026-09-20"), "", "BALCA APPEALS", 0),                  # a first sighting
    ])
    # 11 PM Eastern on Nov 3 is already Nov 4 in UTC: the day is the Eastern one.
    ins(m, "pwd_case_events", [("P-100-25307-000005", ms("2026-11-03", 23), "IN PROCESS", "DETERMINATION ISSUED", 1)])
    ins(m, "seasonal_case_events", [("H-400-25300-000007", ms("2026-09-15"), "IN PROCESS", "CERTIFIED", 1)])
    ins(m, "lca_case_events", [("I-200-25100-000010", ms("2026-10-05"), "CERTIFIED", "CERTIFIED - WITHDRAWN", 1)])
    m.commit()
    code, out = run(db)
    moves = lambda table: sorted(ix.execute(f"SELECT program, case_number, day, from_status, to_status FROM {table}"))  # noqa: E731
    check("a full run copies each counted move into its half of the index, by its Eastern day", (code, moves("case_search_moves")), (0, sorted([
        ("perm", "G-100-26001-000004", "2026-10-02", "ANALYST REVIEW", "CERTIFIED"),
        ("pwd", "P-100-25307-000005", "2026-11-03", "IN PROCESS", "DETERMINATION ISSUED"),
        (seasonal_program("H-400-25300-000007"), "H-400-25300-000007", "2026-09-15", "IN PROCESS", "CERTIFIED"),
    ])))
    check("the LCAs' moves go with lca_search", moves("lca_search_moves"),
          [("lca", "I-200-25100-000010", "2026-10-05", "CERTIFIED", "CERTIFIED - WITHDRAWN")])
    check("the run's note says how many moves it added", "4 moves added" in out, True)
    code, out = run(db)
    check("a second run adds none", (code, len(moves("case_search_moves")), "0 moves added" in out), (0, 3, True))
    now = int(time.time() * 1000)
    m.execute("UPDATE perm_case_status SET current_status = 'CERTIFIED', is_final = 1, fetched_at = ? "
              "WHERE case_number = 'G-100-26001-000002'", [now])
    m.execute("INSERT INTO perm_case_events VALUES ('G-100-26001-000002', ?, 'ANALYST REVIEW', 'CERTIFIED', 1)",
              [now - 60_000])
    m.commit()
    code, out = run(db, "--changed-since-hours", "2")
    check("the catch-up adds the move it rewrote the case for",
          (code, [r for r in moves("case_search_moves") if r[1] == "G-100-26001-000002"][0][3:]),
          (0, ("ANALYST REVIEW", "CERTIFIED")))
    idx = {r[0] for r in ix.execute("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'case_search_moves'")}
    check("the moves are indexed by where they went, where they came from and their day",
          {"case_search_moves_to", "case_search_moves_from", "case_search_moves_day"} <= idx, True)
    check("and nothing about them lands in the main database",
          m.execute("SELECT COUNT(*) FROM sqlite_master WHERE name LIKE '%_moves%'").fetchone()[0], 0)


def check_parts() -> None:
    whole = seeded()
    run(whole, "--family", "perm")
    parts = seeded()
    run(parts, "--family", "perm", "--to", "G-100-26")
    first = sorted(k[1] for k in rows(parts.search.conn, "case_search"))
    run(parts, "--family", "perm", "--from", "G-100-26")
    check("a part builds only its own numbers", first, ["A-13001-00001", "G-100-25001-000001", "G-100-25001-000003"])
    check("two parts build what one run builds", without_stamp(rows(parts.search.conn, "case_search")),
          without_stamp(rows(whole.search.conn, "case_search")))
    parts.main.conn.execute("DELETE FROM perm_case_status WHERE case_number = 'G-100-26001-000002'")
    parts.main.conn.execute("DELETE FROM perm_live_recent WHERE case_number = 'G-100-26001-000002'")
    parts.main.conn.commit()
    run(parts, "--family", "perm", "--to", "G-100-26")
    check("a part never deletes outside itself", ("perm", "G-100-26001-000002") in rows(parts.search.conn, "case_search"),
          True)


def check_failed_read_is_red() -> None:
    db = seeded()
    db.main.conn.execute("DROP TABLE pwd_case_status")
    raised = False
    try:
        run(db, "--family", "pwd")
    except Exception:  # noqa: BLE001
        raised = True
    check("a source that can't be read fails the run, recorded red, never 'no cases'", (raised, last_run(db)[0]),
          (True, "error"))


def check_family_of() -> None:
    check("each number's family", [bci.family_of(n) for n in (
        "G-100-26001-000001", "A-13001-00001", "C-08317-00001", "P-100-25307-000005", "P-203-26001-000001",
        "P-400-26001-000006", "P-500-26001-000001", "JO-A-300-26001-000001", "H-300-26001-000001",
        "I-200-25100-000010", "I-07135-0000011", "TST0000000001", "report:sheet:1")],
        ["perm", "perm", "perm", "pwd", "pwd", "seasonal", "seasonal", "seasonal", "seasonal", "lca", "lca", "uscis",
         "report"])


def check_night_run() -> None:
    """A night run reads what could have changed: a change nobody announced is found by the rotation, a loaded file is
    read whole that night and never at breakfast, and a page map's move reaches the cases filed under the old page."""
    db = seeded()
    db.main.conn.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    kept = (bci.today_et, bci.eastern_hour, bci.SLICE_ROWS, bci.ROTATION_NIGHTS)
    day, hour = [dt.date(2026, 12, 1)], [2]
    bci.today_et = lambda now=None: kept[0](now) if now else day[0]
    bci.eastern_hour = lambda: hour[0]
    bci.SLICE_ROWS, bci.ROTATION_NIGHTS = 2, 3

    def night() -> None:
        """A whole day's runs: the one at 2:05 AM, for what was loaded, and the one at 5:40."""
        day[0] += dt.timedelta(days=1)
        time.sleep(0.002)   # what was announced is read only when it was said before the run started
        for hour[0] in (2, 5):
            run(db, "--nightly")

    def stored(number: str, column: str = "job_title"):
        return db.search.conn.execute(f"SELECT {column} FROM case_search WHERE case_number = ?", [number]).fetchone()[0]

    def change(number: str, title: str) -> None:
        db.main.conn.execute("UPDATE perm_cases SET job_title = ? WHERE case_number = ?", [title, number])

    try:
        night()
        change("G-100-25001-000003", "Changed quietly")
        for _ in range(bci.ROTATION_NIGHTS):
            night()
        check("a change nobody announced is found within the rotation", stored("G-100-25001-000003"), "Changed quietly")

        bci.ROTATION_NIGHTS = 1000   # so only the announcement can reach what follows
        night()
        change("G-100-25001-000003", "From a new file")
        said.announce_load(db, "perm_cases")
        hour[0], day[0] = 9, day[0] + dt.timedelta(days=1)
        run(db, "--nightly")
        check("a loaded file's family isn't read whole in the day", stored("G-100-25001-000003"), "Changed quietly")
        hour[0] = 3
        run(db, "--nightly")
        check("it's read whole the next night hour", stored("G-100-25001-000003"), "From a new file")

        db.main.conn.execute("UPDATE employer_page_map SET page_slug = 'withheld-1' WHERE source_slug = 'zeta-inc'")
        said.announce(db, "employer", ["zeta"])
        night()
        check("a page map's move reaches the cases under the old page", stored("G-100-25001-000003", "employer_slug"),
              "withheld-1")
        check("what was read is taken off the list", said.waiting(db, ms("2030-01-01")), {})
    finally:
        bci.today_et, bci.eastern_hour, bci.SLICE_ROWS, bci.ROTATION_NIGHTS = kept


def said_receipts(db) -> list[str]:
    return [r[0] for r in db.main.conn.execute("SELECT receipt FROM receipt_changes ORDER BY receipt")]


def check_receipt_changes_said() -> None:
    """What the sample's tables say to the night run: a change to what a row is made from, never the checked day alone."""
    db = seeded()
    m = db.main.conn
    receipts.ensure(db)
    receipts.ensure(db)  # a second time changes nothing

    def after(sql: str, *args) -> list[str]:
        m.execute("DELETE FROM receipt_changes")
        m.execute(sql, args)
        m.commit()
        return said_receipts(db)

    one = "TST0000000001"
    check("checked again with the same answer isn't said",
          after("UPDATE uscis_sample_cases SET checked_on = '2026-12-05' WHERE receipt = ?", one), [])
    check("the same upsert the load makes isn't either", after(
        "INSERT INTO uscis_sample_cases (receipt, grp, status, form, checked_on, since_on) VALUES (?, 'approved', "
        "'Case Was Approved', 'I-485', '2026-12-06', '2026-11-30') ON CONFLICT(receipt) DO UPDATE SET grp = excluded.grp, "
        "status = excluded.status, checked_on = excluded.checked_on, since_on = excluded.since_on", one), [])
    for column in receipts.CASE_COLUMNS:
        check(f"a new {column} is said once",
              after(f"UPDATE uscis_sample_cases SET {column} = 'changed' WHERE receipt = ?", one), [one])
    check("a receipt seen for the first time is said",
          after("INSERT INTO uscis_sample_cases (receipt, status) VALUES ('TST0000000009', 'Case Was Received')"),
          ["TST0000000009"])
    check("and one deleted", after("DELETE FROM uscis_sample_cases WHERE receipt = ?", one), [one])
    two = "TST0000000002"
    check("a move written is said", after(
        "INSERT OR IGNORE INTO uscis_sample_events (receipt, on_day, to_status) VALUES (?, '2026-12-01', 'x')", two), [two])
    check("a move already there, ignored, isn't", after(
        "INSERT OR IGNORE INTO uscis_sample_events (receipt, on_day, to_status) VALUES (?, '2026-12-01', 'x')", two), [])
    check("a move corrected is said", after(
        "UPDATE uscis_sample_events SET from_status = 'y' WHERE receipt = ? AND on_day = '2026-12-01'", two), [two])
    check("a move's decided day, which no row reads, isn't", "decided_on" in receipts.EVENT_COLUMNS, False)
    put = ("INSERT INTO uscis_sample_history (receipt, first_seen, status, usc_on, last_seen) VALUES (?, '2026-11-25', "
           "?, ?, '2026-11-25')")
    check("a history row that isn't the filing isn't said", after(put, two, "Case Was Approved", "2026-11-25"), [])
    check("the filing's row is", after(put, two, "Case Was Received", "2026-11-20"), [two])
    check("seen again, it isn't", after(
        "UPDATE uscis_sample_history SET usc_on = usc_on, last_seen = '2026-12-09' WHERE receipt = ?", two), [])
    check("another received day is", after(
        "UPDATE uscis_sample_history SET usc_on = '2026-11-19' WHERE receipt = ? AND status = 'Case Was Received'", two), [two])
    check("and its removal", after(
        "DELETE FROM uscis_sample_history WHERE receipt = ? AND status = 'Case Was Received'", two), [two])

    # A change and its saying are one commit: a request that fails part way leaves neither.
    m.execute("DELETE FROM receipt_changes")
    m.commit()
    before = m.execute("SELECT status FROM uscis_sample_cases WHERE receipt = ?", [two]).fetchone()[0]
    with contextlib.suppress(Exception):
        run_stmts(db, [stmt("UPDATE uscis_sample_cases SET status = 'Case Was Denied' WHERE receipt = ?", [two]),
                       stmt("INSERT INTO no_such_table VALUES (1)")], one_commit=True)
    check("a load stopped part way leaves nothing changed and unsaid",
          (m.execute("SELECT status FROM uscis_sample_cases WHERE receipt = ?", [two]).fetchone()[0], said_receipts(db)),
          (before, []))


def check_rules_applied() -> None:
    """--rules-applied records both rule hashes without reading a row, and refuses with no state document."""
    db = seeded()
    db.main.conn.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    check("with no state document it refuses", run(db, "--rules-applied")[0], 2)
    for key in (bci.STATE_KEY, bci.RECEIPT_STATE_KEY):
        bci.write_doc(db, key, {"rules": "old", "cursor": {"perm": "x"}})
    code, out = run(db, "--rules-applied")
    got = [bci.read_doc(db, key) for key in (bci.STATE_KEY, bci.RECEIPT_STATE_KEY)]
    check("it records each document's own hash and keeps the rest",
          (code, [d["rules"] for d in got], [d["cursor"] for d in got]),
          (0, [bci.rules_hash(), bci.rules_hash(bci.RECEIPT_RULE_FILES)], [{"perm": "x"}] * 2))
    check("and prints the old and new hash", out.count("old -> "), 2)


def check_receipts_night() -> None:
    """The receipts' night: the ones said read by key, a share of all of them, one said meanwhile kept for the next."""
    db = seeded()
    m = db.main.conn
    m.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    kept = (bci.SLICE_ROWS, bci.ROTATION_NIGHTS, bci.WHOLE_CHUNK_SLICES, bci.RECEIPT_WHOLE_BUDGET_S, bci.run_cases)
    bci.SLICE_ROWS, bci.ROTATION_NIGHTS = 2, 2

    def night() -> None:
        time.sleep(0.002)  # what's read is only what was said before the run started
        run(db, "--nightly", "--family", "uscis")

    def stored(receipt: str) -> str | None:
        got = rows(db.search.conn, "uscis_receipts").get(("uscis", receipt))
        return got and got["status"]

    def quietly(sql: str) -> None:
        for name in [n for t in receipts.TRIGGERS.values() for n in t]:
            m.execute(f"DROP TRIGGER IF EXISTS {name}")
        m.execute(sql)
        m.commit()

    try:
        night()
        check("the first night reads them all", sorted(k[1] for k in rows(db.search.conn, "uscis_receipts")),
              ["IOE0000000021", "TST0000000001", "TST0000000002"])
        written = last_run(db)
        check("and says so under the receipts' own run", db.main.conn.execute(
            "SELECT script FROM ingest_runs ORDER BY id DESC LIMIT 1").fetchone()[0], "build_case_index.py --family uscis")
        m.execute("UPDATE uscis_sample_cases SET checked_on = '2026-12-09'")
        m.commit()
        night()
        check("checked again only: nothing is written", last_run(db), ("ok", 0))

        m.execute("UPDATE uscis_sample_cases SET status = 'Case Was Denied', grp = 'denied' WHERE receipt = 'TST0000000002'")
        m.execute("DELETE FROM uscis_sample_cases WHERE receipt = 'IOE0000000021'")
        m.commit()
        bci.ROTATION_NIGHTS = 1000  # only the said ones can be found
        night()
        check("a said change and a said delete reach the index", (stored("TST0000000002"), stored("IOE0000000021")),
              ("Case Was Denied", None))
        check("and are taken off the list", said_receipts(db), [])

        real = kept[4]

        def while_reading(*a, **k):
            time.sleep(0.002)
            m.execute("UPDATE uscis_sample_cases SET form = 'I-765' WHERE receipt = 'TST0000000002'")
            # A load's saying carries the time it was written, and is seen only once the load commits.
            m.execute("UPDATE receipt_changes SET at = 1")
            m.commit()
            return real(*a, **k)

        m.execute("UPDATE uscis_sample_cases SET form = 'I-130' WHERE receipt = 'TST0000000002'")
        m.commit()
        bci.run_cases = while_reading
        night()
        bci.run_cases = real
        check("one said while the night reads stays for the next", said_receipts(db), ["TST0000000002"])

        bci.ROTATION_NIGHTS = 2
        night()
        quietly("UPDATE uscis_sample_cases SET status = 'Case Was Approved' WHERE receipt = 'TST0000000002'")
        for _ in range(bci.ROTATION_NIGHTS):
            night()
        check("a change nothing said is found within the rotation", stored("TST0000000002"), "Case Was Approved")

        state = json.loads(m.execute("SELECT json FROM perm_docs WHERE key = ?", [bci.RECEIPT_STATE_KEY]).fetchone()[0])
        state["rules"] = "older"
        m.execute("UPDATE perm_docs SET json = ? WHERE key = ?", [json.dumps(state), bci.RECEIPT_STATE_KEY])
        quietly("UPDATE uscis_sample_cases SET status = 'Case Was Received' WHERE receipt = 'TST0000000002'")
        bci.ROTATION_NIGHTS, bci.WHOLE_CHUNK_SLICES, bci.RECEIPT_WHOLE_BUDGET_S = 1000, 1, -1
        night()
        check("a changed rule's whole read stops at its budget", stored("TST0000000002"), "Case Was Approved")
        for _ in range(4):
            night()
        check("and goes on the next nights until all are read", stored("TST0000000002"), "Case Was Received")

        bci.SLICE_ROWS = 2000
        m.execute("UPDATE uscis_sample_cases SET form = 'I-90' WHERE receipt = 'TST0000000002'")
        m.commit()
        time.sleep(0.002)
        run(db, "--family", "uscis")
        check("a whole read by hand covers what was said", said_receipts(db), [])
        check("the first night wrote rows", written[1] > 0, True)
    finally:
        bci.SLICE_ROWS, bci.ROTATION_NIGHTS, bci.WHOLE_CHUNK_SLICES, bci.RECEIPT_WHOLE_BUDGET_S, bci.run_cases = kept


def main() -> int:
    db = check_first_build()
    check_second_build_writes_nothing(db)
    check_cases_mode(db)
    check_changed_since()
    check_receipt_days()
    check_packed_receipts()
    check_report_places()
    check_slices_change_nothing()
    check_dry_run()
    check_shrink_guard()
    check_words_and_indexes()
    check_counts_table()
    check_search_codes()
    check_moves_table()
    check_daily_table()
    check_words_hold_the_employer_page()
    check_parts()
    check_failed_read_is_red()
    check_family_of()
    check_night_run()
    check_receipt_changes_said()
    check_receipts_night()
    check_rules_applied()
    print()
    if FAILURES:
        print(f"{len(FAILURES)} failure(s): {', '.join(FAILURES)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
