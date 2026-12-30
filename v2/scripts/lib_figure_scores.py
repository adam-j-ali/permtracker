"""Our figures scored against the agency's own (D11, Batch 4, Nov 25 2026).

A score sets one figure of ours beside the official one on the same definition, window, day and scope, and says how
far apart they are and whether that's inside the stated tolerance (the scoring rules in .planning's R5 map: same
definition, same window, same as-of day, same scope, DOL's rounding). A late or missing official figure scores
nothing, never zero: these functions return no score and the reason, and the caller records the reason.
score_official_figures.py writes the rows to `figure_scores`; the morning report and the admin page read them.
"""

from __future__ import annotations

import datetime as dt
import math
import re
import statistics
from dataclasses import dataclass

from lib_days import days_between, month_end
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
# A case USCIS counts as pending: the sample's groups still open (waiting, or answering an evidence request).
OPEN_GROUPS = ("waiting", "rfe")
# A month's end is read only from the sample's figures dated within this many days after it: the sample re-checks every
# open case at least every 2 days (Nov 30 2026), so figures dated later count decisions made after the month ended.
MONTH_END_LAG_DAYS = 2
# Where score_official_figures.py keeps each month-end reading, written once and never edited: a month is scored
# against what the sample said at its end, when USCIS's report for it comes out weeks later.
MONTH_ENDS_DOC = "uscis_sample_month_ends"
PENDING_SCOPE = "the sample's online IOE09 numbers received since {since}"
PENDING_NOTE = ("USCIS counts every case pending at the month's end, whatever its receipt month and however it was "
                "filed; ours counts the cases received since {since} whose receipt numbers fall in the online IOE09 "
                "series the sample dates by month: the months before {since} are outside the sample and never "
                "estimated, and a form filed under a paper lockbox number or another IOE series isn't in ours")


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
    # How the line reads: "score" (inside its tolerance or not), "context" (a wider count shown beside a score, by
    # design outside it) or "coverage" (ours is a known part of the agency's count, so the share it covers is the
    # reading, never a pass or fail).
    kind: str = "score"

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
                    read_on, "every status not final, holds and BALCA appeals included", kind="context"),
        FigureScore("perm.pending", "DOL's apparent scope", as_of, "cases", scoped, theirs, tolerance, ours_source,
                    source, read_on, "leaving out cases on hold and at BALCA, which DOL's sheet appears not to count "
                    "(an inference: the sheet defines nothing)"),
    ], []


def averages_day(readings: list[dict]) -> str | None:
    """The day DOL's 'Last N Days' averages run to, from its readings newest first: the as-of day of the first page that
    printed the averages the newest page still prints. DOL moves the page's date without always recomputing them: its
    November 30 2026 page repeated October 31's three (300, 315, 360) while the decisions' own mean had fallen 23 days,
    and October 31's match ours of that day. None when the newest reading has no day."""
    def of(r: dict) -> list[tuple]:
        return [(a.get("determination"), a.get("period"), a.get("calendarDays")) for a in r.get("permAverageDays") or []]
    day = readings[0].get("permAsOf") if readings else None
    for r in readings[1:]:
        if of(r) != of(readings[0]):
            break
        if r.get("permAsOf") and day and r["permAsOf"] < day:
            day = r["permAsOf"]
    return day


def analyst_review_scores(reading: dict, decisions: list[tuple[str, str]], *, history_from: str, source: str,
                          read_on: str | None, averaged_to: str | None = None) -> tuple[list[FigureScore], list[str]]:
    """Our mean days from filing to a decision out of analyst review, over each window DOL averages ('Last 30 Days'
    and so on, ending on DOL's as-of day, or on `averaged_to` when DOL repeats averages from an earlier page:
    `averages_day`), against DOL's average. `decisions` are (filing day, decided day) pairs. A
    window that starts before our history doesn't score: it would hold only part of its decisions."""
    as_of = reading.get("permAsOf")
    if not as_of:
        return [], ["perm.analyst_review: DOL's reading has no as-of day"]
    printed = as_of
    as_of = averaged_to or as_of
    repeats = f"; DOL's {printed} page still prints its {as_of} averages, so they're scored as of {as_of}" if as_of < printed else ""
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
            f"DOL's '{period}' average; ours is the mean over the decisions our daily check saw, withdrawals left out"
            f"{repeats}"))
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
    # Traced Dec 7 2026 (v2/docs/notes/data.md): every request we count as waiting is one DOL's own case-status
    # service answers as in process, each asked daily; DOL's processing-times table counts a little fewer.
    note = ("by the month DOL received each request; the gap is between two of DOL's own counts: its case-status service "
            "answers every request ours counts as still in process, and its table of remaining requests counts a little fewer")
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


