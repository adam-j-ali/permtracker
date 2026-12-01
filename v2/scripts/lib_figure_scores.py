"""Our figures scored against the agency's own (D11, Batch 4, Nov 25 2026).

A score sets one figure of ours beside the official one on the same definition, window, day and scope, and says how
far apart they are and whether that's inside the stated tolerance (the scoring rules in .planning's R5 map: same
definition, same window, same as-of day, same scope, DOL's rounding). A late or missing official figure scores
nothing, never zero: these functions return no score and the reason, and the caller records the reason.
score_official_figures.py writes the rows to `figure_scores`; the morning report and the admin page read them.
"""

from __future__ import annotations

import calendar
import datetime as dt
import statistics
from dataclasses import dataclass

from lib_days import days_between
from lib_wilson import wilson_interval

# Pending counts agree inside 1% of DOL's: DOL rounds, and our census and DOL's cutoff are hours apart.
PENDING_TOLERANCE_SHARE = 0.01
# Durations agree inside 3 days: DOL prints whole days, and a decision's day can sit either side of a window's edge.
DAYS_TOLERANCE = 3
# Statuses DOL's Selected Statistics appear not to count among "applications remaining" (an INFERENCE: the sheet
# defines nothing; on Sep 30 2026 leaving these out put our census 0.2% from DOL's count, v2/docs/notes/data.md).
NOT_IN_DOL_SCOPE = frozenset({"APPLICATION ON HOLD", "BALCA APPEALS"})
# A month DOL counts in dozens agrees inside 10 requests, where 1% would be none: a handful decided the morning of DOL's
# cutoff moves it.
PWD_MONTH_TOLERANCE_FLOOR = 10
# The first DOL table of wage requests remaining that our check can match: before Nov 23 2026 (647021352) the
# afternoon pass asked only IN PROCESS requests in its band, so older requests' decisions reached us late (Oct 31's
# July: 4,098 of ours against DOL's 1,346). DOL dates each table to a month's end; Nov 30 is the first after the fix.
PWD_SCORABLE_FROM = "2026-11-30"
# The forms USCIS's monthly report to Congress counts (uscis_monthly_forms); it prints the I-485 by basis.
RECEIPT_FORMS = ("I-485", "I-765", "I-130", "I-360", "I-751", "N-400")
# What our side of the receipts score counts: the sample's month figures (perm_docs 'uscis_sample_months') date only
# the online IOE09 numbers by month, each case by the month USCIS received it.
RECEIPT_SCOPE = "the sample's online IOE09 numbers, by received month"
RECEIPT_NOTE = ("USCIS counts every way a form is filed; ours counts only cases whose receipt numbers fall in the "
                "online IOE09 series the sample dates by month, so a form filed under a paper lockbox number (EAC, LIN, "
                "MSC, SRC, WAC, YSC) or another IOE series isn't in ours")


@dataclass(frozen=True)
class FigureScore:
    figure: str
    scope: str
    as_of: str
    unit: str
    ours: float
    theirs: float
    tolerance: float
    ours_source: str
    theirs_source: str
    theirs_read_on: str | None
    note: str

    @property
    def gap(self) -> float:
        return round(self.ours - self.theirs, 1)

    @property
    def gap_pct(self) -> float | None:
        return round((self.ours - self.theirs) / self.theirs * 100, 2) if self.theirs else None

    @property
    def within(self) -> bool:
        return abs(self.ours - self.theirs) <= self.tolerance


def pending_scores(sheet: dict, census: list[tuple[str, int]], *, source: str, read_on: str | None
                   ) -> tuple[list[FigureScore], list[str]]:
    """Our census of open PERM cases on the sheet's day against DOL's 'applications remaining', counted two ways:
    every open case, and DOL's apparent scope."""
    as_of, theirs = sheet["asOf"], int(sheet["remaining"])
    if not census:
        return [], [f"perm.pending: no census of ours for {as_of}"]
    tolerance = round(theirs * PENDING_TOLERANCE_SHARE)
    every = sum(int(n) for _, n in census)
    scoped = sum(int(n) for s, n in census if str(s).upper() not in NOT_IN_DOL_SCOPE)
    ours_source = f"perm_census_days, {as_of}, every case not final"
    return [
        FigureScore("perm.pending", "every open case", as_of, "cases", every, theirs, tolerance, ours_source, source,
                    read_on, "every status not final, holds and BALCA appeals included"),
        FigureScore("perm.pending", "DOL's apparent scope", as_of, "cases", scoped, theirs, tolerance, ours_source,
                    source, read_on, "leaving out cases on hold and at BALCA, which DOL's sheet appears not to count "
                    "(an inference: the sheet defines nothing)"),
    ], []


