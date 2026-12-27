#!/usr/bin/env python3
"""Contract tests for ingest_eoir_hearing_links.py, offline.

The fixture (scripts/fixtures/eoir_hearing_links.html) is EOIR's own directory page as read on Dec 21 2026, cut down to
eight courts and the rows that show how EOIR writes them: a link with no scheme, one over http, a zero-width mark in a
link's words, a dashed access code, a judge code with a missing or doubled bracket, a note after a name, a court with no
link of its own, and the alphabetized directory above, which isn't read. Every link a page could show is held here.

Run: python3 scripts/test_ingest_eoir_hearing_links.py
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_eoir_hearing_links as h  # noqa: E402
from lib_db import query_rows, read_doc, write_doc  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

FAILS: list[str] = []
N = 0
h.log = lambda *_a, **_k: None  # the loader's progress lines; the checks below say what matters

PAGE = (pathlib.Path(__file__).resolve().parent / "fixtures" / "eoir_hearing_links.html").read_text(encoding="utf-8")
SOURCE = "https://www.justice.gov/eoir/find-immigration-court-and-access-internet-based-hearings"
REAL = (h.MIN_COURTS, h.MIN_ROWS)


def check(label: str, got, want) -> None:
    global N
    N += 1
    if got != want:
        FAILS.append(f"{label}: got {got!r}, want {want!r}")


def refuses(label: str, fn, needle: str = "") -> None:
    global N
    N += 1
    try:
        fn()
    except h.Refusal as exc:
        if needle and needle not in str(exc):
            FAILS.append(f"{label}: refused for another reason: {exc}")
        return
    FAILS.append(f"{label}: did not refuse")


def small() -> None:
    """The fixture's eight courts and 23 rows pass the shape check; the real floors are tested on their own."""
    h.MIN_COURTS, h.MIN_ROWS = 1, 1


def court(doc: dict, name: str) -> dict:
    return next(c for c in doc["courts"] if c["name"] == name)


def judge(doc: dict, court_name: str, name: str) -> dict:
    return next(j for j in court(doc, court_name)["judges"] if j["name"] == name)


def test_parse() -> None:
    small()
    doc = h.parse(PAGE)
    check("the dial-in number every telephonic hearing uses", doc["dial_in"], "1-415-527-5035")
    check("EOIR's own updated day", doc["updated"], "2026-12-18")
    check("the courts, in the page's order", [c["name"] for c in doc["courts"]], [
        "Eloy Immigration Court", "Adelanto Immigration Court", "Los Angeles - Van Nuys Boulevard Immigration Court",
        "Orlando Immigration Court", "Atlanta - Ted Turner Drive Immigration Court", "Memphis Immigration Court",
        "Memphis Immigration Court - Louisville", "Fort Worth Immigration Adjudication Center"])
    check("each court's state, from the heading above it", court(doc, "Orlando Immigration Court")["state"], "Florida")
    check("each court's base city codes", {c["name"]: c["codes"] for c in doc["courts"]}, {
        "Eloy Immigration Court": ["ELO"], "Adelanto Immigration Court": ["ADL"],
        "Los Angeles - Van Nuys Boulevard Immigration Court": ["VNS"], "Orlando Immigration Court": ["ORL"],
        "Atlanta - Ted Turner Drive Immigration Court": ["ATD"], "Memphis Immigration Court": ["MEM"],
        "Memphis Immigration Court - Louisville": ["MEM", "LOU"], "Fort Worth Immigration Adjudication Center": ["FTW"]})
    check("every court matched", doc["unmatched"], [])
    check("the court's own EOIR page, made absolute", court(doc, "Atlanta - Ted Turner Drive Immigration Court")["page"],
          "https://www.justice.gov/eoir/atlanta-ted-turner-drive")
    check("a court with no page of its own", court(doc, "Fort Worth Immigration Adjudication Center")["page"], None)
    check("every judge row read, and only the court tables'", doc["rows"], 23)
    names = {j["name"] for c in doc["courts"] for j in c["judges"]}
    check("the alphabetized directory isn't read", "Abbott" in " ".join(names) or "Lucas I." in names, False)
    check("a judge as EOIR prints the name, the code apart",
          judge(doc, "Eloy Immigration Court", "Bradly P. Duvall"),
          {"name": "Bradly P. Duvall", "code": "BYD", "note": None, "link": "https://eoir.webex.com/meet/IJ.Duvall",
           "access_code": "2827 224 8972"})
    check("the supervising judge's title stays", judge(doc, "Eloy Immigration Court", "ACIJ Irene C. Feldman")["code"],
          "ICF")
    check("a name with no code", judge(doc, "Eloy Immigration Court", "Bret Engstrom")["code"], None)
    check("a code with a doubled bracket", judge(doc, "Memphis Immigration Court", "Chance H. Deason")["code"], "DCH")
    check("a note after the name", judge(doc, "Memphis Immigration Court - Louisville", "Kelly Johnson")["note"],
          "Currently detailed as a Temporary Appellate Immigration Judge")
    check("a link with no scheme opens over https", judge(doc, "Orlando Immigration Court", "Thomas C. Allmond")["link"],
          "https://eoir.webex.com/meet/IJ.Allmond")
    check("a link over http opens over https",
          judge(doc, "Los Angeles - Van Nuys Boulevard Immigration Court", "Arlene E. Dorfman")["link"],
          "https://eoir.webex.com/meet/IJ.Dorfman")
    check("the link is where EOIR's own link goes, never its words",
          judge(doc, "Atlanta - Ted Turner Drive Immigration Court", "Kelley Sydnor")["link"],
          "https://eoir.webex.com/meet/IJ.Sydnor")
    check("a dashed access code reads in groups", judge(doc, "Adelanto Immigration Court", "Katie Mullins")["access_code"],
          "2761 794 9030")
    check("nothing dropped", doc["dropped"], [])


