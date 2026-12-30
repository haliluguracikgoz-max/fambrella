#!/usr/bin/env bash
# Takes the PIN away that a proof has left on our virtual phone when it was cut short. Behind a PIN nothing can be opened
# after a start, and the next team would lose its turn. heavy.sh runs this beside every turn: nobody waits for it, and it
# ends as soon as it has seen the first start of the phone in this turn. It touches only our own virtual phone, and only
# the one PIN that all our proofs set.
set -u
source "$(dirname "$0")/env.sh"
export MSYS_NO_PATHCONV=1
phone() { timeout 15 adb -s emulator-5580 "$@" 2>/dev/null | tr -d '\r'; }
looks=0
while [ $SECONDS -lt 240 ]; do
  sleep 2
  [ "$(phone shell getprop sys.boot_completed)" = 1 ] || continue
  # Whoever had the phone before gives the turn back a little before the phone has ended. That one is not ours to look at.
  up="$(phone shell cat /proc/uptime)"; up="${up%%.*}"
  [ -n "$up" ] && [ "$up" -le $((SECONDS + 5)) ] || continue
  [ "$(phone emu avd name | head -1)" = fambrella ] || exit 0
  phone shell dumpsys user | grep -q RUNNING_LOCKED || exit 0
  # Only one guess: after a few wrong ones Android takes none for a while. Unlocking may need some seconds afterwards.
  [ $looks -gt 0 ] || echo "[phone] locked since a proof before this turn: $(phone shell 'locksettings clear --old 2580; input keyevent WAKEUP; wm dismiss-keyguard' | head -1)"
  looks=$((looks + 1))
  [ $looks -lt 6 ] || { echo "[phone] still locked, and not with the PIN of our proofs"; exit 1; }
done
