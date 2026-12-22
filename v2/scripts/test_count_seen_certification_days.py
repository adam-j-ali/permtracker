"""The count's sorting: DOL's file decides first, then the day the sweep first saw the certification."""
from count_seen_certification_days import tally


def test_each_day_is_sorted_once():
    saved = [("G-1", "2026-10-01"), ("G-2", "2026-10-05"), ("G-3", "2026-12-02"), ("G-4", "2026-10-09"), ("G-5", "2026-12-03")]
    dol = {"G-1": "2026-10-01", "G-2": "2026-10-02", "G-4": "2026-10-08"}
    seen = {"G-1": "2026-10-01", "G-2": "2026-10-05", "G-3": "2026-12-02"}
    assert tally(saved, dol, seen) == {"withDay": 5, "matchesDol": 1, "seenNotDol": 1, "seenDolUnknown": 1, "otherNotDol": 1, "otherDolUnknown": 1}


if __name__ == "__main__":
    test_each_day_is_sorted_once()
    print("ok")