def test_links() -> None:
    keep = {
        "https://eoir.webex.com/meet/IJ.Duvall": "https://eoir.webex.com/meet/IJ.Duvall",
        "https://eoir.webex.com/meet/IJ.Duvall/": "https://eoir.webex.com/meet/IJ.Duvall",
        "//eoir.webex.com/meet/IJ.Allmond": "https://eoir.webex.com/meet/IJ.Allmond",
        "http://eoir.webex.com/meet/IJ.Dorfman": "https://eoir.webex.com/meet/IJ.Dorfman",
        " https://EOIR.webex.com/meet/IJ.Sydnor​ ": "https://eoir.webex.com/meet/IJ.Sydnor",
    }
    for href, want in keep.items():
        check(f"kept: {href!r}", h.webex_link(href), want)
    for href in ("https://eoir.webex.com.example.org/meet/IJ.X", "https://example.org/meet/IJ.X",
                 "https://eoir.webex.com/join/IJ.X", "https://eoir.webex.com/meet/IJ.X?redirect=https://example.org",
                 "https://eoir.webex.com/meet/IJ.X#y", "https://someone@eoir.webex.com/meet/IJ.X",
                 "https://eoir.webex.com:8443/meet/IJ.X", "javascript:alert(1)", "mailto:x@eoir.webex.com",
                 "ftp://eoir.webex.com/meet/IJ.X", "https://eoir.webex.com/meet/", "https://eoir.webex.com/meet/a/b",
                 "", None):
        check(f"dropped: {href!r}", h.webex_link(href), None)
    for text, want in (("2827 224 8972", "2827 224 8972"), (" 2821 700 0685​", "2821 700 0685"),
                       ("2761-794-9030", "2761 794 9030"), ("1990 21 4958", "1990 21 4958"), ("", None),
                       ("see the court", None), ("TBD", None), ("12", None)):
        check(f"access code {text!r}", h.access_code(text), want)


def test_bad_rows() -> None:
    small()
    page = PAGE.replace('href="https://eoir.webex.com/meet/IJ.Duvall"', 'href="https://example.org/meet/IJ.Duvall"')
    doc = h.parse(page)
    row = judge(doc, "Eloy Immigration Court", "Bradly P. Duvall")
    check("a link off EOIR's Webex is left out, the phone code kept", (row["link"], row["access_code"]),
          (None, "2827 224 8972"))
    check("...and named", len(doc["dropped"]) == 1 and "example.org" in doc["dropped"][0], True)
    renamed = PAGE.replace(">Orlando Immigration Court<", ">Orlando South Immigration Court<")
    doc = h.parse(renamed)
    check("a court the map doesn't know is stored with no code", court(doc, "Orlando South Immigration Court")["codes"],
          [])
    check("...and named", doc["unmatched"], ["Orlando South Immigration Court"])


def test_refusals() -> None:
    h.MIN_COURTS, h.MIN_ROWS = REAL
    refuses("eight courts are fewer than the directory holds", lambda: h.parse(PAGE), "courts")
    small()
    refuses("no dial-in number", lambda: h.parse(PAGE.replace("dialing 1-415-527-5035", "calling the court")),
            "dial-in")
    refuses("a page whose links are mostly off EOIR's Webex",
            lambda: h.parse(PAGE.replace("eoir.webex.com/meet", "example.org/meet")), "Webex")
    refuses("a page with no court tables", lambda: h.parse("<p>dialing 1-415-527-5035</p>"), "courts")


