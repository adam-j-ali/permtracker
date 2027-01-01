#!/bin/sh
# The check before a push: what CI would refuse, in about two minutes on the new Mac.
#
#   pnpm check            # against origin/main
#   pnpm check HEAD~3     # against any other commit
#
# It runs both typecheckers, the data scripts' lint and tests (in parallel), the source audits, eslint on the
# files changed since the base, and the tests that read the tree or belong to a changed file. The whole vitest suite runs on GitHub on every push, and
# the deploy waits for it (test.yml, oracle-deploy.yml); FULL=1 pnpm check runs it here too.
set -eu
cd "$(dirname "$0")/.."
base=${1:-origin/main}

# The Mac's /usr/bin/python3 is 3.9 and can't read these scripts' f-strings.
PY=python3
[ -x /opt/homebrew/Caskroom/miniconda/base/bin/python3 ] && PY=/opt/homebrew/Caskroom/miniconda/base/bin/python3

# Each step says how long it took, and the end gives the total.
t0=$(date +%s); tlast=$t0
took(){ now=$(date +%s); echo "   ($(( now - tlast ))s)"; tlast=$now; }

echo "== 1/6 typecheck (app, stories, Convex, extension, SDK)"
pnpm -s typecheck
took

echo "== 2/6 pyflakes over every Python file, the server's included"
scripts/python_files.sh | xargs "$PY" -m pyflakes
took

echo "== 3/6 data script tests"
# Fourteen at a time (Nov 24 2026: 17 s against 63 s one by one, the same results over three runs); each writes its own
# log, and a failure prints the end of its log.
logs=$(mktemp -d)
n=$(ls scripts/test_*.py scripts/oracle/test_*.py | wc -l | tr -d ' ')
# Each test has 5 minutes (the whole step takes about 22 s): a hung one fails the gate by name instead of stalling it
# (Dec 14 2026: an import walk looped for good and the gate sat silent).
ls scripts/test_*.py scripts/oracle/test_*.py | xargs -P "${CHECK_JOBS:-14}" -I{} sh -c \
  'timeout 300 "$0" "$1" > "$2/$(echo "$1" | tr / _).log" 2>&1 || echo "$1" >> "$2/failed"' "$PY" {} "$logs"
failed=0
if [ -f "$logs/failed" ]; then
  for t in $(sort "$logs/failed"); do failed=$((failed + 1)); echo "FAILED $t"; tail -20 "$logs/$(echo "$t" | tr / _).log"; done
fi
rm -rf "$logs"
echo "$n script tests, $failed failed"
[ "$failed" -eq 0 ]
took

echo "== 4/6 source audits (articles, contrast, every page registered, passed deadlines, private terms, commit messages, every test file run, no function twice)"
# audit_passed_deadlines.py reads today's date: an article that said "comments close" on a day now behind us
# fails here until the sentence says what happened (Nov 12 2026: seven articles had gone wrong by themselves).
# audit_private_terms.py reads a private list of the machinery's terms on the owner's machine (where no list exists,
# as on GitHub's runners, it says so and passes), so a push never carries them into the public repository.
for a in audit_articles.py audit_contrast.py audit_page_registration.py audit_passed_deadlines.py audit_private_terms.py; do
  "$PY" "scripts/$a" > /dev/null 2>&1 || { echo "FAILED $a"; "$PY" "scripts/$a" 2>&1 | tail -20; exit 1; }
done
# A commit message is public once pushed, and the audit above reads files only: each commit since the base has its
# message read against the same private list, plus "kit" and every tracker /compare names (Nov 29 2026).
"$PY" scripts/audit_commit_messages.py --range "$base..HEAD" > /dev/null 2>&1 \
  || { echo "FAILED audit_commit_messages.py"; "$PY" scripts/audit_commit_messages.py --range "$base..HEAD" 2>&1 | tail -20; exit 1; }
