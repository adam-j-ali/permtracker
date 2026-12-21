#!/usr/bin/env python3
"""ICE detention figures, month by month since October 2018, and each detention facility: perm_docs['ice_detention'].

WHAT IT IS. U.S. Immigration and Customs Enforcement posts its detention statistics as one workbook per fiscal year on
its Detention Management page (https://www.ice.gov/detain/detention-management), as the FY2020 DHS appropriations act
requires. Each workbook's "Detention" sheet holds, month by month, the average number of people held each day (average
daily population, ADP) and the average length of a stay, each split by the agency that made the arrest (ICE or CBP) and
by criminal history; the "Facilities" sheet lists every facility holding at least one person when the data was pulled,
with its average daily population and length of stay. This loader reads every fiscal year's newest workbook into one
monthly series, and the newest year's facilities.

DISCOVERED, NEVER BUILT. The workbooks' addresses are read from the page's own links, never built; only https links on
www.ice.gov are followed. A fiscal year can be posted more than once (FY25 twice): the copy whose own "Data Source ...
MM/DD/YYYY" line (the day ICE pulled the data) is newest wins, else the one whose name carries the newest date.

WHAT EACH FIGURE MEANS (read Dec 21 2026 from the FY2019 to FY2026 workbooks, whose tables keep the same titles):
- "ICE Average Daily Population by Arresting Agency": rows "CBP Average", "ICE Average" and "Average" (all), each
  followed by Convicted Criminal, Pending Criminal Charges and Other Immigration Violator; columns Oct to Sep and
  "FY Overall". A month after the data pull, or a month ICE left at 0, isn't a month of data and is left out; the month
  the data was pulled in is kept and marked partial.
- "ICE Average Length of Stay by Arresting Agency": the same rows, in days.
- "ICE Currently Detained by Criminality and Arresting Agency": the people held on the day of the pull.
- "Facilities": Name, City, State, AOR (ICE's field office area), Type Detailed, Male/Female, the year's ALOS, and its
  ADP split four ways by classification level (Level A to D); a facility's ADP is the sum of the four.

Usage:
    python3 scripts/ingest_ice_detention.py             # read and store
    python3 scripts/ingest_ice_detention.py --dry-run   # read and print; write nothing

Tests: python3 scripts/test_ingest_ice_detention.py
"""
from __future__ import annotations

import argparse
import re
import sys
import time
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_days import today_et  # noqa: E402
from lib_db import Database, record_run, stamp_freshness, write_doc  # noqa: E402
from lib_gov_data import fetch  # noqa: E402
from lib_reference import sheet_rows, sync_rows  # noqa: E402

SCRIPT = "ingest_ice_detention.py"
DATASET = "ice-detention"
DOC = "ice_detention"
PAGE = "https://www.ice.gov/detain/detention-management"
CRAWL_DELAY_S = 5
#: ICE posts every few weeks to months; the page warns when the newest pull is older than this.
MAX_AGE_DAYS = 120
#: Sanity bounds, from the FY2019 to FY2026 workbooks: the national ADP ran 13,000 to 72,000.
ADP_RANGE = (1_000, 300_000)
MIN_MONTHS = 24
MIN_FACILITIES = 50
MONTHS = ("Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep")
ADP_TITLE = "ice average daily population by arresting agency"
ALOS_TITLE = "ice average length of stay by arresting agency"
NOW_TITLE = "ice currently detained by criminality and arresting agency"
PULLED = re.compile(r"Data Source:[^0-9]*?(\d{1,2})/(\d{1,2})/(\d{4})")
NAME_DATE = re.compile(r"(\d{2})(\d{2})(20\d{2})\.xlsx$")
FY_IN_NAME = re.compile(r"FY(\d{2})[_-]", re.I)
BLOCKS = {"cbp average": "cbp", "ice average": "ice", "average": "all"}
PARTS = {"convicted criminal": "convicted", "pending criminal charges": "pending", "other immigration violator": "other"}


#: The master search's two tables (src/lib/search/recordSets.ts): every month, and the newest year's facilities.
MONTHS_TABLE = "ice_detention_months"
FACILITIES_TABLE = "ice_facilities"
DDL = [
    f"""CREATE TABLE IF NOT EXISTS {MONTHS_TABLE} (
        month TEXT PRIMARY KEY, fy INTEGER NOT NULL, adp INTEGER NOT NULL, adp_ice INTEGER, adp_cbp INTEGER,
        adp_convicted INTEGER, adp_pending INTEGER, adp_other INTEGER, alos REAL, alos_ice REAL, alos_cbp REAL,
        partial INTEGER NOT NULL)""",
    f"""CREATE TABLE IF NOT EXISTS {FACILITIES_TABLE} (
        name TEXT NOT NULL, state TEXT NOT NULL, fy INTEGER NOT NULL, city TEXT, aor TEXT, type TEXT, holds TEXT,
        adp REAL NOT NULL, alos REAL, PRIMARY KEY (name, state))""",
]
MONTH_COLS = ("month", "fy", "adp", "adp_ice", "adp_cbp", "adp_convicted", "adp_pending", "adp_other", "alos",
              "alos_ice", "alos_cbp", "partial")