def _estimated(form_row: dict) -> float:
    """A form's cases in one month of the sample's figures: every group's estimate summed."""
    return sum(float(g.get("estimated") or 0) for g in (form_row.get("groups") or {}).values() if isinstance(g, dict))


@dataclass(frozen=True)
class _Month:
    """One receipt month of the sample's figures, as both USCIS scores read it."""
    forms: dict
    est: dict
    total: float      # the month's cases with a form read
    draws: int        # the month's drawn numbers the page answered, a number with no case included
    whole: bool       # every number in the month's range read, nothing drawn: a count
    from_draws: float  # the cases the month's draws stand for
    set_aside: float  # the month's cases whose form or step wasn't read


def _month(cell: dict) -> _Month:
    forms = {f: v for f, v in cell.items() if not f.startswith("_") and isinstance(v, dict)}
    est = {f: _estimated(v) for f, v in forms.items()}
    return _Month(forms, est, sum(est.values()), int(cell.get("_draws") or 0), int(cell.get("_whole") or 0) == 1,
                  sum(e * float(forms[f].get("rest_share") or 0) for f, e in est.items()),
                  float(cell.get("_skipped") or 0))


def _form_margin(m: _Month, form: str) -> float:
    """The sampling margin on a form's cases in a month: the Wilson margin of its share among the month's draws, times
    the cases those draws stand for; 0 in a month counted in full."""
    if m.draws <= 0 or m.from_draws <= 0:
        return 0.0
    k = int((m.forms.get(form) or {}).get("drawn_cases") or 0)
    lo, hi = wilson_interval(k, m.draws) or (0.0, 100.0)
    share = k / m.draws
    return m.from_draws * max(hi / 100 - share, share - lo / 100)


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
        m = _month(cell)
        if m.total <= 0:
            skipped.append(f"uscis.receipts {month}: the sample's month holds no case with its form read")
            continue
        if not m.whole and m.draws <= 0:
            skipped.append(f"uscis.receipts {month}: the sample read part of the month's numbers and drew none, so it "
                           "has no estimate for the rest")
            continue
        how = ("every number in the month's range read" if m.whole
               else f"estimated from {m.draws:,} drawn cases, {m.from_draws / m.total:.0%} of the month's cases")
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
            ours = m.est.get(form, 0.0)
            # The form share's Wilson margin, plus its share of the month's cases set aside with no form read.
            tolerance = round(_form_margin(m, form) + m.set_aside * ours / m.total)
            note = RECEIPT_NOTE + ("; USCIS's I-485 lines by basis are summed" if form == "I-485" else "")
            scores.append(FigureScore(f"uscis.receipts.{form}", RECEIPT_SCOPE, month_end(month), "receipts",
                                      round(ours), sum(int(n) for n in got), tolerance, ours_source, theirs_source,
                                      read_on, note, kind="coverage"))
    newest = max(m for m, _ in lines)
    for month in sorted(by_month):
        if newest < month < filling:
            skipped.append(f"uscis.receipts {month}: USCIS's report for the month isn't out yet (its newest is {newest})")
    return scores, skipped


# Where the scorer keeps each finished month's decisions as the sample counted them: the sample's own document holds
# only the month before this one, and USCIS's report for a month can come out later than that.
MONTH_TOTALS_DOC = "uscis_sample_month_totals"
DECISION_SCOPE = "the sample's online cases, by the day on USCIS's notice"