node scripts/every_test_file_runs.mjs
# A function written out in two files is two places for one rule to drift (3 s).
node scripts/audit_copies.mjs
# The browser flows run only against a built site, in the deploy. Listing them (2 s) loads every file they import, so one
# Node can't read (a data file imported without its type) stops the push here, before a 20-minute build finds it.
pnpm -s exec playwright test --list > /dev/null 2>&1 || { echo "FAILED playwright test --list"; pnpm -s exec playwright test --list 2>&1 | tail -20; exit 1; }
# The placeholder audit measures text in the built Inter file, which a build or the dev server leaves in
# .next. The deploy's workflow runs it after its build; with a font on disk it runs here first, so a
# placeholder that doesn't fit, or one on a box that never shows it, fails before the push (Nov 9 2026:
# two builds failed on a date box's placeholder that this gate had no way to see).
if [ -n "$(find .next/static/media .next/dev/static/media -name '*.woff2' -print -quit 2>/dev/null)" ] && "$PY" -c "import fontTools" 2>/dev/null; then
  "$PY" scripts/audit_placeholders.py > /dev/null 2>&1 || { echo "FAILED audit_placeholders.py"; "$PY" scripts/audit_placeholders.py 2>&1 | tail -20; exit 1; }
else
  echo "   audit_placeholders.py not run: no built font in .next, or no fontTools. The deploy's build runs it."
fi
took

echo "== 5/6 eslint on the changed files"
lintable=$( { git diff --name-only --relative "$base" 2>/dev/null; git ls-files --others --exclude-standard; } | sort -u | grep -E '\.(ts|tsx|mts|cts|mjs|cjs|js|jsx)$' | while read -r f; do [ -f "$f" ] && echo "$f"; done || true)
if [ -n "$lintable" ]; then
  # No cache: a rule that reads the app's folders (no-html-link-for-pages) changes its answer when a page is added, and a
  # cached pass of an unchanged file hid two errors GitHub then found (Dec 29 2026).
  # --no-warn-ignored: a changed file eslint is told to skip (convex/_generated) is no warning of ours.
  # --max-warnings 0: a warning fails as an error does, as on GitHub (scripts/test_eslint_fails_on_warnings.py).
  # shellcheck disable=SC2086
  pnpm exec eslint --no-warn-ignored --max-warnings 0 $lintable
else
  echo "   nothing to lint"
fi
took

# The whole suite runs on GitHub, on every push, and the site and Convex both wait for it (Dec 23 2026: a whole run here
# takes the processor from the other work on this machine; a release's changed files reach 1,324 test files through their
# imports, so "the tests they touch" is nearly the whole suite). Here run the tests that read the tree as text (every
# page, every name, every rule), the tests changed since the base, and the test named after each changed file.
# FULL=1 runs the whole suite here. Shuffled either way, as GitHub's is: a failure prints its seed, and that file run with
# --sequence.shuffle --sequence.seed=<seed> shows the same order. --bail=0: every failure in one run.
if [ "${FULL:-}" = 1 ]; then
  echo "== 6/6 vitest: the whole suite, shuffled"
  pnpm exec vitest run --bail=0 --sequence.shuffle
