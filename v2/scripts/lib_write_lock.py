"""One writer at a time among our own jobs, waiting asleep.

sqld (0.24.33) queues writers inside itself, and a writer left waiting past five seconds behind a slot nobody takes spins
on the processor until the server is restarted (connection_manager.rs; the site stopped writing for 19 minutes on
Dec 30 2026). Jobs on the server queue here instead, on a file lock: a waiter sleeps in the kernel and sqld never sees
it. Writers outside the server (the site's copies, GitHub's runners) aren't held by this.

The lock is never the reason a job fails: after WAIT_S, or if the file can't be opened, the request goes ahead.
"""

from __future__ import annotations

import fcntl
import os
import threading
from collections.abc import Iterator
from contextlib import contextmanager

# The longest ordinary write requests in the loads' logs ran 4 to 8 s (the public figures' table swap, a quarterly
# file's 2,000 rows), so a minute covers several in a row. Past it (an index build) a writer stops queuing.
WAIT_S = 60.0


def _say(why: str) -> None:
    print(f"  [db] write lock {why}; writing without it", flush=True)


def _take(path: str, wait_s: float) -> int | None:
    """The locked file's descriptor, or None when it couldn't be had."""
    try:
        fd = os.open(path, os.O_RDONLY | os.O_CREAT, 0o666)
    except OSError as e:
        _say(f"{path} can't be opened ({e})")
        return None
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fd
    except BlockingIOError:
        pass
    # flock has no time limit of its own: a thread waits in the kernel, and whichever of the two gives up first closes.
    got, guard, abandoned = threading.Event(), threading.Lock(), []

    def wait() -> None:
        fcntl.flock(fd, fcntl.LOCK_EX)
        with guard:
            if abandoned:
                os.close(fd)
            else:
                got.set()

    threading.Thread(target=wait, daemon=True).start()
    got.wait(wait_s)
    with guard:
        if got.is_set():
            return fd
        abandoned.append(True)
    _say(f"still held after {wait_s:g} s")
    return None


@contextmanager
def write_turn(path: str | None, wait_s: float = WAIT_S) -> Iterator[None]:
    """Hold `path`'s lock for the block; no path, no lock."""
    fd = _take(path, wait_s) if path else None
    try:
        yield
    finally:
        if fd is not None:
            os.close(fd)
