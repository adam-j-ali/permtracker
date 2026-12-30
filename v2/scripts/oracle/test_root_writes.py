#!/usr/bin/env python3
"""A root job never writes, reads a key or runs code where the site's account could plant something.

The website and the data loads run as `permtracker`, which owns most of /srv/permtracker. A link or a file it plants
there must not steer a job that runs as root. So in every job root starts (a unit with no User=, and the deploy key's
sudo), a write, a delete, a permission change, a key read or a run of code under a folder of the site's is done as the
site's account: `"${SITE[@]}"` or runuser in bash, site_files (lib/site_files.py) in Python. ROOTS_OWN below are the
places under /srv/permtracker that only root writes (the ownership the README sets).

It reads the scripts, so it sees paths a script spells out (through its own variables), not ones that only arrive as a
function's arguments.

Run: python3 scripts/oracle/test_root_writes.py
"""
from __future__ import annotations

import ast
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
SRV = "/srv/permtracker"
# Folders only root writes, and any file directly in app/ (active, live, staged, the prune's lock).
ROOTS_OWN = re.compile(rf"^{SRV}(/(db-auth|app/(env|slots|incoming))(/.*)?|/app/[^/]+\.[^/]*|/app/(active|live|staged)|/app)?$")
SITE_OWNED_APP = ("releases", "shared", "exports", "page-cache")


def sites(path: str) -> bool:
    """Whether a path is one the site's account can write (or plant a link in)."""
    if not path.startswith(SRV):
        return False
    parts = path[len(SRV):].strip("/").split("/")
    if parts[:1] == ["app"] and len(parts) > 1 and parts[1].split("*")[0] in SITE_OWNED_APP:
        return True
    return not ROOTS_OWN.match(path)


# ── Python ───────────────────────────────────────────────────────────────

WRITES = {"write_text", "write_bytes", "unlink", "rename", "mkdir", "touch", "chmod", "symlink_to", "rmdir", "replace"}
OS_WRITES = {"replace", "remove", "unlink", "rename", "chmod", "chown", "makedirs", "mkdir", "symlink", "rmdir", "link"}


class Python:
    def __init__(self, source: str) -> None:
        self.tree = ast.parse(source)
        self.env: dict[str, str] = {}
        self.funcs = {n.name: n for n in ast.walk(self.tree) if isinstance(n, ast.FunctionDef)}
        # What each name of a written-out table holds, so `row["folder"]` is that column and not the whole row.
        self.keys = {k.value: v.value for d in ast.walk(self.tree) if isinstance(d, ast.Dict)
                     for k, v in zip(d.keys, d.values)
                     if isinstance(k, ast.Constant) and isinstance(v, ast.Constant) and isinstance(v.value, str)}
        for _ in range(4):  # values flow through assignments, loops and calls
            self._bind()

    def path(self, n: ast.AST | None) -> str:
        """What a path expression spells, "*" for a part that can't be known; "" when it isn't one."""
        if isinstance(n, ast.Constant):
            return n.value if isinstance(n.value, str) else ""
        if isinstance(n, ast.Name):
            return self.env.get(n.id, "")
        if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Div):
            left = self.path(n.left)
            return left and f"{left}/{self.path(n.right) or '*'}"
        if isinstance(n, ast.JoinedStr):
            return "".join(self.path(v.value if isinstance(v, ast.FormattedValue) else v) or "*" for v in n.values)
        if isinstance(n, ast.Subscript):
            key = n.slice.value if isinstance(n.slice, ast.Constant) else None
            return self.keys[key] if key in self.keys else self.path(n.value)
        if isinstance(n, (ast.List, ast.Tuple, ast.Dict)):
            items = n.values if isinstance(n, ast.Dict) else n.elts
            return next((p for p in map(self.path, items) if p.startswith(SRV)), "")
        if isinstance(n, ast.Attribute):
            return self.path(n.value) if n.attr == "parent" else ""
        if isinstance(n, ast.Call):
            name = n.func.attr if isinstance(n.func, ast.Attribute) else getattr(n.func, "id", "")
            if name == "get" and len(n.args) == 2:
                return self.path(n.args[1])
            if name in ("Path", "str", "sorted", "list", "realpath", "int") and n.args:
                return self.path(n.args[0])
            if name == "join" and n.args:
                return "/".join(self.path(a) or "*" for a in n.args)
            if isinstance(n.func, ast.Attribute) and name in ("with_name", "with_suffix", "resolve"):
                return self.path(n.func.value)
            if isinstance(n.func, ast.Attribute) and name in ("iterdir", "glob", "rglob"):
                base = self.path(n.func.value)
                return base and f"{base}/*"
        return ""

    def _set(self, target: ast.AST, value: str) -> None:
        if isinstance(target, ast.Name) and value.startswith("/") and not sites(self.env.get(target.id, "")):
            self.env[target.id] = value

    def _bind(self) -> None:
        for n in ast.walk(self.tree):
            if isinstance(n, ast.Assign):
                for t in n.targets:
                    self._set(t, self.path(n.value))
            elif isinstance(n, ast.AnnAssign) and n.value:
                self._set(n.target, self.path(n.value))
            elif isinstance(n, (ast.For, ast.comprehension)):
                self._set(n.target, self.path(n.iter))
            elif isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in self.funcs:
                for param, arg in zip(self.funcs[n.func.id].args.args, n.args):
                    self._set(ast.Name(id=param.arg), self.path(arg))

    def problems(self) -> list[tuple[int, str]]:
        out = []
        for n in ast.walk(self.tree):
            if not isinstance(n, ast.Call):
                continue
            f = n.func
            attr = f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", "")
            owner = f.value.id if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name) else ""
            if owner == "site_files":
                continue
            args = [self.path(a) for a in n.args]
            receiver = self.path(f.value) if isinstance(f, ast.Attribute) else ""
            mode = ""
            if attr == "open":
                at = 0 if receiver else 1
                mode = next((self.path(k.value) for k in n.keywords if k.arg == "mode"), args[at] if len(args) > at else "r")
            hit = ""
            if attr in WRITES and sites(receiver):
                hit = f"{attr} on {receiver}"
            elif owner == "os" and attr in OS_WRITES and any(map(sites, args)):
                hit = f"os.{attr} on {args}"
            elif owner == "shutil" and attr in ("rmtree", "copy", "copy2", "copyfile", "copytree", "move") and any(map(sites, args)):
                hit = f"shutil.{attr} on {args}"
            elif attr in ("read_text", "read_bytes") and "/secrets/" in receiver:
                hit = f"reads the key {receiver}"
            elif attr == "open":
                target = receiver or (args[0] if args else "")
                if (sites(target) and any(c in mode for c in "wax+")) or "/secrets/" in target:
                    hit = f"opens {target} ({mode})"
            elif owner == "path" and isinstance(f.value, ast.Attribute) and attr in ("insert", "append"):
                pass
            elif attr in ("insert", "append") and isinstance(f, ast.Attribute) and ast.unparse(f.value) == "sys.path":
                if any(map(sites, args)):
                    hit = f"imports code from {args}"
            elif owner == "subprocess" and n.args and sites(self.path(n.args[0])):
                hit = f"runs {self.path(n.args[0])}"
            if hit:
                out.append((n.lineno, hit))
        return out


