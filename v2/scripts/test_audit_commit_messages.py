#!/usr/bin/env python3
"""scripts/audit_commit_messages.py: each new commit message is read against the private list, the message-only words
and the trackers /compare names, in a scratch repository with a planted list (no private list is needed, so this runs
anywhere).

    python3 scripts/test_audit_commit_messages.py
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_commit_messages as acm  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


RIVALS_TS = '''const AA = "https://alpha-tracker.example";
const BB = "https://www.betaqueue.example";

export const RIVALS: readonly Tracker[] = [
  {
    slug: "alpha",
    name: "Alpha Tracker",
    url: AA,
    cells: {
      lookup: { mark: "partial", note: "x", evidence: { url: AA, quote: "y" } },
    },
  },
  {
    slug: "beta",
    name: "BetaQueue",
    url: BB,
  },
];

export const OURS = [
  {
    name: "Not A Rival",
  },
];
'''


def git(root: Path, *args: str, stdin: str | None = None) -> str:
    env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t",
           "GIT_COMMITTER_EMAIL": "t@example.com", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=True, input=stdin, env=env).stdout


def main() -> int:
    print("rival names from /compare's list:")
    names = acm.rival_names(RIVALS_TS)
    check("names and hosts in RIVALS, nothing from the arrays after it",
          names == ["Alpha Tracker", "BetaQueue", "alpha-tracker.example", "betaqueue.example"], str(names))
    real = acm.rival_names((Path(__file__).resolve().parent.parent / "src/lib/compare/rivals.ts").read_text())
    check("the real list gives every tracker's name", len([n for n in real if "." not in n]) >= 6, str(len(real)))

    print("one message:")
    words = acm.Words(private=["SecretReader"], rivals=names)
    cases = [
        ("a clean message", "fix(uscis): the receipt page loads faster\n\nCo-Authored-By: someone", []),
        ("a private term", "feat(data): SecretReader reads the groups hourly", ["SecretReader"]),
        ("a private term is matched as written", "feat(data): secretreader reads", []),
        ("a private term inside a longer word is not one", "feat: SecretReaders", []),
        ("the sample's machinery word", "perf(uscis): the kit's morning files load in two minutes", ["kit"]),
        ("the machinery word in capitals", "Kit: pulls typed numbers", ["Kit"]),
        ("the machinery word inside another word is not one", "chore: the toolkit and a kitchen", []),
        ("a tracker's name", "feat(compare): Alpha Tracker and BetaQueue scored", ["Alpha Tracker", "BetaQueue"]),
        ("a tracker's address", "docs: read www.betaqueue.example today", ["betaqueue.example"]),
        ("git's comment lines are not the message", "fix: a thing\n# the kit is mentioned only in a comment", []),
    ]
    for name, message, want in cases:
        got = acm.found_in(message, words)
        check(name, got == want, f"got {got}")

    print("commits in a range, and git's pre-push lines:")
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        git(root, "init", "-q", "-b", "main")
        (root / "a.txt").write_text("1\n")
        git(root, "add", ".")
        git(root, "commit", "-q", "-m", "chore: start")
        base = git(root, "rev-parse", "HEAD").strip()
        for i, msg in enumerate(["fix: a clean change", "feat: what the kit sends", "feat: BetaQueue compared"]):
            (root / "a.txt").write_text(f"{i + 2}\n")
            git(root, "commit", "-q", "-am", msg)
        head = git(root, "rev-parse", "HEAD").strip()
        flagged = acm.audit_commits(root, acm.commits_in(root, f"{base}..{head}"), words)
        check("each message that names something is flagged, the clean one isn't",
              [f.split(" ", 1)[1] for f in flagged] == ["names 'BetaQueue'", "names 'kit'"], str(flagged))
        lines = f"refs/heads/main {head} refs/heads/main {base}\n"
        check("pre-push lines give the same commits", acm.commits_from_pre_push(root, lines) == acm.commits_in(root, f"{base}..{head}"))
        check("a deleted branch in the pre-push lines gives none",
              acm.commits_from_pre_push(root, f"(delete) {acm.ZERO} refs/heads/old {head}\n") == [])
        msg = root / "MSG"
        msg.write_text("feat: the kit again\n")
        check("the commit-msg mode refuses a message naming something",
              acm.main(["--message-file", str(msg)], words=words) == 1)
        msg.write_text("feat: a plain message\n")
        check("the commit-msg mode passes a plain message", acm.main(["--message-file", str(msg)], words=words) == 0)
        check("the range mode fails a range with a flagged commit",
              acm.main(["--range", f"{base}..{head}", "--root", str(root)], words=words) == 1)
        check("the range mode passes a clean range",
              acm.main(["--range", f"{base}..{base}", "--root", str(root)], words=words) == 0)

    print("the private list:")
    with tempfile.TemporaryDirectory() as d:
        listed = Path(d) / "terms.txt"
        listed.write_text("# a note\nSecretReader\n\n")
        check("read from the file PRIVATE_TERMS names, notes and blanks skipped", acm.read_private(listed) == ["SecretReader"])
        check("no list on this machine is no private terms, never an error", acm.read_private(Path(d) / "none.txt") == [])

    print(f"{len(failures)} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
