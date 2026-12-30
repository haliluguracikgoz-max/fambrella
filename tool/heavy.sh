#!/usr/bin/env bash
# Machine-wide semaphore so parallel work does not exhaust memory.
# usage: bash tool/heavy.sh <gradle|flutter|node|emulator> <command> [args...]
set -u
slot="${1:?slot}"; shift
case "$slot" in gradle) n=1;; flutter) n=2;; node) n=3;; emulator) n=1;; *) echo "unknown slot $slot" >&2; exit 64;; esac
root="/c/src/fb-locks"; mkdir -p "$root"
held=""
release() { [ -n "$held" ] && rm -rf "$held"; held=""; }
trap release EXIT INT TERM
waited=0
while [ -z "$held" ]; do
  for i in $(seq 1 "$n"); do
    d="$root/$slot-$i"
    if mkdir "$d" 2>/dev/null; then echo "$$" > "$d/pid"; held="$d"; break; fi
    p=$(cat "$d/pid" 2>/dev/null || echo "")
    age=$(( $(date +%s) - $(stat -c %Y "$d" 2>/dev/null || date +%s) ))
    if { [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null && [ "$age" -gt 15 ]; } || [ "$age" -gt 5400 ]; then rm -rf "$d"; fi
  done
  if [ -z "$held" ]; then
    [ $((waited % 60)) -eq 0 ] && echo "[heavy] waiting for a $slot slot (${waited}s)" >&2
    sleep 3; waited=$((waited+3))
  fi
done
# Low memory slows everybody down, so wait a little for others to finish, but never for ever.
case "$slot" in gradle|emulator) need=2500;; flutter) need=900;; *) need=600;; esac
free_mb() { awk '/^MemFree/ {print int($2 / 1024); found = 1} END {if (!found) print 999999}' /proc/meminfo 2>/dev/null || echo 999999; }
waited=0
while [ "$(free_mb)" -lt "$need" ] && [ "$waited" -lt 240 ]; do
  [ $((waited % 60)) -eq 0 ] && echo "[heavy] waiting for memory: $(free_mb) MB free, $need MB wanted" >&2
  sleep 5; waited=$((waited+5))
done
"$@"; code=$?
exit $code
