#!/usr/bin/env python3
"""audit_badges.py names a badge with no figure, never one whose publisher stopped, and never passes on an empty read."""
import sys

from audit_badges import problems


def row(kind: str, unavailable: bool, stopped: bool) -> str:
    flag = {True: "true", False: "false"}
    return (f'{{\\"kind\\":\\"{kind}\\",\\"group\\":\\"g\\",\\"label\\":\\"l\\",\\"href\\":\\"/h\\",'
            f'\\"unavailable\\":{flag[unavailable]},\\"stopped\\":{flag[stopped]},\\"variants\\":[]}}')


def test_names_only_the_empty_ones() -> None:
    page = "x".join([row("perm-queue", False, False), row("perm-audits", True, True), row("bulletin-f1-india", True, False)])
    assert problems(page) == (3, ["bulletin-f1-india"])


def test_nothing_read_is_no_pass() -> None:
    assert problems("<html></html>") == (0, [])


if __name__ == "__main__":
    test_names_only_the_empty_ones()
    test_nothing_read_is_no_pass()
    print("ok")
    sys.exit(0)
