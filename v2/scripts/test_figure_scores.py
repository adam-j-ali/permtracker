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
    averages_day,
    keep_month_end,
    month_estimate_scores,
    month_shares,
    month_end_reading,
    pending_month_end_scores,
    pending_scores,
    pwd_pending_scores,
    keep_month_totals,
    month_decision_scores,
    receipt_month_scores,
    uscis_waits,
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
    check((every.kind, scoped.kind) == ("context", "score"),
          "every open case is shown beside the score as context; only DOL's apparent scope is scored")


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


def test_averages_repeated_from_an_earlier_page():
    def page(day, *values):
        return {"permAsOf": day, "permAverageDays": [
            {"determination": "Analyst Review", "period": f"Last {n} Days", "calendarDays": v} for n, v in zip((30, 90, 180), values)]}
    nov, late, octo = page("2026-11-30", 300, 315, 360), page("2026-10-31", 300, 315, 360), page("2026-10-31", 300, 315, 360)
    older = page("2026-09-30", 320, 340, 380)
    check(averages_day([nov, late, octo, older]) == "2026-10-31", "averages DOL repeats belong to the page that first printed them")
    check(averages_day([page("2026-11-30", 279, 315, 360), octo]) == "2026-11-30", "one average moved: the newest page recomputed them")
    check(averages_day([nov]) == "2026-11-30" and averages_day([]) is None, "one reading keeps its own day, and none has none")
    s, _ = analyst_review_scores(nov, [("2026-01-03", "2026-10-30"), ("2026-03-01", "2026-11-20")],
                                 history_from="2026-08-29", source="x", read_on=None, averaged_to="2026-10-31")
    check([(x.as_of, x.ours) for x in s] == [("2026-10-31", 300)], "the window ends on the averages' own day")
    check("still prints its 2026-10-31 averages" in s[0].note, "and the row says so")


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


def test_month_decisions_are_a_part_of_uscis_count():
    december = {"month": "2026-12", "to": "2026-12-31", "forms": {
        "": {"days": [[900, 90]]}, "I-485": {"days": [[500, 40], [300, 20]]}, "I-140": {"days": [[100, 9]]}}}
    held = keep_month_totals({"month": "2027-01", "before": december}, {"2026-11": {"I-485": [1, 1]}})
    check(held["2026-12"] == {"I-485": [800, 60], "I-140": [100, 9]} and "2026-11" in held, "the finished month is kept beside the older ones")
    check(keep_month_totals({"before": {**december, "to": "2026-12-30"}}, {}) == {}, "a month still short of its last day isn't kept")
    check(keep_month_totals({"before": None}, held) == held and keep_month_totals(None, {}) == {}, "nothing finished, nothing added")
    def line(form, approved, denied):
        return {"month": "2026-12", "form": form, "approved": approved, "denied": denied, "source": "dec.xlsx"}
    official = [line("I-485", 700, 70), line("I-485", 400, None), line("I-140", 90, 20)]
    scores, skipped = month_decision_scores(official, held, read_on="2027-01-20")
    by = {s.figure: s for s in scores}
    check((by["uscis.approved.I-485"].ours, by["uscis.approved.I-485"].theirs, by["uscis.approved.I-485"].kind) == (800, 1100, "coverage"),
          "the online cases' share of USCIS's approvals, its lines by basis summed")
    check(by["uscis.approved.I-140"].kind == "score" and not by["uscis.approved.I-140"].within, "more than USCIS counted is outside")
    check("uscis.denied.I-485" not in by and any("denied.I-485" in w for w in skipped), "a blank line makes no partial sum")
    check(any("2026-11" in w for w in skipped), "a month USCIS hasn't reported says so")
    check(month_decision_scores(official, {}, read_on=None)[0] == [], "no whole month yet scores nothing")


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
    check(all(x.kind == "coverage" for x in scores),
          "receipts are a coverage share (online numbers against every way a form is filed), never a pass or fail")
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


