#!/usr/bin/env python3
"""Build citable dataset packages (Zenodo first, then Hugging Face and Kaggle) from government records and our
aggregates of them, one folder per dataset. Nothing here uploads anything or makes an account: it writes folders.

    python3 scripts/build_datasets.py --out <folder outside the repository>

Five datasets, each in `<slug>-<snapshot day>/` under the output folder:

- visa-bulletin-cutoffs: every cell of every visa bulletin held, one row per cell, built as src/lib/openData.ts builds
  /open-data/visa-bulletins.csv (bulletinRows);
- dol-processing-times: every DOL processing-times reading held, one row per published value, built as
  /open-data/dol-processing-times.csv (dolRows);
- perm-decisions-by-month: PERM decisions per calendar month by outcome, from DOL's disclosure files (the
  `daily_decisions` series scripts/build_daily_decisions.py counts, added up by month);
- pwd-requests-waiting: PERM prevailing wage requests waiting by receipt month, as DOL's processing-times page
  printed the counts on each date (the readings' wage backlog table);
- uscis-online-decided-by-month: the USCIS receipt sample's shares by form and receipt month for IOE numbers, from
  perm_docs 'uscis_sample_months' (shares and counts only). The slug and the title are the published deposit's.

Each folder holds the data as CSV (and Parquet when pyarrow is installed), a README in plain words, CITATION.cff, a
Zenodo metadata file (.zenodo.json) and SHA256SUMS. The snapshot day (Eastern) is in the folder's and the data file's
names. Every value is checked against its column's kind before anything is written, and a value shaped like a receipt
number, a DOL case number or an email address stops the build: these packages carry records and totals, never a
person's data. Counts are checked to add up the same way.

THE LICENCE IS ONE SETTING: `LICENSE` below. Every README, CITATION.cff and .zenodo.json reads it from there.

Reads the database named by DATABASE_URL and DATABASE_AUTH_TOKEN (lib_db), one bounded statement at a time, and
writes nothing to it.
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import html
import json
import math
import pathlib
import re
import sys
import time
from dataclasses import dataclass, field

HERE = pathlib.Path(__file__).resolve().parent
V2 = HERE.parent
REPO = V2.parent
sys.path.insert(0, str(HERE))

from lib_days import today_et  # noqa: E402
from lib_wilson import wilson_interval  # noqa: E402

# THE LICENCE, ONE SETTING (the owner's call between the two below). CC BY-NC 4.0 is what /open-data offers today
# (src/lib/openData.ts, since Nov 6 2026); change this line and every package changes with it.
LICENSE = "CC-BY-NC-4.0"

LICENSES: dict[str, dict[str, str]] = {
    "CC-BY-4.0": {
        "name": "Creative Commons Attribution 4.0 International",
        "short": "CC BY 4.0",
        "url": "https://creativecommons.org/licenses/by/4.0/",
        "zenodo": "cc-by-4.0",
    },
    "CC-BY-NC-4.0": {
        "name": "Creative Commons Attribution-NonCommercial 4.0 International",
        "short": "CC BY-NC 4.0",
        "url": "https://creativecommons.org/licenses/by-nc/4.0/",
        "zenodo": "cc-by-nc-4.0",
    },
}

SITE = "https://permtracker.app"
OPEN_DATA_PAGE = f"{SITE}/open-data"
CREATOR = "PERM Tracker"
OPEN_DATA_TS = V2 / "src" / "lib" / "openData.ts"

# Our own daily reading of DOL's page began this day; earlier readings are the Internet Archive's (src/lib/dolArchive.ts).
OWN_DOL_READINGS_FROM = "2026-08-20"

# A read slower than this means the server is busy: stop rather than add to it.
SLOW_READ_S = 5.0

MONTH_NAMES = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
               "November", "December")


class BuildRefused(ValueError):
    """Something a package mustn't carry, or counts that don't add up; nothing is written for that dataset."""


# ---------------------------------------------------------------------------------------------------------------------
# The site's own words for the licence, read from src/lib/openData.ts so they're written once.

def _ts_string(text: str, pattern: str, what: str) -> str:
    m = re.search(pattern + r'\s*"((?:[^"\\]|\\.)*)"', text)
    if not m:
        raise BuildRefused(f"src/lib/openData.ts no longer has {what}; this script reads it from there")
    return json.loads(f'"{m.group(1)}"')


@functools.lru_cache(maxsize=1)
def site_terms() -> dict[str, str]:
    """OPEN_DATA_LICENSE's url, OPEN_DATA_EXTRA's two sentences and OPEN_DATA_CREDIT, as the site prints them."""
    text = OPEN_DATA_TS.read_text(encoding="utf-8")
    block = re.search(r"export const OPEN_DATA_LICENSE = \{(.*?)\}", text, re.S)
    extra = re.search(r"export const OPEN_DATA_EXTRA = \{(.*?)\}", text, re.S)
    if not block or not extra:
        raise BuildRefused("src/lib/openData.ts no longer has OPEN_DATA_LICENSE or OPEN_DATA_EXTRA")
    return {
        "site_license_url": _ts_string(block.group(1), r"url:", "the licence's url"),
        "allowed": _ts_string(extra.group(1), r"allowed:", "OPEN_DATA_EXTRA.allowed"),
        "ask": _ts_string(extra.group(1), r"ask:", "OPEN_DATA_EXTRA.ask"),
        "credit": _ts_string(text, r"export const OPEN_DATA_CREDIT =", "OPEN_DATA_CREDIT"),
    }


def license_info(license_id: str | None = None) -> dict[str, str]:
    lid = license_id or LICENSE
    if lid not in LICENSES:
        raise BuildRefused(f"unknown licence {lid!r}; choose one of {', '.join(LICENSES)}")
    return {"id": lid, **LICENSES[lid]}


# ---------------------------------------------------------------------------------------------------------------------
# JavaScript's ways, where the two open-data files must come out byte for byte as the site's do.

_ARRAY_INDEX = re.compile(r"0|[1-9][0-9]*")


def js_entries(obj: dict) -> list[tuple[str, object]]:
    """Object.entries' order for a parsed JSON object: integer-like keys first, ascending, then the rest as written."""
    ints = sorted((k for k in obj if _ARRAY_INDEX.fullmatch(k) and int(k) < 2**32 - 1), key=int)
    seen = set(ints)
    return [(k, obj[k]) for k in ints] + [(k, v) for k, v in obj.items() if k not in seen]


