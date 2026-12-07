"""DOL's Inspector General's press releases into the policy feed (ingest_oig_news.py).

The fixtures are trimmed copies of OIG's own pages, read Dec 7 2026 (federal works): the press release list
(fixtures/policy_news/oig_releases_20261207.html, its 14 newest releases from Dec 3 to Dec 4 2026 plus the July 8
H-1B investigation and a June benefit-fraud case) and the Dec 4 audit release (oig_release_120426.html).
"""
import os
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import ingest_oig_news as oig  # noqa: E402
from ingest_uscis_news import LostStructure  # noqa: E402

FIX = os.path.join(HERE, "fixtures", "policy_news")


def fixture(name: str) -> str:
    return open(os.path.join(FIX, name), encoding="utf-8").read()


LIST = fixture("oig_releases_20261207.html")
AUDIT = fixture("oig_release_120426.html")


def test_the_list_reads_every_release_with_its_kind_day_and_address():
    items = oig.parse_list(LIST)
    assert len(items) == 17
    audit = next(i for i in items if i["id"] == "OIG-Press-Release-120426")
    assert audit["kind"] == "oig"
    assert audit["day"] == "2026-12-04"
    assert audit["title"].startswith("DOL OIG Launches Aggressive Foreign Labor Visa Fraud Audit")
    assert audit["url"] == "https://www.oig.dol.gov/public/Press%20Releases/OIG-Press-Release-120426.htm"
    # The Inspector General's own releases and the investigations' updates are both read.
    assert {i["kind"] for i in items} == {"oig", "iu"}


def test_only_foreign_labor_and_visa_releases_are_kept():
    for title in [
        "DOL OIG Launches Aggressive Foreign Labor Visa Fraud Audit—Targeting H-1B and PERM Applications",
        "U.S. Department of Labor, Office of Inspector General Launches Investigation into H-1B Visa Fraud and Human "
        "Trafficking to Protect American Workers",
        "Five Defendants Charged with Defrauding and Exploiting H-2A Visa Program to Smuggle Aliens into the United States",
        "Inspector General Anthony P. D’Esposito: President Trump Takes Historic Action to Combat Foreign Labor Fraud",
        "No Amount Too Small, No Fraud Too Large—And Counting: $3.1 Million Nigerian Money-Laundering Ring and "
        "Farmworker Visa Scam Busted",
    ]:
        assert oig.keep_release(title), title
    for title in [
        "Nigerian National Sentenced for Role in Cross-Country Unemployment Insurance Fraud Scheme",
        "Justice Department Charges 11 Illegal Aliens Among 15 in $1.4M Benefit Fraud Crackdown in Massachusetts",
        "Former President of Public-Sector Labor Union Chapter Sentenced to 18 Months in Federal Prison for Using Union "
        "Card for Luxury Shopping",
    ]:
        assert not oig.keep_release(title), title


def test_the_summary_is_the_release_opening_without_its_dateline():
    text = oig.release_summary(AUDIT)
    assert text.startswith("This week the U.S. Department of Labor Office of Inspector General (DOL OIG) launched")
    assert "FOR IMMEDIATE RELEASE" not in text
    assert "fairly compete for PERM job vacancies" in text
    # A page that holds no opening paragraph gives no summary rather than the page's chrome.
    assert oig.release_summary("<html><body><p>December 4, 2026</p></body></html>") is None


def test_a_kept_release_becomes_a_policy_row():
    items = [i for i in oig.parse_list(LIST) if i["id"] == "OIG-Press-Release-120426"]
    rows = oig.release_rows(items, {"OIG-Press-Release-120426": oig.release_summary(AUDIT)})
    assert len(rows) == 1
    r = rows[0]
    assert r["document_number"] == "oig-OIG-Press-Release-120426"
    assert r["publication_date"] == "2026-12-04"
    assert r["type"] == oig.TYPE
    assert r["agencies"] == ["Labor Department", "Office of Inspector General"]
    assert r["html_url"].endswith("/OIG-Press-Release-120426.htm")
    assert r["abstract"].startswith("This week")
    assert "H-1B" in r["topics"] or r["topics"]


def test_a_dry_run_reads_the_list_and_only_the_kept_releases_it_doesnt_hold():
    asked = []

    def fetch(url):
        asked.append(url)
        return LIST if url == oig.LIST_URL else AUDIT

    assert oig.run(dry_run=True, fetch=fetch, sleep=lambda s: None) == 0
    kept = [i for i in oig.parse_list(LIST) if oig.keep_release(i["title"])]
    assert asked[0] == oig.LIST_URL
    assert len(asked) == 1 + len(kept)
    assert all("Press%20Releases" in u for u in asked[1:])


def test_a_release_page_that_wont_load_still_gives_its_row_without_a_summary():
    def fetch(url):
        if url == oig.LIST_URL:
            return LIST
        raise TimeoutError("timed out")

    got = oig.read(fetch, sleep=lambda s: None, held=set())
    assert got.status == "ok"
    kept = [i for i in got.items if oig.keep_release(i["title"])]
    rows = oig.release_rows(kept, got.summaries)
    assert len(rows) == len(kept)
    assert all(r["abstract"] is None for r in rows)
    assert "unread" in got.note


def test_a_list_that_reads_as_nothing_is_refused():
    try:
        oig.parse_list("<html><body><p>Site maintenance</p></body></html>")
        raise AssertionError("a list with no releases parsed")
    except LostStructure:
        pass
    got = oig.read(lambda url: "<html><body></body></html>", sleep=lambda s: None, held=set())
    assert got.status == "broken"


def main() -> int:
    """Run every test here (check.sh runs each test file as a script)."""
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    fails = 0
    for name, fn in tests:
        try:
            fn()
            print(f"ok    {name}")
        except Exception:  # noqa: BLE001 - every failure is printed and counted
            fails += 1
            print(f"FAIL  {name}")
            traceback.print_exc()
    print(f"\n{fails} failed of {len(tests)}" if fails else f"\nall {len(tests)} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