def gcell(groups: dict[str, tuple[float, float, float, float]], drawn: int = 0, rest_share: float | None = None) -> dict:
    """A form's row with each group's estimate and its share, low and high, as the export writes them."""
    return {"counted": round(sum(g[0] for g in groups.values())), "drawn_cases": drawn, "rest_share": rest_share,
            "groups": {g: {"estimated": e, "share": s, "low": lo, "high": hi} for g, (e, s, lo, hi) in groups.items()}}


def whole(n_waiting: float, n_rfe: float, n_approved: float) -> dict:
    """A form's row in a month read in full: counts, so each share's low and high are the share itself."""
    total = n_waiting + n_rfe + n_approved
    return gcell({g: (n, n / total, n / total, n / total)
                  for g, n in (("waiting", n_waiting), ("rfe", n_rfe), ("approved", n_approved))})


# The sample's months read in full (figures invented to keep the arithmetic plain): September and October 2026, and
# November, which a reading at October's end leaves out.
SEP_WHOLE = {"_skipped": 300, "_draws": 0, "_whole": 1, "I-485": whole(9000, 1000, 10000), "I-751": whole(5000, 0, 5000)}
OCT_WHOLE = {"_skipped": 100, "_draws": 0, "_whole": 1, "I-485": whole(19000, 1000, 0), "I-765": whole(4000, 0, 6000)}
NOV_WHOLE = {"_skipped": 0, "_draws": 0, "_whole": 1, "I-485": whole(7000, 0, 0)}


def test_month_end_reading_counts_open_cases():
    sample = {"as_of": "2026-11-01", "by_month": {"2026-09": SEP_WHOLE, "2026-10": OCT_WHOLE, "2026-11": NOV_WHOLE}}
    reading, why = month_end_reading(sample, "2026-10")
    check(why is None and reading is not None, "figures dated the day after October ends read October's end")
    check((reading["month"], reading["as_of"], reading["since"]) == ("2026-10", "2026-11-01", "2026-09"),
          "the reading names its month, the figures' day and the first receipt month it covers")
    i485 = reading["forms"]["I-485"]
    check(i485["open"] == 9000 + 1000 + 19000 + 1000,
          "the I-485's open cases: waiting or with an evidence request, received September and October, never November")
    check(i485["sampling"] == 0, "months read in full have no sampling margin")
    check(abs(i485["set_aside"] - (300 * 10000 / 30000 + 100 * 20000 / 30000)) < 0.05,
          "each month's set-aside cases shared out by the form's open share of the month's cases")
    check(reading["forms"]["I-751"]["open"] == 5000 and reading["forms"]["I-765"]["open"] == 4000,
          "each form summed over the months that hold it")
    check(reading["forms"]["N-400"]["open"] == 0 and reading["forms"]["N-400"]["sampling"] == 0,
          "a form no month read in full holds: 0, never missing")
    check((reading["months"], reading["estimated_months"]) == (2, 0), "two months, none estimated")


# Two months estimated from draws (invented): each form's row carries its groups' shares with their Wilson ranges.
MAR_DRAWN = {"_skipped": 10, "_draws": 1000, "_whole": 0,
             "I-485": gcell({"waiting": (30000, 0.3, 0.25, 0.36), "rfe": (1000, 0.01, 0.005, 0.02),
                             "approved": (69000, 0.69, 0.63, 0.74)}, drawn=200, rest_share=1.0),
             "I-129": gcell({"approved": (400000, 1.0, 0.99, 1.0)}, drawn=800, rest_share=1.0)}
APR_DRAWN = {"_skipped": 0, "_draws": 500, "_whole": 0,
             "I-485": gcell({"waiting": (20000, 0.5, 0.4, 0.6), "approved": (20000, 0.5, 0.4, 0.6)},
                            drawn=100, rest_share=1.0),
             "I-129": gcell({"approved": (160000, 1.0, 0.98, 1.0)}, drawn=400, rest_share=1.0)}