def js_string(v: object) -> str:
    """String(v) as JavaScript writes it, for the values these files hold."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float):
        if not math.isfinite(v):
            raise BuildRefused(f"a number that isn't finite: {v}")
        return str(int(v)) if v.is_integer() else repr(v)
    return str(v)


def csv_cell(v: object) -> str:
    """csvCell (src/lib/caseSearchCsv.ts): a leading = + - @ gets a quote mark so a spreadsheet won't run it, and a
    cell with a comma, quote, line break or edge space is quoted."""
    if v is None:
        return ""
    s = js_string(v)
    if s[:1] in ("=", "+", "-", "@"):
        s = "'" + s
    return f'"{s.replace(chr(34), chr(34) * 2)}"' if re.search(r'[",\r\n]', s) or s != s.strip() else s


def csv_text(columns: tuple[str, ...], rows: list[dict]) -> str:
    """The site's toCsv: a header, CRLF line ends, a CRLF after the last line."""
    lines = [",".join(columns)] + [",".join(csv_cell(r[c]) for c in columns) for r in rows]
    return "\r\n".join(lines) + "\r\n"


_BULLETIN_MONTHS = {m: i + 1 for i, m in enumerate(("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT",
                                                    "NOV", "DEC"))}


def parse_cutoff(cell: str | None) -> tuple[str, str | None] | None:
    """parseCutoff (convex/lib/perm/calculators/priorityDate.ts): ('date', iso), ('current', None), ('unavailable',
    None), or None for a cell it can't read."""
    if not cell:
        return None
    value = str(cell).strip().upper()
    if value == "C":
        return ("current", None)
    if value == "U":
        return ("unavailable", None)
    m = re.fullmatch(r"([0-9]{2})([A-Z]{3})([0-9]{2})", value)
    if not m:
        return None
    day, month, yy = int(m.group(1)), _BULLETIN_MONTHS.get(m.group(2)), int(m.group(3))
    if not month or day < 1 or day > 31:
        return None
    year = 2000 + yy if yy < 50 else 1900 + yy
    return ("date", f"{year}-{month:02d}-{day:02d}")


# ---------------------------------------------------------------------------------------------------------------------
# The rows. Each builder is pure: the database reads are below, and the tests hand these fixtures.

def bulletin_rows(bulletins: list[dict]) -> list[dict]:
    """bulletinRows: one row per printed cell, oldest bulletin first, charts in a fixed order. A cell the parser can't
    read stays, as printed, with status 'unread'."""
    out: list[dict] = []
    for b in sorted(bulletins, key=lambda x: x["bulletinMonth"]):
        charts = (("employment", "final_action", b.get("finalAction")),
                  ("employment", "dates_for_filing", b.get("datesForFiling")),
                  ("family", "final_action", b.get("familyFinalAction")),
                  ("family", "dates_for_filing", b.get("familyDatesForFiling")))
        for preference, chart, cells in charts:
            if not cells:
                continue
            for category, by_country in js_entries(cells):
                for country, printed in js_entries(by_country or {}):
                    if not printed:
                        continue
                    cut = parse_cutoff(printed)
                    out.append({
                        "bulletin_month": b["bulletinMonth"], "preference": preference, "chart": chart,
                        "category": category, "country": country, "as_printed": printed,
                        "cutoff_date": cut[1] if cut and cut[0] == "date" else "",
                        "status": cut[0] if cut else "unread",
                    })
    return out


def _fetched(r: dict) -> float:
    try:
        n = float(r.get("fetchedAt"))
    except (TypeError, ValueError):
        return 0.0
    return n if math.isfinite(n) else 0.0


def _blank(v: object) -> object:
    """JavaScript's `v ?? ""`."""
    return "" if v is None else v


def dol_halves(readings: list[dict]) -> tuple[dict[str, dict], dict[str, dict]]:
    """Each DOL date's reading, PERM half and wage half apart; where two readings share a date, the later-recorded
    one wins (dolRows)."""
    perm: dict[str, dict] = {}
    pwd: dict[str, dict] = {}
    for r in sorted(readings, key=_fetched):
        perm[r["permAsOf"]] = r
        if r.get("pwdAsOf"):
            pwd[r["pwdAsOf"]] = r
    return perm, pwd


def dol_rows(readings: list[dict]) -> list[dict]:
    """dolRows: one row per published value, oldest date first, each half of the page written once per DOL date."""
    perm, pwd = dol_halves(readings)

    def row(as_of, table, name, month="", days="", remaining="", period="", source=""):
        return {"as_of": as_of, "table": table, "row": name, "month": month, "calendar_days": days,
                "remaining_requests": remaining, "period": period, "source": source}

    blocks: list[tuple[str, int, list[dict]]] = []
    for as_of, r in perm.items():
        src = _blank(r.get("archivedFrom"))
        rows = [row(as_of, "perm_queue", q["queue"], _blank(q.get("priorityDate")), source=src)
                for q in r.get("permQueues") or []]
        rows += [row(as_of, "perm_average_days", d["determination"], _blank(d.get("month")),
                     _blank(d.get("calendarDays")), period=_blank(d.get("period")), source=src)
                 for d in r.get("permAverageDays") or []]
        blocks.append((as_of, 0, rows))
    for as_of, r in pwd.items():
        src = _blank(r.get("archivedFrom"))
        rows = []
        for p in r.get("pwdQueues") or []:
            rows.append(row(as_of, "pwd_queue_oews", p["program"], _blank(p.get("oewsReceiptDate")), source=src))
            rows.append(row(as_of, "pwd_queue_non_oews", p["program"], _blank(p.get("nonOewsReceiptDate")), source=src))
        rows += [row(as_of, "pwd_perm_backlog", "PERM", b["receiptMonth"], remaining=_blank(b.get("remainingRequests")),
                     source=src) for b in r.get("pwdPermBacklog") or []]
        blocks.append((as_of, 1, rows))
    blocks.sort(key=lambda b: (b[0], b[1]))
    return [x for _, _, rows in blocks for x in rows]


def pwd_waiting_rows(readings: list[dict]) -> list[dict]:
    """DOL's PERM wage requests still waiting, by receipt month, on each wage date DOL printed: the pwd_perm_backlog
    rows of dol_rows, on their own."""
    _, pwd = dol_halves(readings)
    out = []
    for as_of in sorted(pwd):
        r = pwd[as_of]
        for b in r.get("pwdPermBacklog") or []:
            out.append({"as_of": as_of, "receipt_month": b["receiptMonth"],
                        "remaining_requests": _blank(b.get("remainingRequests")),
                        "source": _blank(r.get("archivedFrom"))})
    return out


def fiscal_year(month: str) -> int:
    y, m = int(month[:4]), int(month[5:7])
    return y + 1 if m >= 10 else y


