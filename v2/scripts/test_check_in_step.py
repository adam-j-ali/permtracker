"""check_in_step.py: a copy, the search or a filing-day page showing a case's older status is named."""
import sqlite3
import sys
import tempfile

sys.path.insert(0, "scripts")
import check_in_step as cs  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: object = "") -> None:
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  ({detail})"))
    if not ok:
        failures.append(name)


db = SqliteTurso()
db.script([
    "CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER, fetched_at INTEGER)",
    "CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, status TEXT, is_final INTEGER)",
    "CREATE TABLE perm_case_events (case_number TEXT, changed_at INTEGER)",
    "CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY)",
    "INSERT INTO perm_case_status VALUES ('G-100-25226-000001','2025-08-14','CERTIFIED',1,500), ('G-100-25226-000002','2025-08-14','DENIED',1,500),"
    " ('G-100-25226-000003','2025-08-14','CERTIFIED',1,9000), ('G-100-25226-000004','2025-08-14','CERTIFIED',1,500)",
    "INSERT INTO perm_live_recent VALUES ('G-100-25226-000001','ANALYST REVIEW',0), ('G-100-25226-000002','DENIED',1), ('G-100-25226-000003','ANALYST REVIEW',0)",
    "INSERT INTO perm_case_events VALUES ('G-100-25226-000001',500), ('G-100-25226-000002',400), ('G-100-25226-000003',9000), ('G-100-25226-000004',500)",
    "INSERT INTO perm_cases VALUES ('G-100-25226-000004')",
])
check("a copy with an older status is named, and one that moved a moment ago isn't yet",
      cs.copy_behind(db, 1000) == ["G-100-25226-000001"], cs.copy_behind(db, 1000))
moves = cs.newest_moves(db, 0, 1000)
check("the settled moves, newest first, without a case a published file holds",
      moves == [("G-100-25226-000001", "CERTIFIED", "2025-08-14"), ("G-100-25226-000002", "DENIED", "2025-08-14")], moves)
with tempfile.NamedTemporaryFile(suffix=".db") as f:
    con = sqlite3.connect(f.name)
    con.execute("CREATE TABLE case_search (program TEXT, case_number TEXT, status TEXT)")
    con.execute("INSERT INTO case_search VALUES ('perm','G-100-25226-000001','CERTIFIED')")
    con.commit()
    con.close()
    check("a move the search doesn't hold is named", cs.search_behind(f.name, moves) == ["G-100-25226-000002"], cs.search_behind(f.name, moves))
PAGE = r'{\"caseNumber\":\"G-100-25226-000001\",\"status\":\"ANALYST REVIEW\"},{\"caseNumber\":\"G-100-25226-000002\",\"status\":\"DENIED\"}'
asked: list[str] = []
got = cs.pages_behind(lambda p: asked.append(p) or PAGE, moves)
check("a filing-day page showing the older status is named, each day read once",
      got == ["G-100-25226-000001 on 2025-08-14: ANALYST REVIEW, not CERTIFIED"] and asked == ["/perm-queue/2025-08/14"], (got, asked))
check("a page that couldn't be read is said once, never taken as in step", cs.pages_behind(lambda p: "", moves) == ["the page for 2025-08-14 couldn't be read"])


class Door:
    """The front door's answer, in the shape site_audit's Upstream gives it."""
    def __init__(self, status: int) -> None:
        self.status = status

    def get(self, _path: str) -> dict:
        return {"status": self.status, "ms": 1, "error": None, "headers": {"content-type": "text/html; charset=utf-8"}, "body": b"<p>held</p>"}


check("a page is read from the answer the audit's fetch gives, and a refusal reads as nothing",
      (cs.page_html(Door(200), "/x"), cs.page_html(Door(404), "/x")) == ("<p>held</p>", ""))