def test_month_end_reading_margins_from_draws():
    sample = {"as_of": "2026-05-02", "by_month": {"2026-03": MAR_DRAWN, "2026-04": APR_DRAWN}}
    reading, why = month_end_reading(sample, "2026-04")
    check(why is None and reading["estimated_months"] == 2, "two months estimated from draws")

    def month_margin(cell: dict, k_form: int, draws: int, form_cases: float, open_n: float, share_margin: float):
        lo, hi = wilson_interval(k_form, draws)
        share = k_form / draws
        from_draws = sum(sum(g["estimated"] for g in v["groups"].values())
                         for f, v in cell.items() if not f.startswith("_"))
        form_margin = from_draws * max(hi / 100 - share, share - lo / 100)
        return form_cases * share_margin + open_n / form_cases * form_margin

    mar = month_margin(MAR_DRAWN, 200, 1000, 100000, 31000, (0.36 - 0.3) + (0.02 - 0.01))
    apr = month_margin(APR_DRAWN, 100, 500, 40000, 20000, 0.1)
    i485 = reading["forms"]["I-485"]
    check(i485["open"] == 51000, "the open cases summed over both months")
    check(abs(i485["sampling"] - (mar ** 2 + apr ** 2) ** 0.5) < 0.05,
          "each month's margin is the open share's range times the form's cases, plus the open share of the form's own "
          "margin; months are drawn apart, so their margins add in quadrature")
    check(abs(i485["set_aside"] - 10 * 31000 / 500000) < 0.05, "March's set-aside cases, by the form's open share")
    n400 = reading["forms"]["N-400"]
    lo0, hi0 = wilson_interval(0, 1000)
    lo1, hi1 = wilson_interval(0, 500)
    check(n400["open"] == 0 and abs(n400["sampling"] - ((500000 * hi0 / 100) ** 2 + (200000 * hi1 / 100) ** 2) ** 0.5) < 0.05,
          "a form the draws never found: 0, open to every case of it the draws can't rule out")


def test_month_end_reading_only_from_figures_at_the_month_end():
    months = {"2026-09": SEP_WHOLE, "2026-10": OCT_WHOLE}
    got = {d: month_end_reading({"as_of": d, "by_month": months}, "2026-10") for d in
           ("2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03")}
    check(got["2026-10-31"][0] is None and "before" in got["2026-10-31"][1],
          "figures dated on the month's last day are from before its end")
    check(got["2026-11-02"][0] is not None, "figures dated two days after still read it: every open case re-read within two")
    check(got["2026-11-03"][0] is None and "3 days after" in got["2026-11-03"][1],
          "three days after holds decisions made after the month ended: no reading, and why")
    part = {"2026-09": {k: v for k, v in SEP_WHOLE.items() if k != "_whole"}, "2026-10": OCT_WHOLE}
    reading, why = month_end_reading({"as_of": "2026-11-01", "by_month": part}, "2026-10")
    check(reading is None and "2026-09" in why and "drew none" in why,
          "a month read in part with no draws: no reading, never a short count, and the month is named")
    for doc in (None, {}, {"as_of": "2026-11-01"}):
        reading, why = month_end_reading(doc, "2026-10")
        check(reading is None and "haven't loaded" in why, f"no month figures ({doc}): no reading, and why")


# USCIS's monthly report to Congress for October 2026 as stored in uscis_monthly_forms (read Dec 2 2026): the pending
# column, the I-485 by basis.
OCT_FILE = "appropriation_requirement_october_2026_v1.csv"
USCIS_OCT_PENDING = [{"month": "2026-10", "form": f, "received": 1, "pending": n, "source": OCT_FILE} for f, n in (
    ("I-485", 147257), ("I-485", 355173), ("I-485", 290705), ("I-485", 605334), ("I-485", 82396), ("I-485", 161646),
    ("I-765", 1889511), ("I-130", 2532762), ("I-360", 316806), ("I-751", 379117), ("N-400", 873390))]


