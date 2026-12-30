#!/usr/bin/env python3
"""Load the public DOL case corpus into the database (`perm_cases`).

Only rows the Department of Labor publishes itself: case number, status, dates,
employer, state, job title, SOC, attorney, wage. DOL's disclosure files carry
no beneficiary name, so this identifies employers and law firms (public
business information) and never an individual. Nothing belonging to a user of
this product is written here; accounts and their own cases live in Convex, and
the token the web app reads this database with is read-only.

The entity key and slug rules are imported from the scripts that own them
rather than ported: a slug computed differently in the writer than in the
reader is a detail page that 404s from its own index.
"""
from __future__ import annotations

import gzip
import json
import pathlib
import re
import sys
import time
from typing import Sequence

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from entity_identity import entity_key  # noqa: E402
from lib_slugs import with_aliases  # noqa: E402
from lib_withheld import matcher_for, without_crossing_joins  # noqa: E402
from lib_load_guard import drift_findings, sanity_findings  # noqa: E402
from lib_db import (  # noqa: E402
    Database, add_missing_columns, canon, case_update, dicts_of, missing_table, query_rows, read_doc, stmt,
    write_doc,
)
from lib_slugs import with_unique_slugs  # noqa: E402

COLUMNS = [
    "case_number", "status", "received_date", "decision_date", "days",
    "fiscal_year", "employer_name", "employer_slug", "state", "job_title",
    "soc_code", "soc_title", "attorney_name", "attorney_slug", "wage",
    "naics", "worksite_city",
    "citizenship", "birth_country", "visa_class", "education", "major",
    "institution", "job_education",
    # Form 9089 Section H (scripts/lib_recruitment.py), new-form cases only.
    "recr_supervised", "job_order_start", "job_order_end", "sunday_edition", "ad_type",
    "paper1", "ad1", "paper2", "ad2", "recr_steps", "notice",
    # Form 9089 Section E, Item 1 and Section A, Items 14 and 15 (new form only, Oct 28 2026): the job's
    # wage request, the employer's headcount and the year it began.
    "pwd_number", "emp_payroll", "emp_year",
    # Form 9089 Section G Item 12 (old form Section I.e Item 26, Nov 3 2026): DOL's Y or N to
    # "a layoff in this occupation in the six months before filing".
    "layoff",
]
# The first CORE columns are the ones every load has carried since the table was made; a live table may lack the rest.
CORE = 15
EXTRA = COLUMNS[CORE:]
# An EXTRA column added to a live table is TEXT unless named here.
EXTRA_TYPES = {"emp_payroll": "INTEGER", "emp_year": "INTEGER"}
# 39 columns. SQLite 3.47 caps bound parameters at 32,766, so 500 rows is
# 19,000 - comfortably under, and large enough that the round trip dominates.
ROWS_PER_STMT = 500
STMTS_PER_REQUEST = 4
# Into the live table, a request that inserts rows or changes an indexed column holds this many. sqld gives a write five
# seconds with the lock; past that every other writer spins on the processor until it ends, and 500 rows across all 22
# indexes took longer: nothing was saved for 16 minutes and pages took 15 seconds (Dec 30 2026).
LIVE_ROWS_PER_REQUEST = 200
LIVE_PAUSE_MAX_S = 5

SCHEMA = [
    "DROP TABLE IF EXISTS perm_cases_fts",
    "DROP TABLE IF EXISTS perm_cases",
    """CREATE TABLE perm_cases (
         case_number   TEXT PRIMARY KEY,
         status        TEXT NOT NULL,
         received_date TEXT,
         decision_date TEXT,
         days          INTEGER,
         fiscal_year   TEXT,
         employer_name TEXT,
         employer_slug TEXT,
         state         TEXT,
         job_title     TEXT,
         soc_code      TEXT,
         soc_title     TEXT,
         attorney_name TEXT,
         attorney_slug TEXT,
         wage          REAL,
         naics         TEXT,
         worksite_city TEXT,
         citizenship   TEXT,
         birth_country TEXT,
         visa_class    TEXT,
         education     TEXT,
         major         TEXT,
         institution   TEXT,
         job_education TEXT,
         recr_supervised TEXT,
         job_order_start TEXT,
         job_order_end TEXT,
         sunday_edition TEXT,
         ad_type       TEXT,
         paper1        TEXT,
         ad1           TEXT,
         paper2        TEXT,
         ad2           TEXT,
         recr_steps    TEXT,
         notice        TEXT,
         pwd_number    TEXT,
         emp_payroll   INTEGER,
         emp_year      INTEGER,
         layoff        TEXT
       )""",
]

