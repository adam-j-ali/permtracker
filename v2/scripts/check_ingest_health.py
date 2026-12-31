#!/usr/bin/env python3
"""Fail loudly when a dataset stops refreshing.

The staleness warning a data page renders is something nobody watches, and a
failed ingest step is often allowed to exit green, so without this the site
would keep serving its last good numbers under their own as-of date and nothing
would say so.

Run daily in CI, it exits non-zero when our ingest has stopped fetching, or a
source has been silent past SOURCE_PAUSED_GRACE times its budget; a source that
is merely late is a printed `::warning::`. A red run is what triggers GitHub's
notification, so no other alerting is needed.

Freshness alone misses a run that failed after stamping itself fresh, so this
also reads the `ingest_runs` audit trail and fails when an ingest's most recent
run did not finish clean.

The budget comes from the data: each `data_freshness` row carries the
`max_age_days` its own ingest set, because only that ingest knows its cadence.
"""
from __future__ import annotations

import datetime
import json
import re
import statistics
import time
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib_flag_serials import code_to_date  # noqa: E402
from lib_db import QUARTERLY_FILE_MAX_AGE_DAYS, VALUE_LIMIT, Database, query_rows, rows_of  # noqa: E402
import lca_numbers  # noqa: E402
from build_lca_years import fiscal_year_of  # noqa: E402

sys.path.insert(0, str(pathlib.Path(__file__).parent / "oracle" / "lib"))
import alert_routes  # noqa: E402 - the one routing list, shared with the server's scripts
from lib_days import today_et  # noqa: E402 - the scripts folder is on the path

# Where a late source and a quiet layoff list go (scripts/data/alert_routes.json): ingest.late is a warning the
# morning report shows, ingest.layoffs-quiet a plain line in the table, and either moves by the list alone.
ROUTES = alert_routes.load()


def budget_for(cadence: str, max_age: int) -> int:
    """The budget a row is judged by: its own, never less than lib_db.QUARTERLY_FILE_MAX_AGE_DAYS for a quarterly
    dataset (src/lib/db/publicData.ts budgetFor, the same rule): a row stamped with less by an older script would
    report stale before DOL's next file could exist."""
    return max(max_age, QUARTERLY_FILE_MAX_AGE_DAYS) if re.search(r"quarterly", cadence, re.I) else max_age


def parse_as_of(raw: str) -> datetime.date | None:
    """`as_of` is not one format, on purpose - it says what the source says.

    "2026-08-26" is a day, "2026-08" is a month, "2026Q2" is a quarter. Each is
    the real granularity of its publication, and flattening them would invent
    precision. A month or quarter is resolved to its LAST day, because that is
    the earliest moment the period could be complete.
    """
    raw = (raw or "").strip()
    try:
        if len(raw) == 10:
            return datetime.date.fromisoformat(raw)
        if len(raw) == 7 and raw[4] == "-":
            y, m = int(raw[:4]), int(raw[5:7])
            nxt = datetime.date(y + (m == 12), 1 if m == 12 else m + 1, 1)
            return nxt - datetime.timedelta(days=1)
        if len(raw) == 6 and raw[4] in "Qq":
            y, qn = int(raw[:4]), int(raw[5])
            end_m = qn * 3
            nxt = datetime.date(y + (end_m == 12), 1 if end_m == 12 else end_m + 1, 1)
            return nxt - datetime.timedelta(days=1)
    except (ValueError, IndexError):
        return None
    return None


NOW_MS = time.time() * 1000

# How far back the newest run of each ingest is read. A failed newest run counts
# until a clean run of the same key replaces it. Long enough for the monthly
# jobs (the disclosure loads, the H-1B ranks, the firm domains) and Sunday's
# full PWD pass, whose failures used to age out after 3 days and read green
# until their next scheduled run with nothing fixed; and a daily ingest that
# failed and stopped stays red here from day 0, where freshness only catches
# it past twice its budget.
RUN_FAILURE_WINDOW_DAYS = 40

# Which outcomes are a break. `cancelled` is deliberately not: the DOL
# workflows never cancel an older run, so a cancellation is almost always a
# person pressing stop, and alarming on it would teach the reader to skim past
# the alert. It is still recorded and printed. A genuine hang is not a
# cancellation either: the workflows wrap each sweep in a `timeout` below the
# job cap, so a hang exits 124 and lands as `failed`.
# `error` is build_case_index.py's word for a run that raised or was refused.
BROKEN_STATUSES = frozenset({"failed", "error", "partial", "mismatch"})
# A run that stops on its own request cap records `ok` and names the cap in its
# note. Byte-identical to CAP_NOTE in sweep_serial_gaps.py and
# ingest_case_status_direct.py (test_ingest_health pins it), so a `partial` row
# carrying it reads as the designed stop it was.
SWEEP_CAP_NOTE = "stopped on the request cap"
# The walk's other designed stop, its time budget. Byte-identical to
# ingest_case_status_direct.BUDGET_NOTE; test_ingest_health.py pins it.
BUDGET_NOTE = "stopped on its time budget"
# AN INGEST OF MANY SOURCES NAMES THE ONES IT COULDN'T PARSE. ingest_warn.py reads 47 states' layoff pages, each by
# its own parser, and finishes `partial` with "FAILED: <state>, <state>" in its note. Some state redesigns its page
# most months (Alabama on Nov 2 2026, Wisconsin on Nov 11), every other state loads regardless, and each state's own
# freshness row ages into a failure by itself. So one state's bad run is a watch that names it, and a break only when
# the same state has failed PART_STREAK runs in a row, or PART_MANY fail in one run (the reader itself is broken).
# The whole ingest dying is the workflow hook's `failed` row, a break as before. PART_FAILED_NOTE is byte-identical
# to ingest_warn.PART_FAILED_NOTE; test_ingest_health.py pins it.
PART_FAILED_NOTE = "FAILED: "
MANY_SOURCE_SCRIPTS = {"ingest_warn.py": "Layoff notices",
                       "ingest_warn.py:server": "Layoff notices (the four states read from the Internet Archive)"}
PART_STREAK = 3
PART_MANY = 5
# A loader that stored its records but whose pages refused the refresh records `partial` with this in its note
# (lib_dol_records.NOT_REFRESHED; test_ingest_health.py pins the two equal). That's a break, never a one-source watch:
# the pages print the old records for up to their 30-day window.
REFRESH_REFUSED_NOTE = "pages not refreshed: "
# A STEP THAT RECORDS ONLY ITS FAILURES. Cloudflare's purge runs after every 15-minute pass and writes a row only when
# it's refused, so one refusal read as broken for 40 days (Dec 24 2026). With no newer row inside these hours, every
# run since has passed.
FAILURE_ONLY_HOURS = {"purge_edge.py": 3}
# A FREQUENT READER'S ONE REFUSED FETCH. A reader that runs every few hours and finishes `partial` once, right after a
# clean run, is a watch: its next run, hours away, decides (Dec 10 2026: ingest_flag_notice's one refused fetch failed
# the whole morning check). A second partial run in a row is a break, and so is one from a reader that runs less often
# than every FREQUENT_HOURS (its next run is too far off to wait for).
FREQUENT_HOURS = 6


