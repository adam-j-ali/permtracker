#!/usr/bin/env python3
"""CBP's passport-control waits for arriving flights at US airports.

    python3 scripts/ingest_airport_waits.py daily [--dry-run]
    python3 scripts/ingest_airport_waits.py history --cache DIR     # read every month CBP holds, once
    python3 scripts/ingest_airport_waits.py load --cache DIR        # store what `history` saved

CBP's Airport Wait Times page (https://awt.cbp.gov/; no robots file) reads two requests, and so does this: GET
/api/waitTime (the airports, their terminals and the days held) and POST /api/waitTime with an airport and a date
range. Each row of an answer is one terminal and one arrival hour on the airport's own clock. A wait is what CBP
calls a flight processing time: how long arriving passengers took to clear passport control, not baggage or the
rest of the airport. CBP publishes them about two days behind and revises them.

WHAT IS STORED (never the raw hours; the server's disk is short):
  airport_wait_days   one row an airport, terminal and day, with the name CBP gave the terminal that day
  airport_wait_hours  one row an airport, terminal, month, weekday and arrival hour
  airport_wait_day_hours  one row an airport and day, its arrival hours' sums over every terminal packed as text

Every average is weighted by passengers: a row's `*_sum` is each hour's average wait times the passengers it covers,
added up, and the average over any set of rows is that sum over those passengers. An hour with no passengers of a
kind adds nothing, so it is never a wait of zero.

`daily` reads each airport again from the first of the month that holds the day a week before the newest one, and
replaces those months whole, so CBP's revisions of recent days are taken and the hourly sums never need the raw rows.
`history` is paced at one request every PAUSE_S seconds and keeps each answer, so a stopped run goes on where it was.
"""
from __future__ import annotations

import argparse
import datetime
import gzip
import json
import os
import sys
import time
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_db import Database, next_month, query_rows, record_run, run_together, stamp_freshness, stmt  # noqa: E402
from lib_gov_data import fetch, log  # noqa: E402

SCRIPT = "ingest_airport_waits.py"
DATASET = "cbp-airport-waits"
PAGE = "https://awt.cbp.gov/"
URL = "https://awt.cbp.gov/api/waitTime"
PAUSE_S = 5.0
TIMEOUT_S = 120
# Waits before asking again after a failed request (a 403 is never asked again).
RETRY_WAITS_S = (60, 300)
# The daily run reads back this far behind CBP's newest day, then to the start of that month.
REVISED_DAYS = 7
MAX_AGE_DAYS = 6
# CBP listed 46 airports on Dec 29 2026; far fewer is a broken answer.
MIN_AIRPORTS = 35
# No hour has been near this; a larger figure is a fault in the feed and isn't counted.
MAX_MINUTES = 24 * 60

# The airports the site has a page for: a code CBP adds is read and stored, and warned about.
REGISTRY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "airports.json")

# CBP's bands of passengers by minutes waited, in order.
BANDS = ("0_15", "16_30", "31_45", "46_60", "61_90", "91_120", "121")

SUMS = ("flights", "passengers", "measured", "wait_sum", "max_wait",
        "us_pax", "us_sum", "us_max", "non_pax", "non_sum", "non_max")
MAXES = ("max_wait", "us_max", "non_max")
BAND_COLS = tuple(f"band_{i}" for i in range(len(BANDS)))

_INTS = ", ".join(f"{c} INTEGER NOT NULL" for c in SUMS)
DDL = [
    f"""CREATE TABLE IF NOT EXISTS airport_wait_days (
        airport TEXT NOT NULL, terminal TEXT NOT NULL, day TEXT NOT NULL, terminal_name TEXT NOT NULL, {_INTS},
        {", ".join(f"{c} INTEGER NOT NULL" for c in BAND_COLS)},
        PRIMARY KEY (airport, terminal, day)) WITHOUT ROWID""",
    "CREATE INDEX IF NOT EXISTS airport_wait_days_day ON airport_wait_days (day)",
    f"""CREATE TABLE IF NOT EXISTS airport_wait_hours (
        airport TEXT NOT NULL, terminal TEXT NOT NULL, month TEXT NOT NULL, weekday INTEGER NOT NULL,
        hour INTEGER NOT NULL, days INTEGER NOT NULL, {_INTS},
        PRIMARY KEY (airport, terminal, month, weekday, hour)) WITHOUT ROWID""",
    # `hours` is a JSON list read as it is by src/lib/airportDates.ts: HOUR_FIELDS for each arrival hour in turn.
    """CREATE TABLE IF NOT EXISTS airport_wait_day_hours (
        airport TEXT NOT NULL, weekday INTEGER NOT NULL, day TEXT NOT NULL, hours TEXT NOT NULL,
        PRIMARY KEY (airport, weekday, day)) WITHOUT ROWID""",
]
HOUR_FIELDS = ("non_pax", "non_sum", "us_pax", "us_sum")


