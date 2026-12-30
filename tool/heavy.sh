#!/usr/bin/env bash
# Machine-wide semaphore so parallel work does not exhaust memory.
# usage: bash tool/heavy.sh <gradle|flutter|node|emulator> <command> [args...]
#   CALM=1 bash tool/heavy.sh emulator ...   for a turn with the real app: no new build and no new app test starts
#                                            meanwhile, and the turn begins when the PC has become quieter
# Builds and tests run below the normal priority, so that the phone gets the processor when it needs it.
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
# The coordinator may let somebody go ahead: AHEAD_OF=<the number in the ticket of who comes after>.
[ -n "${AHEAD_OF:-}" ] && came=$((AHEAD_OF - 1))
held=""; ticket="$root/queue/$slot.$came.$$"; cleaner=""; calmer=""
release() {
  [ -n "$cleaner" ] && kill "$cleaner" 2>/dev/null
  [ -n "$calmer" ] && kill "$calmer" 2>/dev/null
  # The turn is over only when the phone is gone: one that is still ending keeps the next one from starting.
  [ "$slot" = emulator ] && [ -n "$held" ] && bash "$(dirname "$0")/phone.sh" stop >&2
  [ -n "$held" ] && rm -rf "$held"; [ -n "$ticket" ] && rm -f "$ticket"
  held=""; ticket=""
}
# Takes every slot for builds and app tests that becomes free and gives them back at the end of the turn, at the latest
# after 20 minutes. So it also counts for those who wait with an older copy of this file.
keep_calm() {
  local turn=$1 d end=$((SECONDS + 1200))
  mine=""
  trap 'for d in $mine; do rm -rf "$root/$d"; done' EXIT
  trap 'exit 0' TERM INT
  while [ $SECONDS -lt $end ] && kill -0 "$turn" 2>/dev/null; do
    for d in gradle-1 flutter-1 flutter-2; do
      [ -d "$root/$d" ] || { mkdir "$root/$d" 2>/dev/null && echo "$BASHPID" > "$root/$d/pid" && mine="$mine $d"; }
    done
    pause 1
  done
}
# Until the processor has been below 60 % for ten seconds, at most $1 seconds. Says what it saw, so that a phone that
# stood still can be told from an app that did.
await_quiet() {
  local u n s i u2 n2 s2 i2 all busy=100 calm=0 began=$SECONDS most=0
  read -r _ u n s i _ < /proc/stat || return 0
  while [ $((SECONDS - began)) -lt "$1" ]; do
    pause 2
    read -r _ u2 n2 s2 i2 _ < /proc/stat
    all=$((u2 + n2 + s2 + i2 - u - n - s - i)); [ $all -gt 0 ] && busy=$((100 - 100 * (i2 - i) / all))
    u=$u2 n=$n2 s=$s2 i=$i2; [ $busy -gt $most ] && most=$busy
    if [ $busy -lt 60 ]; then calm=$((calm + 1)); else calm=0; fi
    [ $calm -ge 5 ] && { echo "[heavy] the PC is quiet: $busy % after $((SECONDS - began)) s, at most $most % before" >&2; return 0; }
  done
  echo "[heavy] the PC did not become quiet in $1 s: $busy % now, at most $most %" >&2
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
# First of all: what still builds gives its memory back when it is done, and nothing new begins.
if [ "$slot" = emulator ] && [ "${CALM:-}" = 1 ]; then keep_calm $$ & calmer=$!; fi
while [ "$(free_mb)" -lt "$need" ] && [ "$waited" -lt 240 ]; do
  [ $((waited % 60)) -eq 0 ] && echo "[heavy] waiting for memory: $(free_mb) MB free, $need MB wanted" >&2
  pause 5; waited=$((waited+5))
done
if [ "$slot" != emulator ]; then
  # Gradle's daemon sets its own priority, everything else inherits this one.
  export GRADLE_OPTS="${GRADLE_OPTS:-} -Dorg.gradle.priority=low"
  nice -n 10 "$@"; code=$?
else
  if [ -n "$calmer" ]; then await_quiet $((300 - waited)); fi
  bash "$(dirname "$0")/clean-phone.sh" >&2 & cleaner=$!
  "$@"; code=$?
fi
exit $code