def perm_month_rows(days: list[dict]) -> list[dict]:
    """The days of DOL's PERM decisions added up by calendar month. Each day's outcomes must fit inside its total, and
    the months must add up to the days."""
    months: dict[str, list[int]] = {}
    total = 0
    for d in days:
        t, c, n, w = (int(d[k] or 0) for k in ("total", "certified", "denied", "withdrawn"))
        if min(t, c, n, w) < 0 or c + n + w > t:
            raise BuildRefused(f"{d['date']}: certified {c} + denied {n} + withdrawn {w} doesn't fit in {t} decided")
        acc = months.setdefault(str(d["date"])[:7], [0, 0, 0, 0])
        for i, v in enumerate((t, c, n, w)):
            acc[i] += v
        total += t
    rows = [{"month": m, "fiscal_year": fiscal_year(m), "decided": t, "certified": c, "denied": n, "withdrawn": w,
             "other": t - c - n - w} for m, (t, c, n, w) in sorted(months.items())]
    if sum(r["decided"] for r in rows) != total:
        raise BuildRefused("the months don't add up to the days")
    return rows


USCIS_GROUPS = ("approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting")
OPEN_GROUPS = ("waiting", "rfe")


def _share(x: float) -> float:
    return round(float(x), 4)


def counted_in_full(month: dict, figure: dict) -> bool:
    """monthProgress's rule (convex/lib/sampleMonths.ts): a month read whole with nothing drawn is a count."""
    whole = month.get("_whole")
    if isinstance(whole, (int, float)) and not isinstance(whole, bool):
        return whole == 1 and figure.get("drawn_cases") == 0
    walked = month.get("_walked_share")
    return figure.get("drawn_cases") == 0 and isinstance(walked, (int, float)) and walked >= 0.999


def uscis_month_rows(doc: dict) -> list[dict]:
    """One row per receipt month and form from the sample's months record, the month it's dated in left out (still
    filling). The seven group counts must add up to the cases; the decided range is Wilson's on the cases unless the
    month was counted in full (monthReached)."""
    filling = str(doc["as_of"])[:7]
    out = []
    for month in sorted(doc["by_month"]):
        if month >= filling:
            continue
        m = doc["by_month"][month]
        for form in sorted(k for k, v in m.items() if not k.startswith("_") and isinstance(v, dict)):
            f = m[form]
            cases = int(f.get("counted") or 0)
            if cases <= 0:
                continue
            g = {k: f["groups"].get(k) or {"count": 0, "share": 0.0, "low": 0.0, "high": 0.0} for k in USCIS_GROUPS}
            counts = {k: int(g[k]["count"]) for k in USCIS_GROUPS}
            if sum(counts.values()) != cases:
                raise BuildRefused(f"{month} {form}: the statuses add up to {sum(counts.values())}, the cases to {cases}")
            full = counted_in_full(m, f)
            share = {k: float(g[k]["share"]) for k in USCIS_GROUPS}
            open_share = share["waiting"] + share["rfe"]
            decided = 1 - open_share
            rng = None if full else wilson_interval(decided * cases, cases)
            out.append({
                "receipt_month": month, "form": form, "counted_in_full": full, "cases": cases,
                "approved": counts["approved"], "denied": counts["denied"], "withdrawn": counts["withdrawn"],
                "closed": counts["closed"], "revoked": counts["revoked"], "evidence_requested": counts["rfe"],
                "waiting": counts["waiting"],
                "decided_share": _share(decided),
                "decided_low": _share(rng[0] / 100 if rng else decided),
                "decided_high": _share(rng[1] / 100 if rng else decided),
                "approved_share": _share(share["approved"]),
                "approved_low": _share(g["approved"]["low"]),
                "approved_high": _share(g["approved"]["high"]),
                "denied_or_closed_share": _share(share["denied"] + share["revoked"] + share["closed"]),
                "withdrawn_share": _share(share["withdrawn"]),
                "open_share": _share(open_share),
            })
    return out


# ---------------------------------------------------------------------------------------------------------------------
# The guard: every value checked against its column's kind, and nothing shaped like a person's record.

PERSONAL = (
    ("a USCIS receipt number", re.compile(r"[A-Z]{3}[0-9]{10}")),
    ("a DOL case number", re.compile(r"\b(?:[A-Z]{2}-)?[A-Z]-[0-9]{3}-[0-9]{5}-[0-9]{4,}\b|\bA-[0-9]{5}-[0-9]{5}\b")),
    ("an email address", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
)

_KIND_RE = {
    "month": re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])"),
    "day": re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])"),
}
TEXT_MAX = 120
SOURCE_URL = re.compile(r"https://web\.archive\.org/web/[0-9]{14}/https://flag\.dol\.gov/processingtimes")


def _kind_ok(kind: str, v: object, blank: bool) -> bool:
    if v == "":
        return blank
    if kind in _KIND_RE:
        return isinstance(v, str) and bool(_KIND_RE[kind].fullmatch(v))
    if kind == "count":
        return isinstance(v, int) and not isinstance(v, bool) and v >= 0
    if kind == "share":
        return isinstance(v, float) and 0.0 <= v <= 1.0
    if kind == "bool":
        return isinstance(v, bool)
    if kind == "source":
        return isinstance(v, str) and bool(SOURCE_URL.fullmatch(v))
    if kind == "text":
        return isinstance(v, str) and 0 < len(v) <= TEXT_MAX
    return False


def guard(spec: "Spec", rows: list[dict]) -> None:
    """Refuse rows with a column the dataset doesn't name, a value of the wrong kind, or anything shaped like a
    receipt number, a case number or an email address."""
    names = tuple(c.name for c in spec.columns)
    for i, r in enumerate(rows):
        if tuple(r) != names:
            raise BuildRefused(f"{spec.slug} row {i}: columns {tuple(r)} aren't the dataset's {names}")
        for c in spec.columns:
            v = r[c.name]
            if not _kind_ok(c.kind, v, c.blank):
                raise BuildRefused(f"{spec.slug} row {i}: {c.name} = {v!r} isn't a {c.kind}")
            text = js_string(v)
            for what, pat in PERSONAL:
                if pat.search(text):
                    raise BuildRefused(f"{spec.slug} row {i}: {c.name} holds what looks like {what}")


# ---------------------------------------------------------------------------------------------------------------------
# What each dataset is, in words. The facts (dates, counts, gaps) are measured from the rows at build time.

@dataclass(frozen=True)
class Column:
    name: str
    kind: str
    what: str
    blank: bool = False


@dataclass(frozen=True)
class Spec:
    slug: str
    title: str
    summary: str
    columns: tuple[Column, ...]
    source_name: str
    source_url: str
    site_page: str
    keywords: tuple[str, ...]
    made: tuple[str, ...]
    limits: tuple[str, ...]
    licence_scope: str


@dataclass
class Facts:
    covers: str
    first: str
    last: str
    size: str = ""
    notes: list[str] = field(default_factory=list)
    made: list[str] = field(default_factory=list)
    # A sentence measured from the rows, added to a column's description (the values a column holds in this copy).
    column_notes: dict[str, str] = field(default_factory=dict)


