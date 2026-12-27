"""ingest_i485_inventory.py --archive: which months it asks the Internet Archive for, and what it records."""
from __future__ import annotations

import pathlib
import sys
import urllib.error

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_i485_inventory as inv  # noqa: E402
import lib_warn  # noqa: E402
from lib_db import PAGES_CHANGED_ENV  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

FAILED: list[str] = []
BASE = "https://www.uscis.gov/sites/default/files/document/data/"


def check(name: str, got, want) -> None:
    ok = got == want
    print(("ok  " if ok else "FAIL") + f" {name}" + ("" if ok else f": got {got!r}, want {want!r}"))
    if not ok:
        FAILED.append(name)


def blank_country_takes_the_sheets() -> None:
    """USCIS's October 2026 China sheet left one EB-3 row's country cell empty (15 applications)."""
    rows = [
        {0: "As of October 5, 2026"},
        {0: "Country Of Chargeability", 1: "Preference Category", 2: "Visa Status", 3: "Priority Date Month",
         4: "Prior Years", 5: "2024"},
        {0: "China", 1: "Employment-Based 3rd Preference Category (EB3)", 2: "Awaiting Availability", 3: "February", 5: "4"},
        {0: "", 1: "Employment-Based 3rd Preference Category (EB3)", 2: "Awaiting Availability", 3: "March", 5: "15"},
    ]
    real = inv.iter_rows
    inv.iter_rows = lambda z, path, shared: iter(rows)
    try:
        as_of, got = inv.rows_from(None, [], "xl/worksheets/sheet3.xml", "China")
        _, bare = inv.rows_from(None, [], "xl/worksheets/sheet3.xml")
    finally:
        inv.iter_rows = real
    check("a blank country cell takes the sheet's country", [(r["country"], r["pd_month"], r["count"]) for r in got],
          [("China", 2, 4), ("China", 3, 15)])
    check("the as-of day is still the sheet's own", as_of, "2026-10-05")
    check("with no sheet country given, the cell is kept as it was", [r["country"] for r in bare], ["China", ""])


def a_changed_load_says_so() -> None:
    """The runner expires the inventory's pages only after a load that changed what they print."""
    import os
    import tempfile
    db = SqliteTurso()
    db.execute("""CREATE TABLE i485_inventory (as_of TEXT NOT NULL, country TEXT NOT NULL, category TEXT NOT NULL,
        status TEXT NOT NULL, pd_year TEXT NOT NULL, pd_month INTEGER NOT NULL, count INTEGER NOT NULL,
        suppressed INTEGER NOT NULL, PRIMARY KEY (as_of, country, category, status, pd_year, pd_month))""")
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    db.execute("INSERT INTO i485_inventory VALUES ('2026-10-05', 'China', 'EB3', 'awaiting', '2024', 2, 4, 0)")
    with tempfile.TemporaryDirectory() as tmp:
        flag = os.path.join(tmp, "changed")
        os.environ[PAGES_CHANGED_ENV] = flag
        try:
            before = inv.table_fingerprint(db)
            check("a run that stored nothing new says nothing", (inv.note_if_changed(db, before), os.path.exists(flag)),
                  (False, False))
            db.execute("INSERT INTO i485_inventory VALUES ('2026-11-09', 'China', 'EB3', 'awaiting', '2024', 2, 6, 0)")
            check("a new release is a change, written where the runner reads it",
                  (inv.note_if_changed(db, before), open(flag).read().strip()), (True, "the I-485 inventory"))
            before = inv.table_fingerprint(db)
            db.execute("UPDATE i485_inventory SET count = 7 WHERE as_of = '2026-11-09'")
            check("so is a corrected count in a release already held", inv.note_if_changed(db, before), True)
            before = inv.table_fingerprint(db)
            inv.store_releases(db, {"2026-11-09": "2026-12-01"})
            check("so is a posting day learned for a count already held", inv.note_if_changed(db, before), True)
            inv.store_releases(db, {"2026-11-09": "2026-12-15", "2026-10-05": "2026-10-26"})
            check("a file corrected later keeps the day its count first came out", inv.posted_days(db),
                  {"2026-11-09": "2026-12-01", "2026-10-05": "2026-10-26"})
        finally:
            os.environ.pop(PAGES_CHANGED_ENV, None)


def a_short_file_is_marked() -> None:
    """A category printed at under half of both its neighbours is a file that came short; a line that fell and stayed down
    is a real fall, and so is a small line's swing."""
    def by(*eb4: int) -> dict[str, dict[str, int]]:
        return {f"2026-0{i}-05": {"EB2": 100_000, "EB4": n} for i, n in enumerate(eb4, start=1)}
    mark = {"category": "EB4", "count": 2_798, "before": 47_372}
    check("a drop that came back is short", inv.short_counts(by(47_372, 2_798, 69_054)), {"2026-02-05": [mark]})
    check("a fall that stayed is real", inv.short_counts(by(47_372, 2_798, 2_700)), {})
    check("the newest is judged by the one before", inv.short_counts(by(47_000, 47_372, 2_798)), {"2026-03-05": [mark]})
    check("a small line swings", inv.short_counts(by(900, 100, 900)), {})


