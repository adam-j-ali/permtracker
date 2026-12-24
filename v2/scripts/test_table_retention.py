"""Every table in the two libSQL databases has a retention rule. Run: python3 scripts/test_table_retention.py

scripts/data/table_retention.json names each table's kind (record, mirror, derived, pruned, retired), the rule in
plain words and the file that keeps it. Read from the live sqlite_master on Nov 25 2026 (125 tables), and held here
against the code: a table the code creates with no entry fails, an entry whose file is gone fails, and a "pruned"
entry whose file never deletes from it fails. Plan item A23: nothing grows forever unless it's meant to.

And every table and stored document the site reads says what notices when it stops being refreshed (its `fresh` line,
judged daily by scripts/check_ingest_health.py): a new one with no line fails here.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_ingest_health import PRECOMPUTED_DOCS  # noqa: E402

V2 = Path(__file__).resolve().parent.parent
REGISTRY = V2 / "scripts" / "data" / "table_retention.json"
KINDS = {"record", "mirror", "derived", "pruned", "retired"}
# Working copies a load builds and renames into place, and tables only a test makes.
TRANSIENT = re.compile(r"(_new|_old|_tmp|_stage|_staging|_swap|_build|_next)$|^(tmp|temp|scratch|test)_")
SOURCES = ("scripts", "src", "convex")
# Tables in a scratch SQLite file a load makes on its own disk, never in either database.
LOCAL_SCRATCH = {
    "counts": "ingest_perm_history.py's facet counts, in a file under /var/tmp for one load",
    "votes": "ingest_perm_history.py's spelling votes, in the same file",
}


def source_files() -> dict[Path, str]:
    out = {}
    for d in SOURCES:
        for p in (V2 / d).rglob("*"):
            if p.suffix not in {".py", ".ts", ".mts", ".mjs", ".sh"} or "node_modules" in p.parts or "_generated" in p.parts:
                continue
            if p.name.startswith("test_") or ".test." in p.name or "__tests__" in p.parts:
                continue
            out[p] = p.read_text(errors="replace")
    return out


def created_tables(files: dict[Path, str]) -> dict[str, list[str]]:
    """Table name to the files that create it: literal names, and `{CONST}` where the same file sets CONST = "name"."""
    found: dict[str, list[str]] = {}
    for p, s in files.items():
        consts = dict(re.findall(r"^\s*([A-Z][A-Z0-9_]*)\s*(?::\s*\w+\s*)?=\s*[\"']([a-z][a-z0-9_]*)[\"']", s, re.M))
        # A statement, never prose: the name is followed by its column list or AS.
        for m in re.finditer(r"CREATE TABLE (?:IF NOT EXISTS )?[\"`]?(\{[A-Z][A-Z0-9_]*\}|[A-Za-z_][A-Za-z0-9_]*)[\"`]?\s*(?:\(|AS\b)", s):
            name = m.group(1)
            if name.startswith("{"):
                name = consts.get(name.strip("{}"), "")
            if name and not TRANSIENT.search(name):
                found.setdefault(name.lower(), []).append(str(p.relative_to(V2)))
    return found


def deletes_from(text: str, table: str) -> bool:
    names = {table} | {c for c, v in re.findall(r"^\s*([A-Z][A-Z0-9_]*)\s*=\s*[\"']([a-z0-9_]+)[\"']", text, re.M) if v == table}
    return any(re.search(rf"DELETE FROM\s+[\"`]?(\{{{re.escape(n)}\}}|{re.escape(n)})(?![\w])", text) for n in names) or \
        bool(re.search(r"DELETE FROM \{table\}", text) and re.search(rf"[\"']{re.escape(table)}[\"']", text))


# What a page prints comes from these: the site's own code, never a test or a story.
SITE_SKIP = re.compile(r"(__tests__|\.test\.|\.stories\.)")


def site_files() -> dict[Path, str]:
    return {p: p.read_text(errors="replace") for p in (V2 / "src").rglob("*")
            if p.suffix in {".ts", ".tsx"} and not SITE_SKIP.search(str(p))}


def tables_read(files: dict[Path, str], names: set[str]) -> set[str]:
    """The tables the site's code names, in a statement or as a whole quoted word."""
    found: set[str] = set()
    for text in files.values():
        found |= {m.lower() for m in re.findall(r"\b(?:FROM|JOIN)\s+([A-Za-z_][A-Za-z0-9_]*)", text)} & names
        found |= set(re.findall(r"[\"'`]([a-z][a-z0-9_]*)[\"'`]", text)) & names
    return found