def keep_month_totals(month_doc: dict | None, held: dict[str, dict]) -> dict[str, dict]:
    """`held` ({month: {form: [approved, denied]}}) with the finished month of 'uscis_sample_month_so_far' in it: its
    'before', read again by the ingest while its last days could still grow."""
    before = (month_doc or {}).get("before")
    if not before or before.get("to") != month_end(str(before.get("month"))):
        return held
    totals = {form: [sum(int(d[0]) for d in f["days"]), sum(int(d[1]) for d in f["days"])]
              for form, f in before["forms"].items() if form}
    return {**held, str(before["month"]): totals}


def month_decision_scores(official: list[dict], held: dict[str, dict], *, read_on: str | None
                          ) -> tuple[list[FigureScore], list[str]]:
    """USCIS's approvals and denials a month by form (its lines by basis summed) against the sample's own for the month.
    Ours holds the online cases alone, so it's a known part of USCIS's count and the share it covers is the reading. A
    part can't be bigger than the whole: more of ours than USCIS's is scored, outside, because something was counted
    twice or dated in the wrong month."""
    scores: list[FigureScore] = []
    skipped: list[str] = []
    if not held:
        return [], ["uscis.approved: no month the sample watched whole has finished yet"]
    for month in sorted(held):
        rows = [r for r in official if str(r["month"]) == month]
        if not rows:
            skipped.append(f"uscis.approved {month}: USCIS's report for the month isn't out yet")
            continue
        for form, (approved, denied) in sorted(held[month].items()):
            mine = [r for r in rows if str(r["form"]) == form]
            for what, ours, field in (("approved", approved, "approved"), ("denied", denied, "denied")):
                got = [r.get(field) for r in mine]
                if not got:
                    continue
                if any(n is None for n in got):
                    skipped.append(f"uscis.{what}.{form} {month}: USCIS left a line blank, so no partial sum")
                    continue
                theirs = sum(int(n) for n in got)
                scores.append(FigureScore(
                    f"uscis.{what}.{form}", DECISION_SCOPE, month_end(month), "cases", ours, theirs, 0,
                    f"uscis_sample_events, decided in {month}",
                    f"USCIS monthly report to Congress, {mine[0].get('source') or 'its file for ' + month}", read_on,
                    "USCIS counts paper cases too; ours counts only the online cases the sample checks, each on the day "
                    "of USCIS's notice, so it can only be a part of USCIS's count",
                    kind="score" if ours > theirs else "coverage"))
    return scores, skipped


