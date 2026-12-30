#!/usr/bin/env python3
"""Every USCIS receipt block's counts by form, sent to Convex after a sample load, so the people who follow a block
hear when it moves (convex/blockAlerts.ts, POST /block-update). permtracker-uscis runs it after the load, the page
refresh and the edge purge. Counts only: no receipt number leaves the server.

The receipt months of the forms a filing month can be followed for go too (POST /month-update): each month's figures
as the pages read them, so Convex finds the month USCIS has reached by the pages' own rule
(convex/lib/sampleMonths.ts) and tells the people who follow it (convex/monthAlerts.ts). Shares and counts only.

    python3 scripts/block_update.py <sample-figures.json>          # send
    python3 scripts/block_update.py <sample-figures.json> --dry    # print the body, send nothing
    python3 scripts/block_update.py <written.json> --blocks --check-pages  # an asked block's own load (Dec 14 2026)

The estimate (sample-figures.json) covers the online blocks. A paper block (Nov 29 2026) is counted from the cases the
load just stored (uscis_sample_block_rows, kind 'mix'), until the estimate reaches paper numbers too. If that read fails the
online blocks still go and the run ends red.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.request
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ingest_uscis_sample import WHOLE_FROM_KEY, block_of, block_size, is_block  # noqa: E402

FORM = re.compile(r"^[A-Z]{1,3}-\d{1,4}[A-Z]{0,2}$")
EVERY = 0.9995  # the site's own rule (blockCoverage in src/lib/uscisSample.ts)
# Blocks per POST: each is one mutation in Convex, which reads and writes a few rows a block (convex/blockAlerts.ts).
# 400 blocks a request failed every send once each block carried its form counts (Dec 18-19 2026: HTTP 500 from
# Convex, every request under 0.5 MB, so the mutation's own limits); 100 went through at once.
PER_SEND = 100
# A block whose every number is checked carries its approvals by day (convex/lib/blockApprovals.ts APPROVAL_DAYS): every
# form together, and each form that can be followed by month or holds at least DAYS_MIN_CASES.
APPROVAL_DAYS = 7
DAYS_MIN_CASES = 25
# The most-moved blocks the daily email names (B3, Dec 1 2026; POST /block-day-moves, at most 20).
DAY_TOP = 10
# The forms a filing month can be followed for, the one list Convex reads too.
MONTH_FORMS = tuple(f["form"] for f in json.loads((Path(__file__).resolve().parent / "data/month_forms.json").read_text())["forms"])
MONTH = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
MONTH_GROUPS = ("approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting")


def approval_days(as_of: str, by_day: dict[str, int]) -> list[list]:
    """The APPROVAL_DAYS ending on `as_of`, newest first, zeros included: [["2026-12-28", 0], ["2026-12-27", 2], ...]."""
    end = date.fromisoformat(as_of)
    days = [(end - timedelta(days=i)).isoformat() for i in range(APPROVAL_DAYS)]
    return [[d, by_day.get(d, 0)] for d in days]


def add_approval_days(body: dict, approvals: dict, whole_from: dict | None = None) -> None:
    """The approvals by day of each block whose every number is checked, from `approvals` ({block: {form: {day: n}}},
    read_approvals). A block whose approvals aren't whole for every one of those days (`whole_from`, {block: day}) has
    none: its earlier days would count too low."""
    first = (date.fromisoformat(body["asOf"]) - timedelta(days=APPROVAL_DAYS - 1)).isoformat()
    for b in body["blocks"]:
        if not b["every"] or (whole_from or {}).get(b["block"], "") > first:
            continue
        forms = approvals.get(b["block"]) or {}
        total: dict[str, int] = {}
        for by_day in forms.values():
            for day, n in by_day.items():
                total[day] = total.get(day, 0) + n
        b["days"] = approval_days(body["asOf"], total)
        for form, counts in b["byForm"].items():
            if form in MONTH_FORMS or counts["total"] >= DAYS_MIN_CASES:
                counts["days"] = approval_days(body["asOf"], forms.get(form) or {})


def block_body(figures: dict, mix: dict | None = None) -> dict:
    """The update's body: each block's checked count, whether every number is checked, and each form's counts. A block
    the estimate doesn't hold is counted from the stored mix ({block: {form: [[group, status, n], ...]}}), its checked
    count unknown (0) and never every number."""
    blocks = []
    held = set()
    for block, entry in sorted((figures.get("by_block") or {}).items()):
        if not is_block(str(block)) or not isinstance(entry, dict):
            continue
        checked = int(entry.get("_checked") or 0)
        walked = float(entry.get("_walked_share") or 0)
        by_form = {}
        for form, row in entry.items():
            if not FORM.match(form) or not isinstance(row, dict):
                continue
            g = row.get("groups") or {}
            n = lambda k: int((g.get(k) or {}).get("count") or 0)  # noqa: E731
            by_form[form] = {"total": int(row.get("counted") or 0), "approved": n("approved"),
                             "denied": n("denied") + n("revoked"), "rfe": n("rfe"), "waiting": n("waiting")}
        if by_form:
            share = max(walked, min(1.0, checked / block_size(block)))
            blocks.append({"block": block, "every": share >= EVERY, "checked": checked, "byForm": by_form})
            held.add(block)
    for block, forms in sorted((mix or {}).items()):
        if block in held or not is_block(str(block)) or not isinstance(forms, dict):
            continue
        by_form = {}
        for form, rows in forms.items():
            if not FORM.match(form) or not isinstance(rows, list):
                continue
            c = {"total": 0, "approved": 0, "denied": 0, "rfe": 0, "waiting": 0}
            for row in rows:
                if not isinstance(row, list) or len(row) != 3:
                    continue
                grp, n = str(row[0]), int(row[2] or 0)
                c["total"] += n
                key = "denied" if grp in ("denied", "revoked") else grp
                if key in c and key != "total":
                    c[key] += n
            if c["total"]:
                by_form[form] = c
        if by_form:
            blocks.append({"block": block, "every": False, "checked": 0, "byForm": by_form})
    blocks.sort(key=lambda b: b["block"])
    return {"asOf": str(figures.get("as_of") or "")[:10], "blocks": blocks}


def month_body(figures: dict) -> dict | None:
    """The months update: for each receipt month, the share of it walked, whether it was read whole, and each followed
    form's figure (cases counted, cases drawn, each group's share, range and count): what the reached rule reads.
    None when the figures carry no months."""
    months = {}
    for month, entry in sorted((figures.get("by_month") or {}).items()):
        if not MONTH.match(str(month)) or not isinstance(entry, dict):
            continue
        out = {k: entry[k] for k in ("_walked_share", "_whole") if isinstance(entry.get(k), (int, float))}
        for form in MONTH_FORMS:
            row = entry.get(form)
            if not isinstance(row, dict) or not int(row.get("counted") or 0):
                continue
            groups = row.get("groups") or {}
            out[form] = {
                "counted": int(row.get("counted") or 0),
                "drawn_cases": int(row.get("drawn_cases") or 0),
                "groups": {g: {k: (groups.get(g) or {}).get(k) or 0 for k in ("share", "low", "high", "count")}
                           for g in MONTH_GROUPS if isinstance(groups.get(g), dict)},
            }
        months[month] = out
    if not months:
        return None
    return {"asOf": str(figures.get("as_of") or "")[:10], "by_month": months}


def read_mix() -> dict:
    """Every block's counts by form, as the load just wrote them; raises when they can't be read."""
    from lib_db import Database, query_rows
    got = query_rows(Database(), "SELECT block, json FROM uscis_sample_block_rows WHERE kind = 'mix'")
    return {str(block): json.loads(counts) for block, counts in got}


def read_approvals(as_of: str) -> dict:
    """The approvals of the APPROVAL_DAYS ending on `as_of`, {block: {form: {day: n}}}, one read for every block. A case
    counts once, on the day it moved into approved (a card made or mailed later is no new approval). Raises when it
    can't be read."""
    from lib_db import Database, rows_of
    first = (date.fromisoformat(as_of) - timedelta(days=APPROVAL_DAYS - 1)).isoformat()
    res = Database().execute(
        "SELECT substr(receipt, 1, 9), form, decided_on, COUNT(*) FROM uscis_sample_events "
        "WHERE decided_on >= ? AND decided_on <= ? AND to_grp = 'approved' AND from_grp IS NOT 'approved' "
        "GROUP BY 1, 2, 3", [first, as_of])
    return approvals_by_block(rows_of(res))