def one_off_partial(runs: list[tuple[str, str, int]]) -> bool:
    """`runs` is one reader's (status, note, finished), newest first: True when the newest is its first `partial`
    after a clean run and the reader's recent runs come at most FREQUENT_HOURS apart."""
    if len(runs) < 3 or runs[0][0] != "partial" or runs[1][0] != "ok":
        return False
    gaps = sorted((runs[i][2] - runs[i + 1][2]) / 3_600_000 for i in range(min(len(runs) - 1, 6)))
    return gaps[len(gaps) // 2] <= FREQUENT_HOURS


def parts_failed(note: str) -> list[str]:
    """The sources a many-source run names as unparsed: 'x; FAILED: Alabama, Ohio; y' -> ['Alabama', 'Ohio']."""
    at = note.find(PART_FAILED_NOTE)
    if at < 0:
        return []
    return [p.strip() for p in note[at + len(PART_FAILED_NOTE):].split(";")[0].split(",") if p.strip()]


def part_streaks(runs: list[tuple[str, str, int]]) -> dict[str, int]:
    """For each source the newest run names, how many runs in a row have named it. `runs` is one script's
    (status, note, finished), newest first; a run that doesn't name the source ends its streak."""
    out: dict[str, int] = {}
    for name in parts_failed(runs[0][1]) if runs else []:
        streak = 0
        for _status, note, _finished in runs:
            if name not in parts_failed(note):
                break
            streak += 1
        out[name] = streak
    return out


def unreadable(label: str, exc: Exception) -> int:
    """A check that can't read its subject: a pass only when the table doesn't
    exist yet (a database that has never run that job). Any other error is a
    failure: a check that passes when it can't see what it checks is how a
    broken database reads as healthy."""
    if "no such table" in str(exc).lower():
        print(f"{label:18s}: no table yet ({str(exc)[:100]})")
        return 0
    print(f"{label:18s}: FAIL, unreadable ({str(exc)[:120]})")
    return 1


def check_runs(db) -> int:
    """Fail when an ingest's most recent run did not finish clean.

    Keyed on the script filename plus its mode flag (see run_key), so the
    daily and the weekly pass of one script are separate questions: a clean
    daily pass must never clear a failed weekly one. The workflow failure
    hooks pass the mode too, so a killed run and its later clean run share a
    key.
    """
    cutoff = int(NOW_MS - RUN_FAILURE_WINDOW_DAYS * 86_400_000)
    try:
        res = db.execute(
            "SELECT script, status, note, finished_at FROM ingest_runs "
            "WHERE finished_at >= ? ORDER BY finished_at DESC", [cutoff])
    except RuntimeError as exc:
        # A database that has never run an ingest has no such table. That is
        # not a failure, and it must not read as one - but say so out loud,
        # because "no rows" and "no table" look identical from a pass.
        return unreadable("ingest_runs", exc)
    rows = rows_of(res)

    newest: dict[str, tuple[str, str, int]] = {}
    history: dict[str, list[tuple[str, str, int]]] = {}
    for script, status, note, finished in rows:
        key = run_key(script)
        run = (str(status), str(note or ""), int(finished))
        if key not in newest:                       # rows arrive newest first
            newest[key] = run
        # Every reader's last few runs: the many-source streaks and a frequent reader's one partial read them.
        if len(history.setdefault(key, [])) < 8:
            history[key].append(run)

    # A row with no mode can share no later run's key, so any later clean run
    # of the same filename supersedes it. Mode-keyed rows keep the exact-key
    # rule.
    for key in list(newest):
        status, note, finished = newest[key]
        if " " in key or status not in BROKEN_STATUSES:
            continue
        later = [(k, v) for k, v in newest.items()
                 if k.startswith(key + " ") and v[0] == "ok" and v[2] > finished]
        if later:
            by = ", ".join(k.split()[1] for k, _ in later)
            newest[key] = ("ok", f"legacy failure superseded by a clean {by} run", finished)

    # The reverse: a mode-keyed failure and a clean run recorded under the bare
    # filename with the mode only in its note ("full: 426,112 cases"). A clean
    # bare-keyed run whose note begins with the same mode clears it.
    for key in list(newest):
        status, note, finished = newest[key]
        if " " not in key or status not in BROKEN_STATUSES:
            continue
        base, mode = key.split(" ", 1)
        bare = newest.get(base)
        if bare and bare[0] == "ok" and bare[2] > finished and bare[1].startswith(mode.lstrip("-") + ":"):
            newest[key] = ("ok", f"failure superseded by a clean {mode} run (recorded bare)", finished)

    for key, hours in FAILURE_ONLY_HOURS.items():
        run = newest.get(key)
        if run and run[0] in BROKEN_STATUSES and NOW_MS - run[2] > hours * 3_600_000:
            newest[key] = ("ok", "refused once; every run since has passed", run[2])

    print(f"\ningests with a run in {RUN_FAILURE_WINDOW_DAYS}d: {len(newest)} "
          f"({len(rows)} runs)")
    bad = []
    watching = []
    for key in sorted(newest):
        status, note, finished = newest[key]
        age_h = (NOW_MS - finished) / 3_600_000
        capped = status == "partial" and SWEEP_CAP_NOTE in note
        # One source of many, not yet PART_STREAK runs running and not PART_MANY at once: a watch.
        streaks = part_streaks(history.get(key, [])) if status == "partial" and key in MANY_SOURCE_SCRIPTS else {}
        watch = (bool(streaks) and max(streaks.values()) < PART_STREAK and len(streaks) < PART_MANY
                 and REFRESH_REFUSED_NOTE not in note)
        once = (status == "partial" and not capped and not streaks and REFRESH_REFUSED_NOTE not in note
                and one_off_partial(history.get(key, [])))
        broken = status in BROKEN_STATUSES and not capped and not watch and not once
        verdict = "BROKEN" if broken else ("ok (capped)" if capped else (
            "watching" if watch or once else ("ok" if status == "ok" else status)))
        print(f"{key:38s} {status:8s} {age_h:5.1f}h ago  {verdict}")
        if broken:
            bad.append((key, status, note))
        elif watch:
            watching.append((key, streaks))
        elif once:
            print(f"::warning::{key}: its newest run finished partial ({note[:120]}) after a clean one; it runs every "
                  f"few hours, so its next run decides. Two in a row is a failure")
    for key, streaks in watching:
        named = ", ".join(f"{name} ({'1 run so far' if n == 1 else f'{n} runs in a row'})"
                          for name, n in sorted(streaks.items()))
        print(f"::warning::{MANY_SOURCE_SCRIPTS[key]}: the reader couldn't parse the page of {named}; every other "
              f"source loaded. It becomes a failure at {PART_STREAK} runs in a row for one source, or "
              f"{PART_MANY} sources in one run")
    if not bad:
        return 0
    print(f"\nRUNS BROKEN: {len(bad)}")
    for key, status, note in bad:
        print(f"  {key}: last run finished '{status}' - on {et_clock(newest[key][2])}: {note[:160]}")
    print("\nThe ingest's own work may have succeeded; something after it did "
          "not. Read the note, then the Actions run it names.")
    return 1


def run_key(script) -> str:
    """'ingest_pwd_status_direct.py --full --program all' -> 'ingest_pwd_status_direct.py --full'.

    The filename plus the first mode flag, so the daily and the weekly pass
    of one script are separate recovery questions. A first flag that names
    what the run loads (`--program lca`, `--only oews`) keeps its value: one
    program's clean load never clears another's failure (on Nov 21 2026 the
    PW load hid the LCA one's). A bare filename (the old failure-hook shape)
    keys on its own.
    """
    if not script:
        return "?"
    parts = str(script).split()
    if len(parts) > 1 and parts[1].startswith("--"):
        if parts[1] in TARGET_FLAGS and len(parts) > 2 and not parts[2].startswith("--"):
            return f"{parts[0]} {parts[1]} {parts[2]}"
        return f"{parts[0]} {parts[1]}"
    return parts[0]


# Flags whose value says WHAT a run loads, so runs with different values are different ingests.
TARGET_FLAGS = frozenset({"--program", "--only"})


# Measured normal lag between a filing and the walk recording it: 0 to 2
# days. A Friday filing first seen after a Monday holiday is 4. Five is the
# smallest budget that never fires on a calendar.
FRONTIER_MAX_DAYS = 5

# A dataset is stale for two opposite reasons, and they get two exit codes. Our
# ingest having stopped fails at once. A source that hasn't republished while
# our ingest keeps reading it is something nobody can act on, so it is a
# `::warning::` until it has been silent for SOURCE_PAUSED_GRACE times its
# budget, when the page may have moved or the parser may be reading a stale
# element, and a human should look.
SOURCE_PAUSED_GRACE = 3


def self_stamped(as_of: datetime.date, fetched_at_ms) -> bool:
    """True when a dataset's `as_of` is the day it was fetched.

    Those datasets date themselves (stamp_freshness's default `as_of` is the
    run's own date: the PERM sweeps, the live remainder), so a stale one means
    our ingest stopped; the source has nothing to republish. Read as a source
    pause, it sat in "watching" for up to 3x its budget while the morning email
    said "our ingest is fine". Both the UTC and the local date count, since
    runners and the server keep different clocks.
    """
    if fetched_at_ms is None:
        return False
    t = int(fetched_at_ms) / 1000
    return as_of in {
        datetime.datetime.fromtimestamp(t, datetime.timezone.utc).date(),
        datetime.datetime.fromtimestamp(t).date(),
    }


# A state's layoff-notice list (ingest_warn.py: `warn-notices`, one `warn-notices-<st>` row a state) is dated by its
# newest notice, which employers file when they lay people off: no agency republishes it, and a month without one is
# ordinary. While the list is read on time it's one plain line in the table, never a warning (Nov 23 2026: these
# filled the morning report's WATCH block); a read that stopped still fails as "has not RUN".
LAYOFF_LISTS = "warn-notices"


def is_layoff_list(dataset: str) -> bool:
    return dataset == LAYOFF_LISTS or dataset.startswith(LAYOFF_LISTS + "-")


def et_clock(ms) -> str:
    """Epoch milliseconds as 'Nov 22, 3:10 PM EST', or '?' when unreadable."""
    from zoneinfo import ZoneInfo  # noqa: PLC0415
    try:
        t = datetime.datetime.fromtimestamp(int(ms) / 1000, ZoneInfo("America/New_York"))
    except (TypeError, ValueError, OverflowError, OSError):
        return "?"
    return t.strftime("%b %-d, %-I:%M %p %Z")


def freshness_verdict(stale):
    """Split stale rows into (failing, watching).

    A row is (dataset, age_days, budget_days, source); the ingest-dead rows
    carry the ` (has not RUN)` suffix the loop below appends. Failing means
    exit 1; watching means a printed warning and a green run.
    """
    failing, watching = [], []
    for row in stale:
        dataset, age, budget, _source = row
        if dataset.endswith("(has not RUN)") or age > budget * SOURCE_PAUSED_GRACE:
            failing.append(row)
        else:
            watching.append(row)
    return failing, watching
FRONTIER_DOC = "discovery_frontier"
# Consecutive discovery walks that inserted nothing before that is an alarm.
# A three-day weekend is three quiet walks at most.
DISCOVERY_DRY_RUNS = 4


def check_frontier(db) -> int:
    """Fail when the discovery walk's cursor has not moved in FRONTIER_MAX_DAYS.

    Every other check measures that a job ran. A walk can run, exit 0 and
    stamp itself fresh while recording nothing; its cursor is the one number
    that moves only when a filing is actually recorded, so it is the one to
    judge.

    MAX(filing_date) on the PWD/LCA tables is printed for context and not
    judged: a visitor looking up a fresh case inserts a fresh row, so that
    number can stay current with the walk dead.
    """
    today = today_et()
    try:
        res = db.execute("SELECT json FROM perm_docs WHERE key = ?", [FRONTIER_DOC])
        rows = res["response"]["result"]["rows"]
    except RuntimeError as exc:
        print(f"frontier          : unreadable ({str(exc)[:120]})")
        return 1
    if not rows or rows[0][0].get("type") == "null":
        print("frontier          : MISSING - the discovery walk has never recorded a cursor")
        return 1
    try:
        doc = json.loads(rows[0][0]["value"])
        code, serial = str(doc["day_code"]), int(doc["serial"])
    except (ValueError, KeyError, TypeError) as exc:
        print(f"frontier          : unreadable doc ({type(exc).__name__}: {exc})")
        return 1
    d = code_to_date(code)
    if d is None:
        print(f"frontier          : impossible day code {code!r}")
        return 1
    age = (today - d).days
    stalled = age > FRONTIER_MAX_DAYS
    print(f"frontier          : {code}:{serial:06d} = {d.isoformat()}  "
          f"{age:>3}d  budget {FRONTIER_MAX_DAYS}d  {'STALLED' if stalled else 'ok'}")
    for table in ("pwd_case_status", "lca_case_status", "seasonal_case_status"):
        try:
            r = query_rows(db, f"SELECT MAX(filing_date) FROM {table}")
            print(f"  {table:18s} newest filing {r[0][0] if r else None}  (context only)")
        except RuntimeError:
            pass
    if stalled:
        print(f"\nDiscovery has not recorded a filing newer than {d.isoformat()}. The "
              f"sweeps can run clean forever over a corpus that stopped growing; "
              f"this is the line that says so.")
        return 1
    return 0


def check_discovery_yield(db) -> int:
    """Fail when the last DISCOVERY_DRY_RUNS walks all recorded zero insertions.

    A second, independent view of the same failure: the cursor above could
    in principle move on hits that INSERT OR IGNORE then discards (a visitor
    found them first). Zero insertions across four walks means the corpus
    is not growing through this path whatever the cursor says.
    """
    try:
        res = db.execute(
            "SELECT status, rows_written, finished_at FROM ingest_runs WHERE script = ? "
            "ORDER BY finished_at DESC LIMIT ?",
            ["ingest_case_status_direct.py --discover", DISCOVERY_DRY_RUNS])
        rows = rows_of(res)
    except RuntimeError as exc:
        return unreadable("discovery yield", exc)
    if len(rows) < DISCOVERY_DRY_RUNS:
        print(f"discovery yield   : {len(rows)} walk(s) on record; {DISCOVERY_DRY_RUNS} needed to judge")
        return 0
    writes = [int(r[1] or 0) for r in rows]
    dry = not any(writes)
    print(f"discovery yield   : last {len(rows)} walks inserted {writes}  {'DRY' if dry else 'ok'}")
    if dry:
        print(f"\nThe discovery walk has inserted nothing on its last {DISCOVERY_DRY_RUNS} "
              f"runs. Either DOL stopped issuing (it has not) or the walk is asking "
              f"for numbers that cannot exist.")
        return 1
    return 0


# A backfill that has not advanced its frontier in this long has stopped
# chaining and the daily resumer (pwd-status-direct.yml) is not reviving it.
BACKFILL_STALL_DAYS = 7


def check_backfill(db) -> int:
    """Report an incomplete PWD/LCA backfill, and fail when it has stalled.

    The record is `perm_docs['flag_backfill_progress']`, written by the
    backfill legs. `lastDayDoneAt` moves only when the frontier does, so a
    leg that restarts every day and dies before moving cannot keep this green.
    """
    try:
        res = db.execute("SELECT json FROM perm_docs WHERE key = ?", ["flag_backfill_progress"])
        rows = res["response"]["result"]["rows"]
    except RuntimeError as exc:
        return unreadable("backfill", exc)
    if not rows:
        print("backfill          : none on record")
        return 0
    try:
        doc = json.loads(rows[0][0]["value"])
    except (TypeError, ValueError, KeyError):
        print("backfill          : record unreadable")
        return 1
    if doc.get("complete"):
        print(f"backfill          : complete through {doc.get('to')}  ok")
        return 0
    moved_at = doc.get("lastDayDoneAt")
    if not moved_at:
        print(f"backfill          : incomplete at {doc.get('lastDayDone')}, no movement stamp "
              "(pre-dates the resumer); cannot judge")
        return 0
    age = (NOW_MS - int(moved_at)) / 86_400_000
    stalled = age > BACKFILL_STALL_DAYS
    print(f"backfill          : incomplete, frontier {doc.get('lastDayDone')} last moved "
          f"{age:.1f}d ago (target {doc.get('to')})  {'STALLED' if stalled else 'ok'}")
    if stalled:
        print(f"\nThe PWD/LCA backfill has not advanced in {BACKFILL_STALL_DAYS} days and the "
              "daily resumer is not reviving it. Dispatch pwd-status-direct.yml with "
              "mode=backfill by hand and read that run's log.")
        return 1
    return 0


# Lookup demand: the live DOL lookups the case page made, per UTC day, in
# perm_docs['discovery_budget_<date>']. It is the number a crawler on
# `/perm-case-status?case=` moves first, and nothing else alerts on it. Judged
# against the site's own recent median with a floor, because the organic rate
# is single digits.
LOOKUP_DEMAND_FLOOR = 500
LOOKUP_DEMAND_MULTIPLE = 5
LOOKUP_DEMAND_HISTORY = 30


# The gap sweep rides the daily FULL pass, so two missed days is a real signal
# and a weekend is not: the full pass runs every day.
GAP_SWEEP_MAX_AGE_DAYS = 3


# The docs the site reads instead of a query too slow for a page. Each degrades
# silently: the reader falls back to the slow live query, so the page still
# renders and nobody notices until a build times out. The budget is "rebuilt
# since the data under it last moved", generous where that data is quarterly.
#
# Only docs whose absence is silent belong here. A doc whose absence shows an
# empty state is already visible to readers and to audit_all_pages
# (`lca_live_summary`, `flag_disclosure_summary_lca`).
PRECOMPUTED_DOCS = {
    "lca_filter_options": (100, "the H-1B salary explorer's facets and default view"),
    # Rebuilt nightly by build_wage_sources.py; a week's grace for a missed night.
    "lca_wage_sources": (7, "the H-1B prevailing wage sources page"),
    # Rebuilt after each LCA load (monthly) and each Data Hub read (monthly).
    "h1b_ranks_summary": (45, "the top H-1B employer pages' ranks and totals"),
    # Rebuilt after each LCA load and each PERM load, like the H-1B ranks.
    "firm_ranks_summary": (45, "the law firm ranking pages' years and totals"),
    # Rebuilt after each wage-request and LCA load, with the rankings.
    "cap_exempt": (45, "the H-1B cap-exempt employer page"),
    # Rebuilt by the monthly PERM disclosure run (the 20th) and every history load.
    "layoff_disclosures": (45, "the layoffs reported on PERM page"),
    # Rebuilt after each PERM, wage-request and LCA load (scripts/build_soc_titles.py): the job code finder
    # (/soc-codes), its title pages and the titles on each occupation page.
    "soc_codes": (125, "the job code finder and its title pages"),
    # Rewritten by each daily read of USCIS's inventory list (ingest_i485_inventory.py).
    "i485_releases": (3, "the days USCIS posted its I-485 inventory releases"),
    # Rebuilt after each quarterly PERM load: the pointer to the newest quarter's report.
    "quarter_report": (100, "the quarterly PERM file posts"),
    "live_census": (3, "the case lookup's queue position"),
    "review_stages": (5, "the review-stage cohort pages"),
    "wage_filter_options": (100, "the PERM salary explorer's facets"),
    # Rebuilt with each PERM disclosure load (quarterly, checked monthly).
    "recruitment_summary": (100, "the national PERM recruitment page"),
    "recruitment_waits": (100, "how a case's own recruitment compares with others in its worksite state"),
    "alphabet": (100, "the employer-initial chart on /perm-queue (no longer in any estimate)"),
    # Rebuilt after every sweep, daily and weekly respectively.
    "recent_decision_wait": (3, "the employer pages' wait section and the fastest/slowest view"),
    "scorecard_summary": (3, "the estimate scorecard's daily sample"),
    "pwd_day_queue": (3, "the wage-request lookup's estimated day and the wage-request page's cards"),
    "pwd_day_history": (3, "the wage-request page's daily decisions, compared month against month"),
    # Rebuilt after each LCA load (quarterly): the files' decided LCAs a month.
    "lca_decided_months": (130, "the LCA page's months before our check's days"),
    # Rebuilt after every full sweep (build_wait_trends.py): how long each month's decisions waited.
    "perm_wait_trend": (3, "the processing-times page's \"Is PERM getting faster?\" chart"),
    # The same script, after the same sweep: how long a PERM and a wage request take, by the month each was filed.
    "step_waits": (3, "how a person's own PERM and wage request compare with others filed the same month"),
    # Rewritten after each case-status pass (build_filings_by_day.py): /filings-by-day and the day pages' counts.
    "filings_by_day": (2, "the daily filings page, /filings-by-day"),
    # The month counts a reader picks on /perm-by-the-numbers, rebuilt on each Eastern day's first pass.
    "warn_industry_months": (3, "the layoff notices by industry on /layoffs"),
    "warn_filed_since": (3, "the PERM cases an employer filed since its layoff notice"),
    "layoff_two_years": (3, "who filed a PERM within two years of a layoff notice, on /layoffs"),
    "group_years": (120, "the fiscal year pick on the city, industry and country lists"),
    "filing_months": (2, "the month picker on /perm-by-the-numbers"),
    "pwd_wait_trend": (3, "the wage-request page's monthly wait"),
    "h2b_group_timing": (3, "the H-2B lookup's assignment-group timing"),
    "estimator_backtest": (3, "the case page's measured range and the estimate scorecard's backtest, nightly"),
    # Rebuilt after every PERM sweep. Employer follows read it for their moves
    # (convex/employerAlerts.ts), so a doc the reconciliation guard keeps
    # declining means followers quietly stop hearing anything.
    "employer_stages": (3, "employer follow alerts and the employers-under-review page"),
    # Saved by the site after every PERM and wage-request sweep (/api/revalidate-sweep); /today
    # and the planner run their reads live without it, so a stale one is slow, never wrong.
    "board": (3, "/today's steps and the planner's DOL lengths"),
    # Rebuilt after each monthly wage-request load: three loads missed is the job stopping.
    "eb_split": (100, "the EB-2 bar share on /perm-queue"),
    # Rebuilt after every PERM sweep; the month pages hide its section without it.
    "month_detail": (3, "the filing-month pages' decisions per day and initials grid"),
    "perm_number_months": (3, "the filing-month pages' line for cases numbered in one month and filed in another"),
    # Rebuilt after each monthly H-2A, H-2B and CW-1 load (the 10th).
    # Rebuilt by ingest_seasonal_jobs.py after each day's load.
    "job_order_timing": (4, "how long until an H-2A job order's application can be filed, on its lookup and a saved case"),
    "seasonal_timing": (45, "the seasonal case page's decision-timing panel"),
    # Written by each nightly history load that has a new file; kept as it was when no form passes its checks.
    "uscis_weekly_waits": (5, "how long each week's approvals had waited, on /uscis-decisions/[form]"),
    "uscis_form_pace": (5, "the notes on USCIS stopping or slowing on a form, on /uscis-decisions/[form]"),
    "uscis_filed_months": (5, "what became of each month's I-130s and I-129Fs, on /uscis-processing-times/[form]"),
    "uscis_month_lines": (5, "how each filing month empties out, on /uscis-processing-times/[form]"),
    "uscis_premium_speed": (5, "how many business days premium I-140s take, on /premium-processing"),
    "uscis_form_editions": (4, "each form's edition, and the day USCIS takes only that one, on /uscis-processing-times/[form]"),
    "uscis_decision_letters": (5, "decisions by the letters on the receipt, on /uscis-decisions"),
    "uscis_open_odds": (5, "who was approved out of the cases still waiting, on /uscis-first-in-first-out"),
    # Rebuilt twice a day by ingest_uscis_posted_times.py; the pages fall back to the typed I-140 figures without it.
    "uscis_posted_times": (3, "USCIS's posted processing times and their history on /uscis-processing-times"),
    # Written by the monthly PERM disclosure run with the entities, or by a builder of that run that keeps no run row
    # of its own (build_state_profiles.py, build_wage_bands.py).
    "cases_meta": (100, "the PERM case search's totals and file dates"),
    "disclosure_stats": (100, "the national PERM figures from DOL's files"),
    "wage_meta": (100, "the PERM wage pages' totals and dates"),
    "denial_years": (100, "denials by fiscal year"),
    "state_profiles": (100, "the state pages"),
    "state_months": (100, "the state map's counts by decision month"),
    "wage_denial_bands": (100, "denials by wage"),
    "case_field_options": (100, "the case search's pick lists"),
    "entity_facets": (100, "the filters and shares on the employer, law firm and job pages"),
    # Written by the full sweep and the rebuilds after it, every night.
    "decided_month_percentiles": (3, "how long each month's decisions took, on a case's page"),
    "entity_times": (3, "the twelve-month waits on the employer, law firm and job pages"),
    "live_remainder": (3, "the count of cases newer than DOL's files"),
    "perm_day_queue": (3, "the PERM line by filing day"),
    "stage_stats": (3, "how long each review stage lasts"),
    "sweep_coverage": (3, "when every pending case was last asked about"),
    # Every 15 minutes; the banner says nothing when it's gone.
    "flag_notice": (1, "DOL's own notice about its case system"),
    # The backtests behind the ranges we print. A failure there only warns in the sweep's log, so this is what says so.
    "pwd_backtest": (3, "the measured range on a wage request's estimated day"),
    "seasonal_backtest": (16, "the H-2A, H-2B and CW-1 estimates' measured record, weekly"),
    "bulletin_backtest": (16, "the visa bulletin forecast's measured record, weekly"),
    # With their siblings above, after each LCA load.
    "h1b_metros": (45, "the H-1B employer ranking by metro area"),
    "soc_title_pages": (125, "the job title pages"),
}

# Docs a load writes for the first time after the release that added them. Until then a missing one is a warning that
# names it, never a failure; once stored, it's held to its age like the rest.
FIRST_LOAD_DOCS = frozenset({"denial_years", "state_months", "entity_times", "h1b_metros", "uscis_weekly_waits", "uscis_form_pace",
                             "uscis_filed_months", "uscis_decision_letters", "uscis_open_odds",
                             "uscis_month_lines", "uscis_form_editions", "uscis_premium_speed", "warn_filed_since", "layoff_two_years",
                             "step_waits", "i485_releases", "recruitment_waits"})

# A doc under this many bytes carries nothing ("{}", "null", a bare stamp).
MIN_DOC_BYTES = 100
# Docs small by design say their own floor, still above "{}". The EB split is five
# counts and two dates (93 bytes); the quarter report is a pointer (47 bytes).
DOC_FLOORS = {"eb_split": 40, "quarter_report": 30, "filing_months": 40, "entity_facets": 20, "flag_notice": 40,
              "uscis_form_pace": 40}
# A pointer doc names, in this field, the doc that holds its figures. A pointer to a
# missing or empty doc is the same slow page as a missing doc.
POINTER_DOCS = {"quarter_report": "key", "filing_months": "key"}


def check_doc_sizes(db) -> None:
    """Warn for a stored document near the largest value the database takes: past it, the load that writes it stops."""
    warn_at = VALUE_LIMIT * 8 // 10
    try:
        big = query_rows(db, "SELECT key, length(CAST(json AS BLOB)) AS n FROM perm_docs WHERE n > ? ORDER BY n DESC", [warn_at])
    except Exception as e:  # noqa: BLE001 - said, and the documents' own check goes on
        print(f"  document sizes unreadable: {str(e)[:120]}")
        return
    for key, size in big:
        print(f"::warning::{key} is {int(size):,} bytes, and the database takes {VALUE_LIMIT:,} in one value: "
              "split it into rows before the load that writes it stops")


def check_precomputed_docs(db) -> int:
    """Fail when a doc the read layer depends on has gone missing or stale.

    A missing doc is not an outage, which is the problem: every reader falls
    back to the live query it replaced, so the page is correct and slow, and
    the only symptom is a slow prerender, invisible until a build dies.
    """
    print("precomputed docs")
    bad = 0
    try:
        rows = {
            str(key): (int(at) if at is not None else None, int(size or 0))
            for key, at, size in query_rows(
                db, "SELECT key, computed_at, length(json) AS bytes FROM perm_docs "
                    "WHERE key IN (" + ",".join("?" * len(PRECOMPUTED_DOCS)) + ")",
                list(PRECOMPUTED_DOCS))
        }
    except Exception as e:  # noqa: BLE001 - a probe failing is itself a finding
        print(f"  FAIL: could not read perm_docs: {e}")
        return 1

    for key, (budget, what) in sorted(PRECOMPUTED_DOCS.items()):
        got = rows.get(key)
        if got is None and key in FIRST_LOAD_DOCS:
            print(f"::notice::{key} ({what}) isn't stored yet: the next load writes it, and its part of the page is "
                  "left out until then")
            continue
        if got is None:
            print(f"  {key:22s} MISSING - {what} is being served by its slow fallback")
            bad = 1
            continue
        computed_at, size = got
        if not computed_at or size < DOC_FLOORS.get(key, MIN_DOC_BYTES):
            print(f"  {key:22s} EMPTY ({size} bytes) - {what}")
            bad = 1
            continue
        age = (NOW_MS - computed_at) / 86_400_000
        verdict = "ok" if age <= budget else "STALE"
        if age > budget:
            bad = 1
        print(f"  {key:22s} {age:5.1f}d / {budget}d  {size:>9,}B  {verdict}")

    for key, field in sorted(POINTER_DOCS.items()):
        if key not in rows:
            continue
        try:
            raw = query_rows(db, "SELECT json FROM perm_docs WHERE key = ?", [key])
            target = json.loads(raw[0][0]).get(field) if raw and raw[0][0] else None
            hit = query_rows(db, "SELECT length(json) FROM perm_docs WHERE key = ?",
                             [target]) if isinstance(target, str) else []
        except Exception as e:  # noqa: BLE001 - a probe failing is itself a finding
            print(f"  {key:22s} FAIL: could not follow it: {e}")
            bad = 1
            continue
        size = int(hit[0][0] or 0) if hit else 0
        if size < MIN_DOC_BYTES:
            print(f"  {key:22s} POINTS AT {target or 'nothing'} ({size} bytes)")
            bad = 1
        else:
            print(f"  {key:22s} -> {target}  {size:,}B  ok")

    if bad:
        print("  A doc missing or stale means its page is running the query the "
              "doc exists to replace. Rebuild it before the next deploy.")
    check_doc_sizes(db)
    return bad


# How long the morning report names a form that left the weekly waits.
WAITS_DROPPED_DAYS = 7


def check_weekly_waits(db, today: datetime.date | None = None) -> int:
    """Warn when a form's weekly approval waits left the site: its newest quarter no longer agrees with USCIS's own
    figures, or too few of its weeks have enough approvals. A warning only, for a week."""
    from lib_db import read_doc

    try:
        doc = read_doc(db, "uscis_weekly_waits") or {}
    except Exception as e:  # noqa: BLE001 - a probe failing is itself a finding
        return unreadable("weekly waits", e)
    today = today or today_et()
    for form, (day, why) in sorted((doc.get("dropped") or {}).items()):
        if (today - datetime.date.fromisoformat(day)).days <= WAITS_DROPPED_DAYS:
            print(f"::notice::how long each week's {form} approvals had waited left the site on {day}: {why}")
    print(f"weekly waits: {', '.join(doc.get('forms') or {}) or 'no form'} shown")
    return 0


# Both explorers' precomputed selections (build_wage_views.py). They change
# only when a disclosure file loads, which is quarterly, so the budget is a
# quarter plus a month of slack for DOL publishing late.
WAGE_VIEW_BUDGET_DAYS = 125
WAGE_VIEW_MIN = {"perm": 50, "lca": 300}


def check_wage_views(db) -> int:
    """Fail when a program's precomputed wage selections are missing or stale.

    Same failure shape as a missing doc: every reader falls back to its live
    query, so the explorer still answers, slowly enough to pass its deadline.
    """
    print("wage views")
    try:
        got = {str(prog): (int(n), int(built)) for prog, n, built in query_rows(
            db, "SELECT program, COUNT(*), MAX(built_at) FROM wage_views GROUP BY program")}
    except Exception as e:  # noqa: BLE001 - a missing table is itself the finding
        print(f"  FAIL: could not read wage_views: {e}")
        return 1
    bad = 0
    for program, floor in WAGE_VIEW_MIN.items():
        if program not in got:
            print(f"  {program:5s} MISSING - the {program} explorer runs every selection live")
            bad = 1
            continue
        n, built = got[program]
        age = (NOW_MS - built) / 86_400_000
        ok = n >= floor and age <= WAGE_VIEW_BUDGET_DAYS
        bad |= 0 if ok else 1
        print(f"  {program:5s} {n:5d} views, built {age:5.1f}d ago / "
              f"{WAGE_VIEW_BUDGET_DAYS}d  {'ok' if ok else 'STALE OR THIN'}")
    return bad


def check_lca_numbers(db) -> int:
    """Fail when the main file's list of published LCA numbers differs in size
    from the LCA table it mirrors (lca_numbers.py).

    The list stands in for the table in three nightly reads that can't reach
    the LCA database file (the gap sweep, the published-to-live sync, the
    employer map's double-count guard). A short list costs them quietly: the
    sweep re-asks DOL for published numbers, the sync re-fetches them, the map
    counts a live row twice. `python3 scripts/lca_numbers.py` repairs it.
    """
    print("lca case numbers")
    try:
        published, listed = lca_numbers.counts(db)
    except Exception as e:  # noqa: BLE001 - a missing table is itself the finding
        print(f"  FAIL: could not count: {e}")
        return 1
    ok = published == listed and published > 0
    print(f"  {published:,} published, {listed:,} listed  {'ok' if ok else 'DIFFERENT'}")
    if not ok:
        print("  repair: python3 scripts/lca_numbers.py")
    return 0 if ok else 1


def check_lca_years(db) -> int:
    """Fail when the employer pages' H-1B year chart is behind the LCA filings it's built from.

    `lca_cases_years` (build_lca_years.py) is rebuilt by the FLAG disclosure workflow after each LCA load, and
    nothing else ages when that step stops running: no doc, no freshness row. Its newest fiscal year must reach
    the fiscal year of the newest decision in `lca_cases` (Nov 4 2026).
    """
    print("lca years")
    try:
        newest = db.scalar("SELECT MAX(decision_date) FROM lca_cases")
        built = db.scalar("SELECT MAX(fy) FROM lca_cases_years")
    except Exception as e:  # noqa: BLE001 - a missing table is itself the finding
        print(f"  FAIL: could not read: {e}")
        return 1
    if not newest:
        print("  FAIL: lca_cases holds no decision")
        return 1
    want = fiscal_year_of(str(newest))
    ok = built is not None and int(built) >= want
    print(f"  newest decision {newest} (FY{want}), year chart through "
          f"{'FY' + str(built) if built is not None else 'nothing'}  {'ok' if ok else 'BEHIND'}")
    if not ok:
        print("  repair: python3 scripts/build_lca_years.py")
    return 0 if ok else 1


# The rebuilds after the 4:10 AM full sweep (case-status-direct.yml) whose
# tables the pages read directly: no doc or freshness row ages when one stops,
# and a step that stops RUNNING is caught by no failed run either. Each must
# have finished clean inside its budget, in days.
NIGHTLY_BUILDERS = {
    "build_entity_detail.py --live-recent-only": 3,
    "build_employer_map.py": 3,
    "build_sponsor_index.py": 3,
    "build_lca_cities.py": 3,
    # Each law firm's lines outside PERM, on the server at 7:20 AM Eastern (Oct 31 2026).
    "build_firm_programs.py": 3,
    "build_straggler_rates.py": 3,
    "build_census_days.py": 3,
    "sync_published_live.py": 3,
    # The server's daily check of the chat's AI models (permtracker-uscis chat-models, Oct 29 2026). Its doc is
    # read only by the morning report, so this is the second clock that says the check stopped.
    "check_chat_models.py": 3,
}


# What says a table or doc the site reads has stopped being refreshed, one line each (`fresh` in the file, whose
# _about says the forms). scripts/test_table_retention.py fails when the site reads one with no line.
FRESH_LIST = pathlib.Path(__file__).resolve().parent / "data" / "table_retention.json"


def fresh_lines(path: pathlib.Path | None = None) -> dict[str, str]:
    """{'main:perm_groups': 'run:build_groups.py:100', 'doc:latest_check': ...}: every line of the list."""
    held = json.loads((path or FRESH_LIST).read_text(encoding="utf8"))
    lines = {k: e["fresh"] for k, e in held["tables"].items() if e.get("fresh")}
    return {**lines, **{f"doc:{k}": v for k, v in held.get("docs", {}).items()}}


def listed_builders(lines: dict[str, str]) -> dict[str, int]:
    """{script as ingest_runs names it: days} from the list's run: lines, the shortest budget when several name one."""
    out: dict[str, int] = {}
    for line in lines.values():
        if line.startswith("run:"):
            script, days = line[len("run:"):].rsplit(":", 1)
            out[script] = min(int(days), out.get(script, int(days)))
    return out


def check_listed_datasets(db) -> int:
    """Warn when a line names a dataset the freshness register doesn't hold: nothing would age that table. A warning,
    because a source shipped before its first load reads the same."""
    want = {ds: key for key, line in fresh_lines().items() if line.startswith("dataset:")
            for ds in line[len("dataset:"):].split(",")}
    try:
        have = {str(r[0]) for r in query_rows(db, "SELECT dataset FROM data_freshness")}
    except RuntimeError as exc:
        return unreadable("data_freshness (the page list)", exc)
    gone = sorted(set(want) - have)
    print(f"page list         : {len(want)} datasets named, {len(gone)} not in the freshness register")
    for ds in gone:
        print(f"::warning::{ds} has no freshness row, so nothing says when {want[ds]} is late: load it once, or correct "
              "its line in scripts/data/table_retention.json")
    return 0


def check_nightly_builders(db) -> int:
    """Fail when a rebuild has gone longer than its budget without a clean run: the page it feeds keeps its last
    figures without a word. The nightly ones above, and every one the page list names with its own days."""
    budgets = {**listed_builders(fresh_lines()), **NIGHTLY_BUILDERS}
    names = list(budgets)
    try:
        res = db.execute(
            "SELECT script, MAX(finished_at) FROM ingest_runs WHERE status = 'ok' "
            f"AND script IN ({','.join('?' * len(names))}) GROUP BY script", names)
        last = {str(r[0]): int(r[1]) for r in rows_of(res) if r[1] is not None}
    except RuntimeError as exc:
        return unreadable("nightly builders", exc)
    late = []
    for script, budget in budgets.items():
        ms = last.get(script)
        age = None if ms is None else (NOW_MS - ms) / 86_400_000
        shown = "never" if age is None else f"{age:.1f}d ago"
        print(f"rebuild           : {script:42s} last clean {shown}, due within {budget}d")
        if age is None or age > budget:
            late.append(f"{script} ({shown}, budget {budget}d)")
    if late:
        print(f"\nA REBUILD HAS STOPPED for: {', '.join(late)}. The pages and checks these "
              "jobs feed keep their last figures without saying so.")
        return 1
    return 0


def check_gap_sweep(db) -> int:
    """Fail when the serial gap sweep has stopped running.

    The number judged is holes probed, not cases found: a sweep that recovers
    nothing is the goal state, since as the corpus closes the holes it probes
    are serials DOL never issued. Probes go to zero only for a bad reason:
    `held_serials` returning nothing (a renamed column, a changed type) makes
    every day look contiguous, and the sweep exits clean having asked DOL
    nothing.
    """
    try:
        res = db.execute(
            "SELECT status, rows_written, finished_at, note FROM ingest_runs "
            "WHERE script = ? ORDER BY finished_at DESC LIMIT 5",
            ["sweep_serial_gaps.py"])
        rows = rows_of(res)
    except RuntimeError as exc:
        return unreadable("gap sweep", exc)
    if not rows:
        print("gap sweep         : never run")
        return 0

    last_ms = rows[0][2]
    age = (NOW_MS - int(last_ms)) / 86_400_000 if last_ms is not None else None
    probes = [int(r[1] or 0) for r in rows]
    age_s = f"{age:.1f}d" if age is not None else "?"
    print(f"gap sweep         : last run {age_s} ago, probed {probes}")

    if age is not None and age > GAP_SWEEP_MAX_AGE_DAYS:
        print(f"\nThe serial gap sweep has not run in {age:.1f} days. The discovery "
              f"walk only moves forward, so every day it is absent is a day whose "
              f"skipped serials nothing will ever re-ask for.")
        return 1
    if len(probes) >= 3 and not any(probes):
        print("\nThe gap sweep has probed ZERO holes on its last three runs. Either "
              "every day code we hold is perfectly contiguous (possible, and worth "
              "confirming by hand) or `held_serials` has stopped returning rows.")
        return 1
    return 0


# The server asks DOL about watched cases every 5 minutes on weekdays and on
# the half hour otherwise, and records a run at least once an hour
# (scripts/check_watched_cases.py). Three hours without one means the timer,
# the secret or the Convex route has stopped, and alerts are back to the
# twice-daily sweeps without anyone being told.
WATCHED_MAX_AGE_HOURS = 3


def check_watched(db) -> int:
    """Fail when the server's watched-case check has stopped recording runs."""
    try:
        res = db.execute(
            "SELECT finished_at, note FROM ingest_runs WHERE script = ? ORDER BY finished_at DESC LIMIT 1",
            ["check_watched_cases.py"])
        rows = rows_of(res)
    except RuntimeError as exc:
        return unreadable("watched cases", exc)
    if not rows or rows[0][0] is None:
        print("watched cases     : never run")
        return 0
    age_h = (NOW_MS - int(rows[0][0])) / 3_600_000
    print(f"watched cases     : last run {age_h:.1f}h ago ({str(rows[0][1] or '')[:80]})")
    if age_h > WATCHED_MAX_AGE_HOURS:
        print(f"\nThe watched-case check has not recorded a run in {age_h:.1f} hours. "
              "Check permtracker-watched.timer on the server, its secret, and Convex's "
              "GET /watched-cases. Alerts now wait for the twice-daily sweeps.")
        return 1
    return 0


# The PERM daytime pass (ingest_case_status_direct.py --active, every 15 minutes Mon to Fri 7 AM to 7:45 PM Eastern,
# since Nov 19 2026). check_runs reads its failures; this catches it stopping, which records nothing. The newest run
# must be no more than DAYTIME_SLACK_MIN before the last slot that is DAYTIME_SETTLE_MIN gone: a run skipped to give
# way to a full pass, or to its lock, leaves gaps of 30 to 45 minutes, and a weekend leaves Friday's last slot.
DAYTIME_SLOTS = [(h, m) for h in range(7, 20) for m in (0, 15, 30, 45)]
DAYTIME_SETTLE_MIN = 30
DAYTIME_SLACK_MIN = 60


def last_daytime_slot(now_ms: int) -> int:
    """The newest weekday slot of the daytime pass at least DAYTIME_SETTLE_MIN before `now_ms`, epoch ms."""
    from zoneinfo import ZoneInfo  # noqa: PLC0415
    et = ZoneInfo("America/New_York")
    edge = datetime.datetime.fromtimestamp(now_ms / 1000, et) - datetime.timedelta(minutes=DAYTIME_SETTLE_MIN)
    day = edge.date()
    for _ in range(8):
        if day.weekday() < 5:
            for h, m in reversed(DAYTIME_SLOTS):
                at = datetime.datetime.combine(day, datetime.time(h, m), tzinfo=et)
                if at <= edge:
                    return int(at.timestamp() * 1000)
        day -= datetime.timedelta(days=1)
    return 0


def check_daytime_pass(db, now_ms: int | None = None) -> int:
    """Fail when the PERM daytime pass has stopped recording runs."""
    now_ms = int(NOW_MS if now_ms is None else now_ms)
    try:
        res = db.execute(
            "SELECT finished_at, note FROM ingest_runs WHERE script = ? ORDER BY finished_at DESC LIMIT 1",
            ["ingest_case_status_direct.py --active"])
        rows = rows_of(res)
    except RuntimeError as exc:
        return unreadable("daytime pass", exc)
    if not rows or rows[0][0] is None:
        print("daytime pass      : never run")
        return 0
    last = int(rows[0][0])
    age_h = (now_ms - last) / 3_600_000
    print(f"daytime pass      : last run {age_h:.1f}h ago ({str(rows[0][1] or '')[:80]})")
    due = last_daytime_slot(now_ms)
    if last < due - DAYTIME_SLACK_MIN * 60_000:
        from zoneinfo import ZoneInfo  # noqa: PLC0415
        slot = datetime.datetime.fromtimestamp(due / 1000, ZoneInfo("America/New_York")).strftime("%A %b %-d, %-I:%M %p ET")
        print(f"\nThe PERM daytime pass has not recorded a run since {age_h:.1f} hours ago, before its slot on "
              f"{slot}. Check permtracker-sweep@case-status-active.timer on the server: the day's "
              "decisions now wait for the four passes.")
        return 1
    return 0


# A job that stops on its own budget every run is not keeping up. One capped
# run is a job doing its work and records `ok`; a streak of them is capacity
# running short, the leading signal a generous lag budget misses. A warning,
# not a failure: the frontier check still fails if the lag itself gets long.
CAP_STREAK_RUNS = 3
CAP_STREAK_JOBS = (("walk", "ingest_case_status_direct.py --discover"),
                   ("gap sweep", "sweep_serial_gaps.py"),
                   # Since Oct 28 2026 the full pass's own DOL loop stops on a
                   # time budget too (SWEEP_BUDGET_MIN), so a slow night still
                   # writes its summaries; three such nights running means it
                   # needs more time or a faster way round.
                   ("full pass", "ingest_case_status_direct.py --full"))


# ── A loader that stopped running ───────────────────────────────────────────
#
# The freshness rows' own "has not RUN" limit is twice a dataset's budget and at least a week (main, below): a daily
# loader whose dataset has a 30-day budget could stop for two months before anything said so. Each loader's runs say
# how often it runs. A key that runs about daily (the median gap between its days with a run at most RUN_DAILY_MEDIAN
# days) is due again within RUN_INTERVAL_SLACK times its 90th-percentile gap, never under RUN_INTERVAL_FLOOR_DAYS:
# three days for a daily job, about four and a half for one that skips weekends. Judged only on a steady record, a run
# on RUN_INTERVAL_MIN_DAYS days or more across RUN_INTERVAL_SPAN_DAYS or more, so a job run a few times by hand is
# never expected again.
RUN_DAILY_MEDIAN = 1.5
RUN_INTERVAL_SLACK = 1.5
RUN_INTERVAL_FLOOR_DAYS = 3.0
RUN_INTERVAL_MIN_DAYS = 5
RUN_INTERVAL_SPAN_DAYS = 7
# And a daily job runs on most days of its span: a weekday loader on 5 in 7. A monthly job run by hand in bursts has
# one-day gaps too, but its days cover a third of the span or less (build_h1b_ranks.py, Dec 8 2026: judged daily from
# six days in 18 and failed the morning check 15.9 days after its last run).
RUN_DAILY_COVERAGE = 0.5
# Modes that run until their work is done (a backfill, an archive walk, one year or one file by hand).
FINITE_MODES = frozenset({"--backfill", "--archive", "--all", "--fy", "--from-file", "--local", "--local-csv",
                          "--resume-check", "--dry-run", "--force"})
# Keys a stop doesn't mean a defect for, each with its reason. A job retired on purpose goes here until its rows age out
# of the RUN_FAILURE_WINDOW_DAYS window.
RUN_INTERVAL_EXEMPT = {
    "ingest_case_status_direct.py --docs": "runs after a release goes live, and a day with no release has none",
    "ingest_visa_bulletin.py": "State has refused scripts since Nov 2 2026, so the daily direct read exits without a "
    "run; the bulletin is read in a browser (browser-timer:bulletin-read, watched by check_browser_timers) and loaded "
    "through `permtracker-uscis bulletin-tables`, and a missed month still turns the visa-bulletin freshness red",
}
# The Mac's browser timers stop whenever the Mac sleeps: check_browser_timers warns on them by their own intervals.
RUN_INTERVAL_SKIP_PREFIXES = ("browser-timer:",)


def et_day(ms: int) -> datetime.date:
    from zoneinfo import ZoneInfo  # noqa: PLC0415
    return datetime.datetime.fromtimestamp(int(ms) / 1000, ZoneInfo("America/New_York")).date()


def run_interval(finished: list[int], now_ms: float) -> tuple[float, float] | None:
    """(days since the newest run, the days within which the next is due) for a key that runs about daily on a
    steady record; None for any other."""
    days = sorted({et_day(f) for f in finished})
    if len(days) < RUN_INTERVAL_MIN_DAYS or (days[-1] - days[0]).days < RUN_INTERVAL_SPAN_DAYS:
        return None
    gaps = sorted((b - a).days for a, b in zip(days, days[1:]))
    if statistics.median(gaps) > RUN_DAILY_MEDIAN or len(days) / ((days[-1] - days[0]).days + 1) < RUN_DAILY_COVERAGE:
        return None
    p90 = gaps[max(0, -(-9 * len(gaps) // 10) - 1)]
    return (now_ms - max(finished)) / 86_400_000, max(RUN_INTERVAL_FLOOR_DAYS, RUN_INTERVAL_SLACK * p90)


def check_run_intervals(db, now_ms: float | None = None) -> int:
    """Fail when a loader that runs about daily hasn't run within its own interval (see RUN_DAILY_MEDIAN)."""
    now = NOW_MS if now_ms is None else now_ms
    cutoff = int(now - RUN_FAILURE_WINDOW_DAYS * 86_400_000)
    try:
        rows = query_rows(db, "SELECT script, finished_at FROM ingest_runs WHERE finished_at >= ?", [cutoff])
    except RuntimeError as exc:
        return unreadable("ingest_runs (run intervals)", exc)
    runs: dict[str, list[int]] = {}
    for script, finished in rows:
        key = run_key(script)
        if finished is None or key.startswith(RUN_INTERVAL_SKIP_PREFIXES):
            continue
        runs.setdefault(key, []).append(int(finished))
    stopped, judged = [], 0
    for key in sorted(runs):
        mode = key.split()[1] if " " in key else ""
        if mode in FINITE_MODES or key in RUN_INTERVAL_EXEMPT:
            continue
        got = run_interval(runs[key], now)
        if got is None:
            continue
        judged += 1
        age, due = got
        if age > due:
            stopped.append((key, age, due))
    print(f"run intervals     : {judged} loaders run about daily; {len(stopped)} past their own interval")
    if not stopped:
        return 0
    # One line, so the morning report (daily_monitor.health_lines) carries each loader with its numbers.
    named = "; ".join(f"{k} (last ran {age:.1f} days ago, runs about daily, due within {due:.1f})" for k, age, due in stopped)
    print(f"\nOUR INGEST HAS STOPPED running for: {named}")
    print("A loader that ran to its end on purpose goes in RUN_INTERVAL_EXEMPT with the reason.")
    return 1


# ── The case index behind the full search ──────────────────────────────────
#
# The index (case_search and lca_search, its own database since Dec 2 2026) catches up on the cases DOL's live record
# moved every 15 minutes (permtracker-uscis@search-catchup). Once the index exists, a newest clean catch-up older than
# CASE_INDEX_STALE_MIN fails: the search then shows statuses older than it says. A database that can't be read fails.
CASE_INDEX_RUN = "build_case_index.py --changed-since-hours"
CASE_INDEX_STALE_MIN = 75


def check_case_index_fresh(db, now_ms: float | None = None) -> int:
    now = NOW_MS if now_ms is None else now_ms
    try:
        held = query_rows(db, "SELECT 1 FROM case_search LIMIT 1")
    except RuntimeError as exc:
        return unreadable("case index", exc)
    if not held:
        print("case index        : empty, not built yet")
        return 0
    cutoff = int(now - RUN_FAILURE_WINDOW_DAYS * 86_400_000)
    try:
        rows = query_rows(db, "SELECT MAX(finished_at) FROM ingest_runs WHERE script = ? AND status = 'ok' "
                              "AND finished_at >= ?", [CASE_INDEX_RUN, cutoff])
    except RuntimeError as exc:
        return unreadable("ingest_runs (the case index)", exc)
    newest = rows[0][0] if rows and rows[0] else None
    if newest is None:
        print("\nTHE CASE INDEX ISN'T CATCHING UP: it holds cases but no clean catch-up ran in the window. Is "
              "permtracker-uscis@search-catchup.timer enabled? `journalctl -u permtracker-uscis@search-catchup`.")
        return 1
    age_min = (now - int(newest)) / 60_000
    print(f"case index        : last caught up {age_min:.0f} minutes ago (due every 15)")
    if age_min <= CASE_INDEX_STALE_MIN:
        return 0
    print(f"\nTHE CASE INDEX HAS STOPPED CATCHING UP: its newest clean catch-up ran {age_min:.0f} minutes ago (due "
          "every 15), so the full search shows statuses from then. `journalctl -u permtracker-uscis@search-catchup`.")
    return 1


# ── A loader that wrote far less than before ────────────────────────────────
#
# A loader can finish `ok` after reading a cut-off file and write a fraction of its rows. Warned when a loader's newest
# clean run wrote under ROW_DROP_SHARE of the clean run before it, judged only where the runs before were steady (the
# ROW_DROP_STEADY_RUNS before the newest all within a factor of ROW_DROP_STEADY_SPREAD, none empty) and wrote at least
# ROW_DROP_MIN_ROWS: a loader whose count swings on its own never reads steady, and a small one's halving is noise.
ROW_DROP_SHARE = 0.5
ROW_DROP_STEADY_RUNS = 4
ROW_DROP_STEADY_SPREAD = 2.0
ROW_DROP_MIN_ROWS = 100
# The loaders whose written count is what changed since the last run, never what the source holds, so a quiet day
# writes few rows by design. By filename, whatever the mode.
ROW_DROP_EXEMPT = {
    "ingest_case_status_direct.py": "writes the statuses that changed, at DOL's own pace",
    "ingest_pwd_status_direct.py": "writes the wage requests whose status changed, at DOL's own pace",
    "sweep_serial_gaps.py": "writes the cases its gap walk found, which come in bursts",
    "ingest_warn.py": "writes the notices new or changed since the last read",
    "ingest_warn.py:server": "writes the notices new or changed since the last read",
    "ingest_whd.py": "writes the cases that changed (sync_rows)",
    "ingest_oflc_wages.py": "writes only a wage year whose file changed; a month with none writes 0 (Nov 14 2026)",
    "ingest_osha.py": "writes the inspections that changed (sync_rows)",
    "ingest_sam_exclusions.py": "writes the exclusions that changed (sync_rows)",
    "ingest_taa.py": "writes the petitions that changed (sync_rows)",
    "ingest_ppp.py": "writes the loans that changed (sync_rows)",
    "ingest_uscis_h1b_hub.py": "writes one fiscal year or two, as the hub's quarter requires",
    "ingest_uscis_quarterly.py": "writes only the files USCIS newly posted, none most days",
    "ingest_uscis_rfe.py": "writes only the fiscal years USCIS newly posted, none most days",
    "indexnow_submit.py": "counts the pages a pass told the search engines about, which follow the pass",
    "build_case_index.py": "writes the cases that moved or changed since its last run, none on a quiet night",
    "site_audit.py": "reads as many pages as its night's window allows; the report's site audit part judges it",
    "build_case_index.py --family uscis": "writes the receipts the sample's loads changed since its last run",
}


def row_drop(written: list[int]) -> tuple[int, int] | None:
    """(the newest run's rows, the run before's) when the newest is a drop on a steady record, newest first."""
    if len(written) < 1 + ROW_DROP_STEADY_RUNS:
        return None
    newest, before = written[0], written[1:1 + ROW_DROP_STEADY_RUNS]
    if min(before) <= 0 or max(before) > ROW_DROP_STEADY_SPREAD * min(before) or before[0] < ROW_DROP_MIN_ROWS:
        return None
    return (newest, before[0]) if newest < ROW_DROP_SHARE * before[0] else None


def check_row_drops(db, now_ms: float | None = None) -> int:
    """Warn when a loader's newest clean run wrote under half the rows of the clean run before it. A warning only:
    a source can shrink for real, and the note says which run to read."""
    now = NOW_MS if now_ms is None else now_ms
    cutoff = int(now - RUN_FAILURE_WINDOW_DAYS * 86_400_000)
    try:
        rows = query_rows(db, "SELECT script, rows_written, finished_at FROM ingest_runs "
                              "WHERE finished_at >= ? AND status = 'ok' ORDER BY finished_at DESC", [cutoff])
    except RuntimeError as exc:
        return unreadable("ingest_runs (rows written)", exc)
    written: dict[str, list[int]] = {}
    for script, n, _finished in rows:
        key = run_key(script)
        if n is None or str(n).strip() == "" or key.split()[0] in ROW_DROP_EXEMPT:
            continue
        written.setdefault(key, []).append(int(n))
    drops = [(k, got) for k in sorted(written) if (got := row_drop(written[k]))]
    print(f"rows written      : {len(written)} loaders compared; {len(drops)} wrote under half their run before; "
          f"not compared (each writes only what changed): {', '.join(sorted(ROW_DROP_EXEMPT))}")
    for key, (newest, before) in drops:
        print(f"::warning::{key}'s newest clean run wrote {newest:,} rows, under half the {before:,} of the clean run "
              "before it. A source that shrank for real reads like this, and so does a cut-off file: read the run's note")
    return 0


def check_cap_streak(db) -> int:
    """Warn when a job has stopped on its own cap or time budget on each of
    its last CAP_STREAK_RUNS runs. Never fails the check; see above."""
    for label, script in CAP_STREAK_JOBS:
        try:
            notes = [r[0] or "" for r in query_rows(
                db, "SELECT note FROM ingest_runs WHERE script = ? ORDER BY finished_at DESC LIMIT ?",
                [script, CAP_STREAK_RUNS])]
        except RuntimeError as exc:
            print(f"cap streak        : {label} unreadable ({str(exc)[:100]})")
            continue
        if len(notes) < CAP_STREAK_RUNS:
            print(f"cap streak        : {label} has {len(notes)} run(s) on record; "
                  f"{CAP_STREAK_RUNS} needed to judge")
            continue
        stopped = sum(1 for n in notes if SWEEP_CAP_NOTE in n or BUDGET_NOTE in n)
        if stopped == len(notes):
            print(f"cap streak        : {label} stopped on its own budget on each of "
                  f"its last {len(notes)} runs  BEHIND")
            print(f"::warning::the {label} has stopped on its own cap or time budget on "
                  f"each of its last {len(notes)} runs, so it is not keeping up with "
                  "DOL; raise its budget or run it more often")
        else:
            print(f"cap streak        : {label} finished its work on "
                  f"{len(notes) - stopped} of its last {len(notes)} runs  ok")
    return 0


def check_unclassified_statuses(db) -> int:
    """Warn on any status DOL uses that the sweep classifies as neither final
    nor pending. Such a row is read as pending, which is the safe default, so
    it never fails the check; but a finished case read as waiting is a wrong
    count on every page, and it sat unseen until Oct 7 2026 (725 closed H-2A
    job orders, 12 decided wage requests). A person decides which set it goes
    in, in ingest_pwd_status_direct.PROGRAMS and its TypeScript mirror."""
    from ingest_pwd_status_direct import PROGRAMS  # noqa: PLC0415
    found = 0
    for name, cfg in PROGRAMS.items():
        known = sorted(cfg["final"] | cfg["pending"])
        marks = ",".join("?" for _ in known)
        try:
            rows = query_rows(
                db,
                f"SELECT current_status, COUNT(*) FROM {cfg['table']} "
                f"WHERE upper(trim(current_status)) NOT IN ({marks}) GROUP BY current_status",
                known,
            )
        except RuntimeError as exc:
            print(f"unclassified      : {cfg['label']} unreadable ({str(exc)[:100]})")
            continue
        if not rows:
            print(f"unclassified      : {cfg['label']}: every status on record is classified  ok")
            continue
        found += len(rows)
        listed = ", ".join(f"{st} ({int(n):,})" for st, n in rows)
        print(f"unclassified      : {cfg['label']}: {listed}  UNCLASSIFIED")
        print(f"::warning::{cfg['label']} has statuses the sweep classifies as neither final nor "
              f"pending, read as pending until someone decides: {listed}")
    return 0


def check_warn_states(db) -> int:
    """Name every state the layoff reader covers that has never loaded. Freshness
    is judged on each state's own `warn-notices-<st>` row, and a state that has
    never written has no row, so it would never age into a failure: on Oct 25
    2026 the five states read through the Internet Archive were refused on their
    first run, and Kansas answered GitHub's runner with no results table. A
    warning every morning until each one loads (ingest_warn.STATES is the list);
    once a row exists, its own budget takes over."""
    from ingest_warn import DATASET, STATES  # noqa: PLC0415
    try:
        have = {str(r[0]) for r in query_rows(
            db, "SELECT dataset FROM data_freshness WHERE dataset LIKE ?", [f"{DATASET}-%"])}
    except RuntimeError as exc:
        print(f"layoff states     : unreadable ({str(exc)[:100]})")
        return 0
    never = sorted(cfg["name"] for st, cfg in STATES.items() if f"{DATASET}-{st}" not in have)
    if not never:
        print(f"layoff states     : all {len(STATES)} have loaded at least once  ok")
        return 0
    print(f"layoff states     : {len(never)} of {len(STATES)} never loaded  NEVER LOADED")
    print(f"::warning::Layoff notices have never loaded for {len(never)} state(s): {', '.join(never)}. "
          f"Each warns until it loads; read the WARN step of the newest Federal data ingest run")
    return 0


def check_policy_sources(db) -> int:
    """Name every policy source that has never loaded, the way check_warn_states
    names states: a source that never writes has no freshness row, so it would
    never age into a failure (a new reader whose host refuses its runner, say).
    A warning every morning until it loads; then its own budget takes over."""
    from lib_policy_feed import POLICY_DATASETS  # noqa: PLC0415
    try:
        have = {str(r[0]) for r in query_rows(db, "SELECT dataset FROM data_freshness", [])}
    except RuntimeError as exc:
        print(f"policy sources    : unreadable ({str(exc)[:100]})")
        return 0
    never = [d for d in POLICY_DATASETS if d not in have]
    if not never:
        print(f"policy sources    : all {len(POLICY_DATASETS)} have loaded at least once  ok")
        return 0
    print(f"policy sources    : {len(never)} of {len(POLICY_DATASETS)} never loaded  NEVER LOADED")
    print(f"::warning::Policy sources that have never loaded: {', '.join(never)}. Each warns until it loads; "
          f"read the newest run of its script (scripts/lib_policy_feed.py lists which)")
    return 0


# Jobs that read their pages in a browser, not on a server (Nov 3 2026): travel.state.gov and egov.uscis.gov
# refuse scripts and Search Console needs a sign-in. Such a job can stop unnoticed, and one that only
# loads when its source moved leaves no trace on a quiet day. So every firing records a heartbeat, due or not,
# through `permtracker-uscis browser-check <name> <note>` (script `browser-timer:<name>`), and a job that
# stopped shows here within days instead of when its dataset finally goes stale. Days allowed: the job's own
# interval plus a day. Keep this in step with the browser jobs' own schedules. The third value is the Eastern day a
# new job first runs (None once it has): before that day plus its allowance, never having checked in is expected
# (Nov 23 2026: visastats-read read "never checked in" the morning its first run was due).
BROWSER_TIMERS: dict[str, tuple[str, int, str | None]] = {
    "bulletin-read": ("the visa bulletin read", 2, None),
    "iv-tool-read": ("State's IV scheduling table", 2, None),
    "state-pages-read": ("NVC timeframes and visa wait times", 2, None),
    "uscis-times": ("USCIS's processing times", 8, None),
    "gsc-round": ("the Search Console round", 2, None),
    "embassy-read": ("the embassies' visa notices", 2, None),
    "visastats-read": ("VisaStats' community tracker", 2, None),  # daily since Nov 23 2026 (weekly before)
}
# A heartbeat whose note starts this way ran but couldn't read its page (Chrome closed, a challenge it
# couldn't clear by itself, the page moved).
BROWSER_FAILED = "could not read"
# A heartbeat whose note starts this way held itself on purpose ("held: <reason>"): OK while the hold is inside the
# timer's allowance, a warning once it's held longer.
BROWSER_HELD = "held:"


def check_browser_timers(db) -> int:
    """Warn when a browser timer hasn't checked in within its interval, couldn't read its page, or has held itself
    for longer than its interval.

    Never a failure: a browser job stops whenever the computer running it sleeps, and nothing on the server is
    wrong when it does. The warning says what to do."""
    from zoneinfo import ZoneInfo  # noqa: PLC0415
    today = datetime.datetime.fromtimestamp(NOW_MS / 1000, ZoneInfo("America/New_York")).date()
    for name, (label, days, first_due) in BROWSER_TIMERS.items():
        try:
            got = query_rows(db, "SELECT finished_at, note FROM ingest_runs WHERE script = ? "
                             "ORDER BY finished_at DESC LIMIT 60", [f"browser-timer:{name}"])
        except RuntimeError as exc:
            print(f"browser timer     : {name} unreadable ({str(exc)[:100]})")
            continue
        if not got:
            if first_due and today <= datetime.date.fromisoformat(first_due) + datetime.timedelta(days=days):
                print(f"browser timer     : {name} first runs {first_due}, so it hasn't checked in yet  ok")
                continue
            print(f"browser timer     : {name} has never checked in  NEVER")
            print(f"::warning::The browser timer {name} ({label}) has never checked in. It runs in a browser, "
                  "off this server: start it where the browser jobs run.")
            continue
        try:
            age = (NOW_MS - int(got[0][0])) / 86_400_000
        except (TypeError, ValueError, IndexError):
            print(f"browser timer     : {name} has an unreadable heartbeat ({str(got[0])[:80]})")
            continue
        note = str(got[0][1] or "")
        if age > days:
            print(f"browser timer     : {name} last checked in {age:.1f} days ago  STOPPED")
            print(f"::warning::The browser timer {name} ({label}) last checked in {age:.0f} days ago, past its "
                  f"{days}-day allowance: the browser job that runs it has probably ended. Start it again where "
                  "the browser jobs run.")
        elif note.startswith(BROWSER_FAILED):
            print(f"browser timer     : {name} ran but couldn't read its page  READ FAILED")
            print(f"::warning::The browser timer {name} ({label}) ran {age * 24:.0f} hours ago but couldn't read "
                  f"its page: {note[:200]}")
        elif note.startswith(BROWSER_HELD):
            reason = note[len(BROWSER_HELD):].strip()[:200] or "no reason given"
            # The hold runs from the oldest of the unbroken held heartbeats ending at the newest.
            since = int(got[0][0])
            for finished_at, n in got:
                if not str(n or "").startswith(BROWSER_HELD):
                    break
                try:
                    since = int(finished_at)
                except (TypeError, ValueError):
                    break
            held = (NOW_MS - since) / 86_400_000
            if held > days:
                print(f"browser timer     : {name} held for {held:.1f} days  HELD TOO LONG")
                print(f"::warning::The browser timer {name} ({label}) has held itself for {held:.0f} days, past its "
                      f"{days}-day allowance: {reason}")
            else:
                print(f"browser timer     : {name} held {held * 24:.0f} hours, inside its allowance: {reason}  ok")
        else:
            print(f"browser timer     : {name} checked in {age * 24:.0f} hours ago  ok")
    return 0


def check_data_gov_key(db) -> int:
    """Warn while the api.data.gov readers run on DEMO_KEY: 50 requests a day
    for the server's address, so they read twice a day, not every half hour.
    Never a failure: DEMO_KEY works, only less often. Read from each script's
    newest run note (lib_data_gov's `key_note`), so it works wherever the
    health check runs."""
    for script in ("ingest_regulations_gov.py", "ingest_congress_bills.py"):
        try:
            got = query_rows(db, "SELECT note FROM ingest_runs WHERE script = ? ORDER BY finished_at DESC LIMIT 1", [script])
        except RuntimeError as exc:
            print(f"data.gov key      : {script} unreadable ({str(exc)[:100]})")
            continue
        if got and "on DEMO_KEY" in (got[0][0] or ""):
            print(f"data.gov key      : {script} runs on DEMO_KEY  WAITING FOR KEY")
            print(f"::warning::{script} runs on DEMO_KEY: DATA_GOV_API_KEY isn't in the server's uscis.env, "
                  "so it reads twice a day instead of every half hour")
        elif got:
            print(f"data.gov key      : {script} runs on the site's key  ok")
    return 0


def check_unread_uscis_reports(db) -> int:
    """Warn when USCIS's data page carries a recent spreadsheet nothing of ours reads: a new report, or one renamed
    past its reader. The quarterly run walks the whole page and names them in its note (`unread_reports`). Never a
    failure: nothing broke, and reading it is work for a person."""
    try:
        got = query_rows(db, "SELECT note FROM ingest_runs WHERE script = 'ingest_uscis_quarterly.py' "
                             "ORDER BY finished_at DESC LIMIT 1")
    except RuntimeError as exc:
        print(f"unread USCIS files: unreadable ({str(exc)[:100]})")
        return 0
    note = str(got[0][0] or "") if got else ""
    if "UNREAD REPORTS:" in note:
        names = note.split("UNREAD REPORTS:", 1)[1].split(";")[0].strip()
        print(f"unread USCIS files: {names}  UNREAD")
        print(f"::warning::USCIS posted a report nothing of ours reads: {names}. Add a reader, or list it in "
              "OTHER_REPORTS (scripts/ingest_uscis_quarterly.py) with the reason it isn't read")
    elif got:
        print("unread USCIS files: every recent spreadsheet on the data page has a reader  ok")
    return 0


AGENCY_LISTS_DAYS = 3


def check_agency_lists(db) -> int:
    """Warn when an agency's own list names a form or a report this side says nothing about, no longer names one, or
    hasn't been read for AGENCY_LISTS_DAYS (scripts/watch_agency_lists.py). Never a failure: what to do is a person's call."""
    try:
        got = query_rows(db, "SELECT json FROM perm_docs WHERE key = 'agency_lists'")
        lists = json.loads(got[0][0]) if got else {}
    except (RuntimeError, ValueError, TypeError) as exc:
        print(f"agencies' own lists: unreadable ({str(exc)[:100]})")
        return 0
    for name, r in lists.items():
        news = [f"{word} {', '.join(r[key])}" for key, word in (("added", "new:"), ("gone", "gone:")) if r[key]]
        if (today_et() - datetime.date.fromisoformat(r["readOn"])).days > AGENCY_LISTS_DAYS:
            news.append(f"not read since {r['readOn']}")
        print(f"{name:22s} {r['listed']} on {r['agency']}'s page, read {r['readOn']}  {'; '.join(news) + '  UNREAD' if news else 'ok'}")
        if news:
            print(f"::warning::{r['agency']}'s own list ({r['page']}): {'; '.join(news)}. A new name gets a line where "
                  "scripts/data/agency_lists.json says the list is known")
    return 0


def check_posted_vs_typed(db) -> int:
    """Warn when the typed I-140 figures (the fallback in i140ProcessingTimes.ts) differ from USCIS's newest posting,
    as the posted-times loader compared them (`handCheck` in perm_docs['uscis_posted_times']). Never a failure: the
    pages print the posted figures while the doc is current, and the warning says which typed figure to update."""
    try:
        got = query_rows(db, "SELECT json FROM perm_docs WHERE key = 'uscis_posted_times'")
    except RuntimeError as exc:
        print(f"posted vs typed   : unreadable ({str(exc)[:100]})")
        return 0
    if not got:
        print("posted vs typed   : no posted-times doc yet")
        return 0
    try:
        check = (json.loads(got[0][0] or "{}").get("handCheck") or {})
    except ValueError:
        print("posted vs typed   : the posted-times doc doesn't parse")
        return 0
    try:
        doc = json.loads(got[0][0] or "{}")
        lag = (today_et() - datetime.date.fromisoformat(str(doc.get("newestRelease")))).days
    except (ValueError, TypeError):
        lag = None
    if lag is not None and lag > 4:
        # The project copies USCIS's page daily; past 4 days it has stopped, and USCIS's own posting date (the
        # freshness row) would take weeks to show it.
        print(f"posted copies     : the project's newest daily file is {lag} days old  SOURCE PAUSED")
        print(f"::notice::the jzebedee/uscis project's newest daily file is {lag} days old; the site keeps USCIS's "
              "newest posting until it's past its own budget, then prints the typed figures")
    differs = check.get("differs") or []
    if differs:
        print(f"posted vs typed   : {len(differs)} typed I-140 figure(s) differ  UPDATE THE FALLBACK")
        print("::warning::the typed I-140 figures in i140ProcessingTimes.ts differ from USCIS's newest posting: "
              + "; ".join(differs))
    else:
        print(f"posted vs typed   : {check.get('compared', 0)} typed I-140 figures match USCIS's newest posting  ok")
    return 0


def check_lookup_demand(db) -> int:
    try:
        rows = query_rows(db, "SELECT key, json FROM perm_docs WHERE key LIKE 'discovery_budget_%' "
                              "ORDER BY key DESC LIMIT ?", [LOOKUP_DEMAND_HISTORY + 1])
    except RuntimeError as exc:
        return unreadable("lookup demand", exc)
    counts = []
    for key, raw in rows:
        try:
            counts.append((str(key)[-10:], int(str(raw).strip('"'))))
        except (TypeError, ValueError):
            continue
    if len(counts) < 8:
        print(f"lookup demand     : {len(counts)} day(s) on record; 8 needed to judge")
        return 0
    (day, latest), history = counts[0], [n for _, n in counts[1:]]
    median = statistics.median(history)
    limit = max(LOOKUP_DEMAND_FLOOR, LOOKUP_DEMAND_MULTIPLE * median)
    spike = latest > limit
    print(f"lookup demand     : {latest:,} DOL lookups on {day} (median of the last "
          f"{len(history)} days {median:.0f}, limit {limit:,.0f})  {'SPIKE' if spike else 'ok'}")
    if spike:
        print("\nSomething is driving live case lookups far above this site's own rate. "
              "Read Cloudflare's Security Events for the zone, grouped by ASN and JA4, before "
              "anything else; the last time this happened it was one crawler on "
              "rotating addresses.")
        return 1
    return 0


def sheet_datasets(root: pathlib.Path) -> set[str]:
    """The community sheets' datasets, whose sentences datasetCoverage.ts builds from scripts/data/community_sheets.json
    (one per sheet, never typed), so the text scan above can't see them."""
    path = root / "scripts" / "data" / "community_sheets.json"
    try:
        sheets = json.loads(path.read_text(encoding="utf8")).get("sheets", [])
    except (OSError, ValueError):
        return set()
    return {f"community-sheet-{s['key']}" for s in sheets if isinstance(s, dict) and s.get("key")}


def check_coverage_stated(db) -> int:
    """Every registered dataset says what it CONTAINS, not just how often it arrives.

    Cadence is not coverage: "quarterly" doesn't say DOL's files hold only
    decided cases, and "daily" doesn't say the sweep includes pending cases but
    no wage. The sentences live in `src/lib/datasetCoverage.ts`; a vitest gate
    holds their shape, but only this check sees the live registry, so it is the
    one that can say a new dataset shipped without a sentence.
    """
    src = (pathlib.Path(__file__).resolve().parent.parent
           / "src" / "lib" / "datasetCoverage.ts")
    if not src.is_file():
        print("coverage: datasetCoverage.ts not found; skipping")
        return 0
    text = src.read_text(encoding="utf8", errors="ignore")
    # A row's sentence may sit on its own line, or follow its key wrapped in its kind: official("...").
    stated = set(re.findall(r'^\s*"?([a-z0-9-]+)"?:\s*$|^\s*"?([a-z0-9-]+)"?:\s*(?:(?:official|measured|community)\()?"',
                            text, re.M))
    have = {a or b for a, b in stated if (a or b)} | sheet_datasets(src.parent.parent.parent)
    registered = {str(r[0]) for r in query_rows(db, "SELECT dataset FROM data_freshness")}
    missing = sorted(registered - have)
    if missing:
        print(f"COVERAGE: {len(missing)} dataset(s) registered with no coverage "
              f"sentence: {', '.join(missing)}")
        print("  A reader sees its cadence and has to guess whether it holds "
              "pending cases. Add a line to src/lib/datasetCoverage.ts.")
        return 1
    print(f"coverage: all {len(registered)} registered datasets state what they contain")
    return 0


# Figures read by hand from a page no script can reach: USCIS's processing-times
# page answers every script with a Cloudflare challenge, so its I-140 figures
# are read in a browser and typed into
# src/lib/processing-times/i140ProcessingTimes.ts with the date read. A warning
# once they are older than USCIS's own six-month window; a failure only when
# they've gone unrefreshed for most of a year.
HAND_READ_WARN_DAYS = 120
HAND_READ_FAIL_DAYS = 270
# Their row in data_freshness: nothing stamps it when the file is read again, so it read Aug 17 2026 while the file
# said Oct 31 and warned that the agency hadn't republished (Nov 16 2026). The file's own date is the one that
# counts, so the freshness loop leaves this row to check_hand_read_figures. No page shows it.
HAND_READ_DATASETS = frozenset({"uscis-i140-times"})


def hand_read_verdict(as_of: datetime.date, today: datetime.date) -> str:
    age = (today - as_of).days
    if age > HAND_READ_FAIL_DAYS:
        return "fail"
    if age > HAND_READ_WARN_DAYS:
        return "warn"
    return "ok"


def check_i140_split(today: datetime.date | None = None, path: pathlib.Path | None = None) -> int:
    """USCIS's yearly I-140 medians, premium and not, read by hand the same way: a warning only, once past the window."""
    path = path or pathlib.Path(__file__).resolve().parent.parent / "src" / "lib" / "processing-times" / "i140PremiumSplit.ts"
    m = re.search(r'I140_SPLIT_READ_ON\s*=\s*"(\d{4}-\d{2}-\d{2})"', path.read_text(encoding="utf8")) if path.is_file() else None
    if not m:
        print("::warning::USCIS's premium and non-premium I-140 medians have no readable date in i140PremiumSplit.ts")
        return 0
    age = ((today or today_et()) - datetime.date.fromisoformat(m.group(1))).days
    if age > HAND_READ_WARN_DAYS:
        print(f"::warning::USCIS's premium and non-premium I-140 medians were read {age} days ago; read the two I-140 rows "
              "at https://egov.uscis.gov/processing-times/historic-pt in a browser and update i140PremiumSplit.ts")
    return 0


def check_hand_read_figures(today: datetime.date | None = None) -> int:
    src = (pathlib.Path(__file__).resolve().parent.parent
           / "src" / "lib" / "processing-times" / "i140ProcessingTimes.ts")
    if not src.is_file():
        print("hand-read figures: i140ProcessingTimes.ts not found; skipping")
        return 0
    m = re.search(r'PROCESSING_TIMES_AS_OF\s*=\s*"(\d{4}-\d{2}-\d{2})"',
                  src.read_text(encoding="utf8", errors="ignore"))
    if not m:
        print("HAND-READ FIGURES: PROCESSING_TIMES_AS_OF unreadable; the pages can't date them")
        return 1
    as_of = datetime.date.fromisoformat(m.group(1))
    today = today or today_et()
    verdict = hand_read_verdict(as_of, today)
    age = (today - as_of).days
    how = ("read the eight I-140 classes at https://egov.uscis.gov/processing-times/ "
           "in a browser (a script gets a challenge) and update the file and its date")
    if verdict == "fail":
        print(f"HAND-READ FIGURES: USCIS's I-140 processing times are {age} days old "
              f"(read {as_of}); {how}")
        return 1
    if verdict == "warn":
        print(f"::warning::USCIS's I-140 processing times were read {age} days ago "
              f"({as_of}); {how}")
        return 0
    print(f"hand-read figures: USCIS's I-140 processing times read {as_of} ({age} days)")
    return 0


# Every fee on the site is typed from one edition of USCIS's fee schedule (Form G-1055), which USCIS reissued 28 times in
# 2025 and 2026. A newer one means a person has to read it: no script changes a fee.
FEE_SCHEDULE = pathlib.Path(__file__).resolve().parent.parent / "convex" / "lib" / "perm" / "calculators" / "greenCardFees.ts"


def check_fee_schedule(db, path: pathlib.Path = FEE_SCHEDULE) -> int:
    """Fail when USCIS's form updates page names a fee schedule newer than the one our fees were read from."""
    from ingest_uscis_news import FORMS_KEY, edition_day  # noqa: PLC0415
    from lib_db import read_doc  # noqa: PLC0415
    src = path.read_text(encoding="utf8") if path.is_file() else ""
    typed = re.search(r'\bedition: "(\d{2}/\d{2}/\d{2})"', src)
    read = re.search(r'\breadIso: "(\d{4}-\d{2}-\d{2})"', src)
    if not (typed and read):
        print("FEE SCHEDULE: the edition our fees were read from is unreadable in greenCardFees.ts")
        return 1
    try:
        held = ((read_doc(db, FORMS_KEY) or {}).get("forms") or {}).get("G-1055")
    except Exception as e:  # noqa: BLE001 - a probe failing is itself a finding
        return unreadable("fee schedule", e)
    if not held:
        print("fee schedule      : USCIS's newest edition isn't stored yet")
        return 0
    newest = edition_day(held.get("edition"))
    behind = newest > edition_day(typed[1]) if newest else held["day"] >= read[1]
    if not behind:
        print(f"fee schedule      : our fees are from USCIS's newest edition, {typed[1]}  ok")
        return 0
    which = f"edition {held['edition']}" if newest else "a new edition whose date couldn't be read"
    print(f"FEE SCHEDULE: USCIS posted {which} of Form G-1055 on {held['day']}; our fees are from {typed[1]}. Read each fee "
          "again at https://www.uscis.gov/g-1055 and update convex/lib/perm/calculators/greenCardFees.ts")
    return 1


# How long the watched alerts may go unread before the report says so: they're read once a day.
ALERTS_UNREAD_DAYS = 4


def check_watched_alerts(db, today: datetime.date | None = None) -> int:
    """Warn when a USCIS alert our copy rests on no longer says what a person read, or hasn't been read for days.

    Never a failure: the page still shows the day it was read, and only a person can say what the new words change."""
    from ingest_uscis_news import ALERTS_KEY, watched_alerts  # noqa: PLC0415
    from lib_db import read_doc  # noqa: PLC0415
    try:
        doc = read_doc(db, ALERTS_KEY)
    except Exception as e:  # noqa: BLE001 - a probe failing is itself a finding
        print(f"::warning::the watched USCIS alerts couldn't be looked up: {str(e)[:100]}")
        return 0
    if not doc:
        print("::warning::the watched USCIS alerts haven't been read yet: the next run of ingest_uscis_news.py reads them")
        return 0
    age = ((today or today_et()) - datetime.date.fromisoformat(doc["read_on"])).days
    if age > ALERTS_UNREAD_DAYS:
        print(f"::warning::the watched USCIS alerts were last read {age} days ago; see ingest_uscis_news.py's runs")
    for w in watched_alerts():
        now = doc["alerts"].get(w["key"])
        if now is None or now["text"] == w["text"]:
            continue
        kind = "sentence" if w.get("sentence") else "alert"
        what = f"changed the words of its {kind}" if now["text"] else f"took down its {kind}"
        print(f"::warning::{w.get('agency', 'USCIS')} {what} holding \"{w['holds']}\" (first seen {now['since']}): read {w['url']}, correct "
              f"{', '.join(w['used_by'])}, then update scripts/data/watched_alerts.json")
    return 0


# The green card line's PERM medians by the quarter DOL decided them are typed in src/lib/greenCardLine.ts from the
# loaded files, and a receipt after the newest row takes that row: FY2026 Q4's file was loaded while the table stopped
# at Q3, so recent receipts used Q3's 440 days for Q4's 336 (found Nov 25 2026). A warning, never a failure.
GREEN_CARD_LINE = pathlib.Path(__file__).resolve().parent.parent / "src" / "lib" / "greenCardLine.ts"
QUARTER_ROW = re.compile(r"\{\s*fy:\s*(\d{4}),\s*q:\s*([1-4]),\s*days:\s*\d+\s*\}")


def decision_quarter(d: datetime.date) -> tuple[int, int]:
    """DOL's fiscal year and quarter for a decision day: the year starts October 1."""
    return (d.year + 1 if d.month >= 10 else d.year), (d.month - 10) % 12 // 3 + 1


def typed_quarters_verdict(newest_typed: tuple[int, int] | None, newest_decision: datetime.date | None) -> str:
    if newest_typed is None or newest_decision is None:
        return "unread"
    return "behind" if decision_quarter(newest_decision) > newest_typed else "ok"


def check_typed_perm_quarters(db, path: pathlib.Path = GREEN_CARD_LINE) -> int:
    """Whether the typed PERM medians reach the newest decision quarter the PERM table holds. Prints, returns 0."""
    try:
        text = path.read_text(encoding="utf8")
        block = text[text.index("PERM_DAYS_BY_DECISION_QUARTER"):]
        block = block[:block.index("];")]
        typed = [(int(a), int(b)) for a, b in QUARTER_ROW.findall(block)]
    except (OSError, ValueError):
        typed = []
    newest_typed = max(typed) if typed else None
    try:
        r = query_rows(db, "SELECT MAX(decision_date) FROM perm_cases")
        newest = datetime.date.fromisoformat(str(r[0][0])[:10]) if r and r[0] and r[0][0] else None
    except (RuntimeError, ValueError, TypeError, KeyError, IndexError):
        newest = None
    verdict = typed_quarters_verdict(newest_typed, newest)
    if verdict == "behind":
        fy, q = decision_quarter(newest)
        print(f"::warning::The green card line's typed PERM medians end at FY{newest_typed[0]} Q{newest_typed[1]}, but "
              f"perm_cases holds decisions through {newest} (FY{fy} Q{q}): add that quarter's median over certified cases "
              "to PERM_DAYS_BY_DECISION_QUARTER in src/lib/greenCardLine.ts")
    elif verdict == "unread":
        print("::warning::The green card line's typed PERM medians, or the newest PERM decision, couldn't be read")
    else:
        print(f"typed PERM medians: through FY{newest_typed[0]} Q{newest_typed[1]}, decisions through {newest}  ok")
    return 0


CONSULAR_FACTS = pathlib.Path(__file__).resolve().parent / "data" / "consular_facts.json"


#: The hand-kept records in consular_facts.json that go stale only by nobody re-reading them.
CONSULAR_RECORDS = {"pause": "consular pause", "familyParole": "family reunification parole",
                    "entryProclamation": "entry proclamation (countries listed)"}


def check_consular_facts(today: datetime.date | None = None, path: pathlib.Path = CONSULAR_FACTS) -> int:
    """The interview pause and the end of family reunification parole are hand-kept records (no
    agency publishes them as data), so they can only go stale by nobody re-reading them. A warning,
    never a failure: every page that prints one shows the day it was checked."""
    try:
        facts = json.loads(path.read_text(encoding="utf8"))
    except (OSError, ValueError) as exc:
        print(f"::warning::The consular pause record ({path.name}) is unreadable: {exc}")
        return 0
    today = today or today_et()
    for key, name in CONSULAR_RECORDS.items():
        try:
            record = facts[key]
            recheck = datetime.date.fromisoformat(record["recheckBy"])
            checked, status = record["checked"], record["status"]
        except (ValueError, KeyError, TypeError) as exc:
            print(f"::warning::The {name} record ({path.name}) is unreadable: {exc!r}")
            continue
        if today > recheck:
            print(f"::warning::The {name} record ({status}, checked {checked}) was due a "
                  f"re-read by {recheck}: read the sources it cites, then move checked and recheckBy")
        else:
            print(f"{name} record: {status}, checked {checked}, re-read by {recheck}")
    return 0


def main() -> int:
    db = Database()
    res = db.execute(
        "SELECT dataset, as_of, max_age_days, source, cadence, fetched_at "
        "FROM data_freshness "
        "ORDER BY dataset"
    )
    rows = rows_of(res)

    # A checker that cannot see its subject reads exactly like a pass. This has
    # bitten this project twice today alone.
    print(f"datasets registered : {len(rows)}")
    if not rows:
        print("FAIL: data_freshness is empty - the checker has no subject")
        return 2

    today = today_et()
    stale, unparseable = [], []
    print(f"{'dataset':22s} {'as_of':12s} {'age':>6s} {'budget':>7s}  verdict")
    for dataset, as_of, max_age, source, cadence, fetched_at in rows:
        if dataset in HAND_READ_DATASETS:
            print(f"{dataset:22s} read by hand; the hand-read check below dates it from its file")
            continue
        d = parse_as_of(str(as_of))
        if d is not None and max_age is None:
            # No maximum age (lib_db.stamp_freshness): a source typed in by hand loads only when there's something
            # to add, so no stretch without a load is an alarm. A NULL beside an unreadable date stays unreadable.
            print(f"{dataset:22s} {str(as_of):12s} {(today - d).days:>5}d {'none':>7s}  ok (no maximum age: loaded by hand)")
            continue
        if d is None or max_age is None:
            unparseable.append((dataset, as_of))
            print(f"{dataset:22s} {str(as_of):12s} {'?':>6s} {str(max_age):>7s}  UNREADABLE")
            continue
        age = (today - d).days
        budget = budget_for(str(cadence or ""), int(max_age))
        data_stale = age > budget
        bad = data_stale

        # `as_of` answers "is the source still publishing" and can be in the
        # future (the visa bulletin is dated by the month it covers, published
        # the month before), so it alone could never trip. `fetched_at` answers
        # "is our ingest still running". Check both, and let either trip.
        run_age = None
        if data_stale and self_stamped(d, fetched_at):
            # The dataset dates itself, so stale data IS our ingest stopping.
            stale.append((dataset + " (has not RUN)", age, budget, source))
            data_stale = False  # one line for one cause
        elif fetched_at is not None:
            run_age = (NOW_MS - int(fetched_at)) / 86_400_000
            # A run budget of twice the data budget, floored at a week: an ingest
            # may be idle between publications, but not forever.
            run_budget = max(7, budget * 2)
            if run_age > run_budget:
                bad = True
                stale.append((dataset + " (has not RUN)", int(run_age),
                              run_budget, source))
        # Report the as_of line only when the as_of itself is over budget, so a
        # future-dated row never prints a false "-34 days old".
        if data_stale:
            stale.append((dataset, age, budget, source))
        # A source that hasn't republished while our ingest reads it on time is the agency's wait, not a stale
        # ingest: freshness_verdict below decides it the same way, and its warning line says so.
        not_run = any(s[0] == dataset + " (has not RUN)" for s in stale)
        if data_stale and not not_run and is_layoff_list(dataset) and ROUTES.channel("ingest.layoffs-quiet") == "admin":
            stale.pop()
            print(f"{dataset:22s} no new notice since {as_of} (list read {et_clock(fetched_at)})  ok")
            continue
        waiting = data_stale and not not_run and not freshness_verdict([stale[-1]])[0]
        print(f"{dataset:22s} {str(as_of):12s} {age:>5}d {budget:>6}d  "
              f"{'waiting on the source' if waiting else 'STALE' if bad else 'ok'}")

    # Before the early returns below: a stale dataset and a failed run are
    # independent defects, and the report shows both.
    runs_bad = check_runs(db)
    print()
    frontier_bad = check_frontier(db)
    yield_bad = check_discovery_yield(db)
    backfill_bad = check_backfill(db)
    gapsweep_bad = check_gap_sweep(db)
    builders_bad = check_nightly_builders(db)
    watched_bad = check_watched(db)
    daytime_bad = check_daytime_pass(db)
    intervals_bad = check_run_intervals(db)
    index_bad = check_case_index_fresh(db)
    check_row_drops(db)         # a warning only; see ROW_DROP_SHARE
    check_cap_streak(db)        # a warning only; see CAP_STREAK_RUNS
    check_unclassified_statuses(db)   # a warning only; see its docstring
    check_warn_states(db)             # a warning only; see its docstring
    check_policy_sources(db)          # a warning only; see its docstring
    check_data_gov_key(db)            # a warning only; see its docstring
    check_unread_uscis_reports(db)    # a warning only; see its docstring
    check_agency_lists(db)            # a warning only; see its docstring
    check_browser_timers(db)          # a warning only; see its docstring
    check_posted_vs_typed(db)         # a warning only; see its docstring
    check_consular_facts()            # a warning only; see its docstring
    listed_bad = check_listed_datasets(db)
    demand_bad = check_lookup_demand(db)
    coverage_bad = check_coverage_stated(db)
    docs_bad = check_precomputed_docs(db)
    check_weekly_waits(db)            # a warning only; see its docstring
    views_bad = check_wage_views(db)
    lca_numbers_bad = check_lca_numbers(db)
    lca_years_bad = check_lca_years(db)
    handread_bad = check_hand_read_figures()
    fees_bad = check_fee_schedule(db)
    check_watched_alerts(db)          # a warning only; see its docstring
    check_i140_split()                # a warning only; see its docstring
    check_typed_perm_quarters(db)     # a warning only; see its docstring

    print()
    if unparseable:
        print(f"UNREADABLE as_of on {len(unparseable)}: "
              + ", ".join(f"{d} ({v!r})" for d, v in unparseable))
    if stale:
        # Name which half broke: our ingest stopped running (fix us), or the
        # source stopped publishing while our ingest keeps reading it (watch
        # it). `(has not RUN)` is appended above only for the first.
        failing, watching = freshness_verdict(stale)
        # STALE only when something here is ours or past its grace; the morning report keeps a line that starts
        # with it, and printed beside four agency waits it read as a fault in a green section.
        print(f"STALE: {len(stale)} dataset(s) past their own budget" if failing else
              f"{len(stale)} dataset(s) past their own budget, each waiting on its source")
        for dataset, age, budget, source in stale:
            print(f"  {dataset}: {age} days old, budget {budget} - source: {source}")
        not_run = [d for d, *_ in failing if d.endswith("(has not RUN)")]
        silent = [d for d, *_ in failing if not d.endswith("(has not RUN)")]
        if not_run:
            print(f"\nOUR INGEST HAS STOPPED for: {', '.join(not_run)}. It has not "
                  "fetched in twice its data budget, so this is ours to fix.")
        if watching:
            names = ", ".join(d for d, *_ in watching)
            print(f"\nTHE SOURCE HAS NOT REPUBLISHED for: {names}. "
                  "Our ingest is still fetching (it has a recent run above); the "
                  "agency's own as-of stamp has not moved. Check the agency's page "
                  "before touching any code - the site is meanwhile serving the last "
                  "good numbers under their own as-of date, which is honest but "
                  "invisible. This is a WARNING, not a failure, until "
                  f"{SOURCE_PAUSED_GRACE}x the budget.")
            # A warning the morning report shows, unless the routing list keeps a late load on the admin page.
            mark = "::warning::" if ROUTES.channel("ingest.late") != "admin" else "  "
            for d, age, budget, _src in watching:
                print(f"{mark}{d} is {age} days old against a {budget}-day "
                      "budget; the agency has not republished and our ingest is "
                      f"fine. Becomes a failure at {budget * SOURCE_PAUSED_GRACE} days.")
        if silent:
            print(f"\nTHE SOURCE HAS BEEN SILENT PAST {SOURCE_PAUSED_GRACE}x ITS BUDGET "
                  f"for: {', '.join(silent)}. Long enough that the page may have moved "
                  "or the parser may be reading a stale element: a human should look.")
        if failing:
            return 1
    # An unreadable date is a real defect too: it means DataProvenance cannot
    # compute an age either, so the page silently stops warning about that row.
    if (runs_bad or frontier_bad or yield_bad or backfill_bad or demand_bad
            or coverage_bad or gapsweep_bad or builders_bad or watched_bad or daytime_bad or docs_bad or views_bad
            or lca_numbers_bad or lca_years_bad or handread_bad or fees_bad or intervals_bad or index_bad or listed_bad or unparseable):
        return 1
    print("All datasets within their declared freshness budgets, every ingest's "
          "most recent run finished clean, the discovery frontier is moving, the "
          "gap sweep is re-asking what the walk skipped, every nightly rebuild "
          "ran, no backfill has "
          "stalled, every precomputed doc is present and current, and lookup "
          "demand is at its normal rate.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
