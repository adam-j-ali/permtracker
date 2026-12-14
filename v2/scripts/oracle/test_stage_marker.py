"""The deploy's staged-release helpers (stage, release, unstage), lifted out of bin/permtracker-deploy and run against
stubs, as test_deploy_guard.py runs restore_idle (the rest of the script needs Linux)."""
import os, pathlib, subprocess, sys, tempfile

SCRIPT = pathlib.Path(__file__).parent / "bin/permtracker-deploy"
TEXT = SCRIPT.read_text()
failures = 0


def check(ok, what, detail=""):
    global failures
    failures += not ok
    print(("  ok   " if ok else "  FAIL ") + what + ("" if ok else f" ({detail})"))


def lifted(name):
    start = TEXT.index(name + "(){")
    return TEXT[start:TEXT.index("\n}\n", start) + 3]


def run(marker, active, prev=True):
    tmp = pathlib.Path(tempfile.mkdtemp())
    for d in ("slots", "releases/old-1", "releases/old-1.w2", "releases/new-2", "releases/new-2.w2"):
        (tmp / d).mkdir(parents=True, exist_ok=True)
    os.symlink(tmp / "releases/new-2", tmp / "slots/green")
    os.symlink(tmp / "releases/new-2.w2", tmp / "slots/green2")
    p1 = str(tmp / "releases/old-1") if prev else "-"
    p2 = str(tmp / "releases/old-1.w2") if prev else "-"
    if marker:
        (tmp / "staged").write_text(marker.format(p1=p1, p2=p2) + "\n")
    stubs = (
        f'A="{tmp}"\nSTAGED="$A/staged"\nactive={active}\n'
        'stop_copy(){ echo "stop $1"; }\nsystemctl(){ echo "systemctl $*"; }\n'
        'healthy(){ return 0; }\nport_of(){ echo 3002; }\nlog(){ echo "log $*"; }\n'
    )
    body = (stubs + lifted("restore_idle") + lifted("staged_unreleased") + lifted("unstage_current")
            + 'if staged_unreleased; then echo before=unreleased; else echo before=none; fi\n'
            + '[ -f "$STAGED" ] && unstage_current\n'
            + 'if staged_unreleased; then echo after=unreleased; else echo after=none; fi\n')
    r = subprocess.run(["bash", "-c", body], capture_output=True, text=True, timeout=30)
    s1 = os.readlink(tmp / "slots/green") if os.path.lexists(tmp / "slots/green") else None
    return r.returncode, r.stdout + r.stderr, s1, (tmp / "staged").exists()


rc, out, s1, left = run("new-2 green {p1} {p2} 1", active="blue")
check("before=unreleased" in out, "a release staged on the copy that doesn't serve is unreleased", out)
check(s1 and s1.endswith("old-1") and "systemctl restart permtracker-web@green" in out and not left
      and "after=none" in out and "unstaged new-2" in out,
      "unstage puts the idle slot back on the release before, restarts it, and drops the marker", out)

rc, out, s1, left = run("new-2 green {p1} {p2} 1", active="green")
check("before=none" in out, "a staged release that already serves traffic isn't unreleased (rollback isn't held)", out)
check(s1 and s1.endswith("new-2") and "systemctl" not in out and not left,
      "and unstage only drops its marker, never touching the live copy", out)

rc, out, s1, left = run("new-2 green {p1} {p2} 0", active="blue", prev=False)
check(s1 is None and "stays empty" in out and not left,
      "a slot that held nothing before the stage is emptied again", out)

rc, out, s1, left = run("", active="blue")
check("before=none" in out and "after=none" in out and s1.endswith("new-2"), "no marker: nothing staged, nothing done", out)

print(f"\n{failures} failure(s)")
sys.exit(1 if failures else 0)
