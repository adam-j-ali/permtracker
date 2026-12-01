#!/usr/bin/env python3
"""Our figures against the agency's own (lib_figure_scores.py, D11, Batch 4, Nov 25 2026).

The pending case uses the real Sep 30 2026 figures: DOL's sheet says 90,121 applications remaining, and our census
that day held 92,931 open cases (v2/docs/notes/data.md). The receipts case uses USCIS's real September 2026 report and
the sample's real September 2026 counts (R4-USCIS step 1, Dec 1 2026).

    python3 scripts/test_figure_scores.py
"""
from __future__ import annotations

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_figure_scores import (  # noqa: E402
    DAYS_TOLERANCE,
    PWD_SCORABLE_FROM,
    RECEIPT_FORMS,
    RECEIPT_SCOPE,
    analyst_review_scores,
    pending_scores,
    pwd_pending_scores,
    receipt_month_scores,
)
from lib_wilson import wilson_interval  # noqa: E402

fails: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


SHEET = {"asOf": "2026-09-30", "remaining": 90121}
CENSUS_SEP30 = [("ANALYST REVIEW", 86374), ("RECONSIDERATION APPEALS", 2677), ("APPLICATION ON HOLD", 2071),
                ("BALCA APPEALS", 891), ("RFI ISSUED", 793), ("NORD ISSUED", 115), ("REQUEST FOR REVIEW", 6),
                ("SUPERVISED RECRUITMENT", 3), ("PENDING AUDIT RESPONSE", 1)]


def test_pending_two_ways():
    scores, skipped = pending_scores(SHEET, CENSUS_SEP30, source="DOL sheet", read_on="2026-11-25")
    check(skipped == [] and len(scores) == 2, "two scores for the census, nothing skipped")
    every, scoped = scores
    check((every.ours, every.theirs, every.gap) == (92931, 90121, 2810), "every open case: 92,931 against 90,121, 2,810 over")
    check(every.gap_pct == 3.12 and not every.within, "every open case: 3.12% over, outside the 1% tolerance")
    check((scoped.ours, scoped.gap) == (89969, -152), "DOL's apparent scope: 89,969, 152 under")
    check(scoped.gap_pct == -0.17 and scoped.within, "DOL's apparent scope: 0.17% under, inside the tolerance")
    check(every.tolerance == 901, "the tolerance is 1% of DOL's count, 901 cases")
    check("inference" in scoped.note, "the scoped score says its mapping is an inference")


def test_no_census_scores_nothing():
    scores, skipped = pending_scores(SHEET, [], source="DOL sheet", read_on=None)
    check(scores == [] and skipped and "no census" in skipped[0], "no census that day: no score, never a zero, and why")


READING = {"permAsOf": "2026-10-31", "permAverageDays": [
    {"determination": "Analyst Review", "period": "Last 30 Days", "calendarDays": 300},
    {"determination": "Analyst Review", "period": "Last 90 Days", "calendarDays": 315},
    {"determination": "Analyst Review", "period": "Last 180 Days", "calendarDays": 360},
]}


def test_analyst_review_windows():
    decisions = [("2025-12-01", "2026-10-15"), ("2025-12-20", "2026-10-20"), ("2026-01-05", "2026-10-31"),
                 ("2025-11-01", "2026-09-30"), ("2025-10-01", "2026-10-01")]  # the last two fall outside (Oct 1, Oct 31]
    scores, skipped = analyst_review_scores(READING, decisions, history_from="2026-08-29", source="DOL page",
                                            read_on="2026-11-02")
    check([s.figure for s in scores] == ["perm.analyst_review_mean_30d"], "only the 30-day window scores")
    waits = [318, 304, 299]
    check(scores[0].ours == round(sum(waits) / 3, 1) and scores[0].theirs == 300,
          "the mean over the window's decisions, the 30 days after Oct 1 (a decision on Oct 1 itself is the 31st day)")
    check(scores[0].tolerance == DAYS_TOLERANCE and not scores[0].within, "307 against 300 is outside 3 days")
    check(len(skipped) == 2 and all("before our history" in s for s in skipped),
          "the 90- and 180-day windows start before our history, and say so")