# The receipts, the bulletin and the consulates: each page names the source's newest day, and each stored copy holds it.
db.script([
    "CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT)",
    "CREATE TABLE uscis_sample_block_rows (kind TEXT, block TEXT, as_of TEXT, json TEXT)",
    "CREATE TABLE visa_bulletins (bulletin_month TEXT)", "CREATE TABLE iv_scheduling (as_of TEXT)",
    "CREATE TABLE visa_issuances (dim TEXT, month TEXT)",
    "INSERT INTO visa_bulletins VALUES ('2026-12'), ('2027-01')", "INSERT INTO iv_scheduling VALUES ('2026-11-05'), ('2026-12-08')",
    "INSERT INTO visa_issuances VALUES ('post','2026-02'), ('country','2026-03')",
    "INSERT INTO uscis_sample_block_rows VALUES ('online','IOE09000','2026-12-22','{}'), ('online','IOE09100','2026-12-22','{}'), ('paper','LIN24','2026-12-22','{}')",
    *(f"INSERT INTO perm_docs VALUES ('{k}', '{{\"as_of\":\"{d}\"}}')" for k, d in [
        ("uscis_sample", "2026-12-22"), *((k, "2026-12-22") for k in cs.NIGHTLY), *((k, "2026-12-21") for k in cs.HISTORY)]),
])
SITE = {
    "/visa-bulletin": "<h1><!-- -->January 2027<!-- --> visa bulletin</h1>",
    "/visa-bulletin/family": "<p>printed in 189 bulletins from April 2011 to January 2027</p>",
    "/embed/visa-bulletin": "<p>bulletins published between October 2015 and January 2027</p>",
    "/today": "<p>EB-2, rest of world, in the <b>January 2027</b> bulletin</p>",
    "/consular-posts": "<script>State's update of November 5, 2026</script><p>State&#x27;s update of December 8, 2026</p>",
    "/consular-posts/mumbai": "<p>8 months back, State&#x27;s update of December 8, 2026</p>",
    "/visa-issuances": "<p>consulates issued 26,483 immigrant visas in February 2026</p>",
    "/uscis-receipt-blocks": "<h2>Where the sample sees approvals, <!-- -->December 22, 2026</h2>",
    "/uscis-receipt-blocks/IOE09100": "<h2>How receipt numbers that start IOE09100 are moving, December 22, 2026</h2>",
}


def behind(**change: str) -> dict[str, list[str]]:
    pages = {**SITE, **{k.replace("__", "/").replace("_", "-"): v for k, v in change.items()}}
    return {k: v for k, v in cs.sources_behind(db, lambda p: pages.get(p, "")).items() if v}


check("every copy and page on its source's newest day is in step", behind() == {}, behind())
got = behind(__visa_bulletin="<p>December 2026 visa bulletin</p>", __consular_posts="")
check("a page still on last month's bulletin is named, and one that couldn't be read never passes",
      got == {"the bulletin pages": ["/visa-bulletin says December 2026, not January 2027"], "the consulate pages": ["/consular-posts couldn't be read"]}, got)
got = behind(__today="<p>reworded</p>")
check("a page whose words changed says so instead of passing", got == {"the bulletin pages": ["/today doesn't say its day where this looks for it"]}, got)
db.script(["UPDATE uscis_sample_block_rows SET as_of = '2026-12-21' WHERE kind = 'paper'",
           "UPDATE perm_docs SET json = '{\"as_of\":\"2026-12-19\"}' WHERE key IN ('uscis_sample_months', 'uscis_sample_next')"])
got = behind()
check("a figure and a block row from an earlier load are named, the history's own two days allowed", got == {"the receipt sample's copies": [
    "uscis_sample_months is from 2026-12-19, not 2026-12-22", "uscis_sample_next is from 2026-12-19, more than 2 days before 2026-12-22",
    "1 paper block rows are from before 2026-12-22"]}, got)
db.script(["INSERT INTO uscis_sample_block_rows VALUES ('petitions','IOE09100','2026-12-20','{}'), ('petitions','IOE09200','2026-12-19','{}')"])
got = behind()
check("the petitions' rows, written by the history load, have its two days too",
      "1 petitions block rows are from before 2026-12-20" in got["the receipt sample's copies"], got)
print(f"{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
