#!/usr/bin/env python3
"""Immigration court figures, court by court, from EOIR's monthly case file: perm_docs['eoir_courts'].

WHAT IT IS. The Justice Department's Executive Office for Immigration Review (EOIR) runs the immigration courts. Each
month it posts its whole case database as one public-domain zip ("EOIR Case Data", about 4.6 GB, 19 tables and about
80 lookup tables), linked from its FOIA Library page. This loader works out, for the nation and for each court (EOIR's
"base city"): cases pending, cases received and decided in each of the last ten fiscal years, how long decisions took,
how they ended, how often people had a representative, and asylum applications decided and granted. Those are totals
only. The decision counts, the judges' figures and the case rows come out of the same read, each kept apart (THE
DECISION COUNTS, THE CASE ROWS, WHAT IS NEVER KEPT).

DISCOVERED, NEVER BUILT. The zip's address is read from the FOIA Library page (https://www.justice.gov/eoir/foia-library-0,
"EOIR Case Data"), and the data's date from the folder inside it ("EOIR Case Data 2026-1101" is Nov 1 2026). When the
page lists more than one month's file, the one it labels with the newest month ("(November 2026)") is read. When the page
comes back with no file on it at all (justice.gov answered 200 with an empty body on Dec 27 2026), the address it gave at
the last load is read instead: that rebuilds what's missing here, and when nothing is, the run fails, since a newer file
can't be seen.
fileshare.eoir.justice.gov's robots.txt lets every user agent read it and turns away named AI crawlers; this reads it
as the other loaders do (lib_gov_data.headers_for), after asking robots.txt.

HOW IT'S READ, WITHOUT THE DISK. The server has about 28 GB free and the file unzips to 23 GB, so nothing is saved:
RangeFile is a seekable view of the remote file made of HTTP Range requests (8 MB at a time, one at a time, retried
with backoff), so Python's zipfile reads the directory from the file's end and then streams only the three tables and
eight lookups this needs (about 1.2 GB of the 4.6), row by row. EOIR's ".csv" files are tab-separated with CRLF line
ends, and a NUL byte in a cell means empty (read Dec 6 2026). Memory stays bounded: counts are kept as they stream, and
the per-case state is a few arrays indexed by EOIR's own integer ids (about 17 million each, 4 bytes or less a slot),
never the rows. A file unchanged since the last load (same folder, size and date) is read no further than its
directory.

WHAT EACH FIGURE MEANS. Field numbers are the code key's (EOIR's "EOIR Case Data Code Key", May 2019); code meanings
are read from the zip's own lookup tables at every run, since the key predates codes EOIR uses now.
- A proceeding's court is BASE_CITY_CODE (key 54, "the immigration court having jurisdiction"); EOIR updates it in
  place when a proceeding is transferred, and a change of venue ends the proceeding and opens a new one at the new
  court (OTHER_COMP "C", key 68).
- A proceeding started on INPUT_DATE (key 53, "the date the proceeding was received by the court"), or OSC_DATE (key
  52, the charging document) when that is blank, and ended on COMP_DATE (key 71). It was decided when it carries a
  DEC_CODE (key 65, "the decision of the immigration judge"); OTHER_COMP (key 68: change of venue, transfer,
  administrative closing) ends a proceeding without a decision.
- Pending: distinct cases (IDNCASE) with a proceeding that has no completion date, no decision and no other
  completion, among removal, deportation, exclusion, asylum-only and withholding-only cases (CASE_TYPE RMV, DEP, EXC,
  AOC, WHO, key 79), the five EOIR's own pending count covers (its footnote 1). An administratively closed case isn't
  pending until a new proceeding puts it back on the calendar. At the file date for every court; at each fiscal year's
  end (Sep 30) for the national series, by the same rule against the dates.
- How long the pending cases have waited: each pending case of a court by the whole years from its first proceeding's
  start (as for the median days, so a transferred case keeps its whole wait) to the file's date, in WAIT_BANDS. A case
  with no start date is left out, so the bands can add up to a few less than the pending count.
- Received: each case once, in the fiscal year and at the court of its first proceeding of those five kinds (EOIR's
  "initial receipts", footnote 2).
- Completed: proceedings decided in the fiscal year, of every case type: EOIR's "total completions" are initial plus
  subsequent case completions (footnote 3) and its own decision tables count credible and reasonable fear reviews.
- Median days: for decisions of the five kinds in the newest full fiscal year, from the case's first proceeding to the
  decision, so a case that changed venue keeps its whole wait.
- Outcomes: decisions in removal, deportation and exclusion cases (RMV, DEP, EXC), the cases EOIR's own outcome table
  covers, sorted by OUTCOME_CODES below. "protection" is a removal order with withholding of removal or protection
  under the Convention Against Torture granted (RMV E, G, Z), which EOIR's table lists apart from removal. In absentia:
  removal orders with ABSENTIA "Y" (key 72), as a share of those decisions.
- Represented share: the newest fiscal year's decisions in those three kinds, leaving out in absentia orders,
  terminations and dismissals (EOIR's own measure, "Current Representation Rates"), where the person had a court-level
  representative (tbl_RepsAssigned STRATTYLEVEL "COURT", STRATTYTYPE "ALIEN", keys 254-255) whose EOIR-28 (E_28_DATE,
  key 262) was filed on or before the decision. EOIR counts a representative who hasn't filed an EOIR-28 as none.
- Asylum: applications for asylum (tbl_Court_Appln APPL_CODE "ASYL", key 151) on proceedings decided in the newest
  full fiscal year (the table has no decision date of its own), decided when APPL_DEC (key 153) is a grant or a
  denial; withdrawn, abandoned and not adjudicated applications aren't decisions.
  A judge's are counted the same way for every year of the series, by the judge and the year of the proceeding's
  decision: granted; denied where the same decision gave other relief or protection ("other_relief"); denied.
- The series and the courts cover the ten fiscal years ending with the newest full one (FY2026 for a file dated Nov 1
  2026). A median or share over fewer than MIN_CELL cases isn't printed; the counts are.

THE DECISION COUNTS (Dec 14 2026, the owner's go to open the court data whole, counts first). Every decision of every
case type in the ten years, counted by each combination of DIMENSIONS: the fiscal year it was decided in, the court,
the judge (IJ_CODE), the outcome (OUTCOME_CODES for removal, deportation and exclusion cases; NO_OUTCOME for a case
type EOIR's outcome table doesn't sort, such as a credible fear review), in absentia (ABSENTIA "Y"), represented (the
representation rule above, held for every decision: an EOIR-28 on file by the decision's day), custody (CUSTODY:
detained, released, never detained), the case type (CASE_TYPE) and the person's nationality (NAT). Stored in
COUNTS_TABLE, one row a combination, beside smaller copies summed over the judge, the nationality or both (ROLLUPS),
with each code's name from the zip's own lookups in NAMES_TABLE. Each month's tables are written beside the live ones
and swapped in with one transaction. The counts add up to the series year by year (count_check), or the run fails.

THE CASE ROWS (Dec 27 2026), on their exact days. Where DATABASE_COURTS_LOCAL_PATH names a file, the same read also
writes one row for each of those decisions and each pending case into it (lib_eoir_cases.py says what a row holds, what
it never does, and how the file is checked against these counts and swapped in). A row's "received" is the day its own
court received the proceeding (key 53, or 52), its "hearing" the proceeding's HEARING_DATE: the next hearing when it's
still ahead, else the last. Its "decision" is EOIR's own description of the DEC_CODE. No row ends without a decision: a
proceeding closed or moved by OTHER_COMP is neither decided nor pending. With no such setting nothing about a single
case is written anywhere.

WHAT IS NEVER KEPT. No person, no A-number, no language, no representative, and no case or proceeding id leaves this
script: ids index the arrays and are dropped. Judges (Dec 8 2026,
the owner's go for judge pages on Dec 7) are kept apart from the courts' figures, in JUDGES_DOC: EOIR's code and name
for each judge, whether EOIR lists the judge as active, the court the judge decided most in, and the judge's
newest-year decisions and outcomes. Never the judge's street, city or phone from tblLookupJudge.

THE CHECK. EOIR publishes its own national totals (Adjudication Statistics); PUBLISHED holds FY2026's. Our pending at
that year's end and its completions must each be within LIMIT_PCT of EOIR's, or a definition is wrong and the run
fails, writing nothing. The other figures are compared and printed in the doc's `checks`. A decision code the map
doesn't know is counted as "other" and named there; past UNMAPPED_MAX_SHARE of decisions the run fails, and a mapped
code whose meaning changed in EOIR's own table fails it before the big tables are read.

Usage:
    python3 scripts/ingest_eoir_courts.py                                  # read the file and store the figures
    python3 scripts/ingest_eoir_courts.py --dry-run                        # work them out and print, write nothing
    python3 scripts/ingest_eoir_courts.py --dry-run --max-rows 200000      # a capped look at the live file
    python3 scripts/ingest_eoir_courts.py --force                          # load even when the file is unchanged
    DATABASE_COURTS_LOCAL_PATH=/path/courts.db python3 scripts/ingest_eoir_courts.py   # and write the case rows there
"""
from __future__ import annotations

