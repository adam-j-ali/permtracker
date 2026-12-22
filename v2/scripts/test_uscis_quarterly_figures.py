#!/usr/bin/env python3
"""The ten USCIS reports kept one figure a row (DACA, TPS, U, T, VAWA, SIJ, juvenile waits, waivers, EB-5).

    python3 scripts/test_uscis_quarterly_figures.py

Every probe is one way a figure would mislead somebody: a withheld count read as zero, a year so far read as a
quarter, a corrected file overwritten by the one it corrects, a sheet whose parts don't add up to its total. The
fixtures are USCIS's own workbooks, less their stylesheet, theme and document properties, which the reader never opens.
"""
from __future__ import annotations

import contextlib
import copy
import io
import os
import pathlib
import re
import sys
import tempfile
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_ingest_health as health  # noqa: E402
import ingest_uscis_quarterly as q  # noqa: E402
from test_uscis_quarterly import FakeDb  # noqa: E402
from test_uscis_quarterly_families import FAILURES, check, last_run, refuses, run_main  # noqa: E402

REAL = pathlib.Path(__file__).resolve().parent / "fixtures" / "uscis_figures"
DACA = "active_daca_recipients_fy2024_q2.xlsx"
REQUESTS = "daca_performancedata_fy2024_q3.xlsx"
TPS = "i821_radp_fy2026_q3_v1.xlsx"
U = "i918u_visastatistics_fy2026_q4_v1.xlsx"
T = "i914t_visastatistics_fy2026_q4_v1.xlsx"
VAWA_Q1 = "i360_vawa_performance_data_fy2026_q1_v1.xlsx"
VAWA_Q2 = "i360_vawa_performance_data_fy2026_q2_v1.xlsx"
SIJ = "i360_sij_performance_data_fy2026_q4_v1.xlsx"
WAIVERS = "waivers_fy2026_q4_v1.xlsx"
EB5 = "i526_i526E_r_cob_pref_fy2026_q3_v1.xlsx"
TIMING_THIN = "i360_sij_congressional_fy2024_q1.xlsx"
TIMING = "i360_sij_congressional_fy2026_q3_v1.xlsx"
EB5_YEARS = "i526_i526E_cob_pref_r_fy22_fy23_fy24.xlsx"


def listed(name: str) -> q.Listed:
    kind, fy, quarter = q.identify(name)
    return q.Listed(kind, fy, quarter, name, str(REAL / name))


def parse(name: str, change=None) -> q.Parsed:
    """The fixture parsed, `change(sheets)` applied to a copy of its cells first."""
    item = listed(name)
    sheets = copy.deepcopy(q.sheets_of(item, (REAL / name).read_bytes()))
    if change:
        change([rows for _, rows in sheets])
    return q.SHEET_PARSERS[item.kind](sheets, item)


def cell(p: q.Parsed, breakdown: str, item: str, period: str, measure: str, item2: str = "") -> dict | None:
    return next((r for r in p.rows if (r["breakdown"], r["item"], r["item2"], r["period"], r["measure"])
                 == (breakdown, item, item2, period, measure)), None)


def put(first: str, column: int, value: str, sheet: int = 0):
    """An edit: the named row's cell set to `value`."""
    def change(sheets):
        next(r for r in sheets[sheet] if q.norm(r.get(0)) == first)[column] = value
    return change


def probe_names() -> None:
    print("\nfilenames")
    for name, want in ((DACA, ("daca_active", 2024, 2)), (REQUESTS, ("daca_requests", 2024, 3)),
                       ("daca_performance_data_fy2026_q4_v1.xlsx", ("daca_requests", 2026, 4)), (TPS, ("tps", 2026, 3)),
                       (U, ("u_visa", 2026, 4)), (T, ("t_visa", 2026, 4)), (VAWA_Q1, ("vawa", 2026, 1)),
                       ("i360_vawa_performancedata_fy2024_q1.xlsx", ("vawa", 2024, 1)), (SIJ, ("sij", 2026, 4)),
                       ("waivers_fy25_q1.xlsx", ("waivers", 2025, 1)), (WAIVERS, ("waivers", 2026, 4)),
                       (EB5, ("eb5_receipts", 2026, 3)), (EB5_YEARS, ("eb5_receipts", 2024, 4))):
        check(f"{name} is {want}", q.identify(name) == want, str(q.identify(name)))
    for name in ("i821_radp_fy2023_q1.pdf", "waivers_fy2026_q5.xlsx"):
        check(f"{name} is not read", q.identify(name) is None)