def test_analyst_review_edges():
    s, k = analyst_review_scores({"permAsOf": "2026-10-31", "permAverageDays": [
        {"determination": "Analyst Review", "period": "Last 30 Days", "calendarDays": 300}]}, [],
        history_from="2026-08-29", source="x", read_on=None)
    check(s == [] and "no decisions" in k[0], "a window with none of our decisions scores nothing")
    s, k = analyst_review_scores({"permAverageDays": []}, [], history_from="2026-08-29", source="x", read_on=None)
    check(s == [] and "no as-of day" in k[0], "a reading without its day scores nothing")
    s, k = analyst_review_scores({"permAsOf": "2026-10-31", "permAverageDays": [
        {"determination": "Analyst Review", "period": "Past month", "calendarDays": 300}]}, [],
        history_from="2026-08-29", source="x", read_on=None)
    check(s == [] and "can't read" in k[0], "a period in other words is named, never guessed")


# DOL's PERM wage requests remaining by receipt month on Oct 31 2026, and ours rebuilt for that day (notes/data.md).
PWD_OCT31 = {"pwdAsOf": "2026-10-31", "pwdPermBacklog": [
    {"receiptMonth": "2026-05", "remainingRequests": 12}, {"receiptMonth": "2026-06", "remainingRequests": 30},
    {"receiptMonth": "2026-07", "remainingRequests": 1346}, {"receiptMonth": "2026-08", "remainingRequests": 14925},
    {"receiptMonth": "2026-09", "remainingRequests": 14400}, {"receiptMonth": "2026-10", "remainingRequests": 13179}]}
OURS_OCT31 = {"2026-05": 15, "2026-06": 41, "2026-07": 4098, "2026-08": 15005, "2026-09": 14428, "2026-10": 13311}


def test_pwd_pending_waits_for_a_month_end_after_the_fix():
    scores, skipped = pwd_pending_scores(PWD_OCT31, OURS_OCT31, source="DOL page", read_on="2026-11-02")
    check(scores == [], "Oct 31's table scores nothing: our check's older requests lagged before Nov 23")
    check(len(skipped) == 1 and PWD_SCORABLE_FROM in skipped[0], "and the run says why, naming the first scorable day")


def test_pwd_pending_by_month():
    reading = dict(PWD_OCT31, pwdAsOf=PWD_SCORABLE_FROM)
    scores, skipped = pwd_pending_scores(reading, OURS_OCT31, source="DOL page", read_on="2026-12-03")
    by = {s.scope: s for s in scores}
    check(skipped == [] and len(scores) == 7, "one score per receipt month DOL lists, and their total")
    aug = by["received 2026-08"]
    check((aug.ours, aug.theirs, aug.gap, aug.figure) == (15005, 14925, 80, "pwd.pending_perm"),
          "August: 15,005 against 14,925, 80 over")
    check(aug.within and aug.tolerance == 149, "August inside 1% of DOL's count (149 requests)")
    may = by["received 2026-05"]
    check(may.tolerance == 10 and may.within, "a month DOL counts in dozens gets the 10-request floor: May, 3 over")
    check(not by["received 2026-07"].within, "July's 4,098 against 1,346 is outside")
    total = by["every receipt month DOL lists"]
    check((total.ours, total.theirs) == (46898, 43892), "the total: 46,898 against 43,892")
    no_month = pwd_pending_scores(dict(reading, pwdPermBacklog=[{"receiptMonth": "2026-11", "remainingRequests": 9}]),
                                  {}, source="DOL page", read_on="2026-12-03")[0]
    check([s.ours for s in no_month] == [0, 0], "a month we hold no open request for counts 0, never missing")


def test_pwd_pending_missing_table():
    scores, skipped = pwd_pending_scores({"pwdAsOf": "2026-12-31"}, OURS_OCT31, source="x", read_on=None)
    check(scores == [] and "table" in skipped[0], "a reading without DOL's table scores nothing and says so")
    scores, skipped = pwd_pending_scores({}, OURS_OCT31, source="x", read_on=None)
    check(scores == [] and "as-of" in skipped[0], "a reading without its as-of day scores nothing and says so")


# USCIS's monthly report to Congress for September 2026 as stored in uscis_monthly_forms (read Dec 1 2026): the I-485
# by basis, then the other five forms.
SEP_FILE = "appropriation_requirement_september_2026_v1.csv"
USCIS_SEP = [{"month": "2026-09", "form": f, "received": n, "source": SEP_FILE} for f, n in (
    ("I-485", 6391), ("I-485", 1149), ("I-485", 17190), ("I-485", 40845), ("I-485", 5647), ("I-485", 2464),
    ("I-765", 137669), ("I-130", 65887), ("I-360", 6970), ("I-751", 13073), ("N-400", 52297))]


def cell(groups: dict[str, float], drawn: int = 0, rest_share: float | None = None) -> dict:
    """A form's row in the sample's month figures, as the export writes it (only the fields the score reads)."""
    return {"counted": round(sum(groups.values())), "drawn_cases": drawn, "rest_share": rest_share,
            "groups": {g: {"estimated": n} for g, n in groups.items()}}


