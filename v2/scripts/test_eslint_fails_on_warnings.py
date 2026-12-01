#!/usr/bin/env python3
"""eslint fails on a warning wherever it gates a push: GitHub's eslint job and pnpm check.

    python3 scripts/test_eslint_fails_on_warnings.py

eslint's warnings went from 127 to 0 on Nov 25 2026, but both gates passed with
warnings listed, so four came back by Dec 1 with nothing failing. Each gate's
eslint line must carry --max-warnings 0, must not swallow eslint's exit code
(`|| true`, `2>/dev/null`, a pipe), and must not pass a format ESLint core
removed (--format unix or compact exits 2, which a swallowed exit reads as a pass).
GitHub's job lints the whole tree, so the scripts, the extension and the SDK
stay at zero as well as the site and Convex.
"""
from __future__ import annotations

import pathlib
import re
import sys

V2 = pathlib.Path(__file__).resolve().parent.parent
REPO = V2.parent
WORKFLOW = REPO / ".github" / "workflows" / "test.yml"
CHECK = V2 / "scripts" / "check.sh"


def eslint_lines(text: str) -> list[str]:
    """Every command that runs eslint (not a comment, an echo or a step's name), with its continuation lines joined."""
    joined = re.sub(r"\\\n\s*", " ", text)
    out = []
    for line in joined.splitlines():
        s = " ".join(line.split())
        if s.startswith("#"):
            continue
        if re.search(r"(?:^|run:\s*|&&\s*|;\s*)(?:pnpm exec |npx |pnpm dlx )?eslint(?=\s|$)", s):
            out.append(s.removeprefix("run:").strip())
    return out


def problems(line: str) -> list[str]:
    found = []
    if not re.search(r"--max-warnings(?:=|\s+)0(?:\s|$)", line):
        found.append("no --max-warnings 0, so a warning passes")
    if re.search(r"\|\|\s*(?:true|:)|2>\s*/dev/null|(?<!\|)\|(?!\|)", line):
        found.append("its exit code is swallowed or piped away")
    if re.search(r"--format[= ](?:unix|compact)\b", line):
        found.append("a format ESLint core removed (exits 2)")
    return found


def lint_job_target(workflow: str) -> str | None:
    """The paths GitHub's `lint` job hands eslint, from its `run: pnpm exec eslint ...` step."""
    job = re.search(r"^  lint:\n((?:(?!  \S).*\n|\s*\n)*)", workflow, re.M)
    if not job:
        return None
    run = re.search(r"run: pnpm exec eslint([^\n]*)", job.group(1))
    if not run:
        return None
    words = run.group(1).split()
    paths = [w for i, w in enumerate(words) if not w.startswith("-") and not (i and words[i - 1] == "--max-warnings")]
    return " ".join(paths)


def main() -> int:
    failures: list[str] = []

    # The checker first: it must flag each shape that lets a warning through and pass the one that doesn't.
    for bad in ("pnpm exec eslint src convex",
                "pnpm exec eslint --max-warnings 0 src || true",
                "pnpm exec eslint --max-warnings 0 --format unix src",
                "pnpm exec eslint --max-warnings 0 src 2>/dev/null",
                "pnpm exec eslint --max-warnings 0 src | tail -5",
                "pnpm exec eslint --max-warnings 10 src"):
        if not problems(bad):
            failures.append(f"the checker passed a line that lets warnings through: {bad}")
    for good in ("pnpm exec eslint --max-warnings 0 .", "pnpm exec eslint --cache --max-warnings=0 $lintable"):
        if problems(good):
            failures.append(f"the checker flagged a line that fails on a warning: {good} ({problems(good)})")
    if eslint_lines("# eslint here\necho eslint\n  pnpm exec eslint \\\n    --max-warnings 0 $x\n") != ["pnpm exec eslint --max-warnings 0 $x"]:
        failures.append("the line reader missed a continued eslint line or read a comment")

    for path in (WORKFLOW, CHECK):
        text = path.read_text(encoding="utf-8")
        lines = eslint_lines(text)
        rel = path.relative_to(REPO)
        if not lines:
            failures.append(f"{rel}: runs no eslint at all")
        for line in lines:
            for p in problems(line):
                failures.append(f"{rel}: {p}: {line}")

    target = lint_job_target(WORKFLOW.read_text(encoding="utf-8"))
    if target is None:
        failures.append("test.yml: no `lint` job with a `run: pnpm exec eslint` step")
    elif target != ".":
        failures.append(f"test.yml: the eslint job lints {target!r}, not the whole tree ('.')")

    if failures:
        print("FAIL")
        for f in failures:
            print(f"  {f}")
        return 1
    print("ok: GitHub's eslint job and pnpm check fail on any warning")
    return 0


if __name__ == "__main__":
    sys.exit(main())
