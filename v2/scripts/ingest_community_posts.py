"""Load people's own case reports from Reddit, Telegram, WhatsApp and Facebook posts into `community_post_reports`.

Two steps, so nothing but each case's dates and the merge's own few fields (its category, office, country and
status) ever leaves the machine the posts were read on:

    # where the posts were read:
    python3 scripts/ingest_community_posts.py prepare --reddit rows.json --out records.json
    python3 scripts/ingest_community_posts.py prepare --hand-read hand-read.json --out records.json
    # on the server:
    python3 scripts/ingest_community_posts.py load records.json
    # what people's posts say of their own asylum cases, for the asylum totals alone (scripts/lib_asylum_posts.py):
    python3 scripts/ingest_community_posts.py load-asylum asylum.json

`prepare` keeps each post's dates and category, and links one person's posts by a salted hash (read_salt), so no one
can be traced back from it. Text, quotes, notes, links and chat names are dropped. Posts in chats and threads
(Telegram, WhatsApp and Reddit) are read outside this repository into the same records (post_key and _record below),
which `load` checks like any other.

Facebook groups are read by hand only. No script here or anywhere else reads Facebook (Meta's terms bar automated
reading): posts from public groups are typed into a private file (--hand-read: {"meta": {"source": "facebook"},
"rows": [{"source_id", "author_hash", "posted", and the record's own fields, named as lib_reported_cases.FIELDS}]}).
Each row keeps only those fields, salted like the rest; the group's name, the notes and anything else typed beside
them are dropped. An office is written as its code or its name, and a name no office answers to refuses the file, as
does a repeated post.

A support group's shared timeline sheet, saved as a PDF when the group shares it, comes in the same way under its own
source (--sheet-pdf, read by scripts/lib_forms_sheet.py: one person's forms one per row, a record per person, numbered
in the sheet's order). Only each form's dates, the case's category and the office leave the PDF.

    python3 scripts/ingest_community_posts.py prepare --sheet-pdf sheet.pdf --source tampa-whatsapp-sheet \
        --office Tampa --as-of 2026-12-10 --out records.json [--forms forms.json]

Since Dec 14 2026 the WhatsApp reader (outside this repository) finds such a sheet among the PDFs its groups post, every
hour, and loads each new version the same way under the sheet's one source: the Tampa group's keeps
tampa-whatsapp-sheet, and any other is SHEET_PREFIX and a salted code, never the group's name or the sheet's title.

`load` replaces that source's rows, refusing a file that lost more than half of them, and
scripts/build_reported_cases.py merges them with every other source at its next run.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

import lib_asylum_posts as asylum_posts
import lib_protection_posts as protection_posts
import lib_offices as offices
import lib_post_dates as post_dates
import lib_posts as posts
import lib_reported_cases as rc
import lib_reported_summary as summary

TABLE = "community_post_reports"
KEEP_SHARE = 0.5
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MONTH = re.compile(r"^\d{4}-\d{2}$")
CATEGORIES = {"eb1": "EB-1", "eb2": "EB-2", "eb2-niw": "EB-2 NIW", "eb3": "EB-3", "family": "Family"}
# `shows` is 0 on a report that only counts (a post about one form shared on its own).
COLUMNS = ("source", "key", "person", "as_of", "shows", *rc.FIELDS, *rc.POST_FORM_FIELDS, *rc.LIST_FIELDS)
SALT_FILE = Path.home() / ".config" / "permtracker" / "community-salt"


def _date(v) -> str | None:
    """A day or a month as the merge reads them; a year alone, or anything else, is no date."""
    v = (v or "").strip() if isinstance(v, str) else None
    return v if v and (DAY.match(v) or MONTH.match(v)) else None


def _et_day(utc: str | None) -> str | None:
    if not utc:
        return None
    from zoneinfo import ZoneInfo
    t = dt.datetime.fromisoformat(utc.replace("Z", "+00:00"))
    return t.astimezone(ZoneInfo("America/New_York")).date().isoformat()


def person_link(author_hash: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{author_hash}".encode()).hexdigest()[:16]


def reddit_record(row: dict, salt: str) -> dict:
    """One San Fernando Valley post or comment, as the Reddit reader writes it, as a merge record."""
    approved = _date(row.get("approval_date"))
    return {
        "source": "reddit", "key": str(row["source_id"]), "person": person_link(str(row["author_hash"]), salt),
        "as_of": _et_day(row.get("created_utc")), "office": "SFV",
        "category": CATEGORIES.get((row.get("category") or "").strip().lower()),
        "priority_date": _date(row.get("priority_date")), "i485_receipt": _date(row.get("receipt_date")),
        "biometrics": _date(row.get("biometrics_date")), "ead": _date(row.get("ead_ap_date")),
        "transfer": _date(row.get("transfer_to_sfv_date")),
        "i485_decided": approved, "i485_decision": "approved" if approved else None,
    }


# The places chat posts are read from, each by its own reader outside this repository, which salts each sender before a
# post reaches a record. A Reddit item's id is already unique across Reddit, and is the key the posts read by hand use,
# so one post is never in the list twice. Discord's come from green card servers' channels, a few times a day.
POST_SOURCES = ("telegram", "reddit", "whatsapp", "discord")


def post_key(source: str, chat: str, row_id) -> str:
    return str(row_id) if source == "reddit" else f"{chat}:{row_id}"


# The steps an I-485 takes at a field office, or on its way there.
ADJUSTMENT_STEPS = frozenset({"i485_receipt", "biometrics", "transfer", "interview_scheduled", "interview",
                              "i485_decided", "ead", "ap", "card_made", "card", "i485_noid_issued"})


def _places(rec: dict, fields: dict, text: str | None) -> None:
    """What the post's own words say about where the case is: its I-140's service center, its country of
    chargeability and the consulate it goes to, each only beside a step it belongs to."""
    if any(f.startswith("i140_") for f in fields):
        center = offices.center_in_post(text)
        if center:
            rec["center"] = center
    if fields.keys() & {"priority_date", "i140_receipt", "i140_decided", "i485_receipt", "i485_decided"}:
        country = offices.chargeability_in_post(text)
        if country:
            rec["chargeability"] = country
    if fields.keys() & {*post_dates.CONSULAR_STEPS, "i129f_filed", "i129f_approved"} and "post" not in rec:
        consulate = offices.consulate_in_post(text)
        if consulate:
            rec["post"] = consulate


def _record(chat: str, row: dict, posted: dt.date, spec: dict, fields: dict, source: str = "telegram") -> dict:
    # A step a reader kept with an empty date ("") says nothing: the merge refused the whole post over it ("perm_audit
    # must be YYYY-MM-DD or YYYY-MM, got ''", Dec 20 2026).
    fields = {k: v for k, v in fields.items() if v != ""}
    rec = {"source": source, "key": post_key(source, chat, row["id"]), "as_of": posted.isoformat()}
    if row.get("sender"):
        rec["person"] = str(row["sender"])
    if post_dates.about_asylum(row.get("text") or ""):
        return rec  # no green card case's days: `load` leaves a record that says nothing out
    rec.update(fields)
    if spec.get("post"):
        # A consulate's own chat (an embassy's WhatsApp group) names its post: the slug the consulate pages use.
        rec["post"] = spec["post"]
    if spec.get("office"):
        rec["office"] = spec["office"]
    elif (ADJUSTMENT_STEPS & fields.keys() or any(u.get("form") == "I-485" for u in fields.get("updates") or [])) \
            and "office" not in fields:
        # A post in a general chat that names the one field office its case is at ("transferred to Santa Ana FO")
        # counts toward that office. Only for an I-485 step: the office has nothing to do with PERM or the I-140.
        code = offices.office_in_post(row.get("text"))
        if code:
            rec["office"] = code
    _places(rec, fields, row.get("text"))
    # The case's basis from the post's own words, never another petition it mentions: a marriage or family case is
    # "Family" (the employment-based figures leave it out), an EB case whose spouse joined it stays employment-based,
    # and a post naming a family petition and an employment one as its own is counted in neither group.
    category, unclear = post_dates.post_basis(row.get("text") or "", rec.pop("category", None))
    if category:
        rec["category"] = category
    if category == "Family":
        line = rc.family_line_in_words(post_dates.without_other_cases(row.get("text") or ""))
        if line:
            rec["family_line"] = line
    if unclear:
        rec["basis"] = "unclear"
    if rc.STEP_NOTES_OPEN:
        rec.update(post_dates.step_notes(row.get("text") or ""))
    rc.check_record(rec)
    return rec


def prepare(rows: list[dict], salt: str) -> tuple[list[dict], dict]:
    if not salt:
        raise ValueError("no salt: read_salt found none")
    out: dict[str, dict] = {}
    repeated = 0
    for r in rows:
        if not r.get("author_hash"):
            raise ValueError(f"row {r.get('source_id')!r} has no author link")
        rec = {k: v for k, v in reddit_record(r, salt).items() if v is not None}
        rc.check_record(rec)
        if rec["key"] in out:
            repeated += 1
            continue
        out[rec["key"]] = rec
    return list(out.values()), {"rows": len(rows), "records": len(out), "repeated_ids": repeated}


# The sources typed in by hand, never read by a script (the module's docstring says why). Each loads only when there's
# something to load, so its freshness row has no maximum age (FRESHNESS below).
HAND_SOURCES = ("facebook",)
# The categories the figures read (lib_reported_summary.CATEGORY_LABELS): a typed category is one of these, or a key
# of CATEGORIES, which says it the way the readers do ("eb3").
KNOWN_CATEGORIES = frozenset(summary.CATEGORY_LABELS)


def _hand_category(v: str, key: str) -> str:
    if v in KNOWN_CATEGORIES:
        return v
    mapped = CATEGORIES.get(v.lower())
    if mapped:
        return mapped
    raise ValueError(f"post {key!r}: category {v!r} is none the merge knows "
                     f"({', '.join(sorted(KNOWN_CATEGORIES))}, or {', '.join(CATEGORIES)})")


def _hand_office(v: str, key: str) -> str:
    """A code stays, a name is its code (lib_offices), and a name no office answers to is refused, never guessed.
    A journey ("NBC then San Jose") is refused too: lib_offices reads its last leg it knows, so a misspelt last leg
    would quietly become the one before it."""
    if len([leg for leg in offices.JOURNEY.split(v) if leg.strip()]) > 1:
        raise ValueError(f"post {key!r}: {v!r} names more than one office; write the one the case is at")
    code = offices.office_code(v)
    if not code:
        raise ValueError(f"post {key!r}: no office is called {v!r}; write its code (src/lib/uscisOffices.json)")
    return code


# A typed row reaches the merge only as dates and words from these closed lists, so nothing typed beside them (a
# name, a firm, a phone number) can reach a page. The consulate steps are refused until the consulate pages name
# Facebook groups among their sources (consular-posts and consular-posts/[post] say "community sheets").
HAND_STATUSES = ("H-1B", "H-4", "L-1", "L-2", "F-1", "F-1 OPT", "F-1 STEM OPT", "J-1", "J-2", "O-1", "TN", "E-2",
                 "E-3", "H-1B1", "B-2", "Parole", "TPS", "Asylum pending", "None")
HAND_REFUSED = ("priority_note", "post", "nvc_complete", "consular_scheduled", "consular_interview", "visa_issued",
                "consular_outcome", "consular_admin_processing", "consular_documents_sent", "passport_returned", "us_entry",
                "hold_reason")


def _hand_country(v: str, key: str) -> str:
    """Rest of world and the four countries with their own line stay as the merge reads them; any other country with a
    US visa post is its printed name (scripts/data/consular_posts.json); anything else is refused."""
    if v.lower() in summary.COUNTRY_LABELS:
        return v
    name = posts.known_countries().get(v.lower())
    if not name:
        raise ValueError(f"post {key!r}: {v!r} isn't a country the site lists; write just the country")
    return name


def _hand_status(v: str, key: str) -> str:
    for s in HAND_STATUSES:
        if s.lower() == v.lower():
            return s
    raise ValueError(f"post {key!r}: status {v!r} isn't one of {HAND_STATUSES}")


def hand_record(row: dict, source: str, salt: str) -> dict:
    """One post typed in by hand as a merge record: its id, its author's salted link, the day it was posted, and the
    record's own fields (lib_reported_cases.FIELDS). Every other key (the group's name, the notes, anything typed
    beside them) is dropped here, so no text leaves the machine it was typed on."""
    key = str(row.get("source_id") or "").strip()
    if not key:
        raise ValueError(f"a {source} row has no source_id")
    if not str(row.get("author_hash") or "").strip():
        raise ValueError(f"post {key!r} has no author link")
    posted = row.get("posted")
    if not (isinstance(posted, str) and DAY.match(posted)):
        raise ValueError(f"post {key!r}: posted must be YYYY-MM-DD, got {posted!r}")
    dt.date.fromisoformat(posted)  # a 31st of February raises
    # The post's own id is salted like its author, so no page's HTML carries a way back to the post.
    rec = {"source": source, "key": person_link(f"post:{key}", salt),
           "person": person_link(str(row["author_hash"]).strip(), salt), "as_of": posted}
    for f in rc.FIELDS:
        v = row.get(f)
        if isinstance(v, str):
            v = v.strip()
        if v is None or v == "":
            continue
        if f in HAND_REFUSED:
            raise ValueError(f"post {key!r}: {f} isn't taken from a post typed in by hand")
        if f == "office":
            v = _hand_office(v, key)
        elif f == "category":
            v = _hand_category(v, key)
        elif f == "chargeability":
            v = _hand_country(v, key)
        elif f == "nonimmigrant_status":
            v = _hand_status(v, key)
        elif f == "center":
            if v.lower() not in offices.CENTERS:
                raise ValueError(f"post {key!r}: no I-140 service center is called {v!r}")
            v = offices.CENTERS[v.lower()]
        elif f == "visa_available" and v not in (True, False):
            raise ValueError(f"post {key!r}: visa_available must be true or false, got {v!r}")
        rec[f] = v
    try:
        rc.check_record(rec)
    except ValueError as e:
        raise ValueError(f"post {key!r}: {e}") from None
    return rec


def prepare_hand_read(doc: dict, salt: str) -> tuple[list[dict], dict]:
    """Every row of a file typed in by hand, as records; the whole file is refused on one row the merge can't read."""
    source = (doc.get("meta") or {}).get("source") if isinstance(doc, dict) else None
    if source not in HAND_SOURCES:
        raise ValueError(f"meta.source must be one of {HAND_SOURCES} (sources typed in by hand), got {source!r}")
    if not salt:
        raise ValueError("no salt: read_salt found none")
    rows = doc.get("rows") or []
    out: dict[str, dict] = {}
    left_behind = 0
    for r in rows:
        rec = hand_record(r, source, salt)
        if rec["key"] in out:
            raise ValueError(f"post {str(r.get('source_id')).strip()!r} is typed in twice")
        out[rec["key"]] = rec
        left_behind += sum(1 for k, v in r.items()
                           if k not in rc.FIELDS and k not in ("source_id", "author_hash", "posted") and v not in (None, ""))
    records = list(out.values())
    return records, {"source": source, "rows": len(rows), "records": len(records), "left_behind": left_behind,
                     "stages": stage_counts(records)}