def test_pending_month_end_scores():
    reading, _ = month_end_reading({"as_of": "2026-11-01", "by_month": {"2026-09": SEP_WHOLE, "2026-10": OCT_WHOLE}},
                                   "2026-10")
    scores, skipped = pending_month_end_scores(USCIS_OCT_PENDING, {"2026-10": reading}, read_on="2026-12-02")
    by = {s.figure: s for s in scores}
    check(skipped == [] and sorted(by) == [f"uscis.pending.{f}" for f in sorted(RECEIPT_FORMS)],
          "one score per form USCIS reports, nothing skipped")
    i485 = by["uscis.pending.I-485"]
    check((i485.ours, i485.theirs) == (30000, 1642511),
          "the I-485: our open cases at October's end against USCIS's six bases' pending summed")
    check(i485.as_of == "2026-10-31" and i485.unit == "cases", "dated the month's last day, counted in cases")
    check(i485.scope == "the sample's online IOE09 numbers received since 2026-09",
          "the scope says which receipts ours counts: since its first month")
    check(i485.tolerance == round(reading["forms"]["I-485"]["sampling"] + reading["forms"]["I-485"]["set_aside"]),
          "the tolerance is the reading's sampling margin plus its set-aside cases")
    check(all("never estimated" in s.note and "2026-09" in s.note and "isn't in ours" in s.note for s in scores),
          "every row names the months before the sample as outside it, never estimated, and the filings it leaves out")
    check(all("2026-11-01" in s.ours_source and OCT_FILE in s.theirs_source and s.theirs_read_on == "2026-12-02"
              for s in scores), "ours names the figures' day; theirs names USCIS's file and when we read it")
    check(all(not re.search(r"[A-Z]{3}[0-9]{10}", " ".join(map(str, vars(s).values()))) for s in scores),
          "no receipt number in any row")


def test_pending_months_that_score_nothing():
    reading, _ = month_end_reading({"as_of": "2026-11-01", "by_month": {"2026-09": SEP_WHOLE, "2026-10": OCT_WHOLE}},
                                   "2026-10")
    sep = [dict(r, month="2026-09", source="sep.csv") for r in USCIS_OCT_PENDING]
    scores, skipped = pending_month_end_scores(sep + USCIS_OCT_PENDING, {"2026-10": reading}, read_on=None)
    check({s.as_of for s in scores} == {"2026-10-31"}, "a month with no reading of ours at its end scores nothing")
    check(skipped == ["uscis.pending: no reading of the sample at the end of 1 month USCIS reported (2026-09); its "
                      "first reading is at the end of 2026-10"],
          "and the run says so in one line, naming the sample's first reading")
    blank = [dict(r, pending=None) if r["pending"] == 147257 else r for r in USCIS_OCT_PENDING]
    scores, skipped = pending_month_end_scores(blank, {"2026-10": reading}, read_on=None)
    check("uscis.pending.I-485" not in {s.figure for s in scores} and len(scores) == 5,
          "a basis line USCIS printed blank: no I-485 score, never a partial sum; the other forms score")
    check(any("I-485" in k and "1 of its 6" in k for k in skipped), "and the run says why")
    later = dict(reading, month="2026-11")
    scores, skipped = pending_month_end_scores(USCIS_OCT_PENDING, {"2026-10": reading, "2026-11": later}, read_on=None)
    check(len(scores) == 6 and any("2026-11" in k and "isn't out yet" in k for k in skipped),
          "a reading at a month's end USCIS hasn't reported waits, and says so")
    scores, skipped = pending_month_end_scores(USCIS_OCT_PENDING, {}, read_on=None)
    check(scores == [] and skipped == ["uscis.pending: no reading of the sample at the end of 1 month USCIS reported "
                                       "(2026-10); it has no reading at a month's end yet"],
          "no readings at all: no scores, and why")
    scores, skipped = pending_month_end_scores([], {"2026-10": reading}, read_on=None)
    check(scores == [] and skipped == ["uscis.pending: USCIS's monthly report hasn't been read"],
          "no USCIS report: no scores, and why")


