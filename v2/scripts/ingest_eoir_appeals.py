#!/usr/bin/env python3
"""Appeals to the Board of Immigration Appeals, from EOIR's monthly case file: perm_docs['eoir_appeals'], and the
counts the master search reads, eoir_appeal_counts.

WHAT IT IS. The Board of Immigration Appeals (BIA) hears appeals of immigration judges' decisions, and of USCIS's
denials of family visa petitions. EOIR's monthly case zip (ingest_eoir_courts.py says where it's found and how it's
read by Range requests, never saved) holds every appeal in one table, tblAppeal.csv: about 1.6 million rows, 37 MB
zipped, read whole in seconds. This script works out how many wait, how many are filed and decided each fiscal year,
how long a decision takes and how appeals end, by kind of appeal, by who filed and by custody. Totals only: no person,
case or appeal is kept.

THE COUNTS. Every appeal in the file, all years, counted by each combination of DIMENSIONS: the fiscal years it was filed
and decided in, its kind, who filed it, custody, the outcome as sorted here, EOIR's own words for the decision, and the
nationality as EOIR names it. 199,854 rows and 16 MB from the Dec 1 2026 file. As with the courts' decisions, a count is
given however small and carries no share. Each month's table is written beside the live one, read back, then swapped in.

HOW LONG IT TAKES, AND THE NUMBER THAT MISLEADS. The median of the appeals the Board decided in a year describes only
the decided ones, and most appeals filed lately are still waiting. So the share decided within 90, 180 and 365 days
(`within`) is worked out over the appeals FILED in the last 12 months, each one still waiting counted as waiting for as
long as it has been followed (Kaplan-Meier). `year_before` is the plain share decided within a year of the appeals
filed in the 12 months before those, every one of them followed a whole year. `decided_days` holds the quartiles of the
year's decided appeals, for a reader who wants them, and never stands alone.

THE RULES.
- An appeal is waiting when it has no decision date (datBIADecision). Fiscal years run October to September.
- A row decided before it was filed, or with no filing date, is left out of every time and kept in the counts.
- Custody is strCustody: D detained; N never detained and R released count as not detained; blank as neither.
- Who filed is strFiledBy: A the person, I the government (DHS), P the petitioner of a visa petition, else other.
- A median, a quartile or a share over fewer than MIN_CELL appeals isn't printed, and a share within N days needs
  MIN_CELL appeals still followed at nine tenths of N.
- The kinds (KINDS) and the outcomes (OUTCOME_CODES) are checked against the zip's own lookup tables at every run: a
  code whose meaning changed stops it, and codes these lists don't know count as "other", stopping it past
  UNMAPPED_MAX_SHARE.

THE CHECK. EOIR publishes appeals filed and completed by fiscal year (PUBLISHED). Our counts for the last five full
years must each be within LIMIT_PCT of EOIR's, or nothing is written. Its pending count is compared and stored but not
gated: by the rule above ours for Sep 30 2026 is 5.5% under EOIR's and further under in earlier years, and EOIR
doesn't say how it counts them, so waiting is never drawn year by year.

Usage:
    python3 scripts/ingest_eoir_appeals.py             # read the file and store the figures
    python3 scripts/ingest_eoir_appeals.py --dry-run   # work them out and print, write nothing
    python3 scripts/ingest_eoir_appeals.py --force     # load even when the file is unchanged
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_eoir_courts import (COUNT_ROWS_PER_STMT, COUNT_STMTS_PER_REQUEST, MAX_AGE_DAYS, PAGE, HttpRanges, RangeFile, Refusal, day, folder_date,  # noqa: E402
                                newest_fy, norm, table, zip_url)
from lib_db import (Database, insert_stmts, query_rows, read_doc, record_run, run_stmts, stamp_freshness,  # noqa: E402
                    write_doc)
from lib_gov_data import fetch, log  # noqa: E402

SCRIPT = "ingest_eoir_appeals.py"
DATASET = "eoir-appeals"
DOC = "eoir_appeals"

TABLES = {
    "appeals": "tblAppeal.csv",
    "types": "tbllookupAppealType.csv",
    "decisions": "tblLookupBIADecision.csv",
    "filed_by": "tblLookupFiledBy.csv",
    "custody": "tblLookupCustodyStatus.csv",
    "nationalities": "tblLookupNationality.csv",
}
COLUMNS = ["strAppealType", "datAppealFiled", "strFiledBy", "datBIADecision", "strBIADecision", "strCustody", "strNat"]
COUNTS_TABLE = "eoir_appeal_counts"
DIMENSIONS = ("fy_filed", "fy_decided", "kind", "filed_by", "custody", "outcome", "decision", "nationality")
MIN_ROWS = 1_000_000      # the Dec 1 2026 file: 1,620,470
YEARS = 10
QUARTERS = 16             # full calendar quarters of filings, each with its share decided so far
MIN_CELL = 10
WITHIN = (90, 180, 365)
WINDOW = 365
UNMAPPED_MAX_SHARE = 0.01
MAX_DOC_BYTES = 200_000

# (strAppealType, lower case) -> (kind, EOIR's description in tbllookupAppealType), as read Dec 23 2026.
KINDS: dict[str, tuple[str, str]] = {
    "case appeal": ("removal", "Case Appeal"),
    "bond appeal": ("bond", "Bond Appeal"),
    "zero bond appeal": ("bond", "Zero Bond Appeal"),
    "appeal of ij mtr": ("judge_motion", "Appeal of IJ MTR"),
    "mtr bia": ("board_motion", "MTR BIA"),
    "dd visa": ("visa_petition", "DD Visa"),
    "interlocutory appeal": ("interlocutory", "Interlocutory Appeal"),
    "circuit court remand": ("circuit_remand", "Circuit Court Remand"),
}
KIND_KEYS = ("removal", "bond", "judge_motion", "board_motion", "visa_petition", "interlocutory", "circuit_remand",
             "other")
KNOWN_OTHER_TYPES = frozenset({"amsa appeal", "bond mtr rec", "bond mtr rei", "bond mtr reo", "cdr", "dd 212", "dd bond",
                               "dd fines", "rc appeal", "sc appeal"})

# strBIADecision -> (outcome, EOIR's description in tblLookupBIADecision), as read Dec 23 2026.
#   dismissed  the Board looked at the appeal and the decision under it stands
#   summary    turned away without a review: late, waived, no reason or brief given, or a fee unpaid
#   remanded   sent back for a new decision
#   returned   sent back only to complete the record or a background check
#   sustained  the appeal, or the motion, was granted without sending it back
#   denied     a motion denied
#   ended      the case was terminated or closed
OUTCOME_CODES: dict[str, tuple[str, str]] = {
    "DIS": ("dismissed", "Dismiss Appeal/Affirm IJ's Decision"),
    "D30": ("dismissed", "Dismissed (Grant V/D 30 days)"),
    "DVD": ("dismissed", "Dismissed (Voluntary Departure Granted)"),
    "SAF": ("dismissed", "Summary Affirmance"),
    "SAV": ("dismissed", "SUMMARY AFFIRMANCE/VD"),
    "SDG": ("summary", "Summary Dismissal (G) untimely or waived appeal"),
    "SED": ("summary", "Summary Dismissal (e) no brief"),
    "SUD": ("summary", "Summarily Dismiss"),
    "SDA": ("summary", "Summarily Dismiss - Annual Asylum Fee (AAF)"),
    "DBR": ("summary", "Summary Dismissal Discretionary Board Review"),
    "REM": ("remanded", "Remand"),
    "ACR": ("returned", "ROP Returned to Court to correct deficiency"),
    "BCR": ("returned", "Background Check Remand"),
    "SUS": ("sustained", "Sustain"),
    "GNR": ("sustained", "Grant with no Remand"),
    "DEN": ("denied", "Denied"),
    "WDL": ("withdrawn", "Withdrawal of Appeal"),
    "WPD": ("withdrawn", "Withdrawal-DHS PD"),
    "TER": ("ended", "Termination"),
    "TPD": ("ended", "Terminate-DHS PD"),
    "ADM": ("ended", "Administratively Closed"),
    "APD": ("ended", "Administratively Closed-DHS PD"),
    "NJU": ("other", "Lacks Jurisdiction -  BIA"),
}
OUTCOME_KEYS = ("dismissed", "summary", "remanded", "returned", "sustained", "denied", "withdrawn", "ended", "other")
FILED_BY = {"A": ("person", "Alien"), "I": ("government", "DHS"), "P": ("petitioner", "Petitioner")}
CUSTODY = {"D": ("detained", "Detained"), "N": ("not_detained", "Never Detained"), "R": ("not_detained", "Released")}

# EOIR's Adjudication Statistics, "All Appeals Filed, Completed, and Pending", data generated October 22, 2026
# (https://www.justice.gov/eoir/media/1344986/dl?inline, read Dec 23 2026).
PUBLISHED: dict = {
    "source": "EOIR Adjudication Statistics, data generated October 22, 2026",
    "url": "https://www.justice.gov/eoir/media/1344986/dl?inline",
    "years": {
        2022: {"filed": 38_901, "decided": 31_763, "pending": 118_122},
        2023: {"filed": 50_867, "decided": 35_882, "pending": 133_167},
        2024: {"filed": 50_432, "decided": 44_785, "pending": 138_817},
        2025: {"filed": 99_594, "decided": 35_362, "pending": 202_819},
        2026: {"filed": 169_538, "decided": 46_374, "pending": 325_774},
    },
}
GATED = ("filed", "decided")
LIMIT_PCT = 5.0


# ── The file ────────────────────────────────────────────────────────────────
def locate(zf: zipfile.ZipFile) -> tuple[str, dict[str, str]]:
    """The zip's folder and each needed member's path, found by file name in any folder."""
    by_name = {name.rsplit("/", 1)[-1].lower(): name for name in zf.namelist()}
    missing = [file for file in TABLES.values() if file.lower() not in by_name]
    if missing:
        raise Refusal(f"{', '.join(missing)} isn't in EOIR's zip")
    paths = {key: by_name[file.lower()] for key, file in TABLES.items()}
    return paths["appeals"].split("/", 1)[0], paths


def check_codes(zf: zipfile.ZipFile, paths: dict[str, str], counts: Counter) -> None:
    """Every code this script sorts by still means what it meant, in EOIR's own lookups, or the run stops."""
    want = {
        "types": ("strApplCode", "strApplDescription", {k: d for k, (_, d) in KINDS.items()}),
        "decisions": ("strCode", "strDescription", {k.lower(): d for k, (_, d) in OUTCOME_CODES.items()}),
        "filed_by": ("strCode", "strDescription", {k.lower(): d for k, (_, d) in FILED_BY.items()}),
        "custody": ("strCode", "strDescription", {k.lower(): d for k, (_, d) in CUSTODY.items()}),
    }
    for key, (code_col, name_col, meanings) in want.items():
        rows = {code.strip().lower(): name for code, name in table(zf, paths[key], [code_col, name_col], counts)}
        for code, meaning in meanings.items():
            if code not in rows:
                raise Refusal(f"{TABLES[key]} no longer lists the code {code.upper()} ({meaning})")
            if norm(rows[code]) != norm(meaning):
                raise Refusal(f"{TABLES[key]}: {code.upper()} was {meaning!r} and now reads {rows[code]!r}")


