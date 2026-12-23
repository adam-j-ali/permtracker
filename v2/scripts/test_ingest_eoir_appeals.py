#!/usr/bin/env python3
"""Contract tests for ingest_eoir_appeals.py, offline: a small zip with EOIR's own table and column names (read from
the Dec 1 2026 file), served through the loader's Range reader from a local file, each figure worked out by hand.

Run: python3 scripts/test_ingest_eoir_appeals.py
"""
from __future__ import annotations

import copy
import io
import json
import pathlib
import sys
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ingest_eoir_appeals as bia  # noqa: E402
from lib_db import query_rows, read_doc  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

FAILS: list[str] = []
N = 0
bia.log = lambda *_a, **_k: None


def check(label: str, got, want) -> None:
    global N
    N += 1
    if got != want:
        FAILS.append(f"{label}: got {got!r}, want {want!r}")


FOLDER = "EOIR Case Data 2026-1201"
AS_OF = "2026-12-01"
APPEAL_COLS = ("idnAppeal idncase idnProceeding strAppealCategory strAppealType datAppealFiled strFiledBy datAttorneyE27 "
               "datBIADecision strBIADecision strBIADecisionType strCaseType strLang strNat strProceedingIHP strCustody "
               "strProbono").split()


def appeal(kind: str, filed: str, by: str, decided: str = "", code: str = "", custody: str = "N", nat: str = "ZQ") -> dict:
    return {"idnAppeal": 7_700_001, "idncase": 9_100_007, "idnProceeding": 8_200_003, "strAppealCategory": "IJ",
            "strAppealType": kind, "datAppealFiled": f"{filed} 00:00:00.000" if filed else "", "strFiledBy": by,
            "datBIADecision": f"{decided} 00:00:00.000" if decided else "\x00", "strBIADecision": code,
            "strCaseType": "RMV", "strLang": "QQZ", "strNat": nat, "strCustody": custody}


# FY2026 is Oct 1 2025 to Sep 30 2026; the last 12 months are Dec 1 2025 to Dec 1 2026.
APPEALS = [
    appeal("Case Appeal", "2026-01-01", "A", "2026-04-11", "DIS", "D"),        # 100 days, detained
    appeal("Case Appeal", "2026-01-01", "A", custody="D"),                     # still waiting, 334 days so far
    appeal("Case Appeal", "2025-12-02", "A"),                                  # still waiting, 364 days so far
    appeal("Case Appeal", "2025-12-02", "I", "2026-09-28", "REM", "R"),        # the government's, 300 days
    appeal("Case Appeal", "2025-02-01", "A", "2025-11-01", "SDG"),             # the year before, inside a year
    appeal("Case Appeal", "2025-02-01", "A", "2026-06-01", "ACR"),             # the year before, past a year
    appeal("Case Appeal", "2020-03-01", "A"),                                  # waiting since FY2020
    appeal("Case Appeal", "2026-05-05", "A", "2026-05-01", "WDL"),             # decided before it was filed
    appeal("Case Appeal", "", "A", "2026-05-01", "DIS"),                       # no filing day
    appeal("interlocutory Appeal", "2026-06-01", "A", "2026-06-11", "DIS"),    # EOIR's own lower-case spelling
    appeal("Bond Appeal", "2026-06-01", "I", "2026-07-01", "SUS", "D"),
    appeal("DD Visa", "2025-01-10", "P", "2026-03-01", "DIS", ""),
    appeal("DD 212", "2026-06-01", "A"),
]


def lookup(code_col: str, name_col: str, rows: dict[str, str]) -> bytes:
    return ("\r\n".join([f"idn\t{code_col}\t{name_col}\tblnActive", *(f"1\t{c}\t{n}\t1" for c, n in rows.items())])
            + "\r\n").encode("cp1252")


NATIONS = {"ZQ": "ZEDLAND", "ZR": "ZEDLAND", "YY": "WYLAND"}


