#!/usr/bin/env python3
"""Each USCIS form page's headline figures against the rows they come from.

Every /uscis-processing-times/<form> page is read as a visitor gets it, and its headline figures are held to a second
working-out from the stored rows, with none of the page's own code: the newest quarter's median, cases waiting, cases
received, approved and denied and the share between them (uscis_form_quarters), and the newest month's decisions,
approvals, denials and pending (perm_docs['uscis_monthly_forms']). A page that names an older quarter or month than the
newest stored is a mismatch too, and so is a figure the rows hold and the page doesn't show.

Read only, one page at a time. It names every mismatch and exits 1 on any, on a page that can't be read, or when fewer
than MIN_FORMS pages were compared: a check that compared nothing never reads as a pass.

    python3 scripts/audit_form_figures.py --base https://permtracker.app
    python3 scripts/audit_form_figures.py --base http://localhost:3000 --probe   # change a stored figure: must fail
"""
from __future__ import annotations

import argparse
import html
import re
import sys
import time

from audit_headings import fetch
from lib_db import Database, query_rows, read_doc

INDEX = "/uscis-processing-times"
MIN_FORMS = 25
PAUSE_S = 0.3
MONTHS = ("January February March April May June July August September October November December").split()


def text_of(page: str) -> str:
    """The page's words: scripts, styles and React's comment marks out, tags to spaces."""
    page = re.sub(r"<(script|style)\b.*?</\1>|<!--.*?-->", "", page, flags=re.S)
    start = page.find("<main")
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page[max(start, 0):])))


def num(value) -> int | None:
    return None if value is None else int(value)


def percent(part: int, whole: int) -> set[str]:
    """Every way the share may be printed: whole percents from 10 up, one decimal under; both sides of a half."""
    exact = 100 * part / whole
    step = 1.0 if exact >= 10 else 0.1
    near = round(exact / step) * step
    out = {near}
    if abs(abs(exact - near) - step / 2) < 1e-6:
        out |= {near - step, near + step}
    shown = {f"{v:.0f}%" if step == 1.0 else f"{v:.1f}%" for v in out}
    return shown | ({"over 99%"} if part < whole and exact > 99.4 else set()) | ({"under 0.1%"} if 0 < exact < 0.06 else set())


def total(rows: list[dict], key: str) -> int | None:
    """A form's lines added up; None when any line leaves the figure out."""
    values = [num(r[key]) for r in rows]
    return None if any(v is None for v in values) else sum(values)


def shown(text: str, label: str, value: str = r"[\d,]+") -> str | None:
    m = re.search(rf"{label} ({value})(?![\d,.%])", text)
    return m.group(1).rstrip(",") if m else None


def median_of(row: dict) -> str | None:
    """A stored median as the page prints it; none for a blank or a zero, which USCIS prints where it has no time."""
    v = row["median_months"]
    return f"{float(v):g}" if v is not None and float(v) > 0 else None


QUARTER_OF = {"Oct": 1, "Jan": 2, "Apr": 3, "Jul": 4}


def median_shown(text: str) -> tuple[str, str] | None:
    """(quarter, months) the page gives for its typical time: "USCIS decided half its I-90s within 6 months in FY2026 Q4",
    or under its quarters, "half were decided within 3.5 months in Jul to Sep 2026"."""
    m = re.search(r"half [^.]{1,120}? within ([\d.]+) months? in FY\d\d(\d\d Q\d)", text)
    if m:
        return f"FY{m.group(2)}", m.group(1)
    m = re.search(r"half [^.]{1,120}? within ([\d.]+) months? in (Oct|Jan|Apr|Jul) to \w{3} (\d{4})", text, re.I)
    if not m:
        return None
    quarter = QUARTER_OF[m.group(2)]
    return f"FY{(int(m.group(3)) + (quarter == 1)) % 100:02d} Q{quarter}", m.group(1)


def quarter_problems(text: str, history: list[dict], fy: int, quarter: int) -> tuple[int, list[str]]:
    """(figures compared, mismatches) for a form's newest quarter. `history` is every stored line of the form."""
    rows = [r for r in history if (int(r["fy"]), int(r["quarter"])) == (fy, quarter)]
    compared, bad = 0, []
    for label, key in (("Waiting at the quarter's end", "pending"), ("Received in the quarter", "received")):
        want = total(rows, key)
        if want is None:
            continue
        compared += 1
        got = shown(text, label)
        if got != f"{want:,}":
            bad.append(f"{label}: the page says {got}, the rows {want:,}")
    approved, denied = total(rows, "approved"), total(rows, "denied")
    if approved is not None and denied is not None and approved + denied > 0:
        compared += 1
        # An asylum office grants; it doesn't approve, and its other outcome is a denial or a judge.
        m = re.search(r"(?:Approved|Granted), of those decided ((?:over |under )?[\d.]+%)", text)
        want = percent(approved, approved + denied)
        if not m or m.group(1) not in want:
            bad.append(f"Approved share: the page says {m.group(1) if m else None}, the rows {' or '.join(sorted(want))}")
        if not re.search(rf"(?<![\d,]){approved:,} (?:approved|granted), {denied:,} denied", text):
            m = re.search(r"([\d,]+ (?:approved|granted), [\d,]+ denied)", text)
            bad.append(f"Approved and denied: the page says {m.group(1) if m else None}, the rows {approved:,} and {denied:,}")
    got = median_shown(text)
    # The page names its quarter: the newest one USCIS printed a median for, which can be older than the counts.
    newest = max(((int(r["fy"]), int(r["quarter"])) for r in history if median_of(r)), default=None)
    if newest or got:
        compared += 1
        want = f"FY{newest[0] % 100:02d} Q{newest[1]}" if newest else None
        medians = {median_of(r) for r in history if newest == (int(r["fy"]), int(r["quarter"])) and median_of(r)}
        if not got or got[0] != want:
            # A form of several lines leads with one line, whose newest median can be older than another line's.
            if len(rows) == 1:
                bad.append(f"Median: the page shows {got[0] if got else 'none'}, the newest stored is {want}")
        elif f"{float(got[1]):g}" not in medians:
            bad.append(f"Median: the page says {got[1]} months, the form's lines hold {', '.join(sorted(medians))}")
    return compared, bad