# ── bash ─────────────────────────────────────────────────────────────────

VAR = re.compile(r"\$\{?([A-Za-z_]\w*|\d)(?::[?-][^}]*)?\}?")
ASSIGN = re.compile(r"(?:^|;\s*|\s)([A-Za-z_]\w*)=(\"[^\"]*\"|[^\s;\"()]+)")
CHANGES = re.compile(r"(?:^|[;&|({]\s*|\bthen\s+|\bdo\s+|\bxargs\b[^|;]*?\s)(rm|mv|cp|ln|chown|chmod|touch|mkdir|install|tee|truncate)\b([^;|&]*)")
REDIRECT = re.compile(r"(?<![<=-])(?:\d|&)?>>?\s*(\"[^\"]+\"|[^\s;|&)\"']+)")
RUNS = re.compile(r"(?:^|[;&|(]\s*)(?:source|\.|bash|sh|python3|node)\s+((?:-\S+\s+)*)(\"[^\"]+\"|[^\s;|&)]+)")
READS = re.compile(r"\b(?:cat|head|tail|sed|awk)\b[^;|]*?/secrets/")
AS_SITE = re.compile(r'"\$\{SITE\[@\]\}"|\brunuser\b')


def bash_problems(source: str) -> list[tuple[int, str]]:
    lines: list[tuple[int, str]] = []
    held, start = "", 0
    for i, raw in enumerate(source.splitlines(), 1):
        line = "" if raw.lstrip().startswith("#") else raw
        start = start or i
        if line.endswith("\\"):
            held += line[:-1]
            continue
        lines.append((start, held + line))
        held, start = "", 0

    env: dict[str, str] = {}

    def expand(text: str) -> str:
        for _ in range(3):
            text = VAR.sub(lambda m: env.get(m.group(1), "*"), text)
        return text.replace('"', "").replace("'", "")

    out: list[tuple[int, str]] = []
    as_site = waiting = False  # after `exec "${SITE[@]}" ...` the rest of that branch is the site account's
    for no, line in lines:
        for name, value in ASSIGN.findall(line):
            got = expand(value)
            if got.startswith("/"):
                env[name] = got
        if waiting and line.strip() == "fi":
            as_site, waiting = True, False
            continue
        if re.search(r'\bexec "\$\{SITE\[@\]\}"', line):
            if line.rstrip().endswith("fi"):
                as_site = True
            else:
                waiting = True
            continue
        if line.strip().endswith(";;"):
            as_site = False
        if as_site:
            continue
        # Each command of the line on its own, so one that's handed to the site's account doesn't cover its neighbours.
        for part in re.split(r"(?<!\|)\|(?!\|)|&&|\|\||;", line):
            if AS_SITE.search(part):
                continue
            hits = [f"{cmd} on {word}" for cmd, rest in CHANGES.findall(part)
                    for word in map(expand, re.findall(r'"[^"]*"|[^\s"]+', rest)) if sites(word)]
            hits += [f"writes {t}" for t in map(expand, REDIRECT.findall(part)) if sites(t)]
            hits += [f"runs {t}" for t in (expand(m[1]) for m in RUNS.findall(part)) if sites(t)]
            if "find " in part and "-delete" in part and any(map(sites, map(expand, part.split()))):
                hits.append("find -delete")
            if READS.search(expand(part)):
                hits.append("reads a key")
            out += [(no, h) for h in hits]
    return out


