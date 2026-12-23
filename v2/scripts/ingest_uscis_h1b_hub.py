#!/usr/bin/env python3
"""Ingest USCIS's H-1B Employer Data Hub: first decisions per employer, by fiscal year.

WHAT IT IS. USCIS counts, per petitioner and fiscal year, the H-1B workers it
approved and denied on its FIRST decision, split six ways by the box ticked on
Form I-129 Part 2 Question 2 (new employment, continuation, change with the
same employer, new concurrent, change of employer, amended petition). Appeals
and revocations are excluded and so are petitions still pending (USCIS's
"Understanding Our H-1B Employer Data Hub" page). FY2009 to the current
quarter. This is the only federal record of H-1B approvals and denials by
employer; DOL's LCA files say what an employer was CERTIFIED to file, not what
USCIS then decided.

WHERE IT LIVES, AND HOW IT IS READ (measured from a residential address on
2026-10-01):

* The hub page on www.uscis.gov embeds a Tableau Server view. That page is
  NOT read: USCIS's robots.txt asks automated clients to stay off
  `/tools/reports-and-studies/h-1b-employer-data-hub` (read Oct 4 2026), and
  this loader read it every month until then. The view's address is written
  here instead (`VIEW`, taken from the last run that read the page, Oct 2
  2026); the Tableau host has no robots.txt. If USCIS moves the view, the
  session request below fails and the run records the failure.
* The newest fiscal year is the one the view's default export carries. The
  quarter comes from USCIS's data page, which robots.txt allows and which
  lists each quarter's releases ("Fiscal Year 2026: Quarter 3 Data Reports"):
  the hub said FY2026 Q3 on Oct 2 and the data page said the same on Oct 4.
* The workbook's sheets are read from the view's own session config
  (`startSession/viewing`, the request USCIS's page makes to render it), which
  lists `repository_urls` and says `allow_export_data: true` for guests.
* Each sheet is exported with Tableau's documented `<view>.csv` form, and a
  fiscal year is chosen with its documented URL filter on the sheet's own
  `Fiscal Year` field (whose name, trailing spaces included, is read from the
  first export's header). That is the "Download to Excel / CSV" USCIS's page
  tells readers to use, in its URL form. One export is 75 to 110 MB, long
  format: one row per petitioner address and measure.
* The ARCHIVED per-year CSVs (`/archive/h-1b-employer-data-hub-files`,
  FY2009 to FY2023, "out of date" by USCIS's own banner) are NOT used: they
  carry only an initial/continuing split, and FY2023's sums to 176,950
  approvals where the live hub's FY2023 sums to 386,334. The live hub is the
  current cut, with the six-way split, for every year.

HOW A LOAD IS GUARDED:

* every row of a year's export must carry the year asked for, so a filter
  that silently stopped applying (which would hand back the default year
  under another year's label) is refused;
* the measure names must be exactly USCIS's twelve, every petitioner key must
  carry all twelve, and every count must be a non-negative integer;
* a year that held N rows before may not come back with under 70% of them, or
  with under 70% of its approvals, without `--accept-drift`;
* only the rows that differ from what's held are written, in small commits, new
  and changed ones before the gone ones are deleted, so no page reads a year
  half gone; the year is then counted back against what was parsed.

www.uscis.gov 403s GitHub's datacenter runners on some days, so this runs on
the server's timer (scripts/oracle/bin/permtracker-uscis h1b-hub), which is
the site's scheduled USCIS runner.

Usage:
    python3 scripts/ingest_uscis_h1b_hub.py               # the current year, and last year until its Q4 is in
    python3 scripts/ingest_uscis_h1b_hub.py --fy 2024     # one fiscal year
    python3 scripts/ingest_uscis_h1b_hub.py --all         # every year not yet held through Q4 (paced)
    python3 scripts/ingest_uscis_h1b_hub.py --local-csv F --fy 2026 --dry-run   # parse a saved export
"""
from __future__ import annotations

import argparse
import csv
from collections import Counter
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_slugs import slugify  # noqa: E402
from lib_gov_data import BROWSER_HEADERS, fetch, log, quarter_end  # noqa: E402
from lib_db import Database, note_pages_changed, query_rows, read_doc, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_reference import sync_rows  # noqa: E402
import lib_dol_records as dol  # noqa: E402 - the employer page refresh every loader shares
from lib_days import today_et  # noqa: E402 - the scripts folder is on the path

