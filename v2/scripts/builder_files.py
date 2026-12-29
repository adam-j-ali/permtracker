#!/usr/bin/env python3
"""The files the stored documents are built from: the builder scripts, every script of ours they import, and the lists in
scripts/data those read, one path a line under v2/scripts.

The rebuild after a deploy (scripts/oracle/bin/permtracker-sweep, case-status-docs) reads whole tables beside the site's
readers for up to half an hour, so it runs only when one of these changed. Until Dec 29 2026 any file under v2/scripts
started it, a page's picture list or a search question included, and most of a day's releases change one.

    python3 scripts/builder_files.py ingest_case_status_direct.py build_employer_map.py ...
"""
from __future__ import annotations

import ast
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent


def reads(path: Path, scripts: Path) -> set[Path]:
    """The scripts one file imports, wherever in it the import stands, and the lists in data/ it names."""
    out: set[Path] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        names: list[str] = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module:
            names = [node.module]
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value.endswith((".json", ".py")):
            # A list opened by name, or a script run by name (subprocess): its last part is the file's own name.
            name = node.value.rsplit("/", 1)[-1]
            out |= {p for p in (scripts / "data" / name, scripts / name) if name and p.is_file()}
        out |= {p for n in names if (p := scripts / f"{n.split('.')[0]}.py").is_file()}
    return out


def closure(roots: list[str], scripts: Path = SCRIPTS) -> list[str]:
    """Every file the roots are made of, themselves included. A root that isn't there raises: a renamed builder must be seen."""
    todo = [scripts / r for r in roots]
    seen: set[Path] = set()
    while todo:
        path = todo.pop()
        if path in seen:
            continue
        seen.add(path)
        if path.suffix == ".py":
            todo += reads(path, scripts)
        elif not path.is_file():
            raise FileNotFoundError(path)
    return sorted(p.relative_to(scripts).as_posix() for p in seen)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    print("\n".join(closure(sys.argv[1:])))