ARCHIVE_SOURCE = Column("source", "source", "The Internet Archive's copy of DOL's page the row came from. It's blank for "
                        "our own readings, which start August 20, 2026.", blank=True)

FEDERAL_RECORDS = ("The dates and figures themselves are federal records with no copyright, and you can always take "
                   "them from the agency directly. The licence covers our compilation of them in these files: the "
                   "history gathered in one place, the cells parsed, the readings kept.")

# The bulletin category codes the category column's description explains; any other is named in the README.
EXPLAINED_CATEGORIES = frozenset({"EB1", "EB2", "EB3", "EB4", "EB5", "EW3", "EB5R", "EB5HU", "EB5I", "F1", "F2A",
                                  "F2B", "F3", "F4"})

SPECS: dict[str, Spec] = {s.slug: s for s in (
    Spec(
        slug="visa-bulletin-cutoffs",
        title="Visa Bulletin cutoff dates history",
        summary="Every cell of every monthly Visa Bulletin we hold from the U.S. Department of State: the cutoff dates "
                "for employment-based and family-based green cards on both the final action chart and the dates for "
                "filing chart, by category and country. One row per printed cell, with the cell as State printed it "
                "and the date it means.",
        columns=(
            Column("bulletin_month", "month", "The bulletin's own month, YYYY-MM."),
            Column("preference", "text", "employment or family."),
            Column("chart", "text", "final_action or dates_for_filing."),
            Column("category", "text", "Our short code for the bulletin's category. EB1 to EB5 are the employment "
                                       "preferences, and EB5 is the fifth's unreserved line. EW3 is the third "
                                       "preference's other workers. EB5R, EB5HU and EB5I are the fifth's rural, "
                                       "high-unemployment and infrastructure set-asides. F1 to F4 are the family "
                                       "preferences, with the second split into F2A and F2B."),
            Column("country", "text", "The bulletin's country column, by our name for it. worldwide is every country "
                                      "the chart doesn't list on its own."),
            Column("as_printed", "text", "The cell exactly as State printed it: a date like 15JAN13, C or U."),
            Column("cutoff_date", "day", "The printed date as YYYY-MM-DD. It's blank for C, for U and for a cell we "
                                         "couldn't read.", blank=True),
            Column("status", "text", "`date` for a printed date. `current` for C (open to every priority date). "
                                     "`unavailable` for U (shut to all). `unread` for a cell we couldn't read as a "
                                     "date, C or U, which stays as printed."),
        ),
        source_name="U.S. Department of State, Visa Bulletin",
        source_url="https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html",
        site_page=f"{SITE}/visa-bulletin",
        keywords=("visa bulletin", "priority date", "green card", "immigration", "U.S. Department of State",
                  "employment-based", "family-based", "cutoff dates"),
        made=(
            "We read each bulletin's tables from its page on State's site and store every cell as printed. Each row "
            "here is one cell. The cutoff_date column is our reading of it: a printed date is day, month, two-digit "
            "year, and a year below 50 is read as 20xx, the rest as 19xx.",
            "This file is built the way the visa-bulletins.csv download on permtracker.app/open-data is, from the same "
            "table, on the snapshot day.",
        ),
        limits=(
            "A cutoff says which priority dates were open that month on that chart. It doesn't say when any one person "
            "will get a visa or a green card.",
            "USCIS decides each month which of the two charts it accepts filings by. That choice isn't in this file.",
        ),
        licence_scope=FEDERAL_RECORDS,
    ),
    Spec(
        slug="dol-processing-times",
        title="DOL PERM and prevailing wage processing times history",
        summary="Every reading we hold of the U.S. Department of Labor's processing-times page for PERM labor "
                "certifications and prevailing wage determinations: the month of filings each queue was working on, "
                "the average days to a decision, and the wage requests still waiting by the month DOL received them. "
                "One row per published value.",
        columns=(
            Column("as_of", "day", "DOL's own as-of date for that half of its page, YYYY-MM-DD. The PERM half and the "
                                   "wage half of the page carry their own dates."),
            Column("table", "text", "Which of DOL's tables the row is from: perm_queue (the month of filings each "
                                    "PERM queue was working on), perm_average_days (average days to a determination), "
                                    "pwd_queue_oews and pwd_queue_non_oews (the month of wage requests each program's "
                                    "queue was working on, for wages from DOL's OEWS survey and from other sources), "
                                    "or pwd_perm_backlog (PERM wage requests still waiting, by the month received)."),
            Column("row", "text", "The queue, determination or program DOL names on that line."),
            Column("month", "month", "The month DOL printed, as YYYY-MM. It's blank where DOL printed `--` and on an "
                                     "average over a window.", blank=True),
            Column("calendar_days", "count", "Average days to a determination (perm_average_days only).", blank=True),
            Column("remaining_requests", "count", "Wage requests still waiting from that month (pwd_perm_backlog "
                                                  "only).", blank=True),
            Column("period", "text", "The window an average covers, as DOL prints it (Last 30 Days). DOL's page "
                                     "has averaged over windows since October 31, 2026.", blank=True),
            ARCHIVE_SOURCE,
        ),
        source_name="U.S. Department of Labor, FLAG processing times",
        source_url="https://flag.dol.gov/processingtimes",
        site_page=f"{SITE}/perm-queue",
        keywords=("PERM", "labor certification", "prevailing wage determination", "processing times",
                  "U.S. Department of Labor", "immigration", "green card"),
        made=(
            "DOL overwrites its processing-times page each time it updates it, so a past reading exists only where "
            "someone saved it. We've read the page every day since August 20, 2026. The readings before that come "
            "from the Internet Archive's saved copies of the page, and each of those rows names its copy in the "
            "source column.",
            "Each DOL date appears once. Where two of our readings share a date, the one we recorded later wins.",
            "This file is built the way the dol-processing-times.csv download on permtracker.app/open-data is, from "
            "the same table, on the snapshot day.",
        ),
        limits=(
            "An average says how long the cases DOL finished took. It doesn't say how long a case filed today will "
            "take.",
            "From October 31, 2026, DOL gives its PERM averages over windows (the last 30, 90 and 180 days) instead of "
            "by month, so those rows have a blank month and a period.",
            "A blank month is DOL's own `--` that day. The row is kept so its absence isn't mistaken for a gap in our "
            "record.",
        ),
        licence_scope=FEDERAL_RECORDS,
    ),
    Spec(
        slug="perm-decisions-by-month",
        title="PERM labor certification decisions per month by outcome",
        summary="How many PERM labor certification applications the U.S. Department of Labor decided each month, and "
                "how many it certified or denied or saw withdrawn, counted from DOL's own disclosure files by the "
                "decision date DOL printed. One row per calendar month.",
        columns=(
            Column("month", "month", "The calendar month of DOL's decision date, YYYY-MM."),
            Column("fiscal_year", "count", "The federal fiscal year the month falls in. A fiscal year runs October to "
                                           "September, so October 2025 is in fiscal year 2026. DOL publishes its files "
                                           "by fiscal year."),
            Column("decided", "count", "Applications DOL decided that month. It's the sum of the next four columns."),
            Column("certified", "count", "Certified, including the ones DOL's files mark Certified-Expired."),
            Column("denied", "count", "Denied."),
            Column("withdrawn", "count", "Withdrawn."),
            Column("other", "count", "Decided with an outcome that's none of those three."),
        ),
        source_name="U.S. Department of Labor, Office of Foreign Labor Certification, Performance Data (PERM "
                    "disclosure files)",
        source_url="https://www.dol.gov/agencies/eta/foreign-labor/performance",
        site_page=f"{SITE}/perm-decision-activity",
        keywords=("PERM", "labor certification", "U.S. Department of Labor", "disclosure data", "immigration",
                  "green card", "certification rate"),
        made=(
            "DOL publishes a disclosure file of PERM decisions for each federal fiscal year, and replaces the file for "
            "the year in progress each quarter. We load every file from fiscal year 2008 on and count each case "
            "once, on the decision date DOL printed. A case in both an older file and a newer one counts once, on the "
            "newer file's date. The days are then added up by calendar month.",
        ),
        limits=(
            "It counts decisions by the day DOL made them. It doesn't say when the cases were filed, how long they "
            "waited, or how many are still waiting.",
            "DOL replaces the file for the fiscal year in progress each quarter, so a later snapshot can count a month "
            "of that year differently.",
        ),
        licence_scope="The case records are DOL's, and federal records carry no copyright. The licence covers our "
                      "counts of them in this file.",
    ),
    Spec(
        slug="pwd-requests-waiting",
        title="PERM prevailing wage requests waiting, by receipt month",
        summary="How many PERM prevailing wage requests the U.S. Department of Labor still had waiting, by the month "
                "it received them, as DOL's processing-times page printed the counts on each date. One row per DOL "
                "date and receipt month.",
        columns=(
            Column("as_of", "day", "DOL's as-of date for the wage figures on its page, YYYY-MM-DD."),
            Column("receipt_month", "month", "The month DOL received the requests, YYYY-MM."),
            Column("remaining_requests", "count", "Requests from that month DOL hadn't yet decided on that date, as DOL "
                                                  "printed it.", blank=True),
            ARCHIVE_SOURCE,
        ),
        source_name="U.S. Department of Labor, FLAG processing times",
        source_url="https://flag.dol.gov/processingtimes",
        site_page=f"{SITE}/pwd-cases",
        keywords=("prevailing wage determination", "PERM", "U.S. Department of Labor", "backlog", "processing times",
                  "immigration"),
        made=(
            "These are DOL's own counts, copied as printed. They're the pwd_perm_backlog rows of our DOL processing "
            "times history (the dol-processing-times dataset), set out on their own. Each DOL date appears once, and "
            "where two of our readings share a date, the one we recorded later wins.",
            "We've read DOL's page every day since August 20, 2026. Earlier dates come from the Internet Archive's "
            "saved copies of the page, named in the source column.",
        ),
        limits=(
            "It counts PERM wage requests only, as DOL's table does.",
            "Each date lists only the receipt months DOL printed that day.",
            "It says how many requests were waiting. It doesn't say how long any one request will take.",
        ),
        licence_scope=FEDERAL_RECORDS,
    ),
    Spec(
        slug="uscis-online-decided-by-month",
        title="USCIS cases decided, by form and receipt month (sample of IOE receipt numbers)",
        summary="For each USCIS form's cases whose receipt numbers start with IOE, and each month USCIS received them, "
                "how many cases USCIS's public Case Status page shows as approved, denied, closed, withdrawn or still "
                "open. Each is given as a count and a share, and the decided and approved shares carry a 95% range. No "
                "receipt number and no single case is in this file.",
        columns=(
            Column("receipt_month", "month", "The month USCIS received the filings, YYYY-MM."),
            Column("form", "text", "The USCIS form: I-485, I-765, N-400 and so on."),
            Column("counted_in_full", "bool", "It's true where every IOE receipt number in the month's range was "
                                              "checked, so the shares are counts with no range. It's false where the "
                                              "month was sampled, so the shares are estimates."),
            Column("cases", "count", "Cases of this form the sample holds for the month. The next seven columns add up "
                                     "to it."),
            Column("approved", "count", "Cases USCIS shows as approved."),
            Column("denied", "count", "Cases USCIS shows as denied."),
            Column("withdrawn", "count", "Cases the filer withdrew."),
            Column("closed", "count", "Cases USCIS closed or ended without approving or denying them."),
            Column("revoked", "count", "Approvals USCIS later revoked."),
            Column("evidence_requested", "count", "Cases waiting on an evidence request USCIS sent."),
            Column("waiting", "count", "Cases still waiting on a decision, at any other step."),
            Column("decided_share", "share", "The share decided: everything but waiting and evidence_requested."),
            Column("decided_low", "share", "The low end of decided_share's 95% Wilson range, from the cases. In a "
                                           "month counted in full it equals the share."),
            Column("decided_high", "share", "The high end of that range."),
            Column("approved_share", "share", "The share approved."),
            Column("approved_low", "share", "The low end of approved_share's 95% range, from the sample's estimate. In "
                                            "a month counted in full it equals the share."),
            Column("approved_high", "share", "The high end of that range."),
            Column("denied_or_closed_share", "share", "The share denied, closed or revoked."),
            Column("withdrawn_share", "share", "The share withdrawn."),
            Column("open_share", "share", "The share still open: waiting, or waiting on an evidence request. With the "
                                          "approved, denied-or-closed and withdrawn shares it adds up to 1, give or "
                                          "take rounding."),
        ),
        source_name="U.S. Citizenship and Immigration Services, Case Status Online",
        source_url="https://egov.uscis.gov/",
        site_page=f"{SITE}/uscis-receipt-blocks",
        keywords=("USCIS", "case status", "processing times", "I-485", "I-765", "immigration", "green card",
                  "receipt number"),
        made=(
            "The figures are read from USCIS's public Case Status page, for receipt numbers drawn at random across each "
            "month's range. A number counts once, at the newest status seen for it. Each month's cases are then counted "
            "by form and status.",
            "A month is counted in full once every IOE receipt number in its range has been checked: its shares "
            "are then counts. Before that, a month is sampled, each share is weighted to the size of each part of the "
            "month's range, and it comes with a 95% margin.",
        ),
        limits=(
            "USCIS doesn't publish these figures. They're our reading of its Case Status page, one receipt number at a "
            "time.",
            "A decided case's page shows only the day of the decision, so its receipt month comes from the receipt "
            "numbers around it.",
            "It covers receipt numbers that start with IOE only. Those that start with a service center's letters (EAC, "
            "LIN and the rest) aren't here. An IOE number doesn't show how a case was filed: USCIS gives them to some "
            "cases filed on paper too.",
            "In a sampled month the counts are the cases checked, and the shares are weighted, so a share isn't the "
            "count divided by the cases.",
            "A month's decided share climbs as the month ages, so the newest months read low. The month the sample is "
            "dated in is still filling and is left out.",
            "USCIS doesn't decide strictly in receipt order. Field offices, interviews and evidence requests move "
            "cases at different speeds.",
            "A row with a handful of cases says little. Check the cases column before reading a share.",
        ),
        licence_scope="These figures are our own measurement of USCIS's public Case Status page, and the licence "
                      "covers them.",
    ),
)}