class Refusal(Exception):
    """The answer isn't what this loader reads, or CBP turned it away; nothing is stored from it."""


def _int(value: object) -> int:
    return int(value) if isinstance(value, (int, float)) and value >= 0 else 0


def _minutes(value: object) -> int | None:
    n = _int(value)
    return n if n <= MAX_MINUTES else None


def figures(item: dict) -> dict:
    """One terminal and hour as the sums the tables hold."""
    bands = [_int(item.get(f"Average_{b}_PassengerCount")) for b in BANDS]
    out = {"flights": _int(item.get("FlightCount")), "passengers": _int(item.get("TotalPassengerCount")),
           "bands": bands}
    # CBP's overall average covers the passengers it banded; the ones it excluded from wait reporting aren't in it.
    for prefix, count, average, longest in (
            ("", sum(bands), "AverageWait", "MaxWait"),
            ("us_", _int(item.get("UsaPassengerCount")), "UsaPassengerAverageWait", "UsaPassengerMaxWait"),
            ("non_", _int(item.get("NonUsaPassengerCount")), "NonUsaPassengerAverageWait", "NonUsaPassengerMaxWait")):
        avg, top = _minutes(item.get(average)), _minutes(item.get(longest))
        if count == 0 or avg is None or top is None:
            count, avg, top = 0, 0, 0
        out[prefix + ("measured" if not prefix else "pax")] = count
        out[prefix + ("wait_sum" if not prefix else "sum")] = count * avg
        out[prefix + ("max_wait" if not prefix else "max")] = top
    return out


def add(into: dict, more: dict) -> None:
    for key in SUMS:
        into[key] = max(into.get(key, 0), more[key]) if key in MAXES else into.get(key, 0) + more[key]
    into["bands"] = [a + b for a, b in zip(into.get("bands", [0] * len(BANDS)), more["bands"])]


def summarize(items: list[dict]) -> tuple[dict, dict]:
    """({(terminal, day): sums with the terminal's name}, {(terminal, month, weekday, hour): sums with days}).

    Days and hours are the ones CBP prints, on the airport's clock, so a night the clocks change has one hour
    fewer or two rows for one hour; both add up without any conversion. Weekday 0 is Sunday, as the site counts.
    """
    days: dict[tuple, dict] = {}
    hours: dict[tuple, dict] = {}
    seen: dict[tuple, set] = {}
    for item in items:
        terminal, day = str(item["SiteId"]), str(item["FlightDate"])
        hour = int(str(item["HourRange"])[:2])
        weekday = datetime.date.fromisoformat(day).isoweekday() % 7
        got = figures(item)
        of_day = days.setdefault((terminal, day), {})
        add(of_day, got)
        of_day["name"] = " ".join(str(item.get("TerminalName") or terminal).split())
        key = (terminal, day[:7], weekday, hour)
        add(hours.setdefault(key, {}), got)
        seen.setdefault(key, set()).add(day)
    for key, sums in hours.items():
        sums["days"] = len(seen[key])
    return days, hours


def by_day_and_hour(items: list[dict]) -> dict[str, list[int]]:
    """{day: [hour, *HOUR_FIELDS, ...]} over every terminal, the hours in order."""
    days: dict[str, dict[int, dict]] = {}
    for item in items:
        add(days.setdefault(str(item["FlightDate"]), {}).setdefault(int(str(item["HourRange"])[:2]), {}), figures(item))
    return {day: [n for hour, s in sorted(hours.items()) for n in (hour, *(s[c] for c in HOUR_FIELDS))]
            for day, hours in days.items()}