FACILITY_COLS = ("name", "state", "fy", "city", "aor", "type", "holds", "adp", "alos")


class Refusal(Exception):
    """The page or a workbook isn't what this loader reads; nothing is stored."""


def log(msg: str) -> None:
    print(msg, flush=True)


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip()).lower()


def workbook_links(html: str) -> dict[int, list[str]]:
    """Each fiscal year's workbook addresses from the page's own links, https on www.ice.gov only."""
    out: dict[int, list[str]] = {}
    for href in re.findall(r'href="([^"]+\.xlsx)"', html, re.I):
        url = urllib.parse.urljoin(PAGE, href.replace("&amp;", "&"))
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "https" or parts.hostname != "www.ice.gov" or "detentionstats" not in parts.path.lower():
            continue
        m = FY_IN_NAME.search(parts.path.rsplit("/", 1)[-1])
        if m:
            urls = out.setdefault(2000 + int(m.group(1)), [])
            if url not in urls:
                urls.append(url)
    return out


def name_date(url: str) -> str:
    """The MMDDYYYY date in a workbook's name as YYYY-MM-DD, or "" when it carries none."""
    m = NAME_DATE.search(url)
    return f"{m.group(3)}-{m.group(1)}-{m.group(2)}" if m else ""


def pulled_on(rows: list[list[str]]) -> str | None:
    """The day ICE pulled the data, from a sheet's "Data Source: ... MM/DD/YYYY" line."""
    for row in rows[:20]:
        m = PULLED.search(" ".join(row))
        if m:
            return f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}"
    return None


def month_key(fy: int, label: str) -> str:
    """A fiscal year's month as YYYY-MM: October to December belong to the calendar year before."""
    i = MONTHS.index(label)
    return f"{fy - 1 if i < 3 else fy}-{(i + 9) % 12 + 1:02d}"


def number(cell: str) -> float | None:
    try:
        return float(cell)
    except (TypeError, ValueError):
        return None


def table(rows: list[list[str]], title: str) -> dict[str, dict[str, dict[str, float]]]:
    """A by-agency table (ADP or length of stay): {agency: {part: {month label: value}}}, part "total" for the
    agency's own row. Read from the title's row down to the first row with nothing in column A."""
    start = next((i for i, r in enumerate(rows) if r and norm(r[0]).startswith(title)), None)
    if start is None:
        raise Refusal(f"no table titled {title!r}")
    cols = own_columns(rows[start + 1])
    months = {m: cols[m.lower()] for m in MONTHS if m.lower() in cols}
    if len(months) != 12:
        raise Refusal(f"{title!r}: its header names {len(months)} of the 12 months")
    out: dict[str, dict[str, dict[str, float]]] = {}
    agency = None
    for r in rows[start + 2:]:
        label = norm(r[0]) if r else ""
        if not label:
            break
        if label in BLOCKS:
            agency, part = BLOCKS[label], "total"
        elif label in PARTS and agency:
            part = PARTS[label]
        else:
            continue
        values = {m: number(r[j]) if j < len(r) else None for m, j in months.items()}
        out.setdefault(agency, {})[part] = {m: v for m, v in values.items() if v is not None}
    if "all" not in out or "total" not in out["all"]:
        raise Refusal(f"{title!r}: no all-agency row")
    return out


def own_columns(header: list[str]) -> dict[str, int]:
    """A table's columns from its header row, its own block only: ICE sets two tables side by side in the same rows
    (the people held now beside the year's book-ins), and both name a "Total"; the first empty cell ends the block."""
    out: dict[str, int] = {}
    for j, c in enumerate(header):
        if not norm(c):
            break
        out.setdefault(norm(c), j)
    return out