def month_end_reading(sample: dict | None, month: str) -> tuple[dict | None, str | None]:
    """The sample's open cases at `month`'s end, by form (R4-USCIS step 2): every case still waiting or answering an
    evidence request among those received from the sample's first receipt month through `month`, read from its month
    figures (perm_docs 'uscis_sample_months') when they're dated within MONTH_END_LAG_DAYS after the month's end.

    Each form's open count carries two allowances. Sampling, for months estimated from draws: the open share's Wilson
    range within the form (its groups' low and high, as the export gives them) times the form's cases, plus the open
    share of the form's own margin (the Wilson margin of its share among the month's draws, as in the receipts score);
    months are drawn apart, so their margins add in quadrature. And set aside: each month's cases whose form or step
    wasn't read, shared out by the form's open share of the month's cases. A form a month doesn't show is 0 there, open
    to every case of it the month's draws can't rule out.

    Returns (reading, None), or (None, why) when the figures can't read that month's end: none loaded, dated before it
    or too long after, or a month in the window read in part with no draws (never a short count)."""
    if not sample or not isinstance(sample.get("by_month"), dict) or not sample.get("as_of"):
        return None, "the sample's month figures haven't loaded"
    as_of, end = str(sample["as_of"]), month_end(month)
    lag = (dt.date.fromisoformat(as_of) - dt.date.fromisoformat(end)).days
    if lag <= 0:
        return None, f"the sample's figures of {as_of} are from before the end of {month}"
    if lag > MONTH_END_LAG_DAYS:
        return None, (f"the sample's figures of {as_of} are {lag} days after the end of {month}; a reading needs them "
                      f"within {MONTH_END_LAG_DAYS}, before decisions made since count as never pending")
    window = sorted(k for k, v in sample["by_month"].items()
                    if re.fullmatch(r"\d{4}-\d{2}", str(k)) and k <= month and isinstance(v, dict))
    if not window:
        return None, f"the sample holds no cases received by the end of {month}"
    forms = {f: {"open": 0.0, "sampling": 0.0, "set_aside": 0.0} for f in RECEIPT_FORMS}
    estimated = 0
    for key in window:
        m = _month(sample["by_month"][key])
        if not m.whole and m.draws <= 0:
            return None, (f"the sample read part of {key}'s numbers and drew none, so it has no estimate for the rest "
                          "of that month")
        estimated += not m.whole
        for form, acc in forms.items():
            row = m.forms.get(form)
            if row is None:
                margin, open_n = _form_margin(m, form), 0.0
            else:
                groups = {g: v for g, v in (row.get("groups") or {}).items() if isinstance(v, dict)}
                open_n = sum(float(groups.get(g, {}).get("estimated") or 0) for g in OPEN_GROUPS)
                spread = sum(_spread(v) for g, v in groups.items() if g in OPEN_GROUPS)
                cases = m.est.get(form, 0.0)
                margin = cases * spread + (open_n / cases if cases else 0.0) * _form_margin(m, form)
            acc["open"] += open_n
            acc["sampling"] = math.hypot(acc["sampling"], margin)
            acc["set_aside"] += m.set_aside * open_n / m.total if m.total else 0.0
    return {"month": month, "as_of": as_of, "since": window[0], "months": len(window), "estimated_months": estimated,
            "forms": {f: {k: round(v, 1) for k, v in acc.items()} for f, acc in forms.items()}}, None


def keep_month_end(sample: dict | None, held: dict[str, dict]) -> tuple[dict[str, dict], str | None, str | None]:
    """The month-end readings with the month just ended (the one before the sample's figures' month) added, if it isn't
    held yet and the figures can read it. A reading once kept is never rewritten: a month is scored against what the
    sample said at its end. Returns (readings, the month kept or None, why none was kept or None)."""
    if not sample or not sample.get("as_of"):
        return held, None, None
    just_ended = (dt.date.fromisoformat(str(sample["as_of"])[:7] + "-01") - dt.timedelta(days=1)).isoformat()[:7]
    if just_ended in held:
        return held, None, None
    reading, why = month_end_reading(sample, just_ended)
    if reading is None:
        return held, None, f"uscis.pending: no reading kept at the end of {just_ended}: {why}"
    return {**held, just_ended: reading}, just_ended, None


# What the months-ahead sum (src/lib/monthAhead.ts) read at each month's end, one document a month: written once, so an
# answer given then can be worked out again later and graded against where the same filing months stand.
MONTH_SHARES_PREFIX = "uscis_month_shares:"
# The filing months kept, newest first: the 30 a reader picks from, and the older ones the sum steps through and is
# checked on.
SHARE_MONTHS_KEPT = 45