# Built after the load: indexing every row once is far cheaper than maintaining
# each index across hundreds of insert statements. SQLite serves a query from
# any prefix of a composite index, so (state, status, decision_date) also
# answers "by state" and "by state and status".
INDEXES = [
    "CREATE INDEX idx_pc_decision      ON perm_cases(decision_date)",
    # Filing-month cohorts (the getCohortDuration fallback), which would
    # otherwise scan the table.
    "CREATE INDEX idx_pc_received      ON perm_cases(received_date, days)",
    "CREATE INDEX idx_pc_status_dec    ON perm_cases(status, decision_date)",
    "CREATE INDEX idx_pc_state_dec     ON perm_cases(state, decision_date)",
    "CREATE INDEX idx_pc_state_st_dec  ON perm_cases(state, status, decision_date)",
    "CREATE INDEX idx_pc_soc_dec       ON perm_cases(soc_code, decision_date)",
    "CREATE INDEX idx_pc_soc_st_dec    ON perm_cases(soc_code, status, decision_date)",
    "CREATE INDEX idx_pc_emp_dec       ON perm_cases(employer_slug, decision_date)",
    "CREATE INDEX idx_pc_emp_st_dec    ON perm_cases(employer_slug, status, decision_date)",
    # The layoff answer counts one employer's cases by year: the index alone answers it (4.5 to 1.7 ms, Nov 8 2026).
    "CREATE INDEX idx_pc_emp_fy_layoff ON perm_cases(employer_slug, fiscal_year, layoff, decision_date)",
    # An employer's PERM applications by the year it filed them (the page's table of wage requests beside PERM
    # applications, `src/lib/db/employerStarts.ts`, INDEXED BY this name): the filing day and the case number are in
    # the index, so the count never opens a case's row. Created on production by hand on Nov 12 2026 (1.3 s).
    "CREATE INDEX idx_pc_emp_dec_recv  ON perm_cases(employer_slug, decision_date, received_date, case_number)",
    # The employer page's program ledger counts an employer's PERM cases and takes their median wage
    # (`src/lib/db/employerPrograms.ts`, INDEXED BY this name): from the index alone, as `lca_cases_emp_wage` does for
    # LCAs (ingest_flag_disclosure.py), where the employer index opened every case for its wage.
    "CREATE INDEX idx_pc_emp_wage      ON perm_cases(employer_slug, wage)",
    "CREATE INDEX idx_pc_att_dec       ON perm_cases(attorney_slug, decision_date)",
    "CREATE INDEX idx_pc_att_st_dec    ON perm_cases(attorney_slug, status, decision_date)",
    # The occupation pair is on the 6-digit group: `perm_cases` holds both
    # spellings of one occupation (dotted `15-1252.00` and bare `15-1252`), so
    # an exact `soc_code = ?` would silently drop part of it. `idx_pc_soc_dec`
    # above stays: it is on the bare column, can't serve the expression, and
    # dropping it would change other plans.
    "CREATE INDEX idx_pc_socg_dec      ON perm_cases(substr(soc_code, 1, 7), decision_date)",
    "CREATE INDEX idx_pc_socg_st_dec   ON perm_cases(substr(soc_code, 1, 7), status, decision_date)",
    # Two equalities as a seek, so a lead combined with a second filter (a firm
    # and a state, a state and an occupation) reads only the rows it returns
    # instead of walking the lead's whole slice; that is what lets every filter
    # be combined. `decision_date` is last in each so `ORDER BY decision_date
    # DESC` stays free, as it is for the single-equality indexes above.
    "CREATE INDEX idx_pc_att_state_dec ON perm_cases(attorney_slug, state, decision_date)",
    "CREATE INDEX idx_pc_att_soc_dec   ON perm_cases(attorney_slug, substr(soc_code, 1, 7), decision_date)",
    "CREATE INDEX idx_pc_state_soc_dec ON perm_cases(state, substr(soc_code, 1, 7), decision_date)",
    # A covering index for the /perm-wages band aggregation, so that GROUP BY
    # reads the index alone rather than scanning the table. `perm_cases` is
    # rebuilt quarterly, so the write cost of another index is close to nothing.
    "CREATE INDEX idx_pc_fy_wage       ON perm_cases(fiscal_year, wage)",
    # A wage request's PERM, found by the wage request's number: the wage-request
    # page's "a decided PERM names this wage request" and the nightly wage-to-PERM
    # statistics (build_pwd_links.py) both look a PERM up this way (Oct 28 2026).
    "CREATE INDEX idx_pc_pwd_number    ON perm_cases(pwd_number)",
]
# The columns a changed row pays an index write for.
INDEXED = {c for c in COLUMNS if re.search(rf"\b{c}\b", " ".join(ddl.split("(", 1)[1] for ddl in INDEXES))}