else
  echo "== 6/6 vitest: the tests that read the tree, and the changed files' own (the whole suite runs on GitHub)"
  own=$( { git diff --name-only --relative "$base"; git ls-files --others --exclude-standard; } | sort -u | grep -E '^(src|convex|emails|extension|sdk)/.*\.(ts|tsx)$' | while read -r f; do
    case "$f" in
      (*.test.ts | *.test.tsx) [ -f "$f" ] && echo "$f" ;;
      # A page's or route's own folder of tests, whatever each is called (calculators/__tests__/count.test.tsx).
      (*/page.tsx | */route.ts) find "${f%/*}/__tests__" -maxdepth 1 -name '*.test.ts*' 2>/dev/null ;;
      (*) b=${f##*/}; b=${b%.*}; for t in "${f%/*}/__tests__/$b.test.ts" "${f%/*}/__tests__/$b.test.tsx" "${f%/*}/$b.test.ts" "${f%/*}/$b.test.tsx"; do [ -f "$t" ] && echo "$t"; done ;;
    esac
  done | sort -u || true)
  # And every test that imports a changed file itself, by the last part of its path: a date's words changed in the
  # calendar's mapper and the test holding them on every surface, named after neither, only ran on GitHub.
  names=$(git diff --name-only --diff-filter=d --relative "$base" | grep -E '^(src|convex|emails)/.*\.(ts|tsx)$' | grep -vE '\.test\.|\.stories\.|__tests__/|_generated/|/(page|layout|route|index|types)\.tsx?$' | sed -E 's#.*/([^/]+)\.tsx?$#\1#' | sort -u | paste -sd'|' -)
  [ -z "$names" ] || own=$(printf '%s\n' $own $(grep -rlE "from \"[^\"]*/($names)\"" --include='*.test.ts' --include='*.test.tsx' src convex || true) | sort -u)
  # And every test that asks a route drawing on a changed file: the connector's list of tools passed its size limit only
  # with sign-in open, which a test two folders from the list measures through the route, and GitHub alone ran it.
  asked=$(mktemp)
  [ -z "$names" ] || { grep -rlE "from \"[^\"]*/($names)\"" --include='route.ts' src/app || true; } | sed -E 's#^src/(.*)\.ts$#"@/\1"#' > "$asked"
  [ ! -s "$asked" ] || own=$(printf '%s\n' $own $(grep -rlF -f "$asked" --include='*.test.ts' --include='*.test.tsx' src convex || true) | sort -u)
  # And every test that names a changed file by its path: a rule about four files (links drawn from a pasted case never
  # load ahead) reads them as text and imports none, so only GitHub ran it, after the push.
  named=$(mktemp)
  git diff --name-only --diff-filter=d --relative "$base" | grep -E '^(src|convex|emails)/.*\.(ts|tsx)$' | grep -vE '\.test\.' > "$named" || true
  [ ! -s "$named" ] || own=$(printf '%s\n' $own $(grep -rlF -f "$named" --include='*.test.ts' --include='*.test.tsx' src convex || true) | sort -u)
  # And one step further for a changed component: the tests of the components that draw it. A shared chart's column moved
  # its readout, and the test of a card drawing that chart only ran on GitHub, after the push.
  drawn=$(git diff --name-only --diff-filter=d --relative "$base" -- src/components | grep -E '\.tsx$' | grep -vE '\.test\.|\.stories\.|__tests__/|/(index|types)\.tsx$' | sed -E 's#.*/([^/]+)\.tsx$#\1#' | sort -u | paste -sd'|' -)
  users=$([ -z "$drawn" ] || grep -rlE "from \"[^\"]*/($drawn)\"" --include='*.tsx' src | grep -vE '\.test\.|\.stories\.|/(page|layout)\.tsx$' | sed -E 's#.*/([^/]+)\.tsx$#\1#' | sort -u | paste -sd'|' -)
  [ -z "$users" ] || own=$(printf '%s\n' $own $(grep -rlE "from \"[^\"]*/($users)\"" --include='*.test.tsx' src || true) | sort -u)
  # And, when an article changed, the tests of what reads the articles: a rule moved to a new guide, and the assistant's
  # questions stopped finding it, which only GitHub's run said.
  if [ -n "$(git diff --name-only --relative "$base" -- content)" ]; then
    reading=$(grep -rlE 'from "(@/lib|\.|\.\.)/content"' --include='*.ts' src/lib | grep -v __tests__ | sed -E 's#.*/([^/]+)\.ts$#\1#' | sort -u | paste -sd'|' -)
    [ -z "$reading" ] || own=$(printf '%s\n' $own $(grep -rlE "from \"[^\"]*/($reading)\"" --include='*.test.ts' --include='*.test.tsx' src || true) | sort -u)
  fi
  # Every test that lists the source files itself, wherever it lives: found here, so a new one joins by being written.
  # A test that reads the tree through test-utils (which pages read a table, which links exist) counts the same.
  readers=$(grep -rlE 'readdirSync|globSync|git ls-files' --include='*.ts' test-utils | sed -E 's|.*/||; s|\.ts$||' | paste -sd'|' -)
  tree=$(grep -rlE "readdirSync|globSync|git ls-files|test-utils/($readers)\"" --include='*.test.ts' --include='*.test.tsx' src convex | grep -v '^src/app/__tests__/')
  # shellcheck disable=SC2086
  pnpm exec vitest run --bail=0 --sequence.shuffle --maxWorkers="${VITEST_MAX_WORKERS:-4}" src/app/__tests__ convex/__tests__/validatorNames.test.ts $tree $own
fi
took
echo "== passed in $(( $(date +%s) - t0 ))s"
