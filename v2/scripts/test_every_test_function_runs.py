#!/usr/bin/env python3
"""Every test function in the data scripts' own test files is called (Dec 8 2026).

Most scripts/test_*.py files run themselves: a main() that names each test function by hand, and pnpm check runs the
file. A test added without its name in that list never runs, and the file still passes. Twice on Dec 8 2026 a new test
nearly went in that way. This reads each such file and fails on any `def test_...` named nowhere else in it. Files that
find their tests themselves (globals(), inspect) run every one and are left out.

    python3 scripts/test_every_test_function_runs.py
"""
from __future__ import annotations

import glob
import os
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
FINDS_ITS_OWN = re.compile(r"globals\(\)|inspect\.getmembers|startswith\([\"']test_[\"']\)")


def never_called(text: str) -> list[str]:
    """The test functions a self-running test file defines and never names again."""
    if not re.search(r"^def main\(|__main__", text, re.M) or FINDS_ITS_OWN.search(text):
        return []
    return [name for name in re.findall(r"^def (test_\w+)\(", text, re.M)
            if len(re.findall(rf"\b{name}\b", text)) < 2]


def scan(root: str) -> dict[str, list[str]]:
    found = {}
    for path in sorted(glob.glob(os.path.join(root, "test_*.py")) + glob.glob(os.path.join(root, "oracle", "test_*.py"))):
        with open(path, encoding="utf-8") as f:
            missing = never_called(f.read())
        if missing:
            found[os.path.relpath(path, root)] = missing
    return found


def main() -> int:
    fails = 0
    # The check finds a test left out of a hand-written list, and passes one that's listed or found by the file itself.
    left_out = "def test_a():\n    pass\n\ndef test_b():\n    pass\n\ndef main():\n    test_a()\n\nif __name__ == '__main__':\n    main()\n"
    listed = left_out.replace("    test_a()\n", "    test_a()\n    test_b()\n")
    by_itself = left_out.replace("    test_a()\n", "    [f() for n, f in globals().items() if n.startswith('test_')]\n")
    for text, want, what in ((left_out, ["test_b"], "a test left out of main() is found"),
                             (listed, [], "a listed test passes"),
                             (by_itself, [], "a file that finds its own tests passes")):
        got = never_called(text)
        ok = got == want
        fails += not ok
        print(("ok   " if ok else "FAIL ") + f"{what}: {got}")
    with tempfile.TemporaryDirectory() as tmp:
        with open(os.path.join(tmp, "test_x.py"), "w") as f:
            f.write(left_out)
        ok = scan(tmp) == {"test_x.py": ["test_b"]}
        fails += not ok
        print(("ok   " if ok else "FAIL ") + "the scan reads a folder's test files")

    found = scan(HERE)
    for path, names in found.items():
        print(f"FAIL {path}: never called: {', '.join(names)}")
    fails += len(found)
    if not found:
        print(f"ok   every test function in {len(glob.glob(os.path.join(HERE, 'test_*.py')))} test files is called")
    print(f"\n{fails} failure(s)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