def log(msg: str) -> None:
    print(msg, flush=True)


def slug_maps(payload: dict) -> tuple[dict[str, str], dict[str, str]]:
    """entity_key(name) -> slug, for employers and law firms.

    Mirrors lib_slugs.py exactly: sort by volume descending, THEN assign
    slugs, so the busier entity keeps the clean one and a later collision
    takes the -2 suffix. Reversing those two steps silently reassigns pages.
    """
    maps: list[dict[str, str]] = []
    aliases = payload.get("keyAliases") or {}
    for (key, name_of), kind in zip((("topEmployers", lambda r: r["name"]),
                                     ("topAttorneys", lambda r: r["name"])),
                                    ("employer", "attorney")):
        rows = payload.get(key) or []
        ordered = sorted(rows, key=lambda r: -r["total"])
        out: dict[str, str] = {}
        collisions = 0
        for slug, item in with_unique_slugs(ordered, name_of):
            k = entity_key(name_of(item))
            if k in out:
                collisions += 1
                continue
            out[k] = slug
        # A case filed under a folded spelling carries that spelling's own key.
        linked = with_aliases(out, aliases.get(kind) or {})
        log(f"  {key:14s} {len(out):>6,} slugs"
            + (f"  ({collisions} merge-key collisions)" if collisions else "")
            + (f"  (+{len(linked) - len(out):,} alias keys)" if len(linked) > len(out) else ""))
        maps.append(linked)
    return maps[0], maps[1]


def rows_from(cases_path: pathlib.Path, employers, firms):
    """Stream the NDJSON into column tuples. Streamed because 374k rows held
    as dicts is a quarter of a gigabyte before anything is serialised."""
    with gzip.open(cases_path, "rt", encoding="utf-8") as src:
        for line in src:
            r = json.loads(line)
            emp = r.get("employerName") or ""
            att = r.get("attorneyName") or ""
            yield (
                r["caseNumber"], r["status"], r.get("receivedDate"),
                r.get("decisionDate"), r.get("days"), r.get("fiscalYear"),
                emp or None,
                # "" means no entity page, which is the honest state for an
                # employer below the page floor. The UI renders those as text
                # rather than a link that would 404.
                employers.get(entity_key(emp), "") if emp else "",
                r.get("state"), r.get("jobTitle"), r.get("socCode"),
                r.get("socTitle"), att or None,
                firms.get(entity_key(att), "") if att else "",
                r.get("wage"),
                r.get("naics"), r.get("worksiteCity"),
                r.get("citizenship"), r.get("birthCountry"), r.get("visaClass"),
                r.get("education"), r.get("major"), r.get("institution"),
                r.get("jobEducation"),
                r.get("recrSupervised"), r.get("jobOrderStart"), r.get("jobOrderEnd"),
                r.get("sundayEdition"), r.get("adType"), r.get("paper1"), r.get("ad1"),
                r.get("paper2"), r.get("ad2"), r.get("recrSteps"), r.get("notice"),
                r.get("pwdNumber"), r.get("empPayroll"), r.get("empYear"),
                r.get("layoff"),
            )


