#!/usr/bin/env python3
"""The files whose change starts the rebuild after a deploy (builder_files.py): each builder, what it imports, the lists it reads,
and nothing a page alone reads.

Run: python3 scripts/test_builder_files.py
"""
from __future__ import annotations

import re
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import builder_files as bf  # noqa: E402

SWEEP = (HERE / "oracle" / "bin" / "permtracker-sweep").read_text(encoding="utf-8")
ROOTS = sorted(set(re.findall(r"scripts/((?:ingest_case_status_direct|build_[a-z_]+)\.py)", SWEEP)))


def test_follows_imports_and_lists() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        (t / "data").mkdir()
        (t / "data" / "floors.json").write_text("{}")
        (t / "data" / "page_routes.json").write_text("{}")
        (t / "a.py").write_text("import json\nfrom b import x\n")
        (t / "b.py").write_text("def x():\n    import c\n    return c\n")
        (t / "c.py").write_text("import b\nP = 'data/floors.json'\n")
        (t / "other.py").write_text("")
        assert bf.closure(["a.py"], t) == ["a.py", "b.py", "c.py", "data/floors.json"]
        try:
            bf.closure(["gone.py"], t)
        except FileNotFoundError:
            return
        raise AssertionError("a builder that isn't there passed")


def test_the_sweeps_builders() -> None:
    held = bf.closure(ROOTS)
    assert len(ROOTS) == 10, ROOTS
    for name in (*ROOTS, "lib_db.py", "lib_slugs.py", "lib_withheld.py", "data/status_groups.json"):
        assert name in held, name
    for name in ("data/page_routes.json", "data/question_map.json", "data/data_routes.json", "ingest_uscis_sample.py"):
        assert name not in held, f"{name} would start the rebuild"


def main() -> None:
    test_follows_imports_and_lists()
    test_the_sweeps_builders()
    print("ok")


if __name__ == "__main__":
    main()
