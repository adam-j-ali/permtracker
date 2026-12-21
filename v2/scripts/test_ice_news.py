"""ICE's news releases into the policy feed (ingest_ice_news.py).

The fixtures are ICE's own feeds as read Dec 21 2026 (federal works): its headline feed trimmed to six of its 25
releases, each naming no private person (fixtures/policy_news/ice_headlines_20261221.xml), and its SEVP category feed
whole (ice_sevp_20261221.xml).
"""
import os
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import ingest_ice_news as ice  # noqa: E402

FIX = os.path.join(HERE, "fixtures", "policy_news")
HEADLINES = open(os.path.join(FIX, "ice_headlines_20261221.xml"), encoding="utf-8").read()
SEVP = open(os.path.join(FIX, "ice_sevp_20261221.xml"), encoding="utf-8").read()
STEM_OPT = "https://www.ice.gov/news/releases/hsi-interagency-partners-conduct-stem-opt-compliance-operation-national-capital"


def test_a_release_on_students_is_kept_and_an_ordinary_arrest_is_not():
    assert ice.keep_release(
        "HSI, interagency partners conduct STEM OPT compliance operation in National Capital Region",
        "Homeland Security Investigations, in coordination with HSI's Student and Exchange Visitor Program, ... "
        "conducted a coordinated compliance operation involving employers participating in the Science, Technology, "
        "Engineering and Mathematics Optional Practical Training program.")
    assert not ice.keep_release(
        "ICE, law enforcement partners arrest dozens in Indiana during targeted enforcement operation",
        "ICE and its local law enforcement partners arrested 34 illegal aliens during a targeted enforcement operation "
        "in Hamilton County, Indiana, Nov. 30.")
    # A title naming asylum that reports one person's case is an arrest report too.
    assert not ice.keep_release("Cameroonian citizen believed to be living in Canada is wanted for elder fraud, money "
                                "laundering abusing the asylum system")


def test_the_feed_reads_each_release_and_keeps_its_first_sentence():
    items = ice.parse_feed(HEADLINES)
    assert len(items) == 6
    stem = next(i for i in items if i["url"] == STEM_OPT)
    assert stem["day"] == "2026-12-18"
    rows = ice.release_rows(items)
    assert [r["html_url"] for r in rows] == [STEM_OPT]
    r = rows[0]
    assert r["document_number"] == "ice-hsi-interagency-partners-conduct-stem-opt-compliance-operation-national-capital"
    assert r["type"] == ice.TYPE and r["publication_date"] == "2026-12-18"
    assert r["abstract"].startswith("Homeland Security Investigations, in coordination with HSI's Student")
    assert r["abstract"].endswith("Optional Practical Training program.")
    # A summary of two sentences gives its first, and "Nov. 12" doesn't end one.
    nicaragua = next(i for i in items if "nicaragua" in i["url"])
    assert ice.first_sentence(nicaragua["summary"]) == (
        "ICE removed more than a hundred illegal aliens to Nicaragua Nov. 12 as part of its sweeping mass deportation "
        "campaign.")


def test_both_feeds_are_read_once_each_and_a_release_in_both_is_one_row():
    asked = []

    def fetch(url):
        asked.append(url)
        return HEADLINES if url == ice.HEADLINES_URL else SEVP

    got = ice.read(fetch, sleep=lambda s: None)
    assert asked == [ice.HEADLINES_URL, ice.SEVP_URL]
    assert got.status == "ok" and got.newest == "2026-12-18"
    rows = ice.release_rows(got.items)
    assert len(rows) == 6  # the STEM OPT release, in both feeds, and SEVP's five older ones
    assert len({r["document_number"] for r in rows}) == 6
    # A challenge page in place of the feed writes nothing.
    assert ice.read(lambda url: "<html><body>Just a moment...</body></html>", sleep=lambda s: None).status == "broken"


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