def canon_row(row: Sequence) -> tuple[str, ...]:
    """Every column after the key, canonicalised, so a stored row and the file's compare value by value. Interned:
    most values (a status, a state, an occupation) repeat across the table's 432,000 rows."""
    return tuple(sys.intern(canon(v)) for v in row[1:])


def stored_rows(db: Database) -> dict[str, tuple[str, ...]]:
    """case_number -> its stored columns (`canon_row`), for everything already in the table.

    A quarterly file is a superset of the last one: most rows are identical, a few thousand changed and the rest are
    new, so a load writes only the columns that moved. Read in pages: the whole table in one response is tens of
    megabytes of JSON, past the pipeline's response cap. A database with no perm_cases yet (a rebuilt one) has nothing
    stored, so the caller falls back to the full load, whose SCHEMA creates the table.
    """
    out: dict[str, tuple[str, ...]] = {}
    if not query_rows(db, "PRAGMA table_info(perm_cases)"):
        return out
    page = 20000
    after = ""
    while True:
        rows = query_rows(db, f"SELECT {','.join(COLUMNS)} FROM perm_cases "
                              "WHERE case_number > ? ORDER BY case_number LIMIT ?", [after, page])
        if not rows:
            break
        out.update((str(r[0]), canon_row(r)) for r in rows)
        after = str(rows[-1][0])
        if len(rows) < page:
            break
    return out