def approvals_by_block(rows: list) -> dict:
    """read_approvals' rows ([receipt's first nine characters, form, day, n]) by the site's block rule."""
    out: dict[str, dict[str, dict[str, int]]] = {}
    for head, form, day, n in rows:
        # Any whole number with these nine characters is in the same block.
        block = block_of(f"{head}0000")
        if not block:
            continue
        by_day = out.setdefault(block, {}).setdefault(str(form or ""), {})
        by_day[str(day)] = by_day.get(str(day), 0) + int(n)
    return out


def read_whole_from() -> dict:
    """{block: day} for the blocks whose approvals are whole only from a recent day (ingest_uscis_sample.sync_moves)."""
    from lib_db import Database, read_doc
    return (read_doc(Database(), WHOLE_FROM_KEY) or {}).get("blocks") or {}


def with_approval_days(body: dict) -> bool:
    """`body` with its approvals by day; False, and the days left out, when they can't be read."""
    try:
        approvals, whole_from = read_approvals(body["asOf"]), read_whole_from()
    except Exception as exc:  # noqa: BLE001 - the blocks still go without their days; the run ends red
        print(f"the approvals by day couldn't be read, so they're left out this time: {exc}"[:300])
        return False
    add_approval_days(body, approvals, whole_from)
    return True


