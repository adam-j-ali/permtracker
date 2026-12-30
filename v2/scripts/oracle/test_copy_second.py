"""The second copy of a release (bin/permtracker-deploy copy_second), lifted out of the script and run on a small fake
release: the files Next only reads, the built pages among them, are hard links to the release's own; the cache folder is
a real copy and the refreshed pages' folder starts empty, so a page one copy rewrites never changes under the other."""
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
    ".next/server/route-cache/APP_PAGE/1/$/perm-queue.html": "refreshed page",
    ".next/cache/fetch-cache/abc": "cached",
}
for path, body in files.items():
    (rel / path).parent.mkdir(parents=True, exist_ok=True)
    (rel / path).write_text(body)
# An old second copy is replaced, not merged into.
(second / "stale").mkdir(parents=True)

# runuser is root's; here it only passes the command on, as ionice does.
script = "runuser(){ shift 3; \"$@\"; }\nSITE=(runuser -u permtracker --)\nionice(){ shift; \"$@\"; }\n" + lifted("copy_second") + f'copy_second "{rel}" "{second}"\n'
done = subprocess.run(["bash", "-c", script], capture_output=True, text=True)
check(done.returncode == 0, "copy_second runs", done.stderr.strip())

same = lambda p: os.stat(rel / p).st_ino == os.stat(second / p).st_ino
for p in ("server.js", "node_modules/next/index.js", ".next/server/chunks/1.js", ".next/server/app/perm-employers/acme.html"):
    check(same(p), f"{p} is shared by hard link")
p = ".next/cache/fetch-cache/abc"
check(not same(p) and (second / p).read_text() == files[p], f"{p} is the second copy's own file")
check(not (second / ".next/server/route-cache").exists(), "a live release's refreshed pages are never shared with the second copy")
check(not (second / "stale").exists(), "an old second copy is replaced")

# A cached read the second copy rewrites in place leaves the release's own as it was.
with open(second / p, "w") as fh:
    fh.write("refreshed")
check((rel / p).read_text() == "cached", "a rewrite in one copy never reaches the other")

# A release built with no cache folder still gets its second copy.
import shutil
shutil.rmtree(rel / ".next/cache")
done = subprocess.run(["bash", "-e", "-c", script], capture_output=True, text=True)
check(done.returncode == 0 and same("server.js") and not (second / ".next/cache").exists(), "a release with no cache folder copies too", done.stderr.strip())

print(f"{failures} failure(s)")
raise SystemExit(1 if failures else 0)
