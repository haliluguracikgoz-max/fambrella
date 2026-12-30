#!/bin/bash
# Checks the last commit of this branch on GitHub's machines and waits for the answer. Costs this PC nothing.
#
#   bash tool/check.sh server     types, lint, all tests of the server, the virtual phones
#   bash tool/check.sh app        analyzer, format, all tests of the app and of the phone packages
#   bash tool/check.sh all        both at the same time
#   bash tool/check.sh app shots  also brings the pictures to app/build/shots
#   bash tool/check.sh family     every feature of docs/FEATURES.md with virtual phones against the real server, the
#                                 licence in the app, and what becomes of an SOS while a new version starts
#   bash tool/check.sh load       200 families that are all on their way: response times, memory, what gives way first
#
# It pushes to `check/<branch>/<what>` and removes that branch again. The repository is public: only commit what may
# be seen. Exit code 0 only when everything is green, otherwise what failed is printed and where the whole log lies.
set -u
what=${1:?server, app, all, family or load}
case $what in server | app | all | family | load) ;; *) echo "server, app, all, family or load" >&2; exit 2 ;; esac
cd "$(git rev-parse --show-toplevel)" || exit 2
[ -z "$(git status --porcelain -uno)" ] || echo "note: only what is committed is checked"
sha=$(git rev-parse HEAD)
name=$(git symbolic-ref --short -q HEAD || echo "detached-${sha:0:8}")
branch=check/$name/$what
repo=$(git remote get-url origin | sed -E 's#(\.git)?$##; s#^.*github\.com[:/]##')

git push --quiet --force --no-verify origin "$sha:refs/heads/$branch" 2>&1 | grep -v '^remote:' >&2
trap 'git push --quiet --no-verify origin --delete "refs/heads/$branch" >/dev/null 2>&1' EXIT

ask() { gh run list --repo "$repo" --branch "$branch" --commit "$sha" --limit 1 --json databaseId,status,conclusion --jq '.[] | "\(.databaseId) \(.status) \(.conclusion)"' 2>/dev/null; }
run='' status='' conclusion=''
sleep 150 # no check is faster than that, and each question starts several programs on this PC
for ((i = 0; i < 115; i++)); do
  read -r run status conclusion <<<"$(ask)"
  [ "$status" = completed ] && break
  sleep 30
done
[ "$status" = completed ] || { echo "no answer after an hour: https://github.com/$repo/actions" >&2; exit 3; }

echo "$conclusion ${sha:0:7} https://github.com/$repo/actions/runs/$run"
gh run view "$run" --repo "$repo" --json jobs --jq '.jobs[] | select(.conclusion != "skipped") | .name as $job | .steps[] | select(.conclusion != "success" and .conclusion != "skipped") | "\($job): \(.name) \(.conclusion)"'
log=$(mktemp -d)/${what}.log
fetch() { gh run view "$run" --repo "$repo" "$1" 2>/dev/null | cut -f2- | sed -E 's/[0-9T:.-]{20,}Z //; s/(\x1b|\^\[)\[[0-9;]*m//g' >"$log"; }
if [ "$what" = family ] || [ "$what" = load ]; then
  fetch --log
  sed -nE 's/^(Every feature from the outside|The licence in the app|A new version starts|Many families at once)\t//p' "$log" | sed -nE '/^ +proven +on a phone|families with/,$p' | grep -v '^##\[' | cut -c1-300
  echo "everything: $log"
elif [ "$conclusion" != success ]; then
  fetch --log-failed
  grep -E 'error TS|error -|error •|warning -|warning •| FAIL |AssertionError|Expected:|  Actual:|\[E\]|^[^ ]+\sChanged |not ok |✖|Tests  |Test Files|tests failed|##\[error\]' "$log" | cut -c1-300 | sort -u | head -n 80
  echo "everything: $log"
fi
if [ "${2:-}" = shots ]; then rm -rf app/build/shots && gh run download "$run" --repo "$repo" --name shots --dir app/build/shots && echo "pictures: app/build/shots"; fi
[ "$conclusion" = success ]