SCRIPT = "ingest_uscis_h1b_hub.py"
# For readers only (the freshness record's source line). Never fetched: see above.
HUB_PAGE = "https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub"
VIEW = "https://bigdataanalyticspub-sb.uscis.dhs.gov/views/H1BEmployerDataHub-Final/H1B-EmployerDataHub"
# USCIS's data page, also read by the I-485 inventory loader. `items_per_page`
# is the page's own control, so the newest quarter's heading is on page one.
REPORTS_PAGE = ("https://www.uscis.gov/tools/reports-and-studies/"
                "immigration-and-citizenship-data?items_per_page=100")
# The hub's first year since it opened.
FIRST_FY = 2009
DATASET = "uscis-h1b-hub"
LOADS_DOC = "uscis_h1b_hub_loads"
TABLE = "uscis_h1b_employers"
DRIFT_FLOOR = 0.70
PAUSE_S = 15
# A load writes this many rows to a commit and waits this long between commits, and reads the held year this many rows at
# a time: beside the site's readers and the other loaders, never one long write.
WRITE_ROWS = 200
WRITE_PAUSE_S = 0.25
READ_PAGE = 5000

# USCIS's twelve measures, as the export spells them, and the column each lands in.
MEASURES: dict[str, str] = {
    "New Employment Approval": "new_appr",
    "New Employment Denial": "new_den",
    "Continuation Approval": "cont_appr",
    "Continuation Denial": "cont_den",
    "Change with Same Employer Approval": "same_appr",
    "Change with Same Employer Denial": "same_den",
    "New Concurrent Approval": "conc_appr",
    "New Concurrent Denial": "conc_den",
    "Change of Employer Approval": "chg_appr",
    "Change of Employer Denial": "chg_den",
    "Amended Approval": "amend_appr",
    "Amended Denial": "amend_den",
}
COUNT_COLUMNS = list(MEASURES.values())
APPROVAL_COLUMNS = [c for c in COUNT_COLUMNS if c.endswith("_appr")]

# The export's header, stripped. "Line by line" is a row index and is not kept.
HEADER = {
    "employer": "Employer (Petitioner) Name",
    "fy": "Fiscal Year",
    "naics": "Industry (NAICS) Code",
    "measure": "Measure Names",
    "city": "Petitioner City",
    "state": "Petitioner State",
    "zip": "Petitioner Zip Code",
    "tax_id4": "Tax ID",
    "value": "Measure Values",
}
KEY_COLUMNS = ["employer", "naics_sector", "city", "state", "zip", "tax_id4"]

DDL = [
    f"""CREATE TABLE IF NOT EXISTS {TABLE} (
        fy INTEGER NOT NULL, employer TEXT NOT NULL, employer_slug TEXT,
        naics_sector TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, zip TEXT NOT NULL,
        tax_id4 TEXT NOT NULL,
        {", ".join(f"{c} INTEGER NOT NULL" for c in COUNT_COLUMNS)},
        PRIMARY KEY (fy, employer, naics_sector, city, state, zip, tax_id4))""",
    # The employer page reads one employer's slug range across every year.
    f"CREATE INDEX IF NOT EXISTS {TABLE}_emp ON {TABLE} (employer_slug, fy)",
]


class Refusal(Exception):
    """A load that must not be written, with the reason."""


# ---------------------------------------------------------------------------
# Discovery
# ---------------------------------------------------------------------------

def reports_quarter(page_html: str) -> tuple[int, int]:
    """(FY, quarter) of the newest quarterly release USCIS's data page lists."""
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", page_html))
    found = [(int(fy), int(q)) for fy, q in re.findall(r"Fiscal Year (\d{4}):\s*Quarter (\d)", text, re.I)]
    if not found:
        raise Refusal("USCIS's data page lists no quarterly release")
    return max(found)


def hub_quarter(hub_fy: int, page_fy: int, page_q: int) -> int:
    """The quarter the hub has reached for its newest year.

    The data page's quarter when both name the same year; Q4 when the page has
    moved into a year the hub hasn't (the hub's newest year is then complete);
    Q1 when the hub has opened a year the page doesn't list yet.
    """
    if hub_fy == page_fy:
        return page_q
    if hub_fy == page_fy - 1:
        return 4
    if hub_fy == page_fy + 1:
        return 1
    raise Refusal(f"the hub's newest year is FY{hub_fy} and USCIS's data page is at FY{page_fy}")


