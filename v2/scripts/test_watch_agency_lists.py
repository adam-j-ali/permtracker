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
              test_every_list_says_what_it_knows, test_the_morning_check_names_what_changed_and_a_list_gone_quiet):
        t()
        print(f"ok {t.__name__}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