def read_day_moves() -> dict | None:
    """The newest whole day's moves by block, as the load just wrote them (ingest_uscis_sample.write_day_moves)."""
    from lib_db import Database, read_doc
    return read_doc(Database(), "uscis_sample_day_moves")


def day_moves_body(doc: dict | None) -> dict | None:
    """The daily email's body: the day, its changes, how many blocks moved, and the DAY_TOP most-moved with their
    approvals and denials (counts only); None when the day has no moves."""
    if not doc or not doc.get("day") or not doc.get("blocks") or int(doc.get("total") or 0) <= 0:
        return None
    top = []
    for block, moves, rows in doc["blocks"][:DAY_TOP]:
        top.append({"block": block, "moves": int(moves),
                    "approved": sum(int(n) for grp, _s, n in rows if grp == "approved"),
                    "denied": sum(int(n) for grp, _s, n in rows if grp == "denied")})
    return {"day": doc["day"], "total": int(doc["total"]), "blocks": len(doc["blocks"]) + int(doc.get("more") or 0), "top": top}


MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December")
# The live site on this server, through nginx's local door (both web copies sit behind it), never Cloudflare.
PAGE_BASE = "http://127.0.0.1:8081"
PAGE_TRIES = 6
PAGE_WAIT_S = 15


def day_words(as_of: str) -> str | None:
    """"2026-12-14" as the block pages print it (formatAsOf in src/lib/dolFormat.ts): "December 14, 2026"."""
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", as_of or "")
    if not m or not 1 <= int(m[2]) <= 12:
        return None
    return f"{MONTHS[int(m[2]) - 1]} {int(m[3])}, {m[1]}"


