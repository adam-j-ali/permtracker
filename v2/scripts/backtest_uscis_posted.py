"""An out-of-sample replay of USCIS's posted processing times, as the case pages use them for an I-140 and an I-485.

A case page takes the time USCIS posts today and reads it as "USCIS decided 8 in 10 within this long", counted from the
case's receipt (src/lib/caseStepEstimates.ts). That's a figure about cases already decided. This asks how it did as a
promise to someone who filed on the day it was posted, two ways, each using only what was posted by then:

1. Against USCIS's own later figure. A time of P months posted on day D is scored against what USCIS posted once those P
   months had passed. No reports are involved, but the later figure is about the cases finished in its own last six
   months, not about the cases filed on day D alone. Two simple rivals are scored beside it: the time carried on by its
   own change over the past year ("trend"), and the longest time posted in the past year ("year's longest").
2. Against people who reported their dates (reported_cases): of those whose posted time has fully run out, the share
   decided within it, against the 80% it states. A case with no decision counts as late only when its report is newer
   than its last day; one that's older says nothing and is left out. People whose case is decided report more often, so
   this share reads high.

Read-only: it prints, and writes nothing.

    python3 scripts/backtest_uscis_posted.py
"""

from __future__ import annotations

import bisect
import statistics
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_db import Database, query_dicts  # noqa: E402
from lib_days import today_et  # noqa: E402

#: USCIS's rows the case pages read (src/lib/caseInquiry.ts petitionPostedRow, i485PostedRow).
SERIES = {
    "I-140": {"136A-E11": "EB-1A", "136A-E12": "EB-1B", "136A-E13": "EB-1C", "136A-E21": "EB-2", "136A-NIW": "EB-2 NIW", "136A-E31": "EB-3"},
    "I-485": {"131A": "Employment", "131A-FAM": "Family"},
}
#: Offices that aren't field offices: an I-485's own time is its field office's.
CENTERS = {"CSC", "NSC", "SSC", "VSC", "TSC", "SCD", "NBC", "PSC", "SCOPS"}
DAYS_A_MONTH = 30.4375
#: A later posting stands for the day P runs out only when it came within this many days after it.
NEXT_POSTING_DAYS = 45
METHODS = ("posted", "trend", "year's longest")


def after_months(d: date, months: float) -> date:
    return d + timedelta(days=round(months * DAYS_A_MONTH))


def value_on(series: list[tuple[date, float]], day: date, within: int | None = None) -> float | None:
    """The figure posted last on or before `day`; with `within`, the first posted on or after it, at most that late."""
    days = [d for d, _ in series]
    if within is None:
        i = bisect.bisect_right(days, day) - 1
        return series[i][1] if i >= 0 else None
    i = bisect.bisect_left(days, day)
    return series[i][1] if i < len(days) and (days[i] - day).days <= within else None


def predict(series: list[tuple[date, float]], at: int, method: str) -> float | None:
    """The months a method would have said on posting `at`, from that posting and earlier ones only."""
    day, now = series[at]
    if method == "posted":
        return now
    past = [v for d, v in series[: at + 1] if (day - d).days <= 366]
    if method == "year's longest":
        return max(past)
    year_ago = value_on(series[: at + 1], day - timedelta(days=365))
    return None if year_ago is None else max(0.5, now + (now - year_ago))


def replay(series: list[tuple[date, float]], method: str) -> list[tuple[date, float, float]]:
    """(posting day, predicted months, the months USCIS posted once they'd run out), for every posting old enough. The
    later figure is read at the end of the time POSTED, so every method is scored on the same days."""
    out = []
    for i, (day, now) in enumerate(series):
        said = predict(series, i, method)
        later = value_on(series, after_months(day, now), NEXT_POSTING_DAYS)
        if said is not None and later is not None:
            out.append((day, said, later))
    return out


