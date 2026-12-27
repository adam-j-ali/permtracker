"""What the server sends Convex for policy alerts: only what's new to the record and newly published, never an old
document a source brought in late, never one withdrawn."""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import policy_update as pu  # noqa: E402

NOW = int(dt.datetime(2026, 12, 22, 3, 0, tzinfo=dt.timezone.utc).timestamp() * 1000)  # 10 PM Eastern, December 21
HOUR = 3_600_000


def row(number: str, day: str, *, kind: str = "Rule", status: str | None = "published", held: int = NOW - HOUR) -> list:
    return [number, kind, f"Title {number}", f"https://www.federalregister.gov/d/{number}", day, status, held]


def sent(*rows: list) -> list[str]:
    return [i["documentNumber"] for i in pu.news_items(list(rows), NOW)]


def test_a_new_document_goes_with_its_own_words_and_nothing_else():
    [item] = pu.news_items([row("2026-1", "2026-12-21")], NOW)
    assert item == {"documentNumber": "2026-1", "type": "Rule", "title": "Title 2026-1",
                    "url": "https://www.federalregister.gov/d/2026-1", "day": "2026-12-21"}


def test_an_old_document_first_read_today_is_not_news():
    assert sent(row("old", "2026-11-01"), row("edge", "2026-12-07"), row("past", "2026-12-06")) == ["edge"]


def test_a_filed_document_dated_ahead_is_news_and_a_withdrawn_one_is_not():
    assert sent(row("filed", "2026-12-29", status="public-inspection"), row("gone", "2026-12-23", status="withdrawn")) == ["filed"]


def test_one_marked_off_subject_is_never_sent():
    assert sent(row("cl-1", "2026-12-20", kind="Court filing", status="off-subject"), row("cl-2", "2026-12-20", kind="Court filing", status=None)) == ["cl-2"]


def test_one_held_for_longer_than_the_window_or_missing_a_field_stays_home():
    assert sent(row("held", "2026-12-14", held=NOW - 6 * pu.DAY_MS), row("", "2026-12-21"), row("noday", "")) == []


def test_newest_first_and_stamps_as_the_database_returns_them():
    a, b = row("a", "2026-12-20", held=NOW - 2 * HOUR), row("b", "2026-12-20")
    a[6], b[6] = str(a[6]), str(b[6])  # libSQL returns integers as strings
    assert sent(a, b) == ["b", "a"]


COUNTS = {"2026-09-03": 170_000, "2026-10-05": 165_000, "2026-11-09": 168_500}


def test_a_new_i485_count_goes_with_its_change_and_a_day_nobody_recorded_never_does():
    [item] = pu.count_items({"posted": {"2026-11-09": "2026-12-20", "2026-10-05": "2026-10-26", "2026-12-07": "2026-12-20"}}, COUNTS, "2026-12-21")
    assert item == {"documentNumber": "i485-inventory-2026-11-09", "type": "I-485 inventory", "day": "2026-12-20", "url": pu.COUNT_PAGE,
                    "title": "168,500 employment-based I-485s were pending on November 9, 2026, up from 165,000 on October 5, 2026"}


def test_a_count_whose_file_came_short_is_never_compared():
    posted = {"2026-11-09": "2026-12-20", "2026-10-05": "2026-12-20"}
    titles = [i["title"] for i in pu.count_items({"posted": posted, "short": {"2026-10-05": []}}, COUNTS, "2026-12-21")]
    assert titles == ["168,500 employment-based I-485s were pending on November 9, 2026, down from 170,000 on September 3, 2026",
                      "165,000 employment-based I-485s were pending on October 5, 2026"]


def test_a_count_is_news_for_two_weeks_after_uscis_posted_it():
    def sent_on(today: str) -> int:
        return len(pu.count_items({"posted": {"2026-11-09": "2026-12-01"}}, COUNTS, today))
    assert [sent_on(d) for d in ("2026-11-30", "2026-12-01", "2026-12-15", "2026-12-16")] == [0, 1, 1, 0]