# ── The counting ────────────────────────────────────────────────────────────
def within(spans: list[tuple[int, bool]], days: tuple[int, ...] = WITHIN) -> dict[str, float | None]:
    """The share decided within each number of days, Kaplan-Meier: `spans` holds, for each appeal, the days it was
    followed and whether it was decided on the last of them. An appeal still waiting counts as waiting that long."""
    ends: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    for span, decided in spans:
        ends[span][0] += 1
        ends[span][1] += decided
    out: dict[str, float | None] = {}
    at_risk, waiting = len(spans), 1.0
    order = sorted(ends)
    followed = {n: sum(1 for span, _ in spans if span >= 0.9 * n) for n in days}
    i = 0
    for n in sorted(days):
        while i < len(order) and order[i] <= n:
            left, decided = ends[order[i]]
            waiting *= 1 - decided / at_risk
            at_risk -= left
            i += 1
        out[str(n)] = round(1 - waiting, 4) if followed[n] >= MIN_CELL else None
    return out


def quartiles(spans: list[int]) -> dict | None:
    if len(spans) < MIN_CELL:
        return None
    s = sorted(spans)
    at = lambda q: s[min(len(s) - 1, int(q * len(s)))]  # noqa: E731
    return {"n": len(s), "p25": at(0.25), "median": at(0.5), "p75": at(0.75)}