def statements(airport: str, month: str, items: list[dict]) -> list[dict]:
    """The writes that replace one airport's month."""
    of_month = [i for i in items if str(i.get("FlightDate", "")).startswith(month)]
    days, hours = summarize(of_month)
    if not days:
        return []
    out = [stmt("DELETE FROM airport_wait_days WHERE airport = ? AND day >= ? AND day < ?",
                [airport, month, next_month(month)]),
           stmt("DELETE FROM airport_wait_hours WHERE airport = ? AND month = ?", [airport, month]),
           stmt("DELETE FROM airport_wait_day_hours WHERE airport = ? AND day >= ? AND day < ?",
                [airport, month, next_month(month)])]
    day_cols = ("airport", "terminal", "day", "terminal_name", *SUMS, *BAND_COLS)
    hour_cols = ("airport", "terminal", "month", "weekday", "hour", "days", *SUMS)
    for (terminal, day), s in days.items():
        out.append(_insert("airport_wait_days", day_cols,
                           [airport, terminal, day, s["name"], *(s[c] for c in SUMS), *s["bands"]]))
    for (terminal, _, weekday, hour), s in hours.items():
        out.append(_insert("airport_wait_hours", hour_cols,
                           [airport, terminal, month, weekday, hour, s["days"], *(s[c] for c in SUMS)]))
    for day, packed in by_day_and_hour(of_month).items():
        out.append(_insert("airport_wait_day_hours", ("airport", "weekday", "day", "hours"),
                           [airport, datetime.date.fromisoformat(day).isoweekday() % 7, day,
                            json.dumps(packed, separators=(",", ":"))]))
    return out


def _insert(table: str, columns: tuple[str, ...], values: list) -> dict:
    return stmt(f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join('?' * len(columns))})", values)


def store(db: Database, airport: str, items: list[dict], months: list[str]) -> tuple[int, list[str]]:
    """Replace `airport`'s `months` with `items`, a month to a transaction. Returns (day rows written, months kept).

    A month the answer has fewer days for than are held keeps what's held: a cut-short or empty answer is not proof
    that nobody landed.
    """
    written, short = 0, []
    for month in months:
        writes = statements(airport, month, items)
        days = len({str(i["FlightDate"]) for i in items if str(i.get("FlightDate", "")).startswith(month)})
        held = int(query_rows(db, "SELECT COUNT(DISTINCT day) FROM airport_wait_days "
                                  "WHERE airport = ? AND day >= ? AND day < ?", [airport, month, next_month(month)])[0][0])
        if days < held:
            log(f"::warning::{airport} {month}: CBP's answer has {days} days and {held} are held; what's held is kept")
            short.append(month)
            continue
        if not writes:
            continue
        run_together(db, writes)
        written += sum(1 for w in writes if w["stmt"]["sql"].startswith("INSERT INTO airport_wait_days"))
    return written, short


def ask(body: dict | None = None) -> object:
    """One request to CBP, parsed. A 403 or a page that isn't JSON (a challenge) is a Refusal, never retried."""
    for wait in (*RETRY_WAITS_S, None):
        try:
            raw = fetch(URL, referer=PAGE, attempts=1, timeout=TIMEOUT_S, body=body)
            break
        except urllib.error.HTTPError as exc:
            if exc.code == 403:
                raise Refusal("CBP answered 403; stop and look") from exc
            if wait is None:
                raise
            log(f"  HTTP {exc.code}; asking again in {wait}s")
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            if wait is None:
                raise
            log(f"  {exc}; asking again in {wait}s")
        time.sleep(wait)
    try:
        return json.loads(raw)
    except ValueError as exc:
        raise Refusal(f"CBP's answer isn't JSON: {raw[:120]!r}") from exc


def airports_and_last_day() -> tuple[list[str], str, str]:
    """(airport codes, first day held, newest day held)."""
    listing = ask()
    codes = sorted({str(a["IATA"]) for a in listing["Airports"]})
    if len(codes) < MIN_AIRPORTS:
        raise Refusal(f"CBP lists {len(codes)} airports, fewer than {MIN_AIRPORTS}")
    span = listing["FlightDateRange"]
    with open(REGISTRY, encoding="utf-8") as f:
        known = {a["code"] for a in json.load(f)["airports"]}
    if new := sorted(set(codes) - known):
        log(f"::warning::airports CBP lists that data/airports.json doesn't: {', '.join(new)}")
    return codes, span["MinFlightDate"], span["MaxFlightDate"]


def rows_between(airport: str, first: str, last: str) -> list[dict]:
    answer = ask({"Id": airport, "FromDate": first, "ToDate": last})
    items = answer.get("Items") if isinstance(answer, dict) else None
    if not isinstance(items, list):
        raise Refusal(f"{airport} {first} to {last}: no list of rows in CBP's answer")
    return items