def category_series(rows: list[dict], form: str) -> dict[str, list[tuple[date, float]]]:
    """Each category's middle office, posting by posting: USCIS moved both forms from offices to one line in 2025."""
    by: dict[tuple[str, date], list[float]] = defaultdict(list)
    for r in rows:
        if r["form"] == form and r["subtype"] in SERIES[form] and (form == "I-140" or r["office"] not in CENTERS):
            by[(r["subtype"], date.fromisoformat(r["published"]))].append(float(r["posted"]))
    out: dict[str, list[tuple[date, float]]] = defaultdict(list)
    for (sub, day), vals in sorted(by.items(), key=lambda kv: kv[0][1]):
        out[SERIES[form][sub]].append((day, statistics.median(vals)))
    return out


def judge(case: dict, months: float, today: date) -> bool | None:
    """Whether a reported case was decided within the time posted when it was filed; None when it can't say."""
    due = after_months(case["filed"], months)
    if due > today:
        return None  # judged early, a cohort is judged on its fast cases
    if case["decided"]:
        return case["decided"] <= due
    return False if case["as_of"] and case["as_of"] > due else None


def day_or_none(v: object) -> date | None:
    try:
        return date.fromisoformat(str(v)) if v and len(str(v)) == 10 else None
    except ValueError:
        return None


def reported(db, form: str) -> dict[str, list[dict]]:
    receipt, decided = ("i140_receipt", "i140_decided") if form == "I-140" else ("i485_receipt", "i485_decided")
    # Column names are this function's own. An I-140 with premium processing isn't on the posted time.
    sql = f"SELECT category, premium, as_of, {receipt} AS filed, {decided} AS decided FROM reported_cases WHERE {receipt} >= '2022-03-14'"  # nosemgrep
    out: dict[str, list[dict]] = defaultdict(list)
    for r in query_dicts(db, sql):
        cat = r["category"] or ""
        if form == "I-140":
            # A premium that isn't said is kept apart: most reported I-140s have it.
            group = f"{cat}, said not premium" if r["premium"] == "none" else f"{cat}, premium not said" if not r["premium"] else ""
        else:
            group = "Family" if cat == "Family" else "Employment" if cat.startswith("EB-") else ""
        filed = day_or_none(r["filed"])
        if group and cat and filed:
            out[group].append({"filed": filed, "decided": day_or_none(r["decided"]), "as_of": day_or_none(r["as_of"])})
    return out


def main() -> int:
    db = Database()
    today = today_et()
    rows = query_dicts(db, "SELECT form, subtype, office, published, posted FROM uscis_posted_times "
                           "WHERE form IN ('I-140', 'I-485') AND posted IS NOT NULL")
    for form in SERIES:
        series = category_series(rows, form)
        print(f"\n{form}: USCIS's posted time against what it posted once that time had run out")
        for cat, s in series.items():
            for m in METHODS:
                got = replay(s, m)
                if not got:
                    print(f"  {cat:<11} nothing old enough to score")
                    break
                miss = [later - said for _, said, later in got]
                span = (got[-1][0] - got[0][0]).days / DAYS_A_MONTH / statistics.median(v for _, v, _ in got)
                print(f"  {cat:<11} {m:<15} {len(got):>3} postings, about {max(1, round(span) + 1)} separate stretches ({got[0][0]} to {got[-1][0]}); "
                      f"typical miss {statistics.median(abs(x) for x in miss):4.1f} months, "
                      f"middle {statistics.median(miss):+5.1f}, later figure longer {sum(x > 0 for x in miss) / len(miss):4.0%}"
                      + (f"; posted on the same ones {statistics.median(abs(l - s_) for d, s_, l in replay(s, 'posted') if d in {g[0] for g in got}):.1f}" if m == "trend" else ""))
        print(f"{form}: people who reported their dates, decided within the time posted when they filed (USCIS states 80%)")
        for group, cases in sorted(reported(db, form).items()):
            s = series.get(group.split(",")[0]) or []
            by_year: dict[int, list[bool]] = defaultdict(list)
            for c in cases:
                p = value_on(s, c["filed"])
                ok = judge(c, p, today) if p is not None else None
                if ok is not None:
                    by_year[c["filed"].year].append(ok)
            total = [x for v in by_year.values() for x in v]
            if total:
                years = ", ".join(f"{y}: {sum(v) / len(v):.0%} of {len(v)}" for y, v in sorted(by_year.items()))
                print(f"  {group:<30} {sum(total) / len(total):4.0%} of {len(total):>4}   by filing year {years}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