def analyst_review_scores(reading: dict, decisions: list[tuple[str, str]], *, history_from: str, source: str,
                          read_on: str | None) -> tuple[list[FigureScore], list[str]]:
    """Our mean days from filing to a decision out of analyst review, over each window DOL averages ('Last 30 Days'
    and so on, ending on DOL's as-of day), against DOL's average. `decisions` are (filing day, decided day) pairs. A
    window that starts before our history doesn't score: it would hold only part of its decisions."""
    as_of = reading.get("permAsOf")
    if not as_of:
        return [], ["perm.analyst_review: DOL's reading has no as-of day"]
    end = dt.date.fromisoformat(as_of)
    scores: list[FigureScore] = []
    skipped: list[str] = []
    for avg in reading.get("permAverageDays") or []:
        if str(avg.get("determination", "")).lower() != "analyst review" or avg.get("calendarDays") is None:
            continue
        period = str(avg.get("period", ""))
        words = period.split()
        if len(words) != 3 or words[0] != "Last" or not words[1].isdigit():
            skipped.append(f"perm.analyst_review: a period this can't read, '{period}'")
            continue
        days = int(words[1])
        start = end - dt.timedelta(days=days)
        figure = f"perm.analyst_review_mean_{days}d"
        if start.isoformat() < history_from:
            skipped.append(f"{figure}: the window starts {start}, before our history ({history_from})")
            continue
        waits = [w for f, d in decisions
                 if start.isoformat() < d <= as_of and (w := days_between(f, d)) is not None and w >= 0]
        if not waits:
            skipped.append(f"{figure}: no decisions of ours in the window")
            continue
        scores.append(FigureScore(
            figure, "analyst review decisions", as_of, "days", round(statistics.mean(waits), 1),
            float(avg["calendarDays"]), DAYS_TOLERANCE,
            f"perm_case_events, {len(waits):,} decisions out of analyst review, {start} to {as_of}", source, read_on,
            f"DOL's '{period}' average; ours is the mean over the decisions our daily check saw, withdrawals left out"))
    return scores, skipped


def pwd_pending_scores(reading: dict, ours_by_month: dict[str, int], *, source: str, read_on: str | None
                       ) -> tuple[list[FigureScore], list[str]]:
    """Our PERM wage requests (P-100) still waiting on DOL's day, by the month DOL received them, against its
    'remaining requests' table on its processing-times page: one score per month DOL lists, and their total.
    `ours_by_month` holds our count per receipt month as of the end of DOL's day; a month with none is 0."""
    as_of = reading.get("pwdAsOf")
    if not as_of:
        return [], ["pwd.pending_perm: DOL's reading has no as-of day"]
    table = reading.get("pwdPermBacklog") or []
    if not table:
        return [], [f"pwd.pending_perm: DOL's reading of {as_of} has no table of remaining requests"]
    if as_of < PWD_SCORABLE_FROM:
        return [], [f"pwd.pending_perm: DOL's table of {as_of} is from before our check asked older requests "
                    f"(scores from {PWD_SCORABLE_FROM})"]
    ours_source = f"pwd_case_status and pwd_case_events, P-100 requests not decided by the end of {as_of}"
    note = "by the month DOL received each request; DOL's table holds PERM wage requests only"
    scores: list[FigureScore] = []
    for row in table:
        month, theirs = str(row["receiptMonth"]), int(row["remainingRequests"])
        ours = int(ours_by_month.get(month, 0))
        tolerance = max(round(theirs * PENDING_TOLERANCE_SHARE), PWD_MONTH_TOLERANCE_FLOOR)
        scores.append(FigureScore("pwd.pending_perm", f"received {month}", as_of, "requests", ours, theirs, tolerance,
                                  ours_source, source, read_on, note))
    theirs_all = sum(int(r["remainingRequests"]) for r in table)
    ours_all = sum(int(ours_by_month.get(str(r["receiptMonth"]), 0)) for r in table)
    scores.append(FigureScore("pwd.pending_perm", "every receipt month DOL lists", as_of, "requests", ours_all,
                              theirs_all, max(round(theirs_all * PENDING_TOLERANCE_SHARE), PWD_MONTH_TOLERANCE_FLOOR),
                              ours_source, source, read_on, note))
    return scores, []


def month_end(month: str) -> str:
    """'2026-09' as its last day, '2026-09-30'."""
    return f"{month}-{calendar.monthrange(int(month[:4]), int(month[5:7]))[1]:02d}"


def _estimated(form_row: dict) -> float:
    """A form's cases in one month of the sample's figures: every group's estimate summed."""
    return sum(float(g.get("estimated") or 0) for g in (form_row.get("groups") or {}).values() if isinstance(g, dict))