def month_shares(sample: dict | None, odds: dict | None) -> tuple[str | None, dict | None, str | None]:
    """The month just ended, and what the months-ahead sum reads as it stood then: each form's cases counted and the
    share still open by filing month (perm_docs 'uscis_sample_months'), and who was decided out of the cases waiting
    (perm_docs 'uscis_open_odds'). Both keep their own shape, so the sum reads them as it reads today's. Figures dated
    past MONTH_END_LAG_DAYS after the month's end hold decisions made since, and keep nothing.

    Returns (month, document, None), or (month or None, None, why)."""
    if not sample or not sample.get("as_of") or not isinstance(sample.get("by_month"), dict):
        return None, None, "uscis.months_ahead: the sample's month figures haven't loaded"
    as_of = str(sample["as_of"])
    month = (dt.date.fromisoformat(as_of[:7] + "-01") - dt.timedelta(days=1)).isoformat()[:7]
    lag = days_between(month_end(month), as_of)
    if lag > MONTH_END_LAG_DAYS:
        return month, None, f"uscis.months_ahead: the sample's figures of {as_of} are {lag} days after the end of {month}"
    if not odds or not odds.get("forms"):
        return month, None, "uscis.months_ahead: the cases decided out of those waiting haven't been worked out"
    by_month = {}
    for key in sorted((k for k in sample["by_month"] if k <= month), reverse=True)[:SHARE_MONTHS_KEPT]:
        by_month[key] = {
            form: {"counted": f["counted"],
                   "groups": {g: {"share": f["groups"][g]["share"]} for g in OPEN_GROUPS if g in f["groups"]}}
            for form, f in sample["by_month"][key].items()
            if not form.startswith("_") and isinstance(f, dict) and f.get("counted")}
    # The I-485 kinds' months and rows (M4980), when the night's load has written them.
    by_kind = {k: {"kinds": d["kinds"]} if d.get("kinds") else {} for k, d in (("sample", sample), ("odds", odds))}
    return month, {"sample": {"as_of": as_of, "groups": list(sample.get("groups") or []), "by_month": by_month,
                              **by_kind["sample"]},
                   "odds": {"from": odds["from"], "to": odds["to"], "forms": odds["forms"], **by_kind["odds"]}}, None


@dataclass(frozen=True)
class FigureWait:
    """A figure the method names that scores nothing yet, and why, for the scorecard (figure_score_waits)."""
    figure: str
    scope: str
    reason: str


# The day the sample began re-reading the cases it drew at random, so a decision could be seen happening (Nov 22 2026).
DECISIONS_WATCHED_FROM = "Nov 22 2026"
# The first month the sample watched from its first day to its last: decisions are watched from Nov 22 2026, so December.
FIRST_WHOLE_MONTH = "2026-12"
# USCIS's monthly report also prints each form's approvals, denials, cases pending over six months and average months
# from receipt to completion. Counts of those are no fair match for ours (the sample reads only its own receipt
# numbers), but three figures made from them are, whatever the scope: the denial share among the month's decisions,
# the share pending at the month's end received over six months before, and the mean months from receipt to decision.
# Ours are the sample's month estimates, frozen on the 1st after each month and never rewritten (perm_docs
# 'uscis_sample_month_estimates'), from its rolling group: cases drawn at random from the online numbers and watched to
# their decision, dated by the day on USCIS's notice.
ESTIMATES_DOC = "uscis_sample_month_estimates"
ESTIMATE_SCOPE = "the sample's rolling group: cases drawn at random from the online numbers, watched to their decision"
ESTIMATE_NOTE = ("USCIS counts every case of the form however it was filed; ours is the sample's rolling group, cases "
                 "drawn at random from the online receipt numbers and looked at again each week, each decision dated by "
                 "USCIS's notice, so a share or a time can differ where paper filings differ")
# A share or a mean from fewer of the group's cases than this is too loose to score.
MIN_ESTIMATE_N = 20
Z95 = 1.96
ESTIMATE_WAIT = ("these are the sample's month estimates, from its rolling group: cases drawn at random and watched to "
                 "each decision, dated by the day on USCIS's notice, since " + DECISIONS_WATCHED_FROM + ". A month's "
                 "estimates are frozen on the 1st after it, and the first month watched whole is " + FIRST_WHOLE_MONTH
                 + ", frozen Jan 1 2027 and scored when USCIS reports it (its newest report is for {newest})")