def main() -> int:
    artifact = pathlib.Path(sys.argv[1] if len(sys.argv) > 1
                            else sorted(pathlib.Path("/tmp/ingest-artifact").iterdir())[0])
    cases = artifact / "perm-cases.ndjson.gz"
    payload_path = artifact / "perm-payload.json"
    for p in (cases, payload_path):
        if not p.exists():
            log(f"FATAL: {p} not found"); return 1
    log(f"  artifact: {artifact}")

    db = Database()
    log(f"  target:   {db.url}")

    # Before any write: a trade-name join that crosses a withheld name is taken back (lib_withheld.py).
    try:
        payload, back = without_crossing_joins(
            json.load(open(payload_path)),
            matcher_for(lambda sql, a: dicts_of(db.execute(sql, a)), "employer", log=log))
    except ValueError as exc:
        log(f"  FATAL: refused before any write: {exc}")
        return 1
    log(f"  trade-name joins taken back: {back:,}")
    employers, firms = slug_maps(payload)

    # The load guard, before any write. The parser recorded the file's shape in
    # the artifact's meta (which columns resolved per fiscal year, blank shares,
    # the median wage, impossible values); the previous load's shape is in
    # perm_docs, so a column DOL renamed can't land as NULL under a green run.
    # `--accept-drift` overrides the drift half for a human who has read the
    # parser's log; nothing overrides impossible values.
    meta_path = pathlib.Path(str(cases) + ".meta.json")
    fingerprint = None
    if meta_path.exists():
        fingerprint = json.load(open(meta_path)).get("fingerprint")
    if fingerprint:
        baseline = read_fingerprint(db)
        findings = sanity_findings(fingerprint)
        drift = drift_findings(baseline, fingerprint)
        log(f"  guard: {int(fingerprint.get('rows') or 0):,} rows, impossible "
            f"{float(fingerprint.get('badShare') or 0):.2%}, baseline "
            f"{'present' if baseline else 'none'}, "
            + (f"{len(drift)} drift finding(s)" if drift else "no drift"))
        for finding in drift:
            log(f"    DRIFT: {finding}")
        if drift and "--accept-drift" in sys.argv:
            log("    --accept-drift: loading anyway on a human's say-so")
        elif drift:
            findings.extend(drift)
        if findings:
            log("  FATAL: refused before any write: " + "; ".join(findings))
            log("  Re-run the parser with --dump-header on the newest file, read the "
                "columns, then pass --accept-drift to this loader if DOL really changed it.")
            return 1
    else:
        log("  guard: the artifact carries no fingerprint (an older parser); loading unguarded")

    incremental = "--incremental" in sys.argv
    # The share of the stored cases that may leave the table in one load (cases DOL took out of its files).
    STALE_SHARE = 0.01
    if incremental:
        # CREATE TABLE runs only on a full load; an incremental load writes into
        # the live table, which would reject a column it has never had.
        added = add_missing_columns(db, "perm_cases", {c: EXTRA_TYPES.get(c, "TEXT") for c in EXTRA})
        if added:
            log(f"  added column(s) {added} to the live table")
        log("  incremental: reading the stored rows")
        have = stored_rows(db)
        log(f"    {len(have):,} rows already stored")
        if not have:
            log("    table is empty - falling back to a full load")
            incremental = False
    if not incremental:
        have = {}
        log("  creating schema (dropping any previous load)")
        db.script(SCHEMA)

    placeholders = "(" + ",".join("?" * len(COLUMNS)) + ")"
    insert_head = f"INSERT OR REPLACE INTO perm_cases ({','.join(COLUMNS)}) VALUES "

    rows_per_stmt, stmts_per_request = (LIVE_ROWS_PER_REQUEST, 1) if incremental else (ROWS_PER_STMT, STMTS_PER_REQUEST)
    sent = 0
    t0 = time.time()
    pending: list[dict] = []
    batch: list[tuple] = []

    def flush_stmt():
        nonlocal batch
        if not batch:
            return
        pending.append(stmt(insert_head + ",".join([placeholders] * len(batch)),
                            [v for row in batch for v in row]))
        batch = []

    def flush_request():
        nonlocal pending
        if not pending:
            return
        started = time.time()
        db.pipeline(pending + [{"type": "close"}])
        pending = []
        if incremental:
            # The other writers get as long as this one took.
            time.sleep(min(time.time() - started, LIVE_PAUSE_MAX_S))

    skipped = 0
    # Changed rows grouped by which columns differ, so a statement sets only those and SQLite rewrites only the indexes
    # that hold them: a company's new page address is five indexes, an industry code none.
    narrow: dict[tuple[int, ...], list[tuple]] = {}
    narrowed = 0

    def flush_narrow(changed: tuple[int, ...] | None = None):
        nonlocal narrowed
        for key in [changed] if changed is not None else list(narrow):
            group = narrow.pop(key, [])
            if not group:
                continue
            pending.append(case_update("perm_cases", "case_number", [COLUMNS[i] for i in key],
                                       [(r[0], *(r[i] for i in key)) for r in group]))
            narrowed += len(group)
            if len(pending) >= stmts_per_request:
                flush_request()

    seen: set[str] = set()
    for row in rows_from(cases, employers, firms):
        if incremental:
            seen.add(str(row[0]))
            stored = have.get(str(row[0]))
            if stored:
                changed = tuple(i for i, (a, b) in enumerate(zip(stored, canon_row(row)), start=1) if a != b)
                if not changed:
                    skipped += 1
                    continue
                group = narrow.setdefault(changed, [])
                group.append(row)
                if len(group) >= narrow_rows(changed):
                    flush_narrow(changed)
                continue
        batch.append(row)
        sent += 1
        if len(batch) >= rows_per_stmt:
            flush_stmt()
            if len(pending) >= stmts_per_request:
                flush_request()
                if sent % 50_000 < rows_per_stmt * stmts_per_request:
                    rate = sent / max(time.time() - t0, 0.001)
                    log(f"    {sent:>7,} rows  ({rate:,.0f}/s)")
    flush_stmt()
    flush_narrow()
    flush_request()
    log(f"  wrote {sent:,} rows in {time.time() - t0:,.0f}s"
        + (f"  ({skipped:,} unchanged, skipped; {narrowed:,} updated in the columns that changed)" if incremental else ""))

    if incremental:
        # A case DOL no longer publishes leaves the table, as a full load would leave it out: the case table and
        # every figure built from the files (risk.byWage, the wage bands) describe one population. FY2026 Q4 left
        # out 420 cases its Q3 file held (Nov 20 2026); their live status stays in perm_live_recent, which holds
        # every live case the files don't. A loss past STALE_SHARE of the table reads as a parsing fault: refuse.
        stale = [c for c in have if c not in seen]
        if stale:
            if len(stale) > max(1, int(len(have) * STALE_SHARE)):
                log(f"  FATAL: {len(stale):,} stored cases are missing from DOL's files, past {STALE_SHARE:.0%} of the "
                    f"table; nothing removed (e.g. {', '.join(stale[:5])})")
                return 1
            for i in range(0, len(stale), LIVE_ROWS_PER_REQUEST):
                part = stale[i:i + LIVE_ROWS_PER_REQUEST]
                db.execute(f"DELETE FROM perm_cases WHERE case_number IN ({','.join('?' * len(part))})", part)  # nosemgrep
            log(f"  removed {len(stale):,} cases DOL's newest files no longer publish (e.g. {', '.join(stale[:3])})")
        # The indexes already exist and were maintained by the writes above.
        # Rebuilding them would undo the entire point of the incremental path.
        got = int(db.scalar("SELECT count(*) FROM perm_cases") or 0)
        log(f"  VERIFY count(*) = {got:,}  (DOL's files hold {len(seen):,})")
        if got != len(seen):
            log("  FATAL: the table and DOL's files disagree after the load"); return 1
        write_fingerprint(db, fingerprint)
        return 0

    log("  building indexes")
    ti = time.time()
    for ddl in INDEXES:
        db.execute(ddl)
    log(f"  {len(INDEXES)} indexes in {time.time() - ti:,.0f}s")

    # Verify against the table, never against the counter that wrote it: a
    # loader that reports its own intent is not a verification.
    got = int(db.scalar("SELECT count(*) FROM perm_cases") or 0)
    log(f"  VERIFY count(*) = {got:,}  (streamed {sent:,})")
    if got != sent:
        log("  FATAL: row count disagrees with what was streamed"); return 1
    write_fingerprint(db, fingerprint)
    return 0