def zipped(rows: list[dict] = APPEALS, change: dict[tuple[str, str], str] | None = None) -> bytes:
    """EOIR's zip with these appeals; `change` rewrites one code's meaning in a lookup."""
    types = {k.upper(): d for k, (_, d) in bia.KINDS.items()}
    decisions = {k: d for k, (_, d) in bia.OUTCOME_CODES.items()}
    tables = {"types": types, "decisions": decisions, "filed_by": {k: d for k, (_, d) in bia.FILED_BY.items()},
              "custody": {k: d for k, (_, d) in bia.CUSTODY.items()}, "nationalities": NATIONS}
    for (key, code), meaning in (change or {}).items():
        tables[key] = {**tables[key], code: meaning}
    body = "\r\n".join(["\t".join(APPEAL_COLS), *("\t".join(str(r.get(c, "")) for c in APPEAL_COLS) for r in rows)]) + "\r\n"
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"{FOLDER}/EOIR Case Data/tblAppeal.csv", body.encode("cp1252"))
        for key, rows_ in tables.items():
            cols = {"types": ("strApplCode", "strApplDescription"),
                    "nationalities": ("NAT_CODE", "NAT_NAME")}.get(key, ("strCode", "strDescription"))
            z.writestr(f"{FOLDER}/Lookup/{bia.TABLES[key]}", lookup(*cols, rows_))
    return out.getvalue()


class Local:
    """A local file answering as EOIR's server does."""

    def __init__(self, blob: bytes) -> None:
        self.blob = blob

    def probe(self) -> tuple[int, str]:
        return len(self.blob), "Tue, 01 Dec 2026 10:00:00 GMT"

    def read(self, start: int, end: int) -> bytes:
        return self.blob[start:end + 1]


# EOIR's table as these appeals would print it.
OURS = {2022: (0, 0), 2023: (0, 0), 2024: (0, 0), 2025: (3, 0), 2026: (8, 9)}


def published(**changes) -> dict:
    years = {y: {"filed": f or 1, "decided": d or 1, "pending": 1} for y, (f, d) in OURS.items()}
    for key, value in changes.items():
        word, y = key.split("_")
        years[int(y)][word] = value
    return {"source": "test", "url": "test", "years": years}


def pad(rows: list[dict]) -> list[dict]:
    """One appeal filed and decided in each otherwise empty year, so every year has a count to compare."""
    return [*rows, *(appeal("DD Fines", f"{y}-01-02", "A", f"{y}-02-02", "DIS") for y in (2022, 2023, 2024)),
            appeal("DD Fines", "2020-01-02", "A", "2025-02-02", "DIS")]


def load(db, rows: list[dict] | None = None, pub: dict | None = None, **kw) -> int:
    change = kw.pop("change", None)
    rf = bia.RangeFile(Local(zipped(pad(APPEALS) if rows is None else rows, change)), pause_s=0)
    return bia.run(rf, url="https://example.gov/x.zip", db=db, published=pub or published(), **kw)


def new_db() -> SqliteTurso:
    db = SqliteTurso()
    db.execute("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT NOT NULL, computed_at INTEGER)")
    return db


def last_run(db) -> tuple:
    return tuple(query_rows(db, "SELECT status, note FROM ingest_runs ORDER BY rowid DESC LIMIT 1")[0])