def held_now(rows: list[list[str]]) -> dict | None:
    """The people held on the day of the pull, by arresting agency and criminal history, or None if the table is
    missing (it's context, never the series)."""
    start = next((i for i, r in enumerate(rows) if r and norm(r[0]).startswith(NOW_TITLE)), None)
    if start is None:
        return None
    cols = own_columns(rows[start + 1])
    if not {"ice", "cbp", "total"} <= set(cols):
        return None
    out = {}
    for r in rows[start + 2:start + 6]:
        label = norm(r[0]) if r else ""
        key = "total" if label == "total" else PARTS.get(label)
        if key:
            out[key] = {k: int(number(r[cols[k]]) or 0) for k in ("ice", "cbp", "total") if cols[k] < len(r)}
    return out if "total" in out else None


def last_day(day: str) -> bool:
    """Whether a YYYY-MM-DD day is its month's last: data pulled then covers the whole month."""
    import calendar  # noqa: PLC0415

    y, m, d = (int(x) for x in day.split("-"))
    return d == calendar.monthrange(y, m)[1]


def year_months(fy: int, adp: dict, alos: dict, pulled: str | None) -> list[dict]:
    """One fiscal year as month rows. A month that starts after the pull, or that ICE left at 0, is left out; the
    month the data was pulled in is marked partial, unless it was pulled on the month's last day."""
    out = []
    for label in MONTHS:
        key = month_key(fy, label)
        total = adp["all"]["total"].get(label)
        if not total or (pulled and key > pulled[:7]):
            continue
        row = {"month": key, "adp": round(total), "partial": bool(pulled and key == pulled[:7] and not last_day(pulled))}
        for agency in ("ice", "cbp"):
            v = adp.get(agency, {}).get("total", {}).get(label)
            if v is not None:
                row["adp" + agency.capitalize()] = round(v)
        for part in PARTS.values():
            v = adp["all"].get(part, {}).get(label)
            if v is not None:
                row["adp" + part.capitalize()] = round(v)
        stay = alos.get("all", {}).get("total", {}).get(label)
        if stay:
            row["alos"] = round(stay, 1)
        for agency in ("ice", "cbp"):
            v = alos.get(agency, {}).get("total", {}).get(label)
            if v:
                row["alos" + agency.capitalize()] = round(v, 1)
        out.append(row)
    return out


def facilities(rows: list[list[str]]) -> list[dict]:
    """The facilities sheet: each facility's place, type and the year's ADP (Level A to D summed) and length of stay."""
    head = next((i for i, r in enumerate(rows) if r and norm(r[0]) == "name"), None)
    if head is None:
        raise Refusal("the facilities sheet has no Name column")
    cols = {norm(c): j for j, c in enumerate(rows[head])}
    need = ("name", "city", "state", "aor", "type detailed", "level a", "level b", "level c", "level d")
    missing = [c for c in need if c not in cols]
    if missing:
        raise Refusal(f"the facilities sheet lacks {missing}")
    alos_col = next((j for c, j in cols.items() if c.endswith("alos")), None)
    gender_col = cols.get("male/female")
    out = []
    for r in rows[head + 1:]:
        cell = lambda c: r[cols[c]].strip() if cols[c] < len(r) else ""  # noqa: E731
        name = cell("name")
        if not name:
            continue
        adp = sum(number(cell(c)) or 0.0 for c in ("level a", "level b", "level c", "level d"))
        stay = number(r[alos_col]) if alos_col is not None and alos_col < len(r) else None
        out.append({
            "name": re.sub(r"\s+", " ", name), "city": cell("city").title(), "state": cell("state").upper(),
            "aor": cell("aor"), "type": cell("type detailed"),
            "holds": (r[gender_col].strip() if gender_col is not None and gender_col < len(r) else "") or None,
            "adp": round(adp, 1), "alos": round(stay, 1) if stay else None,
        })
    return out


def read_year(fy: int, data: bytes) -> dict:
    """One workbook: its pull day, month rows, people held on the pull day and (kept for the newest) facilities."""
    from lib_reference import sheet_paths  # noqa: PLC0415
    import io  # noqa: PLC0415
    import zipfile  # noqa: PLC0415

    names = list(sheet_paths(zipfile.ZipFile(io.BytesIO(data))))
    det = next((n for n in names if norm(n).startswith("detention")), None)
    fac = next((n for n in names if norm(n).startswith("facilities")), None)
    if det is None:
        raise Refusal(f"FY{fy}: no Detention sheet (has {names})")
    rows = list(sheet_rows(data, det))
    fac_rows = list(sheet_rows(data, fac)) if fac else []
    pulled = pulled_on(fac_rows) or pulled_on(rows)
    adp, alos = table(rows, ADP_TITLE), table(rows, ALOS_TITLE)
    return {"fy": fy, "pulled": pulled, "months": year_months(fy, adp, alos, pulled), "now": held_now(rows),
            "facilities": facilities(fac_rows) if fac_rows else []}