def uscis_waits(official: list[dict], readings: dict[str, dict], scored: set[str]) -> list[FigureWait]:
    """The USCIS figures R4-USCIS's method names that scored nothing this run, one row per form with why: pending at a
    month's end (step 2) until a month-end reading meets a month USCIS reported, and the month estimates (the denial
    share, the share pending over six months, the average processing time; steps 3 and 4), which wait for a month
    watched whole. `scored` holds the figures that scored."""
    reported = sorted({str(r["month"]) for r in official if str(r.get("form")) in RECEIPT_FORMS})
    newest = reported[-1] if reported else None
    if newest is None:
        pending_why = estimate_why = "USCIS's monthly report hasn't been read"
    else:
        if not readings:
            pending_why = (f"the sample keeps a reading of its open cases at each month's end, from its figures dated "
                           f"within {MONTH_END_LAG_DAYS} days after it, and none is kept yet; USCIS's newest report is "
                           f"for {newest}")
        elif min(readings) > newest:
            pending_why = (f"the sample's first reading at a month's end is for {min(readings)}, and USCIS's newest "
                           f"report is for {newest}: it scores when USCIS reports {min(readings)}, about seven weeks "
                           "after that month ends")
        else:
            pending_why = (f"no month USCIS has reported (its newest is {newest}) has both a pending count and a "
                           "reading of the sample at its end")
        estimate_why = ESTIMATE_WAIT.format(newest=newest)
    waits: list[FigureWait] = []
    for family, scope, why in (("uscis.pending", "cases open at the month's end", pending_why),
                               ("uscis.denied_share", "denials among the month's approvals and denials", estimate_why),
                               ("uscis.pending_6mo_share", "cases pending at the month's end received over six months "
                                                           "before", estimate_why),
                               ("uscis.processing_months", "months from receipt to completion, over the month's "
                                                           "completions", estimate_why)):
        waits += [FigureWait(f"{family}.{form}", scope, why) for form in RECEIPT_FORMS
                  if f"{family}.{form}" not in scored]
    return waits



def _sums(rows: list[dict], *keys: str) -> list[float] | None:
    """Each key summed over USCIS's lines (the I-485's bases), or None when any line printed no figure for one."""
    if any(r.get(k) is None for r in rows for k in keys):
        return None
    return [float(sum(r[k] for r in rows)) for k in keys]


def _share_tolerance(sh: dict) -> float:
    """A share's tolerance in points: the wider side of its Wilson interval."""
    v = float(sh["value"])
    return 100 * max(float(sh["high"]) - v, v - float(sh["low"]))