def probe_withheld() -> None:
    print("\na withheld count is never a zero")
    tps = parse(TPS)
    burma = cell(tps, "country", "Burma", "2026Q3", "received")
    check("a D keeps its mark and holds no number", (burma["value"], burma["withheld"]) == (None, "D"), str(burma))
    zero = cell(tps, "country", "Burma", "2026Q3", "approved")
    check("a printed 0 is a zero with no mark", (zero["value"], zero["withheld"]) == (0, ""), str(zero))
    marks = {r["withheld"] for r in parse(T).rows}
    check("H, the cell that would give a D away, is marked too", marks == {"", "D", "H"}, str(marks))
    parent = cell(parse(VAWA_Q1), "petitions", "parent", "2010", "received")
    check("a box the form didn't have yet is NA", (parent["value"], parent["withheld"]) == (None, "NA"), str(parent))
    check("a dash is a zero", q.marked_count("\u2212", "x") == (0, "") and q.marked_count("-", "x") == (0, ""))
    refuses("a blank inside the report's own quarters is refused", lambda: parse(TPS, put("Burma", 9, "")), "blank")
    refuses("a word where a count belongs is refused", lambda: parse(U, put("2009", 1, "n.a.")), "not a count")
    everything = [r for f in REAL.iterdir() for r in parse(f.name).rows]
    check("every row has a number or a mark, never both or neither",
          all((r["value"] is None) == bool(r["withheld"]) for r in everything), f"{len(everything)} rows")


def probe_spans() -> None:
    print("\na year so far is never a quarter")
    vawa = parse(VAWA_Q2)
    quarter, so_far = (cell(vawa, "petitions", "all", p, "received") for p in ("2026Q2", "2026"))
    check("the quarter's own count and the year so far are told apart",
          (quarter["span"], quarter["value"], so_far["span"], so_far["value"])
          == ("quarter", 16316, "year_to_date", 18518 + 16316), f"{quarter} {so_far}")
    check("in the fourth quarter's report the year is whole",
          cell(parse(U), "petitions", "all", "2026", "received")["span"] == "fiscal_year")
    check("pending for the year is the last quarter's, never a sum",
          cell(vawa, "petitions", "all", "2026", "pending")["value"] == 259529)
    check("each report keeps its own printing of a quarter USCIS later raised",
          [cell(parse(f), "petitions", "all", "2026Q1", "received")["value"] for f in (VAWA_Q1, VAWA_Q2)] == [12496, 18518])
    check("the fourth quarter of zeros TPS prints in June is dropped, not stored",
          {r["period"] for r in parse(TPS).rows} == {"2026Q1", "2026Q2", "2026Q3", "2026"})
    eb5 = parse(EB5)
    check("months still ahead are dropped from the EB-5 receipts",
          max(r["period"] for r in eb5.rows if r["span"] == "month") == "2026-06"
          and min(r["period"] for r in eb5.rows if r["span"] == "month") == "2025-10")
    check("the three-year EB-5 file runs from October 2021 to September 2024",
          (lambda m: (min(m), max(m), len(m)))({r["period"] for r in parse(EB5_YEARS).rows if r["span"] == "month"})
          == ("2021-10", "2024-09", 36))
    refuses("a figure for a quarter that hasn't happened is refused", lambda: parse(TPS, put("El Salvador", 13, "7")), "after the quarter")
    refuses("a file named for another quarter is refused",
            lambda: q.parse_blob(q.Listed("sij", 2026, 3, "x.xlsx", ""), (REAL / SIJ).read_bytes()), "quarters")
    req = parse(REQUESTS)
    check("a total since 2012 is marked as one", cell(req, "period", "all", "2024-06-30", "received")["span"] == "cumulative")