import argparse
import bisect
import datetime as dt
import http.client
import io
import json
import operator
import os
import re
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from array import array
from collections import Counter
from pathlib import Path
from typing import Callable, Iterator

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lib_eoir_cases  # noqa: E402
import lib_local_db  # noqa: E402
from lib_db import (Database, insert_stmts, query_rows, read_doc, record_run, run_stmts,  # noqa: E402
                    stamp_freshness, write_doc)
from lib_gov_data import discover_links, fetch, headers_for, log, robots_allowed  # noqa: E402

SCRIPT = "ingest_eoir_courts.py"
DATASET = "eoir-courts"
DOC = "eoir_courts"
JUDGES_DOC = "eoir_judges"
PAGE = "https://www.justice.gov/eoir/foia-library-0"
HOST = "https://www.justice.gov"
# EOIR posts a file a month (the Nov 1 2026 file is dated Nov 2): a data date older than this is a month missed.
MAX_AGE_DAYS = 75

# ── Reading ─────────────────────────────────────────────────────────────────
CHUNK_BYTES = 8 << 20          # each Range request; one at a time
MAX_READ_BYTES = 64 << 20      # no single read may ask for more (zipfile reads kilobytes at a time)
PAUSE_S = 0.2                  # between requests, so a 1.2 GB read is about 150 requests over several minutes
HTTP_TIMEOUT_S = 120
ATTEMPTS = 6
BACKOFF_FIRST_S = 10
BACKOFF_FACTOR = 2             # 10, 20, 40, 80, 160 s
RETRY_STATUS = (403, 408, 429, 500, 502, 503, 504)
MAX_ID = 60_000_000            # EOIR's ids reached about 17 million in 2026; a larger one is a broken row
MAX_BAD_ROW_SHARE = 0.001      # rows whose cell count isn't the header's
MIN_PROCEEDINGS = 5_000_000    # the Nov 2026 file: 3.6 GB at about 210 bytes a row, an estimated 17 million
MIN_YEAR = 1950

TABLES = {
    "proceedings": "B_TblProceeding.csv",
    "applications": "tbl_Court_Appln.csv",
    "representatives": "tbl_RepsAssigned.csv",
    "courts": "tblLookupBaseCity.csv",
    "places": "tblLookupHloc.csv",
    "decisions": "tblLookupCourtDecision.csv",
    "app_decisions": "tblLookupCourtAppDecisions.csv",
    "app_codes": "tblLookUp_Appln.csv",
    "judges": "tblLookupJudge.csv",
    "case_types": "tblLookupCaseType.csv",
    "custody": "tblLookupCustodyStatus.csv",
    "nationalities": "tblLookupNationality.csv",
}

# ── What is counted ─────────────────────────────────────────────────────────
YEARS = 10
MIN_CELL = 10
FIVE_KINDS = frozenset({"RMV", "DEP", "EXC", "AOC", "WHO"})   # EOIR's pending and receipts footnotes
OUTCOME_KINDS = frozenset({"RMV", "DEP", "EXC"})              # EOIR's outcome table: removal, deportation, exclusion
OUTCOME_KEYS = ("removal", "protection", "relief", "voluntary_departure", "terminated", "other")
# (case type, DEC_CODE) -> (outcome, EOIR's description of the code in tblLookupCourtDecision, strDecType "C", as read
# from the Nov 1 2026 file on Dec 6 2026). A description that changes stops the run (check_codes).
OUTCOME_CODES: dict[tuple[str, str], tuple[str, str]] = {
    ("RMV", "X"): ("removal", "Remove"),
    ("RMV", "E"): ("protection", "Remove-INA Withholding Granted"),
    ("RMV", "G"): ("protection", "Remove-CAT Deferral Granted"),
    ("RMV", "Z"): ("protection", "Remove-CAT Withholding Granted"),
    ("RMV", "R"): ("relief", "Relief Granted"),
    ("RMV", "Q"): ("relief", "Final Grant of EOIR 42B/SUSP"),
    ("RMV", "V"): ("voluntary_departure", "Voluntary Departure"),
    # EOIR's table: "Voluntary Departure / Withdrawal of Application for Admission".
    ("RMV", "W"): ("voluntary_departure", "Withdrawn"),
    ("RMV", "T"): ("terminated", "Terminated"),
    ("RMV", "U"): ("terminated", "Dismissed by IJ"),
    ("RMV", "I"): ("terminated", "Prosecutorial Discretion - Terminated"),
    ("RMV", "O"): ("other", "Other"),
    ("RMV", "J"): ("other", "Jurisdiction Transferred to the BIA"),
    ("DEP", "D"): ("removal", "Deport"),
    ("DEP", "R"): ("relief", "Relief Granted"),
    ("DEP", "Q"): ("relief", "Final Grant of EOIR 42B/SUSP"),
    ("DEP", "V"): ("voluntary_departure", "Voluntary Departure"),
    ("DEP", "T"): ("terminated", "Terminate"),
    ("DEP", "U"): ("terminated", "Dismissed by IJ"),
    ("DEP", "I"): ("terminated", "Prosecutorial Discretion - Terminated"),
    ("DEP", "J"): ("other", "Jurisdiction Transferred to the BIA"),
    ("EXC", "E"): ("removal", "Exclude"),
    ("EXC", "A"): ("relief", "Admit"),
    ("EXC", "T"): ("terminated", "Terminate"),
    ("EXC", "U"): ("terminated", "Dismissed by IJ"),
    ("EXC", "I"): ("terminated", "Prosecutorial Discretion - Terminated"),
    ("EXC", "O"): ("other", "Other"),
    ("EXC", "J"): ("other", "Jurisdiction Transferred to the BIA"),
}
OUTCOMES = {key: cat for key, (cat, _desc) in OUTCOME_CODES.items()}
UNMAPPED_MAX_SHARE = 0.01
# tblLookUp_Appln and tblLookupCourtAppDecisions, read Dec 6 2026.
ASYLUM_CODE, ASYLUM_NAME = "ASYL", "ASYLUM"
ASYLUM_GRANTED = {"G": "GRANT", "F": "FULL GRANT", "C": "CONDITIONAL GRANT", "I": "IN COURT STIPULATED GRANT",
                  "P": "PAPER STIPULATED GRANT"}
ASYLUM_DENIED = {"D": "DENY"}

# ── The check ───────────────────────────────────────────────────────────────
# EOIR's Adjudication Statistics, "Pending Cases, New Cases, and Total Completions" and "FY 2026 Decision Outcomes",
# both "Data Generated: October 22, 2026" (read Dec 4 2026). Protection is EOIR's three removal-with-protection rows
# (CAT deferral 100, CAT withholding 325, INA withholding 1,370). EOIR's outcome rows count initial decisions only, and
# ours count every decision, so ours run a little higher; only pending and completions are gated.
PUBLISHED = {
    "fy": 2026,
    "source": "EOIR Adjudication Statistics, data generated October 22, 2026",
    "pending": 3_300_793, "received": 528_889, "completed": 973_669,
    "removal": 730_264, "in_absentia": 446_104, "protection": 1_795, "relief": 18_660,
    "voluntary_departure": 100_399, "terminated": 94_413,
}
GATED = ("pending", "completed")
LIMIT_PCT = 10.0
MAX_DOC_BYTES = 400_000

# ── The decision counts ─────────────────────────────────────────────────────
COUNTS_TABLE = "eoir_decision_counts"
NAMES_TABLE = "eoir_decision_names"
# Every decision's dimensions, in the tables' column order; `decisions` follows them.
DIMENSIONS = ("fy", "court", "judge", "outcome", "absentia", "represented", "custody", "case_type", "nationality")
TEXT_DIMENSIONS = ("court", "judge", "outcome", "custody", "case_type", "nationality")
# A decision in a case type EOIR's outcome table doesn't sort (a credible fear review, an asylum-only case): counted,
# never given an outcome it doesn't have.
NO_OUTCOME = "none"
# The counts' copies, by the suffix on COUNTS_TABLE and the dimensions each sums over: a question that names no judge
# or no nationality reads a copy that leaves it out (measured Dec 14 2026 on a 1.6 million row read: 141,387
# combinations in all, 46,668 without the nationality, 56,340 without the judge, 9,232 without either).
ROLLUPS: dict[str, tuple[str, ...]] = {
    "": (), "_no_nationality": ("nationality",), "_no_judge": ("judge",), "_courts": ("judge", "nationality")}
# Each copy's indexes: the columns a filter narrows by, each with the year, where the copy has the column.
INDEXED = ("court", "judge", "nationality", "fy")
# The whole file came to an estimated million combinations; many times that is a definition gone wrong.
MAX_COUNT_ROWS = 6_000_000
COUNT_ROWS_PER_STMT = 400
COUNT_STMTS_PER_REQUEST = 10


