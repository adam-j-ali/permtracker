"""The daily read of the agencies' own lists (scripts/watch_agency_lists.py): what it finds, and what it never says.

Run: python3 scripts/test_watch_agency_lists.py
"""
import contextlib
import io
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_ingest_health as health  # noqa: E402
import ingest_uscis_quarterly as q  # noqa: E402
import watch_agency_lists as w  # noqa: E402
from lib_days import today_et  # noqa: E402

LISTS = json.loads(w.CONFIG.read_text())["lists"]
FORMS = next(e for e in LISTS if e["id"] == "uscis-forms")
SMALL = {**FORMS, "atLeast": 2, "known": {"I-90": "read", "I-485": "read"}}


def page(*forms: str) -> bytes:
    return "".join(f'<a href="/x" class="link link--form-title">{f} | A form&#039;s name</a>' for f in forms).encode()


def test_a_new_form_and_a_gone_one_are_named() -> None:
    out, failed = w.read_all([SMALL], {}, "2026-12-29", read=lambda _: page("I-90", "I-90", "I-999"))
    assert not failed
    assert out["uscis-forms"]["added"] == ["I-999"] and out["uscis-forms"]["gone"] == ["I-485"]
    assert w.said(out["uscis-forms"]) == "2 USCIS forms, new: I-999, gone: I-485"


def test_a_page_that_lost_its_list_keeps_the_last_reading() -> None:
    """An empty or changed page must never read as "every form is gone"."""
    held = {"uscis-forms": {"agency": "USCIS", "what": "form", "listed": 106, "added": [], "gone": []}}
    out, failed = w.read_all([SMALL], held, "2026-12-29", read=lambda _: b"<html>Just a moment</html>")
    assert out == held and len(failed) == 1


def test_a_refused_page_does_not_stop_the_next_one() -> None:
    def read(url: str) -> bytes:
        if url == "a":
            raise OSError("403")
        return page("I-90", "I-485")

    out, failed = w.read_all([{**SMALL, "id": "one", "page": "a"}, {**SMALL, "page": "b"}], {}, "2026-12-29", read=read,
                             pause=lambda _: None)
    assert list(out) == ["uscis-forms"] and len(failed) == 1


def test_a_dated_file_is_the_same_report_next_quarter() -> None:
    entry = {**SMALL, "find": r"files/([a-z0-9_]+)\.xlsx", "strip": r"_fy\d{4}_q\d$", "atLeast": 1}
    assert w.names_on("files/n400_fy2026_q4.xlsx files/n400_fy2027_q1.xlsx", entry) == ["n400"]


def test_next_quarters_file_is_no_new_report_on_any_page() -> None:
    """Each list's own find, fold and names on real file names and link words, a year on."""
    def href(path: str, words: str = "x") -> str:
        return f'<a href="{path}">{words}</a>'

    cases = {
        "uscis-data": ("i140_rec_by_class_country_fy2027_q1_v1.xlsx\nN400_performancedata_fy2027qtr2.pdf\n"
                       "appropriation_requirement_march%202027_v1.0.csv", ["i140 country and state tables",
                       "n400 performancedata", "appropriation requirement"]),
        "uscis-reports": (href("/sites/default/files/document/x.pdf", "FY 2027 Annual Report H-1B Petitions"),
                          ["annual report h1b petitions"]),
        "dol-performance": (href("https://www.dol.gov/media/PERM_Disclosure_Data_FY2027_Q1.xlsx")
                            + href("/sites/dolgov/files/x/H-2B_Appendix_A_FY2027_Q1.xlsx")
                            + href("/sites/dolgov/files/x/LCA_Selected_Statistics_FY2027_Q1.pdf"),
                            ["h2b appendix a", "lca selected statistics", "perm"]),
        "dol-news": (href("/sites/dolgov/files/x/FY27_JanPeak_PublicFacingReport.xlsx"), ["H-2B assignment group list"]),
        "flag-times": ("<caption><strong>PERM Processing Times</strong> <em>(as of 1/31/2027)</em></caption>"
                       "<caption><em><strong>Applications Received for Requested Date of Need from April 1, 2027"
                       "</strong></em></caption>",
                       ["Applications Received for Requested Date of Need", "PERM Processing Times"]),
        "eoir-statistics": (href("/eoir/media/1/dl?inline", "FY 2027 <span>Decision Outcomes</span>"),
                            ["decision outcomes"]),
        "ohss": (href("/system/files/2027-01/2027_0116_ohss_immigration-enforcement-and-legal-processes-tables-"
                      "november-2026.xlsx"), ["immigration enforcement and legal processes tables"]),
        "cbp": (href("/newsroom/stats/custody-and-transfer-statistics-fy2027"), ["custody-and-transfer-statistics"]),
        "ice": (href("https://www.ice.gov/doclib/detention/FY27_detentionStats01202027.xlsx"), ["detentionstats"]),
        "refugee-reports": (href("/documents/Refugee Admissions Report as of November 30, 2027.xlsx"), ["refugee admissions report"]),
    }
    for e in LISTS:
        if e["id"] in cases:
            text, names = cases[e["id"]]
            assert w.names_on(text, {**e, "atLeast": 1}) == sorted(names), e["id"]
    assert set(cases) == {e["id"] for e in LISTS} - {"uscis-forms", "dol-forms", "eoir-forms"}


