#!/usr/bin/env python3
"""Score our figures against the agency's own (DOL's and USCIS's), into figure_scores (D11, Batch 4, Nov 25 2026).

    python3 scripts/score_official_figures.py [--dry-run]

Seven kinds of score so far, each on the official figure's own definition, window, day and scope (lib_figure_scores.py):
- our census of open PERM cases against "applications remaining" on the day of DOL's newest Selected Statistics sheet
  (perm_docs['dol_selected_statistics'], from ingest_dol_selected_stats.py), counted two ways;
- our mean days to a decision out of analyst review against DOL's "Last 30 Days" (and longer) averages on its
  processing-times page (processing_time_readings), over each window our history covers;
- our PERM wage requests (P-100) still waiting on DOL's day, by receipt month, against the same page's table of
  remaining requests, from DOL's Nov 30 2026 table on (PWD_SCORABLE_FROM);
- the USCIS sample's cases received in a month, by form, against USCIS's receipts that month in its monthly report to
  Congress (uscis_monthly_forms, the I-485's bases summed), on the online numbers the sample dates by month
  (perm_docs['uscis_sample_months']); USCIS counts every way a form is filed, and each row says what ours leaves out;
- the sample's open cases at a month's end, by form, "of the receipts since" its first month, against the same report's
  pending: the month's end is read from the sample's figures dated within two days after it, kept in
  perm_docs['uscis_sample_month_ends'] (written once a month, never edited), and scored when USCIS reports that month;
- the sample's frozen month estimates (perm_docs['uscis_sample_month_estimates']) against the same report, for each month
  the sample watched whole: the denial share, the share pending over six months, and the months from receipt to
  decision against USCIS's average processing time, each a share or a time, so fair whatever the scope;
- nothing yet for the months-ahead answers, only what they stood on at each month's end, kept once a month in
  perm_docs['uscis_month_shares:<month>'] so they can be graded once their months have passed;
- the approvals and denials the sample saw in a month, by the day on USCIS's notice, against USCIS's own for the month:
  a known part of them, and outside if it's ever more.
The USCIS figures the method names that score nothing (pending before its first reading meets a report, the month
estimates before a month watched whole is reported) go to figure_score_waits with why, rewritten whole each run.
A missing or late official figure scores nothing and the run says why. One row per figure, scope and as-of day,
rewritten when recomputed. The server's daily quarterly job runs it after the sheet reader.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_case_status_direct import HISTORY_FROM, SOURCE as DIRECT_SOURCE  # noqa: E402
from lib_figure_scores import (  # noqa: E402
    ESTIMATES_DOC,
    MONTH_ENDS_DOC,
    MONTH_SHARES_PREFIX,
    MONTH_TOTALS_DOC,
    PWD_SCORABLE_FROM,
    FigureScore,
    analyst_review_scores,
    averages_day,
    keep_month_end,
    keep_month_totals,
    month_decision_scores,
    month_estimate_scores,
    month_shares,
    pending_month_end_scores,
    pending_scores,
    pwd_pending_scores,
    receipt_month_scores,
    uscis_waits,
)
from lib_gov_data import log  # noqa: E402
from lib_holidays import decided_on, dol_day_starts  # noqa: E402

SCRIPT = "score_official_figures.py"
DAY_MS = 86_400_000
DDL = [
    """CREATE TABLE IF NOT EXISTS figure_scores (
        figure TEXT NOT NULL, scope TEXT NOT NULL, as_of TEXT NOT NULL, unit TEXT NOT NULL,
        ours REAL NOT NULL, theirs REAL NOT NULL, tolerance REAL NOT NULL, gap REAL NOT NULL, gap_pct REAL,
        within INTEGER NOT NULL, ours_source TEXT NOT NULL, theirs_source TEXT NOT NULL, theirs_read_on TEXT,
        note TEXT, computed_at INTEGER NOT NULL, kind TEXT,
        PRIMARY KEY (figure, scope, as_of))""",
    # The figures the method names that can't score yet, each with why; rewritten whole on every run.
    """CREATE TABLE IF NOT EXISTS figure_score_waits (
        figure TEXT NOT NULL, scope TEXT NOT NULL, reason TEXT NOT NULL, computed_at INTEGER NOT NULL,
        PRIMARY KEY (figure, scope))""",
]
WAIT_INSERT = "INSERT INTO figure_score_waits (figure, scope, reason, computed_at) VALUES (?, ?, ?, ?)"
UPSERT = """INSERT INTO figure_scores (figure, scope, as_of, unit, ours, theirs, tolerance, gap, gap_pct, within,
    ours_source, theirs_source, theirs_read_on, note, computed_at, kind)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (figure, scope, as_of) DO UPDATE SET unit = excluded.unit, ours = excluded.ours,
    theirs = excluded.theirs, tolerance = excluded.tolerance, gap = excluded.gap, gap_pct = excluded.gap_pct,
    within = excluded.within, ours_source = excluded.ours_source, theirs_source = excluded.theirs_source,
    theirs_read_on = excluded.theirs_read_on, note = excluded.note, computed_at = excluded.computed_at,
    kind = excluded.kind"""


def row_of(s: FigureScore, now_ms: int) -> list:
    return [s.figure, s.scope, s.as_of, s.unit, s.ours, s.theirs, s.tolerance, s.gap, s.gap_pct, int(s.within),
            s.ours_source, s.theirs_source, s.theirs_read_on, s.note, now_ms, s.kind]


# What DOL's "remaining requests" table counts: requests awaiting a first determination. A redetermination or a
# Center Director review is a request DOL already decided once, and DOL lists those apart.
PWD_WAITING_FIRST = ("IN PROCESS", "RFI ISSUED")


def pwd_day_end_ms(as_of: str) -> int:
    """The moment DOL's day `as_of` ends on our clock: when its next day begins (lib_holidays, the boundary decided_on
    reads). A determination our pass before 7 AM first saw is DOL's work of the day before, so it wasn't waiting at that
    day's end: cut at midnight, 47 of August's requests DOL decided on Nov 30 2026 counted as waiting that night."""
    return int(dol_day_starts(dt.date.fromisoformat(as_of) + dt.timedelta(days=1)).timestamp() * 1000)


def pwd_waiting_by_month(db, first: str, as_of: str, end_ms: int) -> dict[str, int]:
    """PERM wage requests (P-100) awaiting a first determination at the end of DOL's day (`end_ms`), by the month DOL
    received them. A request's status then is the status it left at its first change after that moment, or its status
    now when it hasn't changed since (Dec 6 2026: counting every request not final read June 70 against DOL's 7). The
    `+` keeps the read on the filing-day index: by the number's range it read every P-100 request ever filed."""
    from lib_db import query_rows  # noqa: PLC0415 - imported where used, as main() does
    marks = ",".join("?" * len(PWD_WAITING_FIRST))
    return {str(m): int(n) for m, n in query_rows(db, f"""
        SELECT m, COUNT(*) FROM (
          SELECT substr(s.filing_date, 1, 7) AS m,
                 COALESCE((SELECT e.from_status FROM pwd_case_events e
                            WHERE e.case_number = s.case_number AND e.changed_at >= ?
                            ORDER BY e.changed_at LIMIT 1), s.current_status) AS then_status
            FROM pwd_case_status s
           WHERE s.filing_date >= ? AND s.filing_date <= ?
             AND +s.case_number >= 'P-100-' AND +s.case_number < 'P-100.')
         WHERE then_status IN ({marks})
         GROUP BY m""", [end_ms, first, as_of, *PWD_WAITING_FIRST])}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="score and print, write nothing")
    args = ap.parse_args()
    started = time.time()
    from lib_db import Database, et_date, query_rows, read_doc  # noqa: E402

    db = Database()
    scores: list[FigureScore] = []
    skipped: list[str] = []

    sheet_doc = read_doc(db, "dol_selected_statistics") or {}
    sheet = sheet_doc.get("perm")
    if not sheet:
        skipped.append("perm.pending: DOL's Selected Statistics haven't been read yet")
    else:
        census = [(str(s), int(n)) for s, n in query_rows(
            db, "SELECT status, n FROM perm_census_days WHERE day = ? AND is_final = 0", [sheet["asOf"]])]
        source = (sheet_doc.get("sources") or {}).get("perm", {}).get("url") or "DOL's PERM Selected Statistics"
        got, why = pending_scores(sheet, census, source=source, read_on=sheet_doc.get("readOn"))
        scores += got
        skipped += why

    # A year of readings: far enough back to find the page that first printed the averages DOL still prints.
    reading_rows = query_rows(db, "SELECT json, fetched_at FROM processing_time_readings ORDER BY fetched_at DESC LIMIT 24")
    averaged_to = None
    if not reading_rows:
        skipped.append("perm.analyst_review: no reading of DOL's processing-times page")
    else:
        reading = json.loads(reading_rows[0][0])
        as_of = reading.get("permAsOf")
        if as_of:
            averaged_to = averages_day([json.loads(r[0]) for r in reading_rows]) or as_of
            end_ms = int(dt.datetime.fromisoformat(averaged_to).replace(tzinfo=dt.timezone.utc).timestamp()) * 1000
            # Every decision out of analyst review the check saw within 181 days before DOL's day and 2 after; the
            # day each counts on is D5's one rule (decided_on), and each window keeps its own days.
            rows = query_rows(db, """
                SELECT r.filing_date, MIN(e.changed_at) FROM perm_case_events e
                  JOIN perm_live_recent r ON r.case_number = e.case_number
                 WHERE e.from_status = 'ANALYST REVIEW' AND e.changed_at >= ? AND e.changed_at < ?
                   AND e.to_final = 1 AND e.source = ? AND e.to_status NOT LIKE 'WITHDRAWN%'
                 GROUP BY e.case_number""", [end_ms - 181 * DAY_MS, end_ms + 2 * DAY_MS, DIRECT_SOURCE])
            decisions = [(str(f)[:10], decided_on(int(t)).isoformat()) for f, t in rows if f and t]
            source = reading.get("sourceUrl") or "https://flag.dol.gov/processingtimes"
            read_on = et_date(int(reading_rows[0][1]))
            got, why = analyst_review_scores(reading, decisions, history_from=HISTORY_FROM, source=source,
                                             read_on=read_on, averaged_to=averaged_to)
            scores += got
            skipped += why
        else:
            skipped.append("perm.analyst_review: DOL's reading has no as-of day")

        pwd_as_of = reading.get("pwdAsOf")
        table = reading.get("pwdPermBacklog") or []
        ours_by_month: dict[str, int] = {}
        # Count only when the table can score: a table from before the fix scores nothing, and says so below.
        if pwd_as_of and table and pwd_as_of >= PWD_SCORABLE_FROM:
            first = min(str(r["receiptMonth"]) for r in table) + "-01"
            ours_by_month = pwd_waiting_by_month(db, first, pwd_as_of, pwd_day_end_ms(pwd_as_of))
        got, why = pwd_pending_scores(reading, ours_by_month, source=reading.get("sourceUrl")
                                      or "https://flag.dol.gov/processingtimes", read_on=et_date(int(reading_rows[0][1])))
        scores += got
        skipped += why

    # USCIS's receipts a month by form (its monthly report to Congress) against the sample's month figures. The
    # report's table is a few hundred rows; the sample's document is its month figures, one read.
    def num(v, kind=int):
        return None if v is None or v == "" else kind(v)

    official = [{"month": str(m), "form": str(f), "received": num(n), "pending": num(p), "approved": num(a),
                 "denied": num(d), "pending_6mo": num(p6), "avg_months": num(avg, float), "source": str(src)}
                for m, f, n, p, a, d, p6, avg, src in query_rows(
                    db, "SELECT month, form, received, pending, approved, denied, pending_6mo, avg_months, source "
                        "FROM uscis_monthly_forms")]
    read_rows = query_rows(db, "SELECT computed_at FROM perm_docs WHERE key = 'uscis_monthly_forms'")
    uscis_read_on = et_date(read_rows[0][0]) if read_rows else None
    sample = read_doc(db, "uscis_sample_months")
    got, why = receipt_month_scores(official, sample, read_on=uscis_read_on)
    scores += got
    skipped += why

    # USCIS's pending at a month's end against the sample's open cases at that month's end. The sample's figures say
    # where each case stands now, so the month just ended is read the day its figures are dated within
    # MONTH_END_LAG_DAYS of its end, and kept: USCIS reports that month weeks later.
    held, new_end, why_not = keep_month_end(sample, dict((read_doc(db, MONTH_ENDS_DOC) or {}).get("months") or {}))
    if new_end:
        reading = held[new_end]
        each = "; ".join(f"{f} {v['open']:,.0f} open, within {v['sampling'] + v['set_aside']:,.0f}"
                         for f, v in reading["forms"].items())
        log(f"  {'would keep' if args.dry_run else 'keeping'} the sample's reading at the end of {new_end}, from its "
            f"figures of {reading['as_of']}, receipts since {reading['since']}: {each}")
    if why_not:
        skipped.append(why_not)
    got, why = pending_month_end_scores(official, held, read_on=uscis_read_on)
    scores += got
    skipped += why
    # The sample's frozen month estimates against the same report: the denial share, the share pending over six months and
    # the months from receipt to decision, for each month the sample watched whole and USCIS has reported.
    got, why = month_estimate_scores(official, read_doc(db, ESTIMATES_DOC), read_on=uscis_read_on)
    scores += got
    skipped += why
    # USCIS's approvals and denials in a month against the ones the sample saw, once a month it watched whole is reported.
    kept = dict((read_doc(db, MONTH_TOTALS_DOC) or {}).get("months") or {})
    totals = keep_month_totals(read_doc(db, "uscis_sample_month_so_far"), kept)
    got, why = month_decision_scores(official, totals, read_on=uscis_read_on)
    scores += got
    skipped += why
    # What the months-ahead sum stood on at the end of the month just ended, kept once: its answers are graded from it
    # when their three, six and twelve months have passed.
    ended, shares, why_not = month_shares(sample, read_doc(db, "uscis_open_odds"))
    shares_key = f"{MONTH_SHARES_PREFIX}{ended}"
    if ended and read_doc(db, shares_key):
        shares = why_not = None
    if shares:
        log(f"  {'would keep' if args.dry_run else 'keeping'} the shares decided by filing month at the end of {ended}, "
            f"{len(json.dumps(shares)):,} bytes")
    if why_not:
        skipped.append(why_not)
    # What the method names that scored nothing, each with why, for the scorecard: pending until a month-end reading
    # meets a month USCIS reported, the month estimates until a month watched whole is reported.
    waits = uscis_waits(official, held, {s.figure for s in scores})

    for s in scores:
        pct = "" if s.gap_pct is None else f" ({s.gap_pct:+.2f}%)"
        log(f"  {s.figure} [{s.scope}] {s.as_of}: ours {s.ours:,} against {s.theirs:,}, gap {s.gap:+,}{pct}, "
            f"{'inside' if s.within else 'outside'} {s.tolerance:,} {s.unit}")
    for k in skipped:
        log(f"  skipped: {k}")
    for w in waits:
        log(f"  not scored yet: {w.figure} [{w.scope}]: {w.reason}")
    if args.dry_run:
        return 0

    from lib_db import query_rows, record_run, stmt, write_doc  # noqa: E402

    db.script(DDL)
    # A table made before Dec 9 2026 has no kind column: add it once (a row without one reads as a score).
    if "kind" not in {str(r[0]) for r in query_rows(db, "SELECT name FROM pragma_table_info('figure_scores')")}:
        db.execute("ALTER TABLE figure_scores ADD COLUMN kind TEXT")
    if new_end:
        write_doc(db, MONTH_ENDS_DOC, {"months": held})
    if shares:
        write_doc(db, shares_key, shares)
    if totals != kept:
        write_doc(db, MONTH_TOTALS_DOC, {"months": totals})
    now_ms = int(time.time() * 1000)
    if scores:
        db.pipeline([stmt(UPSERT, row_of(s, now_ms)) for s in scores] + [{"type": "close"}])
    if averaged_to:
        # Scored on a later page's date before it was known DOL had repeated older averages: not a score of anything.
        db.execute("DELETE FROM figure_scores WHERE figure LIKE 'perm.analyst\\_review\\_mean\\_%' ESCAPE '\\' AND as_of > ?", [averaged_to])
    # Replaced whole in one request: a figure that starts scoring drops out of the list.
    db.pipeline([stmt("DELETE FROM figure_score_waits")]
                + [stmt(WAIT_INSERT, [w.figure, w.scope, w.reason, now_ms]) for w in waits] + [{"type": "close"}])
    note = f"{len(scores)} scores" + (f"; skipped: {'; '.join(skipped)}" if skipped else "")
    # Every published figure is scored again each run, so none at all is a read that failed.
    landed = record_run(db, SCRIPT, status="ok" if scores else "partial", rows_written=len(scores), note=note, started_at=started)
    return 0 if landed and scores else 1


if __name__ == "__main__":
    sys.exit(main())
