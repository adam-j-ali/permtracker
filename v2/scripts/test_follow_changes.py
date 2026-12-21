"""follow_changes.py: a moved case reaches every page and the search that show it, and a run that fails is made up."""
import sys
import time

sys.path.insert(0, "scripts")
import follow_changes as fc  # noqa: E402
from lib_sqlite_shim import SqliteTurso  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  ({detail})"))
    if not ok:
        failures.append(name)


now = int(time.time() * 1000)
db = SqliteTurso()
db.script([
    *(f"CREATE TABLE {p}_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, employer_slug TEXT, fetched_at INTEGER)"
      for p in ("perm", "pwd", "seasonal", "lca")),
    *(f"CREATE TABLE {p}_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, to_status TEXT, to_final INTEGER)"
      for p in ("perm", "pwd", "seasonal", "lca")),
    "CREATE TABLE perm_live_recent (case_number TEXT PRIMARY KEY, employer_slug TEXT)",
    "CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY, employer_slug TEXT)",
    "INSERT INTO perm_case_status VALUES ('G-100-25226-000001','2025-08-14','CERTIFIED',NULL,0), ('G-100-25226-000002','2025-08-14','DENIED',NULL,0),"
    " ('G-100-25227-000003','2025-08-15','ANALYST REVIEW',NULL,0)",
    "INSERT INTO perm_live_recent VALUES ('G-100-25226-000001','acme-inc'), ('G-100-25226-000002','beta-llc')",
    "INSERT INTO pwd_case_status VALUES ('P-100-26001-000009','2026-01-01','DETERMINATION ISSUED','gamma-co',0)",
    "INSERT INTO lca_case_status VALUES ('I-200-26340-000007','2026-12-06','CERTIFIED','delta-corp',0)",
    f"INSERT INTO perm_case_events VALUES ('G-100-25226-000001',{now - 60_000},'ANALYST REVIEW','CERTIFIED',1),"
    f" ('G-100-25226-000002',{now - 60_000},'ANALYST REVIEW','DENIED',1), ('G-100-25227-000003',{now - 30 * 86_400_000},'A','ANALYST REVIEW',0)",
    f"INSERT INTO pwd_case_events VALUES ('P-100-26001-000009',{now - 60_000},'IN PROCESS','DETERMINATION ISSUED',1)",
    f"INSERT INTO lca_case_events VALUES ('I-200-26340-000007',{now - 60_000},'IN PROCESS','CERTIFIED',1)",
])
docs: dict[str, dict] = {}
fc.read_doc = lambda _db, key: docs.get(key)
fc.write_doc = lambda _db, key, doc, computed_at=None: docs.__setitem__(key, doc) or "written"
runs: list[dict] = []
fc.record_run = lambda _db, _s, **kw: runs.append(kw) or True
seen: dict[str, list] = {"index": [], "expire": [], "purge": []}
fc.index = lambda cases: seen["index"].append(cases) or 0
fc.expire = lambda body: seen["expire"].append(body) or [f"/{len(body['filed'])}"]
fc.purge = lambda paths: seen["purge"].append(paths) or 0

check("a run with moves ends clean", fc.main([], db) == 0, str(runs))
body = seen["expire"][0]
check("each moved case's filing day once, in every program, and never a case that didn't move",
      body["filed"] == ["2025-08-14", "2026-01-01", "2026-12-06"], str(body))
check("the PERM and wage request employers, and not an H-1B LCA's", body["employers"] == ["acme-inc", "beta-llc", "gamma-co"], str(body))
check("today's list of changes with them", fc.et_date(now) in body["changed"], str(body))
check("the search index is brought up to the same cases",
      seen["index"] == [["G-100-25226-000001", "G-100-25226-000002", "I-200-26340-000007", "P-100-26001-000009"]], str(seen["index"]))
check("Cloudflare drops exactly the pages the endpoint expired", seen["purge"] == [["/3"]], str(seen["purge"]))
check("the mark moves once everything worked", docs[fc.MARK]["through"] >= now, str(docs))

# A refused refresh leaves the mark, so the next run makes it up.
docs[fc.MARK] = {"through": now - 120_000}


def refuse(_body):
    raise OSError("refused")


fc.expire = refuse
check("a refused refresh ends red and leaves the mark where it was",
      fc.main([], db) == 1 and docs[fc.MARK] == {"through": now - 120_000} and runs[-1]["status"] == "partial", f"{docs} {runs[-1]}")
fc.expire = lambda body: ["/x"]
fc.index = lambda cases: 1
check("so does a search index that couldn't be brought up", fc.main([], db) == 1 and docs[fc.MARK] == {"through": now - 120_000})

# Nothing moved since the mark: nothing asked, and the mark moves on.
docs[fc.MARK] = {"through": now + 3_600_000}
before = len(runs)
check("nothing moved asks for nothing and records no run", fc.main(["--overlap", "0"], db) == 0 and len(runs) == before)

many = fc.calls_for([f"d{i}" for i in range(900)], ["c"], [f"e{i}" for i in range(801)])
check("a long list goes in calls inside the endpoint's limits, every page once",
      [len(c["filed"]) for c in many] == [400, 400, 100] and [len(c["employers"]) for c in many] == [800, 1, 0]
      and [c["changed"] for c in many] == [["c"], [], []], str([len(c["filed"]) for c in many]))
print(f"{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
