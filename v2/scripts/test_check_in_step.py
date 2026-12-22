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
print(f"{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