def months_of(first: str, last: str) -> list[str]:
    out, month = [], first[:7]
    while month <= last[:7]:
        out.append(month)
        month = next_month(month)
    return out


def month_span(month: str, first: str, last: str) -> tuple[str, str]:
    """`month`'s first and last day, kept inside the days CBP holds."""
    end = datetime.date.fromisoformat(f"{next_month(month)}-01") - datetime.timedelta(days=1)
    return max(f"{month}-01", first), min(end.isoformat(), last)


def cache_file(cache: str, airport: str, month: str) -> str:
    return os.path.join(cache, airport, f"{month}.json.gz")


def history(cache: str) -> int:
    """Every airport and month not yet saved, the newest month first, so the recent figures are in early."""
    codes, first, last = airports_and_last_day()
    todo = [(a, m) for m in reversed(months_of(first, last)) for a in codes
            if not os.path.exists(cache_file(cache, a, m))]
    log(f"{len(codes)} airports, {first} to {last}; {len(todo)} airport-months to read")
    for done, (airport, month) in enumerate(todo, 1):
        time.sleep(PAUSE_S)
        items = rows_between(airport, *month_span(month, first, last))
        path = cache_file(cache, airport, month)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with gzip.open(path + ".part", "wt", encoding="utf-8") as f:
            json.dump(items, f, separators=(",", ":"))
        os.replace(path + ".part", path)
        if done % 50 == 0 or done == len(todo):
            log(f"{done}/{len(todo)} read, last {airport} {month} ({len(items)} rows)")
    return 0


def load(db: Database, cache: str) -> int:
    """Store every saved airport-month."""
    started, written = time.time(), 0
    db.script(DDL)
    for airport in sorted(os.listdir(cache)):
        folder = os.path.join(cache, airport)
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            if not name.endswith(".json.gz"):
                continue
            with gzip.open(os.path.join(folder, name), "rt", encoding="utf-8") as f:
                items = json.load(f)
            written += store(db, airport, items, [name[:7]])[0]
        log(f"{airport} stored; {written} day rows so far")
    newest = query_rows(db, "SELECT MAX(day) FROM airport_wait_days")[0][0]
    stamp(db, newest, f"loaded from saved months, {written} day rows")
    record_run(db, SCRIPT, status="ok", rows_written=written, note="history load", started_at=started)
    return 0


def stamp(db: Database, as_of: str | None, note: str) -> None:
    stamp_freshness(db, DATASET, as_of=as_of, source=PAGE, cadence="Daily", note=note[:500],
                    max_age_days=MAX_AGE_DAYS)


def daily(db: Database | None) -> int:
    started, written, failed = time.time(), 0, []
    try:
        codes, first, last = airports_and_last_day()
        since = datetime.date.fromisoformat(last) - datetime.timedelta(days=REVISED_DAYS)
        start = max(since.replace(day=1).isoformat(), first)
        if db is not None:
            db.script(DDL)
        for airport in codes:
            time.sleep(PAUSE_S)
            try:
                items = rows_between(airport, start, last)
                if db is None:
                    log(f"dry run: {airport} {len(items)} rows from {start} to {last}")
                else:
                    stored, short = store(db, airport, items, months_of(start, last))
                    written += stored
                    if short:
                        failed.append(airport)
            except Refusal:
                raise
            except Exception as exc:  # noqa: BLE001 - the other airports are still read; the run ends red
                log(f"::warning::{airport}: {type(exc).__name__}: {exc}")
                failed.append(airport)
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise
    if db is None:
        return 1 if failed else 0
    note = f"{len(codes) - len(failed)} of {len(codes)} airports, {start} to {last}"
    if failed:
        note += f"; not read: {', '.join(failed)}"
        record_run(db, SCRIPT, status="failed", rows_written=written, note=note[:300], started_at=started)
        return 1
    stamp(db, last, note)
    record_run(db, SCRIPT, status="ok", rows_written=written, note=note, started_at=started)
    log(f"{note}; {written} day rows")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=("daily", "history", "load"))
    ap.add_argument("--cache", help="where `history` saves CBP's answers and `load` reads them")
    ap.add_argument("--dry-run", action="store_true", help="daily: read and print; write nothing")
    args = ap.parse_args()
    if args.mode == "daily":
        return daily(None if args.dry_run else Database())
    if not args.cache:
        ap.error(f"{args.mode} needs --cache")
    return history(args.cache) if args.mode == "history" else load(Database(), args.cache)


if __name__ == "__main__":
    sys.exit(main())