class Group:
    """One set of appeals (a kind, or a kind split by custody or filer), added up as the rows stream."""

    def __init__(self, years: list[int]) -> None:
        self.waiting = 0
        self.filed = dict.fromkeys(years, 0)
        self.decided = dict.fromkeys(years, 0)
        self.spans: list[tuple[int, bool]] = []      # filed in the last 12 months: days followed, decided or not
        self.before = [0, 0]                         # filed in the 12 months before: how many, decided within a year
        self.took: list[int] = []                    # the newest fiscal year's decided appeals, in days
        self.outcomes = Counter()                    # the newest fiscal year's

    def shown(self, fy: int) -> dict:
        filed, in_year = self.before
        return {
            "waiting": self.waiting,
            "filed_12m": len(self.spans),
            "within": within(self.spans),
            "year_before": {"filed": filed, "within_year": round(in_year / filed, 4)} if filed >= MIN_CELL else None,
            "decided_days": quartiles(self.took),
            "filed_fy": self.filed[fy],
            "decided_fy": self.decided[fy],
            "outcomes": {k: self.outcomes[k] for k in OUTCOME_KEYS if self.outcomes[k]},
        }


def quarter(ordinal: int) -> str:
    d = dt.date.fromordinal(ordinal)
    return f"{d.year}-Q{(d.month - 1) // 3 + 1}"