def test_month_end_kept_once():
    months = {"2026-09": SEP_WHOLE, "2026-10": OCT_WHOLE}
    first = {"as_of": "2026-11-01", "by_month": months}
    held, kept, why = keep_month_end(first, {})
    check(kept == "2026-10" and why is None and held["2026-10"]["as_of"] == "2026-11-01",
          "the day after a month ends, its reading is kept")
    again = {"as_of": "2026-11-02", "by_month": {"2026-09": SEP_WHOLE, "2026-10": NOV_WHOLE}}
    held2, kept2, why2 = keep_month_end(again, held)
    check(kept2 is None and why2 is None and held2["2026-10"] == held["2026-10"],
          "a reading once kept is never rewritten: the month is scored against what the sample said at its end")
    late = {"as_of": "2026-12-04", "by_month": months}
    held3, kept3, why3 = keep_month_end(late, held)
    check(kept3 is None and "2026-11" in why3 and "4 days after" in why3 and held3 == held,
          "figures too long after a month's end keep nothing, and say why")
    check(keep_month_end(None, held) == (held, None, None), "no figures: nothing kept, nothing to say")


def test_month_shares_kept_once():
    form = {"counted": 200, "groups": {"waiting": {"share": 0.61234, "count": 1}, "rfe": {"share": 0.1}, "approved": {"share": 0.28766}}}
    sample = {"as_of": "2027-01-01", "groups": ["waiting"],
              "by_month": {"2026-12": {"I-485": form, "_drawn": 4}, "2027-01": {"I-485": form}}}
    odds = {"from": "2026-12-01", "to": "2026-12-31", "forms": {"I-485": [["2026-12", 100, 5, 1]]}, "statuses": {}}
    month, doc, why = month_shares(sample, odds)
    check(month == "2026-12" and why is None and list(doc["sample"]["by_month"]) == ["2026-12"],
          "the day after a month ends, the shares of the months filed through it are kept")
    check(doc["sample"]["by_month"]["2026-12"] == {"I-485": {"counted": 200, "groups": {"waiting": {"share": 0.61234}, "rfe": {"share": 0.1}}}}
          and "statuses" not in doc["odds"], "only what the sum reads is kept")
    month, doc, why = month_shares({**sample, "as_of": "2027-01-04"}, odds)
    check(month == "2026-12" and doc is None and "4 days after" in why, "figures too long after a month's end keep nothing")
    check(month_shares(None, odds)[1] is None and month_shares(sample, None)[1] is None, "nothing loaded, nothing kept")


# USCIS's monthly report rows with every column (uscis_monthly_forms). SYNTHETIC: a December 2026 built for the test
# from the shape of September 2026's real file; the I-485 employment line keeps September's real counts.
DEC_FILE = "appropriation_requirement_december_2026_v1.csv"
USCIS_DEC_FULL = [
    {"month": "2026-12", "form": "I-765", "approved": 190000, "denied": 9000, "pending": 1000000,
     "pending_6mo": 380000, "avg_months": 4.2, "source": DEC_FILE},
    {"month": "2026-12", "form": "I-485", "approved": 20000, "denied": 2000, "pending": 500000,
     "pending_6mo": 200000, "avg_months": 10.0, "source": DEC_FILE},
    {"month": "2026-12", "form": "I-485", "approved": 8068, "denied": 1497, "pending": 278532,
     "pending_6mo": 155350, "avg_months": 12.9, "source": DEC_FILE},
    {"month": "2026-12", "form": "N-400", "approved": None, "denied": 3000, "pending": 400000,
     "pending_6mo": 90000, "avg_months": 6.0, "source": DEC_FILE},
]


def share(k: int, n: int) -> dict:
    lo, hi = wilson_interval(k, n)
    return {"value": k / n, "low": lo / 100, "high": hi / 100, "k": k, "n": n}


DEC_FROZEN = {"month": "2026-12", "answers_from": "2026-11-22", "answers_to": "2027-01-01", "forms": {
    "I-765": {"denied_share": share(10, 200), "clearance": share(50, 400), "pending_over_6mo": share(160, 400),
              "months_to_decision": {"n": 190, "mean": 4.0, "sd": 2.0, "median": 3.5}},
    "I-485": {"denied_share": share(2, 12), "clearance": share(5, 90), "pending_over_6mo": share(40, 90),
              "months_to_decision": {"n": 12, "mean": 11.0, "sd": None, "median": 10.0}},
    "N-400": {"denied_share": share(6, 60), "clearance": share(9, 70), "pending_over_6mo": share(14, 70),
              "months_to_decision": {"n": 60, "mean": 6.5, "sd": 1.5, "median": 6.0}},
}}