# The form each date belongs to, for the counts prepare prints: how many records carry a step of each.
STAGES = (("H-1B", ("h1b_filed", "h1b_decided", "lca_certified")),
          ("wage and PERM", ("pwd_filed", "pwd_issued", "perm_filed", "perm_audit", "perm_decided")),
          ("I-140", ("i140_receipt", "i140_rfe_issued", "i140_rfe_answered", "i140_noid_issued", "i140_decided")),
          ("I-485", ("i485_receipt", "biometrics", "ead", "ap", "i485_rfe_issued", "i485_noid_issued", "transfer",
                     "interview_scheduled", "interview", "i485_decided", "card_made", "card")),
          ("consulate", ("nvc_complete", "consular_scheduled", "consular_interview", "visa_issued")))


def stage_counts(records: list[dict]) -> dict[str, int]:
    return {name: sum(1 for r in records if any(r.get(f) for f in fields)) for name, fields in STAGES}


def sheet_args(source: str, office: str, as_of: str) -> tuple[str, str, str]:
    """A saved sheet's source name, office code and day, or ValueError. A source another reader or our own forms own is
    refused: loading would replace that source's rows, and the sheet's people could never join their own posts there,
    since two rows of one source are two people (lib_reported_cases rule 2)."""
    if not rc.SOURCE_RE.match(source or "") or source in rc.SOURCE_RANK or source in POST_SOURCES + HAND_SOURCES:
        raise ValueError(f"--source {source!r}: a sheet needs its own source name (lowercase words and hyphens), "
                         f"never one of {sorted(rc.SOURCE_RANK)}")
    code = _hand_office(office or "", "--office")
    if not (isinstance(as_of, str) and DAY.match(as_of)):
        raise ValueError(f"--as-of must be YYYY-MM-DD, got {as_of!r}")
    dt.date.fromisoformat(as_of)
    return source, code, as_of