# ---------------------------------------------------------------------------------------------------------------------
# Facts measured from the rows.

def month_words(ym: str) -> str:
    return f"{MONTH_NAMES[int(ym[5:7]) - 1]} {ym[:4]}"


def day_words(iso: str) -> str:
    return f"{MONTH_NAMES[int(iso[5:7]) - 1]} {int(iso[8:10])}, {iso[:4]}"


def months_between(first: str, last: str) -> list[str]:
    out, y, m = [], int(first[:4]), int(first[5:7])
    while f"{y:04d}-{m:02d}" <= last:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def missing_months(held: set[str], first: str, last: str) -> list[str]:
    return [m for m in months_between(first, last) if m not in held]


def month_list(months: list[str]) -> str:
    return ", ".join(month_words(m) for m in months)


def n(x: int) -> str:
    return f"{x:,}"


def count_of(k: int, one: str, many: str) -> str:
    return f"{n(k)} {one if k == 1 else many}"


def words_list(items: list[str]) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"


def bulletin_facts(rows: list[dict]) -> Facts:
    held = {r["bulletin_month"] for r in rows}
    first, last = min(held), max(held)
    gaps = missing_months(held, first, last)
    unread = [r for r in rows if r["status"] == "unread"]
    f = Facts(f"{month_words(first)} to {month_words(last)}", first, last, f"Bulletins: {n(len(held))}")
    unexplained = sorted({r["category"] for r in rows} - EXPLAINED_CATEGORIES)
    if unexplained:
        f.column_notes["category"] = f"Other codes in this copy: {words_list(unexplained)}."
    f.column_notes["country"] = f"Values in this copy: {words_list(sorted({r['country'] for r in rows}))}."
    if gaps:
        f.notes.append(f"{count_of(len(gaps), 'month', 'months')} between the first and last bulletin are missing, "
                       f"where State's older pages don't parse or its index doesn't link them: {month_list(gaps)}.")
    if unread:
        shown = "; ".join(f"{r['as_printed']} ({month_words(r['bulletin_month'])}, {r['category']}, {r['country']})"
                          for r in unread[:5])
        f.notes.append(f"{count_of(len(unread), 'cell', 'cells')} couldn't be read as a date, C or U, and "
                       f"{'is' if len(unread) == 1 else 'are'} kept as printed with status unread: {shown}.")
    return f