def full_quarters(as_of: str) -> list[str]:
    """The last QUARTERS calendar quarters that ended before the file's date, oldest first."""
    d = dt.date.fromisoformat(as_of)
    y, q = d.year, (d.month - 1) // 3 + 1
    out = []
    for _ in range(QUARTERS):
        y, q = (y - 1, 4) if q == 1 else (y, q - 1)
        out.append(f"{y}-Q{q}")
    return out[::-1]


def count(rows: Iterable[tuple], as_of: str) -> dict:
    """The document's figures from tblAppeal's rows (COLUMNS, in order)."""
    fy = newest_fy(as_of)
    years = list(range(fy - YEARS + 1, fy + 1))
    end = dt.date.fromisoformat(as_of).toordinal()
    start = end - WINDOW
    groups: dict[tuple[str, str], Group] = defaultdict(lambda: Group(years))
    quarters = {q: {"filed": 0, "decided": 0, "detained": [0, 0], "not_detained": [0, 0]} for q in full_quarters(as_of)}
    waiting_since: Counter = Counter()
    pending_end = dict.fromkeys(years, 0)
    year_ends = {y: dt.date(y, 9, 30).toordinal() for y in years}
    skipped: Counter = Counter()
    unmapped: Counter = Counter()
    cube: Counter = Counter()
    total = decided_rows = 0
    for kind_raw, filed_raw, by_raw, decided_raw, code, custody_raw, nat in rows:
        total += 1
        raw_type = kind_raw.strip().lower()
        kind = KINDS[raw_type][0] if raw_type in KINDS else "other"
        if raw_type not in KINDS and raw_type not in KNOWN_OTHER_TYPES:
            unmapped[f"kind {kind_raw.strip() or 'blank'}"] += 1
        filed, decided = day(filed_raw), day(decided_raw)
        by = FILED_BY.get(by_raw.strip().upper(), ("other", ""))[0]
        custody = CUSTODY.get(custody_raw.strip().upper(), ("unknown", ""))[0]
        # The file is a snapshot of the day it's dated: a later day in it is an entry error.
        if (filed and filed[0] > end) or (decided and decided[0] > end):
            skipped["dated after the file"] += 1
            continue
        took = decided[0] - filed[0] if filed and decided else None
        timed = filed is not None and (took is None or took >= 0)
        if not timed:
            skipped["no filing day" if filed is None else "decided before it was filed"] += 1
        if decided:
            decided_rows += 1
            outcome = OUTCOME_CODES.get(code.strip().upper(), ("other", ""))[0]
            if decided[1] == fy and code.strip().upper() not in OUTCOME_CODES:
                unmapped[f"decision {code.strip() or 'blank'}"] += 1
        # Codes here; named_counts() gives a decision and a nationality EOIR's words.
        cube[(filed[1] if filed else None, decided[1] if decided else None, kind, by, custody,
              outcome if decided else "waiting", code.strip().upper() if decided else "", nat.strip().upper())] += 1
        for key in ((kind, "all"), (kind, custody), (kind, by), (kind, f"{by}:{custody}"), ("all", "all")):
            g = groups[key]
            if filed and filed[1] in g.filed:
                g.filed[filed[1]] += 1
            if decided is None:
                g.waiting += 1
            elif decided[1] in g.decided:
                g.decided[decided[1]] += 1
                if decided[1] == fy:
                    g.outcomes[outcome] += 1
                    if timed and took is not None:
                        g.took.append(took)
            if timed and filed is not None:
                if filed[0] >= start:
                    g.spans.append((took if took is not None else end - filed[0], took is not None))
                elif filed[0] >= start - WINDOW:
                    g.before[0] += 1
                    g.before[1] += took is not None and took <= WINDOW
        if filed:
            for y, last in year_ends.items():
                pending_end[y] += filed[0] <= last and (decided is None or decided[0] > last)
        if kind == "removal" and filed:
            if decided is None:
                waiting_since[filed[1]] += 1
            q = quarters.get(quarter(filed[0]))
            if q:
                done = decided is not None
                q["filed"] += 1
                q["decided"] += done
                if custody in ("detained", "not_detained"):
                    q[custody][0] += 1
                    q[custody][1] += done
    if decided_rows and sum(unmapped.values()) > UNMAPPED_MAX_SHARE * groups[("all", "all")].decided[fy]:
        raise Refusal(f"codes this script doesn't know cover {sum(unmapped.values()):,} appeals: {dict(unmapped.most_common(8))}")

    def split(kind: str, keys: tuple[str, ...]) -> dict:
        return {k: groups[(kind, k)].shown(fy) for k in keys if (kind, k) in groups}

    kinds = {k: groups[(k, "all")].shown(fy) for k in KIND_KEYS if (k, "all") in groups}
    removal = {
        "custody": split("removal", ("detained", "not_detained")),
        "by": split("removal", ("person", "government")),
        "by_custody": split("removal", ("person:detained", "person:not_detained", "government:detained",
                                        "government:not_detained")),
        "quarters": [{"quarter": q, "filed": v["filed"], "decided": v["decided"],
                      "detained": {"filed": v["detained"][0], "decided": v["detained"][1]},
                      "not_detained": {"filed": v["not_detained"][0], "decided": v["not_detained"][1]}}
                     for q, v in quarters.items()],
        "waiting_since": [{"fy": y, "n": n} for y, n in sorted(waiting_since.items())],
    }
    bond_by = split("bond", ("person", "government"))
    everything, cases = groups[("all", "all")], groups[("removal", "all")]
    series = [{"fy": y, "filed": everything.filed[y], "decided": everything.decided[y], "removal_filed": cases.filed[y],
               "removal_decided": cases.decided[y]} for y in years]
    return {"fy": fy, "waiting": everything.waiting, "kinds": kinds, "removal": removal, "bond_by": bond_by,
            "series": series, "pending_end": pending_end, "rows": total, "skipped": dict(sorted(skipped.items())),
            "unmapped": dict(unmapped.most_common()), "cube": cube}