def test_month_estimates_against_uscis():
    est = {"as_of": "2027-01-02", "months": {"2026-11": {"month": "2026-11", "forms": {}}, "2026-12": DEC_FROZEN},
           "unread": []}
    scores, skipped = month_estimate_scores(USCIS_DEC_FULL, est, read_on="2027-02-14")
    by = {s.figure: s for s in scores}

    d = by.get("uscis.denied_share.I-765")
    want = 100 * 9000 / 199000
    check(d is not None and d.ours == 5.0 and abs(d.theirs - round(want, 1)) < 1e-9 and d.unit == "percent"
          and abs(d.tolerance - round(100 * max(DEC_FROZEN["forms"]["I-765"]["denied_share"]["high"] - 0.05,
                                               0.05 - DEC_FROZEN["forms"]["I-765"]["denied_share"]["low"]), 1)) < 1e-9
          and d.as_of == "2026-12-31", f"the denial share: ours from the group's decisions, USCIS's denials over its "
          f"approvals and denials, the tolerance the Wilson interval's wider side: {d}")
    p6 = by.get("uscis.pending_6mo_share.I-765")
    check(p6 is not None and p6.ours == 40.0 and p6.theirs == 38.0, f"the share pending over six months: {p6}")
    pm = by.get("uscis.processing_months.I-765")
    check(pm is not None and pm.ours == 4.0 and pm.theirs == 4.2 and pm.unit == "months"
          and abs(pm.tolerance - round(1.96 * 2.0 / 190 ** 0.5, 2)) < 1e-9 and pm.within,
          f"processing months: the group's mean, within 1.96 standard errors: {pm}")

    i485 = by.get("uscis.pending_6mo_share.I-485")
    check(i485 is not None and abs(i485.theirs - round(100 * 355350 / 778532, 1)) < 1e-9,
          f"USCIS's I-485 lines by basis are summed before the share: {i485}")
    check("uscis.denied_share.I-485" not in by and any("denied_share.I-485" in k and "12" in k for k in skipped),
          f"a share from fewer than 20 of the group's cases isn't scored, and says so: {[k for k in skipped if 'I-485' in k]}")
    check("uscis.processing_months.I-485" not in by and any("processing_months.I-485" in k and "spread" in k for k in skipped),
          "months with no spread aren't scored, and say so")
    check("uscis.denied_share.N-400" not in by and any("denied_share.N-400" in k and "printed no" in k for k in skipped),
          "a blank in USCIS's line scores nothing for that share, never a zero")
    check("uscis.pending_6mo_share.N-400" in by, "the form's other shares still score")
    check(not any(s.as_of.startswith("2026-11") for s in scores) and any("2026-11" in k and "Nov 22 2026" in k for k in skipped),
          "a month the group didn't watch whole isn't scored, and says why")
    check(all(s.theirs_read_on == "2027-02-14" and DEC_FILE in s.theirs_source and "2026-12" in s.ours_source
              for s in scores), "each score names both sources and the day USCIS's report was read")
    check(all(not re.search(r"[A-Z]{3}[0-9]{10}", s.ours_source + s.note) for s in scores), "no receipt number")

    early, why = month_estimate_scores([r for r in USCIS_DEC_FULL if r["month"] != "2026-12"], est, read_on=None)
    check(early == [] and any("2026-12" in k and "report" in k for k in why),
          f"a frozen month USCIS hasn't reported scores nothing and says so: {why}")
    none, why = month_estimate_scores(USCIS_DEC_FULL, None, read_on=None)
    check(none == [] and "haven't" in why[0], "no estimates loaded: nothing scored, and said")
    _, why = month_estimate_scores(USCIS_DEC_FULL, {**est, "unread": ["estimate-2026-12.json: ValueError: bad"]},
                                   read_on=None)
    check(any("estimate-2026-12.json" in k for k in why), "a frozen file the sample couldn't read is named")