class Refusal(Exception):
    """A file or a result that must not be written, with the reason."""


class NoFileListed(Refusal):
    """The FOIA Library page came back with no case data file on it."""


class ShortRead(Exception):
    """A range answered with fewer bytes than asked: worth asking again."""


def is_decision(dec_code: str, other_comp: str) -> bool:
    """A proceeding was decided when it carries an IJ decision code (key 65); an other completion (key 68: change of
    venue, transfer, administrative closing) ends it without one, and EOIR's completions don't count those."""
    return bool(dec_code)


def norm(text: str) -> str:
    """A description for comparing: letters and digits only, so a dash or capitals aren't a change."""
    return re.sub(r"[^a-z0-9]", "", text.lower())


# ── The remote file ─────────────────────────────────────────────────────────
class HttpRanges:
    """The file's bytes by HTTP Range request; refuses any answer that isn't the range asked for."""

    def __init__(self, url: str, *, referer: str, opener: Callable = urllib.request.urlopen,
                 timeout: float = HTTP_TIMEOUT_S) -> None:
        if not robots_allowed(url):
            raise Refusal(f"{url} is a path the host's robots.txt asks automated clients not to read")
        self.url, self.opener, self.timeout = url, opener, timeout
        self.headers = {**headers_for(url), "Referer": referer}

    def _get(self, start: int, end: int) -> tuple[bytes, int, str]:
        req = urllib.request.Request(self.url, headers={**self.headers, "Range": f"bytes={start}-{end}"})
        with self.opener(req, timeout=self.timeout) as resp:
            if resp.status != 206:
                # Closed unread: a 200 here is the whole file on its way.
                raise Refusal(f"asked for bytes {start}-{end} and the server answered {resp.status}, which would "
                              "send the whole file")
            got = re.match(r"bytes (\d+)-(\d+)/(\d+)", resp.headers.get("Content-Range", "") or "")
            if not got or int(got.group(1)) != start:
                raise Refusal(f"asked for bytes {start}-{end}, got Content-Range "
                              f"{resp.headers.get('Content-Range')!r}")
            return resp.read(), int(got.group(3)), resp.headers.get("Last-Modified", "") or ""

    def probe(self) -> tuple[int, str]:
        _body, total, modified = self._get(0, 0)
        return total, modified

    def read(self, start: int, end: int) -> bytes:
        return self._get(start, end)[0]


class RangeFile(io.RawIOBase):
    """A read-only, seekable file over a source's ranges, with one read-ahead buffer.

    zipfile seeks to the end for the directory, then to each member, and reads a few kilobytes at a time; each read
    outside the buffer fetches `chunk` bytes from where it starts. A throttle, a dropped connection or a short answer
    is asked again with backoff; anything else (a 404, a refusal) raises at once.
    """

    def __init__(self, source, *, chunk: int = CHUNK_BYTES, attempts: int = ATTEMPTS,
                 backoff_s: float = BACKOFF_FIRST_S, pause_s: float = PAUSE_S, max_read: int = MAX_READ_BYTES,
                 sleep: Callable[[float], None] = time.sleep) -> None:
        super().__init__()
        self.source, self.chunk, self.attempts = source, chunk, attempts
        self.backoff_s, self.pause_s, self.max_read, self.sleep = backoff_s, pause_s, max_read, sleep
        self.requests = 0
        self.fetched = 0
        self.size, self.last_modified = self._retrying("the file's size", source.probe)
        self.pos = 0
        self._buf = b""
        self._buf_at = 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self.pos, io.SEEK_END: self.size}[whence]
        if base + offset < 0:
            raise ValueError(f"seek to {base + offset}")
        self.pos = base + offset
        return self.pos

    def read(self, n: int | None = -1) -> bytes:
        if n is None or n < 0:
            n = self.size - self.pos
        n = min(n, self.size - self.pos)
        if n <= 0:
            return b""
        if n > self.max_read:
            raise Refusal(f"a single read of {n:,} bytes; refusing to hold that much")
        off = self.pos - self._buf_at
        if off < 0 or off + n > len(self._buf):
            end = min(self.pos + max(n, self.chunk), self.size) - 1
            self._buf = self._fetch(self.pos, end)
            self._buf_at, off = self.pos, 0
        self.pos += n
        return self._buf[off:off + n]

    def readinto(self, b) -> int:
        data = self.read(len(b))
        b[:len(data)] = data
        return len(data)

    def _fetch(self, start: int, end: int) -> bytes:
        def once() -> bytes:
            body = self.source.read(start, end)
            if len(body) != end - start + 1:
                raise ShortRead(f"{len(body):,} of {end - start + 1:,} bytes")
            return body
        body = self._retrying(f"bytes {start:,}-{end:,}", once)
        self.requests += 1
        self.fetched += len(body)
        if self.pause_s:
            self.sleep(self.pause_s)
        return body

    def _retrying(self, what: str, fn: Callable):
        delay = self.backoff_s
        for attempt in range(1, self.attempts + 1):
            try:
                return fn()
            except urllib.error.HTTPError as exc:
                if exc.code not in RETRY_STATUS or attempt == self.attempts:
                    raise
                why = f"HTTP {exc.code}"
            except (ShortRead, http.client.HTTPException, OSError) as exc:
                if attempt == self.attempts:
                    raise
                why = f"{type(exc).__name__}: {exc}"[:160]
            log(f"  {what}: {why} (attempt {attempt}/{self.attempts}); waiting {delay}s")
            self.sleep(delay)
            delay *= BACKOFF_FACTOR
        raise AssertionError("unreachable")


def newest_month(html: str, urls: set[str]) -> set[str]:
    """Of several case data zips, the ones the page labels with the newest month ("(November 2026)" after the link).

    A link the page gives no month is refused, never guessed: the file names alone don't say which is newer (the
    October 2026 file was "EOIR Case Data.zip", November's "EOIR Case Data 2026-1201.zip")."""
    months: dict[str, dt.date] = {}
    for href, label in re.findall(r'href="([^"]+)"[^>]*>[^<]*</a>\s*\((\w+ \d{4})\)', html.replace("&amp;", "&")):
        url = href if href.startswith("http") else f"{HOST}{href}"
        if url in urls:
            try:
                months[url] = dt.datetime.strptime(label, "%B %Y").date()
            except ValueError:
                continue
    if len(months) != len(urls):
        raise Refusal(f"the FOIA Library page links {len(urls)} EOIR Case Data zips without a month for each: "
                      f"{sorted(urls - set(months))[:3]}")
    newest = max(months.values())
    return {url for url, month in months.items() if month == newest}


def zip_url(html: str) -> str:
    """The case data zip's address on the FOIA Library page, its path escaped (the page writes the spaces raw)."""
    found = set(discover_links(html, r".*case(\s|%20|_|-)*data.*\.zip$", HOST).values())
    if len(found) > 1:
        found = newest_month(html, found)
    if not found:
        raise NoFileListed("the FOIA Library page lists no EOIR Case Data zip")
    if len(found) != 1:
        raise Refusal(f"the FOIA Library page links {len(found)} EOIR Case Data zips, not one: {sorted(found)[:3]}")
    parts = urllib.parse.urlsplit(found.pop())
    path = urllib.parse.quote(urllib.parse.unquote(parts.path))
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, path, parts.query, ""))


def case_file_url(html: str, stored: dict | None) -> tuple[str, bool]:
    """The case data zip's address, and whether the page itself gave it. A page with no file on it at all leaves the
    address it gave at the last load (`stored`, that load's doc), read from the page then and never built."""
    try:
        return zip_url(html), True
    except NoFileListed:
        last = ((stored or {}).get("source") or {}).get("url")
        if not last:
            raise
        log("the FOIA Library page lists no case file; reading the address it gave at the last load")
        return last, False


def folder_date(folder: str) -> str:
    """The data's date from the zip's folder: "EOIR Case Data 2026-1101" is 2026-11-01."""
    got = re.search(r"(\d{4})-(\d{2})(\d{2})$", folder.strip())
    if not got:
        raise Refusal(f"no date in the zip's folder name {folder!r}")
    try:
        return dt.date(int(got.group(1)), int(got.group(2)), int(got.group(3))).isoformat()
    except ValueError as exc:
        raise Refusal(f"no real date in the zip's folder name {folder!r}") from exc


def newest_fy(as_of: str) -> int:
    """The newest federal fiscal year that ended on or before the data's date (FY ends Sep 30)."""
    day = dt.date.fromisoformat(as_of)
    return day.year if day.month >= 10 else day.year - 1


def locate(zf: zipfile.ZipFile) -> tuple[str, dict[str, str]]:
    """The zip's folder and each needed member's path, found by file name in any folder."""
    by_name = {name.rsplit("/", 1)[-1].lower(): name for name in zf.namelist()}
    paths = {}
    for key, file in TABLES.items():
        if file.lower() not in by_name:
            raise Refusal(f"{file} isn't in EOIR's zip")
        paths[key] = by_name[file.lower()]
    return paths["proceedings"].split("/", 1)[0], paths