def named_counts(cube: Counter, decisions: dict[str, str], nationalities: dict[str, str]) -> Counter:
    """The counts with each decision and nationality in EOIR's words: a code its lookup doesn't name says so, and a
    blank is None. Two codes of one name are one row."""
    def word(code: str, names: dict[str, str]) -> str | None:
        return (names.get(code) or f"Code {code}") if code else None

    out: Counter = Counter()
    for (*head, decision, nat), n in cube.items():
        out[(*head, word(decision, decisions), word(nat, nationalities))] += n
    return out


def store_counts(db, cube: Counter) -> int:
    """The counts written beside the live table, read back (rows and appeals), then swapped in with one transaction: a
    reader sees last month's or this month's, never a mix. No index: the search's reads are over the whole table."""
    nxt = f"{COUNTS_TABLE}_next"
    db.script([f"DROP TABLE IF EXISTS {nxt}",
               f"CREATE TABLE {nxt} (fy_filed INTEGER, fy_decided INTEGER, kind TEXT NOT NULL, filed_by TEXT NOT NULL, "
               "custody TEXT NOT NULL, outcome TEXT NOT NULL, decision TEXT, nationality TEXT, appeals INTEGER NOT NULL)"])
    run_stmts(db, insert_stmts(nxt, [*DIMENSIONS, "appeals"], [(*k, n) for k, n in cube.items()],
                               per_stmt=COUNT_ROWS_PER_STMT), per_request=COUNT_STMTS_PER_REQUEST, one_commit=True)
    back = [int(v) for v in query_rows(db, f"SELECT COUNT(*), COALESCE(SUM(appeals), 0) FROM {nxt}")[0]]
    if back != [len(cube), sum(cube.values())]:
        raise Refusal(f"{nxt} read back {back}, not {len(cube):,} rows of {sum(cube.values()):,} appeals")
    db.script(["BEGIN", f"DROP TABLE IF EXISTS {COUNTS_TABLE}", f"ALTER TABLE {nxt} RENAME TO {COUNTS_TABLE}", "COMMIT"])
    return len(cube)


