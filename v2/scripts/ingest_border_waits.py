#!/usr/bin/env python3
"""CBP's waits at the land crossings, read every 15 minutes.

    python3 scripts/ingest_border_waits.py [--dry-run] [--from-file saved.json]

CBP's feed (https://bwt.cbp.gov/api/bwtnew, the one its own Border Wait Times site reads; bwt.cbp.gov publishes no
robots file) gives each port's lanes with a wait in minutes, the lanes open and the hour CBP read them ("At 2:00 am
PST"). The crossings and lanes the site knows are in scripts/data/border_crossings.json.

WHAT IS STORED, all keyed by crossing and lane:
  border_wait_now       the newest reading of each lane
  border_wait_crossings each crossing's hours, CBP's notice and when we last read it
  border_wait_readings  a row each time a lane's figure changed, kept for good
  border_wait_hours     for each weekday and hour (the crossing's own clock), how many readings and their minutes
                        added up, kept for good: the usual wait is that sum over that count

A lane CBP calls "Update Pending", closed or N/A has no wait, never a wait of zero, and counts toward no average.
An hourly reading counts once however often it is read back (`counted_at`). A lane CBP stops listing keeps its row,
marked "unlisted", which the site leaves out. Nothing here deletes a row. This loader never estimates a wait.
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_db import Database, query_rows, record_run, run_together, stamp_freshness, stmt  # noqa: E402
from lib_gov_data import fetch, log  # noqa: E402

SCRIPT = "ingest_border_waits.py"
DATASET = "border-waits"
URL = "https://bwt.cbp.gov/api/bwtnew"
REGISTRY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "border_crossings.json")
# The job runs every 15 minutes under a 3-minute limit: two tries of 30 seconds.
ATTEMPTS = 2
TIMEOUT_S = 30
# The feed listed 85 ports on Dec 29 2026; far fewer is a broken answer.
MIN_PORTS = 60
# No lane has ever been posted near this; a larger figure is a fault in the feed.
MAX_MINUTES = 720
MAX_AGE_DAYS = 2
# A lane CBP no longer lists: its row stays, and the site leaves it out.
UNLISTED = "unlisted"

STATUSES = {"no delay": "open", "delay": "open", "lanes closed": "closed", "update pending": "pending", "n/a": None}
HOUR = re.compile(r"^At\s+(?:(\d{1,2}):\d{2}\s*([ap]m)|(noon|midnight))\b", re.I)

DDL = [
    """CREATE TABLE IF NOT EXISTS border_wait_now (
        crossing TEXT NOT NULL, lane TEXT NOT NULL, status TEXT NOT NULL, minutes INTEGER, lanes_open INTEGER,
        read_at TEXT, counted_at TEXT, PRIMARY KEY (crossing, lane))""",
    """CREATE TABLE IF NOT EXISTS border_wait_crossings (
        crossing TEXT PRIMARY KEY, hours TEXT, notice TEXT, checked_at INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS border_wait_readings (
        crossing TEXT NOT NULL, lane TEXT NOT NULL, read_at TEXT NOT NULL, status TEXT NOT NULL,
        minutes INTEGER, lanes_open INTEGER, PRIMARY KEY (crossing, lane, read_at, status)) WITHOUT ROWID""",
    """CREATE TABLE IF NOT EXISTS border_wait_hours (
        crossing TEXT NOT NULL, lane TEXT NOT NULL, weekday INTEGER NOT NULL, hour INTEGER NOT NULL,
        readings INTEGER NOT NULL, minutes_total INTEGER NOT NULL, first_day TEXT NOT NULL,
        PRIMARY KEY (crossing, lane, weekday, hour)) WITHOUT ROWID""",
]


class Refusal(Exception):
    """The feed isn't what this loader reads; nothing is stored."""


def registry() -> dict:
    with open(REGISTRY, encoding="utf-8") as f:
        return json.load(f)


def _count(text: object) -> int | None:
    s = str(text or "").strip()
    return int(s) if s.isdigit() else None


def local_stamp(port: dict) -> datetime.datetime:
    """The port's own day and time when CBP wrote the feed."""
    return datetime.datetime.strptime(f"{port['date']} {port['time']}", "%m/%d/%Y %H:%M:%S")


def reading_at(update_time: str, port: dict) -> str | None:
    """CBP's hour for a lane ("At 2:00 am PST") as "YYYY-MM-DDTHH" on the port's own clock, or None.

    CBP gives the hour alone: the day is the day it wrote the feed, or the day before when that hour hasn't
    come yet (an "11:00 pm" reading served just after midnight).
    """
    m = HOUR.match(update_time.strip())
    if not m:
        return None
    if m.group(3):
        hour = 12 if m.group(3).lower() == "noon" else 0
    else:
        hour = int(m.group(1)) % 12 + (12 if m.group(2).lower() == "pm" else 0)
    now = local_stamp(port)
    day = now.date() - datetime.timedelta(days=1 if hour > now.hour else 0)
    return f"{day.isoformat()}T{hour:02d}"


def lane_reading(cell: dict, port: dict) -> dict | None:
    """One lane of one port: {status, minutes, lanes_open, read_at}, or None where there is no such lane."""
    word = str(cell.get("operational_status") or "").strip().lower()
    status = STATUSES.get(word, "pending")
    if word not in STATUSES:
        log(f"::warning::a lane status this loader doesn't know: {word!r}")
    if status is None:
        return None
    reading = {"status": status, "minutes": None, "lanes_open": None, "read_at": None}
    if status != "open":
        return reading
    minutes = _count(cell.get("delay_minutes"))
    at = reading_at(str(cell.get("update_time") or ""), port)
    if minutes is None or minutes > MAX_MINUTES or at is None:
        return {**reading, "status": "pending"}
    return {**reading, "minutes": minutes, "lanes_open": _count(cell.get("lanes_open")), "read_at": at}


def parse(feed: object, reg: dict) -> tuple[dict, dict, list[str]]:
    """(lane readings by (crossing, lane), crossing details by slug, port numbers the site doesn't know)."""
    if not isinstance(feed, list) or len(feed) < MIN_PORTS:
        raise Refusal(f"the feed isn't a list of at least {MIN_PORTS} ports")
    ports = {p["port_number"]: p for p in feed}
    known = {i for c in reg["crossings"] for i in c["ids"]} | set(reg["skip"])
    lanes: dict[tuple[str, str], dict] = {}
    details: dict[str, dict] = {}
    for c in reg["crossings"]:
        mine = [ports[i] for i in c["ids"] if i in ports]
        if not mine:
            continue
        details[c["slug"]] = {"hours": mine[0].get("hours") or "",
                              "notice": " ".join(str(mine[0].get("construction_notice") or "").split())}
        for lane in reg["lanes"]:
            group, name = lane["feed"]
            # The first entry that reports the lane, else the first that only says it has one.
            best = None
            for port in mine:
                got = lane_reading((port.get(group) or {}).get(name) or {}, port)
                if got is None:
                    continue
                if got["status"] == "closed" or got["status"] == "pending":
                    got["read_at"] = local_stamp(port).strftime("%Y-%m-%dT%H")
                if best is None or (best["status"] == "pending" and got["status"] != "pending"):
                    best = got
            if best:
                lanes[(c["slug"], lane["key"])] = best
    return lanes, details, sorted(set(ports) - known)


def changes(lanes: dict, held: dict) -> tuple[list, list, list]:
    """What to write: (rows for border_wait_now, changed-figure rows, hourly readings not yet counted).

    `held` is {(crossing, lane): (status, minutes, lanes_open, read_at, counted_at)}.
    """
    now_rows, changed, counted = [], [], []
    for (crossing, lane), r in lanes.items():
        status, minutes, lanes_open, read_at = r["status"], r["minutes"], r["lanes_open"], r["read_at"]
        was = held.get((crossing, lane))
        counted_at = was[4] if was else None
        if status == "open" and (counted_at is None or read_at > counted_at):
            counted.append((crossing, lane, read_at, minutes))
            counted_at = read_at
        figure = (status, minutes, lanes_open)
        if was is None or was[:3] != figure:
            changed.append((crossing, lane, read_at, status, minutes, lanes_open))
        # A closed or unreported lane keeps the hour its status began.
        elif status != "open":
            read_at = was[3]
        row = (status, minutes, lanes_open, read_at, counted_at)
        if was != row:
            now_rows.append((crossing, lane, *row))
    for (crossing, lane), was in held.items():
        if (crossing, lane) not in lanes and was[0] != UNLISTED:
            now_rows.append((crossing, lane, UNLISTED, None, None, was[3], was[4]))
    return now_rows, changed, counted


def weekday_hour(read_at: str) -> tuple[int, int, str]:
    """(weekday with Sunday 0, as the site's code counts, hour, day) of a "YYYY-MM-DDTHH"."""
    day, hour = read_at.split("T")
    return datetime.date.fromisoformat(day).isoweekday() % 7, int(hour), day


def write(db: Database, lanes: dict, details: dict, now_ms: int) -> tuple[int, int]:
    """Store one reading of the feed. Returns (lanes whose figure changed, hourly readings counted)."""
    db.script(DDL)
    held = {(r[0], r[1]): (r[2], None if r[3] is None else int(r[3]), None if r[4] is None else int(r[4]), r[5], r[6])
            for r in query_rows(db, "SELECT crossing, lane, status, minutes, lanes_open, read_at, counted_at "
                                    "FROM border_wait_now")}
    now_rows, changed, counted = changes(lanes, held)
    writes = [stmt("INSERT OR REPLACE INTO border_wait_now VALUES (?,?,?,?,?,?,?)", list(r)) for r in now_rows]
    writes += [stmt("INSERT OR REPLACE INTO border_wait_readings VALUES (?,?,?,?,?,?)", list(r)) for r in changed]
    for crossing, lane, read_at, minutes in counted:
        weekday, hour, day = weekday_hour(read_at)
        writes.append(stmt(
            "INSERT INTO border_wait_hours VALUES (?,?,?,?,1,?,?) ON CONFLICT (crossing, lane, weekday, hour) "
            "DO UPDATE SET readings = readings + 1, minutes_total = minutes_total + excluded.minutes_total",
            [crossing, lane, weekday, hour, minutes, day]))
    writes += [stmt("INSERT OR REPLACE INTO border_wait_crossings VALUES (?,?,?,?)",
                    [slug, d["hours"], d["notice"], now_ms]) for slug, d in details.items()]
    # One transaction: a reading is never marked counted without being added to its average.
    run_together(db, writes)
    return len(changed), len(counted)


def run(db: Database | None, *, from_file: str | None = None) -> int:
    started = time.time()
    try:
        if from_file:
            with open(from_file, "rb") as f:
                raw = f.read()
        else:
            raw = fetch(URL, attempts=ATTEMPTS, timeout=TIMEOUT_S)
        lanes, details, unknown = parse(json.loads(raw), registry())
    except Exception as exc:  # noqa: BLE001 - one unread quarter hour is recorded; the dataset ages if it goes on
        log(f"::warning::couldn't read {URL}: {exc}")
        if db is not None:
            record_run(db, SCRIPT, status="partial", rows_written=0, started_at=started,
                       note=f"couldn't read CBP's feed: {str(exc)[:160]}")
        return 0
    open_lanes = sum(1 for r in lanes.values() if r["status"] == "open")
    note = f"{len(details)} crossings, {len(lanes)} lanes, {open_lanes} with a wait"
    if unknown:
        note += f"; port numbers the site doesn't know: {', '.join(unknown)}"
        log(f"::warning::{note}")
    if db is None:
        log(f"dry run: {note}")
        return 0
    try:
        changed, counted = write(db, lanes, details, int(time.time() * 1000))
        stamp_freshness(db, DATASET, source=URL, cadence="Every 15 minutes", note=note[:500], max_age_days=MAX_AGE_DAYS)
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise
    log(f"{note}; {changed} changed, {counted} new hourly readings")
    record_run(db, SCRIPT, status="ok", rows_written=changed + counted, note=note[:300], started_at=started)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="read and print; write nothing")
    ap.add_argument("--from-file", help="a saved copy of CBP's feed")
    args = ap.parse_args()
    return run(None if args.dry_run else Database(), from_file=args.from_file)


if __name__ == "__main__":
    sys.exit(main())
