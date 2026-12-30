"""What a root job does in a folder the site's account owns, done as that account.

The website and the data loads run as `permtracker`, which owns health/, repo/, secrets/, the databases' folders and the
releases. A link planted there must never lead root's read, append or delete to another file on the server, so root
asks as that account: the kernel then refuses whatever the account itself couldn't do. Run by anyone but root (the
tests, a Mac), each call acts directly.

Installed as /usr/local/lib/permtracker/site_files.py. scripts/oracle/test_root_writes.py holds every root job to it.
"""
from __future__ import annotations

import os
import subprocess

SITE_USER = "permtracker"


def as_site(cmd: list[str]) -> list[str]:
    return ["runuser", "-u", SITE_USER, "--", *cmd] if os.geteuid() == 0 else cmd


def run(cmd: list[str], data: str | None = None) -> str:
    """One command as the site's account; its output, or OSError with its complaint."""
    done = subprocess.run(as_site(cmd), input=data, capture_output=True, text=True, errors="replace")
    if done.returncode:
        raise OSError(f"{cmd[0]} exited {done.returncode}: {done.stderr.strip()[:200]}")
    return done.stdout


def read(path: os.PathLike | str) -> str:
    return run(["cat", "--", str(path)])


def append(path: os.PathLike | str, text: str) -> None:
    run(["sh", "-c", 'cat >> "$1"', "append", str(path)], text)