def month_estimate_scores(official: list[dict], estimates: dict | None, *, read_on: str | None
                          ) -> tuple[list[FigureScore], list[str]]:
    """USCIS's monthly report against the sample's frozen month estimates, for each month watched whole and reported:
    the denial share (USCIS's denials over its approvals and denials), the share of cases pending at the month's end
    received over six months before, and the mean months from receipt to decision (USCIS's average processing time,
    its lines by basis weighted by their completions). The I-485's lines by basis are summed. A share's tolerance is
    the wider side of its Wilson interval, a mean's 1.96 standard errors; a figure from fewer than MIN_ESTIMATE_N of
    the group's cases, a mean with no spread (frozen before Dec 8 2026), and a blank in USCIS's line score nothing,
    each said. `official` holds uscis_monthly_forms rows as dicts; `estimates` is the uscis_sample_month_estimates
    document."""
    if not estimates or not isinstance(estimates.get("months"), dict):
        return [], ["uscis.month_estimates: the sample's frozen month estimates haven't loaded"]
    skipped = [f"uscis.month_estimates: a frozen file the sample couldn't read, {u}" for u in estimates.get("unread") or []]
    lines: dict[tuple[str, str], list[dict]] = {}
    files: dict[str, str] = {}
    for r in official:
        month, form = str(r["month"]), str(r["form"])
        if form in RECEIPT_FORMS:
            lines.setdefault((month, form), []).append(r)
            files.setdefault(month, str(r.get("source") or ""))
    reported = {m for m, _ in lines}
    newest = max(reported) if reported else "not read"
    scores: list[FigureScore] = []
    for month, doc in sorted(estimates["months"].items()):
        if month < FIRST_WHOLE_MONTH:
            skipped.append(f"uscis.month_estimates {month}: the group watched decisions only from "
                           f"{DECISIONS_WATCHED_FROM}, so the month isn't whole")
            continue
        if month not in reported:
            skipped.append(f"uscis.month_estimates {month}: USCIS's report for the month isn't out yet (its newest "
                           f"is {newest})")
            continue
        forms = doc.get("forms") if isinstance(doc, dict) else None
        if not isinstance(forms, dict):
            skipped.append(f"uscis.month_estimates {month}: the frozen document holds no forms")
            continue
        ours_source = (f"the sample's estimates for {month}, frozen after it, from answers {doc.get('answers_from') or '?'} "
                       f"to {doc.get('answers_to') or '?'}")
        theirs_source = f"USCIS monthly report to Congress, {files.get(month) or 'its file for ' + month}"
        for form in RECEIPT_FORMS:
            got = lines.get((month, form))
            if not got:
                continue
            mine = forms.get(form) if isinstance(forms.get(form), dict) else {}
            note = ESTIMATE_NOTE + ("; USCIS's I-485 lines by basis are summed" if form == "I-485" else "")

            def score(family: str, unit: str, ours: float, theirs: float, tolerance: float, digits: int) -> None:
                scores.append(FigureScore(f"{family}.{form}", ESTIMATE_SCOPE, month_end(month), unit,
                                          round(ours, digits), round(theirs, digits), round(tolerance, digits),
                                          ours_source, theirs_source, read_on, note))

            def blank(family: str, what: str) -> None:
                skipped.append(f"{family}.{form} {month}: USCIS printed no {what} on a line of the form, so no share")

            def few(family: str, n: int, what: str) -> None:
                skipped.append(f"{family}.{form} {month}: the group saw {n} {what} of the form, fewer than "
                               f"{MIN_ESTIMATE_N}")

            # The denial share among the month's decisions.
            sums = _sums(got, "approved", "denied")
            sh = mine.get("denied_share") or {}
            n = int(sh.get("n") or 0)
            if sums is None:
                blank("uscis.denied_share", "approvals or denials")
            elif sum(sums) <= 0:
                skipped.append(f"uscis.denied_share.{form} {month}: USCIS reported no decisions of the form")
            elif n < MIN_ESTIMATE_N or sh.get("value") is None:
                few("uscis.denied_share", n, "decisions")
            else:
                score("uscis.denied_share", "percent", 100 * float(sh["value"]), 100 * sums[1] / sum(sums),
                      _share_tolerance(sh), 1)

            # The share pending at the month's end received over six months before.
            sums = _sums(got, "pending", "pending_6mo")
            sh = mine.get("pending_over_6mo") or {}
            n = int(sh.get("n") or 0)
            if sums is None:
                blank("uscis.pending_6mo_share", "pending count or pending over six months")
            elif sums[0] <= 0:
                skipped.append(f"uscis.pending_6mo_share.{form} {month}: USCIS reported nothing pending of the form")
            elif n < MIN_ESTIMATE_N or sh.get("value") is None:
                few("uscis.pending_6mo_share", n, "pending cases")
            else:
                score("uscis.pending_6mo_share", "percent", 100 * float(sh["value"]), 100 * sums[1] / sums[0],
                      _share_tolerance(sh), 1)

            # The mean months from receipt to decision, USCIS's lines weighted by their completions.
            mtd = mine.get("months_to_decision") or {}
            n, mean, sd = int(mtd.get("n") or 0), mtd.get("mean"), mtd.get("sd")
            weights = [(r.get("avg_months"), r.get("approved"), r.get("denied")) for r in got]
            if any(a is None or ap is None or de is None for a, ap, de in weights):
                skipped.append(f"uscis.processing_months.{form} {month}: USCIS printed no average or no completions on "
                               "a line of the form")
            elif sum(ap + de for _, ap, de in weights) <= 0:
                skipped.append(f"uscis.processing_months.{form} {month}: USCIS reported no completions of the form")
            elif sd is None:
                skipped.append(f"uscis.processing_months.{form} {month}: the frozen months carry no spread, so no "
                               "margin to score them with")
            elif n < MIN_ESTIMATE_N or mean is None:
                few("uscis.processing_months", n, "decisions")
            else:
                done = sum(ap + de for _, ap, de in weights)
                theirs = sum(a * (ap + de) for a, ap, de in weights) / done
                score("uscis.processing_months", "months", float(mean), theirs, Z95 * float(sd) / math.sqrt(n), 2)
    return scores, skipped