# ── which jobs root starts ───────────────────────────────────────────────

def root_jobs() -> tuple[set[str], list[str]]:
    """The scripts of bin/ that root starts, and any root unit that starts something else."""
    jobs, strange = set(), []
    for unit in sorted((HERE / "systemd").glob("*.service")):
        text = unit.read_text()
        if re.search(r"^User=", text, re.M):
            continue
        for command in re.findall(r"^Exec\w+=[-+!@]*(.+)$", text, re.M):
            name = pathlib.PurePosixPath(command.split()[0]).name
            if (HERE / "bin" / name).is_file():
                jobs.add(name)
            else:
                strange.append(f"{unit.name}: {command}")
    for command in re.findall(r"NOPASSWD:\s*(\S+)", (HERE / "systemd" / "sudoers-permtracker-deploy").read_text()):
        jobs.add(pathlib.PurePosixPath(command).name)
    return jobs, strange


def problems(name: str, source: str) -> list[tuple[int, str]]:
    return Python(source).problems() if "python" in source.split("\n", 1)[0] else bash_problems(source)


def main() -> int:
    failures: list[str] = []

    def check(ok: bool, msg: str) -> None:
        print(("  ok   " if ok else "  FAIL ") + msg)
        if not ok:
            failures.append(msg)

    jobs, strange = root_jobs()
    check({"permtracker-watchdog", "permtracker-deploy", "permtracker-alarm", "permtracker-defend", "permtracker-perf",
           "permtracker-db-refresh", "permtracker-backup-server"} <= jobs, f"the root jobs are found ({sorted(jobs)})")
    check(not strange, f"every root unit starts a script this test reads ({strange})")
    for name in sorted(jobs):
        found = problems(name, (HERE / "bin" / name).read_text())
        check(not found, f"{name} touches nothing of the site's as root"
              + "".join(f"\n         line {n}: {what}" for n, what in found))

    # Each way of getting it wrong, put back: a checker that flags nothing proves nothing.
    python = "#!/usr/bin/env python3\nimport os, pathlib, shutil, subprocess, sys\nAPP = pathlib.Path('/srv/permtracker')\n" \
             "HEALTH = APP / 'health'\n"
    bash = "#!/bin/bash\nA=/srv/permtracker/app\nB=/srv/permtracker/backups\n"
    for what, source in (
            ("an append to health/", python + "(HEALTH / 'repairs.log').open('a').write('x')\n"),
            ("a write then rename in health/", python + "t = (HEALTH / 'x.json').with_suffix('.tmp')\nt.write_text('x')\n"),
            ("a path handed to a function", python + "def f(p):\n    os.replace('/tmp/a', p)\nf(HEALTH / 'x')\n"),
            ("a release's cache removed", python + "for r in (APP / 'app' / 'releases').iterdir():\n    shutil.rmtree(r / 'c')\n"),
            ("code imported from the checkout", python + "sys.path.insert(0, str(APP / 'repo' / 'v2' / 'scripts'))\n"),
            ("a key read as root", python + "(APP / 'secrets' / 'db_rw.jwt').read_text()\n"),
            ("a redirect into backups/", bash + 'echo ok > "$B/SERVER_OK"\n'),
            ("a chown in backups/", bash + 's="$B/x.cms"\nchown permtracker "$s"\n'),
            ("a delete under releases/", bash + 'ls | while read -r r; do rm -rf "$A/releases/$r"; done\n'),
            ("a shared folder pruned", bash + 'find "$A/shared/_next/static" -mtime +21 -delete\n'),
            ("a key read by the shell", bash + "t=$(cat /srv/permtracker/secrets/db_ro.jwt)\n"),
            ("the checkout's script run", bash + "python3 /srv/permtracker/repo/v2/scripts/x.py\n")):
        check(bool(problems("probe", source)), f"put back, it's caught: {what}")
    for what, source in (
            ("the same delete as the site's account", bash + 'SITE=(runuser -u permtracker --)\n"${SITE[@]}" rm -rf "$A/releases/x"\n'),
            ("root's own files", bash + 'echo blue > "$A/active"\nln -sfn x "$A/slots/blue"\n'),
            ("an append through site_files", python + "import site_files\nsite_files.append(HEALTH / 'repairs.log', 'x')\n"),
            ("root's own state", python + "pathlib.Path('/var/lib/x/state').write_text('x')\n")):
        check(not problems("probe", source), f"allowed: {what}")

    print(f"\n{len(failures)} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