def tables_in_statements(files: dict[Path, str]) -> set[str]:
    """The names after SELECT ... FROM in the site's SQL, so a table missing from the whole list is seen too."""
    found: set[str] = set()
    for text in files.values():
        for m in re.finditer(r"\bSELECT\b[^;]{0,1500}?\bFROM\s+([a-z][a-z0-9]*_[a-z0-9_]+)\b", text):
            found.add(m.group(1))
    return found


def docs_read(files: dict[Path, str]) -> set[str]:
    """The perm_docs keys the site's code names; a key it finishes at run time comes back cut at its colon."""
    found: set[str] = set()
    for text in files.values():
        found |= set(re.findall(r"\bdoc(?:<[^()]*>)?\(\s*[\"'`]([a-z][a-z0-9_]*:?)[\"'`$]", text))
        if "perm_docs" not in text:
            continue
        found |= set(re.findall(r"perm_docs\b[^;]{0,60}?\bkey\s*=\s*'([a-z][a-z0-9_]*)'", text))
        found |= set(re.findall(r"perm_docs\b[^;]{0,60}?key = \?[\"`],\s*\[\s*[\"']([a-z][a-z0-9_]*)[\"']", text))
        for group in re.findall(r"perm_docs\b[^;]{0,60}?\bkey IN \(([^)$]*)\)", text):
            found |= set(re.findall(r"'([a-z][a-z0-9_]*)'", group))
        for group in re.findall(r"\bconst \w+_DOCS = \{([^}]*)\}", text):
            found |= set(re.findall(r"[\"']([a-z][a-z0-9_]*)[\"']", group))
        found |= set(re.findall(r"\bconst [A-Z_]*(?:DOC|KEY)[A-Z_]*\s*=\s*[\"']([a-z][a-z0-9_]*:?)[\"']", text))
    return found


def fresh_fault(line: str, scripts: str, aged: set[str], health: str) -> str | None:
    """What's wrong with a `fresh` line, or None. Its forms are in the list's _about."""
    form, _, rest = line.partition(":")
    if form == "dataset":
        for ds in rest.split(","):
            if not re.search(rf"[\"']{re.escape(ds)}[\"']", scripts):
                return f"names the dataset {ds!r}, which no script stamps"
        return None
    if form == "run":
        name, _, days = rest.rpartition(":")
        if not days.isdigit() or not 1 <= int(days) <= 125:
            return f"gives no number of days from 1 to 125: {line!r}"
        file = re.split(r"[ :]", name)[0]
        path = V2 / "scripts" / file
        if not path.exists() or "record_run(" not in path.read_text(errors="replace"):
            return f"names {file!r}, which records no run"
        return None
    if form == "doc":
        return None if rest in aged else f"leans on the doc {rest!r}, which PRECOMPUTED_DOCS doesn't age"
    if form == "check":
        return None if health.count(f"{rest}(") >= 2 else f"names {rest!r}, which check_ingest_health.py doesn't run"
    if form in {"once", "site"}:
        return None if len(rest.strip()) >= 20 else "gives no reason"
    return f"isn't one of the forms the list allows: {line!r}"