def test_figures() -> None:
    db = new_db()
    check("the load succeeds", load(db), 0)
    doc = read_doc(db, bia.DOC)
    removal, by, custody = doc["kinds"]["removal"], doc["removal"]["by"], doc["removal"]["custody"]
    check("as of the folder's day", (doc["as_of"], doc["fy"]), (AS_OF, 2026))
    check("waiting is every appeal with no decision", (doc["waiting"], removal["waiting"]), (4, 3))
    check("a bad filing day keeps its place in the counts", (removal["decided_fy"], removal["filed_fy"]), (6, 5))
    check("an outcome each for the year's decided appeals", removal["outcomes"],
          {"dismissed": 2, "summary": 1, "remanded": 1, "returned": 1, "withdrawn": 1})
    check("times leave out a row decided before it was filed and one with no filing day",
          removal["decided_days"]["n"], 4)
    check("the government's appeals are their own", (by["government"]["outcomes"], by["person"]["waiting"]),
          ({"remanded": 1}, 3))
    # Detained: two followed, one decided on day 100. Not detained: two followed, one decided on day 300.
    check("detained, decided within 90, 180 and 365 days", custody["detained"]["within"],
          {"90": 0.0, "180": 0.5, "365": 0.5})
    check("not detained, the ones still waiting counted as waiting", custody["not_detained"]["within"],
          {"90": 0.0, "180": 0.0, "365": 0.5})
    check("the year before, each followed a whole year", custody["not_detained"]["year_before"],
          {"filed": 2, "within_year": 0.5})
    check("released counts as not detained", custody["not_detained"]["filed_12m"], 2)
    check("a kind in another case is the same kind", doc["kinds"]["interlocutory"]["decided_fy"], 1)
    check("a kind with no page of its own is other", doc["kinds"]["other"]["waiting"], 1)
    check("waiting by the year filed", doc["removal"]["waiting_since"], [{"fy": 2020, "n": 1}, {"fy": 2026, "n": 2}])
    quarters = {q["quarter"]: (q["decided"], q["filed"]) for q in doc["removal"]["quarters"]}
    check("the quarters end before the file's own", (len(quarters), max(quarters), min(quarters)),
          (16, "2026-Q3", "2022-Q4"))
    check("a quarter's decided so far", (quarters["2026-Q1"], quarters["2025-Q1"], quarters["2025-Q4"]),
          ((1, 2), (2, 2), (1, 2)))
    text = json.dumps(doc)
    check("no person, case or appeal in the figures",
          [s for s in ("7700001", "9100007", "8200003", "QQZ", "ZQ") if s in text], [])
    check("the run is recorded", last_run(db)[0], "ok")
    check("a file unchanged since isn't read again", (load(db), "unchanged" in last_run(db)[1]), (0, True))


def test_counts() -> None:
    db = new_db()
    rows = pad([*APPEALS, appeal("Case Appeal", "2026-01-05", "A", custody="D", nat="ZR"),
                appeal("Case Appeal", "2026-01-05", "A", custody="D", nat=""),
                appeal("Case Appeal", "2026-01-05", "A", custody="D", nat="QX"),
                appeal("Case Appeal", "1999-01-05", "A", "1999-02-01", "OTH"),
                appeal("Case Appeal", "2027-01-05", "A")])
    check("the load succeeds", load(db, rows, published(filed_2026=11)), 0)
    held = f"FROM {bia.COUNTS_TABLE}"
    # The database answers whole numbers as text.
    ask = lambda sql: [tuple(int(v) if str(v).isdigit() else v for v in r) for r in query_rows(db, sql)]  # noqa: E731
    check("every appeal is counted once, but one dated after the file", ask(f"SELECT SUM(appeals) {held}"), [(len(rows) - 1,)])
    doc = read_doc(db, bia.DOC)
    check("the page's waiting count is the search's",
          ask(f"SELECT SUM(appeals) {held} WHERE outcome = 'waiting'"), [(doc["waiting"],)])
    check("each kind's too", dict(ask(f"SELECT kind, SUM(appeals) {held} WHERE outcome = 'waiting' GROUP BY kind")),
          {k: g["waiting"] for k, g in doc["kinds"].items() if g["waiting"]})
    check("and the year's outcomes",
          dict(ask(f"SELECT outcome, SUM(appeals) {held} WHERE fy_decided = 2026 AND kind = 'removal' GROUP BY outcome")),
          doc["kinds"]["removal"]["outcomes"])
    check("two codes of one country are one row, a blank is empty and a code with no name says so",
          ask(f"SELECT nationality, appeals {held} WHERE fy_filed = 2026 AND kind = 'removal' AND outcome = 'waiting' "
              "AND custody = 'detained' ORDER BY 1"), [(None, 1), ("Code QX", 1), ("ZEDLAND", 2)])
    check("a decision is in EOIR's words",
          ask(f"SELECT decision {held} WHERE outcome = 'remanded'"), [(bia.OUTCOME_CODES["REM"][1],)])
    check("an old year's code nobody sorts is other, and the years are kept",
          ask(f"SELECT fy_filed, fy_decided, outcome, decision {held} WHERE fy_filed < 2000"), [(1999, 1999, "other", "Code OTH")])
    check("a waiting appeal has no year decided and no decision",
          ask(f"SELECT COUNT(*) {held} WHERE outcome = 'waiting' AND (fy_decided IS NOT NULL OR decision IS NOT NULL)"), [(0,)])
    db.script([f"DROP TABLE {bia.COUNTS_TABLE}"])
    load(db, rows, published(filed_2026=11))
    check("an unchanged file is read again when its counts aren't there", len(ask(f"SELECT 1 {held}")) > 0, True)