def reconcile(figures: dict, published: dict) -> tuple[dict, list[str]]:
    """Our counts for the last five published years beside EOIR's, and what stops the write."""
    ours = {s["fy"]: s for s in figures["series"]}
    years = sorted(published["years"])[-5:]
    if len(years) < 5:
        return {}, ["EOIR's published table holds fewer than five years"]
    checks, problems = [], []
    for y in years:
        if y not in ours:
            problems.append(f"EOIR's published year FY{y} is outside the series; add the newer years to PUBLISHED")
            continue
        row: dict = {"fy": y}
        for key, eoir in published["years"][y].items():
            got = figures["pending_end"][y] if key == "pending" else ours[y][key]
            diff = round(100 * (got - eoir) / eoir, 1)
            row[key] = {"ours": got, "eoir": eoir, "diff_pct": diff}
            if key in GATED and abs(got - eoir) > LIMIT_PCT / 100 * eoir:
                problems.append(f"FY{y} {key} {got:,} against EOIR's {eoir:,} ({diff:+.1f}%, over {LIMIT_PCT:.0f}%)")
        checks.append(row)
    return {"source": published["source"], "url": published["url"], "limit_pct": LIMIT_PCT, "years": checks}, problems


def load(zf: zipfile.ZipFile, paths: dict[str, str], *, as_of: str, source: dict,
         published: dict) -> tuple[dict, Counter, list[str]]:
    counts: Counter = Counter()
    check_codes(zf, paths, counts)
    figures = count(table(zf, paths["appeals"], COLUMNS, counts), as_of)
    if figures["rows"] < MIN_ROWS:
        raise Refusal(f"{figures['rows']:,} appeals, under {MIN_ROWS:,}: a cut-off file")
    checks, problems = reconcile(figures, published)
    del figures["pending_end"]
    named = [{code.strip().upper(): " ".join(name.split()) for code, name in table(zf, paths[key], cols, counts)}
             for key, cols in (("decisions", ["strCode", "strDescription"]), ("nationalities", ["NAT_CODE", "NAT_NAME"]))]
    cube = named_counts(figures.pop("cube"), *named)
    checks.update(rows=figures.pop("rows"), skipped=figures.pop("skipped"), unmapped=figures.pop("unmapped"))
    doc = {"as_of": as_of, "source": source, **figures, "checks": checks}
    size = len(json.dumps(doc, separators=(",", ":")))
    if size > MAX_DOC_BYTES:
        problems.append(f"the figures come to {size:,} bytes, over {MAX_DOC_BYTES:,}")
    return doc, cube, problems


