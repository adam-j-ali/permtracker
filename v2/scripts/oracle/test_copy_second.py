"""The second copy of a release (bin/permtracker-deploy copy_second), lifted out of the script and run on a small fake
release: the read-only files are hard links to the release's own, and the two folders Next writes while it runs are
real copies, so a page one copy rewrites never changes under the other."""
import os, pathlib, subprocess, tempfile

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


tmp = pathlib.Path(tempfile.mkdtemp())
rel, second = tmp / "rel-1", tmp / "rel-1.w2"
files = {
    "server.js": "server",
    "node_modules/next/index.js": "next",
    ".next/server/chunks/1.js": "chunk",
    ".next/server/app/perm-employers/acme.html": "page",
    ".next/cache/fetch-cache/abc": "cached",
}
for path, body in files.items():
    (rel / path).parent.mkdir(parents=True, exist_ok=True)
    (rel / path).write_text(body)
# An old second copy is replaced, not merged into.
(second / "stale").mkdir(parents=True)

# ionice is Linux's; here it only passes the command on, as it does there.
script = "ionice(){ shift; \"$@\"; }\n" + lifted("copy_second") + f'copy_second "{rel}" "{second}"\n'
done = subprocess.run(["bash", "-c", script], capture_output=True, text=True)
check(done.returncode == 0, "copy_second runs", done.stderr.strip())

same = lambda p: os.stat(rel / p).st_ino == os.stat(second / p).st_ino
for p in ("server.js", "node_modules/next/index.js", ".next/server/chunks/1.js"):
    check(same(p), f"{p} is shared by hard link")
for p in (".next/server/app/perm-employers/acme.html", ".next/cache/fetch-cache/abc"):
    check(not same(p) and (second / p).read_text() == files[p], f"{p} is the second copy's own file")
check(not (second / "stale").exists(), "an old second copy is replaced")

# A page the second copy rewrites in place leaves the release's own page as it was.
with open(second / ".next/server/app/perm-employers/acme.html", "w") as fh:
    fh.write("refreshed")
check((rel / ".next/server/app/perm-employers/acme.html").read_text() == "page", "a rewrite in one copy never reaches the other")

print(f"{failures} failure(s)")
raise SystemExit(1 if failures else 0)