def read_salt() -> str:
    salt = os.environ.get("COMMUNITY_SALT", "").strip()
    if not salt and SALT_FILE.exists():
        salt = SALT_FILE.read_text().strip()
    return salt


def ensure_table(db, table: str = TABLE, columns: tuple[str, ...] = COLUMNS) -> None:
    from lib_db import add_missing_columns
    cols = ", ".join(f"{c} TEXT" for c in columns if c not in ("source", "key"))
    # Table and column names are constants of this module or lib_asylum_posts, never input.
    db.execute(f"CREATE TABLE IF NOT EXISTS {table} (source TEXT NOT NULL, key TEXT NOT NULL, {cols}, "  # nosemgrep
               "fetched_at INTEGER NOT NULL, PRIMARY KEY (source, key))")
    add_missing_columns(db, table, {c: "TEXT" for c in columns if c not in ("source", "key")})


def load(db, records: list[dict], force: bool = False) -> int:
    """Store the green card reports (`replace`), without a record that says nothing of a case; how many were stored."""
    said = (*rc.FIELDS, *rc.OTHER_FORM_DATES, *rc.LIST_FIELDS)
    kept = [r for r in records if any(r.get(f) not in (None, []) for f in said)]
    # A list is stored as its JSON text, the same text for the same updates, so an unchanged row isn't written again.
    rows = [{**r, **{k: json.dumps(rc.union_updates(r[k]), separators=(",", ":"), sort_keys=True)
                     for k in rc.LIST_FIELDS if r.get(k)}} for r in kept]
    return replace(db, TABLE, COLUMNS, rows, force)


