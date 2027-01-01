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
    "CREATE TABLE uscis_posted_times (published TEXT)", "CREATE TABLE processing_times (perm_as_of TEXT)",
    "CREATE TABLE policy_notices (document_number TEXT, correction_of TEXT, type TEXT, status TEXT, publication_date TEXT)", "CREATE TABLE warn_notices (notice_date TEXT)",
    "INSERT INTO uscis_posted_times VALUES ('2026-11-15'), ('2026-12-15')", "INSERT INTO processing_times VALUES ('2026-10-31'), ('2026-11-30')",
    "INSERT INTO policy_notices VALUES ('2026-1',NULL,'Rule',NULL,'2026-12-11'), ('2026-2',NULL,'Rule','off-subject','2026-12-20'),"
    " ('2026-3',NULL,'Proposed Rule','published','2026-12-15'), ('2026-4',NULL,'Notice',NULL,'2026-12-18'), ('2026-5',NULL,'Notice','public-inspection','2026-12-20'),"
    " ('C1-2026-4',NULL,'Notice',NULL,'2026-12-22')",
    "INSERT INTO warn_notices VALUES ('2026-12-01'), ('2026-12-21'), ('2099-01-01')",
    "INSERT INTO perm_docs VALUES ('uscis_posted_times', '{\"published\":\"2026-12-15\"}'), ('eoir_courts', '{\"as_of\":\"2026-12-01\"}'), ('eoir_judges', '{\"as_of\":\"2026-12-01\"}')",
    *(f"INSERT INTO perm_docs VALUES ('{k}', '{{\"as_of\":\"{d}\"}}')" for k, d in [
        ("uscis_sample", "2026-12-22"), *((k, "2026-12-22") for k in cs.NIGHTLY), *((k, "2026-12-21") for k in cs.HISTORY)]),
])
SITE = {
    "/visa-bulletin": "<h1><!-- -->January 2027<!-- --> visa bulletin</h1>",
    "/visa-bulletin/family": "<p>printed in 189 bulletins from April 2011 to January 2027</p>",
    "/embed/visa-bulletin": "<p>bulletins published between October 2015 and January 2027</p>",
    "/today": "<p>EB-2, rest of world, in the <b>January 2027</b> bulletin</p>",
    "/consular-posts": "<script>State's update of November 5, 2026</script><p>State&#x27;s update of December 8, 2026</p>",
    "/consular-posts/mumbai": "<p>From the State Department&#x27;s update of December 8, 2026.</p>",
    "/visa-issuances": "<p>consulates issued 26,483 immigrant visas in February 2026</p>",
    "/uscis-receipt-blocks": "<p>in the cases PERM Tracker checked by <!-- -->December 22, 2026.</p>",
    "/uscis-receipt-blocks/IOE09100": "<h2>How receipt numbers that start IOE09100 are moving, December 22, 2026</h2>",
    "/uscis-processing-times": "<p>The dot is USCIS&#x27;s newest posting, December 15, 2026.</p>",
    "/perm-queue": "<p>DOL FLAG queue page: November 30, 2026</p>",
    "/faq": "<p>the cases it decided in the last 30 days, as of November 30, 2026.</p>",
    "/open-data/dol-processing-times.json": '{"readings":[{"permAsOf":"2026-10-31"},{"permAsOf":"2026-11-30"}]}',
    "/immigration-courts": "<p>cases were waiting in the immigration courts on December 1, 2026.</p>",
    "/immigration-judges": "<p>From EOIR&#x27;s case file dated December 1, 2026.</p>",
    "/policy-changes": "<dd>19 final rules in the Federal Register</dd><dd>newest Dec 11 2026</dd><dd>13 proposed rules, 2 open for comment</dd>"
                       "<dd>newest Dec 15 2026</dd><dd>12 notices</dd><dd>newest Dec 18 2026</dd>",
    "/layoffs": "<p>Notices held, to December 21, 2026</p>",
}


def behind(**change: str) -> dict[str, list[str]]:
    pages = {**SITE, **{k.replace("__", "/").replace("_", "-"): v for k, v in change.items()}}
    return behind_on(pages.get)


def behind_on(get) -> dict[str, list[str]]:
    return {k: v for k, v in cs.sources_behind(db, lambda p: get(p, ""), wait=lambda _s: None).items() if v}