def test_uscis_waits_say_why():
    receipts_scored = {f"uscis.receipts.{f}" for f in RECEIPT_FORMS}
    waits = uscis_waits(USCIS_OCT_PENDING, {}, receipts_scored)
    by = {}
    for w in waits:
        by.setdefault(w.figure.rsplit(".", 1)[0], []).append(w)
    check(sorted(by) == ["uscis.denied_share", "uscis.pending", "uscis.pending_6mo_share", "uscis.processing_months"]
          and all(len(v) == len(RECEIPT_FORMS) for v in by.values()),
          "one row per form for each figure that scores nothing: pending, the denial share, the share pending over "
          "six months and processing time")
    check(not any(w.figure.startswith("uscis.receipts.") for w in waits), "a figure that scored has no waiting row")
    check(all("2026-10" in w.reason for w in waits), "every reason names USCIS's newest month")
    check(all("none is kept yet" in w.reason for w in by["uscis.pending"]),
          "pending with no month-end reading kept says so")
    estimate_waits = by["uscis.denied_share"] + by["uscis.pending_6mo_share"] + by["uscis.processing_months"]
    check(all("dated" in w.reason and "Nov 22 2026" in w.reason for w in estimate_waits),
          "the month estimates wait for dated decisions, and say since when the sample watches decisions happen")
    check(all("2026-12" in w.reason and "No dated decisions" not in w.reason for w in estimate_waits),
          "they name the first month watched whole, December 2026, and never say no decision is dated "
          "(USCIS's own notice day dates every one since Dec 8 2026)")
    check(all("frozen" in w.reason for w in estimate_waits), "and say the month's estimates are frozen first")
    check(all(w.scope for w in waits) and len({(w.figure, w.scope) for w in waits}) == len(waits),
          "each row has a scope, and figure and scope name it once")
    check(all(not re.search(r"[A-Z]{3}[0-9]{10}", w.reason) for w in waits), "no receipt number in any reason")

    reading, _ = month_end_reading({"as_of": "2026-12-01", "by_month": {"2026-10": OCT_WHOLE, "2026-11": NOV_WHOLE}},
                                   "2026-11")
    waits = uscis_waits(USCIS_OCT_PENDING, {"2026-11": reading}, receipts_scored)
    pend = [w for w in waits if w.figure.startswith("uscis.pending.")]
    check(len(pend) == len(RECEIPT_FORMS) and all("2026-11" in w.reason and "2026-10" in w.reason for w in pend),
          "pending with a reading USCIS hasn't reported names both months")
    scored = receipts_scored | {f"uscis.pending.{f}" for f in RECEIPT_FORMS}
    check(not any(w.figure.startswith("uscis.pending.") for w in uscis_waits(USCIS_OCT_PENDING, {}, scored)),
          "pending that scored has no waiting row")
    some = receipts_scored | {f"uscis.pending.{f}" for f in RECEIPT_FORMS if f != "I-485"}
    check([w.figure for w in uscis_waits(USCIS_OCT_PENDING, {}, some) if w.figure.startswith("uscis.pending.")]
          == ["uscis.pending.I-485"], "a form that didn't score keeps its waiting row while the others score")
    waits = uscis_waits([], {}, set())
    check(waits and all("hasn't been read" in w.reason for w in waits),
          "with no USCIS report read, every reason says so")