def dol_facts(rows: list[dict], readings: list[dict]) -> Facts:
    days = sorted({r["as_of"] for r in rows})
    perm_months = {r["as_of"][:7] for r in rows if r["table"] in ("perm_queue", "perm_average_days")}
    gaps = missing_months(perm_months, min(perm_months), OWN_DOL_READINGS_FROM[:7])
    f = Facts(f"DOL dates {day_words(days[0])} to {day_words(days[-1])}", days[0], days[-1],
              f"Readings: {n(len(readings))}")
    if gaps:
        f.notes.append(f"Before our own readings, {count_of(len(gaps), 'month has', 'months have')} no PERM reading "
                       f"dated in {'it' if len(gaps) == 1 else 'them'}: {month_list(gaps)}. The readings from those "
                       "years are the copies the Internet Archive happened to save.")
    return f


def perm_facts(rows: list[dict], days: list[dict]) -> Facts:
    held = {r["month"] for r in rows}
    first_day, last_day = str(days[0]["date"]), str(days[-1]["date"])
    gaps = missing_months(held, rows[0]["month"], rows[-1]["month"])
    total = sum(r["decided"] for r in rows)
    other = sum(r["other"] for r in rows)
    f = Facts(f"decisions dated {day_words(first_day)} to {day_words(last_day)}", rows[0]["month"], rows[-1]["month"],
              f"Decisions: {n(total)}")
    f.notes.append(f"Decisions after {day_words(last_day)} aren't here until DOL publishes its next file.")
    shutdown = next((r for r in rows if r["month"] == "2025-10"), None)
    if shutdown:
        f.notes.append(f"October 2025 holds only {count_of(shutdown['decided'], 'decision', 'decisions')}: the federal "
                       "government was shut down from October 1 to November 12, 2025.")
    if gaps:
        f.notes.append(f"{count_of(len(gaps), 'month', 'months')} in that span "
                       f"{'has' if len(gaps) == 1 else 'have'} no decision dated in DOL's files: {month_list(gaps)}. "
                       "They're left out, never written as zero.")
    f.notes.append(f"The other column is {n(other)} in this copy." if other else
                   "The other column is zero in every month of this copy.")
    return f


def pwd_facts(rows: list[dict]) -> Facts:
    dates = sorted({r["as_of"] for r in rows})
    gaps = missing_months({d[:7] for d in dates}, dates[0][:7], dates[-1][:7])
    f = Facts(f"{day_words(dates[0])} to {day_words(dates[-1])}", dates[0], dates[-1], f"DOL dates: {n(len(dates))}")
    f.notes.append(f"The first reading in this copy that carries DOL's table is DOL's page as of {day_words(dates[0])}. "
                   "Earlier saved copies of the page in our record don't carry it.")
    if gaps:
        f.notes.append(f"{count_of(len(gaps), 'month', 'months')} in that span "
                       f"{'has' if len(gaps) == 1 else 'have'} no DOL date in this copy: {month_list(gaps)}.")
    return f