# ── Rows ────────────────────────────────────────────────────────────────────
def table(zf: zipfile.ZipFile, member: str, need: list[str], counts: Counter,
          max_rows: int | None = None) -> Iterator[tuple]:
    """Each row's `need` cells, streamed. Tab-separated, CRLF; a NUL cell is empty; a row whose cell count isn't the
    header's is skipped and counted, and past MAX_BAD_ROW_SHARE of the table the run stops."""
    name = member.rsplit("/", 1)[-1]
    with zf.open(member) as raw:
        text = io.TextIOWrapper(raw, encoding="cp1252", errors="replace", newline="\n")
        header = text.readline().replace("\x00", "").lstrip("﻿").rstrip("\r\n").split("\t")
        missing = [c for c in need if c not in header]
        if missing:
            raise Refusal(f"{name} has no column {', '.join(missing)}")
        pick = operator.itemgetter(*[header.index(c) for c in need])
        width, rows, bad = len(header), 0, 0
        for line in text:
            if "\x00" in line:
                line = line.replace("\x00", "")
            cells = line.rstrip("\r\n").split("\t")
            if len(cells) != width:
                bad += 1
                continue
            rows += 1
            yield pick(cells)
            if max_rows and rows >= max_rows:
                break
    counts[name] = rows
    if bad:
        counts[f"{name}: rows of the wrong width"] = bad
    if bad > max(100, MAX_BAD_ROW_SHARE * rows):
        raise Refusal(f"{name}: {bad:,} rows of the wrong width in {rows:,}")


_DAYS: dict[str, tuple[int, int]] = {}


def day(raw: str) -> tuple[int, int] | None:
    """(ordinal, fiscal year) of "2024-06-16 00:00:00.000", or None for a blank or impossible date."""
    key = raw.strip()[:10]
    if not key:
        return None
    got = _DAYS.get(key)
    if got is None:
        try:
            y, m, d = int(key[:4]), int(key[5:7]), int(key[8:10])
            got = (dt.date(y, m, d).toordinal(), y + (m >= 10)) if MIN_YEAR <= y <= 2100 else (0, 0)
        except ValueError:
            got = (0, 0)
        _DAYS[key] = got
    return got if got[0] else None


def ordinal(got: tuple[int, int] | None) -> int | None:
    return got[0] if got else None


def decision_code(kind: str, dec: str) -> str:
    """A decision in EOIR's own words is named by the case type and the code together: "X" alone means nothing."""
    return f"{kind} {dec}"