def test_pwd_waiting_counts_what_dols_table_counts():
    """DOL's 'remaining requests' table holds requests awaiting a first determination: IN PROCESS and RFI ISSUED on its
    day. A redetermination or a review is a request DOL already decided once, which it lists apart (Dec 6 2026:
    counting every request not final read June 70 against DOL's 7 and July 173 against 100; in process and RFIs read
    8 and 102)."""
    import sqlite3
    import score_official_figures as sof

    class Lite:
        def __init__(self):
            self.c = sqlite3.connect(":memory:")

        def execute(self, sql, args=()):
            cur = self.c.execute(sql, list(args))
            data = cur.fetchall()
            return {"response": {"result": {
                "cols": [{"name": d[0]} for d in (cur.description or [])],
                "rows": [[{"type": "null"} if v is None else {"type": "text", "value": str(v)} for v in r] for r in data]}}}

    db = Lite()
    db.c.executescript("""
    CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER,
                                  visa_type TEXT);
    CREATE TABLE pwd_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, to_status TEXT, to_final INTEGER);
    INSERT INTO pwd_case_status VALUES
      ('P-100-26150-000001', '2026-06-02', 'IN PROCESS', 0, 'PERM'),
      ('P-100-26150-000002', '2026-06-03', 'RFI ISSUED', 0, 'PERM'),
      ('P-100-26150-000003', '2026-06-04', 'PENDING REDETERMINATION', 0, 'PERM'),
      ('P-100-26150-000004', '2026-06-05', 'PENDING CENTER DIRECTOR REVIEW', 0, 'PERM'),
      ('P-100-26150-000005', '2026-06-06', 'DETERMINATION ISSUED', 1, 'PERM'),
      ('P-100-26150-000006', '2026-06-07', 'DETERMINATION ISSUED', 1, 'PERM'),
      ('P-100-26150-000007', '2026-06-08', 'PENDING REDETERMINATION', 0, 'PERM'),
      ('P-200-26150-000008', '2026-06-09', 'IN PROCESS', 0, 'H-2B');
    INSERT INTO pwd_case_events VALUES
      ('P-100-26150-000005', 2000, 'IN PROCESS', 'DETERMINATION ISSUED', 1),
      ('P-100-26150-000006', 500, 'IN PROCESS', 'DETERMINATION ISSUED', 1),
      ('P-100-26150-000007', 1500, 'IN PROCESS', 'DETERMINATION ISSUED', 1),
      ('P-100-26150-000007', 2500, 'DETERMINATION ISSUED', 'PENDING REDETERMINATION', 0);
    """)
    got = sof.pwd_waiting_by_month(db, "2026-06-01", "2026-06-30", 1000)
    # Waiting on DOL's day (end 1000): 000001 in process, 000002 RFI, 000005 decided only after it (at 2000), and
    # 000007 in process then (decided at 1500, redetermined at 2500). Not: the redetermination and review, 000006
    # decided before it, and the H-2B request (P-200).
    check(got == {"2026-06": 4}, f"waiting on DOL's day counts first determinations only: {got}")


def test_pwd_day_ends_when_dols_next_day_begins() -> None:
    import datetime as dt
    from zoneinfo import ZoneInfo

    import score_official_figures as sof
    end = sof.pwd_day_end_ms("2026-11-30")

    def seen(day: int, hour: int, minute: int) -> int:
        return int(dt.datetime(2026, 12, day, hour, minute, tzinfo=ZoneInfo("America/New_York")).timestamp() * 1000)
    check(seen(1, 5, 45) < end, "a decision the 5:45 AM pass saw is DOL's work of Nov 30, so it wasn't waiting that night")
    check(seen(1, 8, 5) >= end, "one first seen at 8:05 AM was still waiting at the end of Nov 30")


def main() -> int:
    for fn in (test_month_decisions_are_a_part_of_uscis_count, test_pending_two_ways, test_no_census_scores_nothing, test_analyst_review_windows,
               test_averages_repeated_from_an_earlier_page, test_analyst_review_edges,
               test_pwd_pending_waits_for_a_month_end_after_the_fix, test_pwd_pending_by_month,
               test_pwd_pending_missing_table, test_receipts_month_read_in_full, test_receipts_month_estimated_from_draws,
               test_receipts_months_that_score_nothing, test_month_end_reading_counts_open_cases,
               test_month_end_reading_margins_from_draws, test_month_end_reading_only_from_figures_at_the_month_end,
               test_pending_month_end_scores, test_pending_months_that_score_nothing, test_month_end_kept_once, test_month_shares_kept_once,
               test_uscis_waits_say_why, test_month_estimates_against_uscis, test_pwd_waiting_counts_what_dols_table_counts,
               test_pwd_day_ends_when_dols_next_day_begins):
        fn()
    print(f"\n{len(fails)} failure(s)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