def load_asylum(db, records: list[dict], force: bool = False) -> int:
    """Store what people's posts say of their own asylum cases, in a table of their own (lib_asylum_posts), once the Privacy
    Policy's sentence is live; how many were stored."""
    if not asylum_posts.OPEN:
        raise RuntimeError("asylum posts are closed (lib_asylum_posts.OPEN): nothing was stored")
    for r in records:
        asylum_posts.check(r)
    ensure_table(db, asylum_posts.TABLE, asylum_posts.COLUMNS)
    return replace(db, asylum_posts.TABLE, asylum_posts.COLUMNS, records, force)


def load_protection(db, records: list[dict], force: bool = False) -> int:
    """Store what people's posts say of their own TPS or DACA cases, in a table of their own (lib_protection_posts), for
    totals alone; how many were stored."""
    if not protection_posts.OPEN:
        raise RuntimeError("TPS and DACA posts are closed (lib_protection_posts.OPEN): nothing was stored")
    for r in records:
        protection_posts.check(r)
    ensure_table(db, protection_posts.TABLE, protection_posts.COLUMNS)
    return replace(db, protection_posts.TABLE, protection_posts.COLUMNS, records, force)


READ_PAGE = 5_000


def replace(db, table: str, columns: tuple[str, ...], records: list[dict], force: bool = False) -> int:
    """Make each source's rows these, writing only what differs, refusing a source that lost more than half its stored
    rows. Two records of one key are one row, the later."""
    from lib_db import query_rows
    from lib_reference import sync_rows
    cols = ["source", "key", *(c for c in columns if c not in ("source", "key"))]
    for source in sorted({r["source"] for r in records}):
        mine = {r["key"]: r for r in records if r["source"] == source}
        stored = int(query_rows(db, f"SELECT count(*) FROM {table} WHERE source = ?", [source])[0][0] or 0)  # nosemgrep
        if stored and len(mine) < stored * KEEP_SHARE and not force:
            raise RuntimeError(f"{source}: {len(mine)} records against {stored} stored, more than half gone")
        sync_rows(db, table, ("source", "key"), cols, [[r.get(c) for c in cols] for r in mine.values()],
                  scope_sql="source = ?", scope_args=(source,), read_page=READ_PAGE, stamp_col="fetched_at")
    return len(records)


