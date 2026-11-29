#!/usr/bin/env python3
"""No new commit message names the private machinery or another tracker.

A commit message is public the moment it's pushed, and audit_private_terms.py reads tracked files only. This reads each
new commit's message against three lists: the same private list (audit_private_terms.py reads it from
~/.config/permtracker/private-terms.txt, or the file PRIVATE_TERMS names); the words a message never uses though code
may ("kit", for the USCIS sample's machinery); and every tracker /compare names (src/lib/compare/rivals.ts: each name
and its address), which a message calls "a third party". With no private list on the machine the other two still apply.
Messages already public stay as they are: only commits not yet on origin are read.

    python3 scripts/audit_commit_messages.py                       # this branch's commits not on origin/main
    python3 scripts/audit_commit_messages.py --range BASE..HEAD    # any range (pnpm check passes its base)
    python3 scripts/audit_commit_messages.py --message-file FILE   # one message (the commit-msg hook)
    python3 scripts/audit_commit_messages.py --pre-push            # git's pre-push lines on stdin (the pre-push hook)

The hooks that call it are scripts/hooks/commit-msg and scripts/hooks/pre-push-messages (installed by hand into the
repository's hooks folder; each file says how). scripts/test_audit_commit_messages.py plants a term of each kind.
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional

V2 = Path(__file__).resolve().parent.parent
RIVALS_FILE = V2 / "src" / "lib" / "compare" / "rivals.ts"
PRIVATE_LIST = Path(os.environ.get("PRIVATE_TERMS") or Path.home() / ".config" / "permtracker" / "private-terms.txt")
ZERO = "0" * 40

# Words a message never uses, though code and comments may: matched as whole words, any case.
MESSAGE_ONLY = ["kit"]


@dataclass
class Words:
    private: List[str] = field(default_factory=list)
    rivals: List[str] = field(default_factory=list)
    message_only: List[str] = field(default_factory=lambda: list(MESSAGE_ONLY))


def read_private(path: Path) -> List[str]:
    """The private list, one term a line, `#` for a note. No list on this machine is an empty list."""
    try:
        lines = path.read_text().splitlines()
    except OSError:
        return []
    return [ln.strip() for ln in lines if ln.strip() and not ln.lstrip().startswith("#")]


def rival_names(source: str) -> List[str]:
    """Each tracker's name in RIVALS, then each address its constants name (www. dropped), as rivals.ts writes them."""
    start = source.find("export const RIVALS")
    if start < 0:
        return []
    end = source.find("\n];", start)
    block = source[start:end if end > 0 else len(source)]
    names = re.findall(r'^ {4}name:\s*"([^"]+)"', block, flags=re.M)
    hosts = re.findall(r'^const \w+ = "https?://(?:www\.)?([^/"]+)', source[:start], flags=re.M)
    return names + hosts


def _whole(term: str) -> str:
    left = r"(?<![A-Za-z0-9_])" if re.match(r"\w", term) else ""
    right = r"(?![A-Za-z0-9_])" if re.search(r"\w$", term) else ""
    return left + re.escape(term) + right


def found_in(message: str, words: Words) -> List[str]:
    """The listed words a message holds, in the order they first appear; git's comment lines aren't the message."""
    text = "\n".join(ln for ln in message.splitlines() if not ln.startswith("#"))
    hits = []
    for terms, flags in ((words.private, 0), (words.rivals, 0), (words.message_only, re.I)):
        for t in terms:
            m = re.search(_whole(t), text, flags)
            if m:
                hits.append((m.start(), m.group(0)))
    seen: List[str] = []
    for _, h in sorted(hits):
        if h not in seen:
            seen.append(h)
    return seen


def _git(root: Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=True).stdout


def commits_in(root: Path, rng: str) -> List[str]:
    return [c for c in _git(root, "rev-list", rng).split() if c]


def commits_from_pre_push(root: Path, lines: str) -> List[str]:
    """git's pre-push lines ("<local ref> <local sha> <remote ref> <remote sha>"): the commits each push adds."""
    out: List[str] = []
    for line in lines.splitlines():
        parts = line.split()
        if len(parts) != 4 or parts[1] == ZERO:
            continue
        lsha, rsha = parts[1], parts[3]
        args = [f"{rsha}..{lsha}"] if rsha != ZERO else [lsha, "--not", "--remotes=origin"]
        for c in _git(root, "rev-list", *args).split():
            if c and c not in out:
                out.append(c)
    return out


def audit_commits(root: Path, commits: List[str], words: Words) -> List[str]:
    flagged = []
    for c in commits:
        for term in found_in(_git(root, "log", "-1", "--format=%B", c), words):
            flagged.append(f"{c[:9]} names {term!r}")
    return flagged


def default_words(root: Path) -> Words:
    rivals_file = root / "v2" / "src" / "lib" / "compare" / "rivals.ts"
    if not rivals_file.exists():
        rivals_file = RIVALS_FILE
    try:
        rivals = rival_names(rivals_file.read_text())
    except OSError:
        rivals = []
    return Words(private=read_private(PRIVATE_LIST), rivals=rivals)


def _arg(argv: List[str], name: str) -> Optional[str]:
    return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else None


def main(argv: List[str], words: Optional[Words] = None) -> int:
    root = Path(_arg(argv, "--root") or _git(Path.cwd(), "rev-parse", "--show-toplevel").strip())
    w = words or default_words(root)
    message_file = _arg(argv, "--message-file")
    if message_file:
        hits = found_in(Path(message_file).read_text(), w)
        for h in hits:
            print(f"commit message names {h!r}: the repository is public. Say what changed without it "
                  f"(another tracker is \"a third party\"; the sample's machinery isn't named)", file=sys.stderr)
        return 1 if hits else 0
    if "--pre-push" in argv:
        commits = commits_from_pre_push(root, sys.stdin.read())
    else:
        commits = commits_in(root, _arg(argv, "--range") or "origin/main..HEAD")
    flagged = audit_commits(root, commits, w)
    for f in flagged:
        print(f"FAIL {f}", file=sys.stderr)
    print(f"{len(commits)} new commit messages read, {len(w.private)} private terms, {len(w.rivals)} tracker names, "
          f"{len(flagged)} found")
    if flagged:
        print("Reword before pushing: `git commit --amend` for the newest commit, `git rebase -i` for older ones. "
              "Another tracker is \"a third party\"; the sample's machinery isn't named.", file=sys.stderr)
    return 1 if flagged else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
