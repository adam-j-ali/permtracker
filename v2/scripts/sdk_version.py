#!/usr/bin/env python3
"""The two code packages state the version about to be published, and both changelogs name it.

    python3 scripts/sdk_version.py 0.8.1

Run by .github/workflows/publish-sdk.yml before anything is built. A published version can never be replaced on npm or
PyPI, so a mismatch stops the run here.
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
VERSION = re.compile(r"\d+\.\d+\.\d+")


def problems(version: str, package_json: str, pyproject: str, changelogs: dict[str, str],
             constants: dict[str, str] | None = None) -> list[str]:
    """Everything that disagrees with `version`, in plain words; empty when all of it agrees."""
    if not VERSION.fullmatch(version):
        return [f"{version!r} isn't a version like 0.8.1"]
    out = []
    npm = json.loads(package_json).get("version")
    if npm != version:
        out.append(f"sdk/package.json says {npm}")
    found = re.search(r'^version\s*=\s*"([^"]+)"', pyproject, re.M)
    if not found or found.group(1) != version:
        out.append(f"sdk-python/pyproject.toml says {found.group(1) if found else 'nothing'}")
    for name, text in changelogs.items():
        newest = re.search(r"^## (\S+)", text, re.M)
        if not newest or newest.group(1) != version:
            out.append(f"{name} starts at {newest.group(1) if newest else 'nothing'}")
    for name, text in (constants or {}).items():
        said = re.search(r'^(?:export const VERSION|__version__) = "([^"]+)"', text, re.M)
        if not said or said.group(1) != version:
            out.append(f"{name} says {said.group(1) if said else 'nothing'}")
    return out


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("usage: sdk_version.py <version>")
        return 2
    logs = {f"{d}/CHANGELOG.md": (ROOT / d / "CHANGELOG.md").read_text() for d in ("sdk", "sdk-python")}
    code = {f: (ROOT / f).read_text() for f in ("sdk/src/index.ts", "sdk-python/permtracker/__init__.py")}
    wrong = problems(argv[0], (ROOT / "sdk/package.json").read_text(),
                     (ROOT / "sdk-python/pyproject.toml").read_text(), logs, code)
    for w in wrong:
        print(f"asked to publish {argv[0]}, but {w}")
    if not wrong:
        print(f"both packages and changelogs say {argv[0]}")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