check("every copy and page on its source's newest day is in step", behind() == {}, behind())
got = behind(__visa_bulletin="<p>December 2026 visa bulletin</p>", __consular_posts="")
check("a page still on last month's bulletin is named, and one that couldn't be read never passes",
      got == {"the bulletin pages": ["/visa-bulletin says December 2026, not January 2027"], "the consulate pages": ["/consular-posts couldn't be read"]}, got)
BLOCK = "/uscis-receipt-blocks/IOE09100"
WEEK = "in block IOE09100 in the 7 days to December {}, 2026, 18 of them I-485s.</p>"
got = [behind_on({**SITE, BLOCK: f"<p>{said} {WEEK.format(day)}"}.get)
       for said, day in (("USCIS approved at least 61 cases", 22), ("No approvals seen yet", 22), ("USCIS approved at least 61 cases", 21))]
check("a block page that opens on the week's approvals is read by that sentence's day",
      got[:2] == [{}, {}] and got[2] == {"the receipt pages": [f"{BLOCK} says December 21, 2026, not December 22, 2026"]}, got)
got = behind(__today="<p>reworded</p>")
check("the wording alone is checked with no database", cs.wording_missing(SITE.get) == [], cs.wording_missing(SITE.get))
said = cs.wording_missing({**SITE, "/today": "<p>reworded</p>", "/layoffs": ""}.get)
check("a reworded page and an unread one are both named", len(said) == 2 and said[0].startswith("/layoffs couldn't") and said[1].startswith("/today doesn't say its day"), said)
check("a page whose words changed says so instead of passing", got == {"the bulletin pages": ["/today doesn't say its day where this looks for it"]}, got)
for path, stale, name, said in [
    ("/uscis-processing-times", "<p>USCIS&#x27;s newest posting, November 15, 2026</p>", "USCIS's posted times", "November 15, 2026, not December 15, 2026"),
    ("/faq", "<p>decided in the last 30 days, as of October 31, 2026</p>", "DOL's posted times", "October 31, 2026, not November 30, 2026"),
    ("/immigration-judges", "<p>EOIR&#x27;s case file dated November 1, 2026</p>", "the court figures", "November 1, 2026, not December 1, 2026"),
    ("/layoffs", "<p>Notices held, to December 1, 2026</p>", "the layoff page", "December 1, 2026, not December 21, 2026"),
]:
    got = behind_on({**SITE, path: stale}.get)
    check(f"{name}: a page on an older day is named", got == {name: [f"{path} says {said}"]}, got)
got = behind_on({**SITE, "/policy-changes": SITE["/policy-changes"].replace("Dec 18", "Dec 9")}.get)
check("the policy page's older newest notice is named", got == {"the policy page": ["/policy-changes says Dec 9 2026, not Dec 18 2026"]}, got)


class Front:
    """The front door's answers: a page as HTML, an open-data file as JSON."""

    def get(self, path: str) -> dict:
        body, kind = ("{}", "application/json") if path.endswith(".json") else ("<p>hi</p>", "text/html")
        return {"status": 200, "headers": {"content-type": kind}, "body": body.encode(), "ms": 1, "error": None}


got = [cs.page_html(Front(), p) for p in ("/today", "/open-data/dol-processing-times.json")]
check("a page and an open-data file are both read", got == ["<p>hi</p>", "{}"], got)

got = behind_on({**SITE, "/open-data/dol-processing-times.json": '{"readings":[{"permAsOf":"2026-10-31"}]}'}.get)
check("the open-data file short of the newest reading is named", got == {"DOL's posted times": ["/open-data/dol-processing-times.json ends at 2026-10-31, not 2026-11-30"]}, got)
reads = iter(["<p>Notices held, to December 1, 2026</p>"])
got = {k: v for k, v in cs.sources_behind(db, lambda p: next(reads, SITE[p]) if p == "/layoffs" else SITE.get(p, ""), wait=lambda _s: None).items() if v}
check("a page only due a rebuild is read once more, not named", got == {}, got)
db.script(["UPDATE perm_docs SET json = '{\"as_of\":\"2026-11-01\"}' WHERE key = 'eoir_judges'"])
check("the judges' copy behind the courts' file is named", behind() == {"the court figures": ["eoir_judges is from 2026-11-01, not 2026-12-01"]}, behind())
db.script(["UPDATE perm_docs SET json = '{\"as_of\":\"2026-12-01\"}' WHERE key = 'eoir_judges'", "DELETE FROM warn_notices"])
check("a source with nothing stored never passes", behind() == {"the layoff page": ["the database holds no newest day for it"]}, behind())
db.script(["INSERT INTO warn_notices VALUES ('2026-12-21')"])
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