# The sample's September 2026: every online (IOE09) number in the month's range read, nothing drawn (its export of
# Dec 1 2026, nine forms of the month's many; the score shares out the set-aside cases over these nine).
SAMPLE_SEP = {"_skipped": 1839, "_draws": 0, "_walked_share": 1.0, "_whole": 1,
              "I-485": cell({"waiting": 30561.0, "approved": 20000.0}), "I-765": cell({"waiting": 55310.0}),
              "I-130": cell({"waiting": 36980.0}), "I-751": cell({"waiting": 12037.0}), "N-400": cell({"waiting": 16579.0}),
              "I-129": cell({"approved": 25551.0}), "I-140": cell({"approved": 24826.0}),
              "I-131": cell({"waiting": 20207.0}), "I-90": cell({"waiting": 17995.0})}
SEP_TOTAL = 260046  # the nine forms' cases


def test_receipts_month_read_in_full():
    sample = {"as_of": "2026-12-01", "by_month": {"2026-09": SAMPLE_SEP}}
    scores, skipped = receipt_month_scores(USCIS_SEP, sample, read_on="2026-11-18")
    by = {s.figure: s for s in scores}
    check(skipped == [] and sorted(by) == [f"uscis.receipts.{f}" for f in sorted(RECEIPT_FORMS)],
          "one score per form USCIS reports, nothing skipped")
    i485 = by["uscis.receipts.I-485"]
    check((i485.ours, i485.theirs) == (50561, 73686),
          "the I-485: the sample's cases received in September, every group, against USCIS's six bases summed")
    check(i485.as_of == "2026-09-30" and i485.unit == "receipts" and i485.scope == RECEIPT_SCOPE,
          "dated the month's last day, counted in receipts, on the sample's online numbers")
    check(i485.tolerance == round(1839 * 50561 / SEP_TOTAL),
          "a month read in full has no sampling margin: the tolerance is its share of the cases whose form wasn't read")
    check(not i485.within and i485.gap == -23125, "23,125 under USCIS's count, outside")
    check(by["uscis.receipts.I-765"].theirs == 137669 and by["uscis.receipts.I-765"].ours == 55310,
          "the I-765: 55,310 against 137,669")
    i360 = by["uscis.receipts.I-360"]
    check((i360.ours, i360.tolerance) == (0, 0),
          "a form the month read in full never shows holds none of ours: 0, never missing")
    check(all("isn't in ours" in s.note and "IOE09" in s.note for s in scores),
          "every row says a form filed outside the online numbers the sample dates isn't in ours")
    check("by basis" in i485.note, "the I-485's row says USCIS's lines by basis were summed")
    check(all(SEP_FILE in s.theirs_source and s.theirs_read_on == "2026-11-18" for s in scores),
          "USCIS's own file is named, with the day we read it")
    check(all("every number" in s.ours_source and "2026-12-01" in s.ours_source for s in scores),
          "ours says the month was read in full, and the sample's day")
    check(all(not re.search(r"[A-Z]{3}[0-9]{10}", " ".join(map(str, vars(s).values()))) for s in scores),
          "no receipt number in any row")


# A month estimated from draws (figures invented to keep the arithmetic plain): part of each form walked, the rest
# stood for by drawn cases. The cases from draws: 0.75 of 200,000, all of 50,000 and 0.8 of 250,000.
SAMPLE_DRAWN = {"_skipped": 0, "_draws": 1000, "_walked_share": 0.2, "_whole": 0,
                "I-765": cell({"waiting": 150000.0, "approved": 50000.0}, drawn=300, rest_share=0.75),
                "I-485": cell({"waiting": 50000.0}, drawn=100, rest_share=1.0),
                "I-129": cell({"approved": 250000.0}, drawn=600, rest_share=0.8)}
USCIS_MAY23 = [{"month": "2023-05", "form": f, "received": n, "source": "x.csv"} for f, n in (
    ("I-485", 50000), ("I-485", 26063), ("I-765", 320289), ("N-400", 68364))]