def uscis_facts(rows: list[dict], doc: dict) -> Facts:
    held = {r["receipt_month"] for r in rows}
    months = sorted(held)
    full = sorted({r["receipt_month"] for r in rows if r["counted_in_full"]})
    sampled = sorted({r["receipt_month"] for r in rows if not r["counted_in_full"]})
    skipped = sum(int(v.get("_skipped") or 0) for k, v in doc["by_month"].items() if isinstance(v, dict) and k in held)
    cases = sum(r["cases"] for r in rows)
    gaps = missing_months(held, months[0], months[-1])
    f = Facts(f"receipt months {month_words(months[0])} to {month_words(months[-1])} as the sample stood on "
              f"{day_words(str(doc['as_of']))}", months[0], months[-1], f"Cases: {n(cases)}")
    if full and sampled and sampled[-1] < full[0]:
        f.made.append(f"In this copy {count_of(len(sampled), 'month is', 'months are')} sampled, up to {month_words(sampled[-1])}, and "
                      f"{count_of(len(full), 'month is', 'months are')} counted in full, from {month_words(full[0])} on.")
    elif full and sampled:
        f.made.append(f"In this copy {len(sampled)} months are sampled and {len(full)} are counted in full; the "
                      "counted_in_full column says which.")
    else:
        f.made.append("In this copy every month is " + ("counted in full." if full else "sampled."))
    if gaps:
        f.notes.append(f"{count_of(len(gaps), 'month', 'months')} in that span "
                       f"{'holds' if len(gaps) == 1 else 'hold'} no case in the sample: {month_list(gaps)}.")
    if skipped:
        f.notes.append(f"A few cases a month have a status no group takes, and they're left out: {n(skipped)} in this "
                       "copy.")
    return f


# ---------------------------------------------------------------------------------------------------------------------
# The package's files.

def readme_text(spec: Spec, facts: Facts, rows: int, snapshot: str, lic: dict, data_files: list[str]) -> str:
    terms = site_terms()
    lines = [f"# {spec.title}", "", spec.summary, "",
             f"- Snapshot: {day_words(snapshot)}, the day this copy was read from PERM Tracker's database.",
             f"- Covers: {facts.covers}.",
             f"- {facts.size}.",
             f"- Rows: {n(rows)}.",
             f"- Licence: {lic['short']} ({lic['url']}).",
             f"- More: {OPEN_DATA_PAGE} and {spec.site_page}.",
             "", "## Files", ""]
    for name in data_files:
        what = ("the data as CSV in UTF-8, with a header row and Windows (CRLF) line ends" if name.endswith(".csv")
                else "the same data as Parquet, for tools that read typed columns")
        lines.append(f"- `{name}`: {what}.")
    lines += ["- `CITATION.cff`: how to cite this dataset, in the Citation File Format.",
              "- `SHA256SUMS`: a SHA-256 checksum for every other file here.",
              "", "## Columns", "", "| Column | What it is |", "| --- | --- |"]
    lines += [f"| `{c.name}` | {' '.join(filter(None, (c.what, facts.column_notes.get(c.name))))} |"
              for c in spec.columns]
    lines += ["", "## Where it comes from", "", f"{spec.source_name}: {spec.source_url}", "", "## How it was made", ""]
    for p in (*spec.made, *facts.made):
        lines += [p, ""]
    lines += ["## What it can't tell you", ""]
    lines += [f"- {x}" for x in (*spec.limits, *facts.notes)]
    lines += ["", "## Licence", "", f"{lic['name']} ({lic['short']}): {lic['url']}", "", spec.licence_scope, ""]
    if lic["id"] == "CC-BY-NC-4.0":
        lines += [f"These files allow more than the licence does. {terms['allowed']} {terms['ask']}", ""]
    lines += ["## How to cite", "",
              f"{CREATOR} ({snapshot[:4]}). {spec.title}, snapshot of {day_words(snapshot)} [Data set]. {OPEN_DATA_PAGE}",
              "", f"A short credit line works too: Source: {terms['credit']}. `CITATION.cff` has the same in a form "
                  "citation tools read.",
              "", "## Checking the files", "",
              "On a Mac: `shasum -a 256 -c SHA256SUMS`. On Linux: `sha256sum -c SHA256SUMS`. Every line should say OK.",
              "", "Questions: support@permtracker.app", ""]
    return "\n".join(lines)


def _yaml_str(s: str) -> str:
    return json.dumps(s, ensure_ascii=False)


def citation_cff(spec: Spec, facts: Facts, snapshot: str, lic: dict) -> str:
    abstract = f"{spec.summary} Covers {facts.covers}. {facts.size}."
    lines = ["cff-version: 1.2.0", f"message: {_yaml_str('If you use this dataset, please cite it as below.')}",
             "type: dataset", f"title: {_yaml_str(spec.title)}", f"abstract: {_yaml_str(abstract)}", "authors:",
             f"  - name: {_yaml_str(CREATOR)}", f"    website: {_yaml_str(SITE)}", f"version: {_yaml_str(snapshot)}",
             f"date-released: {_yaml_str(snapshot)}", f"license: {lic['id']}", f"url: {_yaml_str(OPEN_DATA_PAGE)}",
             "keywords:"]
    lines += [f"  - {_yaml_str(k)}" for k in spec.keywords]
    return "\n".join(lines) + "\n"


def zenodo_json(spec: Spec, facts: Facts, snapshot: str, lic: dict) -> str:
    terms = site_terms()
    paras = [spec.summary, f"Covers {facts.covers}. {facts.size}. Snapshot of {day_words(snapshot)}.",
             f"Source: {spec.source_name}, at {spec.source_url}.", spec.licence_scope,
             f"The README in this record says what each column is, how the data was made and what it can't tell you. "
             f"More at {OPEN_DATA_PAGE}."]
    esc = functools.partial(html.escape, quote=False)
    meta: dict = {
        "title": spec.title,
        "upload_type": "dataset",
        "description": "".join(f"<p>{esc(p)}</p>" for p in paras),
        "creators": [{"name": CREATOR}],
        "access_right": "open",
        "license": lic["zenodo"],
        "keywords": list(spec.keywords),
        "related_identifiers": [
            {"identifier": OPEN_DATA_PAGE, "relation": "isSupplementTo"},
            {"identifier": spec.source_url, "relation": "isDerivedFrom"},
            {"identifier": spec.site_page, "relation": "isSourceOf"},
        ],
        "version": snapshot,
        "language": "eng",
    }
    if lic["id"] == "CC-BY-NC-4.0":
        meta["notes"] = f"<p>These files allow more than the licence does. {esc(terms['allowed'])} {esc(terms['ask'])}</p>"
    return json.dumps(meta, indent=2, ensure_ascii=False) + "\n"