def session_sheets(view: str) -> list[str]:
    """The workbook's sheets other than the dashboard itself, from its session config."""
    u = urllib.parse.urlsplit(view)
    workbook, sheet = u.path.split("/views/", 1)[1].split("/", 1)
    url = f"{u.scheme}://{u.netloc}/vizql/w/{workbook}/v/{sheet}/startSession/viewing?:embed=y&:showVizHome=no"
    req = urllib.request.Request(url, data=b"", method="POST",
                                 headers={**BROWSER_HEADERS, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        cfg = json.loads(resp.read())
    if not cfg.get("allow_export_data"):
        raise Refusal("the view no longer allows data export to guests")
    origin = cfg.get("origin_repository_url")
    return [f"{u.scheme}://{u.netloc}/views/{r}" for r in cfg.get("repository_urls", []) if r != origin]


def export(sheet: str, fy_field: str | None = None, fy: int | None = None) -> str:
    """One sheet as CSV text, optionally filtered to one fiscal year."""
    q = [(":showVizHome", "no")]
    if fy_field is not None and fy is not None:
        q.append((fy_field, str(fy)))
    blob = fetch(f"{sheet}.csv?{urllib.parse.urlencode(q, quote_via=urllib.parse.quote, safe=':')}")
    if blob[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return blob.decode("utf-16")
    return blob.decode("utf-8-sig")


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

def header_map(header: list[str]) -> dict[str, int]:
    """Column positions by our names; refuses when one is missing."""
    stripped = [h.strip() for h in header]
    out: dict[str, int] = {}
    for ours, theirs in HEADER.items():
        if theirs not in stripped:
            raise Refusal(f"the export has no '{theirs}' column (got {stripped})")
        out[ours] = stripped.index(theirs)
    return out


def fy_field(header: list[str]) -> str:
    """The exact Fiscal Year field name, trailing spaces included: the URL filter needs it verbatim."""
    for h in header:
        if h.strip() == HEADER["fy"]:
            return h
    raise Refusal("the export has no Fiscal Year column")


def count(v: str) -> int:
    s = v.replace(",", "").strip()
    if s == "":
        return 0
    if not re.fullmatch(r"\d+", s):
        raise Refusal(f"a count that isn't a whole number: {v!r}")
    return int(s)


def parse(text: str, expect_fy: int | None) -> tuple[int, list[dict]]:
    """Pivot the long export to one row per petitioner address.

    Returns (fiscal year, rows). Refuses on a missing column, a row of another
    year, an unknown measure, a key missing a measure, or a bad count.
    """
    r = csv.reader(io.StringIO(text))
    header = next(r, None)
    if not header:
        raise Refusal("the export is empty")
    col = header_map(header)
    keyed: dict[tuple, dict] = {}
    years: set[int] = set()
    for line in r:
        if not line or all(c == "" for c in line):
            continue
        fy_raw = line[col["fy"]].strip()
        if not re.fullmatch(r"\d{4}", fy_raw):
            raise Refusal(f"a fiscal year that isn't a year: {fy_raw!r}")
        fy = int(fy_raw)
        years.add(fy)
        measure = line[col["measure"]].strip()
        if measure not in MEASURES:
            raise Refusal(f"an unknown measure: {measure!r}")
        # Keyed on the cells EXACTLY as published, so a measure seen twice
        # means a broken pivot. Spellings that differ only in spacing
        # ("MIDDLETON" and "MIDDLETON ", one Wisconsin employer in FY2026) are
        # separate rows there and are summed below, once the check has passed.
        key = tuple(line[col[c]] for c in ("employer", "naics", "city", "state", "zip", "tax_id4"))
        row = keyed.setdefault(key, {})
        name = MEASURES[measure]
        if name in row:
            raise Refusal(f"a petitioner key carries {measure!r} twice: {key}")
        row[name] = count(line[col["value"]])
    if not keyed:
        raise Refusal("the export holds no rows")
    if len(years) != 1:
        raise Refusal(f"one export, several fiscal years: {sorted(years)}")
    fy = years.pop()
    if expect_fy is not None and fy != expect_fy:
        raise Refusal(f"asked for FY{expect_fy}, the export is FY{fy}: the year filter didn't apply")
    merged: dict[tuple, dict] = {}
    for key, measures in keyed.items():
        missing = [c for c in COUNT_COLUMNS if c not in measures]
        if missing:
            raise Refusal(f"a petitioner key is missing {missing}: {key}")
        employer, naics, city, state, zip_code, tax_id4 = (v.strip() for v in key)
        norm = (employer, naics_sector(naics), city, state, zip_code, tax_id4)
        row = merged.get(norm)
        if row is None:
            merged[norm] = {"fy": fy, "employer": employer, "employer_slug": slugify(employer) or None,
                            **dict(zip(KEY_COLUMNS[1:], norm[1:])), **measures}
        else:
            for c in COUNT_COLUMNS:
                row[c] += measures[c]
    return fy, list(merged.values())


def naics_sector(label: str) -> str:
    """'31-33 - Manufacturing' -> '31-33', '54 - Professional...' -> '54', blank -> ''."""
    m = re.match(r"\s*(\d{2}(?:-\d{2})?)\b", label)
    return m.group(1) if m else ""


def totals(rows: list[dict]) -> dict[str, int]:
    return {c: sum(r[c] for r in rows) for c in COUNT_COLUMNS}


def drift(previous: dict | None, rows: list[dict]) -> list[str]:
    """Why a reload looks like a broken export, against the last load of the same year."""
    if not previous:
        return []
    out = []
    if len(rows) < DRIFT_FLOOR * int(previous.get("rows", 0)):
        out.append(f"rows {len(rows):,} against {int(previous['rows']):,} last time")
    appr = sum(totals(rows)[c] for c in APPROVAL_COLUMNS)
    if appr < DRIFT_FLOOR * int(previous.get("approvals", 0)):
        out.append(f"approvals {appr:,} against {int(previous['approvals']):,} last time")
    return out


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------

def sync_year(db: Database, table: str, ddl: list[str], keys: list[str], cols: list[str], fy: int, rows: list[dict]) -> int:
    """Make the table hold exactly this year's rows, writing only what differs: how many rows were written or removed.

    New and changed rows are upserted first, then the rows the hub no longer lists are deleted by key, each in small
    commits with a pause between them, so a reader never meets a year half gone. A run that stops part way leaves
    old rows beside new ones and the next run finishes it. The whole year swapped in one transaction (until Dec 23 2026)
    held the database's one writer for as long as 65,466 deletes and inserts took.
    """
    distinct = len({tuple(str(r[k]) for k in keys) for r in rows})
    if distinct != len(rows):
        raise Refusal(f"parsed {len(rows):,} rows for FY{fy} but only {distinct:,} keys, so some would overwrite others")
    for statement in ddl:
        db.execute(statement)
    got = sync_rows(db, table, keys, cols, [[r[c] for c in cols] for r in rows], scope_sql="fy = ?", scope_args=[int(fy)],
                    per_stmt=WRITE_ROWS, per_request=1, pause_s=WRITE_PAUSE_S, read_page=READ_PAGE)
    held = int(db.scalar(f"SELECT count(*) FROM {table} WHERE fy = ?", [int(fy)]) or 0)
    if held != len(rows):
        raise Refusal(f"FY{fy}: {held:,} rows held after the load, {len(rows):,} parsed")
    return got["written"] + got["deleted"]


def store(db: Database, fy: int, rows: list[dict]) -> int:
    """The year's petitioner rows, written where they differ (sync_year)."""
    keys = ["fy", *KEY_COLUMNS]
    return sync_year(db, TABLE, DDL, keys, [*keys, "employer_slug", *COUNT_COLUMNS], fy, rows)


# ---------------------------------------------------------------------------
# The employer pages a load moved
# ---------------------------------------------------------------------------
#
# Each employer page prints its H-1B record from this table and keeps the render 30 days, so a load names the pages
# whose figures it changed, busiest first, and asks the site to rebuild them (lib_dol_records.refresh_pages).

def slug_totals(rows: list[dict]) -> dict[str, tuple[int, ...]]:
    """Each spelling's twelve counts for a year, summed over its addresses: what its page prints for that year."""
    out: dict[str, list[int]] = {}
    for r in rows:
        acc = out.setdefault(str(r.get("employer_slug") or ""), [0] * len(COUNT_COLUMNS))
        for i, c in enumerate(COUNT_COLUMNS):
            acc[i] += int(r[c])
    return {k: tuple(v) for k, v in out.items()}


def held_totals(db: Database, fy: int) -> dict[str, tuple[int, ...]]:
    """The same sums for the year the table holds now, before a load replaces it. A table not built yet holds none."""
    if not query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [TABLE]):
        return {}
    sums = ", ".join(f"SUM({c})" for c in COUNT_COLUMNS)
    return {str(r[0] or ""): tuple(int(x or 0) for x in r[1:])
            for r in query_rows(db, f"SELECT employer_slug, {sums} FROM {TABLE} WHERE fy = ? GROUP BY employer_slug",
                                [int(fy)])}


def moved_slugs(before: dict[str, tuple[int, ...]], after: dict[str, tuple[int, ...]]) -> Counter:
    """Each spelling whose counts changed, weighed by how many approvals moved (at least one), so the busiest
    employers' pages are refreshed first."""
    appr = [COUNT_COLUMNS.index(c) for c in APPROVAL_COLUMNS]
    zero = (0,) * len(COUNT_COLUMNS)
    out: Counter = Counter()
    for slug in set(before) | set(after):
        b, a = before.get(slug, zero), after.get(slug, zero)
        if slug and a != b:
            out[slug] = max(1, abs(sum(a[i] for i in appr) - sum(b[i] for i in appr)))
    return out


def pages_of(db: Database, moved: Counter) -> list[str]:
    """The employer pages that print these spellings, busiest first. A page reads the spellings the nightly map gives
    it (employer_page_map, src/lib/db/employerSlugs.ts), or its own slug when the map doesn't list it."""
    page_of: dict[str, str] = {}
    if moved and query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'employer_page_map'"):
        slugs = list(moved)
        for i in range(0, len(slugs), 400):
            part = slugs[i:i + 400]
            for src, page in query_rows(db, "SELECT source_slug, page_slug FROM employer_page_map WHERE source_slug IN "
                                            f"({','.join('?' * len(part))})", part):
                page_of[str(src)] = str(page)
    weights: Counter = Counter()
    for slug, w in moved.items():
        weights[page_of.get(slug, slug)] += w
    return [page for page, _ in weights.most_common()]


def load_year(db: Database | None, fy: int, rows: list[dict], loads: dict, quarter: int, *,
              accept_drift: bool, dry_run: bool, moved: Counter | None = None) -> int:
    t = totals(rows)
    appr = sum(t[c] for c in APPROVAL_COLUMNS)
    log(f"  FY{fy}: {len(rows):,} petitioner rows, {appr:,} workers approved, "
        f"{sum(v for c, v in t.items() if c.endswith('_den')):,} denied")
    problems = drift(loads.get(str(fy)), rows)
    if problems and not accept_drift:
        raise Refusal(f"FY{fy} looks broken against its last load: {'; '.join(problems)}")
    if dry_run or db is None:
        return 0
    before = held_totals(db, fy) if moved is not None else {}
    n = store(db, fy, rows)
    log(f"  FY{fy}: {n:,} rows written or removed, the rest already held")
    if moved is not None:
        moved.update(moved_slugs(before, slug_totals(rows)))
    loads[str(fy)] = {"rows": len(rows), "approvals": appr, "quarter": quarter,
                      "loaded_at": today_et().isoformat()}
    write_doc(db, LOADS_DOC, json.dumps(loads, sort_keys=True))
    return n


def years_to_load(first_fy: int, last_fy: int, last_q: int, loads: dict, *,
                  fy: int | None = None, every: bool = False) -> list[int]:
    """Which fiscal years a run fetches, newest first.

    A year is "held" once loaded at the quarter the hub had reached for it:
    the current year at the hub's quarter, every earlier year at Q4. Past
    years don't move after their Q4 (the hub counts a decision in the year
    USCIS first recorded it), so a routine run fetches the current year and,
    until it has been held through Q4, the one before.
    """
    def held(y: int) -> bool:
        want = last_q if y == last_fy else 4
        return int(loads.get(str(y), {}).get("quarter", 0)) >= want

    if fy is not None:
        if fy < first_fy or fy > last_fy:
            raise Refusal(f"FY{fy} is outside the hub's FY{first_fy} to FY{last_fy}")
        return [fy]
    if every:
        return [y for y in range(last_fy, first_fy - 1, -1) if not held(y)]
    out = [last_fy]
    if last_fy - 1 >= first_fy and not held(last_fy - 1):
        out.append(last_fy - 1)
    return out


# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fy", type=int, help="load this fiscal year only")
    ap.add_argument("--all", action="store_true", help="every year not yet held through Q4")
    ap.add_argument("--local-csv", help="parse a saved export instead of fetching")
    ap.add_argument("--dry-run", action="store_true", help="parse and check, write nothing")
    ap.add_argument("--accept-drift", action="store_true", help="write a year that shrank past the drift floor")
    ap.add_argument("--pause", type=float, default=PAUSE_S, help="seconds between year exports")
    args = ap.parse_args(argv)
    started = int(time.time() * 1000)

    if args.local_csv:
        with open(args.local_csv, encoding="utf-8-sig") as f:
            fy, rows = parse(f.read(), args.fy)
        load_year(None, fy, rows, {}, 4, accept_drift=True, dry_run=True)
        return 0

    page_fy, page_q = reports_quarter(fetch(REPORTS_PAGE).decode("utf-8", errors="replace"))
    sheets = session_sheets(VIEW)

    db = None if args.dry_run else Database()
    loads = (read_doc(db, LOADS_DOC) or {}) if db else {}
    written = 0
    loaded: list[int] = []
    moved: Counter = Counter()
    try:
        # The default export is the current year, and its header names the
        # Fiscal Year field the filter needs. Find the data sheet by its header.
        default_text, sheet = None, None
        for s in sheets:
            text = export(s)
            try:
                header_map(next(csv.reader(io.StringIO(text))))
            except Refusal:
                continue
            default_text, sheet = text, s
            break
        if not sheet or default_text is None:
            raise Refusal(f"no sheet in {sheets} exports the employer table")
        field = fy_field(next(csv.reader(io.StringIO(default_text))))
        default_fy, default_rows = parse(default_text, None)
        first_fy, last_fy = FIRST_FY, default_fy
        last_q = hub_quarter(last_fy, page_fy, page_q)
        log(f"hub covers FY{first_fy} to FY{last_fy} Q{last_q} (USCIS's data page is at FY{page_fy} Q{page_q}); "
            f"view {VIEW}; sheets {sheets}")

        def quarter_of(fy: int) -> int:
            return last_q if fy == last_fy else 4

        wanted = years_to_load(first_fy, last_fy, last_q, loads, fy=args.fy, every=args.all)
        for i, fy in enumerate(wanted):
            if i:
                time.sleep(args.pause)
            if fy == last_fy:
                got_fy, rows = default_fy, default_rows
            else:
                got_fy, rows = parse(export(sheet, field, fy), fy)
            written += load_year(db, got_fy, rows, loads, quarter_of(fy),
                                 accept_drift=args.accept_drift, dry_run=args.dry_run, moved=moved)
            loaded.append(got_fy)
    except Refusal as e:
        log(f"REFUSED: {e}")
        if db:
            record_run(db, SCRIPT, status="failed", rows_written=written, note=str(e)[:300], started_at=started)
        return 1

    if db and loaded:
        stamp_freshness(db, DATASET, as_of=quarter_end(last_fy, last_q), source=HUB_PAGE,
                        cadence="Quarterly",
                        note=f"FY{first_fy} to FY{last_fy} Q{last_q}; loaded FY{', FY'.join(map(str, loaded))}",
                        max_age_days=200)
        # The employer pages whose H-1B record moved, the busiest MAX_REFRESH of them; the rest refresh within their
        # own 30 days, and the note says how many that is.
        pages = pages_of(db, moved)
        refreshed = dol.refresh_pages(pages, "h1b-hub")
        # The busiest H-1B employers' pages (rebuilt by build_h1b_ranks.py after this) follow the same rows.
        if moved:
            note_pages_changed(f"uscis h1b hub: {len(moved):,} employers moved in FY{', FY'.join(map(str, loaded))}")
        rest = max(0, len(pages) - dol.MAX_REFRESH)
        note = (f"loaded FY{', FY'.join(map(str, loaded))} (hub through FY{last_fy} Q{last_q}); "
                f"{len(pages):,} employer pages moved, {refreshed}"
                + (f"; the other {rest:,} refresh within their 30-day window" if rest else ""))
        record_run(db, SCRIPT, status="partial" if dol.refresh_refused(refreshed) else "ok", rows_written=written,
                   note=note, started_at=started)
    log(f"done: {written:,} rows written for {loaded}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
