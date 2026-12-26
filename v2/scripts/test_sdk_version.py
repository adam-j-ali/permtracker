#!/usr/bin/env python3
"""The version check in front of a package publish catches each place that can disagree.

    python3 scripts/test_sdk_version.py
"""
from __future__ import annotations

import sys

from sdk_version import problems

PKG, PY, LOG = '{"version": "1.2.3"}', '[project]\nversion = "1.2.3"\n', "# Changelog\n\n## 1.2.3\n\n- New.\n\n## 1.2.2\n"
TS, INIT = 'export const VERSION = "1.2.3";\n', '__version__ = "1.2.3"\n'
OLD = ("1.2.3", "1.2.2")


def run(pkg: str = PKG, py: str = PY, log: str = LOG, ts: str = TS, init: str = INIT, version: str = "1.2.3") -> list[str]:
    return problems(version, pkg, py, {"CHANGELOG.md": log}, {"index.ts": ts, "__init__.py": init})


CASES = [
    ("all agree", run(), 0),
    ("npm is behind", run(pkg=PKG.replace(*OLD)), 1),
    ("PyPI is behind", run(py=PY.replace(*OLD)), 1),
    ("the changelog starts at an older version", run(log="# Changelog\n\n## 1.2.2\n"), 1),
    ("the JavaScript constant is behind", run(ts=TS.replace(*OLD)), 1),
    ("the Python constant is behind", run(init=INIT.replace(*OLD)), 1),
    ("a constant is missing", run(ts="", init=""), 2),
    ("asked for a version nobody states", run(version="1.2.4"), 5),
    ("not a version", run(version="1.2.3; echo hi"), 1),
]
bad = [f"{name}: expected {want} problems, got {got}" for name, got, want in CASES if len(got) != want]
print("\n".join(bad) if bad else f"{len(CASES)} cases right")
sys.exit(1 if bad else 0)