def test_receipts_month_estimated_from_draws():
    sample = {"as_of": "2026-12-01", "by_month": {"2023-05": SAMPLE_DRAWN}}
    scores, skipped = receipt_month_scores(USCIS_MAY23, sample, read_on=None)
    by = {s.figure: s for s in scores}
    drawn_cases = 150000 + 50000 + 200000
    lo, hi = wilson_interval(100, 1000)
    check(by["uscis.receipts.I-485"].ours == 50000 and by["uscis.receipts.I-485"].theirs == 76063,
          "the I-485's estimate against its two bases summed")
    check(by["uscis.receipts.I-485"].tolerance == round(drawn_cases * max(hi / 100 - 0.1, 0.1 - lo / 100)),
          "the tolerance is the form's Wilson margin among the month's drawn cases, times the cases they stand for")
    lo7, hi7 = wilson_interval(300, 1000)
    check(by["uscis.receipts.I-765"].tolerance == round(drawn_cases * max(hi7 / 100 - 0.3, 0.3 - lo7 / 100)),
          "the I-765's margin on its own share")
    n400 = by["uscis.receipts.N-400"]
    check(n400.ours == 0 and n400.tolerance == round(drawn_cases * wilson_interval(0, 1000)[1] / 100),
          "a form none of the draws found: 0, open to the share the draws can't rule out")
    check(all("estimated from 1,000 drawn cases" in s.ours_source for s in scores), "ours says it's an estimate")
    check(skipped == [], "nothing skipped")


def test_receipts_months_that_score_nothing():
    sample = {"as_of": "2026-12-01", "by_month": {"2026-09": SAMPLE_SEP, "2026-10": SAMPLE_SEP,
                                                  "2026-11": SAMPLE_SEP, "2026-12": SAMPLE_SEP}}
    oct_ = [dict(r, month="2026-10") for r in USCIS_SEP]
    blank = [dict(r, received=None) if r["received"] == 6391 else r for r in USCIS_SEP]
    scores, skipped = receipt_month_scores(blank + oct_, sample, read_on=None)
    months = {(s.figure, s.as_of[:7]) for s in scores}
    check(("uscis.receipts.I-485", "2026-09") not in months and ("uscis.receipts.I-765", "2026-09") in months,
          "a basis line USCIS printed blank: no I-485 score that month, never a partial sum; the other forms score")
    check(any("I-485" in k and "2026-09" in k and "1 of its 6" in k for k in skipped), "and the run says why")
    check(("uscis.receipts.I-485", "2026-10") in months, "October scores in full")
    check(any("2026-11" in k and "isn't out yet" in k and "2026-10" in k for k in skipped),
          "a month the sample holds whole but USCIS hasn't reported scores nothing, and says USCIS's newest month")
    check(not any("2026-12" in k for k in skipped), "the sample's own month, still filling, isn't called late")

    early = [dict(r, month="2022-11") for r in USCIS_SEP]
    scores, skipped = receipt_month_scores(early, {"as_of": "2026-10-02", "by_month": {"2026-09": SAMPLE_SEP}},
                                           read_on=None)
    check(scores == [] and skipped[0] == "uscis.receipts 2022-11: the sample holds no cases received that month"
          and sum(k.startswith("uscis.receipts 2022-11") for k in skipped) == 1,
          "a month the sample doesn't hold scores nothing, named once")

    part = {k: v for k, v in SAMPLE_SEP.items() if k != "_whole"}
    scores, skipped = receipt_month_scores(USCIS_SEP, {"as_of": "2026-12-01", "by_month": {"2026-09": part}},
                                           read_on=None)
    check(scores == [] and "drew none" in skipped[0],
          "a month read in part with no draws has no estimate for the rest: no score, never a short count")

    filling = [dict(r, month="2026-12") for r in USCIS_SEP]
    scores, skipped = receipt_month_scores(filling, sample, read_on=None)
    check(scores == [] and len(skipped) == 1 and "still filling" in skipped[0], "the sample's own month never scores")

    for doc in (None, {}, {"as_of": "2026-12-01"}):
        scores, skipped = receipt_month_scores(USCIS_SEP, doc, read_on=None)
        check(scores == [] and skipped == ["uscis.receipts: the sample's month figures haven't loaded"],
              f"no month figures ({doc}): no scores, and why")
    scores, skipped = receipt_month_scores([], sample, read_on=None)
    check(scores == [] and skipped == ["uscis.receipts: USCIS's monthly report hasn't been read"],
          "no USCIS report: no scores, and why")


def main() -> int:
    for fn in (test_pending_two_ways, test_no_census_scores_nothing, test_analyst_review_windows, test_analyst_review_edges,
               test_pwd_pending_waits_for_a_month_end_after_the_fix, test_pwd_pending_by_month,
               test_pwd_pending_missing_table, test_receipts_month_read_in_full, test_receipts_month_estimated_from_draws,
               test_receipts_months_that_score_nothing):
        fn()
    print(f"\n{len(fails)} failure(s)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