# Rows per narrow UPDATE. A row costs two parameters per column it sets plus one
# in the IN list (51 with all twenty-five), so 200 rows is 10,200 parameters,
# under SQLite's 32,766. Fewer columns take more rows, up to NARROW_ROWS_MAX: each
# CASE is a scan of its arms, so a statement's work grows with the square of its rows.
NARROW_ROWS = 200
NARROW_PARAMS = 10_200
NARROW_ROWS_MAX = 1000


def narrow_rows(changed: tuple[int, ...]) -> int:
    """How many rows one UPDATE of these columns (positions in COLUMNS) may hold."""
    if any(COLUMNS[i] in INDEXED for i in changed):
        return LIVE_ROWS_PER_REQUEST
    return max(NARROW_ROWS, min(NARROW_ROWS_MAX, NARROW_PARAMS // (2 * len(changed) + 1)))


FINGERPRINT_KEY = "perm_cases_fingerprint"


def read_fingerprint(db) -> dict | None:
    try:
        return read_doc(db, FINGERPRINT_KEY)
    except Exception as exc:  # noqa: BLE001 - a database that has never had perm_docs
        if not missing_table(exc):
            raise
        return None


def write_fingerprint(db, fingerprint: dict | None) -> None:
    """Recorded only after VERIFY passed: a refused or failed load must not
    become the baseline the next load is judged against."""
    if not fingerprint:
        return
    db.execute("CREATE TABLE IF NOT EXISTS perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    write_doc(db, FINGERPRINT_KEY, fingerprint)
    log("  guard: fingerprint recorded as the baseline for the next load")


if __name__ == "__main__":
    sys.exit(main())