def probe_totals() -> None:
    print("\na total that isn't its parts")
    refuses("family plus victims must be the total", lambda: parse(U, put("2010", 9, "16076")), "add up")
    refuses("the quarters must be the year", lambda: parse(SIJ, put("Q2 January - March", 1, "1")), "add up")
    refuses("the forms must be the grand total", lambda: parse(WAIVERS, put("I-601", 2, "4968")), "add up")
    refuses("the countries must be the TPS total, withheld cells or not",
            lambda: parse(TPS, put("El Salvador", 12, "990000")), "add up")
    refuses("a month's receipts must be the category's", lambda: parse(EB5, put("TOTAL", 2, "1")), "add up")
    req = parse(REQUESTS)
    check("DACA's quarterly Total row adds up the pending counts: the year's own row is kept, and the run says so",
          cell(req, "period", "all", "2024", "pending")["value"] == 139653
          and not any(r["value"] == 445906 for r in req.rows) and any("445,906" in n for n in req.notes))
    check("the one yearly row that contradicts itself is left out by name",
          cell(req, "period", "all", "2019", "pending") is None and cell(req, "period", "all", "2019", "received") is not None)
    refuses("a yearly row off by more than a handful is refused", lambda: parse(REQUESTS, put("2018", 1, "260180")), "add up")
    active = parse(DACA)
    check("metro areas that count 40,000 people twice are left out, and the run says so",
          not any(r["breakdown"] == "metro_area" for r in active.rows) and any("metro" in n for n in active.notes))
    check("the other DACA tables are all there", {r["breakdown"] for r in active.rows}
          == {"expiration_month", "country", "state", "sex", "age", "age_summary", "marital_status"})
    refuses("a DACA table short of its total is refused", lambda: parse(DACA, put("Mexico", 1, "10", sheet=1)), "add up")


def probe_timing() -> None:
    print("\nthe juvenile petitions' waits and months")
    p, thin = parse(TIMING), parse(TIMING_THIN)
    check("a month's approvals and their average days", (cell(p, "decisions", "approved", "2025-10", "decided")["value"],
          cell(p, "decisions", "approved", "2025-10", "average_days")["value"]) == (5821, 164.0))
    check("the total is the year so far, never a quarter", cell(p, "decisions", "approved", "2026", "decided")["span"] == "year_to_date")
    check("a file that covers its quarter alone says so", cell(thin, "decisions", "approved", "2024Q1", "decided")["span"] == "quarter")
    check("an average in months is never read as days", cell(thin, "first_touch", "all", "2024Q1", "average_months")["value"] == 3.9
          and cell(thin, "first_touch", "all", "2024Q1", "average_days") is None)
    refuses("the waits must be the total waiting", lambda: parse(TIMING, put("30 or fewer days", 1, "1")), "add up")
    refuses("a month's average that can't make the total's is refused", lambda: parse(TIMING, put("October", 3, "900", sheet=1)), "average")


def probe_unread() -> None:
    print("\na report nobody reads")
    names = ["i821_radp_fy2027_q1_v1.xlsx", "eb_inventory_may_2027.xlsx", "i140_fy2027_q1.xlsx", "tps_by_country_fy2027_q1_v1.xlsx",
             "i918u_visastatistics_fy2019_q1.csv", "daca_renewal_data.csv", "appropriation_requirement_may%202027_v1.0.csv"]
    check("only the recent file with no reader is named", q.unread_reports(names, 2027) == ["tps_by_country_fy2027_q1_v1.xlsx"],
          str(q.unread_reports(names, 2027)))
    page = lambda url: "".join(f'<a href="/x/{n}">x</a>' for n in names).encode()  # noqa: E731
    check("the listing keeps every spreadsheet's name for it", set(q.read_listing(page).names) == set(names))

    def said(note: str) -> tuple[int, str]:
        class DB:
            def execute(self, sql, args=None):
                return {"response": {"result": {"rows": [[{"type": "text", "value": note}]]}}}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            return health.check_unread_uscis_reports(DB()), out.getvalue()
    code, text = said(f"nothing new among 90 listed file(s); {q.UNREAD_NOTE} tps_by_country_fy2027_q1_v1.xlsx; factsheet as of x")
    check("the morning check warns with the file's name, and doesn't fail",
          code == 0 and "::warning::" in text and "tps_by_country_fy2027_q1_v1.xlsx." in text, text)
    check("and is quiet otherwise", "::warning::" not in said("nothing new among 90 listed file(s)")[1])