# Each source's freshness row: where it's read, how often it loads, and the days after which a missing load is a stopped
# job. Telegram loads every hour, so a day without one means that job stopped, and Reddit once a
# day, so two days without one does. A source typed in by hand loads only when there are posts to add, so it has no
# maximum age and never raises a staleness alarm (lib_db.stamp_freshness).
FRESHNESS = {
    "telegram": ("https://t.me", "hourly", 1),
    "reddit": ("https://www.reddit.com", "daily", 2),
    "facebook": ("https://www.facebook.com/groups", "by hand", None),
    "whatsapp": ("https://www.whatsapp.com", "by hand", None),
    # Read a few times a day, so two days without a load means its reader stopped.
    "discord": ("https://discord.com", "a few times a day", 2),
    # A Tampa WhatsApp group's shared sheet, loaded each time the group posts a new version of it (prepare --sheet-pdf).
    "tampa-whatsapp-sheet": ("https://www.whatsapp.com", "when the group shares it", None),
}
# Any other group's shared sheet, found and loaded the same way: a new version comes only when someone updates the
# sheet, so a quiet month is never a stopped job.
SHEET_PREFIX = "whatsapp-sheet-"
SHARED_SHEET = ("https://www.whatsapp.com", "when the group shares it", None)


def stamp_sources(db, records: list[dict], stamp) -> list[str]:
    """Stamp each loaded source's freshness row; the sources, sorted."""
    sources = sorted({r["source"] for r in records})
    for s in sources:
        where, cadence, max_age = FRESHNESS.get(s) or (SHARED_SHEET if s.startswith(SHEET_PREFIX) else (s, "daily", 2))
        stamp(db, f"community-posts-{s}", source=where, cadence=cadence,
              note=f"{sum(r['source'] == s for r in records):,} reports", max_age_days=max_age)
    return sources