# ── The run ─────────────────────────────────────────────────────────────────
def unchanged(db, as_of: str, source: dict) -> bool:
    if not query_rows(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [COUNTS_TABLE]):
        return False
    stored = read_doc(db, DOC) or {}
    was = stored.get("source") or {}
    return (stored.get("as_of") == as_of and was.get("bytes") == source["bytes"]
            and was.get("last_modified") == source["last_modified"])


def report(doc: dict) -> None:
    fy = doc["fy"]
    log(f"BIA appeals as of {doc['as_of']}: {doc['waiting']:,} waiting")
    for name, g in [*doc["kinds"].items(), *doc["removal"]["custody"].items(), *doc["removal"]["by"].items()]:
        log(f"  {name:15s} waiting {g['waiting']:>7,}  FY{fy} filed {g['filed_fy']:>7,} decided {g['decided_fy']:>6,}  "
            f"within {g['within']}  year before {g['year_before']}  decided days {g['decided_days']}  {g['outcomes']}")
    log("  removal, decided so far by quarter filed: "
        + ", ".join(f"{q['quarter']} {q['decided']}/{q['filed']}" for q in doc["removal"]["quarters"]))
    for row in doc["checks"].get("years", []):
        log(f"  check {row}")
    log(f"  skipped {doc['checks']['skipped']}; unmapped {doc['checks']['unmapped']}; "
        f"{len(json.dumps(doc, separators=(',', ':'))):,} bytes")


def run(rf: RangeFile, *, url: str, db, published: dict = PUBLISHED, force: bool = False, dry_run: bool = False,
        started: float | None = None) -> int:
    """Read the file behind `rf` and store its figures in `db` (nothing on a dry run). Returns the exit code."""
    started = time.time() if started is None else started
    writes = db is not None and not dry_run
    try:
        zf = zipfile.ZipFile(rf)
        folder, paths = locate(zf)
        as_of = folder_date(folder)
        source = {"page": PAGE, "url": url, "bytes": rf.size, "last_modified": rf.last_modified, "folder": folder}
        if writes and not force and unchanged(db, as_of, source):
            note, rows = f"EOIR's file ({folder}) is unchanged since the last load", 0
        else:
            doc, cube, problems = load(zf, paths, as_of=as_of, source=source, published=published)
            report(doc)
            log(f"  {COUNTS_TABLE}: {len(cube):,} rows of {sum(cube.values()):,} appeals")
            if problems:
                raise Refusal("; ".join(problems))
            if not writes:
                return 0
            # The counts first: a failure there leaves the table and the figures as last month's.
            store_counts(db, cube)
            write_doc(db, DOC, doc)
            back = read_doc(db, DOC) or {}
            if back.get("as_of") != as_of or back.get("waiting") != doc["waiting"]:
                raise Refusal("the stored figures didn't read back")
            rows = doc["checks"]["rows"]
            note = (f"{folder}: {rows:,} appeals read, {doc['waiting']:,} waiting, {len(cube):,} count rows; "
                    f"{rf.fetched / 1e6:,.0f} MB in {rf.requests} requests")
        stamp_freshness(db, DATASET, as_of=as_of, source=PAGE, cadence="Monthly", note=note, max_age_days=MAX_AGE_DAYS)
        if not record_run(db, SCRIPT, status="ok", rows_written=1 if rows else 0, note=note, started_at=started):
            log("the run row couldn't be written")
            return 1
        log(note)
        return 0
    except Refusal as exc:
        log(f"REFUSED: {exc}")
        if writes:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="work the figures out and print them; write nothing")
    ap.add_argument("--force", action="store_true", help="load even when the file is unchanged")
    args = ap.parse_args(argv)
    started = time.time()
    db = None if args.dry_run else Database()
    try:
        url = zip_url(fetch(PAGE).decode("utf-8", errors="replace"))
        log(f"EOIR Case Data: {url}")
        rf = RangeFile(HttpRanges(url, referer=PAGE))
        return run(rf, url=url, db=db, force=args.force, dry_run=args.dry_run, started=started)
    except Exception as exc:  # noqa: BLE001 - recorded, then raised
        if db is not None:
            record_run(db, SCRIPT, status="failed", note=f"{type(exc).__name__}: {exc}"[:300], started_at=started)
        raise


if __name__ == "__main__":
    sys.exit(main())