def build(years: dict[int, dict], files: list[dict], read_on: str) -> dict:
    """The stored document from each fiscal year's read, checked before anything is written."""
    months = sorted((m for y in years.values() for m in y["months"]), key=lambda m: m["month"])
    if len({m["month"] for m in months}) != len(months):
        raise Refusal("a month appears in two fiscal years")
    if len(months) < MIN_MONTHS:
        raise Refusal(f"only {len(months)} months read")
    newest = years[max(years)]
    for m in months:
        if not ADP_RANGE[0] <= m["adp"] <= ADP_RANGE[1]:
            raise Refusal(f"{m['month']}: an average daily population of {m['adp']:,} is outside {ADP_RANGE}")
    if len(newest["facilities"]) < MIN_FACILITIES:
        raise Refusal(f"FY{newest['fy']}: only {len(newest['facilities'])} facilities")
    return {"read_on": read_on, "source": PAGE, "files": files, "fy": newest["fy"], "pulled": newest["pulled"],
            "months": months, "now": newest["now"],
            "facilities": sorted(newest["facilities"], key=lambda f: -f["adp"])}


def table_rows(doc: dict) -> tuple[list[tuple], list[tuple]]:
    """The document as the master search's rows: one per month, one per facility (a name repeated in a state keeps
    its largest row, so the key holds)."""
    months = [(m["month"], int(m["month"][:4]) + (1 if int(m["month"][5:]) >= 10 else 0), m["adp"], m.get("adpIce"),
               m.get("adpCbp"), m.get("adpConvicted"), m.get("adpPending"), m.get("adpOther"), m.get("alos"),
               m.get("alosIce"), m.get("alosCbp"), 1 if m["partial"] else 0) for m in doc["months"]]
    seen: dict[tuple[str, str], tuple] = {}
    for f in doc["facilities"]:
        key = (f["name"], f["state"])
        if key not in seen or f["adp"] > seen[key][7]:
            seen[key] = (f["name"], f["state"], doc["fy"], f["city"], f["aor"], f["type"], f["holds"], f["adp"], f["alos"])
    return months, list(seen.values())


def note_for(doc: dict) -> str:
    last = next((m for m in reversed(doc["months"]) if not m["partial"]), doc["months"][-1])
    return (f"{len(doc['months'])} months {doc['months'][0]['month']} to {doc['months'][-1]['month']}; "
            f"{last['month']} ADP {last['adp']:,}; FY{doc['fy']} pulled {doc['pulled'] or 'on a day ICE does not say'}; "
            f"{len(doc['facilities'])} facilities")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="read and print; write nothing")
    args = ap.parse_args(argv)
    started = time.time()
    db = None if args.dry_run else Database()
    read_on = today_et().isoformat()
    try:
        links = workbook_links(fetch(PAGE).decode("utf-8", errors="replace"))
        if not links:
            raise Refusal("ICE's page links no detention statistics workbooks")
        years: dict[int, dict] = {}
        files: list[dict] = []
        for fy in sorted(links):
            best = None
            for url in links[fy]:
                time.sleep(CRAWL_DELAY_S)
                year = read_year(fy, fetch(url, referer=PAGE))
                rank = (year["pulled"] or "", name_date(url))
                if best is None or rank > best[0]:
                    best = (rank, year, url)
            years[fy] = best[1]
            files.append({"fy": fy, "url": best[2], "pulled": best[1]["pulled"]})
            log(f"FY{fy}: {len(best[1]['months'])} months, pulled {best[1]['pulled'] or '?'}, {best[2].rsplit('/', 1)[-1]}")
        doc = build(years, files, read_on)
        note = note_for(doc)
        log(note)
        if db is None:
            return 0
        write_doc(db, DOC, doc)
        db.script(DDL)
        months, facs = table_rows(doc)
        sync_rows(db, MONTHS_TABLE, ("month",), MONTH_COLS, months)
        sync_rows(db, FACILITIES_TABLE, ("name", "state"), FACILITY_COLS, facs)
        stamp_freshness(db, DATASET, as_of=doc["pulled"] or read_on, source=PAGE, cadence="Weekly", note=note[:500],
                        max_age_days=MAX_AGE_DAYS)
        return 0 if record_run(db, SCRIPT, status="ok", rows_written=len(doc["months"]) + len(doc["facilities"]),
                               note=note[:300], started_at=started) else 1
    except Refusal as exc:
        log(f"REFUSED: {exc}")
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise


if __name__ == "__main__":
    sys.exit(main())
