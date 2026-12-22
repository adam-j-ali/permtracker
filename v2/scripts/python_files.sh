#!/usr/bin/env bash
# Every Python file git tracks under v2/, one a line: the .py files, and the server's scripts with no extension whose
# first line names python. check.sh and test.yml both lint this list, so a new script is read wherever it sits.
set -euo pipefail
cd "$(dirname "$0")/.."
git ls-files -- '*.py'
git ls-files -- scripts | grep -v '\.[a-z0-9]*$' | while read -r f; do
  [ -f "$f" ] || continue
  if head -n 1 "$f" | LC_ALL=C grep -aq '^#!.*python'; then echo "$f"; fi
done