def test_home_page() -> None:
    home = ('<a href="/eoir/find-immigration-court-and-access-internet-based-hearings">Find an Immigration Court and '
            'Access Internet-Based Hearings</a><a href="/eoir/eoir-immigration-court-listing">Court listing</a>')
    check("the directory's address, from the home page's link", h.directory_url(home), SOURCE)
    refuses("a home page with no such link", lambda: h.directory_url('<a href="/eoir/x">Courts</a>'), "not one")
    two = home + '<a href="/eoir/hearings-online">Access Internet-Based Hearings</a>'
    refuses("two different pages for it", lambda: h.directory_url(two), "not one")
    live = ('<a href="/eoir/find-immigration-court-and-access-internet-based-hearings">Find an Immigration Court</a>'
            '<a href="/eoir/eoir-immigration-court-listing">Find an Immigration Court</a>')
    check("the home page as EOIR prints it on Dec 21 2026: the link named by its address", h.directory_url(live), SOURCE)
    off = '<a href="https://evil.example/eoir">Access Internet-Based Hearings</a>'
    refuses("a link off justice.gov is never fetched or shown", lambda: h.directory_url(off), "off justice.gov")


def test_moved() -> None:
    moved = "https://www.justice.gov/eoir/internet-based-hearings-access-information"
    share = f'<a href="https://twitter.com/intent/tweet?url={moved}">Share</a>'
    link = '<a href="/eoir/internet-based-hearings-access-information">Find an Immigration Court</a>'
    empty = f'<a href="#main-content">Skip to main content</a><a href="{SOURCE}">This page</a>{link}{share}'
    check("an emptied directory page names where it went", h.moved_to(empty, SOURCE), moved)
    check("a page with the rooms on it is read as it is", h.moved_to(PAGE + link, SOURCE), None)
    check("an empty page that names no other", h.moved_to(share, SOURCE), None)
    check("two other pages are never guessed between",
          h.moved_to(empty + '<a href="/eoir/internet-based-hearings-faq">Questions</a>', SOURCE), None)


def last_run(db) -> tuple[str, int, str]:
    status, rows, note = query_rows(db, "SELECT status, rows_written, note FROM ingest_runs ORDER BY id DESC LIMIT 1")[0]
    return str(status), int(rows or 0), str(note)


def test_store() -> None:
    small()
    db = SqliteTurso()
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    code = h.run(PAGE, source=SOURCE, db=db, read_on="2026-12-21", started=0)
    doc = read_doc(db, h.DOC)
    check("a good read exits 0", code, 0)
    check("...stores the day it was read, EOIR's day and the source",
          (doc["read_on"], doc["updated"], doc["source"], doc["dial_in"]),
          ("2026-12-21", "2026-12-18", SOURCE, "1-415-527-5035"))
    check("...every court", len(doc["courts"]), 8)
    check("...and records ok with the rows", last_run(db)[:2], ("ok", 23))
    fresh = query_rows(db, "SELECT as_of, cadence, max_age_days FROM data_freshness WHERE dataset = ?", [h.DATASET])
    check("...and stamps its freshness", [tuple(map(str, r)) for r in fresh], [("2026-12-21", "Daily", "3")])
    renamed = PAGE.replace(">Orlando Immigration Court<", ">Orlando South Immigration Court<")
    check("a court the map doesn't know still stores", h.run(renamed, source=SOURCE, db=db, read_on="2026-12-22",
                                                              started=0), 0)
    status, _rows, note = last_run(db)
    check("...and records partial, naming it", (status, "Orlando South" in note), ("partial", True))
    write_doc(db, h.DOC, {"read_on": "2026-12-20", "courts": []})
    h.MIN_COURTS, h.MIN_ROWS = REAL
    code = h.run(PAGE, source=SOURCE, db=db, read_on="2026-12-23", started=0)
    check("a refused page exits 1", code, 1)
    check("...keeps the last good document", read_doc(db, h.DOC)["read_on"], "2026-12-20")
    check("...and records the failure", last_run(db)[0], "failed")
    small()
    db2 = SqliteTurso()
    db2.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)")
    check("a dry run writes nothing", (h.run(PAGE, source=SOURCE, db=db2, read_on="2026-12-21", started=0,
                                             dry_run=True), read_doc(db2, h.DOC)), (0, None))


def test_map() -> None:
    codes = [c for cs in h.COURT_CODES.values() for c in cs]
    check("every base city code is EOIR's three letters", [c for c in codes if not (len(c) == 3 and c.isupper())], [])
    shared = sorted({c for c in codes if codes.count(c) > 1})
    # Two courts' judges on one page is a wrong link unless the two are one court: Memphis hears Louisville's cases.
    check("no code is two courts', but Memphis and its Louisville hearings", shared, ["MEM"])
    check("no two names read alike", len(h.CODES_BY_NAME), len(h.COURT_CODES))


def main() -> int:
    for test in (test_parse, test_links, test_bad_rows, test_refusals, test_home_page, test_moved, test_store, test_map):
        try:
            test()
        except Exception as exc:  # noqa: BLE001 - a crash is a failure, named, and the other tests still run
            FAILS.append(f"{test.__name__} crashed: {type(exc).__name__}: {exc}"[:300])
        finally:
            h.MIN_COURTS, h.MIN_ROWS = REAL
    for f in FAILS:
        print("FAIL", f)
    print(f"{N - len(FAILS)}/{N} passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
