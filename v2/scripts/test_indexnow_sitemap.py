"""indexnow_sitemap.py: the sitemap's new and re-dated pages, told to IndexNow once a day, so a page no deploy or sweep
named still reaches Bing (Bing's "recently published pages not submitted via IndexNow", Dec 1 2026)."""
from __future__ import annotations

import json
import pathlib
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import indexnow_sitemap as S  # noqa: E402

INDEX = """<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://permtracker.app/sitemap/pages.xml</loc></sitemap>
  <sitemap><loc>https://permtracker.app/sitemap/employers.xml</loc></sitemap>
</sitemapindex>"""
PAGES = """<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://permtracker.app/</loc><lastmod>2026-12-01T05:00:00.000Z</lastmod></url>
  <url><loc>https://permtracker.app/perm-queue</loc><lastmod>2026-12-02</lastmod></url>
  <url><loc>https://elsewhere.example/x</loc><lastmod>2026-12-02</lastmod></url>
</urlset>"""
EMPLOYERS = """<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://permtracker.app/perm-employers/acme</loc><lastmod>2026-11-20</lastmod></url>
  <url><loc>https://permtracker.app/perm-employers/new-co</loc></url>
</urlset>"""


def test_reads_every_child_sitemap_as_paths_and_days_on_this_site_only():
    assert S.child_sitemaps(INDEX) == ["/sitemap/pages.xml", "/sitemap/employers.xml"]
    assert S.pages(PAGES) == {"/": "2026-12-01", "/perm-queue": "2026-12-02"}
    # A page with no date still counts: it's new the first time it's seen.
    assert S.pages(EMPLOYERS) == {"/perm-employers/acme": "2026-11-20", "/perm-employers/new-co": ""}


def test_new_pages_go_before_redated_ones_and_nothing_else_goes():
    before = {"/": "2026-12-01", "/perm-queue": "2026-11-30", "/perm-employers/acme": "2026-11-20"}
    now = {"/": "2026-12-01", "/perm-queue": "2026-12-02", "/perm-employers/acme": "2026-11-20", "/after-perm": "2026-12-01"}
    # The new page leads though its date is older: re-dated pages alone can fill a run's share.
    assert S.changed(before, now) == ["/after-perm", "/perm-queue"]


def test_the_first_run_records_a_baseline_and_sends_nothing():
    with tempfile.TemporaryDirectory() as d:
        state = pathlib.Path(d) / "sitemap.json"
        sent: list[list[str]] = []
        code = S.main(fetch=_site(), submit=lambda paths: sent.append(paths) or set(paths), state_path=state)
        assert code == 0
        assert sent == []
        assert json.loads(state.read_text())["/perm-queue"] == "2026-12-02"


def test_a_later_run_sends_the_changes_and_keeps_unsent_ones_for_tomorrow():
    with tempfile.TemporaryDirectory() as d:
        state = pathlib.Path(d) / "sitemap.json"
        state.write_text(json.dumps({"/": "2026-12-01", "/perm-queue": "2026-11-30", "/perm-employers/acme": "2026-11-20"}))
        sent: list[list[str]] = []

        # The sender tells one of the two (the other over its daily cap, say).
        def submit(paths: list[str]) -> set[str]:
            sent.append(paths)
            return {"/perm-queue"}

        assert S.main(fetch=_site(), submit=submit, state_path=state) == 0
        assert sent == [["/perm-employers/new-co", "/perm-queue"]]
        kept = json.loads(state.read_text())
        assert kept["/perm-queue"] == "2026-12-02"
        # Not told today: left as it was, so tomorrow's run names it again.
        assert "/perm-employers/new-co" not in kept


def test_caps_a_run_at_its_share_of_the_daily_budget_newest_first():
    before = {f"/p{i}": "2026-11-01" for i in range(S.RUN_MAX + 10)}
    now = {p: "2026-12-02" if i < 5 else "2026-12-01" for i, p in enumerate(before)}
    got = S.changed(before, now)[: S.RUN_MAX]
    assert len(got) == S.RUN_MAX
    assert got[:5] == ["/p0", "/p1", "/p2", "/p3", "/p4"]


def test_pages_past_the_runs_share_are_kept_for_the_next_run():
    with tempfile.TemporaryDirectory() as d:
        state = pathlib.Path(d) / "sitemap.json"
        state.write_text(json.dumps({"/": "2026-11-01", "/perm-queue": "2026-11-01", "/perm-employers/acme": "2026-11-01"}))
        keep = S.RUN_MAX
        S.RUN_MAX = 1
        try:
            S.main(fetch=_site(), submit=lambda paths: set(paths), state_path=state)
        finally:
            S.RUN_MAX = keep
        kept = json.loads(state.read_text())
        # Only the new page went; the re-dated ones keep their old dates, so the next run names them again.
        assert "/perm-employers/new-co" in kept
        assert kept["/perm-queue"] == "2026-11-01"
        assert kept["/"] == "2026-11-01"
        assert kept["/perm-employers/acme"] == "2026-11-01"
        # And a new page left over stays out, so it's still new tomorrow.
        state.write_text(json.dumps({"/": "2026-11-01"}))
        S.RUN_MAX = 1
        try:
            S.main(fetch=_site(), submit=lambda paths: set(paths), state_path=state)
        finally:
            S.RUN_MAX = keep
        assert len([p for p in json.loads(state.read_text()) if p != "/"]) == 1


def test_an_unreadable_sitemap_sends_nothing_and_keeps_the_state():
    with tempfile.TemporaryDirectory() as d:
        state = pathlib.Path(d) / "sitemap.json"
        state.write_text(json.dumps({"/": "2026-12-01"}))

        def broken(path: str) -> str:
            raise OSError("refused")

        assert S.main(fetch=broken, submit=lambda paths: set(paths), state_path=state) == 0
        assert json.loads(state.read_text()) == {"/": "2026-12-01"}


def _site():
    files = {"/sitemap.xml": INDEX, "/sitemap/pages.xml": PAGES, "/sitemap/employers.xml": EMPLOYERS}
    return lambda path: files[path]


if __name__ == "__main__":
    fails = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"ok   {name}")
            except Exception as exc:  # noqa: BLE001
                fails += 1
                print(f"FAIL {name}: {exc!r}")
    print(f"{fails} failed")
    sys.exit(1 if fails else 0)