def sha256_of(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def parquet_bytes_written(path: pathlib.Path, spec: Spec, rows: list[dict]) -> bool:
    """The rows as Parquet, blanks as nulls, when pyarrow is installed; False when it isn't."""
    try:
        import pyarrow as pa  # noqa: PLC0415
        import pyarrow.parquet as pq  # noqa: PLC0415
    except ImportError:
        return False
    types = {"month": pa.string(), "day": pa.string(), "text": pa.string(), "source": pa.string(),
             "count": pa.int64(), "share": pa.float64(), "bool": pa.bool_()}
    schema = pa.schema([(c.name, types[c.kind]) for c in spec.columns])
    table = pa.Table.from_pylist([{k: (None if v == "" else v) for k, v in r.items()} for r in rows], schema=schema)
    pq.write_table(table, path)
    return True


def write_package(out_root: pathlib.Path, spec: Spec, rows: list[dict], facts: Facts, snapshot: str,
                  license_id: str | None = None) -> pathlib.Path:
    """Check the rows, then write the dataset's folder: data, README, CITATION.cff, .zenodo.json, SHA256SUMS."""
    if not rows:
        raise BuildRefused(f"{spec.slug}: no rows; an empty package is never written")
    guard(spec, rows)
    lic = license_info(license_id)
    folder = out_root / f"{spec.slug}-{snapshot}"
    folder.mkdir(parents=True, exist_ok=True)
    columns = tuple(c.name for c in spec.columns)
    data_files = [f"{spec.slug}-{snapshot}.csv"]
    (folder / data_files[0]).write_bytes(csv_text(columns, rows).encode("utf-8"))
    parquet = folder / f"{spec.slug}-{snapshot}.parquet"
    if parquet_bytes_written(parquet, spec, rows):
        data_files.append(parquet.name)
    elif parquet.exists():
        parquet.unlink()
    texts = {
        "README.md": readme_text(spec, facts, len(rows), snapshot, lic, data_files),
        "CITATION.cff": citation_cff(spec, facts, snapshot, lic),
        ".zenodo.json": zenodo_json(spec, facts, snapshot, lic),
    }
    for name, text in texts.items():
        (folder / name).write_bytes(text.encode("utf-8"))
    # Zenodo reads .zenodo.json for the record's page and doesn't publish it, so the files a reader gets never name it.
    listed = sorted([*data_files, *(name for name in texts if name != ".zenodo.json")])
    (folder / "SHA256SUMS").write_text("".join(f"{sha256_of(folder / f)}  {f}\n" for f in listed), encoding="utf-8")
    return folder


def build_all(sources: dict, out_root: pathlib.Path, snapshot: str, license_id: str | None = None) -> list[pathlib.Path]:
    """Every package from what the database gave: bulletins, readings, days and the sample's months record."""
    readings, days = sources["readings"], sources["days"]
    b_rows = bulletin_rows(sources["bulletins"])
    d_rows = dol_rows(readings)
    p_rows = perm_month_rows(days)
    w_rows = pwd_waiting_rows(readings)
    u_rows = uscis_month_rows(sources["uscis_months"])
    plan = (
        (SPECS["visa-bulletin-cutoffs"], b_rows, lambda: bulletin_facts(b_rows)),
        (SPECS["dol-processing-times"], d_rows, lambda: dol_facts(d_rows, readings)),
        (SPECS["perm-decisions-by-month"], p_rows, lambda: perm_facts(p_rows, days)),
        (SPECS["pwd-requests-waiting"], w_rows, lambda: pwd_facts(w_rows)),
        (SPECS["uscis-online-decided-by-month"], u_rows, lambda: uscis_facts(u_rows, sources["uscis_months"])),
    )
    for spec, rows, _ in plan:
        if not rows:
            raise BuildRefused(f"{spec.slug}: no rows; an empty package is never written")
        guard(spec, rows)
    return [write_package(out_root, spec, rows, facts(), snapshot, license_id) for spec, rows, facts in plan]


# ---------------------------------------------------------------------------------------------------------------------
# The reads: one bounded statement at a time, smallest first, each timed.

def read_sources(db) -> dict:
    from lib_db import query_rows, read_doc  # noqa: PLC0415

    def timed(what: str, fn):
        t = time.monotonic()
        got = fn()
        took = time.monotonic() - t
        print(f"[read] {what}: {took:.2f} s", flush=True)
        if not got:
            raise BuildRefused(f"{what} came back empty; a failed read is never an empty dataset")
        if took > SLOW_READ_S:
            raise BuildRefused(f"{what} took {took:.1f} s; the server is busy, so the build stops here")
        return got

    readings = [{**json.loads(j), "fetchedAt": f} for j, f in timed(
        "processing_time_readings",
        lambda: query_rows(db, "SELECT json, fetched_at FROM processing_time_readings "
                               "ORDER BY perm_as_of, pwd_as_of LIMIT 5000"))]
    parse = lambda v: json.loads(v) if v else None  # noqa: E731
    bulletins = [{"bulletinMonth": m, "finalAction": parse(fa), "datesForFiling": parse(df),
                  "familyFinalAction": parse(ffa), "familyDatesForFiling": parse(fdf)}
                 for m, fa, df, ffa, fdf in timed(
                     "visa_bulletins",
                     lambda: query_rows(db, "SELECT bulletin_month, final_action, dates_for_filing, family_final_action, "
                                            "family_dates_for_filing FROM visa_bulletins ORDER BY bulletin_month "
                                            "LIMIT 2000"))]
    days = [{"date": d, "total": t, "certified": c, "denied": n_, "withdrawn": w} for d, t, c, n_, w in timed(
        "daily_decisions (DOL's disclosure files)",
        lambda: query_rows(db, "SELECT date, total, certified, denied, withdrawn FROM daily_decisions "
                               "WHERE source = 'dol-disclosure' ORDER BY date"))]
    uscis = timed("perm_docs uscis_sample_months", lambda: read_doc(db, "uscis_sample_months"))
    if not isinstance(uscis.get("by_month"), dict) or not uscis.get("as_of"):
        raise BuildRefused("the sample's months record has no months or no day")
    return {"readings": readings, "bulletins": bulletins, "days": days, "uscis_months": uscis}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, help="The folder the packages go in, outside the repository.")
    args = ap.parse_args(argv)
    out = pathlib.Path(args.out).expanduser().resolve()
    if out == REPO or REPO in out.parents:
        print("write the packages outside the repository: they're generated data", file=sys.stderr)
        return 2
    from lib_db import Database  # noqa: PLC0415

    snapshot = today_et().isoformat()
    lic = license_info()
    print(f"snapshot {snapshot}, licence {lic['short']}", flush=True)
    try:
        sources = read_sources(Database())
        folders = build_all(sources, out, snapshot)
    except BuildRefused as e:
        print(f"refused: {e}", file=sys.stderr)
        return 1
    for folder in folders:
        sizes = ", ".join(f"{p.name} {p.stat().st_size:,} B" for p in sorted(folder.iterdir()))
        print(f"{folder}: {sizes}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
