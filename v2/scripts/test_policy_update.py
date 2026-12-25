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