def probe_expiry_months() -> None:
    print("\nthe expiry months Excel turned into days")
    months = [r["item"] for r in parse(DACA).rows if r["breakdown"] == "expiration_month" and r["item"] != "Total"]
    check("25 months from March 2024 to March 2026", (months[0], months[-1], len(months)) == ("2024-03", "2026-03", 25), str(months[:3]))
    check("a cell held as February 27, 2025 is February 2027", q.expiry_month("45715", "x") == "2027-02", q.expiry_month("45715", "x"))
    check("a cell held as the 1st is that month", q.expiry_month("46266", "x") == "2026-09")

    def swap(sheets):
        rows = [r for r in sheets[0] if re.fullmatch(r"\d{5}", r.get(0, ""))]
        rows[3][0] = rows[9][0]
    refuses("a gap or a repeat in the months is refused", lambda: parse(DACA, swap), "not a run")


def reissued(name: str, was: str, now: str) -> bytes:
    """The fixture with one stored number changed, as a corrected issue would have it."""
    out = io.BytesIO()
    changed = 0
    with zipfile.ZipFile(REAL / name) as a, zipfile.ZipFile(out, "w") as b:
        for n in a.namelist():
            body = a.read(n).decode()
            if "/sheet" in n:
                changed += body.count(f"<v>{was}</v>")
                body = body.replace(f"<v>{was}</v>", f"<v>{now}</v>")
            b.writestr(n, body)
    assert changed, f"{was} isn't in {name}"
    return out.getvalue()


