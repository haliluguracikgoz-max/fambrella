#!/usr/bin/env bash
# Machine-wide semaphore so parallel work does not exhaust memory.
# usage: bash tool/heavy.sh <gradle|flutter|node|emulator> <command> [args...]
set -u
slot="${1:?slot}"; shift
case "$slot" in gradle) n=1;; flutter) n=2;; node) n=3;; emulator) n=1;; *) echo "unknown slot $slot" >&2; exit 64;; esac
root="/c/src/fb-locks"; mkdir -p "$root/queue"
# Whoever came first goes first: everybody who waits has a ticket named after the second it came and its process.
# Many wait at the same time, and each program that starts costs the whole PC something (the virus scanner looks at
# every one), so a round of waiting starts none at all: it reads from a pipe into which nobody ever writes.
quiet="$root/.quiet.$$"
if mkfifo "$quiet" 2>/dev/null && exec 8<>"$quiet"; then rm -f "$quiet"; pause() { read -rt "$1" -u 8 _ || true; }; else pause() { sleep "$1"; }; fi
printf -v came '%(%s)T' -1
held=""; ticket="$root/queue/$slot.$came.$$"; cleaner=""
release() {
  [ -n "$cleaner" ] && kill "$cleaner" 2>/dev/null
  # The turn is over only when the phone is gone: one that is still ending keeps the next one from starting.
  [ "$slot" = emulator ] && [ -n "$held" ] && bash "$(dirname "$0")/phone.sh" stop >&2
  [ -n "$held" ] && rm -rf "$held"; [ -n "$ticket" ] && rm -f "$ticket"
  held=""; ticket=""
}
trap release EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
: > "$ticket"
round=0
while [ -z "$held" ]; do
  room=0
  for ((i = 1; i <= n; i++)); do
    d="$root/$slot-$i"
    if [ ! -d "$d" ]; then room=$((room + 1)); continue; fi
    p=""; [ -r "$d/pid" ] && read -r p < "$d/pid"
    # Left behind by somebody who was ended, or held for more than 90 minutes.
    if { [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; } || [ $((round % 30)) -eq 29 ]; then
      printf -v now '%(%s)T' -1
      age=$((now - $(stat -c %Y "$d" 2>/dev/null || echo "$now")))
      if { [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null && [ "$age" -gt 15 ]; } || [ "$age" -gt 5400 ]; then rm -rf "$d"; room=$((room + 1)); fi
    fi
  done
  ahead=0
  for t in "$root/queue/$slot".*; do
    [ "$t" = "$ticket" ] && break
    if kill -0 "${t##*.}" 2>/dev/null; then ahead=$((ahead + 1)); else rm -f "$t"; fi
  done
  if [ "$ahead" -lt "$room" ]; then
    for ((i = 1; i <= n; i++)); do
      if mkdir "$root/$slot-$i" 2>/dev/null; then echo "$$" > "$root/$slot-$i/pid"; held="$root/$slot-$i"; break; fi
    done
  fi
  [ -n "$held" ] && break
  if [ $((round % 12)) -eq 0 ]; then
    printf -v now '%(%s)T' -1
    echo "[heavy] waiting for a $slot slot ($((now - came))s, $ahead before me)" >&2
  fi
  round=$((round + 1)); pause $((ahead < 4 ? 3 + ahead * 2 : 10))
done
rm -f "$ticket"; ticket=""
# Low memory slows everybody down, so wait a little for others to finish, but never for ever.
case "$slot" in emulator) need=5000;; gradle) need=2500;; flutter) need=900;; *) need=600;; esac
free_mb() { awk '/^MemFree/ {print int($2 / 1024); found = 1} END {if (!found) print 999999}' /proc/meminfo 2>/dev/null || echo 999999; }
waited=0
while [ "$(free_mb)" -lt "$need" ] && [ "$waited" -lt 240 ]; do
  [ $((waited % 60)) -eq 0 ] && echo "[heavy] waiting for memory: $(free_mb) MB free, $need MB wanted" >&2
  pause 5; waited=$((waited+5))
done
if [ "$slot" = emulator ]; then bash "$(dirname "$0")/clean-phone.sh" >&2 & cleaner=$!; fi
"$@"; code=$?
exit $code