def receipt_month_scores(official: list[dict], sample: dict | None, *, read_on: str | None
                         ) -> tuple[list[FigureScore], list[str]]:
    """USCIS's receipts a month by form (its monthly report to Congress, every way a form is filed; the I-485's lines
    by basis summed) against ours: the cases of that form the sample counts as received that month among the online
    numbers it dates by month (RECEIPT_SCOPE, R4-USCIS step 1).

    Ours is the sample's month figure for the form, every group summed. In a month whose every number was read it's a
    count. In the rest, each walked case counts once and each drawn case stands for its range's unread numbers over the
    range's draws, so the estimate is the numbers issued times the form's weighted share among the answers that hold a
    case, "no case" numbers left out. The tolerance is the form share's Wilson margin among the month's drawn cases,
    times the cases those draws stand for, plus the form's part, by its share, of the month's cases set aside (a case
    whose form wasn't read).

    `official` holds uscis_monthly_forms rows as dicts (month, form, received, source); `sample` is the
    uscis_sample_months document. A month USCIS hasn't reported yet scores nothing and the run says so, and so does a
    month the sample can't count: one it doesn't hold, its own month still filling, or one read in part with no draws."""
    if not sample or not isinstance(sample.get("by_month"), dict) or not sample.get("as_of"):
        return [], ["uscis.receipts: the sample's month figures haven't loaded"]
    if not official:
        return [], ["uscis.receipts: USCIS's monthly report hasn't been read"]
    as_of, by_month = str(sample["as_of"]), sample["by_month"]
    filling = as_of[:7]
    lines: dict[tuple[str, str], list] = {}
    files: dict[str, str] = {}
    for r in official:
        month, form = str(r["month"]), str(r["form"])
        if form in RECEIPT_FORMS:
            lines.setdefault((month, form), []).append(r.get("received"))
            files.setdefault(month, str(r.get("source") or ""))
    scores: list[FigureScore] = []
    skipped: list[str] = []
    for month in sorted({m for m, _ in lines}):
        if month >= filling:
            skipped.append(f"uscis.receipts {month}: the sample's month is still filling (its day is {as_of})")
            continue
        cell = by_month.get(month)
        if not isinstance(cell, dict):
            skipped.append(f"uscis.receipts {month}: the sample holds no cases received that month")
            continue
        forms = {f: v for f, v in cell.items() if not f.startswith("_") and isinstance(v, dict)}
        est = {f: _estimated(v) for f, v in forms.items()}
        total = sum(est.values())
        draws = int(cell.get("_draws") or 0)
        whole = int(cell.get("_whole") or 0) == 1
        if total <= 0:
            skipped.append(f"uscis.receipts {month}: the sample's month holds no case with its form read")
            continue
        if not whole and draws <= 0:
            skipped.append(f"uscis.receipts {month}: the sample read part of the month's numbers and drew none, so it "
                           "has no estimate for the rest")
            continue
        # The cases the month's draws stand for, and the cases set aside with no form read.
        from_draws = sum(e * float(forms[f].get("rest_share") or 0) for f, e in est.items())
        set_aside = float(cell.get("_skipped") or 0)
        how = ("every number in the month's range read" if whole
               else f"estimated from {draws:,} drawn cases, {from_draws / total:.0%} of the month's cases")
        ours_source = f"uscis_sample_months of {as_of}: cases received in {month}, {how}"
        theirs_source = f"USCIS monthly report to Congress, {files.get(month) or 'its file for ' + month}"
        for form in RECEIPT_FORMS:
            got = lines.get((month, form))
            if got is None:
                continue
            blanks = sum(1 for n in got if n is None)
            if blanks:
                skipped.append(f"uscis.receipts.{form} {month}: USCIS printed no receipts on {blanks} of its "
                               f"{len(got)} lines, so no partial sum")
                continue
            ours = est.get(form, 0.0)
            margin = 0.0
            if draws > 0 and from_draws > 0:
                k = int((forms.get(form) or {}).get("drawn_cases") or 0)
                lo, hi = wilson_interval(k, draws) or (0.0, 100.0)
                share = k / draws
                margin = from_draws * max(hi / 100 - share, share - lo / 100)
            tolerance = round(margin + set_aside * ours / total)
            note = RECEIPT_NOTE + ("; USCIS's I-485 lines by basis are summed" if form == "I-485" else "")
            scores.append(FigureScore(f"uscis.receipts.{form}", RECEIPT_SCOPE, month_end(month), "receipts",
                                      round(ours), sum(int(n) for n in got), tolerance, ours_source, theirs_source,
                                      read_on, note))
    newest = max(m for m, _ in lines)
    for month in sorted(by_month):
        if newest < month < filling:
            skipped.append(f"uscis.receipts {month}: USCIS's report for the month isn't out yet (its newest is {newest})")
    return scores, skipped