def _spread(group: dict) -> float:
    """How far a group's share can sit from its estimate within its Wilson range (0 for a count)."""
    share = float(group.get("share") or 0)
    low = float(group["low"]) if group.get("low") is not None else share
    high = float(group["high"]) if group.get("high") is not None else share
    return max(high - share, share - low)


def pending_month_end_scores(official: list[dict], readings: dict[str, dict], *, read_on: str | None
                             ) -> tuple[list[FigureScore], list[str]]:
    """USCIS's cases pending at a month's end by form (its monthly report to Congress, every receipt month and every
    way a form is filed; the I-485's lines by basis summed) against the sample's open cases at that month's end
    (month_end_reading, kept in MONTH_ENDS_DOC), "of the receipts since" the sample's first month (R4-USCIS step 2).

    `official` holds uscis_monthly_forms rows as dicts (month, form, pending, source); `readings` maps a month to its
    reading. A month USCIS reported with no reading of ours at its end scores nothing (named in one line), and so does a
    reading whose month USCIS hasn't reported yet, and a form whose lines USCIS left blank."""
    if not official:
        return [], ["uscis.pending: USCIS's monthly report hasn't been read"]
    lines: dict[tuple[str, str], list] = {}
    files: dict[str, str] = {}
    for r in official:
        month, form = str(r["month"]), str(r["form"])
        if form in RECEIPT_FORMS:
            lines.setdefault((month, form), []).append(r.get("pending"))
            files.setdefault(month, str(r.get("source") or ""))
    reported = sorted({m for m, _ in lines})
    scores: list[FigureScore] = []
    skipped: list[str] = []
    unread = [m for m in reported if m not in readings]
    if unread:
        span = unread[0] if len(unread) == 1 else f"{unread[0]} to {unread[-1]}"
        first = (f"its first reading is at the end of {min(readings)}" if readings
                 else "it has no reading at a month's end yet")
        skipped.append(f"uscis.pending: no reading of the sample at the end of {len(unread)} month"
                       f"{'' if len(unread) == 1 else 's'} USCIS reported ({span}); {first}")
    for month in sorted(readings):
        if month not in reported:
            skipped.append(f"uscis.pending {month}: USCIS's report for the month isn't out yet (its newest is "
                           f"{reported[-1]})")
            continue
        reading = readings[month]
        since = str(reading["since"])
        ours_source = (f"uscis_sample_months of {reading['as_of']}, read at the end of {month}: cases waiting or "
                       f"answering an evidence request, received {since} to {month} ({reading['months']} months, "
                       f"{reading['estimated_months']} estimated from draws)")
        theirs_source = f"USCIS monthly report to Congress, {files.get(month) or 'its file for ' + month}"
        for form in RECEIPT_FORMS:
            got = lines.get((month, form))
            if got is None:
                continue
            blanks = sum(1 for n in got if n is None)
            if blanks:
                skipped.append(f"uscis.pending.{form} {month}: USCIS printed no pending count on {blanks} of its "
                               f"{len(got)} lines, so no partial sum")
                continue
            ours = reading["forms"].get(form) or {"open": 0.0, "sampling": 0.0, "set_aside": 0.0}
            note = PENDING_NOTE.format(since=since) + ("; USCIS's I-485 lines by basis are summed"
                                                       if form == "I-485" else "")
            scores.append(FigureScore(f"uscis.pending.{form}", PENDING_SCOPE.format(since=since), month_end(month),
                                      "cases", round(float(ours["open"])), sum(int(n) for n in got),
                                      round(float(ours["sampling"]) + float(ours["set_aside"])), ours_source,
                                      theirs_source, read_on, note, kind="coverage"))
    return scores, skipped