def probe_store() -> None:
    print("\nstorage, corrections and lost rows")
    db = FakeDb()
    count = lambda where="1": db.scalar(f"SELECT count(*) FROM uscis_quarterly_figures WHERE {where}")  # noqa: E731
    # Without the thin first juvenile file: its "60 or fewer days" row went two years before the only other one here, and
    # a row lost from the newest report rightly waits for a person.
    names = sorted(f.name for f in REAL.iterdir() if f.name != TIMING_THIN)
    with tempfile.TemporaryDirectory() as tmp:
        for name in names:
            pathlib.Path(tmp, name).write_bytes((REAL / name).read_bytes())
        rc, log = run_main(tmp, db)
    want = sum(len(parse(name).rows) for name in names)
    check("every report loads and the run ends green", rc == 0 and count() == want, f"{count()} of {want} rows; {log[-300:]}")
    check("a withheld cell is stored empty, with its mark",
          db.scalar("SELECT count(*) FROM uscis_quarterly_figures WHERE withheld <> '' AND value IS NULL") == count("withheld <> ''") > 0)
    n_vawa = count("family = 'vawa'")
    q.store(db, parse(VAWA_Q1))
    check("a reload replaces its own family's quarter and nobody else's", (count("family = 'vawa'"), count()) == (n_vawa, want))

    printed = lambda period: q.query_rows(db, "SELECT fy, quarter FROM uscis_figure_periods WHERE family = 'vawa' AND period = ?",  # noqa: E731
                                          [period])
    check("each period names the newest report that printed it", [[int(v) for v in r] for r in printed("2026Q1")] == [[2026, 2]])
    db.execute("DELETE FROM uscis_quarterly_figures WHERE family = 'vawa' AND quarter = 2")
    q.note_newest_printings(db, "vawa")
    check("and falls back when that report is gone", [[int(v) for v in r] for r in printed("2026Q1")] == [[2026, 1]] and printed("2026Q2") == [])

    # USCIS corrects the waivers: the I-193's 3 approvals become 5, and the total with them.
    with tempfile.TemporaryDirectory() as tmp:
        d, v1, v2 = pathlib.Path(tmp), WAIVERS, WAIVERS.replace("_v1", "_v2")
        (d / v1).write_bytes((REAL / v1).read_bytes())
        fixed = reissued(v1, "1544", "1546")
        (d / v2).write_bytes(fixed)
        db = FakeDb()
        run_main(d, db)
        check("a correction that doesn't add up is refused, and the first issue stays",
              db.scalar("SELECT value FROM uscis_quarterly_figures WHERE item = 'I-612' AND measure = 'approved'") == 1544
              and last_run(db)[0] == "failed")
        with zipfile.ZipFile(io.BytesIO(fixed)) as a, zipfile.ZipFile(d / v2, "w") as b:
            for n in a.namelist():
                b.writestr(n, a.read(n).decode().replace("<v>7497</v>", "<v>7499</v>"))
        value = "SELECT value FROM uscis_quarterly_figures WHERE item = 'I-612' AND measure = 'approved'"
        rc, _ = run_main(d, db)
        check("a corrected _v2 replaces the first issue's figures",
              rc == 0 and db.scalar(value) == 1546 and count("family = 'waivers'") == 32, str(db.scalar(value)))
        db = FakeDb()
        (d / v1).rename(d / "held.bin")
        run_main(d, db)
        (d / "held.bin").rename(d / v1)
        rc, log = run_main(d, db)
        check("the first issue, turning up after its correction, never puts the old figure back",
              rc == 0 and db.scalar(value) == 1546 and "left alone" in log, str(db.scalar(value)))
    held = ["net_backlog_frontlog_fy2026_q3_v1.1.xlsx", "waivers_fy2026_q4_v1.xlsx"]
    check("_v1.1 corrects _v1, and a plain name comes before both",
          q.newer_version_held("net_backlog_frontlog_fy2026_q3_v1.xlsx", held) == held[0]
          and q.newer_version_held("waivers_fy2026_q4.xlsx", held) == held[1])
    check("another quarter, and a newer issue, are not held back",
          q.newer_version_held("waivers_fy2026_q3_v1.xlsx", held) is None and q.newer_version_held("waivers_fy2026_q4_v2.xlsx", held) is None)

    # A file misnamed for another quarter is refused while the files are read ahead, and only that file.
    with tempfile.TemporaryDirectory() as tmp:
        d = pathlib.Path(tmp)
        (d / SIJ).write_bytes((REAL / SIJ).read_bytes())
        (d / "i360_sij_performance_data_fy2026_q3_v1.xlsx").write_bytes((REAL / SIJ).read_bytes())
        db = FakeDb()
        try:
            rc, log = run_main(d, db)
        except SystemExit as exc:
            rc, log = -1, f"the whole run stopped: {exc}"
        check("a file refused while reading ahead stops itself alone", rc == 1 and count("family = 'sij'") == 84, log[-160:])

    db = FakeDb()
    q.ensure_tables(db)
    q.store(db, parse(VAWA_Q1))
    later = parse(VAWA_Q2)
    previous = q.previous_keys(db, later)
    check("nothing is lost between two whole reports", q.drift_findings(previous, later) == [], str(q.drift_findings(previous, later)))
    later.rows = [r for r in later.rows if r["period"] != "2014"]
    check("a year that drops out of the history is a lost row", "petitions|all|2014" in str(q.drift_findings(previous, later)))
    tps = parse(TPS)
    q.store(db, tps)
    nxt = copy.deepcopy(tps)
    nxt.quarter = 4
    nxt.rows = [r for r in nxt.rows if r["item"] != "Haiti"]
    for r in nxt.rows:
        r["period"] = r["period"].replace("2026Q3", "2026Q4")
    before = q.previous_keys(db, nxt)
    check("a country that leaves the TPS list is a logged change, never a refusal",
          q.drift_findings(before, nxt) == [] and "country|Haiti" in str(q.drift_notes(before, nxt)))
    next(r for r in nxt.rows if r["period"] == "2026Q4" and r["measure"] == "pending" and r["item"] == "Burma").update(value=None, withheld="H")
    check("unless a hidden cell keeps the total from proving it wasn't misread", "country|Haiti" in str(q.drift_findings(before, nxt)))
    def without_haiti(sheets):
        sheets[0][:] = [r for r in sheets[0] if q.norm(r.get(0)) != "Haiti"]
    refuses("a country missing from the sheet whose total still counts it is refused", lambda: parse(TPS, without_haiti), "add up")
    refuses("so is one whose name was lost", lambda: parse(TPS, put("Haiti", 0, "")), "no name")
    nxt.fy, nxt.quarter, nxt.rows = 2027, 1, [{**r, "period": "2027", "span": "year_to_date"} for r in tps.rows]
    check("a new fiscal year isn't a loss for a report that only prints its own", q.drift_findings(q.previous_keys(db, nxt), nxt) == [])


def main() -> int:
    print("ingest_uscis_quarterly: the ten figure reports")
    check("the fixtures exist", len(list(REAL.glob("*.xlsx"))) == 13)
    check("each family is stamped and parsed", q.FIGURE_FAMILIES <= set(q.FRESHNESS) and q.FIGURE_FAMILIES <= set(q.SHEET_PARSERS))
    probe_names()
    probe_withheld()
    probe_spans()
    probe_totals()
    probe_timing()
    probe_unread()
    probe_expiry_months()
    probe_store()
    print()
    if FAILURES:
        print(f"{len(FAILURES)} FAILED: {FAILURES}")
        return 1
    print("all probes passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