def page_text(block: str) -> str:
    req = urllib.request.Request(f"{PAGE_BASE}/uscis-receipt-blocks/{block}",
                                 headers={"Host": "permtracker.app", "User-Agent": "permtracker-blocks/1.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.read().decode("utf-8", "replace")


def pages_show(expect: dict[str, list[str]], fetch=page_text, sleep=time.sleep, tries: int = PAGE_TRIES) -> bool:
    """Whether each block's live page prints every one of its words. An email about a block goes only once its page
    shows what the email tells: right after a load the pages are expired, and the first request may still be answered
    from the old render while the new one builds, so each page is read again until it shows them or the tries run out."""
    if not expect or not all(expect.values()):
        return False
    pending = dict(expect)
    for attempt in range(tries):
        still = {}
        for block, words in pending.items():
            try:
                text = fetch(block)
                shows = all(w in text for w in words)
            except Exception:  # noqa: BLE001 - an unreadable page is a page that doesn't show them yet
                shows = False
            if not shows:
                still[block] = words
        pending = still
        if not pending:
            return True
        if attempt < tries - 1:
            sleep(PAGE_WAIT_S)
    return False


def pages_show_day(as_of: str, blocks: list[str], fetch=page_text, sleep=time.sleep, tries: int = PAGE_TRIES) -> bool:
    """Whether the live block pages print this load's day: the first block's page and the last's."""
    words = day_words(as_of)
    if not words or not blocks:
        return False
    return pages_show({b: [words] for b in dict.fromkeys([blocks[0], blocks[-1]])}, fetch, sleep, tries)


def card_words(block: str, as_of: str, cases: int) -> list[str] | None:
    """What a block's card prints once every number is checked, from the counts just written (BlockStatusCard): the
    day, and the card's case count. A page still on the last load's render prints an older day or count."""
    words = day_words(as_of)
    return [f"Every number checked, {words}", f"The {cases:,} cases in {block} by status"] if words else None


def asked_blocks_body(figures: dict) -> tuple[dict, dict[str, list[str]]]:
    """--blocks: an asked block's own load (ingest_uscis_sample.py blocks, its written.json). Only the blocks every
    number of which is checked go: a walk still under way would tell followers a share its later numbers change. Each
    with the words its page must print first (card_words), from the card's count the load wrote."""
    body = block_body({"as_of": figures.get("as_of"), "by_block": figures.get("by_block") or {}})
    totals = figures.get("totals") or {}
    expect: dict[str, list[str]] = {}
    kept = []
    for b in body["blocks"]:
        words = card_words(b["block"], body["asOf"], int(totals.get(b["block"]) or 0)) if b["every"] else None
        if words and int(totals.get(b["block"]) or 0) > 0:
            kept.append(b)
            expect[b["block"]] = words
    return {"asOf": body["asOf"], "blocks": kept}, expect


def convex_site() -> str:
    site = os.environ.get("CONVEX_SITE_URL", "").strip()
    if not site:
        site = os.environ.get("NEXT_PUBLIC_CONVEX_URL", "").strip().replace(".convex.cloud", ".convex.site")
    if not site.startswith("https://"):
        raise SystemExit("CONVEX_SITE_URL (or NEXT_PUBLIC_CONVEX_URL) is not set")
    return site.rstrip("/")


def send(body: dict, path: str = "/block-update") -> dict:
    secret = os.environ.get("WATCHED_CASES_SECRET", "").strip()
    if not secret and os.environ.get("WATCHED_CASES_SECRET_FILE"):
        secret = Path(os.environ["WATCHED_CASES_SECRET_FILE"]).read_text().strip()
    if not secret:
        raise SystemExit("WATCHED_CASES_SECRET is not set")
    req = urllib.request.Request(convex_site() + path, method="POST", data=json.dumps(body, separators=(",", ":")).encode(),
                                 headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json",
                                          "User-Agent": "permtracker-blocks/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or b"{}")


def send_asked(figures: dict, check_pages: bool, fetch=page_text, sleep=time.sleep) -> int:
    """--blocks: the finished asked blocks of one block load (asked_blocks_body) to Convex, once each one's page prints
    its new counts. No stored counts, day's moves or months: the next full load sends those."""
    body, expect = asked_blocks_body(figures)
    if not body["blocks"]:
        print("no asked block in this load has every number checked; nothing to tell")
        return 0
    if check_pages and not pages_show(expect, fetch, sleep):
        print(f"the live pages of {', '.join(expect)} don't show their new counts yet, so nothing was sent; "
              "it goes after the next load")
        return 1
    days_ok = with_approval_days(body)
    got = send(body)
    print(f"block update: {int(got.get('stored', 0) or 0)} asked blocks stored, {int(got.get('scheduled', 0) or 0)} with followers")
    return 0 if got.get("ok") and days_ok else 1


def main(argv: list[str]) -> int:
    check_pages = "--check-pages" in argv
    asked = "--blocks" in argv
    argv = [a for a in argv if a not in ("--check-pages", "--blocks")]
    if not argv or len(argv) > 2:
        print("usage: block_update.py <sample-figures.json> [--dry] [--check-pages]\n"
              "       block_update.py <written.json> --blocks [--check-pages]")
        return 2
    with open(argv[0]) as f:
        figures = json.load(f)
    if asked:
        return send_asked(figures, check_pages)
    mix_failed = False
    try:
        mix = read_mix()
    except Exception as exc:  # noqa: BLE001 - any failed read: the online blocks still go, the run ends red
        print(f"the stored block counts couldn't be read, so paper blocks are left out this time: {exc}"[:300])
        mix, mix_failed = {}, True
    body = block_body(figures, mix)
    if not body["asOf"]:
        print("the figures carry no as_of day; nothing sent")
        return 1
    if argv[1:] == ["--dry"]:
        print(json.dumps({"asOf": body["asOf"], "blocks": len(body["blocks"])}))
        return 1 if mix_failed else 0
    # Every block follow's email, notification and Telegram message, the day's moves and the filing months go only once
    # the live block pages print this load's day, so nobody is told about something the page doesn't show yet. Held,
    # they go after the next load (each piece is told once, however many loads carry it).
    if check_pages and not pages_show_day(body["asOf"], [b["block"] for b in body["blocks"]]):
        print(f"the live block pages don't show {body['asOf']} yet, so nothing was sent; it goes after the next load")
        return 1
    days_ok = with_approval_days(body)
    stored = scheduled = 0
    ok = True
    for i in range(0, len(body["blocks"]), PER_SEND):
        got = send({"asOf": body["asOf"], "blocks": body["blocks"][i:i + PER_SEND]})
        stored += int(got.get("stored", 0) or 0)
        scheduled += int(got.get("scheduled", 0) or 0)
        ok = ok and bool(got.get("ok"))
    print(f"block update: {stored} blocks stored, {scheduled} with followers")
    # The day's moves for the daily email: after the blocks, and a failure here still ends the run red.
    day_ok = True
    try:
        day = day_moves_body(read_day_moves())
        if day is not None:
            got = send(day, "/block-day-moves")
            day_ok = bool(got.get("ok"))
            print(f"day moves: {day['day']}, {day['total']} changes, {'stored' if got.get('stored') else 'already stored'}")
    except Exception as exc:  # noqa: BLE001 - the blocks went; the run ends red, naming why
        day_ok = False
        print(f"the day's moves weren't sent: {exc}"[:300])
    # The months for filing month follows: after the blocks and the day, and a failure here still ends the run red.
    months_ok = True
    try:
        months = month_body(figures)
        if months is not None:
            got = send(months, "/month-update")
            months_ok = bool(got.get("ok"))
            print(f"months: {len(months['by_month'])} sent, {int(got.get('scheduled', 0) or 0)} forms with follows to tell")
    except Exception as exc:  # noqa: BLE001 - the blocks went; the run ends red, naming why
        months_ok = False
        print(f"the months weren't sent: {exc}"[:300])
    return 0 if ok and days_ok and not mix_failed and day_ok and months_ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