class Bits:
    """A growable set of non-negative ints, one bit each: about 2 MB for 17 million case ids."""

    def __init__(self) -> None:
        self.b = bytearray()
        self.n = 0

    def add(self, i: int) -> bool:
        """Add `i`; True when it wasn't there."""
        byte, bit = i >> 3, 1 << (i & 7)
        if byte >= len(self.b):
            self.b.extend(bytes(byte + 1 - len(self.b) + len(self.b) // 2))
        if self.b[byte] & bit:
            return False
        self.b[byte] |= bit
        self.n += 1
        return True


def put(arr: array, i: int, value: int) -> None:
    """arr[i] = value, growing the array with zeros (by half again) as needed."""
    if i >= len(arr):
        arr.frombytes(bytes(arr.itemsize * (i + 1 - len(arr) + len(arr) // 2)))
    arr[i] = value


# How long a pending case has waited, in whole years since its first proceeding began: each band's key and the first year
# count past it. The page names the same keys (src/lib/eoirCourts.ts, WAIT_BANDS).
WAIT_BANDS: tuple[tuple[str, int], ...] = (("under_1", 1), ("1_to_2", 2), ("2_to_3", 3), ("3_to_5", 5), ("5_plus", 999))


def wait_band(start: int, as_of: int) -> str:
    """The band of a case that began on `start` and is open on `as_of` (both ordinals), by calendar years."""
    a, b = dt.date.fromordinal(start), dt.date.fromordinal(as_of)
    years = max(0, b.year - a.year - ((b.month, b.day) < (a.month, a.day)))
    return next(key for key, under in WAIT_BANDS if years < under)


class Court:
    def __init__(self, code: str, years: list[int]) -> None:
        self.code = code
        self.pending = 0
        self.received = dict.fromkeys(years, 0)
        self.completed = dict.fromkeys(years, 0)
        self.decisions = 0
        self.outcomes = Counter()
        self.absentia = 0
        self.days: list[int] = []
        self.rep_n = self.rep_yes = 0
        self.asylum_decided = self.asylum_granted = 0


class Judge:
    """One judge's decisions: the newest year's outcomes and the courts they were in, and every year's count and outcomes."""

    def __init__(self, years: list[int]) -> None:
        self.decisions = 0
        self.outcomes = Counter()
        self.absentia = 0
        self.courts = Counter()
        self.by_year = dict.fromkeys(years, 0)
        # Each year's outcomes and in absentia removals, so a judge's shares can be read year by year (Dec 14 2026).
        self.outcomes_by_year = {y: Counter() for y in years}
        self.absentia_by_year = dict.fromkeys(years, 0)
        # Asylum applications decided on the judge's proceedings, by year: granted, denied beside other relief, denied.
        self.asylum_by_year = {y: [0, 0, 0] for y in years}


class Tally:
    """Everything counted while the rows stream. Per-case state is indexed by EOIR's integer ids and holds no row."""

    def __init__(self, fy: int) -> None:
        self.fy = fy
        self.years = list(range(fy - YEARS + 1, fy + 1))
        self.courts: list[Court] = []
        self.index: dict[str, int] = {}
        self.case_start = array("i")       # by IDNCASE: the first proceeding's start (ordinal), 0 for none
        self.case_court = array("H")       # by IDNCASE: that proceeding's court, plus one
        self.pending_now = Bits()
        self.open_case, self.open_court = array("i"), array("H")  # each pending case once, and the court holding it
        self.pending_end = {y: Bits() for y in self.years}
        self.completed = dict.fromkeys(self.years, 0)
        self.decisions = dict.fromkeys(self.years, 0)
        self.outcomes = {y: Counter() for y in self.years}
        self.absentia = dict.fromkeys(self.years, 0)
        self.received = dict.fromkeys(self.years, 0)
        # The newest year's decisions of the five kinds, for the median and asylum. Ids only, dropped when the figures
        # are built.
        self.done_case, self.done_day, self.done_court = array("i"), array("i"), array("H")
        self.proc_court = array("H")       # by IDNPROCEEDING: the court of a proceeding decided in the newest year, +1
        # By IDNPROCEEDING, for every year of the series: whose decision it was, the year and whether it gave relief or
        # protection (asylum_key), so an application's outcome can be counted under its judge.
        self.proc_judge = array("I")
        self.judge_codes: list[str] = []
        self.judge_slot: dict[str, int] = {}
        # By IDNCASE: the day (ordinal) of the person's first court-level EOIR-28, 0 for none; read before the
        # proceedings, so each decision can say whether the person was represented on its day.
        self.first_e28 = array("i")
        # Every decision in the years, by its DIMENSIONS (a tuple of codes, never an id).
        self.cube: Counter = Counter()
        # The case rows' file while it's written (THE CASE ROWS), when this machine keeps one.
        self.cases: lib_eoir_cases.CaseFile | None = None
        self.unmapped = Counter()
        self.skipped = Counter()
        self.judges: dict[str, Judge] = {}

    def judge(self, code: str) -> Judge:
        got = self.judges.get(code)
        if got is None:
            got = self.judges[code] = Judge(self.years)
        return got

    def asylum_key(self, code: str, year: int, helped: bool) -> int:
        slot = self.judge_slot.get(code)
        if slot is None:
            slot = self.judge_slot[code] = len(self.judge_codes)
            self.judge_codes.append(code)
        return 1 + (slot * YEARS + year - self.years[0]) * 2 + helped

    def court(self, code: str) -> int:
        got = self.index.get(code)
        if got is None:
            got = self.index[code] = len(self.courts)
            self.courts.append(Court(code, self.years))
        return got


def count_proceedings(t: Tally, rows: Iterator[tuple]) -> None:
    """One pass over B_TblProceeding (see WHAT EACH FIGURE MEANS, THE DECISION COUNTS and THE CASE ROWS)."""
    fy, first_year = t.fy, t.years[0]
    courts, pending_end = t.courts, t.pending_end
    first_e28, cube, cases = t.first_e28, t.cube, t.cases
    for pid_s, case_s, osc, inp, base, kind, dec, other, comp_s, absent, ij, custody, nat, heard in rows:
        try:
            pid, case = int(pid_s), int(case_s)
        except ValueError:
            t.skipped["a proceeding with no usable id"] += 1
            continue
        if not (0 < pid < MAX_ID and 0 < case < MAX_ID):
            t.skipped["a proceeding with no usable id"] += 1
            continue
        kind, dec, other = kind.strip(), dec.strip(), other.strip()
        c = t.court(base.strip())
        court = courts[c]
        start = day(inp) or day(osc)
        comp = day(comp_s)
        five = kind in FIVE_KINDS
        if five:
            if start:
                if case >= len(t.case_start) or not t.case_start[case] or start[0] < t.case_start[case]:
                    put(t.case_start, case, start[0])
                    put(t.case_court, case, c + 1)
            elif not comp:
                t.skipped["an open proceeding with no start date"] += 1
            if not comp and (dec or other):
                t.skipped["a proceeding ended with no date"] += 1
            elif start:
                # Pending at the end of fiscal year y: started by Sep 30 of y, and still open or ended after it.
                last = comp[1] - 1 if comp else fy
                for y in range(max(start[1], first_year), min(last, fy) + 1):
                    pending_end[y].add(case)
            if not comp and not dec and not other and t.pending_now.add(case):
                court.pending += 1
                t.open_case.append(case)
                t.open_court.append(c)
                if cases is not None:
                    cases.waiting(received=ordinal(start), hearing=ordinal(day(heard)), court=court.code,
                                  judge=ij.strip(), nationality=nat.strip(), custody=custody.strip(), case_type=kind,
                                  represented=int(case < len(first_e28) and first_e28[case] > 0))
        if not comp or not is_decision(dec, other):
            continue
        year = comp[1]
        if year < first_year or year > fy:
            continue
        t.completed[year] += 1
        court.completed[year] += 1
        in_absentia = absent.strip() == "Y"
        filed = first_e28[case] if case < len(first_e28) else 0
        represented = 1 if filed and filed <= comp[0] else 0
        cat = NO_OUTCOME
        if kind in OUTCOME_KINDS:
            cat = OUTCOMES.get((kind, dec))
            if cat is None:
                cat = "other"
                t.unmapped[(kind, dec)] += 1
            t.decisions[year] += 1
            t.outcomes[year][cat] += 1
            if cat == "removal" and in_absentia:
                t.absentia[year] += 1
            judge = t.judge(ij.strip()) if ij.strip() else None
            if judge is not None:
                judge.by_year[year] += 1
                judge.outcomes_by_year[year][cat] += 1
                if cat == "removal" and in_absentia:
                    judge.absentia_by_year[year] += 1
            if year == fy:
                court.decisions += 1
                court.outcomes[cat] += 1
                if cat == "removal" and in_absentia:
                    court.absentia += 1
                if judge is not None:
                    judge.decisions += 1
                    judge.outcomes[cat] += 1
                    judge.courts[court.code] += 1
                    if cat == "removal" and in_absentia:
                        judge.absentia += 1
                if not in_absentia and cat != "terminated":
                    court.rep_n += 1
                    court.rep_yes += represented
        cube[(year, court.code, ij.strip(), cat, int(in_absentia), represented, custody.strip(), kind,
              nat.strip())] += 1
        if cases is not None:
            cases.decided(day=comp[0], received=ordinal(start), hearing=ordinal(day(heard)), court=court.code,
                          judge=ij.strip(), nationality=nat.strip(), custody=custody.strip(), case_type=kind,
                          represented=represented, outcome=cat, decision=decision_code(kind, dec),
                          absentia=int(in_absentia))
        if five and ij.strip():
            put(t.proc_judge, pid, t.asylum_key(ij.strip(), year, cat in ("relief", "protection")))
        if five and year == fy:
            t.done_case.append(case)
            t.done_day.append(comp[0])
            t.done_court.append(c)
            put(t.proc_court, pid, c + 1)


def count_received(t: Tally) -> None:
    """Each case once, in the fiscal year and at the court of its first proceeding."""
    bounds = [dt.date(y - 1, 10, 1).toordinal() for y in t.years] + [dt.date(t.fy, 10, 1).toordinal()]
    lo, hi = bounds[0], bounds[-1]
    for case, start in enumerate(t.case_start):
        if start < lo or start >= hi:
            continue
        y = t.years[bisect.bisect_right(bounds, start) - 1]
        t.received[y] += 1
        t.courts[t.case_court[case] - 1].received[y] += 1


def count_waits(t: Tally) -> None:
    """Days from each newest-year decision's case start to the decision."""
    starts = t.case_start
    for case, done, c in zip(t.done_case, t.done_day, t.done_court):
        start = starts[case] if case < len(starts) else 0
        if not start or done < start:
            t.skipped["a decision with no start date"] += 1
            continue
        t.courts[c].days.append(done - start)


def count_applications(t: Tally, rows: Iterator[tuple]) -> None:
    """Asylum applications on decided proceedings: the courts' in the newest fiscal year, the judges' in every year."""
    pc, pj = t.proc_court, t.proc_judge
    for pid_s, code, dec in rows:
        if code.strip() != ASYLUM_CODE:
            continue
        try:
            pid = int(pid_s)
        except ValueError:
            t.skipped["an asylum application with no usable proceeding id"] += 1
            continue
        dec = dec.strip()
        key = pj[pid] if 0 < pid < len(pj) else 0
        if key and (dec in ASYLUM_GRANTED or dec in ASYLUM_DENIED):
            at, helped = divmod(key - 1, 2)
            slot, year = divmod(at, YEARS)
            t.judge(t.judge_codes[slot]).asylum_by_year[t.years[year]][
                0 if dec in ASYLUM_GRANTED else 1 if helped else 2] += 1
        c = pc[pid] if 0 < pid < len(pc) else 0
        if not c:
            continue
        court = t.courts[c - 1]
        if dec in ASYLUM_GRANTED:
            court.asylum_decided += 1
            court.asylum_granted += 1
        elif dec in ASYLUM_DENIED:
            court.asylum_decided += 1


def count_representatives(t: Tally, rows: Iterator[tuple]) -> None:
    """Each case's first court-level EOIR-28 for the person, by IDNCASE, read before the proceedings: a decision had a
    representative when one was on file by its day (count_proceedings)."""
    first = t.first_e28
    for case_s, level, kind, e28 in rows:
        if level.strip() != "COURT" or kind.strip() != "ALIEN":
            continue
        try:
            case = int(case_s)
        except ValueError:
            case = 0
        if not 0 < case < MAX_ID:
            t.skipped["a representative's form with no usable case id"] += 1
            continue
        filed = day(e28)
        if filed and (case >= len(first) or not first[case] or filed[0] < first[case]):
            put(first, case, filed[0])


# ── Lookups ─────────────────────────────────────────────────────────────────
def lookup_rows(zf: zipfile.ZipFile, paths: dict[str, str], key: str, need: list[str], counts: Counter) -> list[tuple]:
    return [tuple(v.strip() for v in row) for row in table(zf, paths[key], need, counts)]


def check_codes(zf: zipfile.ZipFile, paths: dict[str, str], counts: Counter) -> dict[tuple[str, str], str]:
    """Hold each mapped code to its meaning in EOIR's own tables; returns every decision code's description."""
    described: dict[tuple[str, str], str] = {}
    decided: dict[tuple[str, str], str] = {}
    for kind, code, desc, dec_type in lookup_rows(
            zf, paths, "decisions", ["strCaseType", "strDecCode", "strDecDescription", "strDecType"], counts):
        described.setdefault((kind, code), desc)
        if dec_type == "C":
            decided[(kind, code)] = desc
            described[(kind, code)] = desc
    for (kind, code), (_cat, want) in OUTCOME_CODES.items():
        got = decided.get((kind, code))
        if got is None:
            raise Refusal(f"{kind} {code} ({want!r}) is no longer a decision in EOIR's decision table")
        if norm(got) != norm(want):
            raise Refusal(f"EOIR's decision table now calls {kind} {code} {got!r}, not {want!r}: the outcome it's "
                          "counted under may be wrong")
    app_decisions = dict(lookup_rows(zf, paths, "app_decisions", ["strCourtApplnDecCode", "strCourtApplnDecDesc"],
                                     counts))
    for code, want in {**ASYLUM_GRANTED, **ASYLUM_DENIED}.items():
        if norm(app_decisions.get(code, "")) != norm(want):
            raise Refusal(f"EOIR's application decisions now call {code} {app_decisions.get(code)!r}, not {want!r}")
    apps = dict(lookup_rows(zf, paths, "app_codes", ["strcode", "strdescription"], counts))
    if norm(apps.get(ASYLUM_CODE, "")) != norm(ASYLUM_NAME):
        raise Refusal(f"EOIR's applications now call {ASYLUM_CODE} {apps.get(ASYLUM_CODE)!r}, not {ASYLUM_NAME!r}")
    return described


def code_names(zf: zipfile.ZipFile, paths: dict[str, str], counts: Counter) -> dict[str, dict[str, str]]:
    """The case types', custody codes' and nationalities' names, from the zip's own lookups (read Dec 14 2026:
    tblLookupCaseType "RMV" Removal, tblLookupCustodyStatus "D" Detained, tblLookupNationality "AF" AFGHANISTAN)."""
    out: dict[str, dict[str, str]] = {}
    for dim, key, cols in (("case_type", "case_types", ["strCode", "strDescription"]),
                           ("custody", "custody", ["strCode", "strDescription"]),
                           ("nationality", "nationalities", ["NAT_CODE", "NAT_NAME"])):
        out[dim] = {code: name for code, name in lookup_rows(zf, paths, key, cols, counts) if code and name}
    return out


def decision_names(t: Tally, named: dict[str, dict[str, str | None]]) -> list[tuple[str, str, str | None]]:
    """(dimension, code, name) for every court, judge, custody code, case type and nationality the counts or the case
    rows hold (a new judge has only waiting cases), as EOIR's lookups print it; None for a code no lookup names. Never
    a judge's street or phone."""
    held: dict[str, set[str]] = {dim: set() for dim in named}
    at = {dim: DIMENSIONS.index(dim) for dim in held}
    for key in t.cube:
        for dim, i in at.items():
            held[dim].add(key[i])
    if t.cases is not None:
        for dim in held:
            held[dim].update(t.cases.codes[dim].held)
    return [(dim, code, named[dim].get(code) or None) for dim in held for code in sorted(held[dim]) if code]


def count_check(t: Tally) -> list[str]:
    """The counts against the series they were counted beside, year by year: every decision, the decisions EOIR's
    outcome table sorts, each outcome and the removal orders in absentia. A difference is a counting fault."""
    total: Counter = Counter()
    sorted_: Counter = Counter()
    by_outcome: Counter = Counter()
    absent: Counter = Counter()
    i_out, i_abs = DIMENSIONS.index("outcome"), DIMENSIONS.index("absentia")
    for key, n in t.cube.items():
        year = key[0]
        total[year] += n
        if key[i_out] != NO_OUTCOME:
            sorted_[year] += n
            by_outcome[(year, key[i_out])] += n
            if key[i_out] == "removal" and key[i_abs]:
                absent[year] += n
    problems = []
    for y in t.years:
        want = {"decisions": t.completed[y], "sorted": t.decisions[y], "in absentia": t.absentia[y],
                **{k: t.outcomes[y].get(k, 0) for k in OUTCOME_KEYS}}
        got = {"decisions": total[y], "sorted": sorted_[y], "in absentia": absent[y],
               **{k: by_outcome[(y, k)] for k in OUTCOME_KEYS}}
        problems += [f"FY{y} decision counts: {k} {got[k]:,} against the series' {want[k]:,}" for k in want
                     if got[k] != want[k]]
    if len(t.cube) > MAX_COUNT_ROWS:
        problems.append(f"{len(t.cube):,} decision count rows, over {MAX_COUNT_ROWS:,}")
    return problems


def rollup(cube: Counter, drop: tuple[str, ...]) -> Counter:
    """The counts summed over the dimensions in `drop`, which leave the key."""
    if not drop:
        return cube
    keep = [i for i, d in enumerate(DIMENSIONS) if d not in drop]
    out: Counter = Counter()
    for key, n in cube.items():
        out[tuple(key[i] for i in keep)] += n
    return out


def court_places(zf: zipfile.ZipFile, paths: dict[str, str], counts: Counter) -> dict[str, dict]:
    """Each court's name (its own hearing location's, as EOIR prints it), its city and state, and the court's own
    street, ZIP and phone as EOIR's court list prints them. Court rows only: a judge's lookup row is never read here."""
    places = {code: name for code, name, base in lookup_rows(
        zf, paths, "places", ["HEARING_LOC_CODE", "HEARING_LOC_NAME", "HEARING_BASE_CITY"], counts) if code == base}
    out = {}
    for code, city, state, street, zip5, zip4, phone in lookup_rows(zf, paths, "courts", [
            "BASE_CITY_CODE", "BASE_CITY", "BASE_STATE", "BASE_ST_ADDRESS", "BASE_ZIP_1", "BASE_ZIP_2",
            "BASE_PHONE_NO"], counts):
        out[code] = {"name": places.get(code) or f"{city}, {state}", "city": city or None, "state": state or None,
                     "street": street or None, "zip": f"{zip5}-{zip4}" if zip5 and re.fullmatch(r"\d{4}", zip4 or "") else zip5 or None,
                     "phone": phone or None}
    return out


# ── Figures ─────────────────────────────────────────────────────────────────
def share(part: int, whole: int) -> float | None:
    return round(part / whole, 3) if whole >= MIN_CELL else None


def median_days(spans: list[int]) -> int | None:
    return int(statistics.median(spans) + 0.5) if len(spans) >= MIN_CELL else None


def by_year(counts: dict[int, int]) -> dict[str, int]:
    return {str(y): n for y, n in sorted(counts.items())}


def outcome_counts(counter: Counter) -> dict[str, int]:
    return {k: counter.get(k, 0) for k in OUTCOME_KEYS}


def open_waits(t: Tally, as_of: str) -> dict[int, Counter]:
    """Each court's pending cases by how long they've waited (wait_band), keyed by the court's place in t.courts."""
    end = dt.date.fromisoformat(as_of).toordinal()
    got: dict[int, Counter] = {}
    bands: dict[int, str] = {}
    for case, c in zip(t.open_case, t.open_court, strict=True):
        start = t.case_start[case] if case < len(t.case_start) else 0
        if not 0 < start <= end:
            continue
        band = bands.get(start) or bands.setdefault(start, wait_band(start, end))
        got.setdefault(c, Counter())[band] += 1
    return got


def wait_counts(counter: Counter) -> dict[str, int] | None:
    return {key: counter.get(key, 0) for key, _ in WAIT_BANDS} if sum(counter.values()) >= MIN_CELL else None


def figures(t: Tally, places: dict[str, dict], waiting: dict[int, Counter]) -> tuple[dict, list[dict], list[dict]]:
    """The national figures, the courts and the series."""
    courts = []
    for slot, court in enumerate(t.courts):
        if not (court.pending or any(court.received.values()) or any(court.completed.values())):
            continue
        place = places.get(court.code)
        if place is not None and re.search(r"\bTEST\b", f"{court.code} {place.get('name') or ''}", re.I):
            t.skipped["EOIR's test court"] += 1
            continue
        if place is None:
            t.skipped["a court missing from EOIR's court list"] += 1
            place = {"name": court.code, "city": None, "state": None, "street": None, "zip": None, "phone": None}
        courts.append({
            "code": court.code, **place, "pending": court.pending,
            "pending_by_wait": wait_counts(waiting.get(slot, Counter())),
            "received_by_fy": by_year(court.received), "completed_by_fy": by_year(court.completed),
            "median_days": median_days(court.days), "outcomes": outcome_counts(court.outcomes),
            "in_absentia": share(court.absentia, court.decisions),
            "represented_share": share(court.rep_yes, court.rep_n),
            "asylum": {"decided": court.asylum_decided, "granted": court.asylum_granted},
        })
    courts.sort(key=lambda c: (-c["pending"], c["code"]))
    fy = t.fy
    national = {
        "pending": t.pending_now.n,
        "pending_by_wait": wait_counts(sum(waiting.values(), Counter())),
        "received_by_fy": by_year(t.received), "completed_by_fy": by_year(t.completed),
        "median_days": median_days([d for c in t.courts for d in c.days]),
        "decisions": t.decisions[fy], "outcomes": outcome_counts(t.outcomes[fy]),
        "in_absentia": share(t.absentia[fy], t.decisions[fy]),
        "represented_share": share(sum(c.rep_yes for c in t.courts), sum(c.rep_n for c in t.courts)),
        "asylum": {"decided": sum(c.asylum_decided for c in t.courts),
                   "granted": sum(c.asylum_granted for c in t.courts)},
    }
    series = [{"fy": y, "pending": t.pending_end[y].n, "received": t.received[y], "completed": t.completed[y],
               "decisions": t.decisions[y], "outcomes": outcome_counts(t.outcomes[y]), "in_absentia": t.absentia[y]}
              for y in t.years]
    return national, courts, series


def reconcile(doc: dict, published: dict, *, applied: bool) -> dict:
    """Our figures for the published year against EOIR's: each with its difference; ok when the gated ones are
    within LIMIT_PCT. A capped run has no check applied."""
    row = next((s for s in doc["series"] if s["fy"] == published["fy"]), None)
    if row is None:
        raise Refusal(f"EOIR's published year FY{published['fy']} is outside the series; add the newer year's "
                      "figures to PUBLISHED")
    ours = {"pending": row["pending"], "received": row["received"], "completed": row["completed"],
            "in_absentia": row["in_absentia"], **row["outcomes"]}
    out = {}
    for key, eoir in published.items():
        if key in ("fy", "source") or key not in ours:
            continue
        out[key] = {"ours": ours[key], "eoir": eoir,
                    "diff_pct": round(100 * (ours[key] - eoir) / eoir, 1) if eoir else None, "gate": key in GATED}
    ok = all(out[k]["diff_pct"] is not None and abs(out[k]["diff_pct"]) <= LIMIT_PCT for k in GATED if k in out)
    return {"published": {"fy": published["fy"], "source": published["source"]}, "limit_pct": LIMIT_PCT,
            "figures": out, "applied": applied, "ok": ok if applied else None}


def load(zf: zipfile.ZipFile, paths: dict[str, str], *, as_of: str, source: dict, published: dict,
         max_rows: int | None = None, cases_at: Path | None = None) -> tuple[dict, list[str]]:
    """Read the file and work out the doc, and write the next case file beside `cases_at`; returns the doc with the
    problems that stop it being stored."""
    counts: Counter = Counter()
    described = check_codes(zf, paths, counts)
    places = court_places(zf, paths, counts)
    judges = judge_names(zf, paths, counts)
    named = {"court": {code: place["name"] for code, place in places.items()},
             "judge": {code: name for code, (name, _active) in judges.items()},
             **code_names(zf, paths, counts)}
    t = Tally(newest_fy(as_of))
    if cases_at is not None:
        words = {decision_code(kind, dec): text for (kind, dec), text in described.items()}
        t.cases = lib_eoir_cases.CaseFile(cases_at, {**named, "decision": words}, (*OUTCOME_KEYS, NO_OUTCOME), as_of,
                                          t.years)
    # The representatives first: each decision says whether the person had one on its day as it's counted.
    log(f"  reading {TABLES['representatives']}")
    count_representatives(t, table(zf, paths["representatives"], ["IDNCASE", "STRATTYLEVEL", "STRATTYTYPE",
                                                                  "E_28_DATE"], counts, max_rows))
    log(f"  reading {TABLES['proceedings']}")
    count_proceedings(t, table(zf, paths["proceedings"], [
        "IDNPROCEEDING", "IDNCASE", "OSC_DATE", "INPUT_DATE", "BASE_CITY_CODE", "CASE_TYPE", "DEC_CODE", "OTHER_COMP",
        "COMP_DATE", "ABSENTIA", "IJ_CODE", "CUSTODY", "NAT", "HEARING_DATE"], counts, max_rows))
    proceedings = counts[TABLES["proceedings"]]
    if max_rows is None and proceedings < MIN_PROCEEDINGS:
        raise Refusal(f"{proceedings:,} proceedings, under {MIN_PROCEEDINGS:,}: a cut-off file")
    t.first_e28 = array("i")
    count_received(t)
    count_waits(t)
    waiting = open_waits(t, as_of)
    t.open_case, t.open_court = array("i"), array("H")
    t.case_start = t.case_court = array("i")   # done with the per-case arrays
    log(f"  reading {TABLES['applications']}")
    count_applications(t, table(zf, paths["applications"], ["IDNPROCEEDING", "APPL_CODE", "APPL_DEC"], counts,
                                max_rows))
    t.proc_court = array("H")
    t.proc_judge = array("I")
    national, courts, series = figures(t, places, waiting)
    doc = {"as_of": as_of, "source": source, "fy": t.fy, "national": national, "courts": courts, "series": series}
    checks = reconcile(doc, published, applied=max_rows is None)
    checks["unmapped_codes"] = {f"{kind} {code}": {"count": n, "described": described.get((kind, code), "")}
                                for (kind, code), n in t.unmapped.most_common()}
    checks["rows"] = {k: v for k, v in sorted(counts.items()) if k.startswith(("B_", "tbl_"))}
    checks["skipped"] = dict(sorted(t.skipped.items()))
    doc["checks"] = checks
    problems = [f"FY{published['fy']} {k} {f['ours']:,} against EOIR's {f['eoir']:,} ({f['diff_pct']:+.1f}%, over "
                f"{LIMIT_PCT:.0f}%)" for k, f in checks["figures"].items()
                if f["gate"] and checks["applied"] and (f["diff_pct"] is None or abs(f["diff_pct"]) > LIMIT_PCT)]
    decided = sum(t.decisions.values())
    unknown = sum(t.unmapped.values())
    if unknown and unknown > UNMAPPED_MAX_SHARE * decided:
        problems.append(f"decision codes the map doesn't know cover {unknown:,} of {decided:,} decisions: "
                        + ", ".join(checks["unmapped_codes"]))
    size = len(json.dumps(doc, separators=(",", ":")))
    if size > MAX_DOC_BYTES:
        problems.append(f"the figures come to {size:,} bytes, over {MAX_DOC_BYTES:,}")
    problems += count_check(t)
    # Stored apart from the courts (JUDGES_DOC), so the court doc and its size stay as they were.
    doc["judges"] = judge_figures(t, judges)
    # Stored in their own tables (store_counts), never in a doc.
    doc["decision_counts"] = {"cube": t.cube, "names": decision_names(t, named)}
    if t.cases is not None:
        log("  sorting the case rows")
        t.cases.build()
        problems += t.cases.check(t.cube, DIMENSIONS, pending_by_court(t))
        doc["case_file"] = t.cases
    return doc, problems


def pending_by_court(t: Tally) -> dict[str, int]:
    return {court.code: court.pending for court in t.courts if court.pending}


def judge_names(zf: zipfile.ZipFile, paths: dict[str, str], counts: Counter) -> dict[str, tuple[str, bool]]:
    """Each judge code's name and whether EOIR lists the judge as active; the lookup's street and phone are never read."""
    return {code: (name, active == "1") for code, name, active
            in lookup_rows(zf, paths, "judges", ["JUDGE_CODE", "JUDGE_NAME", "blnActive"], counts) if code}


def judge_figures(t: Tally, names: dict[str, tuple[str, bool]]) -> list[dict]:
    """Each judge with a decision in the newest year: name, court, decisions and outcomes, busiest first."""
    out = []
    for code, judge in t.judges.items():
        if not judge.decisions:
            continue
        name, active = names.get(code, (None, False))
        if name is None:
            t.skipped["a judge missing from EOIR's judge list"] += 1
        out.append({
            "code": code, "name": name, "active": active, "court": judge.courts.most_common(1)[0][0],
            "decisions": judge.decisions, "outcomes": outcome_counts(judge.outcomes),
            "in_absentia": share(judge.absentia, judge.decisions), "decisions_by_fy": by_year(judge.by_year),
            "by_fy": [{"fy": y, "decisions": n, "outcomes": outcome_counts(judge.outcomes_by_year[y]),
                       "in_absentia": share(judge.absentia_by_year[y], n), "absentia": judge.absentia_by_year[y]}
                      for y, n in sorted(judge.by_year.items()) if n],
            "asylum_by_fy": [{"fy": y, "granted": a[0], "other_relief": a[1], "denied": a[2]}
                             for y, a in sorted(judge.asylum_by_year.items()) if any(a)],
        })
    out.sort(key=lambda j: (-j["decisions"], j["code"]))
    return out


def unchanged(db, as_of: str, source: dict) -> bool:
    stored = read_doc(db, DOC)
    if not stored:
        return False
    was = stored.get("source") or {}
    return (stored.get("as_of") == as_of and was.get("bytes") == source["bytes"]
            and was.get("last_modified") == source["last_modified"])


def report(doc: dict, rf: RangeFile) -> None:
    nat, checks = doc["national"], doc["checks"]
    fy = str(doc["fy"])
    log(f"EOIR case file as of {doc['as_of']} ({doc['source']['folder']}), FY{fy}: {len(doc['courts'])} courts")
    log(f"  pending now {nat['pending']:,}; FY{fy} received {nat['received_by_fy'][fy]:,}, completed "
        f"{nat['completed_by_fy'][fy]:,}, median {nat['median_days']} days")
    log(f"  outcomes {nat['outcomes']}; in absentia {nat['in_absentia']}; represented {nat['represented_share']}; "
        f"asylum {nat['asylum']}")
    for c in doc["courts"][:10]:
        log(f"  {c['code']} {c['name']} ({c['city']}, {c['state']}): pending {c['pending']:,}, FY{fy} completed "
            f"{c['completed_by_fy'][fy]:,}, median {c['median_days']}, in absentia {c['in_absentia']}")
    for key, f in checks["figures"].items():
        diff = "n/a" if f["diff_pct"] is None else f"{f['diff_pct']:+.1f}%"
        log(f"  check {key:20s} ours {f['ours']:>10,}  EOIR {f['eoir']:>10,}  {diff}{'  (gated)' if f['gate'] else ''}")
    log(f"  applied: {checks['applied']}, ok: {checks['ok']}; unmapped codes {checks['unmapped_codes']}")
    log(f"  rows {checks['rows']}; skipped {checks['skipped']}")
    judges = doc.get("judges") or []
    named = sum(1 for j in judges if j["name"])
    log(f"  judges with a FY{fy} decision: {len(judges):,} ({named:,} named in EOIR's list); busiest "
        + ", ".join(f"{j['code']} {j['decisions']:,}" for j in judges[:3]))
    counted = doc.get("decision_counts") or {"cube": Counter(), "names": []}
    cube = counted["cube"]
    sizes = ", ".join(f"{COUNTS_TABLE}{suffix} {len(rollup(cube, drop)):,}" for suffix, drop in ROLLUPS.items())
    log(f"  decision counts: {sum(cube.values()):,} decisions in {len(cube):,} rows ({sizes}); "
        f"{len(counted['names']):,} names")
    if (cases := doc.get("case_file")) is not None:
        log(f"  case rows: {cases.count[lib_eoir_cases.DECIDED]:,} decided, {cases.count[lib_eoir_cases.WAITING]:,} "
            f"waiting; {cases.next.stat().st_size / 1e6:,.0f} MB")
    shown = {k: v for k, v in doc.items() if k not in ("judges", "decision_counts", "case_file")}
    log(f"  doc {len(json.dumps(shown, separators=(',', ':'))):,} bytes; read {rf.fetched / 1e6:,.1f} MB of "
        f"{rf.size / 1e6:,.0f} MB in {rf.requests} requests")


def counts_ddl(table: str, drop: tuple[str, ...]) -> str:
    cols = [f"{d} {'TEXT' if d in TEXT_DIMENSIONS else 'INTEGER'} NOT NULL" for d in DIMENSIONS if d not in drop]
    return f"CREATE TABLE {table} ({', '.join(cols)}, decisions INTEGER NOT NULL)"


def store_counts(db, cube: Counter, names: list[tuple[str, str, str | None]], tag: str) -> int:
    """Each copy of the counts and the names written beside the live tables (`<table>_next`) in batches, each read back
    (its rows and its decisions), then every one swapped in with one transaction: a reader sees last month's tables or
    this month's, never a mix. Index names carry `tag`, so the new tables' never meet the live ones'."""
    staged: list[tuple[str, str]] = []
    for suffix, drop in ROLLUPS.items():
        table, nxt = f"{COUNTS_TABLE}{suffix}", f"{COUNTS_TABLE}{suffix}_next"
        rows = rollup(cube, drop)
        cols = [d for d in DIMENSIONS if d not in drop]
        db.script([f"DROP TABLE IF EXISTS {nxt}", counts_ddl(nxt, drop)])
        run_stmts(db, insert_stmts(nxt, [*cols, "decisions"], [(*k, n) for k, n in rows.items()],
                                   per_stmt=COUNT_ROWS_PER_STMT), per_request=COUNT_STMTS_PER_REQUEST, one_commit=True)
        db.script([f"CREATE INDEX {table}_{col}_{tag} ON {nxt} ({col}{', fy' if col != 'fy' else ''})"
                   for col in INDEXED if col in cols])
        back = query_rows(db, f"SELECT COUNT(*), COALESCE(SUM(decisions), 0) FROM {nxt}")
        if [int(v) for v in back[0]] != [len(rows), sum(rows.values())]:
            raise Refusal(f"{nxt} read back {back[0]}, not {len(rows):,} rows of {sum(rows.values()):,} decisions")
        staged.append((table, nxt))
    names_next = f"{NAMES_TABLE}_next"
    db.script([f"DROP TABLE IF EXISTS {names_next}",
               f"CREATE TABLE {names_next} (dim TEXT NOT NULL, code TEXT NOT NULL, name TEXT, PRIMARY KEY (dim, code))"])
    run_stmts(db, insert_stmts(names_next, ["dim", "code", "name"], names), per_request=COUNT_STMTS_PER_REQUEST,
              one_commit=True)
    if int(query_rows(db, f"SELECT COUNT(*) FROM {names_next}")[0][0]) != len(names):
        raise Refusal(f"{names_next} didn't read back {len(names):,} names")
    staged.append((NAMES_TABLE, names_next))
    swap = ["BEGIN"]
    for table, nxt in staged:
        swap += [f"DROP TABLE IF EXISTS {table}", f"ALTER TABLE {nxt} RENAME TO {table}"]
    db.script([*swap, "COMMIT"])
    return len(cube)


def store(db, doc: dict, rf: RangeFile, started: float) -> int:
    judges = doc.pop("judges", [])
    cases: lib_eoir_cases.CaseFile | None = doc.pop("case_file", None)
    counted = doc.pop("decision_counts", None) or {"cube": Counter(), "names": []}
    # The counts first: the slow write, and a failure there leaves every table and doc as last month's. The index tag
    # is the moment of the write, so two loads in one second (a --force run after another) never share one.
    rows = store_counts(db, counted["cube"], counted["names"], str(time.time_ns()))
    write_doc(db, DOC, doc)
    write_doc(db, JUDGES_DOC, {"as_of": doc["as_of"], "fy": doc["fy"], "source": doc["source"], "judges": judges})
    back = read_doc(db, DOC)
    if len((read_doc(db, JUDGES_DOC) or {}).get("judges", [])) != len(judges):
        raise Refusal("the stored judges didn't read back")
    if not back or back.get("as_of") != doc["as_of"] or len(back.get("courts", [])) != len(doc["courts"]):
        raise Refusal("the stored figures didn't read back")
    # The case rows last, already checked against these counts: a failure above leaves last month's file in place.
    kept = ""
    if cases is not None:
        cases.swap()
        kept = f"{sum(cases.count.values()):,} case rows ({cases.path.stat().st_size / 1e6:,.0f} MB); "
    fy = str(doc["fy"])
    nat = doc["national"]
    note = (f"{len(doc['courts'])} courts from {doc['source']['folder']}: {nat['pending']:,} pending, "
            f"FY{fy} {nat['completed_by_fy'][fy]:,} completed; {rows:,} decision count rows; {kept}"
            f"{rf.fetched / 1e6:,.0f} MB read in {rf.requests} requests")
    stamp_freshness(db, DATASET, as_of=doc["as_of"], source=PAGE, cadence="Monthly", note=note,
                    max_age_days=MAX_AGE_DAYS)
    if not record_run(db, SCRIPT, status="ok", rows_written=len(doc["courts"]), note=note, started_at=started):
        log("the run row couldn't be written")
        return 1
    log(note)
    return 0


def run(rf: RangeFile, *, url: str, db, published: dict = PUBLISHED, max_rows: int | None = None,
        force: bool = False, dry_run: bool = False, started: float | None = None, cases_at: Path | None = None,
        listed: bool = True) -> int:
    """Read the file behind `rf` and store its figures in `db` (nothing on a dry run), with the case rows in the file at
    `cases_at` when there is one. `listed`: the page itself gave the file's address today. Returns the exit code."""
    started = time.time() if started is None else started
    writes = db is not None and not dry_run
    try:
        zf = zipfile.ZipFile(rf)
        folder, paths = locate(zf)
        as_of = folder_date(folder)
        source = {"page": PAGE, "url": url, "bytes": rf.size, "last_modified": rf.last_modified, "folder": folder}
        rows_missing = cases_at is not None and lib_eoir_cases.built_for(cases_at) != as_of
        if writes and not force and not rows_missing and unchanged(db, as_of, source):
            if not listed:
                raise Refusal(f"the FOIA Library page lists no case file, so one newer than {folder} can't be seen")
            note = f"EOIR's file ({folder}) is unchanged since the last load; read no further than its directory"
            stamp_freshness(db, DATASET, as_of=as_of, source=PAGE, cadence="Monthly", note=note,
                            max_age_days=MAX_AGE_DAYS)
            record_run(db, SCRIPT, status="ok", rows_written=0, note=note, started_at=started)
            log(note)
            return 0
        if cases_at is not None and (short := lib_local_db.room(cases_at)):
            raise Refusal(short)
        doc, problems = load(zf, paths, as_of=as_of, source=source, published=published, max_rows=max_rows,
                             cases_at=cases_at)
        report(doc, rf)
        if problems:
            raise Refusal("; ".join(problems))
        return store(db, doc, rf, started) if writes else 0
    except (Refusal, lib_eoir_cases.Mismatch) as exc:
        log(f"REFUSED: {exc}")
        if writes:
            record_run(db, SCRIPT, status="failed", note=str(exc)[:300], started_at=started)
        return 1
    finally:
        if cases_at is not None:
            lib_eoir_cases.clear(cases_at)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="work the figures out and print them; write nothing")
    ap.add_argument("--max-rows", type=int, help="read at most this many rows of each big table (dry runs only)")
    ap.add_argument("--force", action="store_true", help="load even when the file is unchanged")
    args = ap.parse_args(argv)
    if args.max_rows is not None and not args.dry_run:
        ap.error("--max-rows only with --dry-run: a capped read must never be stored")
    started = time.time()
    db = None if args.dry_run else Database()
    cases_at = os.environ.get(lib_eoir_cases.PATH_SETTING)
    try:
        url, listed = case_file_url(fetch(PAGE).decode("utf-8", errors="replace"), db and read_doc(db, DOC))
        log(f"EOIR Case Data: {url}")
        rf = RangeFile(HttpRanges(url, referer=PAGE))
        return run(rf, url=url, db=db, max_rows=args.max_rows, force=args.force, dry_run=args.dry_run,
                   started=started, cases_at=Path(cases_at) if cases_at and not args.dry_run else None, listed=listed)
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