def store_apart(db, records: list[dict], force: bool, started: float, cmd: str, loader, noun: str) -> int:
    """A load kept in its own table, with its own run on record, so its failure never hides behind the green card posts'."""
    from lib_db import record_run
    run = f"ingest_community_posts.py {cmd}"
    try:
        n = loader(db, records, force)
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {str(e)[:300]}"
        print(f"::error::{msg}", flush=True)
        record_run(db, run, status="failed", rows_written=None, note=msg, started_at=started)
        return 1
    record_run(db, run, status="ok", rows_written=n, note=f"{n:,} people's {noun} cases", started_at=started)
    print(f"{n:,} people's {noun} cases stored")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("prepare")
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--reddit", help="the Reddit reader's rows (JSON with a 'rows' list)")
    src.add_argument("--hand-read", help="a private file of posts typed in by hand (Facebook groups): "
                     "{'meta': {'source': ...}, 'rows': [...]}")
    src.add_argument("--sheet-pdf", help="a group's shared timeline sheet saved as a PDF, one person's forms one per "
                     "row (scripts/lib_forms_sheet.py); needs --source, --office and --as-of")
    p.add_argument("--source", help="--sheet-pdf: the sheet's own source name")
    p.add_argument("--office", help="--sheet-pdf: the field office its cases are at, by code or name")
    p.add_argument("--as-of", help="--sheet-pdf: the day the sheet was saved, YYYY-MM-DD")
    p.add_argument("--forms", help="--sheet-pdf: also write each person's forms and dates here (private)")
    p.add_argument("--out", required=True)
    for name in ("load", "load-asylum", "load-protection"):
        l_ = sub.add_parser(name)
        l_.add_argument("records")
        l_.add_argument("--force", action="store_true")
    a = ap.parse_args()
    if a.cmd == "prepare" and a.sheet_pdf:
        import lib_forms_sheet
        from collections import Counter
        try:
            source, office, as_of = sheet_args(a.source, a.office, a.as_of)
            records, reports, counts = lib_forms_sheet.read_sheet(a.sheet_pdf, source=source, office=office, as_of=as_of)
            for r in records:
                rc.check_record(r)
        except ValueError as e:
            # The message names a column, an argument or a value the merge can't read, never a cell's words.
            print(f"::error::{a.sheet_pdf} refused: {e}", flush=True)
            return 1
        for path, body in ((a.out, records), (a.forms, reports)):
            if path:
                Path(path).write_text(json.dumps(body, indent=1))
                os.chmod(path, 0o600)
        left = Counter(r["left_out"] for r in reports if r["left_out"])
        kinds = Counter(r.get("category") or r.get("basis") for r in reports if not r["left_out"])
        dropped = Counter(d["why"] for r in reports for d in r["dropped"])
        unread = sum(len(r["unread"]) for r in reports)
        stages = ", ".join(f"{name} {n:,}" for name, n in stage_counts(records).items())
        print(f"{counts['rows']:,} rows on {counts['table_pages']} of {counts['pages']} pages; {counts['people']:,} people, "
              f"{counts['records']:,} records in {a.out}; left out: {dict(left) or 'none'}; by basis: {dict(kinds)}; "
              f"records with each form's steps: {stages}; dates left out: {dict(dropped) or 'none'}; "
              f"cells with a date no rule reads: {unread}")
        return 0
    if a.cmd == "prepare" and a.hand_read:
        try:
            rows, counts = prepare_hand_read(json.load(open(a.hand_read, encoding="utf-8")), read_salt())
        except ValueError as e:
            # The message names the post and the value the merge can't read, never the post's own words.
            print(f"::error::{a.hand_read} refused: {e}", flush=True)
            return 1
        Path(a.out).write_text(json.dumps(rows))
        os.chmod(a.out, 0o600)
        stages = ", ".join(f"{name} {n:,}" for name, n in counts["stages"].items())
        print(f"{counts['records']:,} {counts['source']} records from {counts['rows']:,} rows typed in by hand in {a.out}; "
              f"records with each form's steps: {stages}; {counts['left_behind']:,} other values (group, notes) left behind")
        return 0
    if a.cmd == "prepare":
        doc = json.load(open(a.reddit, encoding="utf-8"))
        rows, counts = prepare(doc["rows"] if isinstance(doc, dict) else doc, read_salt())
        Path(a.out).write_text(json.dumps(rows))
        os.chmod(a.out, 0o600)
        print(f"{counts['records']:,} records from {counts['rows']:,} rows ({counts['repeated_ids']} repeated ids) in {a.out}")
        return 0
    started = time.time()
    from lib_db import Database, record_run, stamp_freshness
    db = Database()
    records = json.load(open(a.records, encoding="utf-8"))
    if a.cmd == "load-asylum":
        return store_apart(db, records, a.force, started, a.cmd, load_asylum, "asylum")
    if a.cmd == "load-protection":
        return store_apart(db, records, a.force, started, a.cmd, load_protection, "TPS and DACA")
    for r in records:
        rc.check_record(r)
    try:
        ensure_table(db)
        n = load(db, records, force=a.force)
        sources = stamp_sources(db, records, stamp=stamp_freshness)
        record_run(db, "ingest_community_posts.py", status="ok", rows_written=n,
                   note=f"{n:,} reports from {', '.join(sources)}" if n else "the file held no reports",
                   started_at=started)
        print(f"{n:,} reports loaded")
        return 0
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {str(e)[:300]}"
        print(f"::error::{msg}", flush=True)
        record_run(db, "ingest_community_posts.py", status="failed", rows_written=None, note=msg, started_at=started)
        return 1


if __name__ == "__main__":
    sys.exit(main())