def test_a_walked_list_takes_another_jobs_names_and_pages_read_as_one() -> None:
    walked = {**SMALL, "walk": "names_doc", "find": "([^\n]+)"}
    out, failed = w.read_all([walked], {}, "2026-12-30", walks=lambda _: {"readOn": "2026-12-29", "names": ["I-90", "I-485"]})
    assert not failed and out["uscis-forms"]["readOn"] == "2026-12-29" and out["uscis-forms"]["added"] == []
    assert w.read_all([walked], {}, "2026-12-30")[1], "a walk not yet held is a list not read"
    paged = {**SMALL, "page": "a", "pages": ["b"]}
    out, _ = w.read_all([paged], {}, "2026-12-30", read=lambda url: page({"a": "I-90", "b": "I-999"}[url]),
                        pause=lambda _: None)
    assert out["uscis-forms"]["listed"] == 2


def test_the_data_page_walk_keeps_every_document() -> None:
    html = ('<a href="/sites/default/files/document/data/a_fy2027_q1.xlsx">x</a>'
            '<a href="/sites/default/files/document/reports/A%20Report.pdf">y</a><a href="/sites/other/nav.pdf">z</a>')
    got = q.read_listing(lambda _: html.encode())
    assert got.documents == ["A%20Report.pdf", "a_fy2027_q1.xlsx"]


def test_every_list_says_what_it_knows() -> None:
    for e in LISTS:
        assert len(w.known_names(e)) >= e["atLeast"], e["id"]


def test_the_morning_check_names_what_changed_and_a_list_gone_quiet() -> None:
    def morning(**changed) -> str:
        r = {"agency": "USCIS", "page": "p", "listed": 106, "readOn": today_et().isoformat(), "added": [], "gone": [], **changed}
        real, out = health.query_rows, io.StringIO()
        health.query_rows = lambda *_: [[json.dumps({"uscis-forms": r})]]
        try:
            with contextlib.redirect_stdout(out):
                assert health.check_agency_lists(None) == 0
        finally:
            health.query_rows = real
        return out.getvalue()

    assert "::warning::" not in morning() and "  ok" in morning()
    assert "new: I-999" in morning(added=["I-999"]) and "::warning::" in morning(added=["I-999"])
    assert "not read since 2026-12-01" in morning(readOn="2026-12-01")


def main() -> int:
    for t in (test_a_new_form_and_a_gone_one_are_named, test_a_page_that_lost_its_list_keeps_the_last_reading,
              test_a_refused_page_does_not_stop_the_next_one, test_a_dated_file_is_the_same_report_next_quarter,
              test_next_quarters_file_is_no_new_report_on_any_page, test_a_walked_list_takes_another_jobs_names_and_pages_read_as_one,
              test_the_data_page_walk_keeps_every_document, test_every_list_says_what_it_knows, test_the_morning_check_names_what_changed_and_a_list_gone_quiet):
        t()
        print(f"ok {t.__name__}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