def fresh_faults(held: dict, site: dict[Path, str], scripts: str, aged: set[str], health: str) -> list[str]:
    """Every table and doc the site reads with no line saying what notices when it goes stale, and every bad line."""
    faults: list[str] = []
    by_name = {k.split(":", 1)[1]: e for k, e in held["tables"].items()}
    for name in sorted(tables_read(site, set(by_name))):
        if not by_name[name].get("fresh"):
            faults.append(f"{name}: the site reads it and its entry has no `fresh` line")
    docs = held.get("docs", {})
    for key in sorted(docs_read(site) - set(docs) - aged):
        faults.append(f"{key}: the site reads this perm_docs key; age it in PRECOMPUTED_DOCS "
                      "(scripts/check_ingest_health.py) or give it a line under docs")
    for name, line in [*((k, e["fresh"]) for k, e in held["tables"].items() if e.get("fresh")), *docs.items()]:
        fault = fresh_fault(line, scripts, aged, health)
        if fault:
            faults.append(f"{name}: its `fresh` line {fault}")
    return faults


def main() -> int:
    fails: list[str] = []
    reg = json.loads(REGISTRY.read_text())["tables"]
    by_name = {k.split(":", 1)[1]: v for k, v in reg.items()}
    files = source_files()
    created = created_tables(files)
    if len(created) < 60:
        print(f"FAIL: only {len(created)} tables found in the code; the pattern is wrong, so this can't judge")
        return 2
    for name, where in sorted(created.items()):
        if name not in by_name and name not in LOCAL_SCRATCH:
            fails.append(f"{name} (created in {where[0]}) has no retention rule in scripts/data/table_retention.json")
    for key, e in reg.items():
        table = key.split(":", 1)[1]
        if e.get("kind") not in KINDS:
            fails.append(f"{key}: kind {e.get('kind')!r} isn't one of {sorted(KINDS)}")
        if not str(e.get("rule", "")).strip():
            fails.append(f"{key}: no rule written")
        by = e.get("by") or ""
        if e.get("kind") == "retired":
            continue
        if not by or not (V2 / by).exists():
            fails.append(f"{key}: its file {by!r} doesn't exist")
            continue
        if e["kind"] == "pruned" and not deletes_from((V2 / by).read_text(errors="replace"), table):
            fails.append(f"{key}: marked pruned, but {by} never deletes from it")
    held = json.loads(REGISTRY.read_text())
    site = site_files()
    scripts = "\n".join(p.read_text(errors="replace") for p in (V2 / "scripts").glob("*")
                        if p.suffix in {".py", ".mts"} and not p.name.startswith("test_"))
    health = (V2 / "scripts" / "check_ingest_health.py").read_text()
    aged = set(PRECOMPUTED_DOCS)
    read, docs = tables_read(site, set(by_name)), docs_read(site)
    if len(read) < 100 or len(docs) < 60:
        print(f"FAIL: only {len(read)} tables and {len(docs)} docs found in the site's code; the patterns are wrong")
        return 2
    fails += fresh_faults(held, site, scripts, aged, health)
    for name in sorted((tables_in_statements(site) & set(created)) - set(by_name)):
        fails.append(f"{name}: the site reads it and the list doesn't hold it")
    # The gate itself, on inputs it must refuse.
    probe = json.loads(json.dumps(held))
    del probe["tables"]["main:perm_groups"]["fresh"]
    extra = {**site, Path("x.ts"): 'const d = await doc<X>("a_new_doc");'}
    for label, got in (
        ("a page's table with no line", fresh_faults(probe, site, scripts, aged, health)),
        ("a page's doc with no line", fresh_faults(held, extra, scripts, aged, health)),
        ("a line naming a dataset nothing stamps", [fresh_fault("dataset:no-such-set", scripts, aged, health)]),
        ("a line naming a script that records no run", [fresh_fault("run:lib_days.py:3", scripts, aged, health)]),
        ("a line leaning on a doc nothing ages", [fresh_fault("doc:no_such_doc", scripts, aged, health)]),
        ("a line naming a check that never runs", [fresh_fault("check:check_nothing", scripts, aged, health)]),
        ("a reason left empty", [fresh_fault("once: ", scripts, aged, health)]),
    ):
        if not any(got):
            fails.append(f"the gate passed {label}")
    for f in fails:
        print("FAIL", f)
    print(f"{len(read)} tables and {len(docs)} docs read by the site")
    print(f"{len(reg)} tables registered, {len(created)} created in the code, {len(fails)} failure(s)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