def test_small_cells() -> None:
    bia.MIN_CELL = 10
    db = new_db()
    load(db)
    removal = read_doc(db, bia.DOC)["kinds"]["removal"]
    check("under ten, no share and no median", (removal["within"], removal["year_before"], removal["decided_days"]),
          ({"90": None, "180": None, "365": None}, None, None))
    # A share within a year needs ten still followed at nine tenths of a year, however many were filed last week.
    spans = [(20, False)] * 500 + [(340, False)] * 9
    check("many followed a few weeks say nothing about a year", bia.within(spans)["365"], None)
    check("ten followed long enough do", bia.within([*spans, (340, False)])["365"], 0.0)
    bia.MIN_CELL = 1


def test_median_is_not_the_answer() -> None:
    """Ninety of a hundred still waiting: the decided ones' median is 30 days, and the share decided is a tenth."""
    spans = [(30, True)] * 10 + [(364, False)] * 90
    check("the waiting ones count", bia.within(spans)["365"], 0.1)


def test_refusals() -> None:
    for label, kw, needle in (
        ("decided over 5% from EOIR's", {"pub": published(decided_2026=10)}, "FY2026 decided"),
        ("filed over 5% from EOIR's", {"pub": published(filed_2022=2)}, "FY2022 filed"),
        ("a decision code with a new meaning", {"change": {("decisions", "REM"): "Removed"}}, "REM"),
        ("a filer code with a new meaning", {"change": {("filed_by", "I"): "Interpreter"}}, "Interpreter"),
        ("a kind with a new meaning", {"change": {("types", "CASE APPEAL"): "Bond"}}, "CASE APPEAL"),
        ("codes nobody mapped", {"rows": pad([*APPEALS, appeal("Case Appeal", "2026-01-01", "A", "2026-02-01", "ZZZ")])},
         "doesn't know"),
    ):
        db = new_db()
        check(f"{label}: exit 1", load(db, **kw), 1)
        check(f"{label}: nothing written", (read_doc(db, bia.DOC), query_rows(
            db, "SELECT name FROM sqlite_master WHERE name LIKE 'eoir_appeal%'")), (None, []))
        status, note = last_run(db)
        check(f"{label}: says why", (status, needle in note), ("failed", True))
    pub = published()
    pub["years"][2026]["pending"] = 50
    check("pending is compared, never a gate", load(new_db(), pub=pub), 0)
    bia.MIN_ROWS = 1_000
    check("a cut-off file", load(new_db()), 1)
    bia.MIN_ROWS = 1


def test_published_table() -> None:
    check("five full years, each with what the gate reads",
          [(y, set(v) >= {"filed", "decided"}) for y, v in sorted(copy.deepcopy(bia.PUBLISHED["years"]).items())],
          [(y, True) for y in range(2022, 2027)])


def main() -> int:
    bia.MIN_CELL = 1
    bia.MIN_ROWS = 1
    for test in (test_figures, test_counts, test_small_cells, test_median_is_not_the_answer, test_refusals, test_published_table):
        try:
            test()
        except Exception as exc:  # noqa: BLE001 - a crash is a failure, named, and the other tests still run
            FAILS.append(f"{test.__name__} crashed: {type(exc).__name__}: {exc}"[:300])
    for f in FAILS:
        print("FAIL", f)
    print(f"{N - len(FAILS)}/{N} passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