def month_problems(text: str, points: list[dict], newest: str) -> tuple[int, list[str]]:
    """The same for the newest month of USCIS's monthly report."""
    now = next((p for p in points if p["month"] == newest), None)
    if not now or any(now.get(k) is None for k in ("approved", "denied", "pending")):
        return 0, []
    name = f"{MONTHS[int(newest[5:]) - 1]} {newest[:4]}"
    m = re.search(r"Decided in (\w+ \d{4}) ([\d,]+) [^:]*: ([\d,]+) approved and ([\d,]+) denied \(([^)]+)\)"
                  r"\..*?At that month's end ([\d,]+) were pending", text)
    if not m:
        return 1, [f"Monthly decisions: none shown, {name} is stored"]
    decided = now["approved"] + now["denied"]
    want = [name, f"{decided:,}", f"{now['approved']:,}", f"{now['denied']:,}", None, f"{now['pending']:,}"]
    bad = [f"Monthly {k}: the page says {got}, the rows {w}" for k, got, w in
           zip(("month", "decided", "approved", "denied", "share", "pending"), m.groups(), want) if w is not None and got != w]
    if decided and m.group(5) not in percent(now["denied"], decided):
        bad.append(f"Monthly share denied: the page says {m.group(5)}, the rows {' or '.join(sorted(percent(now['denied'], decided)))}")
    return 1, bad


def lead_line(doc: dict, form: str) -> dict | None:
    """The monthly line a form's page reads: the I-485's employment line, or a form's only one."""
    mine = [ln for ln in doc.get("lines", []) if ln["form"] == form]
    if form == "I-485":
        return next((ln for ln in mine if ln.get("basis") == "Employment"), None)
    return mine[0] if len(mine) == 1 else None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="https://permtracker.app")
    ap.add_argument("--probe", action="store_true", help="add one to a stored figure first: the run must fail")
    args = ap.parse_args()
    base = args.base.rstrip("/")
    db = Database()
    fy, quarter = (int(v) for v in query_rows(db, "SELECT fy, quarter FROM uscis_form_quarters ORDER BY fy DESC, quarter DESC LIMIT 1")[0])
    cols = ["form", "fy", "quarter", "received", "approved", "denied", "pending", "median_months"]
    stored: dict[str, list[dict]] = {}
    for r in query_rows(db, f"SELECT {', '.join(cols)} FROM uscis_form_quarters"):
        row = dict(zip(cols, r))
        stored.setdefault(row["form"].lower(), []).append(row)
    monthly = read_doc(db, "uscis_monthly_forms") or {}
    if args.probe:
        for row in stored["n-400"]:
            row["pending"] = int(row["pending"] or 0) + 1
    index = fetch(base + INDEX)
    slugs = sorted(set(re.findall(rf'href="{INDEX}/([a-z0-9-]+)"', index or "")))
    if not slugs:
        print(f"{INDEX} couldn't be read, or links no form page")
        return 1
    forms = figures = failed = 0
    for slug in slugs:
        rows = stored.get(slug)
        if not rows or not any((int(r["fy"]), int(r["quarter"])) == (fy, quarter) for r in rows):
            continue
        time.sleep(PAUSE_S)
        page = fetch(f"{base}{INDEX}/{slug}")
        if page is None:
            print(f"{INDEX}/{slug}: couldn't be read")
            failed += 1
            continue
        text = text_of(page)
        n, bad = quarter_problems(text, rows, fy, quarter)
        line = lead_line(monthly, rows[0]["form"])
        if line and monthly.get("newest"):
            more, worse = month_problems(text, line["points"], monthly["newest"])
            n, bad = n + more, bad + worse
        forms += 1
        figures += n
        for b in bad:
            print(f"{INDEX}/{slug}: {b}")
        failed += bool(bad)
    print(f"{forms} form pages, {figures} figures compared with FY{fy} Q{quarter} and {monthly.get('newest')}; "
          f"{failed} page{'' if failed == 1 else 's'} with a mismatch")
    if forms < MIN_FORMS:
        print(f"only {forms} pages were compared, under {MIN_FORMS}")
        return 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