def each_file_reads_its_own_day() -> None:
    """USCIS prints the posting day under each file's link; a file with none never borrows the next one's."""
    def row(name: str, day: str) -> str:
        link = f'<div class="views-row"><a href="/sites/default/files/document/data/{name}">Pending Applications</a>'
        return link + (f'<time datetime="2026-12-02T04:59:16Z" class="datetime">{day}</time></div>' if day else "</div>")
    html = (row("eb_inventory_november_2026_v1.xlsx", "December 01, 2026") + row("eb_inventory_october_2026_v1.xlsx", "")
            + row("i140_rec_by_class_country.xlsx", "November 18, 2026") + row("eb_inventory_march_2026.xlsx", "June 08, 2026"))
    check("each listed file with the day printed under it, oldest first",
          [(w.label, w.posted) for w in inv.listed_workbooks(html)],
          [("2026-03", "2026-06-08"), ("2026-10", None), ("2026-11", "2026-12-01")])


def main() -> int:
    blank_country_takes_the_sheets()
    a_short_file_is_marked()
    each_file_reads_its_own_day()
    a_changed_load_says_so()
    REPORTS = BASE.replace("/data/", "/reports/")
    by_prefix = {
        inv.ARCHIVE_PREFIXES[0]: [
            BASE + "eb_inventory_april_2024_071924.xlsx",
            BASE + "eb_inventory_december_2025.xlsx",
            BASE + "eb_inventory_april_2024_062524.xlsx",
            BASE + "eb_inventory_june_2026_v1.0.xlsx",
            BASE + "eb_inventory_smarch_2025.xlsx",
        ],
        inv.ARCHIVE_PREFIXES[1]: [
            REPORTS + "eb_inventory_02222024.xlsx",
            REPORTS + "eb_inventory_feb_2023.xlsx",
            REPORTS + "eb_inventory_march_2024_061224.xlsx",
            # The same file reached in both folders is read once.
            REPORTS + "eb_inventory_december_2025.xlsx",
        ],
    }
    lib_warn.archive_index = lambda prefix, pattern: by_prefix[prefix]
    got = inv.archive_workbooks({"2025-12"})
    check("both folders and both name forms, oldest first; a held month and an unplaceable name are skipped",
          [label for _, label in got],
          ["2023-02", "published 2024-02-22", "2024-03", "2024-04", "2024-04", "2026-06"])
    check("a month written by its first three letters is read", inv.name_month("eb_inventory_feb_2023.xlsx"), (2023, 2))
    check("a dated name says its day, not its month", (inv.name_month("eb_inventory_02222024.xlsx"),
          inv.name_date("eb_inventory_02222024.xlsx")), (None, "2024-02-22"))
    check("a reissued month is read last by its later name, so its rows are kept",
          [u.rsplit("_", 1)[-1] for u, label in got if label == "2024-04"], ["062524.xlsx", "071924.xlsx"])
    again = inv.archive_workbooks({"2025-12"}, {"eb_inventory_02222024.xlsx"})
    check("a dated file already loaded isn't asked for again", any("02222024" in u for u, _ in again), False)

    db = SqliteTurso()
    db.execute("CREATE TABLE i485_inventory (as_of TEXT, country TEXT, category TEXT, status TEXT, pd_year TEXT, "
               "pd_month INTEGER, count INTEGER, suppressed INTEGER)")
    db.execute("CREATE TABLE ingest_runs (id INTEGER PRIMARY KEY, script TEXT, status TEXT, rows_written INTEGER, "
               "note TEXT, started_at INTEGER, finished_at INTEGER)")
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")

    def no_copy(url, accept=None, newest=12):
        raise LookupError("never captured whole")
    lib_warn.archive_copy = no_copy
    check("a month the Archive can't serve leaves the run going", inv.load_archive(db), 0)
    rows = db.execute("SELECT script, status, note FROM ingest_runs")["response"]["result"]["rows"]
    last = [c.get("value") for c in rows[-1]]
    check("a refusing Archive is no failure of ours: the run is ok, under its own name", (last[0], last[1]),
          ("ingest_i485_inventory.py --archive", "ok"))
    check("and the note names the months to ask for again", "2024-04" in last[2] and "2026-06" in last[2], True)

    listed = lib_warn.archive_index

    def no_list(prefix, pattern):
        raise urllib.error.URLError("the Internet Archive is refusing (HTTP 503)")
    lib_warn.archive_index = no_list
    check("nor does an Archive that refuses its whole list", inv.load_archive(db), 0)
    rows = db.execute("SELECT status, note FROM ingest_runs")["response"]["result"]["rows"]
    last = [c.get("value") for c in rows[-1]]
    check("...which the run's note says", (last[0], "its list of USCIS's files" in last[1]), ("ok", True))
    lib_warn.archive_index = listed

    lib_warn.archive_copy = lambda url, accept=None, newest=12: lib_warn.ArchiveCopy(b"PK", "2025-01-01", url)
    inv.parse_workbook = lambda blob: (None, [])
    inv.load_archive(db)
    rows = db.execute("SELECT status, note FROM ingest_runs")["response"]["result"]["rows"]
    last = [c.get("value") for c in rows[-1]]
    check("a copy that parses to nothing is ours to look at: partial, named", (last[0], "parsed to nothing" in last[1]),
          ("partial", True))

    inv.parse_workbook = lambda blob: ("2024-01-31", [{"country": "india", "category": "EB2", "status": "Awaiting",
                                                      "pd_year": "2015", "pd_month": 1, "count": 9, "suppressed": 0}])
    inv.store = lambda db_, as_of, records: len(records)
    inv.load_archive(db)
    held = db.execute("SELECT json FROM perm_docs WHERE key = ?", [inv.LOADED_DOC])["response"]["result"]["rows"]
    check("a loaded file's name is remembered", "eb_inventory_02222024.xlsx" in (held[0][0].get("value") if held else ""), True)
    print(f"{len(FAILED)} failure(s)")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())
